// The ground, drawn: grass that changes with the seasons, paths and shores and fences that join up with
// their neighbours, trees that stand up over the row behind them, roofs and front walls, dungeon stone,
// floorboards, rugs, and every piece of furniture drawn facing the way it stands.

import type { Cell, Scene } from '../../game/scene.ts';
import { darkOut, seasonOf } from '../../content/rules/calendar.ts';
import { kindOf, rebuildStage } from '../../game/scene/buildings.ts';
import { C, Pix, mix, noise, sprite } from './pixels.ts';
import { propArt } from './props.ts';
import { festoons } from '../../game/scene/props.ts';

export interface Layer {
  img: HTMLCanvasElement;
  dy?: number; // art pixels up (negative) — trees and tall things reach into the row behind
}

type Season = 'spring' | 'summer' | 'autumn' | 'winter';
type Dir = 'n' | 'e' | 's' | 'w';

// ---------------------------------------------------------------- grass and ground

const GRASS: Record<Season, [string, string, string]> = {
  spring: [C.moss2, C.moss3, C.moss1],
  summer: [C.moss2, C.moss3, C.moss1],
  autumn: [mix(C.moss2, C.olive, 0.55), C.olive, C.moss1],
  winter: [C.snow, C.white, C.frost],
};

function grass(s: Season, v: number): HTMLCanvasElement {
  return sprite(`grass:${s}:${v}`, (p) => {
    const [base, light, dark] = GRASS[s];
    p.rect(0, 0, 16, 16, base);
    for (let i = 0; i < 14; i++) {
      const x = Math.floor(noise(v, i, 1) * 16);
      const y = Math.floor(noise(v, i, 2) * 15);
      if (s === 'winter') {
        p.px(x, y, i % 3 ? C.frost : C.white);
        continue;
      }
      // little tufts: a light blade over a dark root
      p.px(x, y, light);
      p.px(x, y + 1, dark);
    }
    if (s === 'spring' && v % 3 === 0) for (const [x, y, c] of [[4, 5, C.pink], [11, 10, C.gold], [7, 12, C.white]] as const) p.px(x, y, c);
    if (s === 'autumn' && v % 2 === 0) for (const [x, y, c] of [[3, 9, C.orange], [12, 4, C.ember], [9, 13, C.gold]] as const) p.px(x, y, c);
    if (s === 'summer' && v === 5) for (const [x, y, c] of [[6, 6, C.gold], [10, 11, C.white]] as const) p.px(x, y, c);
  });
}

/** Ground that joins its neighbours: draw the base, then the edges where the neighbour differs. */
const DIRS: Array<[Dir, number, number]> = [['n', 0, -1], ['e', 1, 0], ['s', 0, 1], ['w', -1, 0]];
const mask = (same: (dx: number, dy: number) => boolean) => DIRS.map(([, dx, dy]) => (same(dx, dy) ? '1' : '0')).join('');

function path(m: string, cobble: boolean, s: Season): HTMLCanvasElement {
  return sprite(`path:${m}:${cobble}:${s}`, (p) => {
    p.ctx.drawImage(grass(s, 2), 0, 0);
    const [n, e, so, w] = m.split('').map((c) => c === '1');
    const top = n ? 0 : 3;
    const bot = so ? 16 : 13;
    const left = w ? 0 : 3;
    const right = e ? 16 : 13;
    // Cobbles: warm, worn stones set in packed earth, so the square sits in the same earth as the lanes.
    const mortar = mix(C.soil3, C.stone2, 0.35);
    const dirt = cobble ? mortar : C.soil3;
    p.rect(left, top, right - left, bot - top, dirt);
    // Ragged edges, so roads don't look ruled.
    for (let i = 0; i < 16; i += 3) {
      if (!n) p.px(i + (i % 2), top, GRASS[s][0]);
      if (!so) p.px(i, bot - 1, GRASS[s][0]);
      if (!w) p.px(left, i + 1, GRASS[s][0]);
      if (!e) p.px(right - 1, i, GRASS[s][0]);
    }
    if (cobble) {
      // Small rounded setts, close in tone to the earth they're bedded in: a worn surface, not a wall.
      const stone = [mix(C.stone3, C.soil4, 0.55), mix(C.stone3, C.sand, 0.45), mix(C.stone2, C.soil4, 0.5), mix(C.stone3, C.soil3, 0.5)];
      for (let row = 0, y = top + 1; y < bot - 1; row++, y += 3) {
        for (let col = 0, x = left + (row % 2 ? 2 : 0); x < right - 1; col++, x += 4) {
          const c = stone[Math.floor(noise(col + x, row + y, 19) * stone.length)];
          const w = noise(col, row, 17) < 0.35 ? 2 : 3;
          if (x + w > right) continue;
          p.rect(x, y, w, 2, c);
          p.px(x, y, mix(c, C.white, 0.18)); // a worn corner catching the light
        }
      }
      for (let i = 0; i < 4; i++) p.px(left + Math.floor(noise(i, 5, 29) * (right - left)), top + Math.floor(noise(i, 6, 29) * (bot - top)), C.soil3); // grit
    } else {
      for (let i = 0; i < 6; i++) p.px(left + Math.floor(noise(i, 3, 7) * (right - left)), top + Math.floor(noise(i, 9, 7) * (bot - top)), i % 2 ? C.soil2 : C.soil4);
    }
    if (s === 'winter') for (let i = 0; i < 8; i++) p.px(left + Math.floor(noise(i, 1, 9) * (right - left)), top + Math.floor(noise(i, 2, 9) * (bot - top)), C.frost);
  });
}

function water(m: string, frame: number, frozen: boolean): HTMLCanvasElement {
  return sprite(`water:${m}:${frame}:${frozen}`, (p) => {
    const [n, e, s, w] = m.split('').map((c) => c === '1');
    p.rect(0, 0, 16, 16, frozen ? C.ice : C.water1);
    if (frozen) {
      p.px(3, 4, C.white), p.px(4, 5, C.white), p.px(10, 9, C.frost), p.px(11, 10, C.frost), p.px(12, 10, C.frost);
    } else {
      for (let i = 0; i < 5; i++) {
        const x = Math.floor(noise(i, frame, 3) * 13);
        const y = Math.floor(noise(i, frame, 4) * 14);
        p.rect(x, y, 3, 1, C.water2);
        if (i % 2) p.px(x + 1, y, C.water3);
      }
    }
    // Shores: a lip of wet sand and a darker band where the bank drops away.
    const lip = frozen ? C.frost : C.sand;
    if (!n) (p.rect(0, 0, 16, 2, lip), p.rect(0, 2, 16, 1, frozen ? C.ice : C.water0));
    if (!s) p.rect(0, 14, 16, 2, lip);
    if (!w) p.rect(0, 0, 2, 16, lip);
    if (!e) p.rect(14, 0, 2, 16, lip);
  });
}

function crops(s: Season, ok: boolean, v: number): HTMLCanvasElement {
  return sprite(`crops:${s}:${ok}:${v}`, (p) => {
    p.rect(0, 0, 16, 16, s === 'winter' ? C.snow : C.soil2);
    for (let y = 1; y < 16; y += 4) {
      p.rect(0, y + 2, 16, 1, s === 'winter' ? C.frost : C.soil1);
      for (let x = (y % 8) / 4; x < 16; x += 3) {
        if (s === 'winter') continue;
        if (!ok) {
          if ((x + y + v) % 3 === 0) p.px(x, y + 1, C.olive);
          continue;
        }
        const tall = s === 'summer' || s === 'autumn';
        const c = s === 'autumn' ? C.wheat : s === 'spring' ? C.moss3 : C.moss2;
        p.px(x, y + 1, c);
        if (tall) (p.px(x, y, c), p.px(x, y - 1, s === 'autumn' ? C.gold : C.moss3));
      }
    }
  });
}

/** A field cell burned to black stubble. */
function scorched(v: number): HTMLCanvasElement {
  return sprite(`scorched:${v % 4}`, (p) => {
    p.rect(0, 0, 16, 16, C.soil0);
    for (let y = 1; y < 16; y += 4) p.rect(0, y + 2, 16, 1, C.ink);
    for (let i = 0; i < 14; i++) p.px(Math.floor(noise(v, i, 11) * 16), Math.floor(noise(v, i, 12) * 16), i % 4 ? C.stone0 : C.stone1);
    p.px(Math.floor(noise(v, 3, 13) * 16), Math.floor(noise(v, 4, 13) * 16), C.ember);
  });
}

function fence(m: string, s: Season): HTMLCanvasElement {
  return sprite(`fence:${m}:${s}`, (p) => {
    p.ctx.drawImage(grass(s, 4), 0, 0);
    const [n, e, so, w] = m.split('').map((c) => c === '1');
    const post = (x: number, y: number) => (p.rect(x, y, 3, 6, C.wood1), p.rect(x, y, 3, 1, C.wood3));
    if (w || e) {
      p.rect(w ? 0 : 7, 7, (w ? 7 : 0) + (e ? 9 : 2), 1, C.wood3);
      p.rect(w ? 0 : 7, 10, (w ? 7 : 0) + (e ? 9 : 2), 1, C.wood2);
    }
    if (n || so) p.rect(7, n ? 0 : 6, 2, (n ? 6 : 0) + (so ? 10 : 6), C.wood2);
    post(6, 5);
    if (s === 'winter') p.rect(6, 5, 3, 1, C.white);
  });
}

