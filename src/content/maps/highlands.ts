// The Greyfells: a second valley, over the pass south of Millbrook. Highmoor is a hard little mining town
// under the crags, and up in the crags lives a drake that takes their flocks and, lately, their people.
// The pass between the valleys is a road you can keep open — or leave to the brigands, and Highmoor
// starves of trade. All of it generated per world.

import { generateForest } from '../../engine/map.ts';
import type { DungeonDef, MonsterSpec, TownDef, WildDef } from '../../engine/map.ts';
import { generateTown } from '../../engine/towngen.ts';
import { Rng } from '../../engine/rng.ts';
import type { Location, WorldState } from '../../engine/types.ts';
import { clamp, news, record, remember, residents } from '../../engine/world.ts';
import { makeNpc } from '../names.ts';

// ---------- Highmoor ----------

const cache = new Map<number, TownDef>();

export function highmoorTown(seed: number): TownDef {
  let t = cache.get(seed);
  if (t) return t;
  const rows = generateTown(seed ^ 0x41e9, {
    W: 84,
    H: 32,
    gardens: 2,
    pond: true,
    spots: ['j'],
    buildings: [
      { marker: 'e', w: 12, h: 6, near: 'square' },
      { marker: 'h', w: 7, h: 4 },
      { marker: 'g', w: 8, h: 5, near: 'square' },
      { marker: 'k', w: 11, h: 6, near: 'edge' },
      { marker: 'a', w: 8, h: 4 },
      { marker: 'b', w: 7, h: 4 },
      { marker: 'c', w: 7, h: 4 },
      { marker: 'n', w: 7, h: 4 },
    ],
    exits: [
      { side: 'w', digit: '1' },
      { side: 'n', digit: '2' },
    ],
  });
  // Up here the town is ringed by bare rock and a few hardy pines, not forest.
  const rocky = rows.split('').map((c, i) => (c === 'T' && (i * 2654435761) % 5 !== 0 ? '^' : c)).join('');
  t = {
    id: 'highmoor',
    rows: rocky,
    points: {
      e: "the headman's longhouse",
      h: "the bonesetter's hut",
      g: 'the mine forge',
      k: 'the old barn',
      a: "the miners' row",
      b: "the shepherd's cottage",
      c: 'the stone cottage',
      n: 'the empty cottage',
      j: 'the mine head',
      w: 'the well',
      m: 'the ore stalls',
      y: 'the cairn yard',
    },
    exits: { 1: 'pass', 2: 'crag' },
    homes: {},
    work: { elder: 'w', healer: 'h', smith: 'g', miner: 'j', shepherd: 'y', peddler: 'm', labourer: 'm' },
    social: 'w',
    lodging: 'k',
    spawn: 'w',
    buildings: { e: "the headman's longhouse", h: "the bonesetter's hut", g: 'the mine forge', k: 'the old barn', a: "the miners' row", b: "the shepherd's cottage", c: 'the stone cottage', n: 'the empty cottage' },
    kinds: { e: 'longhouse', h: 'healer', g: 'forge', k: 'barn', a: 'cottage', b: 'cottage', c: 'cottage', n: 'cottage' },
  };
  cache.set(seed, t);
  return t;
}

// ---------- The Greyfell Pass ----------

export const pass: WildDef = {
  id: 'pass',
  sight: { day: 11, night: 5 },
  layout(seed) {
    const lay = generateForest(seed ^ 0x9a55, 60, 20, [
      { x: 0, y: 10, to: 'millbrook' },
      { x: 59, y: 9, to: 'highmoor' },
    ]);
    // Mostly bare rock up here; a few stunted pines.
    const g = lay.grid;
    for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === 'T' && (i * 2654435761) % 7 !== 0) g.cells[i] = '^';
    for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === '~') g.cells[i] = ' ';
    return lay;
  },
  populationKey: (w) => `day${w.day}`,
  populate(w, rng) {
    const brigands = Math.round((w.threats.pass ?? 0) / 22) + (rng.chance(0.4) ? 1 : 0);
    const monsters: MonsterSpec[] = Array.from({ length: brigands }, () => ({ name: 'a brigand', glyph: 'b', hp: 10, attack: 4, gold: rng.int(2, 7), flees: 0.3 }));
    if (rng.chance(0.4)) monsters.push({ name: 'a mountain wolf', glyph: 'w', hp: 9, attack: 4, gold: 0, flees: 0.4 });
    return { monsters };
  },
  onKill(w, m) {
    if (m.glyph === 'b') {
      w.threats.pass = clamp((w.threats.pass ?? 0) - 6);
      w.flags['stat:brigands'] = Number(w.flags['stat:brigands'] ?? 0) + 1;
      if ((w.threats.pass ?? 0) <= 5 && !w.flags.passCleared) {
        w.flags.passCleared = true;
        record(w, 'You cleared the brigands from the Greyfell Pass.');
        news(w, 'highmoor', 'Carts are coming over the pass again — they say the traveller ran the brigands off.');
        return ['That was the last of them. The pass is quiet.'];
      }
      return ['One fewer brigand on the road.'];
    }
    w.player.goods.pelt = (w.player.goods.pelt ?? 0) + 1;
    return ['You take its pelt.'];
  },
  onPickup() {
    return '';
  },
};

// ---------- The Drake's Crag ----------

const FOES: Array<Omit<MonsterSpec, 'hp' | 'attack' | 'gold'>> = [
  { name: 'a crag bat', glyph: 'v', flees: 0.5 },
  { name: 'a drakeling', glyph: 'd' },
  { name: 'a cinder hound', glyph: 'h' },
];

