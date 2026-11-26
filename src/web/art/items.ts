// Item icons, drawn: blades, armour, rings, amulets, draughts, lockpicks. Keyed by the item's icon number
// (kept from the item tables), so saved games keep their icons.

import { C, sprite } from './pixels.ts';
import type { Pix } from './pixels.ts';

const blade = (len: number, width: number, guard: string, grip: string = C.wood1) => (p: Pix) => {
  const top = 14 - len - 3;
  p.rect(7, top, width, len, C.stone4);
  p.rect(7, top, 1, len, C.white);
  if (width > 1) p.rect(7 + width - 1, top, 1, len, C.stone2);
  p.rect(5, 14 - 3, 6, 1, guard);
  p.rect(7, 12, 2, 3, grip);
};

const DRAW: Record<number, (p: Pix) => void> = {
  130: (p) => (p.rect(7, 4, 2, 7, C.stone4), p.rect(7, 4, 1, 7, C.white), p.rect(6, 11, 4, 1, C.stone1), p.rect(7, 12, 2, 3, C.wood1)), // knife
  380: (p) => (p.rect(7, 4, 1, 11, C.wood2), p.rect(8, 4, 3, 4, C.stone3), p.rect(10, 4, 1, 4, C.white)), // hatchet
  179: (p) => (p.rect(7, 4, 1, 11, C.wood2), p.rows(6, 1, ['.W.', 'WSW', '.S.'], { W: C.white, S: C.stone3 })), // spear
  326: blade(8, 2, C.gold), // sword
  429: (p) => (p.rect(7, 3, 1, 12, C.wood2), p.oval(10, 6, 3, 3, C.stone3), p.rect(8, 3, 2, 6, C.stone3)), // axe
  381: (p) => (p.rect(7, 5, 1, 10, C.wood2), p.rect(4, 2, 8, 4, C.stone2), p.rect(4, 2, 8, 1, C.stone4)), // war-hammer
  424: blade(9, 2, C.stone2, C.red), // longsword
  473: blade(10, 3, C.gold, C.blood), // greatsword
  81: (p) => (p.rect(4, 3, 8, 10, C.cream), p.rect(2, 3, 2, 5, C.cream), p.rect(12, 3, 2, 5, C.cream), [5, 8, 11].forEach((y) => p.rect(4, y, 8, 1, C.plaster2))), // padded
  82: (p) => (p.rect(4, 3, 8, 11, C.soil2), p.rect(2, 3, 2, 6, C.soil2), p.rect(12, 3, 2, 6, C.soil2), p.rect(7, 3, 2, 11, C.soil1)), // leather
  83: (p) => { p.rect(4, 3, 8, 10, C.stone2); p.rect(2, 3, 2, 5, C.stone2); p.rect(12, 3, 2, 5, C.stone2); for (let y = 3; y < 13; y++) for (let x = 2; x < 14; x++) if ((x + y) % 2 === 0 && (x >= 4 && x < 12 || y < 8)) p.px(x, y, C.stone4); }, // mail
  84: (p) => { p.rect(4, 3, 8, 10, C.stone1); for (let y = 4; y < 13; y += 2) for (let x = 4 + (y % 4 ? 1 : 0); x < 12; x += 2) p.px(x, y, C.gold); p.rect(2, 3, 2, 5, C.stone1); p.rect(12, 3, 2, 5, C.stone1); }, // scale
  85: (p) => (p.rect(4, 3, 8, 10, C.stone3), p.rect(4, 3, 8, 1, C.white), p.rect(7, 3, 2, 10, C.stone4), p.rect(1, 3, 3, 4, C.stone3), p.rect(12, 3, 3, 4, C.stone3)), // plate
  337: (p) => (p.oval(8, 9, 4, 4, '#b87333'), p.oval(8, 9, 2.4, 2.4, 'rgba(0,0,0,0)'), p.ctx.clearRect(6, 7, 4, 4), p.px(8, 4, C.moss3)), // copper ring
  338: (p) => (p.oval(8, 9, 4, 4, C.stone4), p.ctx.clearRect(6, 7, 4, 4), p.px(8, 4, C.sky)), // silver ring
  386: (p) => (p.rect(7, 1, 1, 6, C.soil3), p.rect(9, 1, 1, 6, C.soil3), p.rows(5, 7, ['.BBB.', 'BBBBB', '.BBB.', '..B..'], { B: C.cream })), // bone amulet
  435: (p) => (p.rect(7, 1, 1, 6, C.gold), p.rect(9, 1, 1, 6, C.gold), p.rows(5, 7, ['.EEE.', 'EFGFE', '.EFE.', '..E..'], { E: C.ember, F: C.flame, G: C.glow })), // ember amulet
  578: (p) => (p.rect(7, 2, 2, 3, C.wood2), p.oval(8, 10, 4, 4, C.stone4), p.oval(8, 11, 3, 2.5, C.red), p.px(7, 9, C.white)), // draught
  669: (p) => (p.rect(7, 1, 2, 3, C.wood2), p.oval(8, 9, 5, 5, C.stone4), p.oval(8, 10, 4, 3.5, C.ember), p.px(6, 8, C.white)), // strong draught
  1013: (p) => (p.rect(3, 7, 8, 1, C.stone3), p.rect(10, 6, 2, 3, C.stone3), p.rect(3, 10, 10, 1, C.stone4), p.rect(12, 9, 1, 2, C.stone4), p.oval(4, 7.5, 1.5, 1.5, C.gold)), // lockpicks
};

export function itemArt(tile: number): HTMLCanvasElement {
  return sprite(`item:${tile}`, DRAW[tile] ?? ((p) => p.oval(8, 8, 4, 4, C.gold)));
}
export const ITEM_TILES = Object.keys(DRAW).map(Number);