function rock(face: boolean): HTMLCanvasElement {
  return sprite(`rock:${face}`, (p) => {
    p.rect(0, 0, 16, 16, C.stone1);
    p.oval(5, 5, 4, 3, C.stone2);
    p.oval(11, 9, 4, 3, C.stone2);
    p.px(4, 3, C.stone3), p.px(10, 7, C.stone3), p.px(12, 7, C.stone3);
    if (face) {
      p.rect(0, 11, 16, 5, C.stone0);
      for (let x = 1; x < 16; x += 4) p.rect(x, 12, 1, 4, C.shade);
    }
  });
}

function tree(kind: 'oak' | 'pine', s: Season, v: number): HTMLCanvasElement {
  return sprite(`tree:${kind}:${s}:${v}`, (p) => {
    // 16×24: canopy reaches 8px into the row above.
    p.oval(8, 22, 5, 1.5, 'rgba(0,0,0,0.25)');
    p.rect(7, 16, 3, 7, C.wood1);
    p.px(7, 16, C.wood2);
    if (kind === 'pine') {
      const green = s === 'winter' ? C.moss1 : C.moss0;
      for (let k = 0; k < 4; k++) {
        const y = 3 + k * 4;
        const half = 2 + k;
        p.rect(8 - half, y, half * 2 + 1, 4, green);
        p.rect(8 - half, y, half, 1, C.moss1);
        if (s === 'winter') p.rect(8 - half, y, half * 2 + 1, 1, C.white);
      }
      p.px(8, 1, green), p.px(8, 2, green);
      return;
    }
    if (s === 'winter') {
      // Bare branches, a little snow along them.
      for (const [x, y, w] of [[8, 6, 1], [5, 9, 4], [9, 8, 4], [4, 12, 3], [10, 12, 3]] as const) p.rect(x, y, w, 1, C.wood1);
      p.rect(8, 6, 1, 11, C.wood1);
      p.rect(5, 8, 3, 1, C.white), p.rect(10, 7, 3, 1, C.white);
      return;
    }
    const leaf =
      s === 'autumn' ? [C.ember, C.orange, C.gold, C.red][v % 4]
      : s === 'spring' ? C.moss3 : C.moss2;
    const dark = s === 'autumn' ? mix(leaf, C.ink, 0.35) : C.moss1;
    const light = s === 'autumn' ? mix(leaf, C.glow, 0.35) : C.moss4;
    p.oval(8, 10, 7, 6, dark);
    p.oval(7.5, 9, 6, 5, leaf);
    p.oval(6, 7, 3, 2, light);
    if (s === 'spring' && v % 2) for (const [x, y] of [[4, 9], [10, 6], [11, 11], [6, 12]]) p.px(x, y, C.pink);
    if (s === 'summer' && v % 3 === 0) for (const [x, y] of [[5, 11], [11, 9]]) p.px(x, y, C.red);
  }, 16, 24);
}

// ---------------------------------------------------------------- buildings in town

const ROOFS = [
  [C.roofThatch, C.roofThatch2],
  [C.roofSlate, C.roofSlate2],
  [C.roofTile, C.roofTile2],
] as const;

/**
 * A pitched roof seen from above and a little in front: the far slope catches the light, the near slope
 * is in shade, a ridge runs along the middle. `part` says which band this cell sits in.
 */
function roof(style: number, part: 'far' | 'ridge' | 'near', top: boolean, left: boolean, right: boolean, s: Season, v = 0): HTMLCanvasElement {
  return sprite(`roof:${style}:${part}:${top}:${left}:${right}:${s}:${v % 4}`, (p) => {
    const [a, b] = ROOFS[style];
    const lit = mix(a, C.white, 0.18);
    const body = part === 'far' ? lit : part === 'near' ? a : a;
    p.rect(0, 0, 16, 16, body);
    // Shingle courses (or thatch strokes).
    for (let y = 2; y < 16; y += 4) {
      p.rect(0, y, 16, 1, part === 'far' ? a : b);
      for (let x = (y / 2) % 4; x < 16; x += 4) p.px(x, y + 1, part === 'far' ? a : b);
    }
    if (part === 'ridge') {
      p.rect(0, 0, 16, 7, lit);
      p.rect(0, 7, 16, 2, mix(a, C.ink, 0.45));
      p.rect(0, 6, 16, 1, mix(a, C.white, 0.4));
      for (let x = 1; x < 16; x += 4) p.rect(x, 2, 2, 1, a);
    }
    // Weathering: moss in the thatch, a slipped slate, a newer tile.
    const k = v % 4;
    if (k === 1) (p.rect(3 + k, 5, 3, 2, style === 0 ? C.moss1 : mix(a, C.ink, 0.25)), p.px(4 + k, 4, style === 0 ? C.moss2 : b));
    if (k === 2 && part !== 'ridge') (p.rect(10, 11, 3, 2, style === 0 ? mix(a, C.wheat, 0.4) : mix(a, C.white, 0.25)), p.px(11, 13, b));
    if (k === 3 && part === 'far' && style === 0) p.rect(6, 9, 2, 1, C.moss2);
    if (top) p.rect(0, 0, 16, 1, mix(a, C.white, 0.35));
    if (left) p.rect(0, 0, 1, 16, mix(a, C.ink, 0.3));
    if (right) p.rect(15, 0, 1, 16, mix(a, C.ink, 0.45));
    if (s === 'winter') {
      p.rect(0, 0, 16, part === 'near' ? 6 : 12, C.snow);
      for (let x = 0; x < 16; x += 2) p.px(x, (part === 'near' ? 6 : 12) + ((x / 2) % 2), C.white);
      if (part === 'ridge') p.rect(0, 7, 16, 1, C.frost);
    }
  });
}

const bounds = new WeakMap<object, Map<string, { top: number; bottom: number }>>();
function rows(scene: Scene, pt: string): { top: number; bottom: number } {
  let m = bounds.get(scene.buildings);
  if (!m) bounds.set(scene.buildings, (m = new Map()));
  let b = m.get(pt);
  if (!b) {
    const ys = [...scene.buildings[pt]].map((i) => Math.floor(i / scene.grid.w));
    b = { top: Math.min(...ys), bottom: Math.max(...ys) };
    m.set(pt, b);
  }
  return b;
}

const SHUTTERS = [C.moss1, C.navy, C.red, C.teal, C.soil2, C.mauve];

/**
 * A front wall, facing you: the eave above, timber framing or coursed stone, a stone footing, and a door
 * or a window — shuttered, with a box of flowers in the warm months. `v` is the house's own variant (its
 * shutter colour, its door), `odd` alternates the timber braces along the wall.
 */
function facade(style: number, door: boolean, window: boolean, left: boolean, right: boolean, s: Season, lit = false, v = 0, odd = false, tall = false): HTMLCanvasElement {
  return sprite(`facade:${style}:${door}:${window}:${left}:${right}:${s}:${lit}:${v}:${odd}:${tall}`, (p) => {
    const [a, b] = ROOFS[style];
    const shutter = SHUTTERS[v % SHUTTERS.length];
    if (tall) {
      // The upper storey sits on top: here, the beam between the floors.
      p.rect(0, 0, 16, 4, style === 1 ? C.stone3 : C.plaster);
      if (style === 1) (p.rect(0, 1, 16, 2, C.stone2), p.rect(0, 1, 16, 1, C.stone4));
      else (p.rect(0, 1, 16, 2, C.timber), p.rect(0, 3, 16, 1, 'rgba(20,12,30,0.25)'));
      if (style !== 1 && left) p.rect(0, 0, 2, 4, C.timber);
      if (style !== 1 && right) p.rect(14, 0, 2, 4, C.timber);
    } else {
      // The eave: the roof's lower edge overhangs the wall, and throws a shadow on it.
      p.rect(0, 0, 16, 3, s === 'winter' ? C.snow : a);
      p.rect(0, 3, 16, 1, b);
      if (s === 'winter') for (const x of [2, 7, 12]) p.px(x + (v % 3), 4, C.ice); // icicles
    }
    p.rect(0, 4, 16, 10, style === 1 ? C.stone3 : C.plaster);
    p.rect(0, 4, 16, 1, style === 1 ? C.stone2 : C.plaster2);
    if (style !== 1) {
      // Timber frame, braced on the plain stretches.
      p.rect(0, 4, 16, 1, C.timber);
      p.rect(0, 13, 16, 1, C.timber);
      if (left) p.rect(0, 4, 2, 10, C.timber);
      if (right) p.rect(14, 4, 2, 10, C.timber);
      if (!door && !window) {
        for (let k = 0; k < 8; k++) p.px(odd ? 3 + k : 12 - k, 5 + k, C.timber);
        p.rect(odd ? 2 : 13, 5, 1, 8, C.timber);
        p.px(odd ? 10 : 5, 6, C.plaster2), p.px(odd ? 6 : 9, 11, C.plaster2); // weathering
      }
    } else {
      for (let y = 6; y < 14; y += 3) for (let x = y % 2 ? 0 : 2; x < 16; x += 4) p.rect(x, y, 3, 1, C.stone2);
      if (!door && !window) p.rect(odd ? 4 : 9, 8, 3, 2, C.stone4);
    }
    // The footing: a course of rough stone.
    p.rect(0, 14, 16, 2, C.stone1);
    for (let x = (odd ? 1 : 3); x < 16; x += 5) p.rect(x, 14, 3, 1, C.stone2);
    if (door) {
      p.rect(4, 5, 8, 1, style === 1 ? C.stone4 : C.timber); // the lintel
      p.rect(5, 6, 6, 9, C.wood1);
      const leaf = v % 3 === 0 ? mix(shutter, C.wood2, 0.4) : C.wood2;
      p.rect(6, 7, 4, 8, leaf);
      p.rect(6, 10, 4, 1, mix(leaf, C.ink, 0.3));
      p.px(9, 11, C.gold);
      p.rect(4, 15, 8, 1, C.stone3); // the step
    } else if (window) {
      p.rect(3, 6, 2, 6, shutter), p.rect(11, 6, 2, 6, shutter);
      p.px(3, 8, mix(shutter, C.ink, 0.3)), p.px(12, 8, mix(shutter, C.ink, 0.3));
      p.rect(5, 6, 6, 6, C.timber);
      p.rect(6, 7, 4, 4, lit ? C.flame : C.sky);
      p.px(6, 7, lit ? C.glow : C.white);
      if (!lit) p.px(7, 8, mix(C.sky, C.white, 0.5));
      p.rect(8, 7, 1, 4, C.timber), p.rect(6, 9, 4, 1, C.timber);
      // A window box.
      p.rect(4, 12, 8, 2, C.wood1);
      p.rect(4, 12, 8, 1, C.wood3);
      if (s === 'spring' || s === 'summer') {
        const bloom = [C.red, C.pink, C.gold, C.white][v % 4];
        for (const x of [5, 7, 9, 10]) (p.px(x, 11, C.moss2), p.px(x - 1 + (x % 2), 10, bloom));
      } else if (s === 'autumn') for (const x of [5, 8, 10]) p.px(x, 11, C.olive);
      else p.rect(4, 11, 8, 1, C.snow);
    }
  });
}

