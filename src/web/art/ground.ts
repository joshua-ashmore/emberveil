// The ground, drawn: grass that changes with the seasons, paths and shores and fences that join up with
// their neighbours, trees that stand up over the row behind them, roofs and front walls, dungeon stone,
// floorboards, rugs, and every piece of furniture drawn facing the way it stands.

import type { Cell, Scene } from '../../game/scene.ts';
import { seasonOf } from '../../content/rules/calendar.ts';
import { C, Pix, mix, noise, sprite } from './pixels.ts';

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
    const dirt = cobble ? C.stone2 : C.soil3;
    p.rect(left, top, right - left, bot - top, dirt);
    // Ragged edges, so roads don't look ruled.
    for (let i = 0; i < 16; i += 3) {
      if (!n) p.px(i + (i % 2), top, GRASS[s][0]);
      if (!so) p.px(i, bot - 1, GRASS[s][0]);
      if (!w) p.px(left, i + 1, GRASS[s][0]);
      if (!e) p.px(right - 1, i, GRASS[s][0]);
    }
    if (cobble) {
      for (let y = top; y < bot; y += 3) {
        for (let x = left + ((y / 3) % 2 ? 1 : 0); x < right - 1; x += 4) {
          p.rect(x, y, 3, 2, C.stone3);
          p.px(x, y + 2, C.stone1);
        }
      }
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
function roof(style: number, part: 'far' | 'ridge' | 'near', top: boolean, left: boolean, right: boolean, s: Season): HTMLCanvasElement {
  return sprite(`roof:${style}:${part}:${top}:${left}:${right}:${s}`, (p) => {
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

function facade(style: number, door: boolean, window: boolean, left: boolean, right: boolean, s: Season): HTMLCanvasElement {
  return sprite(`facade:${style}:${door}:${window}:${left}:${right}:${s}`, (p) => {
    const [a, b] = ROOFS[style];
    // The eave: the roof's lower edge overhangs the wall.
    p.rect(0, 0, 16, 3, s === 'winter' ? C.snow : a);
    p.rect(0, 3, 16, 1, b);
    p.rect(0, 4, 16, 12, style === 1 ? C.stone3 : C.plaster);
    if (style !== 1) {
      // Timber frame.
      p.rect(0, 4, 16, 1, C.timber);
      p.rect(0, 15, 16, 1, C.timber);
      if (left) p.rect(0, 4, 2, 12, C.timber);
      if (right) p.rect(14, 4, 2, 12, C.timber);
    } else {
      for (let y = 6; y < 16; y += 3) for (let x = y % 2 ? 0 : 2; x < 16; x += 4) p.rect(x, y, 3, 1, C.stone2);
    }
    if (door) {
      p.rect(5, 6, 6, 10, C.wood1);
      p.rect(6, 7, 4, 9, C.wood2);
      p.rect(5, 6, 6, 1, C.timber);
      p.px(9, 11, C.gold);
    } else if (window) {
      p.rect(5, 7, 6, 5, C.timber);
      p.rect(6, 8, 4, 3, C.sky);
      p.px(7, 8, C.white);
      p.rect(8, 8, 1, 3, C.timber);
      p.rect(5, 12, 6, 1, C.wood3);
    }
  });
}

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

function ruin(v: number): HTMLCanvasElement {
  return sprite(`ruin:${v}`, (p) => {
    p.rect(0, 0, 16, 16, C.stone0);
    for (let i = 0; i < 10; i++) p.px(Math.floor(noise(v, i, 5) * 16), Math.floor(noise(v, i, 6) * 16), i % 3 ? C.shade : C.ember);
    p.rect(2 + (v % 5), 4, 9, 2, C.ink);
    p.rect(4, 10 - (v % 3), 2, 5, C.ink);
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
  if (scene.kind === 'town' && scene.burnedAt(i) && scene.cellBuilding.has(i)) return [{ img: ruin(v) }];
  const pt = scene.kind === 'town' ? scene.cellBuilding.get(i) : undefined;
  if (pt && !scene.burned(pt)) {
    const inB = (dx: number, dy: number) => scene.cellBuilding.get(g.idx(x + dx, y + dy)) === pt && g.inside(x + dx, y + dy);
    const style = Array.from(pt + scene.loc).reduce((a, ch) => a + ch.charCodeAt(0), 0) % 3;
    const left = !inB(-1, 0);
    const right = !inB(1, 0);
    if (!inB(0, 1)) {
      // The front wall, facing you.
      const door = raw === '+';
      base(facade(style, door, !door && (x + y) % 3 === 0 && !left && !right, left, right, s));
      return out;
    }
    // Roof: far slope, ridge, near slope down to the eaves over the front wall.
    const { top, bottom } = rows(scene, pt);
    const ridgeY = Math.floor((top + bottom - 1) / 2);
    base(roof(style, y < ridgeY ? 'far' : y === ridgeY ? 'ridge' : 'near', !inB(0, -1), left, right, s));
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
      base(crops(s, scene.g.here.food >= 35, v % 3));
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
    if (raw === 'o') base(well());
    if (raw === 'S') base(stall(c.ch === '■'));
    return out;
  }
  base(grass(s, v));
  if (c.ch === '†') base(grave());
  return out;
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
    case '#':
      base(innerWall(walkable(at(0, 1))));
      return out;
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
