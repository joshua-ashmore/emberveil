// The street lamps: lit or out, and someone whose job it is. Each town has a lamplighter who goes round
// at dusk lighting every lamp and again at dawn putting them out. Lose the lamplighter and the lamps stay
// however they were last left. You can light or snuff any lamp yourself by walking into it — though
// putting the town's lamps out after dark won't make you friends.

import type { Point } from '../../engine/map.ts';
import { DIRS, distanceField } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { living, remember } from '../../engine/world.ts';
import { witnesses } from '../crime.ts';
import type { Scene, Actor } from '../scene.ts';
import { manhattan } from './util.ts';
import { dawnHour, duskHour } from '../../content/rules/calendar.ts';
import { lampJobCheck, lampJobLapsed } from '../jobs.ts';

const WHO = ['labourer', 'apprentice', 'guard', 'farmhand', 'carter', 'netmaker', 'peddler', 'miner', 'shepherd', 'woodcutter', 'fisher', 'hunter'];

/** Whose job the lamps are in this town. */
export function lamplighter(scene: Scene): NPC | undefined {
  const folk = living(scene.g.w)
    .filter((n) => n.home === scene.loc && !n.traits.includes('child') && n.age >= 14 && !n.status.includes('bandit') && !n.status.includes('companion'))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const role of WHO) {
    const n = folk.find((x) => x.role === role);
    if (n) return n;
  }
  return undefined;
}

export const lampCells = (scene: Scene) => [...scene.props].filter(([, p]) => p.kind === 'lamp').map(([i]) => i);

const hourOf = (scene: Scene) => scene.g.w.minute / 60;

/** Which way the lamps should be going right now: lit at dusk, out at dawn, otherwise left alone. */
export function lampDuty(scene: Scene): 'light' | 'snuff' | undefined {
  const h = hourOf(scene);
  const day = scene.g.w.day;
  if (h >= duskHour(day) - 0.5 && h < 23) return 'light';
  if (h >= dawnHour(day) + 0.5 && h < dawnHour(day) + 3) return 'snuff';
  return undefined;
}

const needs = (scene: Scene, i: number, duty: 'light' | 'snuff') => (duty === 'light' ? !scene.lit.has(i) : scene.lit.has(i));

/** On arriving: the lamps as they were left, or as the lamplighter will have set them since. */
export function settleLamps(scene: Scene) {
  const w = scene.g.w;
  const mem = (w.maps[scene.loc] ??= {});
  const now = w.day * 1440 + w.minute;
  const all = lampCells(scene);
  const h = hourOf(scene);
  const night = h >= duskHour(w.day) + 1 || h < dawnHour(w.day);
  const day = h >= dawnHour(w.day) + 3 && h < duskHour(w.day) - 0.5;
  const keeper = lamplighter(scene);
  let lit: number[];
  if (mem.lamps === undefined) lit = night && keeper ? all : [];
  else {
    lit = mem.lamps ? mem.lamps.split(',').map(Number).filter((i) => all.includes(i)) : [];
    if (keeper && now - (mem.lampsAt ?? 0) > 60) lit = night ? all : day ? [] : lit;
  }
  scene.lit = new Set(lit);
  saveLamps(scene);
}

export function saveLamps(scene: Scene) {
  const w = scene.g.w;
  const mem = (w.maps[scene.loc] ??= {});
  mem.lamps = [...scene.lit].join(',');
  mem.lampsAt = w.day * 1440 + w.minute;
}

function setLamp(scene: Scene, i: number, on: boolean) {
  if (on) scene.lit.add(i);
  else scene.lit.delete(i);
  saveLamps(scene);
}