/**
 * The upper storey of a front wall: the eaves above, a window or two (lit when someone's up there in the
 * evening), and over the door a little hood to keep the rain off the step.
 */
function upperWall(style: number, window: boolean, overDoor: boolean, left: boolean, right: boolean, s: Season, lit: boolean, v: number, odd: boolean): HTMLCanvasElement {
  return sprite(`upper:${style}:${window}:${overDoor}:${left}:${right}:${s}:${lit}:${v % 6}:${odd}`, (p) => {
    const [a, b] = ROOFS[style];
    const shutter = SHUTTERS[v % SHUTTERS.length];
    p.rect(0, 0, 16, 3, s === 'winter' ? C.snow : a);
    p.rect(0, 3, 16, 1, b);
    p.rect(0, 4, 16, 12, style === 1 ? C.stone3 : C.plaster);
    p.rect(0, 4, 16, 1, 'rgba(20,12,30,0.3)'); // shadow under the eave
    if (s === 'winter') for (const x of [3, 9, 13]) p.px(x - (v % 2), 4, C.ice);
    if (style !== 1) {
      if (left) p.rect(0, 4, 2, 12, C.timber);
      if (right) p.rect(14, 4, 2, 12, C.timber);
      if (!window && !overDoor) {
        // Square panels: studs and a rail.
        p.rect(odd ? 4 : 11, 5, 1, 11, C.timber);
        p.rect(0, 10, 16, 1, C.timber);
      }
    } else {
      for (let y = 6; y < 16; y += 3) for (let x = y % 2 ? 0 : 2; x < 16; x += 4) p.rect(x, y, 3, 1, C.stone2);
    }
    if (window) {
      p.rect(4, 7, 2, 6, shutter), p.rect(10, 7, 2, 6, shutter);
      p.rect(6, 7, 4, 6, C.timber);
      p.rect(7, 8, 2, 4, lit ? C.flame : C.sky);
      p.px(7, 8, lit ? C.glow : C.white);
      p.rect(5, 13, 6, 1, C.wood3);
      if (s === 'spring' || s === 'summer') (p.px(6, 12, [C.red, C.pink, C.gold, C.white][v % 4]), p.px(9, 12, C.moss2));
    }
    if (overDoor) {
      // A little gabled hood on brackets over the door.
      for (let k = 0; k < 4; k++) p.rect(7 - k, 10 + k, 2 + k * 2, 1, k === 3 ? b : a);
      p.rect(3, 14, 10, 1, mix(a, C.ink, 0.4));
      p.rect(3, 15, 1, 1, C.timber), p.rect(12, 15, 1, 1, C.timber);
      if (s === 'winter') p.rect(4, 11, 8, 1, C.snow);
    }
  });
}

/** A dormer window poking out of the near slope of a big roof. */
const dormer = (style: number, s: Season, lit: boolean) =>
  sprite(`dormer:${style}:${s}:${lit}`, (p) => {
    const [a, b] = ROOFS[style];
    for (let k = 0; k < 4; k++) p.rect(4 - k + 1, 3 + k, 6 + k * 2 - 2, 1, k === 0 ? mix(a, C.white, 0.3) : a);
    p.rect(4, 7, 8, 7, C.plaster);
    p.rect(4, 7, 8, 1, b);
    p.rect(6, 8, 4, 4, C.timber);
    p.rect(7, 9, 2, 2, lit ? C.flame : C.sky);
    p.rect(4, 13, 8, 1, mix(a, C.ink, 0.4));
    if (s === 'winter') p.rect(3, 3, 10, 2, C.snow);
  });

/** The shadow the eaves throw on the ground in front of a building. */
const eaveShadow = () => sprite('eaveshadow', (p) => (p.rect(0, 0, 16, 3, 'rgba(20,12,30,0.22)'), p.rect(0, 3, 16, 2, 'rgba(20,12,30,0.1)')));

const chimney = (s: Season) =>
  sprite(`chimney:${s}`, (p) => {
    p.rect(5, 6, 6, 16, C.stone1);
    p.rect(5, 6, 6, 2, C.stone3);
    p.rect(6, 8, 4, 1, C.shade);
    for (let y = 10; y < 22; y += 3) p.rect(5, y, 6, 1, C.stone0);
    if (s === 'winter') p.rect(5, 5, 6, 2, C.snow);
  }, 16, 22);

function sideDoor(d: Dir): HTMLCanvasElement {
  return sprite(`sidedoor:${d}`, (p) => {
    // A doorway in the side or back wall, seen from above: a dark opening and a stone step.
    if (d === 'n') (p.rect(4, 0, 8, 5, C.wood1), p.rect(5, 0, 6, 4, C.ink), p.rect(4, 5, 8, 2, C.stone3));
    if (d === 'e') (p.rect(11, 4, 5, 8, C.wood1), p.rect(12, 5, 4, 6, C.ink), p.rect(9, 4, 2, 8, C.stone3));
    if (d === 'w') (p.rect(0, 4, 5, 8, C.wood1), p.rect(0, 5, 4, 6, C.ink), p.rect(5, 4, 2, 8, C.stone3));
  });
}

/** What hangs over the door, so you can tell the inn from the forge at a glance. */
const SIGNS: Partial<Record<string, (p: Pix) => void>> = {
  inn: (p) => (p.rect(3, 8, 4, 4, C.wheat), p.rect(3, 8, 4, 1, C.white), p.rect(7, 9, 1, 2, C.wood3)), // a tankard
  forge: (p) => (p.rect(2, 9, 6, 2, C.stone3), p.rect(4, 11, 2, 1, C.stone2), p.px(2, 8, C.stone4)), // an anvil
  healer: (p) => (p.rect(4, 8, 2, 4, C.moss3), p.rect(3, 9, 4, 2, C.moss3), p.px(4, 8, C.moss4)), // a green cross
  hall: (p) => (p.rect(3, 8, 4, 4, C.red), p.px(4, 12, C.red), p.px(5, 12, C.red), p.px(4, 9, C.gold), p.px(5, 10, C.gold)), // a banner
  guardhouse: (p) => (p.rect(3, 8, 4, 3, C.navy), p.rect(4, 11, 2, 1, C.navy), p.rect(4, 8, 2, 3, C.stone3)), // a shield
  mill: (p) => (p.rect(4, 8, 2, 4, C.straw), p.px(3, 8, C.wheat), p.px(6, 8, C.wheat), p.px(3, 9, C.wheat), p.px(6, 9, C.wheat)), // a sheaf
  weaver: (p) => (p.rect(3, 9, 4, 2, C.rose), p.rect(3, 8, 4, 1, C.wood2), p.rect(3, 11, 4, 1, C.wood2)), // a spool
  hunter: (p) => (p.px(3, 8, C.cream), p.px(6, 8, C.cream), p.rect(3, 9, 1, 2, C.cream), p.rect(6, 9, 1, 2, C.cream), p.rect(4, 10, 2, 2, C.soil3)), // antlers
  smokehouse: (p) => (p.rect(3, 9, 4, 2, C.stone3), p.px(7, 8, C.stone3), p.px(7, 11, C.stone3), p.px(3, 9, C.ink)), // a fish
};
const sign = (kind: string) =>
  sprite(`sign:${kind}`, (p) => {
    p.rect(0, 4, 8, 1, C.wood0); // the bracket under the eave
    p.px(1, 5, C.stone1), p.px(8, 5, C.stone1);
    p.rect(1, 6, 8, 7, C.wood1);
    p.rect(2, 7, 6, 5, C.wood2);
    SIGNS[kind]?.(p);
  });
