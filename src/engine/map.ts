// Tile maps: hand-drawn towns, generated dungeons, sight and pathfinding.
// Generic — knows nothing about Ashford or the Barrow. Content supplies TownDefs and DungeonDefs.
//
// Map legend (what you type when drawing a town):
//   #  wall          +  door          .  indoor floor    :  road / path
//   (space) grass    T  tree          ~  water           "  crops
//   o  well          _  table/counter F  forge           S  market stall
//   =  bridge        -  |  fence      >  <  stairs       %  bones
//   ^  rock / cliff  A  tent canvas   x  campfire
//   a-z (not o)  named spot (home, workplace...) — stands on the tile to its left
//   0-9          exit to another location

import { Rng } from './rng.ts';
import type { WorldState } from './types.ts';

import type { BuildingKind } from './interior.ts';

export interface Point {
  x: number;
  y: number;
}

export interface TownDef {
  id: string;
  rows: string; // the drawing
  points: Record<string, string>; // marker -> description (for humans)
  exits: Record<string, string>; // digit -> location id
  homes: Record<string, string>; // npc id -> marker
  work: Record<string, string>; // role -> marker
  social: string; // evening gathering marker
  lodging: string; // where the homeless and visitors sleep
  spawn: string; // marker where you appear if not arriving by road
  buildings: Record<string, string>; // marker inside a building -> its name (can burn)
  kinds?: Record<string, BuildingKind>; // marker -> what the building is, for its interior (guessed from the name if absent)
}

export interface MonsterSpec {
  name: string;
  glyph: string;
  hp: number;
  attack: number;
  gold: number;
  boss?: boolean;
  flees?: number; // runs when health falls below this fraction
}

export interface DungeonDef {
  id: string;
  levels: number;
  style?: 'rooms' | 'caves'; // built rooms and corridors, or natural caverns
  exitTo: string; // where the stairs out lead
  monsters(w: WorldState, level: number, rng: Rng): MonsterSpec[];
  onBossKilled(w: WorldState): string[];
}

/** A generated outdoor place: its ground, its roads out, and notable spots. */
export interface WildLayout {
  grid: Grid;
  exits: Array<Point & { to: string }>;
  spawn: Point;
  features: Record<string, Point>;
}

export type PickupKind = 'herb' | 'chest' | 'heirloom' | 'shard' | 'box';

/** Who and what is in a wild place right now. */
export interface Population {
  monsters: Array<MonsterSpec & { npc?: string; at?: Point }>;
  friends?: string[]; // npc ids present but peaceful — you can talk to them
  pickups?: Array<Point & { kind?: PickupKind; id?: string; owner?: string }>; // things to gather by walking over them
}

/** An outdoor place generated per world (layout) and repopulated as the world changes. */
export interface WildDef {
  id: string;
  sight: { day: number; night: number };
  layout(seed: number): WildLayout;
  /** When this string changes (a new day, the camp broken...), the place is repopulated. */
  populationKey(w: WorldState): string;
  populate(w: WorldState, rng: Rng, layout: WildLayout): Population;
  onKill(w: WorldState, m: MonsterSpec & { npc?: string }): string[];
  onCleared?(w: WorldState): string[];
  onPickup(w: WorldState): string;
}

/** Tiles you can walk on. */
export const PASSABLE = new Set([' ', ':', '.', '+', '"', '=', '>', '<', '%']);
/** Tiles that block sight. */
export const OPAQUE = new Set(['#', 'T', '^', 'A', 'R', 'W']); // R: a roof, W: a window (indoors)

export class Grid {
  w: number;
  h: number;
  cells: string[];

  constructor(rows: string[]) {
    this.h = rows.length;
    this.w = Math.max(...rows.map((r) => r.length));
    this.cells = [];
    for (const r of rows) for (let x = 0; x < this.w; x++) this.cells.push(r[x] ?? ' ');
  }

