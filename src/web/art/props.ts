// What stands about a town, drawn: street lamps and signposts, benches and the notice board, and the
// clutter of every trade — barrels, crates, woodpiles, haycarts, washing lines, nets and drying racks.
// Most are 16×24 so they can stand up into the row behind; the bottom 16 rows are their own cell.

import type { PropKind } from '../../game/scene/props.ts';
import { C, Pix, mix, sprite } from './pixels.ts';

type Season = 'spring' | 'summer' | 'autumn' | 'winter';

const T = 8; // the top of the cell, in a 24-high sprite
const shadow = (p: Pix, cx = 8, w = 5) => p.oval(cx, T + 13.5, w, 1.6, 'rgba(0,0,0,0.25)');
const snowcap = (p: Pix, s: Season, x: number, y: number, w: number) => s === 'winter' && p.rect(x, y, w, 1, C.snow);

function barrelAt(p: Pix, x: number, y: number, top: string = C.wood3) {
  p.rect(x, y + 1, 6, 6, C.wood1);
  p.rect(x + 1, y, 4, 8, C.wood1);
  p.rect(x + 1, y + 1, 4, 6, C.wood2);
  p.rect(x, y + 2, 6, 1, C.stone1);
  p.rect(x, y + 5, 6, 1, C.stone1);
  p.rect(x + 1, y, 4, 1, top);
}
function crateAt(p: Pix, x: number, y: number, w = 6, h = 5) {
  p.rect(x, y, w, h, C.wood2);
  p.rect(x, y, w, 1, C.wood3);
  p.rect(x, y + h - 1, w, 1, C.wood1);
  p.rect(x + 1, y + 1, 1, h - 2, C.wood1);
  p.rect(x + w - 2, y + 1, 1, h - 2, C.wood1);
}
function sackAt(p: Pix, x: number, y: number, c: string = C.wheat) {
  p.oval(x + 2.5, y + 3, 2.6, 2.8, mix(c, C.soil2, 0.4));
  p.oval(x + 2.5, y + 3, 2, 2.3, c);
  p.rect(x + 2, y, 1, 1, C.soil1);
}