const lantern = (lit: boolean) =>
  sprite(`lantern:${lit}`, (p) => {
    p.rect(12, 1, 1, 13, C.wood0), p.rect(10, 1, 3, 1, C.wood0);
    p.rect(9, 2, 3, 4, C.ink), p.rect(10, 3, 1, 2, lit ? C.glow : C.stone2), p.px(10, 6, C.ink);
  });

/** Is anyone home with a lamp lit? Evenings and nights, where someone's in. */
export function lamplit(scene: Scene, pt: string): boolean {
  const h = scene.hour;
  if (scene.kind !== 'town' || scene.burned(pt) || !(h < 7 || h >= 18) || (h >= 23 && pt !== 'i') || (h < 5 && pt !== 'i')) return false;
  return pt === 'i' || [...scene.indoors.values()].includes(pt) || scene.g.w.player.inside === pt;
}

const frontWindow = (x: number, y: number, door: boolean, left: boolean, right: boolean) => !door && (x + y) % 3 === 0 && !left && !right;

/** Upper-storey windows: every third cell, off the corners, not over the door (that has its hood). */
const upperWindow = (x: number, left: boolean, right: boolean, overDoor: boolean) => !overDoor && !left && !right && x % 3 === 1;

/**
 * Is (x, y) the upper storey of a front wall? The row just above the front wall, where the building is
 * deep enough to keep a roof above it (a far slope and a ridge at least).
 */
export function tallAt(scene: Scene, pt: string, x: number, y: number): boolean {
  const g = scene.grid;
  const inB = (dx: number, dy: number) => g.inside(x + dx, y + dy) && scene.cellBuilding.get(g.idx(x + dx, y + dy)) === pt;
  if (!inB(0, 0) || !inB(0, 1) || inB(0, 2)) return false;
  const { top, bottom } = rows(scene, pt);
  const ridgeY = Math.floor((top + bottom - 1) / 2);
  return y > ridgeY && bottom - top >= 3;
}

/** The windows glowing in the dark, for the renderer to let the light through. */
export function litWindows(scene: Scene): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  const g = scene.grid;
  for (const [pt, cells] of Object.entries(scene.buildings)) {
    if (!lamplit(scene, pt)) continue;
    for (const i of cells) {
      const x = i % g.w;
      const y = Math.floor(i / g.w);
      const inB = (dx: number, dy: number) => cells.has(g.idx(x + dx, y + dy)) && g.inside(x + dx, y + dy);
      if (!inB(0, 1) && frontWindow(x, y, g.get(x, y) === '+', !inB(-1, 0), !inB(1, 0))) out.push({ x, y });
      else if (scene.hour < 22 && tallAt(scene, pt, x, y) && upperWindow(x, !inB(-1, 0) || !tallAt(scene, pt, x - 1, y), !inB(1, 0) || !tallAt(scene, pt, x + 1, y), g.get(x, y + 1) === '+')) out.push({ x, y });
    }
  }
  return out;
}

function ruin(v: number): HTMLCanvasElement {
  return sprite(`ruin:${v}`, (p) => {
    p.rect(0, 0, 16, 16, C.stone0);
    for (let i = 0; i < 10; i++) p.px(Math.floor(noise(v, i, 5) * 16), Math.floor(noise(v, i, 6) * 16), i % 3 ? C.shade : C.ember);
    p.rect(2 + (v % 5), 4, 9, 2, C.ink);
    p.rect(4, 10 - (v % 3), 2, 5, C.ink);
  });
}

/** A house going back up: new timbers, planks across, a ladder, sawdust on the ground. */
function scaffold(v: number, top: boolean, bottom: boolean, left: boolean, right: boolean): HTMLCanvasElement {
  return sprite(`scaffold:${v % 4}:${top}:${bottom}:${left}:${right}`, (p) => {
    p.rect(0, 0, 16, 16, C.soil2);
    for (let i = 0; i < 8; i++) p.px(Math.floor(noise(v, i, 21) * 16), Math.floor(noise(v, i, 22) * 16), i % 2 ? C.soil3 : C.sand);
    if (v % 3 === 0) p.rect(3, 9, 9, 3, C.stone0); // old ash, not yet cleared
    // New posts at the corners and along the walls, beams joining them.
    const post = (x: number, y: number) => (p.rect(x, y, 2, 2, C.wood3), p.px(x, y, C.cream));
    if (top) (p.rect(0, 1, 16, 2, C.wood3), p.rect(0, 1, 16, 1, C.cream));
    if (bottom) (p.rect(0, 13, 16, 2, C.wood3), p.rect(0, 13, 16, 1, C.cream));
    if (left) (p.rect(1, 0, 2, 16, C.wood3), p.rect(1, 0, 1, 16, C.cream));
    if (right) (p.rect(13, 0, 2, 16, C.wood3), p.rect(13, 0, 1, 16, C.cream));
    if (v % 2) post(7, 7);
    if (v % 4 === 1) for (let k = 0; k < 4; k++) (p.rect(4, 3 + k * 3, 8, 2, C.wood2), p.rect(4, 3 + k * 3, 8, 1, C.wood3)); // a stack of planks
    if (v % 4 === 2) (p.rect(5, 2, 1, 12, C.wood1), p.rect(9, 2, 1, 12, C.wood1), [4, 7, 10, 13].forEach((y) => p.rect(5, y, 5, 1, C.wood1))); // a ladder
  });
}

// ---------------------------------------------------------------- town furniture

const well = () =>
  sprite('well', (p) => {
    p.oval(8, 9, 6, 5, C.stone2);
    p.oval(8, 9, 4, 3, C.water0);
    p.px(7, 8, C.water2);
    p.rect(2, 3, 1, 8, C.wood1), p.rect(13, 3, 1, 8, C.wood1), p.rect(2, 2, 12, 2, C.roofTile);
  });

const stall = (full: boolean) =>
  sprite(`stall:${full}`, (p) => {
    p.rect(1, 8, 14, 6, C.wood2);
    p.rect(1, 8, 14, 1, C.wood3);
    for (let x = 1; x < 15; x += 4) (p.rect(x, 2, 2, 5, C.red), p.rect(x + 2, 2, 2, 5, C.cream));
    if (full) for (const [x, c] of [[3, C.orange], [6, C.moss3], [9, C.red], [12, C.wheat]] as const) p.rect(x, 9, 2, 2, c);
  });

const grave = () =>
  sprite('grave', (p) => {
    p.rect(5, 3, 6, 9, C.stone2);
    p.rect(6, 2, 4, 1, C.stone2);
    p.rect(5, 3, 1, 9, C.stone3);
    p.rect(7, 5, 2, 4, C.stone1), p.rect(6, 6, 4, 1, C.stone1);
    p.rect(4, 12, 8, 2, C.soil2);
  });

const tent = () =>
  sprite('tent', (p) => {
    p.rect(0, 0, 16, 16, C.sand);
    for (let y = 0; y < 16; y += 4) p.rect(0, y, 16, 1, C.soil4);
    p.rect(7, 0, 2, 16, C.soil3);
  });

const campfire = (lit: boolean) =>
  sprite(`fire:${lit}`, (p) => {
    for (const [x, y] of [[4, 10], [7, 12], [10, 10], [5, 8], [11, 8]]) p.rect(x, y, 2, 2, C.stone2);
    p.rect(5, 9, 6, 1, C.wood1), p.rect(6, 11, 4, 1, C.wood1);
    if (lit) (p.oval(8, 7, 2.5, 3.5, C.ember), p.oval(8, 8, 1.5, 2, C.flame), p.px(8, 4, C.orange));
  });

const palisade = () =>
  sprite('palisade', (p) => {
    for (let x = 0; x < 16; x += 3) (p.rect(x, 1, 3, 15, C.wood1), p.rect(x, 1, 1, 15, C.wood2), p.px(x + 1, 0, C.wood1));
  });

// ---------------------------------------------------------------- underground

function dungeonFloor(v: number): HTMLCanvasElement {
  return sprite(`dfloor:${v}`, (p) => {
    p.rect(0, 0, 16, 16, C.stone1);
    p.rect(0, 7, 16, 1, C.stone0), p.rect(7 + (v % 3), 0, 1, 7, C.stone0), p.rect(3 + (v % 4), 8, 1, 8, C.stone0);
    p.px(Math.floor(noise(v, 1) * 16), Math.floor(noise(v, 2) * 16), C.stone2);
  });
}
function dungeonWall(face: boolean): HTMLCanvasElement {
  return sprite(`dwall:${face}`, (p) => {
    p.rect(0, 0, 16, 16, C.shade);
    if (face) {
      p.rect(0, 6, 16, 10, C.stone0);
      for (let y = 7; y < 16; y += 3) for (let x = y % 2 ? 0 : 3; x < 16; x += 6) p.rect(x, y, 5, 2, C.stone1);
    }
  });
}
const bones = () => sprite('bones', (p) => (p.rect(4, 9, 7, 1, C.stone4), p.rect(3, 8, 2, 3, C.stone4), p.rect(10, 8, 2, 3, C.stone4), p.oval(6, 5, 2, 2, C.stone4), p.px(5, 5, C.ink)));
const stairs = (down: boolean) =>
  sprite(`stairs:${down}`, (p) => {
    for (let k = 0; k < 5; k++) p.rect(2 + (down ? k : 4 - k), 2 + k * 3, 12 - (down ? k * 2 : (4 - k) * 2) + 0, 2, down ? mix(C.stone3, C.ink, k / 5) : mix(C.ink, C.stone3, k / 5));
  });