  static filled(w: number, h: number, c: string): Grid {
    return new Grid(Array.from({ length: h }, () => c.repeat(w)));
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  get(x: number, y: number): string {
    return this.inside(x, y) ? this.cells[y * this.w + x] : '#';
  }
  set(x: number, y: number, c: string) {
    if (this.inside(x, y)) this.cells[y * this.w + x] = c;
  }
  idx(x: number, y: number) {
    return y * this.w + x;
  }
}

const isMarker = (c: string) => /[a-np-z]/.test(c);
const isExit = (c: string) => /[0-9]/.test(c);
const GROUND = new Set([' ', ':', '.', '"']);

export interface ParsedTown {
  grid: Grid;
  points: Record<string, Point>;
  exits: Array<Point & { to: string }>;
}

export function parseTown(def: TownDef): ParsedTown {
  const lines = def.rows.split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const raw = new Grid(lines);
  const grid = new Grid(lines);
  const points: Record<string, Point> = {};
  const exits: ParsedTown['exits'] = [];
  for (let y = 0; y < raw.h; y++) {
    for (let x = 0; x < raw.w; x++) {
      const c = raw.get(x, y);
      if (isMarker(c)) {
        points[c] = { x, y };
        const left = raw.get(x - 1, y);
        const right = raw.get(x + 1, y);
        grid.set(x, y, GROUND.has(left) ? left : GROUND.has(right) ? right : ' ');
      } else if (isExit(c)) {
        exits.push({ x, y, to: def.exits[c] });
        grid.set(x, y, ':');
      }
    }
  }
  return { grid, points, exits };
}

/** Every cell of the building containing p: its floor, furniture, walls and doors. */
export function buildingRegion(grid: Grid, p: Point): Set<number> {
  const out = new Set<number>();
  const seen = new Set<number>([grid.idx(p.x, p.y)]);
  const queue = [p];
  while (queue.length) {
    const { x, y } = queue.pop()!;
    out.add(grid.idx(x, y));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!grid.inside(nx, ny) || seen.has(grid.idx(nx, ny))) continue;
      seen.add(grid.idx(nx, ny));
      const c = grid.get(nx, ny);
      if (c === '#' || c === '+') out.add(grid.idx(nx, ny)); // border — don't spread past it
      else if (!GROUND.has(c) || c === '.') queue.push({ x: nx, y: ny });
    }
  }
  return out;
}

/** Cells visible from (ox, oy) within radius, by tracing a line to each. */
export function fieldOfView(grid: Grid, ox: number, oy: number, radius: number, out: Uint8Array) {
  for (let y = oy - radius; y <= oy + radius; y++) {
    for (let x = ox - radius; x <= ox + radius; x++) {
      if (!grid.inside(x, y)) continue;
      const dx = x - ox;
      const dy = y - oy;
      if (dx * dx + dy * dy > radius * radius + radius) continue;
      if (lineClear(grid, ox, oy, x, y)) out[grid.idx(x, y)] = 1;
    }
  }
}

