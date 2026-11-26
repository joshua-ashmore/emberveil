// Filling wild places and dungeon levels, and the small animals that wander about.

import type { PickupKind, Point } from '../../engine/map.ts';
import { DIRS, generateCaves, generateLevel } from '../../engine/map.ts';
import { Rng } from '../../engine/rng.ts';
import { bolted } from '../standing.ts';
import { openLeads } from '../../content/leads.ts';
import { hash, initial, manhattan } from './util.ts';
import type { Scene, Critter } from '../scene.ts';

export function spawnCritters(scene: Scene) {
  const rng = new Rng({ rngState: (scene.g.w.seed ^ hash(scene.loc.length, scene.level)) >>> 0 });
  const add = (kind: Critter['kind'], ch: string, near: Point | undefined, count: number) => {
    if (!near) return;
    for (let i = 0; i < count; i++) {
      const p = scene.nearestFree({ x: near.x + rng.int(-3, 3), y: near.y + rng.int(-2, 2) }, true);
      scene.critters.push({ kind, ch, x: p.x, y: p.y, home: { ...p } });
    }
  };
  const loc = scene.g.here;
  if (scene.kind === 'town') {
    if (scene.loc === 'ashford') add('chicken', 'c', scene.points.a && { x: scene.points.a.x + 7, y: scene.points.a.y + 2 }, 3);
    add('dog', 'd', scene.points[scene.town!.social], 1);
    if (scene.loc === 'millbrook') add('cat', 'c', scene.points.i && { x: scene.points.i.x - 2, y: scene.points.i.y + 4 }, 1);
    if (loc.food < 35) add('crow', 'v', scene.points.f ?? scene.points.m, 4);
    // A dog on the step of every house that's been robbed lately.
    for (const pt of Object.keys(scene.buildings)) if (bolted(scene.g.w, scene.loc, pt) && scene.doorFronts[pt]) add('dog', 'd', scene.doorFronts[pt], 1);
  } else if (scene.kind === 'wild') {
    if (scene.loc === 'whisperwood') for (let i = 0; i < 5; i++) add('bird', 'v', scene.randomOpen(rng, 4), 1);
    else if (scene.g.w.threats.bandits <= 0) add('crow', 'v', scene.layout!.features.leader, 3);
  } else add('rat', 'r', scene.rooms[rng.int(0, scene.rooms.length - 1)] && { x: scene.rooms[1]?.x ?? scene.px, y: scene.rooms[1]?.y ?? scene.py }, 2);
}

export function moveCritters(scene: Scene) {
  const rng = scene.g.rng;
  const me = { x: scene.px, y: scene.py };
  for (const c of [...scene.critters]) {
    const d = manhattan(c, me);
    if ((c.kind === 'crow' || c.kind === 'bird') && d <= 3) {
      // Startled: off they go, two cells a turn, away from you.
      const away = { x: c.x + Math.sign(c.x - me.x || 1) * 2, y: c.y + Math.sign(c.y - me.y || 1) };
      if (!scene.grid.inside(away.x, away.y) || away.x <= 0 || away.y <= 0 || away.x >= scene.grid.w - 1 || away.y >= scene.grid.h - 1) {
        scene.critters = scene.critters.filter((x) => x !== c);
      } else Object.assign(c, away);
      continue;
    }
    if (c.kind === 'dog' && d > 2 && d < 8 && rng.chance(0.5)) {
      const step = DIRS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter((p) => scene.free(p.x, p.y)).sort((a, b) => manhattan(a, me) - manhattan(b, me))[0];
      if (step) Object.assign(c, step);
      continue;
    }
    if (rng.chance(c.kind === 'rat' ? 0.6 : 0.35)) {
      const step = rng.pick(DIRS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter((p) => scene.free(p.x, p.y) && !scene.isExit(p.x, p.y) && manhattan(p, c.home) <= 6));
      if (step) Object.assign(c, step);
    }
  }
}

export function critterHidden(scene: Scene, c: Critter) {
  return scene.night && (c.kind === 'chicken' || c.kind === 'bird' || c.kind === 'crow');
}