const DRAW: Record<PropKind, (p: Pix, v: number, s: Season, lit: boolean) => void> = {
  lamp: (p, _v, s, lit) => {
    shadow(p, 8, 3);
    p.rect(7, T - 2, 2, 15, C.ink);
    p.rect(6, T + 12, 4, 2, C.stone0);
    p.rect(6, T - 8, 4, 1, C.ink); // the cap
    p.rect(5, T - 7, 6, 1, C.ink);
    p.rect(5, T - 6, 6, 5, C.ink);
    p.rect(6, T - 5, 4, 3, lit ? C.flame : C.stone2);
    if (lit) (p.px(7, T - 5, C.glow), p.px(8, T - 4, C.glow));
    else p.px(7, T - 5, C.stone3);
    p.rect(6, T - 1, 4, 1, C.ink);
    snowcap(p, s, 5, T - 8, 6);
  },
  signpost: (p, v, s) => {
    shadow(p, 8, 3);
    p.rect(7, T - 4, 2, 17, C.wood1);
    p.rect(2, T - 3, 10, 3, C.wood2), p.rect(12, T - 2, 2, 1, C.wood2), p.rect(3, T - 2, 7, 1, C.wood3);
    p.rect(4, T + 1, 10, 3, C.wood2), p.rect(2, T + 2, 2, 1, C.wood2), p.rect(6, T + 2, 7, 1, C.wood3);
    if (v % 2) p.rect(3, T + 5, 8, 2, C.wood2);
    snowcap(p, s, 2, T - 4, 10);
  },
  bench: (p, _v, s) => {
    shadow(p, 8, 6);
    p.rect(2, T + 4, 12, 2, C.wood1); // back
    p.rect(1, T + 7, 14, 3, C.wood3);
    p.rect(1, T + 9, 14, 1, C.wood1);
    p.rect(2, T + 10, 1, 3, C.wood0), p.rect(13, T + 10, 1, 3, C.wood0);
    snowcap(p, s, 1, T + 7, 14);
  },
  noticeboard: (p, _v, s) => {
    shadow(p, 8, 6);
    p.rect(2, T - 2, 1, 15, C.wood0), p.rect(13, T - 2, 1, 15, C.wood0);
    p.rect(1, T - 4, 14, 2, C.roofTile);
    p.rect(2, T - 2, 12, 9, C.wood2);
    for (const [x, y, c] of [[3, T - 1, C.cream], [8, T - 1, C.white], [4, T + 3, C.white], [9, T + 3, C.cream]] as const) p.rect(x, y, 4, 3, c);
    p.px(5, T, C.red), p.px(10, T + 4, C.ink);
    snowcap(p, s, 1, T - 4, 14);
  },
  barrel: (p, v) => {
    shadow(p, 8, 4);
    barrelAt(p, 5, T + 5, v % 2 ? C.water2 : C.wood3);
  },
  crates: (p, v) => {
    shadow(p, 8, 6);
    crateAt(p, 2, T + 7, 7, 6);
    crateAt(p, 8, T + 8, 6, 5);
    if (v % 2) crateAt(p, 4, T + 2, 6, 5);
  },
  sacks: (p) => {
    shadow(p, 8, 6);
    sackAt(p, 2, T + 6), sackAt(p, 8, T + 7), sackAt(p, 5, T + 3, C.cream);
  },
  millsacks: (p) => {
    shadow(p, 8, 6);
    sackAt(p, 1, T + 7, C.white), sackAt(p, 6, T + 7, C.cream), sackAt(p, 11, T + 7, C.white), sackAt(p, 4, T + 3, C.white), sackAt(p, 9, T + 3, C.cream);
  },
  woodpile: (p, _v, s) => {
    shadow(p, 8, 7);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 4 - (row ? 1 : 0); k++) {
        const x = 1 + k * 4 + row * 2;
        const y = T + 10 - row * 3;
        p.oval(x + 1.5, y + 1.5, 1.8, 1.6, C.wood1);
        p.oval(x + 1.5, y + 1.5, 1, 1, C.wood3);
      }
    }
    snowcap(p, s, 5, T + 3, 6);
  },
  chopblock: (p) => {
    shadow(p, 8, 4);
    p.oval(8, T + 10, 4, 2, C.wood3);
    p.rect(4, T + 10, 8, 3, C.wood1);
    p.oval(8, T + 9.5, 3.5, 1.6, C.wood3);
    p.rect(7, T + 3, 1, 7, C.wood2); // the axe handle
    p.rect(6, T + 7, 4, 2, C.stone3), p.px(9, T + 8, C.stone4);
  },
  haystack: (p, _v, s) => {
    shadow(p, 8, 7);
    p.oval(8, T + 6, 7, 7, mix(C.straw, C.soil2, 0.25));
    p.oval(8, T + 5, 6, 6.5, C.straw);
    p.rect(1, T + 6, 14, 7, C.straw);
    for (let i = 0; i < 12; i++) p.px(2 + ((i * 5) % 12), T + (i * 7) % 12, C.wheat);
    p.rect(1, T + 12, 14, 1, mix(C.straw, C.soil2, 0.4));
    if (s === 'winter') p.oval(8, T + 1, 5, 2.5, C.snow);
  },
  cart: (p, v) => {
    shadow(p, 8, 7);
    p.rect(1, T + 4, 12, 6, C.wood2);
    p.rect(1, T + 4, 12, 1, C.wood3);
    p.rect(1, T + 9, 12, 1, C.wood1);
    p.rect(12, T + 7, 4, 1, C.wood1); // the shafts
    if (v % 2) (p.oval(4, T + 3, 2.5, 2, C.straw), p.oval(9, T + 3, 3, 2, C.wheat));
    else (sackAt(p, 3, T, C.cream), sackAt(p, 7, T + 1));
    p.oval(4, T + 11, 2.5, 2.5, C.wood0), p.oval(4, T + 11, 1.5, 1.5, C.wood2), p.px(4, T + 11, C.wood0);
    p.oval(10, T + 11, 2.5, 2.5, C.wood0), p.oval(10, T + 11, 1.5, 1.5, C.wood2), p.px(10, T + 11, C.wood0);
  },
  trough: (p, _v, s) => {
    shadow(p, 8, 7);
    p.rect(1, T + 6, 14, 6, C.wood1);
    p.rect(2, T + 7, 12, 3, s === 'winter' ? C.ice : C.water1);
    p.rect(3, T + 7, 4, 1, s === 'winter' ? C.white : C.water3);
    p.rect(1, T + 6, 14, 1, C.wood3);
    p.rect(2, T + 12, 1, 2, C.wood0), p.rect(13, T + 12, 1, 2, C.wood0);
  },
  quench: (p) => {
    shadow(p, 8, 7);
    p.rect(1, T + 6, 14, 6, C.stone1);
    p.rect(2, T + 7, 12, 3, C.water0);
    p.rect(2, T + 7, 12, 1, C.stone2);
    p.px(5, T + 8, C.stone3), p.px(10, T + 9, C.stone3);
    p.rect(1, T + 6, 14, 1, C.stone3);
  },
  flowerbed: (p, v, s) => {
    // A raised bed edged with stones, full of leaves and flowers.
    p.rect(2, T + 6, 12, 8, C.soil2);
    for (let x = 1; x < 15; x += 3) (p.rect(x, T + 13, 3, 2, C.stone2), p.px(x, T + 13, C.stone3));
    if (s === 'winter') return void (p.rect(2, T + 6, 12, 7, C.snow), p.px(5, T + 9, C.moss1), p.px(10, T + 8, C.moss1));
    p.oval(8, T + 9, 6.5, 4, C.moss1);
    p.oval(8, T + 8.5, 5.5, 3.2, C.moss2);
    const blooms = [[C.red, C.pink], [C.gold, C.orange], [C.mauve, C.rose], [C.white, C.sky]][v % 4];
    for (let i = 0; i < 14; i++) {
      const x = 3 + ((i * 5 + v) % 10);
      const y = T + 6 + ((i * 3 + (i >> 2)) % 6);
      p.px(x, y, s === 'autumn' ? (i % 2 ? C.olive : C.orange) : blooms[i % 2]);
      if (i % 3 === 0 && s !== 'autumn') p.px(x + 1, y, blooms[(i + 1) % 2]);
    }
  },
  pots: (p, v, s) => {
    for (const [x, h] of [[2, 5], [7, 4], [11, 5]]) {
      p.rect(x, T + 13 - h, 4, h, C.brick);
      p.rect(x - 1, T + 13 - h, 6, 1, mix(C.brick, C.white, 0.2));
      if (s !== 'winter') (p.oval(x + 1.5, T + 13 - h - 2, 2.2, 2, C.moss2), p.px(x + 1, T + 13 - h - 3, (v + x) % 2 ? C.moss4 : C.gold));
    }
  },
  herbs: (p, v, s) => {
    p.rect(1, T + 3, 14, 11, C.soil2);
    if (s === 'winter') return void p.rect(1, T + 3, 14, 11, C.snow);
    for (let row = 0; row < 3; row++) for (let k = 0; k < 4; k++) {
      const x = 2 + k * 4 + (row % 2);
      const y = T + 4 + row * 4;
      p.rect(x, y, 2, 2, [C.moss3, C.moss2, C.teal][(row + v) % 3]);
      p.px(x + 1, y, C.moss4);
    }
  },
  washing: (p, v, s) => {
    shadow(p, 8, 7);
    p.rect(1, T - 4, 1, 17, C.wood1), p.rect(14, T - 4, 1, 17, C.wood1);
    p.rect(1, T - 3, 14, 1, C.stone3);
    if (s === 'winter' || s === 'autumn' && v % 2) return;
    const cloth = [C.white, C.sky, C.rose, C.cream, C.moss3, C.wheat];
    p.rect(3, T - 2, 3, 6, cloth[v % 6]);
    p.rect(7, T - 2, 2, 4, cloth[(v + 2) % 6]);
    p.rect(10, T - 2, 3, 5, cloth[(v + 4) % 6]);
    p.rect(10, T + 3, 1, 2, cloth[(v + 4) % 6]), p.rect(12, T + 3, 1, 2, cloth[(v + 4) % 6]);
  },
  loomframe: (p, v) => {
    shadow(p, 8, 7);
    p.rect(1, T - 2, 1, 15, C.wood1), p.rect(14, T - 2, 1, 15, C.wood1);
    p.rect(1, T - 2, 14, 1, C.wood2), p.rect(1, T + 8, 14, 1, C.wood2);
    const c = [C.mauve, C.rose, C.teal, C.navy][v % 4];
    p.rect(2, T - 1, 12, 9, c);
    for (let y = T; y < T + 8; y += 2) p.rect(2, y, 12, 1, mix(c, C.white, 0.25));
  },
  hides: (p, v) => {
    shadow(p, 8, 7);
    p.rect(2, T - 3, 1, 16, C.wood1), p.rect(13, T - 3, 1, 16, C.wood1);
    p.rect(2, T - 3, 12, 1, C.wood1), p.rect(2, T + 9, 12, 1, C.wood1);
    const c = v % 2 ? C.soil3 : C.soil4;
    p.oval(8, T + 3, 5, 5.5, c);
    p.rect(3, T - 1, 2, 2, c), p.rect(11, T - 1, 2, 2, c), p.rect(3, T + 7, 2, 2, c), p.rect(11, T + 7, 2, 2, c);
    p.oval(7, T + 2, 2, 2, mix(c, C.white, 0.2));
  },
  anvil: (p) => {
    shadow(p, 8, 5);
    p.rect(5, T + 9, 6, 4, C.wood1);
    p.rect(3, T + 5, 10, 3, C.stone0);
    p.rect(1, T + 6, 2, 1, C.stone0);
    p.rect(6, T + 8, 4, 2, C.stone0);
    p.rect(3, T + 5, 10, 1, C.stone2);
  },
  nets: (p, _v, s) => {
    shadow(p, 8, 7);
    p.rect(1, T - 4, 1, 17, C.wood1), p.rect(8, T - 5, 1, 18, C.wood1), p.rect(14, T - 4, 1, 17, C.wood1);
    for (let y = T - 3; y < T + 9; y += 2) for (let x = 2; x < 14; x += 2) if (x !== 8) p.px(x + ((y >> 1) % 2), y, C.soil3);
    for (let x = 2; x < 14; x++) if (x !== 8) p.px(x, T - 3 + Math.abs(x - 8) % 3, C.soil4);
    p.px(4, T + 4, C.white), p.px(11, T + 2, C.white); // floats
    snowcap(p, s, 1, T - 5, 14);
  },
  fishrack: (p, v) => {
    shadow(p, 8, 7);
    p.rect(1, T - 3, 1, 16, C.wood1), p.rect(14, T - 3, 1, 16, C.wood1);
    p.rect(1, T - 3, 14, 1, C.wood2), p.rect(1, T + 3, 14, 1, C.wood2);
    for (let k = 0; k < 4; k++) {
      const x = 3 + k * 3;
      p.rect(x, T - 2, 2, 4, (k + v) % 2 ? C.stone3 : C.soil4), p.px(x, T + 1, C.ink);
      p.rect(x, T + 4, 2, 4, (k + v) % 2 ? C.soil4 : C.stone3);
    }
  },
  dummy: (p) => {
    shadow(p, 8, 4);
    p.rect(7, T, 2, 13, C.wood1);
    p.rect(3, T + 2, 10, 2, C.wood1);
    p.oval(8, T + 5, 3, 3.5, C.straw);
    p.oval(8, T - 2, 2.5, 2.5, C.straw);
    p.px(7, T + 4, C.soil1), p.px(9, T + 6, C.soil1), p.px(8, T - 2, C.soil1);
    p.rect(5, T + 3, 6, 1, C.red);
  },
  weapons: (p, _v, s) => {
    shadow(p, 8, 6);
    p.rect(2, T + 6, 12, 2, C.wood1);
    p.rect(2, T + 11, 12, 2, C.wood1);
    for (const x of [3, 6, 9, 12]) (p.rect(x, T - 5, 1, 18, C.wood2), p.rect(x - 1 + 1, T - 7, 1, 2, C.stone4), p.px(x, T - 8, C.stone3));
    snowcap(p, s, 2, T + 6, 12);
  },
  banner: (p, v) => {
    shadow(p, 8, 3);
    p.rect(4, T - 8, 1, 21, C.wood0);
    p.px(4, T - 9, C.gold);
    const c = v % 2 ? C.red : C.navy;
    p.rect(5, T - 7, 8, 9, c);
    p.rect(5, T + 2, 3, 2, c), p.rect(10, T + 2, 3, 2, c);
    p.rect(7, T - 5, 4, 4, C.gold), p.rect(8, T - 4, 2, 2, c);
  },
  keg: (p) => {
    shadow(p, 8, 7);
    // Two kegs on their sides, one atop.
    for (const [x, y] of [[1, T + 7], [8, T + 7], [4.5, T + 2]] as const) {
      p.oval(x + 3.5, y + 3, 3.5, 3, C.wood1);
      p.oval(x + 3.5, y + 3, 2.5, 2, C.wood2);
      p.oval(x + 3.5, y + 3, 1, 1, C.wood0);
    }
  },
  table: (p, v, s) => {
    shadow(p, 8, 7);
    p.rect(1, T + 5, 14, 5, C.wood3);
    p.rect(1, T + 9, 14, 1, C.wood1);
    p.rect(2, T + 10, 1, 3, C.wood0), p.rect(13, T + 10, 1, 3, C.wood0);
    if (s !== 'winter') (p.rect(4, T + 4, 2, 3, C.wheat), p.rect(4, T + 4, 2, 1, C.white), p.rect(10, T + 5, 2, 2, v % 2 ? C.red : C.stone3));
    else p.rect(1, T + 5, 14, 2, C.snow);
  },
  bush: (p, v, s) => {
    shadow(p, 8, 6);
    const leaf = s === 'autumn' ? [C.ember, C.orange, C.olive][v % 3] : s === 'winter' ? C.moss1 : C.moss2;
    p.oval(8, T + 8, 6.5, 5, mix(leaf, C.ink, 0.35));
    p.oval(7.5, T + 7, 5.5, 4.2, leaf);
    p.oval(6, T + 5.5, 2.5, 1.8, s === 'winter' ? C.snow : mix(leaf, C.white, 0.3));
    if (s === 'summer' && v % 3 === 0) for (const [x, y] of [[5, 8], [10, 6], [9, 10]]) p.px(x, T + y, C.red);
    if (s === 'spring' && v % 2) for (const [x, y] of [[4, 7], [10, 5], [8, 9]]) p.px(x, T + y, C.white);
  },
  flowers: (p, v, s) => {
    if (s === 'winter') return;
    const blooms = [[C.gold, C.white], [C.pink, C.mauve], [C.sky, C.white], [C.red, C.gold]][v % 4];
    for (let i = 0; i < 6; i++) {
      const x = 2 + ((i * 7 + v * 3) % 12);
      const y = T + 3 + ((i * 5 + v) % 10);
      p.px(x, y + 1, C.moss1);
      p.px(x, y, s === 'autumn' ? C.olive : blooms[i % 2]);
    }
  },
  stump: (p, _v, s) => {
    shadow(p, 8, 5);
    p.rect(4, T + 7, 8, 5, C.wood1);
    p.oval(8, T + 7, 4, 1.8, s === 'winter' ? C.snow : C.wood3);
    p.oval(8, T + 7, 2, 0.9, C.wood2);
    p.rect(3, T + 11, 2, 1, C.wood1), p.rect(11, T + 11, 2, 1, C.wood1);
    if (s !== 'winter') p.px(5, T + 8, C.moss3);
  },
  stones: (p, v, s) => {
    shadow(p, 8, 6);
    p.oval(6, T + 10, 3.5, 2.5, C.stone1), p.oval(6, T + 9.5, 3, 2, C.stone2);
    p.oval(11, T + 11, 2.5, 1.8, C.stone1), p.oval(11, T + 10.5, 2, 1.4, C.stone3);
    if (v % 2) p.oval(9, T + 7, 2, 1.5, C.stone2);
    if (s === 'winter') p.rect(4, T + 8, 4, 1, C.snow);
    else p.px(4, T + 11, C.moss3);
  },
  scarecrow: (p, v, s) => {
    shadow(p, 8, 4);
    p.rect(7, T - 4, 2, 17, C.wood1);
    p.rect(2, T, 12, 2, C.wood1);
    const coat = [C.navy, C.red, C.soil2, C.teal][v % 4];
    p.rect(4, T - 1, 8, 8, coat);
    p.rect(2, T, 2, 3, coat), p.rect(12, T, 2, 3, coat);
    p.px(2, T + 3, C.straw), p.px(13, T + 3, C.straw), p.px(6, T + 7, C.straw), p.px(9, T + 7, C.straw);
    p.oval(8, T - 4, 2.5, 2.5, C.sand);
    p.px(7, T - 4, C.ink), p.px(9, T - 4, C.ink);
    p.rect(4, T - 7, 8, 1, C.soil1), p.rect(6, T - 9, 4, 2, C.soil1); // a hat
    snowcap(p, s, 4, T - 8, 8);
  },
  ash: (p, v) => {
    // What's left: a black smudge, charred sticks, a wisp of grey.
    p.oval(8, T + 10, 6, 3.5, 'rgba(20,14,18,0.75)');
    p.oval(8, T + 10, 4, 2.2, C.stone0);
    p.rect(4 + (v % 3), T + 9, 6, 1, C.ink), p.rect(6, T + 11, 5, 1, C.wood0);
    p.px(5, T + 10, C.stone2), p.px(10, T + 9, C.stone2), p.px(8, T + 11, C.ember);
  },
  fern: (p, v, s) => {
    const c = s === 'autumn' ? C.orange : s === 'winter' ? C.olive : C.moss3;
    const d = s === 'autumn' ? C.ember : C.moss1;
    for (let k = 0; k < 4; k++) {
      const x = 3 + ((k * 4 + v) % 10);
      const y = T + 6 + (k % 2) * 3;
      for (let j = 0; j < 5; j++) (p.px(x - j, y + j, d), p.px(x + j, y + j, c), p.px(x, y + j, d));
    }
    if (s === 'winter') p.rect(4, T + 6, 8, 1, C.snow);
  },
  mushrooms: (p, v, s) => {
    if (s === 'winter') return void p.px(8, T + 11, C.stone3);
    const cap = v % 2 ? C.red : C.wheat;
    for (const [x, y, r] of [[5, 10, 2], [9, 12, 1.5], [11, 9, 1.5], [7, 13, 1]] as const) {
      p.rect(x, T + y, 1, 2, C.cream);
      p.oval(x + 0.5, T + y, r, r * 0.7, cap);
      if (cap === C.red) p.px(x, T + y - 1, C.white);
    }
  },
  log: (p, v, s) => {
    shadow(p, 8, 7);
    p.rect(0, T + 7, 15, 5, C.wood1);
    p.rect(0, T + 7, 15, 1, C.wood2);
    p.rect(0, T + 11, 15, 1, C.wood0);
    p.oval(14, T + 9.5, 2, 2.6, C.wood3), p.oval(14, T + 9.5, 1, 1.4, C.wood2);
    for (let x = 2; x < 13; x += 4) p.px(x + (v % 2), T + 8, s === 'winter' ? C.snow : C.moss2);
    if (s !== 'winter') p.rect(3, T + 7, 4, 1, C.moss2);
    else p.rect(0, T + 7, 14, 1, C.snow);
    if (v % 3 === 0 && s === 'autumn') (p.px(6, T + 6, C.red), p.px(7, T + 6, C.red), p.px(6, T + 5, C.white));
  },
  berries: (p, v, s) => {
    shadow(p, 8, 6);
    p.oval(8, T + 8, 6.5, 5, s === 'winter' ? C.wood0 : C.moss1);
    p.oval(7.5, T + 7, 5.5, 4, s === 'winter' ? C.wood1 : C.moss0);
    for (let i = 0; i < 6; i++) p.px(3 + ((i * 5 + v) % 10), T + 5 + ((i * 3) % 6), C.wood0); // thorns
    if (s === 'summer' || s === 'autumn') for (const [x, y] of [[4, 7], [7, 5], [10, 8], [6, 10], [11, 6], [9, 11]]) p.px(x, T + y, s === 'autumn' ? C.plum : C.red);
    if (s === 'winter') p.rect(3, T + 4, 9, 1, C.snow);
  },
  heather: (p, v, s) => {
    for (let i = 0; i < 12; i++) {
      const x = 1 + ((i * 5 + v) % 14);
      const y = T + 4 + ((i * 7) % 10);
      p.px(x, y + 1, s === 'winter' ? C.stone2 : C.moss1);
      p.px(x, y, s === 'winter' ? C.snow : s === 'autumn' ? C.mauve : s === 'summer' ? C.rose : C.moss2);
    }
  },
  boulder: (p, v, s) => {
    shadow(p, 8, 7);
    p.oval(8, T + 8, 6.5, 5, C.stone1);
    p.oval(7, T + 7, 5, 3.8, C.stone2);
    p.oval(6, T + 5.5, 2.5, 1.5, C.stone3);
    p.px(10, T + 9, C.stone0), p.px(11, T + 10, C.stone0);
    if (v % 2) (p.px(4, T + 8, C.olive), p.px(5, T + 9, C.olive));
    if (s === 'winter') p.oval(7, T + 4.5, 4, 1.4, C.snow);
  },
  menhir: (p, _v, s) => {
    shadow(p, 8, 4);
    p.rect(5, T - 7, 6, 20, C.stone1);
    p.rect(6, T - 8, 4, 1, C.stone1);
    p.rect(5, T - 7, 2, 20, C.stone2);
    p.rect(7, T - 3, 2, 1, C.stone0), p.rect(7, T + 1, 1, 3, C.stone0), p.px(8, T + 2, C.stone0); // worn carving
    if (s !== 'winter') (p.px(5, T + 10, C.olive), p.px(9, T + 6, C.olive));
    else p.rect(6, T - 8, 4, 1, C.snow);
  },
  firering: (p) => {
    for (const [x, y] of [[4, 9], [7, 12], [11, 11], [12, 8], [8, 6], [4, 6]]) (p.rect(x, T + y, 2, 2, C.stone2), p.px(x, T + y, C.stone3));
    p.oval(8, T + 9, 2.5, 2, C.stone0);
    p.px(8, T + 9, C.ink), p.px(7, T + 10, C.wood0);
  },
  birdbath: (p, _v, s) => {
    shadow(p, 8, 4);
    p.rect(7, T + 5, 2, 7, C.stone2);
    p.rect(5, T + 11, 6, 2, C.stone2);
    p.oval(8, T + 4, 5, 1.8, C.stone3);
    p.oval(8, T + 4, 3.5, 1, s === 'winter' ? C.ice : C.water2);
  },
};

/** The picture of a prop. 16×24, standing up 8 pixels into the row behind. */
export function propArt(kind: PropKind, v: number, s: Season, lit: boolean): HTMLCanvasElement {
  return sprite(`prop:${kind}:${v % 8}:${s}:${lit}`, (p) => DRAW[kind](p, v % 8, s, lit), 16, 24);
}

/** Every prop, for the gallery. */
export function propSprites(): Array<{ group: string; name: string; img: HTMLCanvasElement }> {
  const out: Array<{ group: string; name: string; img: HTMLCanvasElement }> = [];
  for (const k of Object.keys(DRAW) as PropKind[]) out.push({ group: 'Props', name: k, img: propArt(k, 1, 'summer', false) });
  out.push({ group: 'Props', name: 'lamp lit', img: propArt('lamp', 1, 'summer', true) });
  for (const s of ['spring', 'autumn', 'winter'] as Season[]) for (const k of ['bush', 'flowerbed', 'haystack', 'fern', 'heather', 'berries'] as PropKind[]) out.push({ group: 'Props by season', name: `${k} ${s}`, img: propArt(k, 2, s, false) });
  return out;
}