/** True if nothing opaque stands between two cells. */
export function lineClear(grid: Grid, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  while (!(x === x1 && y === y1)) {
    if (!(x === x0 && y === y0) && OPAQUE.has(grid.get(x, y))) return false;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return true;
}

export const DIRS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Steps from every reachable cell to `target` (-1 = unreachable). Walk downhill to get there. */
export function distanceField(grid: Grid, target: Point, passable: (x: number, y: number) => boolean): Int16Array {
  const dist = new Int16Array(grid.w * grid.h).fill(-1);
  dist[grid.idx(target.x, target.y)] = 0;
  const queue = [target];
  for (let i = 0; i < queue.length; i++) {
    const { x, y } = queue[i];
    const d = dist[grid.idx(x, y)];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!grid.inside(nx, ny) || dist[grid.idx(nx, ny)] !== -1 || !passable(nx, ny)) continue;
      dist[grid.idx(nx, ny)] = d + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

// ---- Dungeon generation: rooms joined by winding corridors ----

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface DungeonLevel {
  grid: Grid;
  up: Point;
  down?: Point;
  rooms: Room[];
}

const centre = (r: Room): Point => ({ x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) });

/** Deterministic: the same seed and level always give the same layout. */
export function generateLevel(seed: number, level: number, final: boolean, W = 60, H = 22): DungeonLevel {
  const rng = new Rng({ rngState: (seed ^ Math.imul(level + 1, 0x9e3779b1)) >>> 0 });
  const grid = Grid.filled(W, H, '#');
  const rooms: Room[] = [];
  const carve = (r: Room) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) grid.set(x, y, '.');
  };
  const overlaps = (a: Room) =>
    rooms.some((b) => a.x - 1 <= b.x + b.w && b.x - 1 <= a.x + a.w && a.y - 1 <= b.y + b.h && b.y - 1 <= a.y + a.h);

  if (final) {
    // An antechamber, then the great tomb.
    rooms.push({ x: 3, y: 9, w: 7, h: 5 }, { x: 22, y: 4, w: 30, h: 14 });
  } else {
    const want = rng.int(6, 9);
    for (let tries = 0; tries < 200 && rooms.length < want; tries++) {
      const r = { w: rng.int(4, 11), h: rng.int(3, 6), x: 0, y: 0 };
      r.x = rng.int(1, W - r.w - 2);
      r.y = rng.int(1, H - r.h - 2);
      if (!overlaps(r)) rooms.push(r);
    }
    rooms.sort((a, b) => a.x - b.x); // roughly west to east, so corridors don't tangle
  }
  rooms.forEach(carve);
  for (let i = 1; i < rooms.length; i++) {
    const a = centre(rooms[i - 1]);
    const b = centre(rooms[i]);
    const corner = rng.chance(0.5) ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
    for (const [p, q] of [[a, corner], [corner, b]]) {
      for (let x = Math.min(p.x, q.x); x <= Math.max(p.x, q.x); x++) grid.set(x, p.y, '.');
      for (let y = Math.min(p.y, q.y); y <= Math.max(p.y, q.y); y++) grid.set(q.x, y, '.');
    }
  }
  // Scatter bones.
  for (const r of rooms) {
    for (let k = 0; k < Math.floor((r.w * r.h) / 12); k++) grid.set(r.x + rng.int(0, r.w - 1), r.y + rng.int(0, r.h - 1), '%');
  }
  const up = centre(rooms[0]);
  grid.set(up.x, up.y, '<');
  let down: Point | undefined;
  if (!final) {
    const dist = distanceField(grid, up, (x, y) => PASSABLE.has(grid.get(x, y)));
    const far = rooms.slice(1).map(centre).sort((p, q) => dist[grid.idx(q.x, q.y)] - dist[grid.idx(p.x, p.y)])[0];
    down = far;
    grid.set(far.x, far.y, '>');
  }
  return { grid, up, down, rooms };
}

// ---- Outdoor generation ----

const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Wander from one point to another, mostly heading there, carving a path. */
function carvePath(grid: Grid, rng: Rng, from: Point, to: Point) {
  grid.set(from.x, from.y, ':');
  // Step in off the map edge first, so every later step stays inside and joins the last one.
  let x = clampN(from.x, 1, grid.w - 2);
  let y = clampN(from.y, 1, grid.h - 2);
  grid.set(x, y, ':');
  for (let guard = 0; (x !== to.x || y !== to.y) && guard < 3000; guard++) {
    if (rng.chance(0.7)) {
      const dx = Math.abs(to.x - x);
      const dy = Math.abs(to.y - y);
      if (rng.next() * (dx + dy) < dx) x += Math.sign(to.x - x);
      else y += Math.sign(to.y - y);
    } else {
      const [ddx, ddy] = rng.pick(DIRS)!;
      x = clampN(x + ddx, 1, grid.w - 2);
      y = clampN(y + ddy, 1, grid.h - 2);
    }
    grid.set(x, y, ':');
  }
}

