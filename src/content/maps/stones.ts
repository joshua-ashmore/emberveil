// The Old Stones: a ring of standing stones in a clearing north of the Whisperwood, generated per world.
// By day, birds and feverwort. After dark, if the Kindled are about, they gather here — and whoever you
// see among the stones, you know.

import { generateForest } from '../../engine/map.ts';
import type { WildDef } from '../../engine/map.ts';
import type { Location, WorldState } from '../../engine/types.ts';
import { cultists } from '../rules/cult.ts';

const night = (w: WorldState) => w.minute >= 22 * 60 || w.minute < 4 * 60;

export const stones: WildDef = {
  id: 'stones',
  sight: { day: 9, night: 6 },
  layout(seed) {
    const lay = generateForest(seed ^ 0x570e, 48, 18, [{ x: 24, y: 17, to: 'whisperwood' }]);
    const g = lay.grid;
    const c = lay.spawn;
    // Clear the ring's ground, then raise twelve stones around it.
    for (let y = c.y - 5; y <= c.y + 5; y++) for (let x = c.x - 9; x <= c.x + 9; x++) if (((x - c.x) / 9) ** 2 + ((y - c.y) / 5) ** 2 <= 1 && g.inside(x, y)) g.set(x, y, ' ');
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = Math.round(c.x + Math.cos(a) * 7);
      const y = Math.round(c.y + Math.sin(a) * 3.6);
      if (g.inside(x, y) && k % 3 !== 1 && !(Math.abs(x - c.x) <= 1 && y > c.y)) g.set(x, y, '^');
    }
    for (let y = c.y + 1; y < 17; y++) g.set(c.x, y, ':'); // a path in, through a gap in the ring
    return { ...lay, features: { ...lay.features, altar: c } };
  },
  populationKey: (w) => `day${w.day}:${night(w) ? 'night' : 'day'}:${cultists(w).length}`,
  populate(w, rng, layout) {
    if (night(w)) {
      const gathered = cultists(w);
      for (const n of gathered) w.flags[`known:${n.id}`] = true; // you see their faces
      return { monsters: [], friends: gathered.map((n) => n.id) };
    }
    const open: Array<{ x: number; y: number }> = [];
    for (let y = 1; y < layout.grid.h - 1; y++) for (let x = 1; x < layout.grid.w - 1; x++) if (layout.grid.get(x, y) === ' ') open.push({ x, y });
    return { monsters: [], pickups: Array.from({ length: rng.int(2, 4) }, () => rng.pick(open)!).filter(Boolean) };
  },
  onKill: () => [],
  onPickup(w) {
    w.player.herbs += w.flags.herbcraft ? 2 : 1;
    return `Feverwort grows thick around the stones. (+${w.flags.herbcraft ? 2 : 1} herbs)`;
  },
};

export const STONES: Location = {
  id: 'stones',
  name: 'the Old Stones',
  kind: 'wilds',
  blurb: 'A ring of standing stones in a clearing, older than anyone can say. The grass inside the ring never quite grows.',
  exits: [{ to: 'whisperwood', days: 1 }],
  pos: { x: 44, y: 8 },
  food: 0,
  safety: 0,
  prosperity: 0,
  production: 0,
  tags: ['forage'],
};