// ---------------------------------------------------------------- indoors

function boards(v: number): HTMLCanvasElement {
  return sprite(`boards:${v}`, (p) => {
    p.rect(0, 0, 16, 16, C.wood2);
    for (let y = 3; y < 16; y += 4) p.rect(0, y, 16, 1, C.wood1);
    for (let k = 0; k < 4; k++) p.px((v * 5 + k * 7) % 16, k * 4 + 1, C.wood1);
    p.px((v * 3) % 16, 2, C.wood3);
  });
}

function rug(m: string, colour: string): HTMLCanvasElement {
  return sprite(`rug:${m}:${colour}`, (p) => {
    p.ctx.drawImage(boards(1), 0, 0);
    const [n, e, s, w] = m.split('').map((c) => c === '1');
    const x0 = w ? 0 : 1;
    const y0 = n ? 0 : 1;
    const x1 = e ? 16 : 15;
    const y1 = s ? 16 : 15;
    p.rect(x0, y0, x1 - x0, y1 - y0, colour);
    const trim = mix(colour, C.gold, 0.5);
    if (!n) p.rect(x0, y0, x1 - x0, 1, trim);
    if (!s) p.rect(x0, y1 - 1, x1 - x0, 1, trim);
    if (!w) p.rect(x0, y0, 1, y1 - y0, trim);
    if (!e) p.rect(x1 - 1, y0, 1, y1 - y0, trim);
    for (let y = 4; y < 16; y += 6) for (let x = 4; x < 16; x += 6) p.px(x, y, trim);
  });
}

/** A wall seen from inside: the top of it, or — where the room is below — its face. */
function innerWall(face: boolean): HTMLCanvasElement {
  return sprite(`iwall:${face}`, (p) => {
    p.rect(0, 0, 16, 16, C.timber);
    if (face) {
      p.rect(0, 3, 16, 13, C.plaster);
      p.rect(0, 3, 16, 1, C.wood1);
      p.rect(0, 11, 16, 5, C.wood1);
      p.rect(0, 11, 16, 1, C.wood3);
      p.rect(7, 4, 1, 7, C.plaster2);
    } else p.rect(1, 1, 14, 14, mix(C.timber, C.wood1, 0.5));
  });
}

function windowPane(d: Dir, light: boolean): HTMLCanvasElement {
  return sprite(`window:${d}:${light}`, (p) => {
    p.ctx.drawImage(innerWall(d === 'n'), 0, 0);
    const glass = light ? C.sky : C.navy;
    if (d === 'n') (p.rect(4, 4, 8, 6, C.wood0), p.rect(5, 5, 6, 4, glass), p.rect(7, 5, 2, 4, C.wood0), p.px(5, 5, light ? C.white : C.sky));
    else if (d === 's') (p.rect(4, 6, 8, 4, C.wood0), p.rect(5, 7, 6, 2, glass));
    else (p.rect(6, 3, 4, 10, C.wood0), p.rect(7, 4, 2, 8, glass));
  });
}

function innerDoor(d: Dir): HTMLCanvasElement {
  return sprite(`idoor:${d}`, (p) => {
    p.ctx.drawImage(boards(2), 0, 0);
    if (d === 's' || d === 'n') (p.rect(3, d === 's' ? 2 : 0, 10, 14, C.wood0), p.rect(4, d === 's' ? 3 : 1, 8, 12, C.wood2), p.px(10, 9, C.gold), p.rect(4, d === 's' ? 15 : 0, 8, 1, C.stone3));
    else (p.rect(d === 'e' ? 2 : 0, 3, 14, 10, C.wood0), p.rect(d === 'e' ? 3 : 1, 4, 12, 8, C.wood2), p.px(8, 10, C.gold));
  });
}

const BED_COLOURS = [C.red, C.navy, C.moss1, C.mauve, C.soil2];
function bed(head: Dir, v: number): HTMLCanvasElement {
  return sprite(`bed:${head}:${v}`, (p) => {
    p.ctx.drawImage(boards(v), 0, 0);
    const blanket = BED_COLOURS[v % BED_COLOURS.length];
    const vertical = head === 'n' || head === 's';
    if (vertical) {
      p.rect(2, 0, 12, 16, C.wood1);
      p.rect(3, 1, 10, 14, blanket);
      const py = head === 'n' ? 1 : 11;
      p.rect(4, py, 8, 4, C.white);
      p.rect(3, head === 'n' ? 6 : 9, 10, 1, mix(blanket, C.white, 0.3));
    } else {
      p.rect(0, 2, 16, 12, C.wood1);
      p.rect(1, 3, 14, 10, blanket);
      const px = head === 'w' ? 1 : 11;
      p.rect(px, 4, 4, 8, C.white);
      p.rect(head === 'w' ? 6 : 9, 3, 1, 10, mix(blanket, C.white, 0.3));
    }
  });
}

/** A chair, its back to whichever side the table isn't. */
function chair(faces: Dir, v: number): HTMLCanvasElement {
  return sprite(`chair:${faces}:${v}`, (p) => {
    p.ctx.drawImage(boards(v), 0, 0);
    p.rect(4, 5, 8, 7, C.wood2);
    p.rect(5, 6, 6, 5, C.wood3);
    const back = { n: [4, 12, 8, 2], s: [4, 3, 8, 2], e: [3, 5, 2, 7], w: [11, 5, 2, 7] }[faces];
    p.rect(back[0], back[1], back[2], back[3], C.wood1);
  });
}

function table(m: string, desk: boolean): HTMLCanvasElement {
  return sprite(`table:${m}:${desk}`, (p) => {
    p.ctx.drawImage(boards(3), 0, 0);
    const [n, e, s, w] = m.split('').map((c) => c === '1');
    const x0 = w ? 0 : 2;
    const x1 = e ? 16 : 14;
    const y0 = n ? 0 : 3;
    const y1 = s ? 16 : 12;
    p.rect(x0, y0, x1 - x0, y1 - y0, C.wood3);
    p.rect(x0, y1 - 1, x1 - x0, 1, C.wood1);
    p.rect(x0, y0, x1 - x0, 1, mix(C.wood3, C.white, 0.3));
    if (!s) (p.rect(x0 + 1, y1, 1, 2, C.wood0), p.rect(x1 - 2, y1, 1, 2, C.wood0));
    if (desk) (p.rect(5, 5, 4, 3, C.cream), p.rect(10, 4, 1, 4, C.ink), p.px(10, 3, C.white));
    else if (!n && !w) (p.rect(5, 6, 2, 2, C.stone3), p.px(10, 6, C.wheat));
  });
}

function againstWall(kind: string, wall: Dir, lit: boolean): HTMLCanvasElement {
  return sprite(`thing:${kind}:${wall}:${lit}`, (p) => {
    p.ctx.drawImage(boards(4), 0, 0);
    // Draw as if against the north wall, then turn the canvas.
    const draw = (q: Pix) => {
      switch (kind) {
        case 'L': // shelves
          q.rect(1, 0, 14, 9, C.wood1);
          for (const y of [2, 5]) q.rect(2, y, 12, 1, C.wood3);
          for (const [x, y, c] of [[3, 1, C.cream], [6, 1, C.red], [9, 3, C.navy], [11, 0, C.moss1], [4, 4, C.wheat], [8, 6, C.stone3]] as const) q.rect(x, y, 2, 2, c);
          break;
        case 'H': // hearth
          q.rect(1, 0, 14, 10, C.stone2);
          q.rect(1, 0, 14, 2, C.stone3);
          q.rect(4, 3, 8, 7, C.ink);
          if (lit) (q.oval(8, 7, 3, 3, C.ember), q.oval(8, 8, 2, 2, C.flame), q.px(8, 5, C.glow));
          else q.rect(5, 8, 6, 2, C.shade);
          break;
        case 'F': // forge
          q.rect(0, 0, 16, 10, C.stone1);
          q.rect(2, 2, 12, 6, lit ? C.ember : C.shade);
          if (lit) (q.rect(4, 3, 8, 3, C.flame), q.px(7, 4, C.glow));
          break;
        case 'J': // rack
          q.rect(1, 1, 14, 2, C.wood1);
          for (const x of [3, 7, 11]) (q.rect(x, 2, 1, 9, C.stone3), q.px(x, 1, C.stone4));
          break;
        case 'Q': // altar
          q.rect(2, 1, 12, 8, C.stone3);
          q.rect(3, 2, 10, 6, C.white);
          q.rect(7, 2, 2, 6, C.gold);
          break;
        case 'D':
          break;
        case 'G': // loom
          q.rect(1, 1, 14, 10, C.wood1);
          q.rect(2, 2, 12, 8, C.wood3);
          for (let x = 3; x < 13; x += 2) q.rect(x, 2, 1, 8, C.cream);
          q.rect(3, 5, 9, 3, C.mauve);
          break;
        case 'U': // cauldron
          q.oval(8, 7, 5, 4, C.ink);
          q.oval(8, 6, 4, 2, C.moss3);
          q.px(7, 5, C.moss4);
          break;
        case 'R': // drying rack
          q.rect(1, 2, 14, 1, C.wood1);
          for (const x of [2, 5, 8, 11]) (q.rect(x, 3, 2, 6, C.stone2), q.px(x, 3, C.orange));
          break;
      }
    };
    const tmp = sprite(`raw:${kind}:${lit}`, draw);
    const turn = { n: 0, e: 1, s: 2, w: 3 }[wall];
    p.ctx.save();
    p.ctx.translate(8, 8);
    p.ctx.rotate((turn * Math.PI) / 2);
    p.ctx.drawImage(tmp, -8, -8);
    p.ctx.restore();
  });
}