/** Turn any walkable pocket you can't reach from `start` into `fill`. */
function sealUnreachable(grid: Grid, start: Point, fill: string, keep: Point[]) {
  const dist = distanceField(grid, start, (x, y) => PASSABLE.has(grid.get(x, y)));
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      if (PASSABLE.has(grid.get(x, y)) && dist[grid.idx(x, y)] < 0 && !keep.some((p) => p.x === x && p.y === y)) grid.set(x, y, fill);
    }
  }
}

/** A forest: cellular-automaton thickets, a few clearings and a pond, paths winding to every road out. */
export function generateForest(seed: number, W: number, H: number, exits: Array<Point & { to: string }>): WildLayout {
  const rng = new Rng({ rngState: (seed ^ 0x5bd1e995) >>> 0 });
  const edge = (x: number, y: number) => x === 0 || y === 0 || x === W - 1 || y === H - 1;
  let grid = Grid.filled(W, H, ' ');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) grid.set(x, y, edge(x, y) || rng.chance(0.47) ? 'T' : ' ');
  for (let pass = 0; pass < 4; pass++) {
    const next = Grid.filled(W, H, ' ');
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let trees = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && grid.get(x + dx, y + dy) !== ' ') trees++;
        next.set(x, y, edge(x, y) || trees >= 5 ? 'T' : ' ');
      }
    }
    grid = next;
  }
  const blob = (cx: number, cy: number, rx: number, ry: number, c: string) => {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) grid.set(x, y, c);
  };
  const centre = { x: W >> 1, y: H >> 1 };
  for (let k = 0; k < 4; k++) blob(rng.int(6, W - 7), rng.int(3, H - 4), rng.int(3, 6), rng.int(2, 3), ' ');
  blob(rng.int(8, W - 9), rng.int(4, H - 5), rng.int(3, 4), 2, '~');
  blob(centre.x, centre.y, 4, 2, ' ');
  for (const e of exits) carvePath(grid, rng, e, centre);
  sealUnreachable(grid, centre, 'T', exits);
  return { grid, exits, spawn: centre, features: { centre } };
}

/** A bandit camp in a ravine: cliff walls, a palisade, tents, cookfires and the chief's tent at the far end. */
export function generateCamp(seed: number, W: number, H: number, exitTo: string): WildLayout {
  const rng = new Rng({ rngState: (seed ^ 0x27d4eb2d) >>> 0 });
  const grid = Grid.filled(W, H, '^');
  const mid = H >> 1;
  const phase = rng.next() * 6;
  const centreY: number[] = [];
  let half = 4;
  for (let x = 0; x < W; x++) {
    const cy = mid + Math.round(2.5 * Math.sin(x / 6 + phase));
    half = x < 6 ? 2 : clampN(half + rng.int(-1, 1), 3, 6);
    centreY.push(cy);
    for (let y = cy - half; y <= cy + half; y++) if (y > 0 && y < H - 1) grid.set(x, y, ' ');
  }
  for (let y = 0; y < H; y++) {
    grid.set(0, y, '^');
    grid.set(W - 1, y, '^');
  }
  // A trail through the middle.
  for (let x = 0; x < W - 1; x++) {
    const a = centreY[x];
    const b = centreY[x + 1];
    for (let y = Math.min(a, b); y <= Math.max(a, b); y++) grid.set(x, y, ':');
    grid.set(x + 1, b, ':');
  }
  const entry = { x: 0, y: centreY[0], to: exitTo };
  grid.set(entry.x, entry.y, ':');
  // A palisade across the ravine, open where the trail runs through.
  for (let y = 1; y < H - 1; y++) if (grid.get(7, y) === ' ') grid.set(7, y, '|');
  // The chief's tent at the far end.
  const lx = W - 9;
  for (let y = centreY[lx] - 1; y <= centreY[lx] + 1; y++) for (let x = lx; x < lx + 5; x++) grid.set(x, y, 'A');
  const leader = { x: lx - 2, y: centreY[lx - 2] };
  // Tents and fires, kept off the trail so the camp stays walkable.
  const clearAround = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (grid.get(x, y) !== ' ') return false;
    return true;
  };
  let tents = 0;
  for (let tries = 0; tries < 300 && tents < 8; tries++) {
    const x0 = rng.int(10, W - 15);
    const y0 = rng.int(1, H - 3);
    if (!clearAround(x0, y0, 3, 2)) continue;
    for (let y = y0; y < y0 + 2; y++) for (let x = x0; x < x0 + 3; x++) grid.set(x, y, 'A');
    tents++;
  }
  let fires = 0;
  for (let tries = 0; tries < 200 && fires < 3; tries++) {
    const x = rng.int(12, W - 14);
    const y = rng.int(2, H - 3);
    if (clearAround(x, y, 1, 1)) {
      grid.set(x, y, 'x');
      fires++;
    }
  }
  sealUnreachable(grid, { x: 1, y: entry.y }, '^', [entry]);
  return { grid, exits: [entry], spawn: { x: 2, y: entry.y }, features: { leader } };
}

