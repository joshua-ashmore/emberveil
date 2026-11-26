// Inside a building: rooms off a main room, furnished for what the building is for, with beds, seats and
// work places for the people who use it. Generated from the world seed and the building, so a house is
// the same every time you walk in.
//
// Legend (inside only):
//   #  wall          W  window          E  the door out     .  floor      ,  rug
//   B  bed           h  chair           P  pew / bench      O  straw      (all walkable)
//   N  table         D  desk            L  shelves          X  barrel / sacks
//   H  hearth        !  candle          C  counter          F  forge      V  anvil
//   Q  altar         J  rack (weapons, pelts)               R  drying rack
//   M  millstone     U  cauldron        G  loom

import { DIRS, Grid } from './map.ts';
import type { Point } from './map.ts';
import { Rng } from './rng.ts';

export type BuildingKind =
  | 'cottage' | 'farmhouse' | 'healer' | 'weaver' | 'hunter' | 'barn' | 'inn' | 'forge'
  | 'chapel' | 'hall' | 'guardhouse' | 'mill' | 'longhouse' | 'smokehouse';

/** What you (and everyone else) can walk on indoors. */
export const INSIDE_WALK = new Set(['.', ',', 'E', 'B', 'h', 'P', 'O']);

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
}

export interface InteriorPlan {
  grid: Grid;
  kind: BuildingKind;
  entrance: Point; // the door out, in the bottom wall
  inside: Point; // just inside it
  beds: Point[];
  seats: Point[];
  work: Point[];
  hearth?: Point; // the warm spot in front of the fire
  box?: Point; // where a strongbox is kept
  lights: Array<Point & { kind: 'hearth' | 'candle' | 'forge' | 'window' }>;
  rooms: Room[];
  trophies?: Array<Point & { text: string }>; // things on the walls of your own house
}

type Role =
  | 'living' | 'bedroom' | 'store' | 'guest' | 'taproom' | 'forge' | 'nave' | 'vestry' | 'hall' | 'office'
  | 'guardroom' | 'barracks' | 'armoury' | 'barn' | 'mill' | 'longhall' | 'smokehouse' | 'stillroom';

interface Shape {
  w: number;
  h: number;
  main: Role;
  back?: Role[]; // rooms along the back wall
  side?: Role; // a room down the right-hand side
  depth?: number; // how deep the back rooms are
}

const SHAPES: Record<BuildingKind, Shape> = {
  cottage: { w: 15, h: 10, main: 'living', back: ['bedroom', 'store'] },
  hunter: { w: 15, h: 10, main: 'living', back: ['bedroom', 'store'] },
  weaver: { w: 15, h: 10, main: 'living', back: ['bedroom'] },
  healer: { w: 16, h: 10, main: 'living', back: ['bedroom', 'stillroom'] },
  farmhouse: { w: 19, h: 11, main: 'living', back: ['bedroom', 'bedroom', 'store'] },
  barn: { w: 19, h: 10, main: 'barn' },
  inn: { w: 25, h: 13, main: 'taproom', back: ['guest', 'guest', 'guest', 'store'], depth: 3 },
  forge: { w: 17, h: 10, main: 'forge', back: ['bedroom', 'store'] },
  chapel: { w: 17, h: 13, main: 'nave', side: 'vestry' },
  hall: { w: 23, h: 12, main: 'hall', back: ['office', 'bedroom'] },
  guardhouse: { w: 17, h: 11, main: 'guardroom', back: ['barracks', 'armoury'] },
  mill: { w: 15, h: 11, main: 'mill', back: ['bedroom'] },
  longhouse: { w: 25, h: 10, main: 'longhall', side: 'bedroom' },
  smokehouse: { w: 17, h: 10, main: 'smokehouse', back: ['store'] },
};