type Hanging = 'herbs' | 'pans' | 'onions' | 'picture' | 'tools' | 'rope' | 'shield' | 'spears' | 'wool' | 'pelt' | 'antlers' | 'fish' | 'sconce' | 'sun' | 'horseshoes' | 'jars' | 'banner';
const HANGINGS: Partial<Record<string, Hanging[]>> = {
  cottage: ['pans', 'onions', 'picture', 'herbs'],
  farmhouse: ['pans', 'onions', 'tools', 'picture'],
  longhouse: ['pans', 'pelt', 'antlers', 'onions', 'shield'],
  healer: ['herbs', 'herbs', 'jars', 'onions'],
  weaver: ['wool', 'wool', 'picture', 'herbs'],
  hunter: ['pelt', 'antlers', 'tools', 'pelt'],
  barn: ['tools', 'rope', 'tools', 'onions'],
  mill: ['tools', 'rope', 'pans'],
  inn: ['pans', 'antlers', 'picture', 'onions', 'sconce'],
  forge: ['horseshoes', 'tools', 'horseshoes', 'shield'],
  chapel: ['sconce', 'sun', 'sconce'],
  hall: ['banner', 'shield', 'picture', 'sconce'],
  guardhouse: ['spears', 'shield', 'banner'],
  smokehouse: ['fish', 'fish', 'rope', 'pans'],
};

/** Something hung on a wall seen face-on: herbs drying, pans on hooks, a picture, tools on pegs. */
function wallHanging(kind: Hanging, v: number): HTMLCanvasElement {
  return sprite(`hang:${kind}:${v % 3}`, (p) => {
    const peg = (x: number) => p.px(x, 4, C.wood0);
    switch (kind) {
      case 'herbs':
        for (const x of [4, 8, 12]) (peg(x), p.rect(x - 1, 5, 3, 4, [C.moss2, C.olive, C.moss3][(x + v) % 3]), p.px(x, 9, C.moss1), p.px(x - 1, 5, C.wheat));
        break;
      case 'pans':
        p.oval(5, 7, 2.5, 2.5, C.stone0), p.px(5, 4, C.stone0), p.rect(5, 4, 1, 1, C.stone0);
        p.oval(11, 8, 3, 3, C.wood0), p.oval(11, 8, 2, 2, C.stone1), p.rect(11, 3, 1, 2, C.wood0);
        break;
      case 'onions':
        p.rect(7, 4, 1, 1, C.wood0);
        for (let k = 0; k < 4; k++) p.oval(7 + (k % 2 ? 1.5 : -0.5), 6 + k * 1.6, 1.3, 1.1, v % 2 ? C.cream : C.wheat);
        break;
      case 'picture':
        p.rect(4, 4, 8, 6, C.wood1), p.rect(5, 5, 6, 4, [C.sky, C.moss3, C.rose][v % 3]), p.rect(5, 7, 6, 2, C.moss2), p.px(9, 5, C.white);
        break;
      case 'tools':
        p.rect(4, 3, 1, 9, C.wood2), p.rect(3, 3, 3, 1, C.stone3); // rake
        p.rect(8, 3, 1, 9, C.wood2), p.rect(7, 2, 1, 3, C.stone3), p.rect(9, 2, 1, 3, C.stone3); // fork
        p.rect(12, 3, 1, 8, C.wood2), p.rect(10, 3, 3, 1, C.stone4); // scythe
        break;
      case 'rope':
        peg(8), p.oval(8, 7.5, 3, 3, C.straw), p.oval(8, 7.5, 1.5, 1.5, C.plaster);
        break;
      case 'shield':
        p.rect(5, 4, 6, 5, v % 2 ? C.red : C.navy), p.rect(6, 9, 4, 1, v % 2 ? C.red : C.navy), p.px(7, 10, v % 2 ? C.red : C.navy), p.rect(7, 4, 2, 5, C.gold);
        break;
      case 'spears':
        for (const x of [4, 8, 12]) (p.rect(x, 3, 1, 9, C.wood2), p.px(x, 2, C.stone4), p.px(x, 1, C.stone3));
        break;
      case 'wool':
        for (const [x, c] of [[4, C.mauve], [8, C.rose], [12, C.teal]] as const) (peg(x), p.oval(x, 7, 1.6, 2.4, c), p.px(x, 9, mix(c, C.ink, 0.3)));
        break;
      case 'pelt':
        p.oval(8, 7, 4, 3.5, v % 2 ? C.soil3 : C.stone2), p.rect(4, 4, 2, 2, v % 2 ? C.soil3 : C.stone2), p.rect(10, 4, 2, 2, v % 2 ? C.soil3 : C.stone2);
        break;
      case 'antlers':
        p.rect(7, 6, 2, 3, C.wood1);
        for (const [x, y] of [[5, 5], [4, 4], [3, 3], [10, 5], [11, 4], [12, 3], [5, 3], [11, 2]]) p.px(x, y, C.cream);
        break;
      case 'fish':
        for (const x of [5, 10]) (peg(x), p.rect(x - 1, 5, 2, 5, C.stone3), p.px(x - 1, 10, C.stone2), p.px(x, 10, C.stone2), p.px(x - 1, 6, C.ink));
        break;
      case 'sconce':
        p.rect(7, 6, 2, 4, C.stone2), p.rect(7, 4, 2, 2, C.cream), p.px(7, 3, C.flame), p.px(8, 3, C.glow);
        break;
      case 'sun':
        p.oval(8, 7, 2.5, 2.5, C.gold);
        for (const [x, y] of [[8, 3], [8, 11], [4, 7], [12, 7], [5, 4], [11, 4], [5, 10], [11, 10]]) p.px(x, y, C.gold);
        break;
      case 'horseshoes':
        for (const x of [4, 9]) (p.rect(x, 4, 4, 1, C.stone1), p.rect(x, 4, 1, 5, C.stone1), p.rect(x + 3, 4, 1, 5, C.stone1));
        break;
      case 'jars':
        p.rect(2, 9, 12, 1, C.wood1);
        for (const [x, c] of [[3, C.moss3], [6, C.ember], [9, C.sky], [12, C.wheat]] as const) (p.rect(x, 6, 2, 3, c), p.px(x, 5, C.wood0));
        break;
      case 'banner':
        p.rect(5, 2, 6, 9, v % 2 ? C.red : C.navy), p.rect(5, 11, 2, 1, v % 2 ? C.red : C.navy), p.rect(9, 11, 2, 1, v % 2 ? C.red : C.navy), p.rect(7, 4, 2, 4, C.gold);
        break;
    }
  });
}

const barrel = () => sprite('barrel', (p) => (p.ctx.drawImage(boards(5), 0, 0), p.oval(8, 8, 6, 6, C.wood1), p.oval(8, 8, 5, 5, C.wood2), p.oval(8, 8, 2, 2, C.wood1), p.rect(2, 7, 12, 1, C.stone1)));
const candle = (lit: boolean) => sprite(`candle:${lit}`, (p) => (p.ctx.drawImage(boards(6), 0, 0), p.rect(6, 9, 4, 2, C.stone2), p.rect(7, 5, 2, 4, C.cream), lit && (p.px(7, 3, C.flame), p.px(8, 3, C.glow), p.px(7, 4, C.orange))));
const counter = (m: string) =>
  sprite(`counter:${m}`, (p) => {
    p.ctx.drawImage(boards(7), 0, 0);
    const [, e, , w] = m.split('').map((c) => c === '1');
    p.rect(w ? 0 : 1, 3, (w ? 1 : 0) + (e ? 15 : 14), 10, C.wood1);
    p.rect(w ? 0 : 1, 3, (w ? 1 : 0) + (e ? 15 : 14), 3, C.wood3);
  });
const anvil = () => sprite('anvil', (p) => (p.ctx.drawImage(boards(8), 0, 0), p.rect(3, 5, 10, 3, C.stone0), p.rect(6, 8, 4, 4, C.stone0), p.rect(4, 12, 8, 2, C.stone0), p.rect(3, 5, 10, 1, C.stone2)));
const millstone = () => sprite('mill', (p) => (p.ctx.drawImage(boards(9), 0, 0), p.oval(8, 8, 7, 7, C.stone2), p.oval(8, 8, 5, 5, C.stone3), p.oval(8, 8, 1.5, 1.5, C.stone0)));
const pew = (m: string) =>
  sprite(`pew:${m}`, (p) => {
    p.ctx.drawImage(boards(10), 0, 0);
    const [, e, , w] = m.split('').map((c) => c === '1');
    p.rect(w ? 0 : 1, 5, (w ? 1 : 0) + (e ? 15 : 14), 5, C.wood1);
    p.rect(w ? 0 : 1, 4, (w ? 1 : 0) + (e ? 15 : 14), 2, C.wood3);
  });
