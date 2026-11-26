// Millbrook — a market town on the river, grown fresh for every world by the town generator
// (src/engine/towngen.ts): the river, its bridges, the mill beside it, the inn, the forge, the chapel.

import type { TownDef } from '../../engine/map.ts';
import { generateTown } from '../../engine/towngen.ts';

const cache = new Map<number, TownDef>();

export function millbrookTown(seed: number): TownDef {
  let t = cache.get(seed);
  if (t) return t;
  const rows = generateTown(seed ^ 0x3b11, {
    W: 100,
    H: 36,
    river: 'p',
    gardens: 3,
    spots: ['s'],
    buildings: [
      { marker: 'i', w: 12, h: 6, inner: ['k'], near: 'square' },
      { marker: 'g', w: 8, h: 5, near: 'square' },
      { marker: 'h', w: 9, h: 6, near: 'edge' },
      { marker: 'r', w: 10, h: 5, near: 'square' },
      { marker: 'q', w: 8, h: 5 },
      { marker: 'l', w: 8, h: 5, near: 'river' },
      { marker: 'a', w: 8, h: 4 },
      { marker: 'b', w: 7, h: 4 },
      { marker: 'c', w: 7, h: 4 },
      { marker: 'd', w: 7, h: 4, near: 'river' },
      { marker: 'e', w: 7, h: 4 },
      { marker: 'n', w: 8, h: 4 },
    ],
    exits: [
      { side: 'w', digit: '1' },
      { side: 'n', digit: '2' },
      { side: 'e', digit: '3' },
      { side: 's', digit: '4' },
    ],
  });
  t = {
    id: 'millbrook',
    rows,
    points: {
      i: 'the Drowned Lantern inn',
      k: 'the inn counter',
      g: "Osric's forge",
      m: 'the market',
      h: 'the chapel',
      r: "the reeve's hall",
      q: 'the guardhouse',
      l: 'the mill',
      p: 'the bridge watch',
      s: 'the green',
      y: 'the churchyard',
      a: "the baker's house",
      b: "the carter's house",
      c: 'the guard cottage',
      d: "the miller's house",
      e: 'the river cottage',
      n: 'the empty townhouse',
      w: 'the well',
    },
    exits: { 1: 'ashford', 2: 'whisperwood', 3: 'barrow', 4: 'pass' },
    homes: { marta: 'i', osric: 'i', corin: 'i', ilse: 'h', pell: 'h', aldous: 'r', hale: 'q' },
    work: {
      elder: 'r', captain: 'p', innkeeper: 'k', smith: 'g', priest: 'h', urchin: 'm', peddler: 'm',
      baker: 'm', carter: 'm', guard: 'p', miller: 'l', fisher: 'l', apprentice: 'g', labourer: 'l',
    },
    social: 'i',
    lodging: 'i',
    spawn: 's',
    buildings: {
      i: 'the Drowned Lantern inn',
      g: "Osric's forge",
      h: 'the chapel',
      r: "the reeve's hall",
      q: 'the guardhouse',
      l: 'the mill',
      a: "the baker's house",
      b: "the carter's house",
      c: 'the guard cottage',
      d: "the miller's house",
      e: 'the river cottage',
      n: 'the empty townhouse',
    },
    kinds: { i: 'inn', g: 'forge', h: 'chapel', r: 'hall', q: 'guardhouse', l: 'mill', a: 'cottage', b: 'cottage', c: 'cottage', d: 'cottage', e: 'cottage', n: 'cottage' },
  };
  cache.set(seed, t);
  return t;
}
