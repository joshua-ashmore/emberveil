// A headless player: plays the text game for many days with a simple, sensible policy, and reports what
// happened — and, more usefully, what never did. Every rule is counted, so a rule that never fires (or
// fires every single day) stands out. Use it after changing rules or content.
//
//   npm run bot                    (3 worlds × 200 days)
//   npm run bot -- 300 --runs=6

import { content } from '../content/index.ts';
import type { Rule } from '../engine/rules.ts';
import { living } from '../engine/world.ts';
import { Game } from '../game/game.ts';
import { lifeOf } from '../content/chronicle.ts';

export interface BotReport {
  days: number;
  fired: Record<string, number>;
  commands: Record<string, number>;
  gold: number;
  hp: number;
  deaths: number;
  titles: string[];
  life: string;
  done: number; // requests completed
  ended?: string;
  errors: string[];
}

/** Count each rule's firings while `fn` runs. */
function counting<T>(fn: (fired: Record<string, number>) => T): T {
  const fired: Record<string, number> = {};
  const original = new Map<Rule, Rule['fire']>();
  for (const r of content.rules) {
    original.set(r, r.fire);
    const f = r.fire;
    r.fire = (c) => {
      fired[r.id] = (fired[r.id] ?? 0) + 1;
      f(c);
    };
  }
  try {
    return fn(fired);
  } finally {
    for (const [r, f] of original) r.fire = f;
  }
}

/** Play one world. The policy: look after yourself, keep your promises, work, help, explore, settle. */
export function playBot(seed: number, days: number): BotReport {
  return counting((fired) => {
    const g = Game.newGame(content, seed);
    const w = g.w;
    const commands: Record<string, number> = {};
    const errors: string[] = [];
    let done = 0;
    let deaths = 0;
    const run = (cmd: string) => {
      commands[cmd.split(' ')[0]] = (commands[cmd.split(' ')[0]] ?? 0) + 1;
      try {
        g.perform(() => g.exec(cmd));
      } catch (e) {
        errors.push(`day ${w.day} "${cmd}": ${(e as Error).message}`);
      }
    };
    const rng = (n: number) => ((w.day * 7919 + n * 104729 + seed) % 1000) / 1000;
    /** One step along the roads toward a place. */
    const toward = (dest: string) => {
      const prev = new Map<string, string>();
      const queue = [g.here.id];
      const seen = new Set(queue);
      while (queue.length) {
        const at = queue.shift()!;
        if (at === dest) break;
        for (const e of w.locations[at].exits) if (!seen.has(e.to)) (seen.add(e.to), prev.set(e.to, at), queue.push(e.to));
      }
      let step = dest;
      while (prev.get(step) && prev.get(step) !== g.here.id) step = prev.get(step)!;
      if (step === g.here.id || !prev.has(step)) return run('rest');
      run(`go ${step}`);
    };
    const WHERE: Record<string, string> = { wolves: 'whisperwood', pelts: 'whisperwood', herbs: 'whisperwood', heirloom: 'whisperwood', barrow: 'barrow', bandits: 'hollow' };
    let guard = 0;
    while (w.day < days && !w.ended && guard++ < days * 40) {
      const p = w.player;
      const here = g.here;
      const day = w.day;
      if (w.pending) {
        run(w.pending.kind === 'mercy' || w.pending.kind === 'yield' ? 'spare' : 'look');
        continue;
      }
      if (p.hp <= 0) deaths++;
      if (p.hp < p.maxHp * 0.4) {
        run(p.food > 0 ? 'eat' : p.herbs > 0 ? 'brew' : 'rest');
        continue;
      }
      // Hand in anything finished, take on what people here ask (if it's something we know how to do).
      for (const n of living(w).filter((x) => x.location === here.id && x.request)) {
        const def = content.requests[n.request!.kind];
        if (n.request!.progress >= def.goal) {
          if (g.tryComplete(n)) done++;
        } else if (!n.request!.accepted && n.opinion > -20 && (WHERE[n.request!.kind] || ['food', 'wedding', 'deliver'].includes(n.request!.kind))) run(`promise ${n.id}`);
      }
      const promised = living(w).filter((x) => x.request?.accepted).sort((a, b) => a.request!.deadline - b.request!.deadline)[0];
      if (promised) {
        const r = promised.request!;
        const k = r.kind;
        if (r.progress >= content.requests[k].goal) { if (here.id !== promised.location) { toward(promised.location); continue; } }
        else if ((k === 'wolves' || k === 'pelts') && here.tags.includes('hunt')) { run('hunt'); continue; }
        else if (k === 'herbs' && here.tags.includes('forage')) { run('forage'); continue; }
        else if (k === 'food' || k === 'wedding') {
          if (p.food >= 3 && here.id === promised.location) { run(`give food 3 ${promised.id}`); continue; }
          if (here.tags.includes('market') && p.gold > 10 && p.food < 3) { run('buy food 3'); continue; }
          if (p.food >= 3) { toward(promised.location); continue; }
        } else if (k === 'deliver' && r.target) { toward(w.npcs[r.target]?.location ?? here.id); if (w.npcs[r.target]?.location === g.here.id) run(`talk ${r.target}`); continue; }
        else if (WHERE[k] && p.maxHp + p.attack * 3 > 50) { if (here.id !== WHERE[k]) { toward(WHERE[k]); continue; } run(k === 'barrow' ? 'delve' : k === 'bandits' ? 'attack' : 'hunt'); continue; }
      }
      if (here.kind === 'village') {
        if (p.gold < 40 && w.minute < 16 * 60 && w.flags[`worked:${here.id}`] !== w.day) { run('work'); if (w.day === day) continue; }
        if (p.gold > 60 && here.tags.includes('smithy') && !p.items.includes('sword')) run('buy sword');
        if (p.food < 3 && here.tags.includes('market') && p.gold > 15) run('buy food 3');
      }
      // Wander: mostly between villages, sometimes into the wilds.
      const exits = here.exits;
      const pick = exits[Math.floor(rng(1) * exits.length)];
      if (rng(2) < 0.4 && pick) run(`go ${pick.to}`);
      else run('rest');
    }
    return {
      days: w.day,
      fired,
      commands,
      gold: w.player.gold,
      hp: w.player.hp,
      deaths,
      titles: w.player.titles,
      life: lifeOf(w).kind,
      done,
      ended: w.ended?.reason,
      errors,
    };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const days = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 200);
  const runs = Number(process.argv.find((a) => a.startsWith('--runs='))?.split('=')[1] ?? 3);
  const total: Record<string, number> = {};
  for (let s = 1; s <= runs; s++) {
    const r = playBot(s, days);
    for (const [k, v] of Object.entries(r.fired)) total[k] = (total[k] ?? 0) + v;
    console.log(`world ${s}: day ${r.days}${r.ended ? ` (ended: ${r.ended})` : ''} · ${r.gold} gold · requests done ${r.done} · life: ${r.life} · titles: ${r.titles.join(', ') || 'none'}${r.errors.length ? ` · ${r.errors.length} ERRORS` : ''}`);
    for (const e of r.errors.slice(0, 5)) console.log(`   ✗ ${e}`);
  }
  const never = content.rules.filter((r) => !total[r.id]).map((r) => r.id);
  console.log(`\nRules that never fired in ${runs} × ${days} days: ${never.join(', ') || 'none'}`);
  console.log(`Busiest rules: ${Object.entries(total).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