const straw = (v: number) => sprite(`straw:${v}`, (p) => {
  p.rect(0, 0, 16, 16, C.straw);
  for (let i = 0; i < 18; i++) p.rect(Math.floor(noise(v, i, 3) * 14), Math.floor(noise(v, i, 4) * 16), 3, 1, i % 2 ? C.wheat : C.roofThatch2);
});

// ---------------------------------------------------------------- the cell

const PATHISH = new Set([':', '=', '+', 'o', 'S', '>', '<']);
const isFenceish = (c: string) => c === '-' || c === '|' || c === '+';

/**
 * Everything drawn in one cell, bottom first. `frame` animates water. Returns undefined for cells that
 * should be left dark (unknown ground).
 */
export function artCell(scene: Scene, x: number, y: number, c: Cell, frame: number): Layer[] | undefined {
  const g = scene.grid;
  const raw = g.get(x, y);
  const at = (dx: number, dy: number) => g.get(x + dx, y + dy);
  const s = seasonOf(scene.g.w.day) as Season;
  const v = Math.floor(noise(x, y) * 8);
  const out: Layer[] = [];
  const base = (img: HTMLCanvasElement) => out.push({ img });

  if (scene.kind === 'interior') return interiorCell(scene, x, y, c, raw, v, out);
  if (scene.kind === 'dungeon') {
    if (raw === '#') base(dungeonWall(at(0, 1) !== '#' && g.inside(x, y + 1)));
    else {
      base(dungeonFloor(v));
      if (raw === '%') base(bones());
      if (raw === '<' || raw === '>') base(stairs(raw === '>'));
    }
    return out;
  }

  // Outdoors.
  const i = g.idx(x, y);
  if (scene.kind === 'town' && scene.burnedAt(i) && scene.cellBuilding.has(i)) {
    const bpt = scene.cellBuilding.get(i)!;
    if (rebuildStage(scene, bpt) !== 'scaffold') return [{ img: ruin(v) }];
    const inB = (dx: number, dy: number) => scene.cellBuilding.get(g.idx(x + dx, y + dy)) === bpt;
    return [{ img: scaffold(v, !inB(0, -1), !inB(0, 1), !inB(-1, 0), !inB(1, 0)) }];
  }
  const pt = scene.kind === 'town' ? scene.cellBuilding.get(i) : undefined;
  if (pt && !scene.burned(pt)) {
    const inB = (dx: number, dy: number) => scene.cellBuilding.get(g.idx(x + dx, y + dy)) === pt && g.inside(x + dx, y + dy);
    const style = Array.from(pt + scene.loc).reduce((a, ch) => a + ch.charCodeAt(0), 0) % 3;
    const left = !inB(-1, 0);
    const right = !inB(1, 0);
    if (!inB(0, 1)) {
      // The front wall, facing you.
      const door = raw === '+';
      const hv = Array.from(pt + scene.loc).reduce((a, ch) => a * 7 + ch.charCodeAt(0), 3);
      base(facade(style, door, frontWindow(x, y, door, left, right), left, right, s, lamplit(scene, pt), hv, x % 2 === 0, tallAt(scene, pt, x, y - 1) && at(0, -1) !== '+'));
      // A sign beside the front door, for the trades.
      if (!door && at(-1, 0) === '+' && !right && SIGNS[kindOf(scene, pt)]) base(sign(kindOf(scene, pt)));
      return out;
    }
    // The upper storey of the front wall.
    if (raw !== '+' && tallAt(scene, pt, x, y)) {
      const hv = Array.from(pt + scene.loc).reduce((a, ch) => a * 7 + ch.charCodeAt(0), 3);
      const l = left || !tallAt(scene, pt, x - 1, y);
      const r = right || !tallAt(scene, pt, x + 1, y);
      base(upperWall(style, upperWindow(x, l, r, at(0, 1) === '+'), at(0, 1) === '+', l, r, s, lamplit(scene, pt) && scene.hour < 22, hv, x % 2 === 0));
      return out;
    }
    // Roof: far slope, ridge, near slope down to the eaves over the front wall.
    const { top, bottom } = rows(scene, pt);
    const ridgeY = Math.floor((top + bottom - 1) / 2);
    base(roof(style, y < ridgeY ? 'far' : y === ridgeY ? 'ridge' : 'near', !inB(0, -1), left, right, s, v));
    const wide = scene.buildings[pt].size > 40;
    if (wide && y === bottom - 2 && y > ridgeY + 1 && x % 5 === 2 && !left && !right && inB(-2, 0) && inB(2, 0)) base(dormer(style, s, lamplit(scene, pt)));
    const chim = scene.chimneys[pt];
    if (chim && chim.x === x && y === top) out.push({ img: chimney(s), dy: -6 });
    if (raw === '+') {
      const d: Dir = !inB(0, -1) ? 'n' : !inB(1, 0) ? 'e' : 'w';
      base(sideDoor(d));
    }
    return out;
  }

  switch (raw) {
    case '~': {
      const m = mask((dx, dy) => ['~', '='].includes(at(dx, dy)) || !g.inside(x + dx, y + dy));
      base(water(m, frame % 3, s === 'winter' && scene.kind === 'town'));
      return out;
    }
    case '=': {
      base(water('1111', frame % 3, false));
      const across = PATHISH.has(at(-1, 0)) || PATHISH.has(at(1, 0)) || at(-1, 0) === '=' || at(1, 0) === '=';
      base(sprite(`bridge:${across}`, (p) => {
        if (across) for (let y0 = 1; y0 < 15; y0 += 3) (p.rect(0, y0, 16, 2, C.wood2), p.px(3, y0, C.wood1));
        else for (let x0 = 1; x0 < 15; x0 += 3) (p.rect(x0, 0, 2, 16, C.wood2), p.px(x0, 3, C.wood1));
        if (across) (p.rect(0, 0, 16, 1, C.wood0), p.rect(0, 15, 16, 1, C.wood0));
        else (p.rect(0, 0, 1, 16, C.wood0), p.rect(15, 0, 1, 16, C.wood0));
      }));
      return out;
    }
    case '^':
      base(rock(at(0, 1) !== '^' && g.inside(x, y + 1)));
      return out;
    case 'T':
      base(grass(s, v));
      out.push({ img: tree(c.ch === '♠' ? 'pine' : 'oak', s, v), dy: -8 });
      return out;
    case '"':
      if (scene.g.w.maps[scene.loc]?.scorched?.[i] !== undefined) base(scorched(v));
      else base(crops(s, scene.g.here.food >= 35, v % 3));
      propOn(scene, i, s, out);
      return out;
    case '-':
    case '|':
      if (scene.kind === 'wild' && raw === '|') {
        base(grass(s, v));
        base(palisade());
        return out;
      }
      base(fence(mask((dx, dy) => isFenceish(at(dx, dy))), s));
      return out;
    case 'A':
      base(tent());
      return out;
    case 'x':
      base(grass(s, v));
      base(campfire(c.ch === '☼'));
      return out;
  }

  if (PATHISH.has(raw)) {
    const m = mask((dx, dy) => PATHISH.has(at(dx, dy)) || /[0-9]/.test(at(dx, dy)) || !g.inside(x + dx, y + dy));
    const cobble = scene.kind === 'town' && [-1, 0, 1].every((dy) => [-1, 0, 1].every((dx) => PATHISH.has(at(dx, dy)) || at(dx, dy) === ' '));
    base(path(m, cobble && noise(x, y, 4) < 0.9 && m === '1111', s));
    if (underEave(scene, x, y)) base(eaveShadow());
    const dark = darkOut(scene.g.w.day, scene.g.w.minute);
    if (raw === 'o') (base(well()), base(lantern(dark)));
    if (raw === 'S') (base(stall(c.ch === '■')), (x + y) % 2 === 0 && base(lantern(dark)));
    if (festoons(scene).has(i)) out.push({ img: festoon(i % 3, dark), dy: -8 });
    return out;
  }
  base(grass(s, v));
  if (underEave(scene, x, y)) base(eaveShadow());
  if (c.ch === '†') base(grave());
  propOn(scene, i, s, out);
  return out;
}

/** Is this cell just in front of a standing building's wall? */
function underEave(scene: Scene, x: number, y: number): boolean {
  if (scene.kind !== 'town') return false;
  const pt = scene.cellBuilding.get(scene.grid.idx(x, y - 1));
  return !!pt && !scene.burned(pt) && scene.grid.inside(x, y - 1);
}

/** A string of paper lanterns, sagging between poles. */
const festoon = (v: number, lit: boolean) =>
  sprite(`festoon:${v}:${lit}`, (p) => {
    for (let x = 0; x < 16; x++) p.px(x, 2 + Math.round(Math.sin((x / 16) * Math.PI) * 2), C.ink);
    const colours = [C.red, C.gold, C.teal, C.rose];
    for (const [k, x] of [[0, 3], [1, 8], [2, 13]] as const) {
      const y = 3 + Math.round(Math.sin((x / 16) * Math.PI) * 2);
      const c = colours[(k + v) % 4];
      p.rect(x - 1, y + 1, 3, 3, lit ? mix(c, C.glow, 0.45) : c);
      p.px(x, y + 4, C.ink);
    }
  }, 16, 24);

/** Whatever stands on this cell: a lamp, a barrel, a bush. */
function propOn(scene: Scene, i: number, s: Season, out: Layer[]) {
  if (festoons(scene).has(i)) out.push({ img: festoon(i % 3, darkOut(scene.g.w.day, scene.g.w.minute)), dy: -8 });
  const prop = scene.props.get(i);
  if (!prop) return;
  out.push({ img: propArt(prop.kind, prop.v, s, prop.kind === 'lamp' && scene.lit.has(i)), dy: -8 });
}

