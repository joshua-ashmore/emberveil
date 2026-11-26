// A headless player: plays the text game for many days with a simple, sensible policy, and reports what
// happened — and, more usefully, what never did. Every rule is counted, so a rule that never fires (or
// fires every single day) stands out. Use it after changing rules or content.
//
// The bot tries everything a player might: it settles down and furnishes a house, takes a companion and
// sees their story through, proposes, pays the brigands' toll, takes sides in the valley's quarrels. It
// takes odd jobs, and steps onto the map for what only happens there: the lamp rounds at dusk, a night
// watch for the fire-setter (then tells the law, or keeps the secret), and — very rarely — a fire of its own.
// It takes up a trade, works its shifts and is promoted (or slips and is demoted, or let go).
// Every ten days it notes how the world is doing — people, food, gold, threats — and warns when
// something drifts out of balance.
//
//   npm run bot                    (3 worlds × 200 days)
//   npm run bot -- 300 --runs=6

import { content } from '../content/index.ts';
import type { Rule } from '../engine/rules.ts';
import { living } from '../engine/world.ts';
import { Game } from '../game/game.ts';
import { lifeOf } from '../content/chronicle.ts';
import { choicesFor, choose } from '../game/conversation.ts';
import { FURNISHINGS, owns } from '../game/home.ts';
import { valley } from '../engine/world.ts';
import type { WorldState } from '../engine/types.ts';
import { accusation } from '../content/arson.ts';
import { firebug, firebugActive } from '../content/firebug.ts';
import { lampCells } from '../game/scene/lamps.ts';
import { burnTarget } from '../game/scene/fire.ts';
import { prowlSpot } from '../game/scene/firebug.ts';
import { useOption } from '../game/scene/use.ts';
import { DIRS } from '../engine/map.ts';

/** How the world stood on one day. */
export interface Sample {
  day: number;
  people: number;
  gold: number;
  food: number; // the hungriest valley village's stores
  prosperity: number; // average across villages
  threats: Record<string, number>;
}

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
  did: string[]; // the milestones: settled, furnished, companion, story told, story done, married, toll, dilemma
  samples: Sample[];
  warnings: string[];
}

function sample(w: WorldState): Sample {
  const towns = valley(w);
  return {
    day: w.day,
    people: living(w).length,
    gold: w.player.gold,
    food: Math.min(...towns.map((t) => t.food)),
    prosperity: Math.round(towns.reduce((a, t) => a + t.prosperity, 0) / Math.max(1, towns.length)),
    threats: { ...w.threats },
  };
}