export const crag: DungeonDef = {
  id: 'crag',
  levels: 3,
  style: 'caves',
  exitTo: 'highmoor',
  monsters(w, level, rng) {
    if (w.flags.drakeSlain) return [];
    const out: MonsterSpec[] = [];
    const count = 2 + level + Math.floor((w.threats.drake ?? 0) / 35);
    for (let i = 0; i < count; i++) {
      const kind = FOES[Math.min(FOES.length - 1, level - 1 + (rng.chance(0.3) ? 1 : 0))];
      out.push({ ...kind, hp: 8 + level * 3, attack: 3 + level, gold: rng.int(2, 6) * level });
    }
    if (level === 3) out.push({ name: 'Cinderwing the drake', glyph: 'D', hp: 70, attack: 10, gold: 60, boss: true });
    return out;
  },
  onBossKilled(w) {
    w.flags.drakeSlain = true;
    w.threats.drake = 0;
    w.player.goods['drake-scale'] = 1;
    for (const r of residents(w, 'highmoor')) remember(w, r, { weight: 25, text: 'you slew Cinderwing, the drake of the crags', id: 'drake' });
    record(w, 'You climbed the Drake\'s Crag and slew Cinderwing, who had burned the flocks of Highmoor.');
    news(w, 'highmoor', 'Cinderwing is dead! The traveller came down from the crag with a scale as big as a shield.');
    news(w, 'millbrook', 'Word from over the pass: someone has killed the drake of the Greyfells.');
    return ['Cinderwing crashes down among its hoard, and is still. You pry loose a scale as big as a shield — no one will doubt you now.'];
  },
};

// ---------- Places, people and the drake ----------

const PLACES: Location[] = [
  {
    id: 'pass', name: 'the Greyfell Pass', kind: 'wilds',
    blurb: 'A stony road over the shoulder of the hills, between the valley and the Greyfells. Brigands like a narrow road.',
    exits: [{ to: 'millbrook', days: 1 }, { to: 'highmoor', days: 1 }],
    pos: { x: 76, y: 92 }, food: 0, safety: 0, prosperity: 0, production: 0, tags: [],
  },
  {
    id: 'highmoor', name: 'Highmoor', kind: 'village',
    blurb: 'A grey stone mining town huddled under the crags, its flocks thin and its people wary of the sky.',
    exits: [{ to: 'pass', days: 1 }, { to: 'crag', days: 1 }],
    pos: { x: 93, y: 77 }, food: 55, safety: 55, prosperity: 40, production: 8, tags: ['market', 'smithy', 'highlands'],
  },
  {
    id: 'crag', name: "the Drake's Crag", kind: 'dungeon',
    blurb: 'Scorched rock and a cave mouth high on the crag. Bones of sheep litter the scree below it.',
    exits: [{ to: 'highmoor', days: 1 }],
    pos: { x: 95, y: 58 }, food: 0, safety: 0, prosperity: 0, production: 0, tags: ['dungeon'],
  },
];

/** Add the Greyfells to a world (new, or an older save). */
export function addHighlands(w: WorldState) {
  if (w.locations.highmoor) return;
  for (const l of PLACES) w.locations[l.id] = structuredClone(l);
  const mb = w.locations.millbrook;
  if (mb && !mb.exits.some((e) => e.to === 'pass')) mb.exits.push({ to: 'pass', days: 1 });
  w.threats.drake ??= 15;
  w.threats.pass ??= 25;
  const rng = new Rng({ rngState: (w.seed ^ 0x416a) >>> 0 });
  const home = (id: string, pt: string) => (w.homes[id] = pt);
  const elder = makeNpc(w, rng, { role: 'elder', home: 'highmoor', age: rng.int(50, 66), traits: ['proud'] });
  home(elder.id, 'e');
  const healer = makeNpc(w, rng, { role: 'healer', home: 'highmoor', age: rng.int(30, 55) });
  home(healer.id, 'h');
  const smith = makeNpc(w, rng, { role: 'smith', home: 'highmoor', age: rng.int(28, 50), traits: ['brave'] });
  home(smith.id, 'g');
  const m1 = makeNpc(w, rng, { role: 'miner', home: 'highmoor', age: rng.int(22, 40) });
  const m2 = makeNpc(w, rng, { role: 'miner', home: 'highmoor', age: rng.int(22, 40) });
  m1.spouse = m2.id;
  m2.spouse = m1.id;
  m1.bonds[m2.id] = m2.bonds[m1.id] = 75;
  const kid = makeNpc(w, rng, { role: 'child', home: 'highmoor', age: 9, born: w.day - 45, kin: [m1.id, m2.id], traits: ['child'] });
  for (const n of [m1, m2, kid]) home(n.id, 'a');
  const shep = makeNpc(w, rng, { role: 'shepherd', home: 'highmoor', age: rng.int(20, 45) });
  home(shep.id, 'b');
  const miner = makeNpc(w, rng, { role: 'miner', home: 'highmoor', age: rng.int(40, 60), traits: ['desperate'] });
  home(miner.id, 'c');
  const folk = [elder, healer, smith, m1, m2, shep, miner];
  for (const a of folk) for (const b of folk) if (a !== b && a.bonds[b.id] === undefined) a.bonds[b.id] = rng.int(10, 40);
  news(w, 'highmoor', `The drake took three more ewes off the high pasture. ${shep.name} saw it go, black against the sun.`);
  news(w, 'millbrook', 'Carters coming over the pass from Highmoor say the brigands are bolder every month.');
}
