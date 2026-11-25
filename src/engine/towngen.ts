// Towns grown rather than drawn: a clearing in the forest with a ragged, wandering edge; roads that wind in
// from the edges to a market square; houses (some L-shaped) facing whichever street they stand on, each with
// a path to its door; yards, fields and gardens; a river with bridges, or a lake with a shore.
// Produces rows in the same legend as a hand-drawn town (see map.ts), so everything downstream is unchanged.

import { DIRS, Grid, PASSABLE, distanceField, parseTown } from './map.ts';
import type { Point } from './map.ts';
import { Rng } from './rng.ts';

export interface TownBuildingSpec {
  marker: string;
  w: number; // along the street
  h: number; // back from the street
  inner?: string[]; // more named spots inside (a counter, a hearth)
  near?: 'square' | 'river' | 'edge'; // where it would rather stand
}

export interface TownSpec {
  W: number;
  H: number;
  buildings: TownBuildingSpec[];
  exits: Array<{ side: 'n' | 's' | 'e' | 'w'; digit: string }>;
  lake?: boolean; // a lake with a shore spot 'l'
  pond?: boolean; // a small pond, no spot
  river?: string; // a river through the town; the bridge watch spot is this marker
  fields?: number; // fenced crop fields; the first is marked 'f'
  gardens?: number; // small fenced vegetable plots
  churchyard?: boolean; // marked 'y' (default true)
  spots?: string[]; // open-ground spots near the square (a green)
}

export function generateTown(seed: number, spec: TownSpec): string {
  for (let attempt = 0; attempt < 60; attempt++) {
    const rows = tryTown(seed + attempt * 7919, spec);
    if (rows) return rows;
  }
  throw new Error('could not generate a connected town');
}

type Facing = 'n' | 's' | 'e' | 'w'; // the side the door is on
const OUT: Record<Facing, Point> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };

