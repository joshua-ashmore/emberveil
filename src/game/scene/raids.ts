// Raids on a town: raiders coming in, looting, and how it ends.

import { applyRaid } from '../../content/rules/threats.ts';
import { applyScorch } from '../../content/rules/veil.ts';
import type { Point } from '../../engine/map.ts';
import { DIRS, distanceField } from '../../engine/map.ts';
import { Rng } from '../../engine/rng.ts';
import { clamp, news, record, remember, residents } from '../../engine/world.ts';
import { manhattan } from './util.ts';
import { stunned } from './moves.ts';
import { noticed } from './stealth.ts';
import type { Scene, Actor, Spec } from '../scene.ts';

/** If the simulation sent raiders while you're here, they come in along the roads. */
export function checkRaid(scene: Scene) {
  const w = scene.g.w;
  const n = w.flags[`raid:${scene.loc}`];
  if (typeof n !== 'number') return;
  if (scene.raid && scene.raid.day !== w.day) return scene.resolveRaid(true);
  if (scene.raid) return;
  const kind = w.flags[`raidKind:${scene.loc}`] === 'wights' ? 'wights' : 'bandits';
  scene.raid = { day: w.day, total: n, looted: 0, killed: 0, kind };
  const rng = scene.g.rng;
  const targets = [scene.points.m, ...Object.keys(scene.buildings).filter((pt) => !scene.burned(pt)).map((pt) => scene.doorFronts[pt] ?? scene.points[pt])].filter(Boolean);
  for (let i = 0; i < n; i++) {
    const road = rng.pick(scene.exits)!;
    const p = scene.nearestFree(road, false);
    const spec: Spec =
      kind === 'wights'
        ? { name: 'an ember-wight', glyph: 'e', hp: 12, attack: 5, gold: 0, raider: true }
        : { name: 'a raider', glyph: 'b', hp: 9, attack: 4, gold: rng.int(2, 6), flees: 0.3, raider: true };
    scene.actors.push({ id: `raid${i}`, kind: 'monster', x: p.x, y: p.y, glyph: spec.glyph, name: spec.name, hp: spec.hp, maxHp: spec.hp, attack: spec.attack, gold: spec.gold, spec, goal: rng.pick(targets) });
  }
  scene.sounds.push('bell');
  scene.g.say(
    kind === 'wights'
      ? 'Figures walk in out of the dark, burning without fire — ember-wights! Stop them before they touch the houses.'
      : 'Shouts in the dark — raiders are in the town! Stop them before they reach the stores.',
  );
}

export function raidersAct(scene: Scene): boolean {
  const raiders = scene.hostiles.filter((a) => a.spec?.raider);
  if (!raiders.length) return true;
  const toPlayer = distanceField(scene.grid, { x: scene.px, y: scene.py }, (x, y) => scene.passable(x, y));
  for (const m of raiders) {
    if (stunned(scene, m)) continue;
    const dp = toPlayer[scene.grid.idx(m.x, m.y)];
    const running = m.carrying || (m.spec?.flees && m.hp <= m.maxHp * m.spec.flees);
    if (!running && dp >= 0 && dp <= 6 && noticed(scene, m)) m.awake = true;
    if (m.awake && !running) {
      if (dp === 1) {
        if (!scene.hitPlayer(m)) return false;
      } else scene.stepAlong(m, toPlayer, -1);
      continue;
    }
    const goal = running ? scene.nearestExit(m) : m.goal!;
    const field = distanceField(scene.grid, goal, (x, y) => scene.passable(x, y) || (x === goal.x && y === goal.y));
    const d = field[scene.grid.idx(m.x, m.y)];
    if (running && d === 0) {
      scene.actors = scene.actors.filter((a) => a !== m); // got away
      continue;
    }
    if (!running && d <= 1) {
      m.carrying = true;
      scene.raid!.looted++;
      if (scene.visible[scene.grid.idx(m.x, m.y)]) scene.g.say(scene.raid!.kind === 'wights' ? 'An ember-wight lays its hand on a doorframe, and the wood begins to smoulder.' : 'A raider breaks in and comes out with a sack of grain!');
      continue;
    }
    scene.stepAlong(m, field, -1);
  }
  if (!scene.hostiles.some((a) => a.spec?.raider)) scene.resolveRaid(false);
  return true;
}

export function nearestExit(scene: Scene, m: Point): Point {
  return [...scene.exits].sort((a, b) => manhattan(a, m) - manhattan(b, m))[0];
}

export function stepAlong(scene: Scene, m: Actor, field: Int16Array, dir: 1 | -1) {
  const d = field[scene.grid.idx(m.x, m.y)];
  const next = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find(
    (p) => field[scene.grid.idx(p.x, p.y)] === d + dir && (scene.free(p.x, p.y) || (scene.isExit(p.x, p.y) && !scene.actorAt(p.x, p.y) && !(p.x === scene.px && p.y === scene.py))),
  );
  if (next) Object.assign(m, next);
}

/** The raid ends: the simulation learns how it went. `abandoned` = you left, or day broke. */
export function resolveRaid(scene: Scene, abandoned: boolean) {
  const w = scene.g.w;
  const r = scene.raid;
  if (!r) return;
  const remaining = scene.hostiles.filter((a) => a.spec?.raider);
  scene.actors = scene.actors.filter((a) => !a.spec?.raider);
  const looted = abandoned ? r.looted + remaining.filter((a) => !a.carrying).length : r.looted;
  const share = clamp(looted / r.total, 0, 1);
  const defended = r.killed > 0;
  const line = (r.kind === 'wights' ? applyScorch : applyRaid)(w, new Rng(w), w.locations[scene.loc], share, defended);
  news(w, scene.loc, line);
  if (!abandoned) w.news[w.news.length - 1].heard = true;
  if (defended) {
    const foe = r.kind === 'wights' ? 'the ember-wights' : 'the raiders';
    const text = share === 0 ? `you drove ${foe} out of ${w.locations[scene.loc].name} single-handed` : `you fought ${foe} in ${w.locations[scene.loc].name}`;
    w.flags['deed:defended'] = true;
    record(w, `${text[0].toUpperCase()}${text.slice(1)} on day ${r.day}.`.replace(/^You/, 'You'));
    for (const n of residents(w, scene.loc)) remember(w, n, { weight: share === 0 ? 14 : 7, text, id: `raid:${scene.loc}:${r.day}` });
  }
  delete w.flags[`raid:${scene.loc}`];
  delete w.flags[`raidKind:${scene.loc}`];
  scene.raid = undefined;
  if (!abandoned) scene.g.say(line);
}

/** Leaving mid-raid: whatever was still going on happens without you. */
export function abandon(scene: Scene) {
  if (scene.raid) scene.resolveRaid(true);
}