function interiorCell(scene: Scene, x: number, y: number, c: Cell, raw: string, v: number, out: Layer[]): Layer[] {
  const g = scene.grid;
  const at = (dx: number, dy: number) => g.get(x + dx, y + dy);
  const base = (img: HTMLCanvasElement) => out.push({ img });
  const walkable = (ch: string) => !['#', 'W', 'E', ' '].includes(ch);
  const outside = (): Dir => (at(0, -1) === ' ' ? 'n' : at(1, 0) === ' ' ? 'e' : at(-1, 0) === ' ' ? 'w' : 's');
  const wallBeside = (): Dir => (['#', 'W', 'E'].includes(at(0, -1)) ? 'n' : ['#', 'W', 'E'].includes(at(1, 0)) ? 'e' : ['#', 'W', 'E'].includes(at(-1, 0)) ? 'w' : 's');
  switch (raw) {
    case ' ':
      return out;
    case '#': {
      const face = walkable(at(0, 1));
      base(innerWall(face));
      // Things hung on the wall, by what the building is.
      const hang = face && scene.plan ? HANGINGS[scene.plan.kind] : undefined;
      if (hang && noise(x, y, 31) < 0.42) base(wallHanging(hang[Math.floor(noise(x, y, 32) * hang.length)], v));
      return out;
    }
    case 'W':
      base(windowPane(outside(), !scene.night));
      return out;
    case 'E':
      base(innerDoor(outside()));
      return out;
  }
  base(boards(v));
  switch (raw) {
    case ',': {
      const m = mask((dx, dy) => at(dx, dy) === ',');
      base(rug(m, [C.red, C.navy, C.mauve, C.teal][(scene.building ?? 'a').charCodeAt(0) % 4]));
      break;
    }
    case 'B': {
      const head = wallBeside();
      base(bed(head, v));
      break;
    }
    case 'h': {
      const t = (dx: number, dy: number) => ['N', 'D'].includes(at(dx, dy));
      const faces: Dir = t(0, -1) ? 'n' : t(1, 0) ? 'e' : t(-1, 0) ? 'w' : 's';
      base(chair(faces, v));
      break;
    }
    case 'N':
    case 'D':
      base(table(mask((dx, dy) => at(dx, dy) === raw), raw === 'D'));
      break;
    case 'C':
      base(counter(mask((dx, dy) => at(dx, dy) === 'C')));
      break;
    case 'P':
      base(pew(mask((dx, dy) => at(dx, dy) === 'P')));
      break;
    case 'X':
      base(barrel());
      break;
    case '!':
      base(candle(c.ch === '¡'));
      break;
    case 'V':
      base(anvil());
      break;
    case 'M':
      base(millstone());
      break;
    case 'O':
      base(straw(v));
      break;
    case 'H':
    case 'F':
    case 'L':
    case 'J':
    case 'Q':
    case 'G':
    case 'U':
    case 'R':
      base(againstWall(raw, wallBeside(), c.ch === '☼' || raw === 'F'));
      break;
  }
  return out;
}

// ---------------------------------------------------------------- the gallery

/** Every piece of ground, building and furniture, named and grouped — for the sprite gallery. */
export function groundSprites(): Array<{ group: string; name: string; img: HTMLCanvasElement }> {
  const out: Array<{ group: string; name: string; img: HTMLCanvasElement }> = [];
  const add = (group: string, name: string, img: HTMLCanvasElement) => out.push({ group, name, img });
  const seasons: Season[] = ['spring', 'summer', 'autumn', 'winter'];
  const masks = ['0000', '1010', '0101', '1111', '0110', '0011', '1001', '1100', '1110', '0111', '1011', '1101'];
  for (const s of seasons) for (let v = 0; v < 3; v++) add('Grass', `${s} ${v}`, grass(s, v));
  for (const m of masks) add('Paths', m, path(m, false, 'summer'));
  add('Paths', 'cobbles', path('1111', true, 'summer'));
  add('Paths', 'winter', path('1111', false, 'winter'));
  for (const m of masks) add('Water', m, water(m, 0, false));
  for (let f = 0; f < 3; f++) add('Water', `frame ${f}`, water('1111', f, false));
  add('Water', 'ice', water('1111', 0, true));
  for (const s of seasons) add('Crops', s, crops(s, true, 0));
  add('Crops', 'withered', crops('summer', false, 0));
  for (const m of masks) add('Fences', m, fence(m, 'summer'));
  add('Rock', 'top', rock(false));
  add('Rock', 'face', rock(true));
  for (const k of ['oak', 'pine'] as const) for (const s of seasons) add('Trees', `${k} ${s}`, tree(k, s, 1));
  for (let st = 0; st < 3; st++) {
    for (const part of ['far', 'ridge', 'near'] as const) add('Roofs', `style ${st} ${part}`, roof(st, part, part === 'far', false, false, 'summer'));
    add('Roofs', `style ${st} winter`, roof(st, 'near', false, false, false, 'winter'));
    add('Walls', `style ${st} door`, facade(st, true, false, false, false, 'summer'));
    add('Walls', `style ${st} window`, facade(st, false, true, false, false, 'summer'));
    add('Walls', `style ${st} lit`, facade(st, false, true, false, false, 'summer', true));
    add('Walls', `style ${st} corner`, facade(st, false, false, true, false, 'summer'));
  }
  for (let st = 0; st < 3; st++) {
    add('Walls', `style ${st} upper window`, upperWall(st, true, false, false, false, 'summer', false, 1, false));
    add('Walls', `style ${st} upper lit`, upperWall(st, true, false, false, false, 'summer', true, 1, false));
    add('Walls', `style ${st} upper braced`, upperWall(st, false, false, false, false, 'summer', false, 1, true));
    add('Walls', `style ${st} door hood`, upperWall(st, false, true, false, false, 'summer', false, 1, false));
    add('Walls', `style ${st} lower door`, facade(st, true, false, false, false, 'summer', false, 1, false, true));
    add('Walls', `style ${st} lower window`, facade(st, false, true, false, false, 'summer', false, 1, false, true));
  }
  add('Walls', 'chimney', chimney('summer'));
  for (const d of ['n', 'e', 'w'] as Dir[]) add('Walls', `side door ${d}`, sideDoor(d));
  for (const k of Object.keys(SIGNS)) add('Signs', k, sign(k));
  add('Town', 'well', well());
  add('Town', 'lantern', lantern(false));
  add('Town', 'lantern lit', lantern(true));
  add('Town', 'stall', stall(true));
  add('Town', 'empty stall', stall(false));
  add('Town', 'grave', grave());
  add('Town', 'ruin', ruin(2));
  for (let v = 0; v < 4; v++) add('Town', `rebuilding ${v}`, scaffold(v, v === 0, v === 3, v < 2, v > 1));
  add('Wilds', 'tent', tent());
  add('Wilds', 'campfire', campfire(true));
  add('Wilds', 'cold fire', campfire(false));
  add('Wilds', 'palisade', palisade());
  add('Dungeon', 'floor', dungeonFloor(1));
  add('Dungeon', 'wall', dungeonWall(false));
  add('Dungeon', 'wall face', dungeonWall(true));
  add('Dungeon', 'bones', bones());
  add('Dungeon', 'stairs down', stairs(true));
  add('Dungeon', 'stairs up', stairs(false));
  add('Indoors', 'boards', boards(1));
  add('Indoors', 'wall', innerWall(false));
  add('Indoors', 'wall face', innerWall(true));
  for (const k of ['herbs', 'pans', 'onions', 'picture', 'tools', 'rope', 'shield', 'spears', 'wool', 'pelt', 'antlers', 'fish', 'sconce', 'sun', 'horseshoes', 'jars', 'banner'] as Hanging[]) add('On the walls', k, (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const x = c.getContext('2d')!;
    x.drawImage(innerWall(true), 0, 0);
    x.drawImage(wallHanging(k, 1), 0, 0);
    return c;
  })());
  for (const m of ['0000', '1111', '0110']) add('Indoors', `rug ${m}`, rug(m, C.red));
  const dirs: Dir[] = ['n', 'e', 's', 'w'];
  for (const d of dirs) add('Indoors', `window ${d}`, windowPane(d, true));
  for (const d of dirs) add('Indoors', `door ${d}`, innerDoor(d));
  for (const d of dirs) add('Furniture', `bed ${d}`, bed(d, 1));
  for (const d of dirs) add('Furniture', `chair ${d}`, chair(d, 1));
  for (const m of ['0000', '0101', '1010']) add('Furniture', `table ${m}`, table(m, false));
  add('Furniture', 'desk', table('0000', true));
  for (const k of ['L', 'H', 'F', 'J']) for (const d of dirs) add('Furniture', `${{ L: 'shelves', H: 'hearth', F: 'forge', J: 'rack' }[k]} ${d}`, againstWall(k, d, true));
  add('Furniture', 'barrel', barrel());
  add('Furniture', 'candle', candle(true));
  add('Furniture', 'counter', counter('0101'));
  add('Furniture', 'anvil', anvil());
  add('Furniture', 'millstone', millstone());
  add('Furniture', 'pew', pew('0101'));
  add('Furniture', 'straw', straw(1));
  return out;
}
