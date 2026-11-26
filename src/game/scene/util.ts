// Small shared helpers for the Scene and its parts.

import type { NPC } from '../../engine/types.ts';
import type { Point } from '../../engine/map.ts';
import type { Critter } from '../scene.ts';

export const NIGHT_SIGHT = 7;
export const DUNGEON_SIGHT = 6;
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const hash = (x: number, y: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
/** "Captain Hale" -> H, "Old Edda" -> E. */
export const initial = (n: NPC) => n.name.split(' ').pop()![0].toUpperCase();
export const NEIGHBOURS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const manhattan = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Double-line walls, chosen by which neighbours are also wall: N=1 E=2 S=4 W=8.
export const WALLS = ['■', '║', '═', '╚', '║', '║', '╔', '╠', '═', '╝', '═', '╩', '╗', '╣', '╦', '╬'];

export const bar = (hp: number, max: number, width = 6) => {
  const full = Math.max(0, Math.round((hp / max) * width));
  return '▰'.repeat(full) + '▱'.repeat(width - full);
};

export const WORK: Record<string, string> = {
  farmer: 'working the fields', farmhand: 'working the fields', elder: 'hearing folk out by the well', healer: 'grinding herbs',
  captain: 'keeping watch', innkeeper: 'minding the counter', smith: 'at the anvil', priest: 'at prayer', urchin: 'hanging about the market',
  peddler: 'hawking wares', fisher: 'fishing from the shore', hunter: 'setting snares', weaver: 'at the loom', labourer: 'hauling and mending',
  apprentice: 'running errands for the smokehouse', shepherd: 'minding the flock', woodcutter: 'splitting logs',
  baker: 'selling loaves', carter: 'loading the cart', guard: 'on watch at the bridge', miller: 'at the millstones', netmaker: 'mending nets', miner: 'working the mine head',
};

export const CRITTER_NAMES: Record<Critter['kind'], string> = {
  chicken: 'A chicken, pecking at nothing.',
  dog: 'A scruffy dog. It seems to like you.',
  cat: 'The inn cat, judging you.',
  crow: 'A crow. They gather where the crops fail.',
  bird: 'A small brown bird.',
  rat: 'A rat, fat on something you would rather not think about.',
};

