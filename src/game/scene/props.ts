// The things that make a town look lived in: street lamps along the roads, a signpost at each way out,
// benches and a notice board by the well, and round each building whatever its trade leaves lying about —
// barrels by the inn, a woodpile by the cottage, a haycart by the barn, nets by the smokehouse. Bushes,
// flowers, stumps and stones in the grass; a scarecrow in each field.
//
// Placed once per town from the world seed, the same every visit. Solid ones block your way (and everyone
// else's), but never so as to cut anywhere off: a prop only goes where everything around it stays joined up.

import { DIRS } from '../../engine/map.ts';
import type { Point } from '../../engine/map.ts';
import { Rng } from '../../engine/rng.ts';
import { kindOf } from './buildings.ts';
import type { Scene } from '../scene.ts';

export type PropKind =
  | 'lamp' | 'signpost' | 'bench' | 'noticeboard' | 'barrel' | 'crates' | 'sacks' | 'woodpile' | 'chopblock'
  | 'haystack' | 'cart' | 'trough' | 'flowerbed' | 'pots' | 'herbs' | 'washing' | 'loomframe' | 'hides'
  | 'anvil' | 'quench' | 'nets' | 'fishrack' | 'dummy' | 'weapons' | 'banner' | 'keg' | 'table' | 'millsacks'
  | 'bush' | 'flowers' | 'stump' | 'stones' | 'scarecrow' | 'birdbath' | 'ash'
  | 'fern' | 'mushrooms' | 'log' | 'berries' | 'heather' | 'boulder' | 'menhir' | 'firering';

export interface Prop {
  kind: PropKind;
  v: number; // a variant, for the picture
}

/** Walk over these; everything else is in the way. */
const FLAT = new Set<PropKind>(['flowers', 'flowerbed', 'herbs', 'ash', 'fern', 'mushrooms', 'heather', 'firering']);
export const solidProp = (p: Prop | undefined) => !!p && !FLAT.has(p.kind);

/** What each trade leaves about its door. */
const BY_KIND: Record<string, PropKind[]> = {
  cottage: ['woodpile', 'flowerbed', 'barrel', 'bench', 'washing', 'pots', 'chopblock'],
  farmhouse: ['haystack', 'cart', 'trough', 'woodpile', 'sacks', 'flowerbed', 'barrel'],
  barn: ['haystack', 'haystack', 'cart', 'trough', 'sacks', 'crates'],
  healer: ['herbs', 'herbs', 'pots', 'pots', 'bench', 'flowerbed'],
  weaver: ['loomframe', 'washing', 'crates', 'flowerbed', 'bench'],
  hunter: ['hides', 'woodpile', 'chopblock', 'stump', 'barrel'],
  inn: ['keg', 'keg', 'table', 'bench', 'barrel', 'crates', 'trough'],
  forge: ['anvil', 'quench', 'crates', 'woodpile', 'barrel'],
  chapel: ['flowerbed', 'bench', 'birdbath', 'flowerbed'],
  hall: ['banner', 'bench', 'flowerbed', 'barrel'],
  guardhouse: ['weapons', 'dummy', 'barrel', 'crates'],
  mill: ['millsacks', 'millsacks', 'cart', 'crates', 'barrel'],
  longhouse: ['woodpile', 'barrel', 'hides', 'bench', 'chopblock'],
  smokehouse: ['fishrack', 'nets', 'barrel', 'crates', 'woodpile'],
};

