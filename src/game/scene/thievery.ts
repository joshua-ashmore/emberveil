// Locks, strongboxes, pockets — and raising your hand against townsfolk.

import { guildProgress } from '../guild.ts';
import { practise, skillLevel } from '../skills.ts';
import { makeItem } from '../../content/items.ts';
import type { Point } from '../../engine/map.ts';
import { is, living } from '../../engine/world.ts';
import { dismiss } from '../companion.ts';
import { commitCrime } from '../crime.ts';
import { bolted } from '../standing.ts';
import { gain } from '../gear.ts';
import { manhattan } from './util.ts';
import { KEPT, PUBLIC, kindOf } from './buildings.ts';
import type { Scene } from '../scene.ts';

/** Doors are locked at night on homes, the forge and the hall — not the inn, not the chapel. */
export function isLocked(scene: Scene, x: number, y: number): boolean {
  if (scene.kind !== 'town') return false;
  const pt = scene.doorOf.get(scene.grid.idx(x, y));
  if (!pt || PUBLIC.has(kindOf(scene, pt)) || scene.unlocked.has(`${x},${y}`) || scene.burned(pt)) return false;
  // Robbed once, they bolt the door day and night.
  if (bolted(scene.g.w, scene.loc, pt)) return true;
  if (!(scene.hour >= 22 || scene.hour < 6)) return false;
  const lived = living(scene.g.w).some((n) => n.home === scene.loc && scene.homeOf(n) === pt);
  return lived || KEPT.has(kindOf(scene, pt));
}

/** Every lived-in home keeps a locked strongbox. It refills by the week. */
export function placeStrongboxes(scene: Scene) {
  if (scene.kind !== 'interior' || !scene.plan!.box) return;
  const w = scene.g.w;
  const pt = scene.building!;
  const week = Math.floor(w.day / 7);
  if (PUBLIC.has(scene.plan!.kind)) return;
  const lived = living(w).some((n) => n.home === scene.loc && scene.homeOf(n) === pt);
  if (!lived || w.flags[`box:${scene.loc}:${pt}`] === week) return;
  scene.pickups.push({ ...scene.plan!.box, id: `box:${scene.loc}:${pt}`, kind: 'box', owner: pt, locked: true });
}

export function offerPick(scene: Scene, t: Point & { what: 'door' | 'chest' | 'box' }) {
  scene.prompt = { pick: t };
  const n = scene.g.w.player.goods.lockpick ?? 0;
  scene.g.say(n ? `Locked. Press Y to pick the lock (${n} lockpick${n === 1 ? '' : 's'}).` : `Locked. You'd need a lockpick — someone in Millbrook might know where to get one.`);
}

export function pickLock(scene: Scene, t: Point & { what: 'door' | 'chest' | 'box' }) {
  const w = scene.g.w;
  const p = w.player;
  if (!(p.goods.lockpick > 0)) return void scene.g.say("You'll need a lockpick.");
  const doorPt = t.what === 'door' ? scene.doorOf.get(scene.grid.idx(t.x, t.y)) : undefined;
  const barred = !!doorPt && bolted(w, scene.loc, doorPt);
  const chance = Math.max(0.1, Math.min(0.95, 0.45 + (p.thief ?? 0) * 0.06 - (t.what === 'door' ? 0 : 0.05) - (barred ? 0.2 : 0)));
  if (scene.g.rng.chance(chance)) {
    p.thief = Math.min(10, (p.thief ?? 0) + 0.5);
    scene.g.say('The lock gives with a soft click.');
    if (t.what === 'door') scene.unlocked.add(`${t.x},${t.y}`);
    else {
      const box = scene.pickups.find((q) => q.x === t.x && q.y === t.y);
      if (box) {
        box.locked = false;
        scene.take(box);
      }
    }
  } else if (scene.g.rng.chance(0.35)) {
    p.goods.lockpick--;
    scene.g.say('Snap — the pick breaks in the lock.');
  } else scene.g.say("The pins won't set. You could try again.");
  // Noise in the night can wake someone inside.
  if (barred && scene.g.rng.chance(0.5)) scene.g.say('The dog on the step starts barking.');
  if (scene.peopled && (scene.night || barred) && scene.g.rng.chance(barred ? 0.55 : 0.2)) {
    const pt = t.what === 'door' ? scene.doorOf.get(scene.grid.idx(t.x, t.y)) : scene.pickups.find((q) => q.x === t.x && q.y === t.y)?.owner ?? scene.buildingAt(t.x, t.y);
    const sleeper = living(w).find((n) => n.location === scene.loc && n.home === scene.loc && pt && scene.homeOf(n) === pt);
    if (sleeper) {
      scene.g.say(`Inside, ${sleeper.name} wakes and shouts!`);
      commitCrime(scene.g, scene, t.what === 'door' ? 'trespass' : 'theft', sleeper, [sleeper]);
    }
  }
  scene.endTurn(1);
}

