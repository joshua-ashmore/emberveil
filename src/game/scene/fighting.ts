// Fighting monsters: your blows, theirs, and what falls when they die.

import { closeLead } from '../../content/leads.ts';
import { makeItem } from '../../content/items.ts';
import { DIRS, distanceField } from '../../engine/map.ts';
import { clamp, is, kill, news } from '../../engine/world.ts';
import { defeat } from '../combat.ts';
import { commitCrime } from '../crime.ts';
import { guildProgress } from '../guild.ts';
import { gain } from '../gear.ts';
import { cap } from './util.ts';
import { stunned } from './moves.ts';
import { noticed } from './stealth.ts';
import { leaveBody } from './hunting.ts';
import { check, practise } from '../skills.ts';
import type { Scene, Actor } from '../scene.ts';

export function attack(scene: Scene, m: Actor) {
  const w = scene.g.w;
  const p = w.player;
  const dmg = Math.max(1, scene.g.rng.int(p.attack - 2, p.attack + 2)) + (m.dazed ? 3 : 0);
  m.dazed = false;
  m.hp -= dmg;
  m.awake = true;
  // Someone you've turned on always gets the chance to beg before the killing blow.
  if (m.citizen && !m.yielded && m.hp <= m.maxHp * 0.25) m.hp = Math.max(1, m.hp);
  scene.effects.push({ x: m.x, y: m.y, text: `−${dmg}`, kind: 'hit', by: '@' });
  scene.sounds.push('hit');
  if (m.hp > 0 && !(m.citizen && m.hp <= m.maxHp * 0.25)) {
    scene.g.say(`You strike ${m.name}. (${dmg})`);
    return;
  }
  scene.defeated(m);
}

/** Something you (or your companion) fought is down. */
export function defeated(scene: Scene, m: Actor) {
  const w = scene.g.w;
  if (!m.citizen) w.flags.firstWin ??= w.day;
  const p = w.player;
  if (m.citizen && m.spec?.npc) {
    const n = w.npcs[m.spec.npc];
    if (m.hp > 0 && !m.yielded) {
      m.yielded = true;
      w.pending = { kind: 'yield', npc: n.id, prompt: `${n.name} drops to their knees. "Enough! Please!" Will you SPARE or KILL them?` };
      return void scene.g.say(w.pending.prompt);
    }
    scene.actors = scene.actors.filter((a) => a !== m);
    kill(w, n, 'killed by the traveller', { byPlayer: true });
    scene.g.say(`${n.name} falls, and is still.`);
    const seen = commitCrime(scene.g, scene, 'murder', n, []);
    guildProgress(scene.g, 'kill', { loc: scene.loc, target: n.id }, seen);
    news(w, scene.loc, `${n.name} was killed in ${w.locations[scene.loc].name}.`);
    return;
  }
  scene.actors = scene.actors.filter((a) => a !== m);
  if (scene.wild && !m.spec?.npc && !m.spec?.raider) leaveBody(scene, m, m.name);
  p.gold += m.gold;
  const verb = scene.kind === 'dungeon' ? 'destroy' : m.boss ? 'bring down' : 'cut down';
  scene.g.say(`You ${verb} ${m.name}.${m.gold ? ` (+${m.gold} gold)` : ''}${m.carrying ? ' The stolen grain spills back into the street.' : ''}`);
  if (m.spec?.raider) {
    scene.raid!.killed++;
    if (m.carrying) scene.raid!.looted--;
    if (!scene.hostiles.some((a) => a.spec?.raider)) scene.resolveRaid(false);
    return;
  }
  (w.maps[scene.memKey].killed ??= []).push(m.id);
  const tier = Math.min(5, scene.level + (scene.loc === 'emberdeep' ? 1 : 0));
  if (scene.kind === 'dungeon') {
    if (scene.loc === 'barrow') w.threats.barrow = clamp(w.threats.barrow - 2);
    if (m.boss) {
      scene.g.say(...scene.dungeon!.onBossKilled(w));
      gain(scene.g, makeItem(w, scene.g.rng, 5), 'Among the remains you find');
    } else if (scene.g.rng.chance(0.22)) gain(scene.g, makeItem(w, scene.g.rng, tier), 'It drops');
  } else if (scene.wild) {
    if (scene.loc === 'hollow' && !m.spec?.npc && scene.g.rng.chance(0.15)) gain(scene.g, makeItem(w, scene.g.rng, 2), 'They drop');
    if (m.spec?.lead) scene.g.say(...closeLead(w, m.spec.lead));
    else scene.g.say(...scene.wild.onKill(w, m.spec!));
    if (!scene.hostiles.length) scene.g.say(...(scene.wild.onCleared?.(w) ?? []));
  }
}

/** A foe strikes you. Returns false if you fell. */
export function hitPlayer(scene: Scene, m: Actor): boolean {
  const w = scene.g.w;
  if (scene.dodging && check(scene.g, 'athletics', 0.5)) {
    practise(scene.g, 'athletics');
    scene.effects.push({ x: scene.px, y: scene.py, text: 'miss', kind: 'heal', by: m.id });
    scene.g.say(`You twist aside from ${m.name}.`);
    return true;
  }
  const hit = scene.g.rng.int(Math.ceil(m.attack / 2), m.attack);
  w.player.hp -= hit;
  scene.effects.push({ x: scene.px, y: scene.py, text: `−${hit}`, kind: 'hurt', by: m.id });
  scene.sounds.push('hurt');
  scene.g.say(`${cap(m.name)} hits you. (${hit})`);
  if (w.player.hp > 0) return true;
  w.player.hp = 0;
  scene.g.say(scene.kind === 'dungeon' ? 'You fall among the bones.' : 'You fall, and the world goes dark.');
  scene.abandon();
  defeat(scene.g);
  return false;
}

/** Returns false if the player fell. */
export function monstersAct(scene: Scene): boolean {
  const ok = monstersTurn(scene);
  scene.dodging = false;
  return ok;
}

function monstersTurn(scene: Scene): boolean {
  const field = distanceField(scene.grid, { x: scene.px, y: scene.py }, (x, y) => scene.passable(x, y));
  for (const m of scene.hostiles) {
    if (m.spec?.raider) continue;
    const d = field[scene.grid.idx(m.x, m.y)];
    if (!m.awake && d >= 0 && d <= 9 && noticed(scene, m)) {
      m.awake = true;
      scene.g.say(`${cap(m.name)} ${m.glyph === 'w' && scene.kind === 'wild' ? 'catches your scent' : 'sees you'}, and comes on.`);
      continue;
    }
    if (!m.awake || d < 0) continue;
    if (stunned(scene, m)) continue; // held fast, or picking itself up
    // The wounded may run: a gap opens, and you choose whether to chase.
    if (m.spec?.flees && m.hp <= m.maxHp * m.spec.flees) {
      const away = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] > d && scene.free(p.x, p.y));
      if (away) {
        if (!m.fled) scene.g.say(`${cap(m.name)} ${m.glyph === 'w' ? 'yelps and breaks' : 'breaks'} away, bleeding.`);
        m.fled = true;
        Object.assign(m, away);
        continue;
      }
    }
    if (d === 1 && !(scene.allyActor && scene.g.rng.chance(0.4) && scene.hitAlly(m))) {
      if (!scene.hitPlayer(m)) return false;
    } else if (d === 1) {
      // took a swing at your companion instead
    } else if (!scene.hitAlly(m)) {
      const next = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] === d - 1 && scene.free(p.x, p.y));
      if (next) Object.assign(m, next);
    }
  }
  return true;
}