function tryTown(seed: number, spec: TownSpec): string | undefined {
  const rng = new Rng({ rngState: (seed ^ 0x51ed27) >>> 0 });
  const { W, H } = spec;
  const g = Grid.filled(W, H, ' ');
  const cx = Math.floor(W / 2) + rng.int(-3, 3);
  const cy = Math.floor(H / 2) + rng.int(-1, 1);

  // ---- The clearing: an ellipse with a wobbling rim, forest beyond it, thinning trees at its edge.
  const ph = [rng.next() * 6.28, rng.next() * 6.28, rng.next() * 6.28, rng.next() * 6.28];
  const rim = (x: number, y: number) => {
    const a = Math.atan2((y - cy) * 2, x - cx);
    const f = 1 + 0.13 * Math.sin(2 * a + ph[0]) + 0.09 * Math.sin(3 * a + ph[1]) + 0.06 * Math.sin(5 * a + ph[2]) + 0.04 * Math.sin(9 * a + ph[3]);
    return Math.sqrt(((x - cx) / (W / 2 - 1)) ** 2 + ((y - cy) / (H / 2 - 1)) ** 2) / f;
  };
  const inTown = (x: number, y: number, slack = 0.92) => rim(x, y) < slack;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = rim(x, y);
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      const tree = edge || d > 1 || (d > 0.82 && rng.chance((d - 0.82) * 4)) || rng.chance(0.015);
      g.set(x, y, tree ? 'T' : ' ');
    }
  }

  const open = (c: string) => c === ' ' || c === 'T';
  const lay = (x: number, y: number) => {
    const c = g.get(x, y);
    if (c === '~' || c === '=') g.set(x, y, '=');
    else if (open(c) || c === '"') g.set(x, y, ':');
  };

  // ---- A river, north to south, wandering; roads will bridge it.
  let riverX: number[] | undefined;
  if (spec.river) {
    const base = cx + (rng.chance(0.5) ? -1 : 1) * rng.int(8, 14);
    const p = rng.next() * 6;
    riverX = [];
    for (let y = 0; y < H; y++) {
      const rx = base + Math.round(3 * Math.sin(y / 5 + p) + 1.5 * Math.sin(y / 2.3 + p * 2));
      riverX.push(rx);
      for (let x = rx - 1; x <= rx + 1; x++) g.set(x, y, '~');
    }
  }

  // ---- Roads: from each side toward the square, wandering a little. Sides without an exit still get a lane.
  const square = { x: cx, y: cy };
  const roads = new Set<number>();
  const walk = (from: Point, to: Point) => {
    let x = from.x;
    let y = from.y;
    const horiz = Math.abs(to.x - x) > Math.abs(to.y - y);
    let drift = 0;
    for (let guard = 0; guard < 600 && (x !== to.x || y !== to.y); guard++) {
      lay(x, y);
      roads.add(g.idx(x, y));
      const along = horiz ? to.x - x : to.y - y;
      const across = horiz ? to.y - y : to.x - x;
      // Mostly onward; now and then a sidestep, never wandering far from the line.
      if (along !== 0 && (Math.abs(across) <= Math.abs(along) / 2 || rng.chance(0.75))) {
        if (rng.chance(0.12)) drift = clamp(drift + rng.pick([-1, 1])!, -2, 2);
        if (drift !== 0 && rng.chance(0.25) && Math.abs(across - drift) < Math.abs(along)) {
          if (horiz) y += Math.sign(drift);
          else x += Math.sign(drift);
          drift -= Math.sign(drift);
        } else if (horiz) x += Math.sign(along);
        else y += Math.sign(along);
      } else if (across !== 0) {
        if (horiz) y += Math.sign(across);
        else x += Math.sign(across);
      } else if (horiz) x += Math.sign(along);
      else y += Math.sign(along);
      x = clamp(x, 1, W - 2);
      y = clamp(y, 1, H - 2);
    }
    lay(x, y);
    roads.add(g.idx(x, y));
  };
  const ends: Record<Facing, Point> = {
    w: { x: 1, y: cy + rng.int(-3, 3) },
    e: { x: W - 2, y: cy + rng.int(-3, 3) },
    n: { x: cx + rng.int(-6, 6), y: 1 },
    s: { x: cx + rng.int(-6, 6), y: H - 2 },
  };
  for (const side of ['w', 'e', 'n', 's'] as Facing[]) {
    const exit = spec.exits.find((e) => e.side === side);
    let end = ends[side];
    if (!exit) {
      // A lane that peters out inside the clearing.
      const t = side === 'n' || side === 's' ? 0.55 : 0.65;
      end = { x: Math.round(cx + (end.x - cx) * t), y: Math.round(cy + (end.y - cy) * t) };
    }
    walk(end, square);
    if (exit) g.set(side === 'w' ? 0 : side === 'e' ? W - 1 : end.x, side === 'n' ? 0 : side === 's' ? H - 1 : end.y, exit.digit);
  }
  // A back lane or two, looping between the arms, for houses to stand along.
  for (let k = 0; k < 2; k++) {
    const a = { x: cx + rng.int(-W / 3, -W / 6), y: cy + (k ? 1 : -1) * rng.int(4, Math.floor(H / 3)) };
    const b = { x: cx + rng.int(W / 6, W / 3), y: a.y + rng.int(-2, 2) };
    if (!inTown(a.x, a.y, 0.8) || !inTown(b.x, b.y, 0.8)) continue;
    walk(a, b);
    walk({ x: (a.x + b.x) >> 1, y: a.y }, { x: (a.x + b.x) >> 1, y: cy });
  }

  // ---- The square: a cobbled blob, a well, market stalls.
  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 7; x <= cx + 7; x++) {
      const d = ((x - cx) / (5.5 + rng.next())) ** 2 + ((y - cy) / (2.6 + rng.next() * 0.6)) ** 2;
      if (d <= 1 && g.get(x, y) !== '~') {
        lay(x, y);
        roads.add(g.idx(x, y));
      }
    }
  }
  const squareCells = new Set<number>();
  for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 6; x <= cx + 6; x++) squareCells.add(g.idx(x, y));
  g.set(cx + 1, cy - 1, 'o');
  g.set(cx + 1, cy, 'w');
  const stalls = rng.int(2, 3);
  for (let i = 0; i < stalls; i++) g.set(cx - 4 + i * 2, cy + 2, 'S');
  g.set(cx - 3, cy + 1, 'm');

  // ---- Placing things along the streets: houses, yards, fields.
  const roadList = () => [...roads].map((i) => ({ x: i % W, y: Math.floor(i / W) })).filter((p) => g.get(p.x, p.y) === ':');
  const nearRiver = (x: number, y: number) => !!riverX && Math.abs(riverX[clamp(y, 0, H - 1)] - x) <= 5;

  /**
   * Stamp a footprint facing the road cell `r`, `gap` steps out from it: `along` wide, `depth` deep.
   * cells(lx, ly) → char, in local coordinates where the front wall is ly = depth - 1 and the door at lx = door.
   */
  const stamp = (
    r: Point,
    face: Facing,
    gap: number,
    along: number,
    depth: number,
    door: number,
    cell: (lx: number, ly: number) => string | undefined,
    check: (x: number, y: number) => boolean,
  ): { at: (lx: number, ly: number) => Point } | undefined => {
    const o = OUT[face]; // from the building toward the road
    const doorPt = { x: r.x - o.x * (gap + 1), y: r.y - o.y * (gap + 1) };
    // local → world: front wall faces the road.
    const at = (lx: number, ly: number): Point => {
      const back = depth - 1 - ly; // 0 at the front wall
      const side = lx - door;
      if (face === 's') return { x: doorPt.x + side, y: doorPt.y - back };
      if (face === 'n') return { x: doorPt.x - side, y: doorPt.y + back };
      if (face === 'e') return { x: doorPt.x - back, y: doorPt.y - side };
      return { x: doorPt.x + back, y: doorPt.y + side };
    };
    const want: Array<[Point, string]> = [];
    for (let ly = 0; ly < depth; ly++) {
      for (let lx = 0; lx < along; lx++) {
        const c = cell(lx, ly);
        if (c === undefined) continue;
        const p = at(lx, ly);
        if (p.x < 2 || p.y < 2 || p.x > W - 3 || p.y > H - 3 || !inTown(p.x, p.y)) return undefined;
        want.push([p, c]);
      }
    }
    // A margin of open ground all round, and a clear path to the road.
    for (const [p] of want) {
      if (!open(g.get(p.x, p.y))) return undefined;
      for (const [dx, dy] of [[0, 0], ...DIRS, [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (!open(g.get(q.x, q.y)) && !(want.some(([w]) => w.x === q.x && w.y === q.y))) {
          // The street itself may touch the margin only in front of the door.
          if (!(roads.has(g.idx(q.x, q.y)) && gap === 0)) return undefined;
        }
        if (!check(q.x, q.y)) return undefined;
      }
    }
    for (let k = 1; k <= gap; k++) if (!open(g.get(doorPt.x + o.x * k, doorPt.y + o.y * k))) return undefined;
    for (const [p, c] of want) g.set(p.x, p.y, c);
    for (let k = 1; k <= gap; k++) g.set(doorPt.x + o.x * k, doorPt.y + o.y * k, ':');
    return { at };
  };

  const candidates = (near?: TownBuildingSpec['near']) => {
    let rs = roadList();
    if (near === 'square') rs = rs.filter((p) => Math.abs(p.x - cx) <= 14 && Math.abs(p.y - cy) <= 7);
    if (near === 'edge') rs = rs.filter((p) => rim(p.x, p.y) > 0.45);
    if (near === 'river') rs = rs.filter((p) => nearRiver(p.x, p.y));
    return rs.filter((p) => !squareCells.has(g.idx(p.x, p.y)) || near === 'square');
  };
  const faces = (r: Point): Facing[] =>
    (['n', 's', 'e', 'w'] as Facing[]).filter((f) => {
      const o = OUT[f];
      return open(g.get(r.x - o.x, r.y - o.y));
    });

  const house = (b: TownBuildingSpec): boolean => {
    const wantL = b.w >= 8 && b.h >= 5 && rng.chance(0.55);
    for (let pass = 0; pass < 2; pass++) {
      const rs = candidates(pass === 0 ? b.near : undefined);
      for (let tries = 0; tries < 260 && rs.length; tries++) {
        const r = rng.pick(rs)!;
        const fs = faces(r);
        if (!fs.length) continue;
        const face = rng.pick(fs)!;
        const sideways = face === 'e' || face === 'w';
        // Seen from the side, a building turns: what was its width runs back from the street.
        const along = sideways ? Math.max(b.h + 1, Math.round(b.w * 0.6)) : b.w;
        const depth = sideways ? Math.max(5, Math.round(b.w * 0.7)) : b.h;
        const door = rng.int(1, along - 2);
        // An L: a back corner cut away (never behind the door).
        let notch: { x0: number; x1: number; y1: number } | undefined;
        if (wantL && depth >= 5) {
          const nw = rng.int(3, Math.max(3, along - 5));
          const nh = rng.int(2, depth - 3);
          const left = door > along / 2;
          notch = left ? { x0: 0, x1: nw - 1, y1: nh - 1 } : { x0: along - nw, x1: along - 1, y1: nh - 1 };
          if ((door >= notch.x0 - 1 && door <= notch.x1 + 1) || along - nw < 4) notch = undefined;
        }
        const inFoot = (lx: number, ly: number) => lx >= 0 && ly >= 0 && lx < along && ly < depth && !(notch && lx >= notch.x0 && lx <= notch.x1 && ly <= notch.y1);
        const cell = (lx: number, ly: number) => {
          if (!inFoot(lx, ly)) return undefined;
          if (lx === door && ly === depth - 1) return '+';
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!inFoot(lx + dx, ly + dy)) return '#';
          return '.';
        };
        const gap = rng.int(1, 2);
        const put = stamp(r, face, gap, along, depth, door, cell, () => true);
        if (!put) continue;
        // The marker stands just inside the door; inner spots deeper in.
        const floor: Point[] = [];
        for (let ly = 0; ly < depth; ly++) for (let lx = 0; lx < along; lx++) if (cell(lx, ly) === '.') floor.push(put.at(lx, ly));
        const inside = put.at(door, depth - 2);
        const markAt = floor.find((p) => p.x === inside.x && p.y === inside.y) ?? floor[0];
        g.set(markAt.x, markAt.y, b.marker);
        const rest = floor.filter((p) => p !== markAt && g.get(p.x, p.y) === '.');
        for (const m of b.inner ?? []) {
          const p = rest.splice(rng.int(0, rest.length - 1), 1)[0];
          if (p) g.set(p.x, p.y, m);
        }
        return true;
      }
    }
    return false;
  };

  const yard = (along: number, depth: number, fill: string, marker?: string, gate = true, near?: TownBuildingSpec['near']): boolean => {
    for (let pass = 0; pass < 2; pass++) {
      const rs = candidates(pass === 0 ? near : undefined);
      for (let tries = 0; tries < 300 && rs.length; tries++) {
        const r = rng.pick(rs)!;
        const fs = faces(r);
        if (!fs.length) continue;
        const face = rng.pick(fs)!;
        const door = rng.int(1, along - 2);
        const sideways = face === 'e' || face === 'w';
        const cell = (lx: number, ly: number) => {
          if (gate && lx === door && ly === depth - 1) return '+';
          const rimY = ly === 0 || ly === depth - 1;
          const rimX = lx === 0 || lx === along - 1;
          // Rails run along the rows, posts down the columns — whichever way the yard is turned.
          if (rimY) return sideways ? '|' : '-';
          if (rimX) return sideways ? '-' : '|';
          return fill;
        };
        const put = stamp(r, face, gate ? rng.int(0, 1) : 1, along, depth, door, cell, () => true);
        if (!put) continue;
        if (marker) {
          const m = put.at(door, depth >> 1);
          g.set(m.x, m.y, marker);
        }
        return true;
      }
    }
    return false;
  };

  // Biggest first: they're hardest to fit.
  for (const b of [...spec.buildings].sort((a, c) => c.w * c.h - a.w * a.h)) if (!house(b)) return undefined;
  if (spec.churchyard !== false && !yard(11, 5, ' ', 'y', true, 'edge') && !yard(9, 4, ' ', 'y')) return undefined;
  for (let i = 0; i < (spec.fields ?? 0); i++) {
    const big = rng.int(12, 16);
    if (!yard(big, rng.int(5, 6), '"', i === 0 ? 'f' : undefined, true, 'edge') && !yard(10, 4, '"', i === 0 ? 'f' : undefined, true) && i === 0) return undefined;
  }
  for (let i = 0; i < (spec.gardens ?? 0); i++) yard(rng.int(4, 6), 3, '"', undefined, false);

  // ---- Water: a lake with a shore for the fishers, or a pond. Only on open ground, never touching a path.
  const blob = (lx: number, ly: number, rx: number, ry: number) => {
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const wob = 1 + 0.2 * Math.sin(x * 0.9 + y * 1.3);
        if (((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2 > wob) continue;
        if (!open(g.get(x, y))) continue;
        if (DIRS.some(([dx, dy]) => [':', '+', '#', '-', '|', '='].includes(g.get(x + dx, y + dy)))) continue;
        g.set(x, y, '~');
      }
    }
  };
  if (spec.lake) {
    const lx = rng.chance(0.5) ? Math.floor(W * 0.78) : Math.floor(W * 0.22);
    const ly = rng.chance(0.5) ? Math.floor(H * 0.26) : Math.floor(H * 0.76);
    blob(lx, ly, 9, 4);
    let best: Point | undefined;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (g.get(x, y) !== ' ' || !DIRS.some(([dx, dy]) => g.get(x + dx, y + dy) === '~')) continue;
        if (!best || Math.abs(x - cx) + Math.abs(y - cy) < Math.abs(best.x - cx) + Math.abs(best.y - cy)) best = { x, y };
      }
    }
    if (!best) return undefined;
    g.set(best.x, best.y, 'l');
  }
  if (spec.pond) {
    for (let tries = 0; tries < 40; tries++) {
      const px = rng.int(6, W - 7);
      const py = rng.int(4, H - 5);
      if (!inTown(px, py, 0.8)) continue;
      let room = true;
      for (let y = py - 3; y <= py + 3 && room; y++) for (let x = px - 5; x <= px + 5; x++) if (g.get(x, y) !== ' ' && g.get(x, y) !== 'T') room = false;
      if (!room) continue;
      blob(px, py, 4, 2);
      break;
    }
  }

  // ---- The bridge watch: by the first bridge.
  if (spec.river) {
    let spot: Point | undefined;
    for (let y = 1; y < H - 1 && !spot; y++) {
      for (let x = 1; x < W - 1 && !spot; x++) {
        if (g.get(x, y) !== '=') continue;
        for (const [dx, dy] of DIRS) {
          const q = { x: x + dx, y: y + dy };
          if (g.get(q.x, q.y) === ':' && Math.abs(q.y - cy) < H / 3) spot = q;
        }
      }
    }
    if (!spot) return undefined;
    g.set(spot.x, spot.y, spec.river);
  }

  // ---- Open spots near the square (a green).
  for (const m of spec.spots ?? []) {
    let best: Point | undefined;
    for (let tries = 0; tries < 200; tries++) {
      const x = cx + rng.int(-14, 14);
      const y = cy + rng.int(-7, 7);
      if (g.get(x, y) !== ' ' || !DIRS.every(([dx, dy]) => [' ', ':'].includes(g.get(x + dx, y + dy)))) continue;
      best = { x, y };
      break;
    }
    if (!best) return undefined;
    g.set(best.x, best.y, m);
  }

  // Keep the streets clear of stray trees.
  for (const i of roads) {
    const x = i % W;
    const y = Math.floor(i / W);
    for (const [dx, dy] of DIRS) if (g.get(x + dx, y + dy) === 'T' && inTown(x + dx, y + dy, 0.8)) g.set(x + dx, y + dy, ' ');
  }

  // Everything must be reachable from the well.
  const rows = Array.from({ length: H }, (_, y) => g.cells.slice(y * W, (y + 1) * W).join(''));
  const parsed = parseTown({ id: 'gen', rows: rows.join('\n'), points: {}, exits: Object.fromEntries(spec.exits.map((e) => [e.digit, e.digit])), homes: {}, work: {}, social: 'w', lodging: 'w', spawn: 'w', buildings: {} });
  const start = parsed.points.w;
  if (!start) return undefined;
  const dist = distanceField(parsed.grid, start, (x, y) => PASSABLE.has(parsed.grid.get(x, y)));
  const reach = (p: Point) => dist[parsed.grid.idx(p.x, p.y)] >= 0;
  const wanted = [...spec.buildings.flatMap((b) => [b.marker, ...(b.inner ?? [])]), 'w', 'm', ...(spec.churchyard !== false ? ['y'] : []), ...(spec.fields ? ['f'] : []), ...(spec.lake ? ['l'] : []), ...(spec.river ? [spec.river] : []), ...(spec.spots ?? [])];
  if (!wanted.every((m) => parsed.points[m] && reach(parsed.points[m]))) return undefined;
  if (!parsed.exits.every(reach)) return undefined;
  return rows.join('\n');
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