const NAMES: Record<PropKind, string> = {
  lamp: 'A street lamp on an iron post.',
  signpost: 'A signpost.',
  bench: 'A wooden bench, worn smooth.',
  noticeboard: 'The notice board: a lost goat, a wedding, a reward gone yellow with age.',
  barrel: 'A water butt, half full.',
  crates: 'Crates, stacked and roped.',
  sacks: 'Sacks of grain.',
  woodpile: 'A woodpile, stacked for winter.',
  chopblock: 'A chopping block, an axe bitten into it.',
  haystack: 'A haystack.',
  cart: 'A handcart.',
  trough: 'A water trough.',
  flowerbed: 'A bed of flowers.',
  pots: 'Pots of herbs by the door.',
  herbs: 'A herb patch: feverwort, sage, mint.',
  washing: 'Washing on the line.',
  loomframe: 'Cloth stretched on a frame to dry.',
  hides: 'Hides pegged out on a frame.',
  anvil: 'An anvil for work done outside.',
  quench: 'A quenching trough, the water scummed with scale.',
  nets: 'Nets hung out to dry.',
  fishrack: 'Fish split and hung on a rack to smoke.',
  dummy: 'A straw man for sword practice, much stabbed.',
  weapons: 'A rack of spears.',
  banner: 'A banner on a pole.',
  keg: 'Kegs of ale.',
  table: 'A table set outside the inn.',
  millsacks: 'Sacks of flour.',
  bush: 'A bush.',
  flowers: 'Wildflowers.',
  stump: 'An old stump.',
  stones: 'A few stones.',
  scarecrow: 'A scarecrow in an old coat.',
  birdbath: 'A stone birdbath.',
  ash: 'Ash and charred wood. Something burned here.',
  fern: 'Bracken, waist high.',
  mushrooms: 'A ring of mushrooms. Best not to eat them.',
  log: 'A fallen tree, furred with moss.',
  berries: 'A bramble heavy with berries — or thorns, out of season.',
  heather: 'Heather, purple and wiry.',
  boulder: 'A boulder, grey and lichened.',
  menhir: 'A standing stone, older than anyone knows. Something is carved on it, worn almost smooth.',
  firering: 'An old fire ring, long cold. Someone camped here once.',
};
export const propWords = (p: Prop, scene: Scene) => {
  if (p.kind === 'lamp') return scene.lit.has(lampIndex(scene, p)) ? 'A street lamp, burning. (Walk into it to put it out.)' : 'A street lamp, unlit. (Walk into it to light it.)';
  return NAMES[p.kind];
};

/** The ink glyph for each, for the paper look. */
export const PROP_GLYPH: Record<PropKind, string> = {
  lamp: '¡', signpost: '¶', bench: '┬', noticeboard: '▤', barrel: '◘', crates: '▪', sacks: '▪', woodpile: '≡', chopblock: '▫',
  haystack: '⌂', cart: 'ö', trough: '▬', flowerbed: '*', pots: '◦', herbs: '"', washing: '╥', loomframe: '╥', hides: '╥',
  anvil: '▼', quench: '▬', nets: '#', fishrack: '╥', dummy: '¥', weapons: '¦', banner: '¶', keg: '◘', table: '┬', millsacks: '▪',
  bush: '♣', flowers: '*', stump: '°', stones: '°', scarecrow: '¥', birdbath: 'Ŷ', ash: ',',
  fern: '"', mushrooms: '∙', log: '═', berries: '♣', heather: ',', boulder: '●', menhir: '▮', firering: '∘',
};

/** Would a solid thing at (x, y) cut a way off? Its walkable neighbours must stay joined round the ring. */
function keepsJoined(scene: Scene, x: number, y: number): boolean {
  const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([dx, dy]) => scene.passable(x + dx, y + dy));
  const orth = [1, 3, 5, 7].filter((k) => ring[k]);
  if (orth.length === 0) return false;
  const seen = new Set<number>([orth[0]]);
  const queue = [orth[0]];
  while (queue.length) {
    const k = queue.pop()!;
    for (const j of [(k + 1) % 8, (k + 7) % 8]) {
      if (!ring[j] || seen.has(j)) continue;
      seen.add(j);
      queue.push(j);
    }
  }
  return orth.every((k) => seen.has(k));
}

/** What grows and lies about in each wild place. */
const WILD: Record<string, { edge: PropKind[]; open: PropKind[]; density: number }> = {
  whisperwood: { edge: ['fern', 'fern', 'mushrooms', 'log', 'stump', 'berries'], open: ['fern', 'flowers', 'bush', 'mushrooms', 'stones'], density: 0.09 },
  hollow: { edge: ['fern', 'log', 'stump', 'bush'], open: ['stones', 'firering', 'stump', 'fern'], density: 0.06 },
  stones: { edge: ['heather', 'boulder', 'fern'], open: ['heather', 'heather', 'flowers', 'stones', 'menhir'], density: 0.07 },
  pass: { edge: ['boulder', 'heather', 'stones'], open: ['heather', 'stones', 'boulder', 'bush'], density: 0.07 },
};

