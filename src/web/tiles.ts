// Tile mode: which 16×16 tile in Kenney's 1-Bit Pack (CC0, kenney.nl) stands for each thing on the map.
// Returns undefined to fall back to the ink glyph (water, the well, ruins…), or null for "draw nothing".
// Tile numbers are row * 49 + column on the packed monochrome sheet.

import type { Cell, Drawable, Scene } from '../game/scene.ts';

export const TILE = 16;
export const SHEET_COLS = 49;

const ROLE: Record<string, number> = {
  farmer: 74, farmhand: 73, elder: 122, healer: 220, priest: 24, captain: 26,
  innkeeper: 77, smith: 28, urchin: 223, peddler: 471, outlaw: 76,
  fisher: 75, hunter: 29, weaver: 78, labourer: 123, apprentice: 27, child: 223,
};
const FURNITURE = [397, 346, 403, 452, 456, 400, 650];
const CRITTER: Record<string, number> = { chicken: 368, dog: 372, cat: 373, crow: 1049, bird: 1049, rat: 374 };

export function groundTile(scene: Scene, x: number, y: number, c: Cell): number | null | undefined {
  const raw = scene.grid.get(x, y);
  const k = scene.kind;
  if (k === 'interior') return scene.seen[scene.grid.idx(x, y)] ? insideTile(raw, c) : null;
  const houseDoor = k === 'town' && raw === '+' && scene.cellBuilding.has(scene.grid.idx(x, y));
  if (k === 'town' && (raw === 'R' || raw === '#' || houseDoor) && !scene.burnedAt(scene.grid.idx(x, y))) {
    const r = roofTile(scene, x, y);
    if (r !== undefined) return r;
  }
  if (c.ch === ' ') return null;
  if (c.ch === '†') return 686;
  if (c.ch === '*') return 575; // wedding bunting
  if (k === 'town' && (c.ch === '░' || c.ch === '▒')) return undefined; // ruins stay ink
  switch (raw) {
    case '#':
      return k === 'dungeon' ? (c.ch === ' ' ? null : 892) : 643;
    case '+':
      return houseDoor || k !== 'town' ? 790 : 2; // a gate in a fence is just the path running through
    case '^':
      return c.ch === ' ' ? null : 17;
    case 'A':
      return 982;
    case 'x':
    case 'F':
      return c.ch === '☼' ? 504 : undefined;
    case 'T':
      return c.ch === '♠' ? 50 : 49;
    case '"':
      return c.ch === '"' ? 98 : c.ch === ',' ? 5 : null;
    case 'S':
      return c.ch === '■' ? 650 : undefined;
    case '_':
      return 203;
    case '-':
      return 152;
    case '|':
      return k === 'wild' ? 148 : 151;
    case '>':
      return 1005;
    case '<':
      return 1003;
    case '%':
      return 620;
    case ':':
      return c.ch === '◇' ? 1048 : 2;
    case '.': {
      if (k === 'dungeon') return undefined;
      // Furniture along the walls, the same every time: beds, shelves, dressers, chairs, tables, a stove, barrels.
      const byWall = [scene.grid.get(x, y - 1), scene.grid.get(x + 1, y), scene.grid.get(x - 1, y)].includes('#');
      const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
      return byWall && h % 4 === 0 ? FURNITURE[h % FURNITURE.length] : null;
    }
    case ' ':
      return c.ch === "'" ? 6 : c.ch === ',' ? 5 : undefined;
  }
  return undefined;
}

/**
 * A house door, drawn over the roof's edge and turned to face its street: the sheet's door faces south,
 * so a door in the north wall turns right round, one in the east or west wall a quarter turn.
 */
export function doorOverlay(scene: Scene, x: number, y: number): { tile: number; turn?: Facing } | undefined {
  if (scene.kind !== 'town' || scene.grid.get(x, y) !== '+') return undefined;
  const i = scene.grid.idx(x, y);
  const pt = scene.cellBuilding.get(i);
  if (!pt || scene.burnedAt(i)) return undefined;
  const front = scene.doorFronts[pt];
  const door = scene.doors[pt];
  // Any door of the building: face whichever side is open street.
  const out = door && door.x === x && door.y === y && front ? { x: front.x - x, y: front.y - y } : ([[0, 1], [0, -1], [1, 0], [-1, 0]].map(([dx, dy]) => ({ x: dx, y: dy })).find((d) => !scene.cellBuilding.has(scene.grid.idx(x + d.x, y + d.y))) ?? { x: 0, y: 1 });
  const rot = out.y > 0 ? 0 : out.y < 0 ? 2 : out.x > 0 ? 3 : 1;
  return { tile: 790, turn: rot ? { rot, flip: false } : undefined };
}

/** Shingled roofs: edges and corners from which neighbours are the same building. */
function roofTile(scene: Scene, x: number, y: number): number | undefined {
  const pt = scene.cellBuilding.get(scene.grid.idx(x, y));
  if (!pt) return undefined;
  const same = (dx: number, dy: number) => scene.cellBuilding.get(scene.grid.idx(x + dx, y + dy)) === pt && scene.grid.inside(x + dx, y + dy);
  const up = same(0, -1);
  const down = same(0, 1);
  const left = same(-1, 0);
  const right = same(1, 0);
  const row = !up ? 0 : !down ? 2 : 1;
  const col = !left ? 0 : !right ? 2 : 1;
  return [[784, 785, 786], [833, 834, 835], [882, 883, 884]][row][col];
}

