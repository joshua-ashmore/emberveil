// The night fires, on the map: on one of their nights the culprit slips out after the inn shuts, makes for
// a haystack or a woodpile, and sets it alight. If you're up and they're in sight when the spark catches,
// you've seen who it is.

import type { Point } from '../../engine/map.ts';
import { DIRS, distanceField } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { fireNight, firebugFire, saveFirebug } from '../../content/firebug.ts';
import { burnable, burningAt, ignite } from './fire.ts';
import type { PropKind } from './props.ts';
import type { Scene, Actor } from '../scene.ts';
import { NEIGHBOURS8, manhattan } from './util.ts';

const TINDER = new Set<PropKind>(['haystack', 'woodpile', 'crates', 'cart', 'sacks', 'fishrack', 'nets', 'hides', 'washing']);

/** Tonight's target: a pile of something that burns, chosen afresh each fire night. */
export function firebugTarget(scene: Scene): number | undefined {
  const f = fireNight(scene.g.w);
  if (!f || f.loc !== scene.loc) return undefined;
  const g = scene.grid;
  const home = scene.homeOf(scene.g.w.npcs[f.culprit]);
  const cands = [...scene.props]
    .filter(([i, p]) => TINDER.has(p.kind) && !burningAt(scene, i % g.w, Math.floor(i / g.w)) && burnable(scene, i % g.w, Math.floor(i / g.w)))
    .filter(([i]) => !(scene.buildings[home] && [...scene.buildings[home]].some((j) => manhattan({ x: j % g.w, y: Math.floor(j / g.w) }, { x: i % g.w, y: Math.floor(i / g.w) }) <= 2)))
    .map(([i]) => i);
  if (!cands.length) return undefined;
  const k = f.fires * 7 + f.last * 13;
  return cands[((k % cands.length) + cands.length) % cands.length];
}

/** Is this person the culprit, and is tonight their night? */
export function onTheProwl(scene: Scene, n: NPC): boolean {
  const f = fireNight(scene.g.w);
  return !!f && f.loc === scene.loc && f.culprit === n.id && firebugTarget(scene) !== undefined && !scene.raid && !scene.blazes.size;
}

/** The street cell beside tonight's target. */
export function prowlSpot(scene: Scene): Point | undefined {
  const i = firebugTarget(scene);
  if (i === undefined) return undefined;
  const at = { x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) };
  return DIRS.map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).find((q) => scene.passable(q.x, q.y));
}

/** Beside the target: strike. Returns true if that was their turn. */
export function prowl(scene: Scene, a: Actor, n: NPC): boolean {
  if (!onTheProwl(scene, n)) return false;
  const i = firebugTarget(scene)!;
  const W = scene.grid.w;
  const at = { x: i % W, y: Math.floor(i / W) };
  if (!NEIGHBOURS8.some(([dx, dy]) => a.x + dx === at.x && a.y + dy === at.y)) return false;
  const what = burnable(scene, at.x, at.y)!;
  ignite(scene, { x: at.x, y: at.y, cell: i }, 14);
  const w = scene.g.w;
  const f = fireNight(w)!;
  const seen = scene.visible[scene.grid.idx(a.x, a.y)] === 1 && manhattan(a, { x: scene.px, y: scene.py }) <= 9 && !scene.away;
  firebugFire(w, f, what.name, true);
  if (seen) {
    f.seen = true;
    saveFirebug(w, f);
    scene.g.say(`In the dark you see ${n.name} crouch by ${what.name}. A scrape of flint, a flicker — and ${n.name} is running for home.`);
  }
  return true;
}

/** Waiting in big steps: the culprit still walks a step a minute toward tonight's target. */
export function prowlCatchUp(scene: Scene, minutes: number) {
  if (scene.kind !== 'town') return;
  const f = fireNight(scene.g.w);
  if (!f || f.loc !== scene.loc) return;
  // You're up on the streets tonight: the fire happens here, where you can see it, not off the map.
  const w = scene.g.w;
  w.flags.firebugWatched = w.minute < 3 * 60 ? w.day : w.day + 1;
  if (minutes <= 1) return;
  const n = scene.g.w.npcs[f.culprit];
  const a = scene.actors.find((x) => x.id === n.id);
  if (!a) return;
  for (let k = 1; k < minutes; k++) {
    if (!onTheProwl(scene, n)) return;
    if (prowl(scene, a, n)) return;
    const goal = prowlSpot(scene);
    if (!goal) return;
    const field = distanceField(scene.grid, goal, (x, y) => scene.passable(x, y));
    const d = field[scene.grid.idx(a.x, a.y)];
    if (d <= 0) continue;
    const step = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] === d - 1 && scene.free(p.x, p.y));
    if (!step) return;
    Object.assign(a, step);
  }
}
