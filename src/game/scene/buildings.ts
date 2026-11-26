// Buildings in a town, seen from the street: roofs you can't see through, doors you walk through, and the
// people who go in and out of them. While you're inside one, the town carries on in the background.

import { guessKind } from '../../engine/interior.ts';
import type { BuildingKind } from '../../engine/interior.ts';
import type { Point } from '../../engine/map.ts';
import { DIRS } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { initial } from './util.ts';
import type { Scene } from '../scene.ts';

/** Open to anyone at any hour: the inn, the chapel, the barn and smokehouse where travellers sleep. */
export const PUBLIC = new Set<BuildingKind>(['inn', 'chapel', 'barn', 'smokehouse']);
/** Locked at night even with no one living there. */
export const KEPT = new Set<BuildingKind>(['forge', 'hall', 'guardhouse', 'mill']);

export function kindOf(scene: Scene, pt: string): BuildingKind {
  const t = scene.town!;
  return t.kinds?.[pt] ?? guessKind(t.buildings[pt] ?? '');
}

/** Find each building's door, and the street cell in front of it. */
export function findDoors(scene: Scene) {
  for (const [pt, cells] of Object.entries(scene.buildings)) {
    for (const i of cells) {
      if (scene.grid.cells[i] !== '+') continue;
      const door = { x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) };
      const front = DIRS.map(([dx, dy]) => ({ x: door.x + dx, y: door.y + dy })).find((p) => !cells.has(scene.grid.idx(p.x, p.y)) && scene.passable(p.x, p.y));
      if (!front) continue;
      scene.doors[pt] ??= door;
      scene.doorFronts[pt] ??= front;
    }
    for (const i of cells) scene.cellBuilding.set(i, pt);
  }
}

/** Roof over every standing building; a burned one is open to the sky (and walkable ash). */
export function roofOver(scene: Scene) {
  scene.pathVersion++;
  const plan = scene.floorPlan!;
  for (const [pt, cells] of Object.entries(scene.buildings)) {
    const open = scene.burned(pt) || !scene.doors[pt];
    for (const i of cells) {
      const c = plan.cells[i];
      if (c === '#' || c === '+') continue;
      scene.grid.cells[i] = open ? c : 'R';
    }
  }
}

/** The building someone means to be inside right now, if any. */
export function wantBuilding(scene: Scene, n: NPC): string | undefined {
  const visit = scene.visits.get(n.id);
  if (visit !== undefined) {
    if (visit > scene.turnNo && scene.g.w.player.inside === 'n') return 'n'; // calling on you
    scene.visits.delete(n.id);
  }
  const t = scene.targetFor(n);
  const pt = scene.cellBuilding.get(scene.grid.idx(t.x, t.y));
  return pt && scene.doors[pt] && !scene.burned(pt) ? pt : undefined;
}

/** Someone steps out of a building onto the street. */
export function emerge(scene: Scene, id: string) {
  const pt = scene.indoors.get(id);
  scene.indoors.delete(id);
  const n = scene.g.w.npcs[id];
  if (!pt || !n?.alive || n.location !== scene.loc) return;
  const p = scene.nearestFree(scene.doorFronts[pt], true);
  scene.actors.push({ id, kind: 'npc', glyph: initial(n), name: n.name, x: p.x, y: p.y, hp: 1, maxHp: 1, attack: 0, gold: 0 });
}

/** Someone steps in off the street. */
export function goIn(scene: Scene, id: string, pt: string) {
  scene.actors = scene.actors.filter((a) => a.id !== id);
  scene.indoors.set(id, pt);
}

/** People inside who'd rather be elsewhere come out (except where you are: there, they walk to the door). */
export function emergeAll(scene: Scene) {
  const w = scene.g.w;
  for (const [id, pt] of [...scene.indoors]) {
    if (scene.away && w.player.inside === pt) continue;
    const n = w.npcs[id];
    if (!n?.alive || n.location !== scene.loc) {
      scene.indoors.delete(id);
      continue;
    }
    if (wantBuilding(scene, n) !== pt) emerge(scene, id);
  }
}

/** One turn of town life with you indoors: people come and go, raiders do as they please. */
export function background(scene: Scene) {
  scene.turnNo++;
  scene.syncPeople(false);
  scene.visible.fill(0); // you can't see the street, and the street can't see you
  scene.raidersAct();
  scene.moveTownsfolk();
  scene.moveCritters();
  for (const [id, b] of scene.barks) if (b.until < scene.turnNo) scene.barks.delete(id);
}

/** Back out on the street, in front of the door you went in by. */
export function comeOut(scene: Scene) {
  scene.away = false;
  const p = scene.nearestFree({ x: scene.px, y: scene.py }, true);
  scene.px = p.x;
  scene.py = p.y;
  scene.addCompanion(false);
  scene.updateView();
}

/** Names of the people you know to be inside a building. */
export function whoInside(scene: Scene, pt: string): string[] {
  const w = scene.g.w;
  return [...scene.indoors].filter(([, b]) => b === pt).map(([id]) => w.npcs[id]?.name).filter((x): x is string => !!x);
}

export function doorFrontOf(scene: Scene, pt: string): Point | undefined {
  return scene.doorFronts[pt];
}

/** A burned building: a blackened shell at first, then — if the town can afford it — timber going up. */
export function rebuildStage(scene: Scene, pt: string): 'ruin' | 'scaffold' | undefined {
  const day = scene.g.w.flags[`burned:${scene.loc}:${pt}`];
  if (typeof day !== 'number') return undefined;
  return scene.g.w.day - day >= 8 && scene.g.here.prosperity > 20 ? 'scaffold' : 'ruin';
}

/** The building being rebuilt right now, if any (the first, if several). */
export function beingRebuilt(scene: Scene): string | undefined {
  return Object.keys(scene.buildings).find((pt) => rebuildStage(scene, pt) === 'scaffold');
}
