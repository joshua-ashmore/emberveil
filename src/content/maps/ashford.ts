// Ashford — a farming hamlet, grown fresh for every world by the town generator (src/engine/towngen.ts):
// the same houses and people every time, laid out differently. Lower-case letters are named spots.
// Run `npm run maps` to preview a seed.

import type { TownDef } from '../../engine/map.ts';
import { generateTown } from '../../engine/towngen.ts';

const cache = new Map<number, TownDef>();

export function ashfordTown(seed: number): TownDef {
  let t = cache.get(seed);
  if (t) return t;
  const rows = generateTown(seed ^ 0xa5f0, {
    W: 92,
    H: 34,
    fields: 3,
    gardens: 4,
    pond: true,
    buildings: [
      { marker: 'a', w: 11, h: 6 },
      { marker: 'b', w: 7, h: 4, near: 'square' },
      { marker: 'c', w: 8, h: 5, near: 'square' },
      { marker: 'd', w: 12, h: 6, near: 'edge' },
      { marker: 'e', w: 8, h: 5 },
      { marker: 'g', w: 7, h: 4 },
      { marker: 'j', w: 7, h: 4 },
      { marker: 'n', w: 7, h: 4 },
    ],
    exits: [
      { side: 'e', digit: '1' },
      { side: 'n', digit: '2' },
    ],
  });
  t = {
    id: 'ashford',
    rows,
    points: {
      a: "Bram's farmhouse",
      b: "Edda's cottage",
      c: "the healer's house",
      d: 'the old barn',
      e: "the shepherds' cottage",
      g: 'the end cottage',
      j: "the woodcutter's hut",
      n: 'the empty cottage',
      f: 'the fields',
      w: 'the well',
      m: 'the market stalls',
      y: 'the churchyard',
    },
    exits: { 1: 'millbrook', 2: 'whisperwood' },
    homes: { bram: 'a', tomas: 'a', edda: 'b', wren: 'c' },
    work: { farmer: 'f', farmhand: 'f', elder: 'w', healer: 'c', peddler: 'm', shepherd: 'f', labourer: 'f', woodcutter: 'j', weaver: 'e' },
    social: 'w',
    lodging: 'd',
    spawn: 'w',
    buildings: {
      a: "Bram's farmhouse",
      b: "Edda's cottage",
      c: "the healer's house",
      d: 'the old barn',
      e: "the shepherds' cottage",
      g: 'the end cottage',
      j: "the woodcutter's hut",
      n: 'the empty cottage',
    },
    kinds: { a: 'farmhouse', b: 'cottage', c: 'healer', d: 'barn', e: 'weaver', g: 'cottage', j: 'hunter', n: 'cottage' },
  };
  cache.set(seed, t);
  return t;
}