/** The wilds, dressed: bracken and fallen logs under the trees, heather and boulders on the moor. */
function decorateWild(scene: Scene) {
  const g = scene.grid;
  const kit = WILD[scene.loc] ?? WILD.whisperwood;
  const rng = new Rng({ rngState: (scene.g.w.seed ^ 0x77d1 ^ Array.from(scene.loc).reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 7)) >>> 0 });
  const keep = new Set<number>();
  const near = (p: Point, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) keep.add(g.idx(p.x + dx, p.y + dy));
  };
  for (const e of scene.exits) near(e, 2);
  near(scene.layout!.spawn, 2);
  for (const p of Object.values(scene.layout!.features)) near(p, 2);
  for (let y = 1; y < g.h - 1; y++) {
    for (let x = 1; x < g.w - 1; x++) {
      if (g.get(x, y) !== ' ' || keep.has(g.idx(x, y))) continue;
      const byTrail = DIRS.some(([dx, dy]) => [':', '=', 'A', 'x', '|'].includes(g.get(x + dx, y + dy)));
      if (byTrail) continue;
      const edge = DIRS.some(([dx, dy]) => ['T', '^'].includes(g.get(x + dx, y + dy)));
      if (!rng.chance(edge ? kit.density * 1.6 : kit.density)) continue;
      const kind = rng.pick(edge ? kit.edge : kit.open)!;
      const prop: Prop = { kind, v: rng.int(0, 7) };
      if (solidProp(prop) && !keepsJoined(scene, x, y)) continue;
      scene.props.set(g.idx(x, y), prop);
    }
  }
}