/** Fill the place with whoever's there today. The slain and the gathered stay gone until it changes. */
export function populate(scene: Scene) {
  const w = scene.g.w;
  const def = scene.wild!;
  const key = def.populationKey(w);
  const mem = (w.maps[scene.loc] ??= {});
  if (mem.key !== key) {
    mem.key = key;
    mem.killed = [];
  }
  scene.popKey = key;
  const done = new Set(mem.killed ?? []);
  let h = w.seed >>> 0;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rng = new Rng({ rngState: h });
  const pop = def.populate(w, rng, scene.layout!);
  scene.actors = [];
  pop.monsters.forEach((s, i) => {
    const id = `m${i}`;
    if (done.has(id)) return;
    const p = scene.nearestFree(s.at ?? scene.randomOpen(rng), true);
    scene.actors.push({ id, kind: 'monster', x: p.x, y: p.y, glyph: s.glyph, name: s.name, hp: s.hp, maxHp: s.hp, attack: s.attack, gold: s.gold, boss: s.boss, spec: s });
  });
  for (const id of pop.friends ?? []) {
    const n = w.npcs[id];
    const p = scene.nearestFree(scene.randomOpen(rng), true);
    scene.actors.push({ id, kind: 'npc', glyph: initial(n), name: n.name, x: p.x, y: p.y, hp: 1, maxHp: 1, attack: 0, gold: 0 });
  }
  scene.pickups = (pop.pickups ?? [])
    .map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? `pick:${i}`, kind: p.kind ?? ('herb' as PickupKind), owner: p.owner }))
    .filter((p) => !done.has(p.id));
  // Whatever the rumours are about, really out here — always in the same spot for the same rumour.
  for (const l of openLeads(w).filter((x) => x.loc === scene.loc)) {
    const lr = new Rng({ rngState: (w.seed ^ Math.imul(l.id + 7, 0x2c1b3c6d)) >>> 0 });
    const at = scene.nearestFree(scene.randomOpen(lr, 12), true);
    if (l.kind === 'lost' || l.kind === 'hermit' || l.kind === 'deserter') {
      const n = l.npc ? w.npcs[l.npc] : undefined;
      if (n?.alive && n.location === scene.loc) scene.actors.push({ id: n.id, kind: 'npc', glyph: initial(n), name: n.name, x: at.x, y: at.y, hp: 1, maxHp: 1, attack: 0, gold: 0 });
    } else if (l.kind === 'cache') scene.pickups.push({ x: at.x, y: at.y, id: `lead:${l.id}`, kind: 'chest', owner: undefined });
    else scene.actors.push({ id: `lead${l.id}`, kind: 'monster', x: at.x, y: at.y, glyph: 'w', name: 'the Old Grey', hp: 34, maxHp: 34, attack: 7, gold: 0, boss: true, spec: { name: 'the Old Grey', glyph: 'w', hp: 34, attack: 7, gold: 0, lead: l.id } });
  }
}

export function loadSeen(scene: Scene) {
  const mem = (scene.g.w.maps[scene.memKey] ??= {});
  const n = scene.grid.w * scene.grid.h;
  scene.seen = new Uint8Array(n);
  if (mem.seen) for (let i = 0; i < n; i++) scene.seen[i] = mem.seen.charCodeAt(i) === 49 ? 1 : 0;
  scene.visible = new Uint8Array(n);
}

export function enterLevel(scene: Scene, level: number, arriving: 'down' | 'up', at?: Point) {
  const w = scene.g.w;
  const d = scene.dungeon!;
  scene.level = level;
  w.maps[scene.loc].level = level;
  if (scene.loc === 'barrow') w.flags.barrowDepth = Math.max((w.flags.barrowDepth as number) ?? 0, level - 1);
  const gen = d.style === 'caves' ? generateCaves((w.seed ^ 0x5eed) >>> 0, level, level === d.levels) : generateLevel(w.seed, level, level === d.levels);
  scene.grid = gen.grid;
  scene.up = gen.up;
  scene.down = gen.down;
  scene.rooms = gen.rooms;
  scene.loadSeen();
  const start = at ?? (arriving === 'up' && scene.down ? scene.down : scene.up!);
  scene.px = start.x;
  scene.py = start.y;

  // The dead are the same each visit (same seed) — minus the ones you've already put down.
  const rng = new Rng({ rngState: (Math.imul(w.seed, 31) + level * 7919) >>> 0 });
  const killed = new Set(w.maps[scene.memKey].killed ?? []);
  scene.actors = [];
  d.monsters(w, level, rng).forEach((s, i) => {
    const id = `${level}:${i}`;
    if (killed.has(id)) return;
    const room = s.boss ? scene.rooms[scene.rooms.length - 1] : scene.rooms[rng.int(1, scene.rooms.length - 1)];
    const spot = s.boss
      ? { x: room.x + Math.floor(room.w / 2), y: room.y + 1 }
      : { x: room.x + rng.int(0, room.w - 1), y: room.y + rng.int(0, room.h - 1) };
    const p = scene.nearestFree(spot, false);
    scene.actors.push({ id, kind: 'monster', x: p.x, y: p.y, glyph: s.glyph, name: s.name, hp: s.hp, maxHp: s.hp, attack: s.attack, gold: s.gold, boss: s.boss, spec: s });
  });
  // Every level hides one old chest.
  scene.pickups = [];
  const chestRoom = scene.rooms[rng.int(1, scene.rooms.length - 1)];
  if (chestRoom && !killed.has(`chest:${level}`)) {
    const p = scene.nearestFree({ x: chestRoom.x + 1, y: chestRoom.y + 1 }, false);
    scene.pickups.push({ ...p, id: `chest:${level}`, kind: 'chest', locked: level >= 2 && rng.chance(0.5) });
  }
  scene.critters = [];
  if (scene.rooms.length > 1) scene.spawnCritters();
  scene.addCompanion(false);
}
