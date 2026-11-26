// The starting world. Pure data — later this could live in JSON files or a level editor.

import type { Location, NPC, WorldState } from '../engine/types.ts';
import { giveRequest, learn, news } from '../engine/world.ts';
import { upgradeWorld } from './maps/thornwick.ts';

type LocSeed = Omit<Location, 'food' | 'safety' | 'prosperity' | 'production'> &
  Partial<Pick<Location, 'food' | 'safety' | 'prosperity' | 'production'>>;

const LOCATIONS: LocSeed[] = [
  {
    id: 'ashford',
    name: 'Ashford',
    kind: 'village',
    blurb: 'A farming hamlet of thatched roofs and wheat fields, hemmed in by the dark edge of the Whisperwood.',
    exits: [
      { to: 'millbrook', days: 2 },
      { to: 'whisperwood', days: 1 },
    ],
    pos: { x: 18, y: 72 },
    food: 70,
    safety: 70,
    prosperity: 45,
    production: 10,
    tags: ['market', 'farming'],
  },
  {
    id: 'millbrook',
    name: 'Millbrook',
    kind: 'village',
    blurb: 'A market town strung along a river, its great waterwheel creaking day and night.',
    exits: [
      { to: 'ashford', days: 2 },
      { to: 'whisperwood', days: 1 },
      { to: 'barrow', days: 1 },
    ],
    pos: { x: 62, y: 74 },
    food: 55,
    safety: 70,
    prosperity: 60,
    production: 10,
    tags: ['market', 'smithy', 'inn'],
  },
  {
    id: 'whisperwood',
    name: 'the Whisperwood',
    kind: 'wilds',
    blurb: 'Old trees lean close overhead. Wolf tracks cross the paths, and pale herbs grow in the hollows.',
    exits: [
      { to: 'ashford', days: 1 },
      { to: 'millbrook', days: 1 },
      { to: 'hollow', days: 1 },
    ],
    pos: { x: 40, y: 40 },
    tags: ['hunt', 'forage'],
  },
  {
    id: 'hollow',
    name: 'the Hollow',
    kind: 'camp',
    blurb: 'A ravine of patched tents and smoking cookfires. Whoever runs the bandits sleeps here.',
    exits: [{ to: 'whisperwood', days: 1 }],
    pos: { x: 70, y: 14 },
    tags: ['camp'],
  },
  {
    id: 'barrow',
    name: 'the Old Barrow',
    kind: 'dungeon',
    blurb: 'A grass-grown mound with a black stone doorway. Cold air breathes out of it, smelling of earth and old iron.',
    exits: [{ to: 'millbrook', days: 1 }],
    pos: { x: 84, y: 50 },
    tags: ['dungeon'],
  },
];

type NpcSeed = Pick<NPC, 'id' | 'name' | 'age' | 'role' | 'home' | 'traits' | 'bonds'> & {
  opinion?: number;
  kin?: string[];
  spouse?: string;
};

const NPCS: NpcSeed[] = [
  // Ashford
  { id: 'bram', age: 45, name: 'Bram', role: 'farmer', home: 'ashford', traits: ['proud'], bonds: { tomas: 80, edda: 40 }, kin: ['tomas'] },
  { id: 'tomas', age: 19, name: 'Tomas', role: 'farmhand', home: 'ashford', traits: ['desperate', 'brave'], bonds: { bram: 80, wren: 30 }, kin: ['bram'] },
  { id: 'edda', age: 68, name: 'Old Edda', role: 'elder', home: 'ashford', traits: ['kind'], bonds: { bram: 40, wren: 50 } },
  { id: 'wren', age: 30, name: 'Wren', role: 'healer', home: 'ashford', traits: ['kind', 'gossip'], bonds: { edda: 50, tomas: 30 } },
  // Millbrook
  { id: 'aldous', age: 60, name: 'Reeve Aldous', role: 'elder', home: 'millbrook', traits: ['proud'], bonds: { hale: 40, marta: 30 } },
  { id: 'hale', age: 40, name: 'Captain Hale', role: 'captain', home: 'millbrook', traits: ['proud', 'brave'], bonds: { ilse: 40, aldous: 40 } },
  { id: 'marta', age: 38, name: 'Marta', role: 'innkeeper', home: 'millbrook', traits: ['gossip'], bonds: { osric: 75, pell: 30, corin: 40 }, spouse: 'osric' },
  { id: 'osric', age: 41, name: 'Osric', role: 'smith', home: 'millbrook', traits: [], bonds: { marta: 75 }, spouse: 'marta' },
  { id: 'ilse', age: 34, name: 'Sister Ilse', role: 'priest', home: 'millbrook', traits: ['kind'], bonds: { hale: 40, pell: 50 } },
  { id: 'pell', age: 12, name: 'Pell', role: 'urchin', home: 'millbrook', traits: ['desperate', 'child'], bonds: { ilse: 50, marta: 30 } },
  // On the road
  { id: 'corin', age: 28, name: 'Corin', role: 'peddler', home: 'millbrook', traits: ['gossip', 'traveller'], bonds: { marta: 40 } },
];

export function createWorld(seed: number): WorldState {
  const locations: WorldState['locations'] = {};
  for (const l of LOCATIONS) {
    locations[l.id] = { food: 0, safety: 0, prosperity: 0, production: 0, ...structuredClone(l) };
  }
  const npcs: WorldState['npcs'] = {};
  for (const n of NPCS) {
    npcs[n.id] = {
      ...structuredClone(n),
      kin: [...(n.kin ?? [])],
      location: n.home,
      alive: true,
      status: [],
      opinion: n.opinion ?? 0,
      mood: 60,
      memories: [],
    };
  }

  const w: WorldState = {
    version: 2,
    seed,
    day: 1,
    minute: 8 * 60,
    weather: 'clear',
    rngState: seed >>> 0,
    player: { location: 'ashford', hp: 30, maxHp: 30, attack: 4, gold: 20, food: 0, herbs: 0, items: [], met: [], goods: { torch: 3 }, bag: [], gear: {}, titles: [] },
    locations,
    npcs,
    threats: { bandits: 18, barrow: 10, veil: 5 },
    flags: {},
    news: [],
    romances: [],
    feuds: [],
    cooldowns: {},
    maps: {},
    graves: [],
    homes: {},
    nextId: 1000,
    chronicle: [],
  };

  // An opening hook. Nothing forces the player to take it — but the world will notice if they don't.
  upgradeWorld(w);
  // Each village is already talking about something on the first morning. The peddler knows it all.
  const talk = [
    news(w, 'ashford', "Wolves have been taking sheep from Bram's flock, bold as you like."),
    news(w, 'millbrook', 'Lights were seen moving at the Old Barrow after dark. Sister Ilse has been praying more than usual.'),
    news(w, 'thornwick', 'The hill above Thornwick has been warm to the touch since spring. The children dare each other to touch it.'),
  ];
  for (const id of talk) learn(npcs.corin, id);
  w.news[0].heard = true; // Bram tells you himself
  giveRequest(w, npcs.bram, 'wolves', 6);
  w.cooldowns['wolves:bram'] = 40;
  return w;
}