export function buildingAt(scene: Scene, x: number, y: number): string | undefined {
  for (const [pt, cells] of Object.entries(scene.buildings)) if (cells.has(scene.grid.idx(x, y))) return pt;
  return undefined;
}

/** Lift a purse from someone next to you. */
export function pickpocket(scene: Scene, id: string) {
  const w = scene.g.w;
  const p = w.player;
  const a = scene.actors.find((x) => x.id === id);
  const n = w.npcs[id];
  if (!a || !n || manhattan(a, { x: scene.px, y: scene.py }) !== 1) return void scene.g.say('You need to be right next to them.');
  if (n.traits.includes('child')) return void scene.g.say('Not from a child.');
  if (a.ally) return void scene.g.say('Not from your own companion.');
  if (w.flags[`picked:${id}`] === w.day) return void scene.g.say(`${n.name}'s purse is already lighter today.`);
  const asleep = scene.peopled && /asleep|senseless/.test(scene.activity(n).label);
  const chance = Math.max(0.1, Math.min(0.95, 0.5 + (p.thief ?? 0) * 0.05 + skillLevel(w, 'sleight') * 0.05 + (asleep ? 0.3 : 0) + (scene.night ? 0.1 : 0) - (n.traits.includes('brave') ? 0.1 : 0)));
  practise(scene.g, 'sleight', 2);
  scene.prompt = undefined;
  scene.effects = [];
  if (scene.g.rng.chance(chance)) {
    w.flags[`picked:${id}`] = w.day;
    p.thief = Math.min(10, (p.thief ?? 0) + 0.5);
    const rich = ['elder', 'innkeeper', 'smith', 'peddler', 'captain'].includes(n.role) ? 2 : 1;
    const gold = scene.g.rng.int(2, 10) * rich;
    p.gold += gold;
    scene.g.say(`Your fingers find ${n.name}'s purse. (+${gold} gold)`);
    if (is(n, 'kindled')) {
      p.goods[`token:${n.id}`] = 1;
      w.flags[`known:${n.id}`] = true;
      scene.g.say(`Tucked in with the coins: a little token, warm to the touch, carved with a flame. ${n.name} is one of the Kindled.`);
    } else if (scene.g.rng.chance(0.12)) gain(scene.g, makeItem(w, scene.g.rng, 1, scene.g.rng.chance(0.5) ? 'potion' : 'trinket'), 'And');
    const seen = commitCrime(scene.g, scene, 'pickpocket', n, []);
    guildProgress(scene.g, 'purse', { loc: scene.loc }, seen);
  } else {
    scene.g.say(`${n.name} catches your wrist. "What do you think you're doing?"`);
    commitCrime(scene.g, scene, 'pickpocket', n, [n]);
  }
  scene.endTurn(1);
}

/** Turn on someone. They fight back; beaten, they beg; others run or join in. */
export function attackPerson(scene: Scene, id: string) {
  const a = scene.actors.find((x) => x.id === id);
  const n = scene.g.w.npcs[id];
  if (!a || !n) return;
  if (n.traits.includes('child')) return void scene.g.say("You can't bring yourself to.");
  if (a.ally) return void dismiss(scene.g, '"You\'d raise a hand to me? We\'re done."');
  if (manhattan(a, { x: scene.px, y: scene.py }) !== 1) return void scene.g.say(`You need to be next to ${n.name}.`);
  scene.effects = [];
  const first = a.kind === 'npc';
  scene.provoke(id);
  if (first) commitCrime(scene.g, scene, 'assault', n, [n]);
  scene.attack(a);
  scene.endTurn(1);
}

/** A townsperson becomes a foe: they fight back, and nearby folk flee. */
export function provoke(scene: Scene, id: string) {
  const a = scene.actors.find((x) => x.id === id);
  const n = scene.g.w.npcs[id];
  if (!a || !n || a.kind === 'monster') return;
  const brave = n.traits.includes('brave');
  const [hp, attack] = n.role === 'captain' ? [30, 7] : n.role === 'smith' ? [22, 6] : n.role === 'hunter' ? [18, 5] : n.age > 60 ? [8, 2] : [12, 3];
  Object.assign(a, { kind: 'monster', hp: hp + (brave ? 6 : 0), maxHp: hp + (brave ? 6 : 0), attack: attack + (brave ? 1 : 0), gold: scene.g.rng.int(0, 6), awake: true, citizen: true, spec: { name: n.name, glyph: a.glyph, hp, attack, gold: 0, npc: id } });
  scene.panicUntil = scene.turnNo + 40;
}

/** Back to being a person (spared, or the fight is over). */
export function pacify(scene: Scene, id: string) {
  const a = scene.actors.find((x) => x.id === id);
  if (!a) return;
  Object.assign(a, { kind: 'npc', citizen: false, yielded: false, awake: false });
  delete a.spec;
}