export function decorate(scene: Scene) {
  scene.props = new Map();
  if (scene.kind === 'wild' && scene.layout) return decorateWild(scene);
  if (scene.kind !== 'town' || !scene.town) return;
  const g = scene.grid;
  const plan = scene.floorPlan!;
  const rng = new Rng({ rngState: (scene.g.w.seed ^ Array.from(scene.loc).reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 7)) >>> 0 });
  const churchyard = new Set(scene.churchyard.map((p) => g.idx(p.x, p.y)));
  const keep = new Set<number>(); // never on these, nor next to them
  const near = (p: Point, r = 1) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) keep.add(g.idx(p.x + dx, p.y + dy));
  };
  for (const p of Object.values(scene.doorFronts)) near(p);
  for (const p of Object.values(scene.doors)) near(p);
  for (const e of scene.exits) near(e, 2);
  for (const [m, p] of Object.entries(scene.points)) if (!scene.town.buildings[m]) near(p);

  const grassy = (x: number, y: number) => g.inside(x, y) && g.get(x, y) === ' ' && !scene.cellBuilding.has(g.idx(x, y));
  const road = (x: number, y: number) => [':', '=', 'o', 'S', '+'].includes(plan.get(x, y)) || /[0-9]/.test(plan.get(x, y));
  const pass = (x: number, y: number) => scene.passable(x, y);

  /** Would a solid thing here cut a way off? Its walkable neighbours must stay joined round the ring. */
  const safe = (x: number, y: number) => {
    const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]].map(([dx, dy]) => pass(x + dx, y + dy));
    const orth = [1, 3, 5, 7].filter((k) => ring[k]);
    if (orth.length === 0) return false;
    // Runs of walkable ring cells, joined edge to edge (a corner only joins its two sides).
    const seen = new Set<number>([orth[0]]);
    const queue = [orth[0]];
    while (queue.length) {
      const k = queue.pop()!;
      for (const j of [(k + 1) % 8, (k + 7) % 8]) {
        if (!ring[j] || seen.has(j)) continue;
        seen.add(j);
        queue.push(j);
      }
    }
    return orth.every((k) => seen.has(k));
  };

  const put = (p: Point, kind: PropKind, force = false): boolean => {
    const i = g.idx(p.x, p.y);
    if (!grassy(p.x, p.y) || scene.props.has(i) || churchyard.has(i)) return false;
    if (!force && keep.has(i)) return false;
    const prop: Prop = { kind, v: rng.int(0, 7) };
    if (solidProp(prop) && !safe(p.x, p.y)) return false;
    scene.props.set(i, prop);
    return true;
  };

  // ---- Street lamps: along the roads, one every eight cells or so, on the verge.
  const lamps: Point[] = [];
  for (let y = 1; y < g.h - 1; y++) {
    for (let x = 1; x < g.w - 1; x++) {
      if (plan.get(x, y) !== ':' || lamps.some((l) => Math.abs(l.x - x) + Math.abs(l.y - y) < 9)) continue;
      const verge = DIRS.map(([dx, dy]) => ({ x: x + dx, y: y + dy })).find((q) => grassy(q.x, q.y) && !keep.has(g.idx(q.x, q.y)) && !road(q.x, q.y));
      if (verge && put(verge, 'lamp')) lamps.push(verge);
    }
  }

  // ---- A signpost at each road out of town.
  for (const e of scene.exits) {
    for (let r = 2; r <= 4; r++) {
      const spot = [[r, 0], [-r, 0], [0, r], [0, -r], [r, 1], [-r, 1], [1, r], [1, -r]].map(([dx, dy]) => ({ x: e.x + dx, y: e.y + dy })).find((q) => grassy(q.x, q.y) && DIRS.some(([dx, dy]) => road(q.x + dx, q.y + dy)));
      if (spot && put(spot, 'signpost', true)) break;
    }
  }

  // ---- The square: benches by the well, a notice board, a trough.
  const well = scene.points.w;
  if (well) {
    const ring: Point[] = [];
    for (let r = 2; r <= 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push({ x: well.x + dx, y: well.y + dy });
    let placed = 0;
    for (const [kind, n] of [['bench', 2], ['noticeboard', 1], ['trough', 1], ['flowerbed', 2]] as Array<[PropKind, number]>) {
      for (let k = 0; k < n; k++) {
        for (let tries = 0; tries < 40; tries++) {
          const p = ring[rng.int(0, Math.min(ring.length - 1, 30 + placed * 12))];
          if (p && put(p, kind)) {
            placed++;
            break;
          }
        }
      }
    }
  }

  // ---- Round each building: what its trade leaves lying about.
  for (const [pt, cells] of Object.entries(scene.buildings)) {
    const kind = kindOf(scene, pt);
    const want = [...(BY_KIND[kind] ?? BY_KIND.cottage)];
    const ring: Point[] = [];
    const seen = new Set<number>();
    for (const i of cells) {
      const x = i % g.w;
      const y = Math.floor(i / g.w);
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) {
        const q = { x: x + dx, y: y + dy };
        const k = g.idx(q.x, q.y);
        if (seen.has(k) || cells.has(k) || !grassy(q.x, q.y)) continue;
        seen.add(k);
        ring.push(q);
      }
    }
    // The front first (where you'd see it), then the sides.
    const front = scene.doorFronts[pt];
    ring.sort((a, b) => (front ? Math.abs(a.y - front.y) + Math.abs(a.x - front.x) * 0.3 - (Math.abs(b.y - front.y) + Math.abs(b.x - front.x) * 0.3) : 0) + (rng.next() - 0.5) * 4);
    const count = Math.min(want.length, 3 + rng.int(0, 2) + (cells.size > 50 ? 1 : 0));
    let made = 0;
    for (const p of ring) {
      if (made >= count) break;
      const k = want[made % want.length];
      if (put(p, k)) made++;
    }
  }

  // ---- A scarecrow in each field.
  const fieldSeen = new Set<number>();
  for (let i = 0; i < g.cells.length; i++) {
    if (plan.cells[i] !== '"' || fieldSeen.has(i)) continue;
    const field: Point[] = [];
    const queue = [i];
    fieldSeen.add(i);
    while (queue.length) {
      const k = queue.pop()!;
      field.push({ x: k % g.w, y: Math.floor(k / g.w) });
      for (const [dx, dy] of DIRS) {
        const j = g.idx((k % g.w) + dx, Math.floor(k / g.w) + dy);
        if (plan.cells[j] === '"' && !fieldSeen.has(j)) (fieldSeen.add(j), queue.push(j));
      }
    }
    if (field.length < 20) continue;
    const mid = field.reduce((a, p) => ({ x: a.x + p.x / field.length, y: a.y + p.y / field.length }), { x: 0, y: 0 });
    const spot = field.sort((a, b) => Math.abs(a.x - mid.x) + Math.abs(a.y - mid.y) - (Math.abs(b.x - mid.x) + Math.abs(b.y - mid.y)))[rng.int(0, 3)];
    if (spot && !keep.has(g.idx(spot.x, spot.y)) && safe(spot.x, spot.y)) scene.props.set(g.idx(spot.x, spot.y), { kind: 'scarecrow', v: rng.int(0, 7) });
  }

  // ---- The grass between: bushes and stumps out of the way, flowers anywhere.
  for (let y = 2; y < g.h - 2; y++) {
    for (let x = 2; x < g.w - 2; x++) {
      if (!grassy(x, y)) continue;
      const byRoad = DIRS.some(([dx, dy]) => road(x + dx, y + dy));
      const byWall = DIRS.some(([dx, dy]) => scene.cellBuilding.has(g.idx(x + dx, y + dy)));
      const byTrees = DIRS.some(([dx, dy]) => g.get(x + dx, y + dy) === 'T');
      const r = rng.next();
      if (!byRoad && !byWall && r < (byTrees ? 0.09 : 0.025)) put({ x, y }, rng.pick(['bush', 'bush', 'stump', 'stones'] as PropKind[])!);
      else if (r > 0.955) put({ x, y }, 'flowers');
    }
  }
}

