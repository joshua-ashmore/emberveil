// Thornwick — a lakeside village generated for each world: its layout from the town generator, its
// people from the name generator. Reached through the Whisperwood; the road south leads to the Ember Deep.

import { generateTown } from '../../engine/towngen.ts';
import type { TownDef } from '../../engine/map.ts';
import { Rng } from '../../engine/rng.ts';
import type { Location, WorldState } from '../../engine/types.ts';
import { makeNpc } from '../names.ts';
import { STONES } from './stones.ts';
import { addTownsfolk } from '../folk.ts';
import { addHighlands } from './highlands.ts';

const cache = new Map<number, TownDef>();

export function thornwickTown(seed: number): TownDef {
  let t = cache.get(seed);
  if (t) return t;
  const rows = generateTown(seed ^ 0x7e0a, {
    W: 92,
    H: 34,
    lake: true,
    fields: 2,
    gardens: 3,
    buildings: [
      { marker: 'e', w: 11, h: 5 },
      { marker: 'h', w: 7, h: 4 },
      { marker: 'a', w: 8, h: 4 },
      { marker: 'b', w: 7, h: 4 },
      { marker: 'c', w: 7, h: 4 },
      { marker: 'k', w: 9, h: 5 },
      { marker: 'd', w: 7, h: 4 },
      { marker: 'g', w: 7, h: 4 },
      { marker: 'n', w: 7, h: 4 },
    ],
    exits: [
      { side: 'e', digit: '1' },
      { side: 's', digit: '2' },
    ],
  });
  t = {
    id: 'thornwick',
    rows,
    points: {
      e: "the elder's longhouse",
      h: "the herbalist's hut",
      a: "the fishers' cottage",
      b: "the hunter's cottage",
      c: "the weaver's cottage",
      k: 'the smokehouse',
      d: "the netmakers' cottage",
      g: "the woodcutter's hut",
      n: 'the empty cottage',
      w: 'the well',
      m: 'the fish stalls',
      l: 'the lake shore',
      f: 'the reed fields',
      y: 'the churchyard',
    },
    exits: { 1: 'whisperwood', 2: 'emberdeep' },
    homes: {}, // Thornwick's people are generated; their homes live in the world (w.homes)
    work: { elder: 'w', healer: 'h', fisher: 'l', hunter: 'f', weaver: 'c', labourer: 'f', apprentice: 'k', peddler: 'm', netmaker: 'l', woodcutter: 'g' },
    social: 'k',
    lodging: 'k',
    spawn: 'w',
    buildings: { e: "the elder's longhouse", h: "the herbalist's hut", a: "the fishers' cottage", b: "the hunter's cottage", c: "the weaver's cottage", k: 'the smokehouse', d: "the netmakers' cottage", g: "the woodcutter's hut", n: 'the empty cottage' },
    kinds: { e: 'longhouse', h: 'healer', a: 'cottage', b: 'hunter', c: 'weaver', k: 'smokehouse', d: 'cottage', g: 'hunter', n: 'cottage' },
  };
  cache.set(seed, t);
  return t;
}

export const THORNWICK: Location = {
  id: 'thornwick',
  name: 'Thornwick',
  kind: 'village',
  blurb: 'A lakeside village of smokehouses and drying racks, where the Whisperwood thins to reed and water.',
  exits: [
    { to: 'whisperwood', days: 1 },
    { to: 'emberdeep', days: 1 },
  ],
  pos: { x: 14, y: 20 },
  food: 62,
  safety: 66,
  prosperity: 45,
  production: 10,
  tags: ['market'],
};

export const EMBER_DEEP: Location = {
  id: 'emberdeep',
  name: 'the Ember Deep',
  kind: 'dungeon',
  blurb: 'A cleft in the hillside above Thornwick. The rock is warm to the touch, and the air tastes of ash.',
  exits: [{ to: 'thornwick', days: 1 }],
  pos: { x: 5, y: 46 },
  food: 0,
  safety: 0,
  prosperity: 0,
  production: 0,
  tags: ['dungeon'],
};

/** Bring any world (new, or an older save) up to date: Thornwick, the Ember Deep, the Old Stones, the fence. */
export function upgradeWorld(w: WorldState) {
  // Saves from before torches: everyone starts with three.
  if (w.player.goods.torch === undefined && !w.player.torch) w.player.goods.torch = 3;
  addThornwick(w);
  addTownsfolk(w);
  addHighlands(w);
  if (!w.locations.stones) {
    w.locations.stones = structuredClone(STONES);
    const wood = w.locations.whisperwood;
    if (wood && !wood.exits.some((e) => e.to === 'stones')) wood.exits.push({ to: 'stones', days: 1 });
  }
  if (!Object.values(w.npcs).some((n) => n.role === 'fence')) {
    const rng = new Rng({ rngState: (w.seed ^ 0xfe7ce) >>> 0 });
    const fence = makeNpc(w, rng, { role: 'fence', home: 'hollow', age: rng.int(30, 55), traits: ['gossip'] });
    fence.name = `Sly ${fence.name}`;
    fence.status = ['bandit'];
  }
}

/** Add Thornwick, its people and the Ember Deep to a world (new, or an older save without them). */
export function addThornwick(w: WorldState) {
  if (w.locations.thornwick) return;
  w.locations.thornwick = structuredClone(THORNWICK);
  w.locations.emberdeep = structuredClone(EMBER_DEEP);
  const wood = w.locations.whisperwood;
  if (wood && !wood.exits.some((e) => e.to === 'thornwick')) wood.exits.push({ to: 'thornwick', days: 1 });

  const rng = new Rng({ rngState: (w.seed ^ 0x7417) >>> 0 });
  const home = (id: string, pt: string) => (w.homes[id] = pt);
  const elder = makeNpc(w, rng, { role: 'elder', home: 'thornwick', age: rng.int(55, 70) });
  home(elder.id, 'e');
  const healer = makeNpc(w, rng, { role: 'healer', home: 'thornwick', age: rng.int(24, 48) });
  home(healer.id, 'h');
  const f1 = makeNpc(w, rng, { role: 'fisher', home: 'thornwick', age: rng.int(26, 40) });
  const f2 = makeNpc(w, rng, { role: 'fisher', home: 'thornwick', age: rng.int(26, 40) });
  f1.spouse = f2.id;
  f2.spouse = f1.id;
  f1.bonds[f2.id] = 75;
  f2.bonds[f1.id] = 75;
  const child = makeNpc(w, rng, { role: 'child', home: 'thornwick', age: 8, born: w.day - 8 * 5, kin: [f1.id, f2.id], traits: ['child'] });
  for (const id of [f1.id, f2.id, child.id]) home(id, 'a');
  const hunter = makeNpc(w, rng, { role: 'hunter', home: 'thornwick', age: rng.int(20, 40) });
  home(hunter.id, 'b');
  const weaver = makeNpc(w, rng, { role: 'weaver', home: 'thornwick', age: rng.int(25, 60) });
  home(weaver.id, 'c');
  const folk = [elder, healer, f1, f2, hunter, weaver];
  for (const a of folk) for (const b of folk) if (a !== b && a.bonds[b.id] === undefined) a.bonds[b.id] = rng.int(10, 45);
}