const INSIDE: Record<string, number | null> = {
  '#': 643, W: 350, E: 790, '.': null, ',': 834, B: 397, h: 452, P: 396, O: 98, N: 456, D: 394, L: 347, X: 650,
  C: 395, V: 645, Q: 668, J: 646, R: 548, M: 705, U: 691, G: 548, ' ': null,
};

/** How to turn an indoor tile: quarter-turns clockwise, and a mirror. */
export interface Facing {
  rot: number;
  flip: boolean;
}

const WALLS = new Set(['#', 'W', 'E']);
const BACK_TO_WALL = new Set(['W', 'L', 'H', 'J', 'Q', 'D', 'G', 'U', 'F', 'R']);

/**
 * The sheet draws furniture side-on or front-on. Things that stand against a wall turn so their back is
 * to it (a window looks out from whichever wall it's in); a chair turns to its table or desk; a bed
 * puts its head to the nearer wall.
 */
export function facing(grid: { get(x: number, y: number): string }, x: number, y: number): Facing | undefined {
  const c = grid.get(x, y);
  const wallAt = (dx: number, dy: number) => WALLS.has(grid.get(x + dx, y + dy)) || grid.get(x + dx, y + dy) === ' ';
  if (c === 'W') {
    // A window: which side is outside?
    if (grid.get(x, y - 1) === ' ' || y === 0) return undefined;
    if (grid.get(x + 1, y) === ' ') return { rot: 1, flip: false };
    if (grid.get(x - 1, y) === ' ') return { rot: 3, flip: false };
    if (grid.get(x, y + 1) === ' ') return { rot: 2, flip: false };
    return undefined;
  }
  if (c === 'E') {
    // The door out faces the street, whichever wall it's in.
    if (grid.get(x, y - 1) === ' ') return { rot: 2, flip: false };
    if (grid.get(x + 1, y) === ' ') return { rot: 3, flip: false };
    if (grid.get(x - 1, y) === ' ') return { rot: 1, flip: false };
    return undefined;
  }
  if (c === 'h') {
    const desk = (dx: number, dy: number) => ['N', 'D'].includes(grid.get(x + dx, y + dy));
    if (desk(-1, 0)) return { rot: 0, flip: true }; // table to the left: turn round to face it
    if (desk(1, 0)) return undefined;
    // Above or below a table: alternate, so a row of chairs reads as people facing each other in pairs.
    if (desk(0, 1) || desk(0, -1)) return x % 2 ? { rot: 0, flip: true } : undefined;
    return undefined;
  }
  if (c === 'B') {
    // Head to the nearer side wall.
    let l = 0;
    let r = 0;
    while (l < 30 && !WALLS.has(grid.get(x - l - 1, y))) l++;
    while (r < 30 && !WALLS.has(grid.get(x + r + 1, y))) r++;
    return r < l ? { rot: 0, flip: true } : undefined;
  }
  if (BACK_TO_WALL.has(c)) {
    if (wallAt(0, -1)) return undefined; // against the back wall: as drawn
    if (wallAt(1, 0)) return { rot: 1, flip: false };
    if (wallAt(-1, 0)) return { rot: 3, flip: false };
    if (wallAt(0, 1)) return { rot: 2, flip: false };
  }
  return undefined;
}

function insideTile(raw: string, c: Cell): number | null | undefined {
  if (raw === 'H' || raw === 'F') return c.ch === '☼' ? 504 : 400;
  if (raw === '!') return c.ch === '¡' ? 739 : 738;
  return INSIDE[raw];
}

export function thingTile(scene: Scene, d: Drawable): number | undefined {
  const w = scene.g.w;
  if (d.kind === 'player') return 25;
  if (d.kind === 'pickup') return ({ '*': 311, '¤': 303, '♦': 386, '◆': 524 } as Record<string, number>)[d.ch] ?? 311;
  if (d.kind === 'critter') return CRITTER[scene.critters[Number(d.id.slice(7))]?.kind ?? ''];
  if (d.kind === 'npc') return ROLE[w.npcs[d.id]?.role] ?? 123;
  const a = scene.actors.find((x) => x.id === d.id);
  const npc = a?.spec?.npc ? w.npcs[a.spec.npc] : undefined;
  if (npc) return a?.boss ? 175 : ROLE[npc.role] ?? 76;
  switch (d.ch) {
    case 'w':
      return scene.kind === 'wild' ? 370 : 320;
    case 'z':
      return 322;
    case 'h':
      return 372;
    case 'g':
      return 419;
    case 'K':
      return 175;
    case 'b':
      return 469;
    case 'a':
      return 272; // cave spider
    case 'v':
      return 418; // bat
    case 'j':
      return 366; // ash-slime
    case 'i':
      return 415; // fire imp
    case 'Ω':
      return 422; // the Ember Heart
    case 'e':
      return 321; // ember-wight
  }
  return undefined;
}