// ---- Town generation ----

export interface TownSpec {
  W: number;
  H: number;
  buildings: Array<{ marker: string; w: number; h: number }>;
  exits: Array<{ side: 'n' | 's' | 'e' | 'w'; digit: string }>;
  lake?: boolean;
  fields?: boolean;
}

/**
 * A village drawn by rule rather than by hand: a crossroads with a square (well 'w', stalls 'm'),
 * buildings along the high street with paths to their doors, a churchyard ('y'), optional fields ('f')
 * and a lake with a shore spot ('l'), roads out at the edges. Returns rows in the same legend as the
 * hand-drawn towns, so everything downstream treats it the same. Retries until everything is reachable.
 */
export function generateTown(seed: number, spec: TownSpec): string {
  for (let attempt = 0; attempt < 30; attempt++) {
    const rows = tryTown(seed + attempt * 7919, spec);
    if (rows) return rows;
  }
  throw new Error('could not generate a connected town');
}

function tryTown(seed: number, spec: TownSpec): string | undefined {
  const rng = new Rng({ rngState: (seed ^ 0x51ed27) >>> 0 });
  const { W, H } = spec;
  const g = Grid.filled(W, H, ' ');
  const mid = Math.floor(H / 2);
  const cx = Math.floor(W / 2) + rng.int(-4, 4);
  const edge = (x: number, y: number) => x === 0 || y === 0 || x === W - 1 || y === H - 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (edge(x, y) || rng.chance(0.06)) g.set(x, y, 'T');
  const clear = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!edge(x, y)) g.set(x, y, ' ');
  };
  // High street and crossroads.
  clear(1, mid - 1, W - 2, mid + 1);
  clear(cx - 1, 1, cx + 1, H - 2);
  for (let x = 1; x < W - 1; x++) g.set(x, mid, ':');
  for (let y = 2; y < H - 2; y++) g.set(cx, y, ':');
  clear(cx - 5, mid - 3, cx + 5, mid + 3);
  g.set(cx + 2, mid - 2, 'o');
  g.set(cx + 2, mid - 1, 'w');
  for (const dx of [-4, -2]) g.set(cx + dx, mid + 2, 'S');
  g.set(cx - 3, mid + 3, 'm');

  const free = (x0: number, y0: number, w: number, h: number) => {
    if (x0 < 2 || y0 < 2 || x0 + w > W - 2 || y0 + h > H - 2) return false;
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (![' ', 'T'].includes(g.get(x, y))) return false;
    return true;
  };
  const path = (x: number, y0: number, y1: number) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) if (g.get(x, y) === ' ' || g.get(x, y) === 'T') g.set(x, y, ':');
  };

  // Buildings along the street: north side doors face down, south side doors face up.
  const placeBuilding = (b: { marker: string; w: number; h: number }) => {
    const sides = rng.chance(0.5) ? [-1, 1] : [1, -1];
    for (let tries = 0; tries < 300; tries++) {
      const side = sides[tries % 2];
      const x0 = rng.int(2, W - b.w - 2);
      const y0 = side < 0 ? rng.int(2, Math.max(2, mid - 2 - b.h)) : rng.int(mid + 3, Math.max(mid + 3, H - 2 - b.h));
      if (!free(x0, y0, b.w, b.h)) continue;
      for (let y = y0; y < y0 + b.h; y++) for (let x = x0; x < x0 + b.w; x++) g.set(x, y, y === y0 || y === y0 + b.h - 1 || x === x0 || x === x0 + b.w - 1 ? '#' : '.');
      const dx = x0 + Math.floor(b.w / 2);
      const doorY = side < 0 ? y0 + b.h - 1 : y0;
      g.set(dx, doorY, '+');
      path(dx, doorY + (side < 0 ? 1 : -1), side < 0 ? mid - 1 : mid + 1);
      g.set(dx, y0 + Math.floor(b.h / 2), b.marker);
      return true;
    }
    return false;
  };
  for (const b of spec.buildings) if (!placeBuilding(b)) return undefined;

  const fenced = (w: number, h: number, marker: string, fill: string) => {
    for (let tries = 0; tries < 400; tries++) {
      const x0 = rng.int(2, W - w - 2);
      const y0 = rng.int(2, H - h - 2);
      if (!free(x0, y0, w, h)) continue;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) g.set(x, y, y === y0 || y === y0 + h - 1 ? '-' : x === x0 || x === x0 + w - 1 ? '|' : fill);
      const gx = x0 + Math.floor(w / 2);
      const gateTop = y0 > mid;
      g.set(gx, gateTop ? y0 : y0 + h - 1, '+');
      path(gx, gateTop ? y0 - 1 : y0 + h, gateTop ? mid + 1 : mid - 1);
      g.set(gx, y0 + Math.floor(h / 2), marker);
      return true;
    }
    return false;
  };
  if (!fenced(9, 4, 'y', ' ')) return undefined;
  if (spec.fields && !fenced(14, 5, 'f', '"') && !fenced(10, 4, 'f', '"')) return undefined;

  // A lake in whatever open ground is left — it only takes grass and trees, never a path or a wall.
  if (spec.lake) {
    const lx = rng.chance(0.5) ? Math.floor(W * 0.8) : Math.floor(W * 0.2);
    const ly = rng.chance(0.5) ? Math.floor(H * 0.25) : Math.floor(H * 0.78);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (((x - lx) / 7) ** 2 + ((y - ly) / 3) ** 2 <= 1 && [' ', 'T'].includes(g.get(x, y)) && DIRS.every(([dx, dy]) => ![':', '+', '#', '-', '|'].includes(g.get(x + dx, y + dy)))) g.set(x, y, '~');
    // A shore spot for the fishers: open ground beside the water, nearest the high street.
    let best: Point | undefined;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      if (g.get(x, y) !== ' ' || !DIRS.some(([dx, dy]) => g.get(x + dx, y + dy) === '~')) continue;
      if (!best || Math.abs(y - mid) < Math.abs(best.y - mid)) best = { x, y };
    }
    if (!best) return undefined; // no room for a lake this time: try another layout
    g.set(best.x, best.y, 'l');
  }

  // Roads out.
  for (const e of spec.exits) {
    if (e.side === 'w') (g.set(0, mid, e.digit), g.set(1, mid, ':'));
    if (e.side === 'e') (g.set(W - 1, mid, e.digit), g.set(W - 2, mid, ':'));
    if (e.side === 'n') for (let y = 0; y <= 2; y++) g.set(cx, y, y === 0 ? e.digit : ':');
    if (e.side === 's') for (let y = H - 3; y < H; y++) g.set(cx, y, y === H - 1 ? e.digit : ':');
  }

  // Everything must be reachable from the well.
  const rows = Array.from({ length: H }, (_, y) => g.cells.slice(y * W, (y + 1) * W).join(''));
  const parsed = parseTown({ id: 'gen', rows: rows.join('\n'), points: {}, exits: Object.fromEntries(spec.exits.map((e) => [e.digit, e.digit])), homes: {}, work: {}, social: 'w', lodging: 'w', spawn: 'w', buildings: {} });
  const start = parsed.points.w;
  const dist = distanceField(parsed.grid, start, (x, y) => PASSABLE.has(parsed.grid.get(x, y)));
  const reach = (p: Point) => dist[parsed.grid.idx(p.x, p.y)] >= 0;
  if (!Object.values(parsed.points).every(reach) || !parsed.exits.every(reach)) return undefined;
  return rows.join('\n');
}