const ROOM_NAMES: Record<Role, string> = {
  living: 'the main room', bedroom: 'a bedroom', store: 'the store', guest: 'a guest room', taproom: 'the taproom',
  forge: 'the forge', nave: 'the nave', vestry: 'the vestry', hall: 'the hall', office: "the reeve's office",
  guardroom: 'the guardroom', barracks: 'the barracks', armoury: 'the armoury', barn: 'the barn', mill: 'the mill floor',
  longhall: 'the long hall', smokehouse: 'the smoking room', stillroom: 'the stillroom',
};

export const GRID_W = 33;
export const GRID_H = 15;

export function generateInterior(seed: number, kind: BuildingKind): InteriorPlan {
  const rng = new Rng({ rngState: seed >>> 0 });
  const s = SHAPES[kind];
  const g = Grid.filled(GRID_W, GRID_H, ' ');
  const ox = Math.floor((GRID_W - s.w) / 2);
  const oy = Math.floor((GRID_H - s.h) / 2);
  for (let y = oy; y < oy + s.h; y++) for (let x = ox; x < ox + s.w; x++) g.set(x, y, y === oy || y === oy + s.h - 1 || x === ox || x === ox + s.w - 1 ? '#' : '.');
  const entrance = { x: ox + Math.floor(s.w / 2), y: oy + s.h - 1 };
  g.set(entrance.x, entrance.y, 'E');
  const inside = { x: entrance.x, y: entrance.y - 1 };

  const plan: InteriorPlan = { grid: g, kind, entrance, inside, beds: [], seats: [], work: [], lights: [], rooms: [] };
  const reserved = new Set<number>([g.idx(inside.x, inside.y), g.idx(inside.x - 1, inside.y), g.idx(inside.x + 1, inside.y), g.idx(inside.x, inside.y - 1)]);
  const reserveAround = (p: Point) => {
    reserved.add(g.idx(p.x, p.y));
    for (const [dx, dy] of DIRS) reserved.add(g.idx(p.x + dx, p.y + dy));
  };

  // Partition: a side room down the right, then back rooms along the top; the rest is the main room.
  let main: Room = { x: ox + 1, y: oy + 1, w: s.w - 2, h: s.h - 2, name: ROOM_NAMES[s.main] };
  const rooms: Array<[Room, Role]> = [];
  if (s.side) {
    const sw = s.main === 'nave' ? 4 : 5;
    const wx = ox + s.w - 2 - sw;
    for (let y = oy + 1; y < oy + s.h - 1; y++) g.set(wx, y, '#');
    const room = { x: wx + 1, y: oy + 1, w: sw, h: s.h - 2, name: ROOM_NAMES[s.side] };
    const dy = room.y + rng.int(Math.floor(room.h / 2), room.h - 2);
    g.set(wx, dy, '.');
    reserveAround({ x: wx, y: dy });
    rooms.push([room, s.side]);
    main = { ...main, w: wx - main.x };
  }
  if (s.back?.length) {
    const depth = s.depth ?? 3;
    const wy = oy + 1 + depth;
    for (let x = main.x; x < main.x + main.w; x++) g.set(x, wy, '#');
    const n = s.back.length;
    const inner = main.w - (n - 1);
    let x = main.x;
    s.back.forEach((role, k) => {
      const w = Math.floor(inner / n) + (k < inner % n ? 1 : 0);
      if (k > 0) for (let y = oy + 1; y < wy; y++) g.set(x - 1, y, '#');
      const room = { x, y: oy + 1, w, h: depth, name: ROOM_NAMES[role] };
      const dx = x + (w <= 3 ? Math.floor(w / 2) : rng.int(1, w - 2));
      g.set(dx, wy, '.');
      reserveAround({ x: dx, y: wy });
      rooms.push([room, role]);
      x += w + 1;
    });
    main = { ...main, y: wy + 1, h: main.y + main.h - wy - 1 };
  }
  rooms.push([main, s.main]); // furnished last, so the back rooms get first pick (the strongbox goes in a bedroom)
  plan.rooms = [main, ...rooms.slice(0, -1).map(([r]) => r)];

  // Windows: on the outside walls, never next to a corner or another window.
  for (const [r] of rooms) {
    const spots: Point[] = [];
    if (r.x === ox + 1) spots.push({ x: ox, y: r.y + Math.floor(r.h / 2) });
    if (r.x + r.w === ox + s.w - 1) spots.push({ x: ox + s.w - 1, y: r.y + Math.floor(r.h / 2) });
    if (r.y === oy + 1 && r.w >= 3) spots.push({ x: r.x + Math.floor(r.w / 2), y: oy });
    if (r.y + r.h === oy + s.h - 1) spots.push({ x: r.x + 2, y: oy + s.h - 1 }, { x: r.x + r.w - 3, y: oy + s.h - 1 });
    for (const w of spots) {
      if (Math.abs(w.x - entrance.x) <= 1 && w.y === entrance.y) continue;
      if (g.get(w.x, w.y) !== '#' || DIRS.some(([dx, dy]) => g.get(w.x + dx, w.y + dy) === 'W')) continue;
      g.set(w.x, w.y, 'W');
      plan.lights.push({ ...w, kind: 'window' });
    }
  }

  // ---- placing things without ever walling anyone in ----
  const walkable = () => {
    let n = 0;
    for (const c of g.cells) if (INSIDE_WALK.has(c)) n++;
    return n;
  };
  const connected = () => {
    const seen = new Set([g.idx(inside.x, inside.y)]);
    const q = [inside];
    for (let i = 0; i < q.length; i++) {
      for (const [dx, dy] of DIRS) {
        const p = { x: q[i].x + dx, y: q[i].y + dy };
        const k = g.idx(p.x, p.y);
        if (!seen.has(k) && INSIDE_WALK.has(g.get(p.x, p.y))) {
          seen.add(k);
          q.push(p);
        }
      }
    }
    return seen.size >= walkable();
  };
  const open = (x: number, y: number) => g.get(x, y) === '.' && !reserved.has(g.idx(x, y));
  const put = (x: number, y: number, ch: string): boolean => {
    if (!open(x, y)) return false;
    g.set(x, y, ch);
    if (INSIDE_WALK.has(ch) || connected()) return true;
    g.set(x, y, '.');
    return false;
  };
  const putAll = (cells: Array<[number, number, string]>): boolean => {
    if (!cells.every(([x, y]) => open(x, y))) return false;
    for (const [x, y, ch] of cells) g.set(x, y, ch);
    if (connected()) return true;
    for (const [x, y] of cells) g.set(x, y, '.');
    return false;
  };
  const rug = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (g.get(x, y) === '.') g.set(x, y, ',');
  };
  const along = (r: Room, side: 'top' | 'bottom' | 'left' | 'right'): Point[] => {
    const out: Point[] = [];
    if (side === 'top' || side === 'bottom') for (let x = r.x; x < r.x + r.w; x++) out.push({ x, y: side === 'top' ? r.y : r.y + r.h - 1 });
    else for (let y = r.y; y < r.y + r.h; y++) out.push({ x: side === 'left' ? r.x : r.x + r.w - 1, y });
    return out;
  };
  const candle = (r: Room) => {
    for (const p of rng.shuffle([...along(r, 'top'), ...along(r, 'left'), ...along(r, 'right')])) {
      if (put(p.x, p.y, '!')) return void plan.lights.push({ ...p, kind: 'candle' });
    }
  };
  const corner = (r: Room, ch: string, n = 1) => {
    const corners = rng.shuffle([{ x: r.x, y: r.y }, { x: r.x + r.w - 1, y: r.y }, { x: r.x, y: r.y + r.h - 1 }, { x: r.x + r.w - 1, y: r.y + r.h - 1 }]);
    for (const p of corners) if (n > 0 && put(p.x, p.y, ch)) n--;
  };
  const hearth = (r: Room, x = r.x + Math.floor(r.w / 2), y = r.y) => {
    if (!put(x, y, 'H')) return;
    plan.lights.push({ x, y, kind: 'hearth' });
    plan.hearth = { x, y: y + 1 };
  };
  /** A table of length `len` with chairs at the ends (and along the sides if `sides`). */
  const table = (r: Room, len: number, sides: boolean, at?: Point): boolean => {
    const tries = at ? [0, 1, -1, 2, -2].flatMap((dy) => [0, 1, -1, 2, -2].map((dx) => ({ x: at.x + dx, y: at.y + dy }))) : rng.shuffle(Array.from({ length: r.w * r.h }, (_, i) => ({ x: r.x + (i % r.w), y: r.y + Math.floor(i / r.w) })));
    for (const p of tries) {
      if (p.x - 1 < r.x || p.x + len >= r.x + r.w || (sides && (p.y - 1 < r.y || p.y + 1 >= r.y + r.h))) continue;
      const cells: Array<[number, number, string]> = [];
      for (let k = 0; k < len; k++) cells.push([p.x + k, p.y, 'N']);
      cells.push([p.x - 1, p.y, 'h'], [p.x + len, p.y, 'h']);
      if (sides) for (let k = 0; k < len; k++) cells.push([p.x + k, p.y - 1, 'h'], [p.x + k, p.y + 1, 'h']);
      if (putAll(cells)) {
        for (const [x, y, ch] of cells) if (ch === 'h') plan.seats.push({ x, y });
        return true;
      }
    }
    return false;
  };
  const beds = (r: Room, n: number) => {
    for (const p of along(r, 'top')) {
      if (n <= 0) break;
      if (p.x % 2 === r.x % 2 && put(p.x, p.y, 'B')) {
        plan.beds.push(p);
        n--;
      }
    }
  };
  const lineWalls = (r: Room, ch: string, share: number) => {
    for (const p of [...along(r, 'left'), ...along(r, 'right'), ...along(r, 'top')]) if (rng.chance(share)) put(p.x, p.y, ch);
  };
  const boxIn = (r: Room) => {
    for (const p of [{ x: r.x + r.w - 1, y: r.y + r.h - 1 }, { x: r.x, y: r.y + r.h - 1 }, { x: r.x + r.w - 2, y: r.y + r.h - 1 }]) {
      if (open(p.x, p.y)) {
        reserved.add(g.idx(p.x, p.y));
        plan.box = p;
        return;
      }
    }
  };
  const workAt = (p: Point) => {
    if (INSIDE_WALK.has(g.get(p.x, p.y))) {
      plan.work.push(p);
      reserved.add(g.idx(p.x, p.y));
    }
  };

  // ---- furnish ----
  for (const [r, role] of rooms) {
    const cx = r.x + Math.floor(r.w / 2);
    switch (role) {
      case 'living':
        hearth(r);
        rug(cx - 1, r.y + 1, 3, 2);
        table(r, kind === 'farmhouse' ? 3 : 2, kind === 'farmhouse', undefined);
        if (kind === 'weaver') {
          if (put(r.x, r.y + 1, 'G')) workAt({ x: r.x + 1, y: r.y + 1 });
        } else if (kind === 'hunter') {
          put(r.x + r.w - 1, r.y, 'J');
          put(r.x + r.w - 1, r.y + 1, 'J');
        }
        corner(r, 'X', 1);
        corner(r, 'L', 1);
        if (!plan.box && kind !== 'healer') boxIn(r);
        break;
      case 'bedroom':
        beds(r, kind === 'farmhouse' ? 2 : Math.max(1, Math.floor(r.w / 3)));
        if (!plan.box) boxIn(r);
        corner(r, 'L', 1);
        candle(r);
        break;
      case 'guest':
        beds(r, 1);
        candle(r);
        break;
      case 'store':
        lineWalls(r, 'X', 0.6);
        break;
      case 'stillroom':
        if (put(cx, r.y, 'U')) workAt({ x: cx, y: r.y + 1 });
        lineWalls(r, 'L', 0.5);
        if (!plan.box) boxIn(r);
        break;
      case 'taproom': {
        // The counter along the back, the innkeeper behind it, casks behind them.
        const len = Math.min(5, r.w - 6);
        const cells: Array<[number, number, string]> = [];
        for (let k = 0; k < len; k++) cells.push([r.x + 1 + k, r.y + 2, 'C']);
        if (putAll(cells)) {
          workAt({ x: r.x + 1 + Math.floor(len / 2), y: r.y + 1 });
          for (let k = 0; k < len; k += 2) put(r.x + 1 + k, r.y, 'X');
        }
        hearth(r, r.x + r.w - 3);
        rug(r.x + r.w - 5, r.y + 1, 5, 2);
        for (let k = 0; k < 4; k++) table(r, 1, k % 2 === 1);
        candle(r);
        break;
      }
      case 'forge':
        for (const fx of [cx - 2, cx - 4, cx + 1, cx + 3, r.x + 1]) {
          if (!putAll([[fx, r.y, 'F'], [fx + 1, r.y, 'F']])) continue;
          plan.lights.push({ x: fx, y: r.y, kind: 'forge' }, { x: fx + 1, y: r.y, kind: 'forge' });
          if (put(fx + 1, r.y + 2, 'V')) workAt({ x: fx + 2, y: r.y + 2 });
          break;
        }
        put(r.x + r.w - 1, r.y, 'J');
        put(r.x + r.w - 1, r.y + 1, 'J');
        corner(r, 'X', 2);
        break;
      case 'nave': {
        if (put(cx, r.y, 'Q')) workAt({ x: cx, y: r.y + 1 });
        for (const dx of [-2, 2]) if (put(cx + dx, r.y, '!')) plan.lights.push({ x: cx + dx, y: r.y, kind: 'candle' });
        for (let y = r.y + 3; y < r.y + r.h - 2; y += 2) {
          for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
            if (Math.abs(x - cx) <= 0) continue;
            if (put(x, y, 'P')) plan.seats.push({ x, y });
          }
        }
        for (let y = r.y + 2; y < r.y + r.h - 1; y++) if (g.get(cx, y) === '.' && !reserved.has(g.idx(cx, y))) g.set(cx, y, ',');
        break;
      }
      case 'vestry':
        beds(r, 1);
        put(r.x + r.w - 1, r.y + r.h - 1, 'L');
        candle(r);
        if (!plan.box) boxIn(r);
        break;
      case 'hall': {
        const len = Math.min(6, r.w - 8);
        const y = r.y + Math.floor(r.h / 2);
        table(r, len, true, { x: cx - Math.floor(len / 2), y });
        hearth(r, r.x + 1);
        rug(r.x, r.y + 1, 3, 2);
        corner(r, 'L', 1);
        break;
      }
      case 'office':
        if (put(cx, r.y, 'D') && put(cx, r.y + 1, 'h')) workAt({ x: cx, y: r.y + 1 });
        lineWalls({ ...r, h: 1 }, 'L', 0.5);
        if (!plan.box) boxIn(r);
        candle(r);
        break;
      case 'guardroom':
        table(r, 2, false);
        put(r.x, r.y, 'J');
        put(r.x, r.y + 1, 'J');
        put(r.x, r.y + 2, 'J');
        workAt({ x: r.x + 2, y: r.y + r.h - 2 });
        hearth(r, r.x + r.w - 2);
        break;
      case 'barracks':
        beds(r, 3);
        candle(r);
        break;
      case 'armoury':
        lineWalls(r, 'J', 0.5);
        if (!plan.box) boxIn(r);
        break;
      case 'barn':
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + Math.floor(r.w / 3); x++) if (rng.chance(0.75) && !reserved.has(g.idx(x, y))) g.set(x, y, 'O');
        beds(r, 4);
        lineWalls({ ...r, x: r.x + r.w - 3, w: 3 }, 'X', 0.4);
        hearth(r, r.x + r.w - 5);
        table(r, 2, false);
        workAt({ x: cx, y: r.y + r.h - 2 });
        break;
      case 'mill':
        if (putAll([[cx - 1, r.y + 1, 'M'], [cx, r.y + 1, 'M']])) workAt({ x: cx + 1, y: r.y + 1 });
        lineWalls(r, 'X', 0.5);
        break;
      case 'longhall': {
        const y = r.y + Math.floor(r.h / 2);
        if (put(cx, y, 'H')) {
          plan.lights.push({ x: cx, y, kind: 'hearth' });
          plan.hearth = { x: cx, y: y + 1 };
        }
        for (const dy of [-2, 2]) for (let x = cx - 4; x <= cx + 4; x++) if (Math.abs(x - cx) > 1 && put(x, y + dy, 'P')) plan.seats.push({ x, y: y + dy });
        rug(cx - 1, y - 1, 3, 3);
        table(r, 2, true);
        corner(r, 'X', 2);
        break;
      }
      case 'smokehouse':
        for (const y of [r.y + 1, r.y + 3]) for (let x = r.x + 1; x < r.x + Math.floor(r.w / 2) - 1; x++) put(x, y, 'R');
        workAt({ x: r.x + 1, y: r.y + 2 });
        hearth(r, r.x + r.w - 3);
        table(r, 2, true);
        corner(r, 'X', 2);
        break;
    }
  }
  // Nowhere to sit? Then the floor will do: the hearth front, or the middle of the main room.
  if (!plan.seats.length) plan.seats.push(plan.hearth ?? { x: main.x + Math.floor(main.w / 2), y: main.y + Math.floor(main.h / 2) });
  if (!plan.work.length) plan.work.push(plan.seats[0]);
  return plan;
}