const lampIndex = (scene: Scene, p: Prop) => [...scene.props].find(([, q]) => q === p)?.[0] ?? -1;

/** The lamps that are lit. */
export function lampLights(scene: Scene): Array<Point & { r: number; kind: 'lamp' }> {
  const out: Array<Point & { r: number; kind: 'lamp' }> = [];
  for (const [i, p] of scene.props) if (p.kind === 'lamp' && scene.lit.has(i)) out.push({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w), r: 3.4, kind: 'lamp' });
  return out;
}

const strings = new WeakMap<Scene, { key: string; cells: Set<number> }>();
/** On fair days and wedding days: strings of lanterns across the gathering place. */
export function festoons(scene: Scene): Set<number> {
  if (scene.kind !== 'town' || !scene.festive) return new Set();
  const key = `${scene.g.w.day}`;
  const had = strings.get(scene);
  if (had?.key === key) return had.cells;
  const g = scene.grid;
  const t = scene.town!;
  const spot = scene.points[t.buildings[t.social] ? (scene.points.s && !t.buildings.s ? 's' : 'w') : t.social] ?? scene.points.w;
  const cells = new Set<number>();
  if (spot) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const x = spot.x + dx;
        const y = spot.y + dy;
        if (!g.inside(x, y) || scene.cellBuilding.has(g.idx(x, y)) || !scene.passable(x, y)) continue;
        if ((dy === -3 || dy === 1) && Math.abs(dx) <= 5) cells.add(g.idx(x, y)); // two strings, across and across
      }
    }
  }
  strings.set(scene, { key, cells });
  return cells;
}

/** Bonfire night: where the fire is built, on the green or by the well. */
export function bonfireAt(scene: Scene): Point | undefined {
  const g = scene.g.w;
  const t = scene.town;
  if (!t) return undefined;
  const spot = scene.points[t.buildings[t.social] ? (scene.points.s && !t.buildings.s ? 's' : 'w') : t.social] ?? scene.points.w;
  if (!spot) return undefined;
  void g;
  for (const [dx, dy] of [[3, 2], [-3, 2], [3, -2], [-3, -2], [0, 3], [4, 0], [-4, 0]]) {
    const p = { x: spot.x + dx, y: spot.y + dy };
    if (scene.passable(p.x, p.y) && !scene.cellBuilding.has(scene.grid.idx(p.x, p.y)) && !scene.isExit(p.x, p.y)) return p;
  }
  return undefined;
}