/**
 * Natural caverns: a cellular automaton carved into rock, then trimmed to one connected cave. Stairs up
 * on one side, stairs down as far away as it gets. "Rooms" are open pockets, for placing creatures.
 */
export function generateCaves(seed: number, level: number, final: boolean, W = 60, H = 22): DungeonLevel {
  for (let attempt = 0; attempt < 20; attempt++) {
    const rng = new Rng({ rngState: (seed ^ Math.imul(level + 31 + attempt * 101, 0x85ebca6b)) >>> 0 });
    let g = Grid.filled(W, H, '#');
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) g.set(x, y, rng.chance(final ? 0.4 : 0.45) ? '#' : '.');
    for (let pass = 0; pass < 5; pass++) {
      const next = Grid.filled(W, H, '#');
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && g.get(x + dx, y + dy) === '#') walls++;
        next.set(x, y, walls >= 5 ? '#' : '.');
      }
      g = next;
    }
    // Keep the largest cave.
    const open: Point[] = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g.get(x, y) === '.') open.push({ x, y });
    if (!open.length) continue;
    let best: Int16Array | undefined;
    let bestSize = 0;
    const tried = new Set<number>();
    for (const p of open) {
      if (tried.has(g.idx(p.x, p.y))) continue;
      const d = distanceField(g, p, (x, y) => g.get(x, y) === '.');
      let size = 0;
      d.forEach((v, i) => {
        if (v >= 0) {
          size++;
          tried.add(i);
        }
      });
      if (size > bestSize) [best, bestSize] = [d, size];
    }
    if (bestSize < W * H * 0.25) continue;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (g.get(x, y) === '.' && best![g.idx(x, y)] < 0) g.set(x, y, '#');
    // Ash and bones scattered about.
    for (const p of open) if (g.get(p.x, p.y) === '.' && rng.chance(0.03)) g.set(p.x, p.y, '%');
    // Stairs: up near the west, down as far as the cave allows.
    const cells = open.filter((p) => g.get(p.x, p.y) === '.' || g.get(p.x, p.y) === '%');
    const up = [...cells].sort((a, b) => a.x - b.x)[0];
    const fromUp = distanceField(g, up, (x, y) => PASSABLE.has(g.get(x, y)));
    const far = [...cells].sort((a, b) => fromUp[g.idx(b.x, b.y)] - fromUp[g.idx(a.x, a.y)])[0];
    g.set(up.x, up.y, '<');
    let down: Point | undefined;
    if (!final) {
      down = far;
      g.set(far.x, far.y, '>');
    }
    // Pockets for creatures: spread-out open cells, the farthest one last (for a guardian).
    const rooms = [up, ...Array.from({ length: 7 }, () => rng.pick(cells)!), far].map((p) => ({ x: Math.max(1, p.x - 1), y: Math.max(1, p.y - 1), w: 3, h: 3 }));
    return { grid: g, up, down, rooms };
  }
  return generateLevel(seed, level, final, W, H);
}