/**
 * Turn a plan a number of quarter-turns clockwise, everything in it with it. A plan is generated with
 * its door in the bottom wall; turning it puts the door in whichever wall you came in through.
 */
export function turnPlan(plan: InteriorPlan, quarters: number): InteriorPlan {
  let p = plan;
  for (let q = 0; q < ((quarters % 4) + 4) % 4; q++) {
    const g = p.grid;
    const H = g.h;
    const rows: string[] = [];
    for (let y = 0; y < g.w; y++) {
      let row = '';
      for (let x = 0; x < H; x++) row += g.get(y, H - 1 - x); // new (x, y) came from old (y, H-1-x)
      rows.push(row);
    }
    const pt = (a: Point): Point => ({ x: H - 1 - a.y, y: a.x });
    p = {
      ...p,
      grid: new Grid(rows),
      entrance: pt(p.entrance),
      inside: pt(p.inside),
      beds: p.beds.map(pt),
      seats: p.seats.map(pt),
      work: p.work.map(pt),
      hearth: p.hearth && pt(p.hearth),
      box: p.box && pt(p.box),
      lights: p.lights.map((l) => ({ ...l, ...pt(l) })),
      rooms: p.rooms.map((r) => ({ name: r.name, x: H - r.y - r.h, y: r.x, w: r.h, h: r.w })),
    };
  }
  return p;
}

/** Guess what a building is from its name, for towns that don't say. */
export function guessKind(name: string): BuildingKind {
  const n = name.toLowerCase();
  const table: Array<[RegExp, BuildingKind]> = [
    [/inn|lantern|tavern/, 'inn'], [/forge|smith/, 'forge'], [/chapel|church|shrine/, 'chapel'], [/hall/, 'hall'],
    [/guard|watch/, 'guardhouse'], [/mill/, 'mill'], [/longhouse/, 'longhouse'], [/smokehouse/, 'smokehouse'],
    [/barn/, 'barn'], [/farm/, 'farmhouse'], [/healer|herbalist/, 'healer'], [/weaver/, 'weaver'], [/hunter/, 'hunter'],
  ];
  return table.find(([re]) => re.test(n))?.[1] ?? 'cottage';
}