/** Anything drifting out of balance across the run. */
export function balanceWarnings(samples: Sample[]): string[] {
  const out: string[] = [];
  if (samples.length < 3) return out;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (last.people < first.people * 0.7) out.push(`population fell from ${first.people} to ${last.people}`);
  if (last.people > first.people * 1.5) out.push(`population boomed from ${first.people} to ${last.people}`);
  const starving = samples.filter((s) => s.food <= 5).length;
  if (starving / samples.length > 0.3) out.push(`a village was starving in ${starving} of ${samples.length} samples`);
  if (last.gold > 3000) out.push(`the player is swimming in gold (${last.gold})`);
  if (last.prosperity < 20) out.push(`prosperity collapsed (average ${last.prosperity})`);
  for (const k of Object.keys(last.threats)) {
    const maxed = samples.filter((s) => (s.threats[k] ?? 0) >= 95).length;
    if (maxed / samples.length > 0.4) out.push(`threat "${k}" sat at its peak for ${maxed} of ${samples.length} samples`);
  }
  return out;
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
    const did = new Set<string>();
    const samples: Sample[] = [sample(w)];
    const talkChoice = (id: string, key: string) => {
      commands[`choose:${key.split(':')[0]}`] = (commands[`choose:${key.split(':')[0]}`] ?? 0) + 1;
      try {
        choose(g, id, key);
      } catch (e) {
        errors.push(`day ${w.day} choose ${key} with ${id}: ${(e as Error).message}`);
      }
    };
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
    /** A spell on the map, for the things that only happen there: the lamps, fires, a night watch. */
    const onMap = (what: string, fn: () => void) => {
      g.mapMode = true;
      commands[`map:${what}`] = (commands[`map:${what}`] ?? 0) + 1;
      try {
        if (g.getScene()?.kind === 'town') fn();
      } catch (e) {
        errors.push(`day ${w.day} map ${what}: ${(e as Error).message}`);
      } finally {
        g.mapMode = false;
      }
    };
    /** Stand beside a cell (the bot doesn't need to walk there; it's testing what happens next). */
    const besideCell = (i: number) => {
      const s = g.getScene()!;
      const W = s.grid.w;
      const at = { x: i % W, y: Math.floor(i / W) };
      const b = DIRS.map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy, dx: -dx, dy: -dy })).find((q) => s.passable(q.x, q.y) && !s.actorAt(q.x, q.y));
      if (b) [s.px, s.py] = [b.x, b.y];
      return b;
    };
    const waitOut = (turns: number, until: () => boolean) => {
      const s = g.getScene()!;
      for (let i = 0; i < turns && !until() && !w.pending; i++) g.perform(() => s.wait());
    };
    let guard = 0;
    while (w.day < days && !w.ended && guard++ < days * 40) {
      const p = w.player;
      const here = g.here;
      const day = w.day;
      if (day >= samples[samples.length - 1].day + 10) samples.push(sample(w));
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
      const bug = firebugActive(w);
      if (bug && !bug.seen && here.id !== bug.loc && rng(17) < 0.35) {
        toward(bug.loc);
        continue;
      }
      if (bug && here.id === bug.loc && !bug.seen && rng(12) < 0.5) {
        onMap('night watch', () => {
          if (w.minute < 23 * 60) run('wait until night');
          const s = g.getScene()!;
          // Keep watch where the fire-setter's heading (a player would sit up by the haystacks).
          for (let i = 0; i < 60 && !firebug(w)?.seen && !w.pending; i++) {
            const spot = prowlSpot(s);
            if (spot && i % 6 === 0) {
              const q = s.nearestFree({ x: spot.x + 3, y: spot.y }, true);
              [s.px, s.py] = [q.x, q.y];
              s.updateView();
            }
            g.perform(() => s.wait());
          }
          if (firebug(w)?.seen) did.add('saw the fire-setter');
        });
      }
      const caught = firebugActive(w);
      if (caught?.seen && here.id === caught.loc) {
        const law = living(w).find((n) => n.location === here.id && choicesFor(g, n).some((c) => c.key === 'firebug-tell'));
        const culprit = w.npcs[caught.culprit];
        if (rng(13) < 0.7 && law) (talkChoice(law.id, 'firebug-tell'), did.add('told on the fire-setter'));
        else if (culprit?.location === here.id) {
          talkChoice(culprit.id, 'firebug-confront');
          talkChoice(culprit.id, 'firebug-keep');
          did.add('kept the secret');
        }
      }
      // Back to work: head for the town where you're employed, most days, and put in a shift.
      const career = p.career;
      if (career && here.id === career.loc && career.lastShift !== w.day) {
        const boss = w.npcs[career.employer];
        const shift = boss && choicesFor(g, boss).find((c) => c.key === 'career:shift');
        if (shift?.enabled) {
          const before = career.rank;
          talkChoice(boss.id, 'career:shift');
          if ((p.career?.rank ?? 0) > before) did.add(`promoted to rank ${p.career!.rank}`);
          continue;
        }
      }
      if (career && here.id !== career.loc && w.day - career.lastShift >= 2 && rng(20) < 0.6) {
        toward(career.loc);
        continue;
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
          if (here.tags.includes('market') && p.gold > 10 && p.food < 3) { const had = p.food; run('buy food 3'); if (p.food > had) continue; } // none to be had: move on
          if (p.food >= 3) { toward(promised.location); continue; }
        } else if (k === 'deliver' && r.target) { toward(w.npcs[r.target]?.location ?? here.id); if (w.npcs[r.target]?.location === g.here.id) run(`talk ${r.target}`); continue; }
        else if (WHERE[k] && p.maxHp + p.attack * 3 > 50) { if (here.id !== WHERE[k]) { toward(WHERE[k]); continue; } run(k === 'barrow' ? 'delve' : k === 'bandits' ? 'attack' : 'hunt'); continue; }
      }
      // A life, not just errands: settle, take a companion, see their story through, choose sides.
      if (here.kind === 'village') {
        for (const n of living(w).filter((x) => x.location === here.id)) {
          const choices = choicesFor(g, n).filter((c) => c.enabled);
          const has = (k: string) => choices.some((c) => c.key === k);
          if (has('settle') && !Object.keys(w.flags).some((k) => k.startsWith('house:')) && p.gold >= 140) (talkChoice(n.id, 'settle'), did.add('settled'));
          else if (has('propose')) (talkChoice(n.id, 'propose'), did.add('married'));
          else if (has('move-in')) (talkChoice(n.id, 'move-in'), did.add('moved in'));
          else if (has('recruit') && !p.companion && n.opinion >= 30 && rng(5) < 0.6) (talkChoice(n.id, 'recruit'), did.add('companion'));
          // A trade of its own: take one on, turn up for shifts, rise through the ranks.
          if (has('career:hire') && rng(18) < 0.25) (talkChoice(n.id, 'career:hire'), did.add('took a trade'));
          if (has('career:shift') && rng(19) < 0.8) {
            const before = p.career?.rank ?? 0;
            talkChoice(n.id, 'career:shift');
            if ((p.career?.rank ?? 0) > before) did.add(`promoted to ${p.career!.rank}`);
          }
          // Ways of talking, and learning new ones.
          if (rng(21 + n.id.length) < 0.08) talkChoice(n.id, rng(22) < 0.5 ? 'way:persuade' : 'way:intimidate');
          const lesson = choices.find((c) => c.key.startsWith('learn:'));
          if (lesson && p.gold > 70 && rng(23) < 0.15) (talkChoice(n.id, lesson.key), did.add(`learned ${lesson.key.slice(6)}`));
          const job = choices.find((c) => c.key.startsWith('job:') && c.key !== 'job:lamps');
          if (job && p.gold < 150 && rng(10) < 0.25) (talkChoice(n.id, job.key), did.add('odd job'));
          const dl = choices.filter((c) => c.key.startsWith('dl:'));
          if (dl.length) (talkChoice(n.id, dl[Math.floor(rng(6) * dl.length)].key), did.add('dilemma'));
        }
        if (owns(w, here.id) && p.home === here.id) {
          const have = String(w.flags[`furnish:${here.id}`] ?? '').split(',');
          const next = FURNISHINGS.find((f) => !have.includes(f.id) && !f.needs && p.gold >= f.price + 40);
          if (next) (run(`furnish ${next.id}`), did.add('furnished'));
          if (have.includes('garden') && rng(7) < 0.2) run('fetch food');
          if (p.gold > 120) run(`store gold ${p.gold - 80}`);
        }
      }
      // Evenings in a village: now and then do the lamp rounds; and if there's a fire-setter about, sit up for them.
      if (here.kind === 'village' && w.minute < 17 * 60 && rng(16) < 0.06) run('wait until evening');
      if (here.kind === 'village' && w.minute >= 17 * 60 && w.minute < 20 * 60 && rng(11) < 0.5) {
        onMap('lamps', () => {
          const s = g.getScene()!;
          const keeper = s.actors.map((a) => w.npcs[a.id]).find((n) => n && choicesFor(g, n).some((c) => c.key === 'job:lamps' && c.enabled));
          if (!keeper) return;
          talkChoice(keeper.id, 'job:lamps');
          const gold = p.gold;
          for (const i of lampCells(s)) {
            if (s.lit.has(i)) continue;
            const b = besideCell(i);
            if (b) g.perform(() => useOption(s, i % s.grid.w, Math.floor(i / s.grid.w), 'lamp'));
          }
          if (p.gold > gold) did.add('lamp rounds');
        });
      }
      // Very rarely, the bot misbehaves: strikes a flint by a haystack, then owns up — or doesn't.
      if (here.kind === 'village' && rng(14) < 0.004) {
        onMap('arson', () => {
          const s = g.getScene()!;
          const stack = [...s.props].find(([, q]) => q.kind === 'haystack' || q.kind === 'woodpile');
          if (!stack || !besideCell(stack[0]) || !burnTarget(s)) return;
          g.perform(() => s.burn());
          did.add('arson');
          waitOut(200, () => s.blazes.size === 0);
          const a = accusation(w, here.id);
          const law = a && w.npcs[a.law];
          if (law?.location === here.id && rng(15) < 0.5) (talkChoice(law.id, 'confess-arson'), did.add('owned up'));
        });
      }
      if (p.companion) {
        const t = w.flags[`thread:${p.companion}`];
        if (typeof t === 'string' && t.includes('"told"')) did.add('story told');
        if (typeof t === 'string' && t.includes('"done"')) did.add('story done');
      }
      if (here.id === 'pass' && (w.threats.pass ?? 0) >= 15 && p.gold > 60 && w.flags.tollPaid !== w.day) (run('parley'), did.add('toll'));
      // Now and then, a trip up into the Greyfells — or wherever a companion's story leads.
      if (!promised && p.gold > 90 && !did.has('toll') && (w.threats.pass ?? 0) >= 15 && rng(8) < 0.03) {
        toward('pass');
        continue;
      }
      const story = p.companion ? w.flags[`thread:${p.companion}`] : undefined;
      if (!promised && typeof story === 'string' && story.includes('"told"')) {
        const t = JSON.parse(story) as { kind: string; target?: string };
        const dest = ({ highlands: 'highmoor', stones: 'stones', barrow: 'barrow', grave: w.graves.find((x) => x.npc === t.target)?.loc, mend: w.npcs[t.target ?? '']?.location, sweetheart: w.npcs[t.target ?? '']?.location } as Record<string, string | undefined>)[t.kind];
        if (dest && dest !== here.id && rng(9) < 0.5) {
          toward(dest);
          continue;
        }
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
      did: [...did],
      samples,
      warnings: balanceWarnings(samples),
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
    console.log(`   did: ${r.did.join(', ') || 'nothing much'}`);
    const at = (s: Sample) => `day ${String(s.day).padStart(3)}: ${String(s.people).padStart(3)} people · hungriest ${String(Math.round(s.food)).padStart(3)} food · prosperity ${String(s.prosperity).padStart(3)} · ${String(s.gold).padStart(4)}g · ${Object.entries(s.threats).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}`;
    for (const s of r.samples.filter((_, i) => i % 5 === 0 || i === r.samples.length - 1)) console.log(`   ${at(s)}`);
    for (const wn of r.warnings) console.log(`   ⚠ ${wn}`);
  }
  const never = content.rules.filter((r) => !total[r.id]).map((r) => r.id);
  console.log(`\nRules that never fired in ${runs} × ${days} days: ${never.join(', ') || 'none'}`);
  console.log(`Busiest rules: ${Object.entries(total).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