/** You walk into a lamp: light it, or pinch it out. */
export function playerToggle(scene: Scene, i: number) {
  const on = !scene.lit.has(i);
  setLamp(scene, i, on);
  if (on) lampJobCheck(scene.g);
  const dark = scene.night || hourOf(scene) >= duskHour(scene.g.w.day) || hourOf(scene) < dawnHour(scene.g.w.day);
  if (on) return scene.g.say(dark ? 'You open the little glass door and light the lamp. Warm light spills over the street.' : 'You light the lamp. It looks pale and small in the daylight.');
  scene.g.say(dark ? 'You pinch out the wick. The street goes dark around you.' : 'You put out the lamp.');
  if (!dark) return;
  const p = { x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) };
  const seen = witnesses(scene, p);
  if (seen.length) {
    const n = seen[0];
    const a = scene.actors.find((x) => x.id === n.id);
    if (a) scene.say(a, scene.g.rng.pick(['Oi! Leave the lamps be.', 'What are you doing to that lamp?', "Who'll see to light it again, eh?"])!);
    remember(scene.g.w, n, { weight: -2, text: 'you put out the street lamps', id: `lamps:${scene.g.w.day}` });
  }
}

/** For the lamplighter: the street cell beside the nearest lamp that still wants doing. */
export function nextLamp(scene: Scene, n: NPC): Point | undefined {
  const duty = lampDuty(scene);
  if (!duty) return undefined;
  const a = scene.actors.find((x) => x.id === n.id);
  const from = a ?? scene.points[scene.town!.spawn];
  const W = scene.grid.w;
  const todo = lampCells(scene)
    .filter((i) => needs(scene, i, duty))
    .map((i) => ({ x: i % W, y: Math.floor(i / W) }))
    .sort((p, q) => manhattan(p, from) - manhattan(q, from));
  for (const lamp of todo) {
    const beside = DIRS.map(([dx, dy]) => ({ x: lamp.x + dx, y: lamp.y + dy })).find((q) => scene.passable(q.x, q.y));
    if (beside) return beside;
  }
  return undefined;
}

/** Is there lamp work for this person right now? */
export function onRounds(scene: Scene, n: NPC): 'light' | 'snuff' | undefined {
  const duty = lampDuty(scene);
  if (!duty || scene.raid || scene.blazes.size) return undefined;
  if (lamplighter(scene)?.id !== n.id) return undefined;
  if (scene.g.w.flags[`lampjob:${scene.loc}`] !== undefined && duty === 'light') return undefined; // you're doing it tonight
  return lampCells(scene).some((i) => needs(scene, i, duty)) ? duty : undefined;
}

/** The lamplighter, standing beside a lamp that wants doing, does it. Returns true if that was their turn. */
export function tendLamp(scene: Scene, a: Actor, n: NPC): boolean {
  const duty = onRounds(scene, n);
  if (!duty) return false;
  const W = scene.grid.w;
  const lamp = lampCells(scene).find((i) => needs(scene, i, duty) && manhattan({ x: i % W, y: Math.floor(i / W) }, a) === 1);
  if (lamp === undefined) return false;
  setLamp(scene, lamp, duty === 'light');
  if (scene.g.rng.chance(0.25)) scene.say(a, duty === 'light' ? scene.g.rng.pick(['There we are.', 'Light against the dark.', 'One more.'])! : scene.g.rng.pick(['Morning.', "That's another day.", 'Out you go.'])!, 4);
  return true;
}

/**
 * Time passing in big steps (waiting ten minutes a turn): the lamplighter still walks a step a minute and
 * does each lamp they reach, rather than crawling one step per turn while the evening goes by.
 */
export function catchUpRounds(scene: Scene, minutes: number) {
  if (scene.kind !== 'town') return;
  if (scene.g.w.flags[`lampjob:${scene.loc}`] !== undefined && lampJobLapsed(scene.g)) lampJobCheck(scene.g); // too late: the job lapses
  if (minutes <= 1) return;
  const n = lamplighter(scene);
  const a = n && scene.actors.find((x) => x.id === n.id);
  if (!n || !a) return;
  for (let k = 1; k < minutes; k++) {
    if (!onRounds(scene, n)) return;
    if (tendLamp(scene, a, n)) continue;
    const goal = nextLamp(scene, n);
    if (!goal) return;
    const field = distanceField(scene.grid, goal, (x, y) => scene.passable(x, y));
    const d = field[scene.grid.idx(a.x, a.y)];
    if (d <= 0) continue;
    const step = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] === d - 1 && scene.free(p.x, p.y));
    if (!step) return;
    Object.assign(a, step);
  }
}
