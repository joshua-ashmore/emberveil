// All world state is plain JSON-serialisable data. No classes, no functions.
// This is what makes save/load trivial and lets the engine run anywhere (Node, browser, worker).

export type LocationKind = 'village' | 'wilds' | 'dungeon' | 'camp';

export interface Exit {
  to: string;
  days: number;
}

export interface Location {
  id: string;
  name: string;
  kind: LocationKind;
  blurb: string;
  exits: Exit[];
  food: number; // 0-100 village stores
  safety: number; // 0-100
  prosperity: number; // 0-100
  production: number; // food grown per day (before safety modifier)
  tags: string[]; // e.g. 'market', 'smithy', 'inn', 'hunt', 'forage'
  pos?: { x: number; y: number }; // on the world map, 0..100 each way
}

/** Something an NPC remembers about the player. Weight is how it shifted their opinion. */
export interface Memory {
  id: string; // stable id so gossip doesn't duplicate the same story
  day: number;
  weight: number;
  text: string; // phrased as "you did X", so it reads as "I remember that ..." or "Bram says ..."
  source?: string; // npc id who told them; absent = witnessed first-hand
}

/** A need an NPC has voiced. Resolved by the player, or it expires with consequences. */
export interface Request {
  kind: string;
  issued: number;
  deadline: number;
  target?: string; // e.g. the sick npc for a herbs request
  progress: number;
  known: boolean; // player has heard about it
  noticed: boolean; // player has been nudged about it
  accepted?: boolean; // player gave their word — breaking it costs more
  approached?: boolean; // they've come up to you about it
}

/** How someone looks (indexes into the palettes in game/looks.ts). */
export interface Look {
  skin: number;
  hair: string; // short, long, bun, braid, curly, bald, tied, shaggy
  hairColour: number;
  build: 'slim' | 'broad' | 'child';
  top: number;
  bottom: number;
  beard?: boolean;
}

export interface NPC {
  id: string;
  name: string;
  role: string;
  home: string;
  location: string;
  alive: boolean;
  traits: string[]; // 'proud', 'kind', 'gossip', 'desperate', 'brave', 'traveller'
  status: string[]; // 'sick', 'injured', 'displaced', 'bandit', 'leader'
  opinion: number; // of the player, -100..100
  mood: number; // 0..100
  memories: Memory[];
  bonds: Record<string, number>; // npc id -> -100..100 (hatred .. love). Drifts daily.
  age: number;
  born?: number; // day of birth, for those born during the game
  kin: string[]; // blood family — never courted, always close
  knows?: number[]; // news ids this person has heard, and can pass on
  fighter?: { hp: number; maxHp: number; attack: number }; // for companions, who fight beside you
  spouse?: string; // kept after death, so the widowed remember
  request?: Request;
  sickSince?: number;
  diedOn?: number;
  causeOfDeath?: string;
  look?: Look; // how they look (generated from their id and family if absent)
}

export interface Player {
  location: string;
  hp: number;
  maxHp: number;
  attack: number;
  gold: number;
  food: number;
  herbs: number;
  items: string[];
  pos?: { loc: string; x: number; y: number }; // where you stand on the local map
  met: string[]; // npc ids you've spoken with
  goods: Record<string, number>; // pelts, parcels, heirlooms, ember shards…
  bag: Item[]; // gear you're carrying
  gear: { weapon?: Item; armor?: Item; trinket?: Item }; // gear you're wearing (bonuses already in your stats)
  home?: string; // a village where you've settled
  titles: string[]; // what people have come to call you
  bounty?: Record<string, number>; // fines owed, by village
  /** How practised you are at each skill (experience points; see game/skills.ts). */
  skills?: Record<string, number>;
  /** Actions you've learned beyond the ones everyone knows. */
  known?: string[];
  /** Ways you've already approached someone today (charm, flatter…), as "npc:way" → day. */
  approached?: Record<string, number>;
  /** In with the fence: rank, jobs done, and the job in hand (see game/guild.ts). */
  guild?: { rank: number; done: number; joined: number; contract?: { kind: 'purses' | 'burgle' | 'spy' | 'silence' | 'knife'; loc: string; target?: string; house?: string; need: number; done: number; due: number; reward: number; failed?: boolean } };
  /** Crouched and moving softly. */
  sneaking?: boolean;
  /** A torch in your hand: lit or not, and how many minutes it has left. Spares are goods.torch. */
  torch?: { lit: boolean; left: number };
  /** What each person has already told you, by topic key — so they don't say it twice. */
  told?: Record<string, string[]>;
  /** Your trade, if someone's taken you on (see game/careers.ts). */
  career?: {
    trade: string; employer: string; loc: string; rank: number; shifts: number; standing: number; lastShift: number; hired: number; missed: number;
    /** A big job your master has given you, and how it's going. */
    quest?: { kind: 'shifts' | 'food' | 'hollow'; title: string; need: number; done: number; due: number; reward: number; start?: number };
    lastQuest?: number;
    /** Someone learning the trade from you, once you're a master. */
    apprentice?: string;
    taught?: number;
  };
  thief?: number; // lockpicking and pickpocketing skill, grows with practice
  outlaw?: number; // standing among the outlaws: crimes and mercies raise it, killing bandits lowers it
  companion?: string; // npc id of whoever is travelling with you
  spouse?: string; // whom you married
  name?: string; // what you call yourself
  look?: Look; // how you look, chosen at the start
  inside?: string; // the building (town spot) you're inside, if any
  visited?: string[]; // places you've been
  stash?: Record<string, { gold: number; items: Item[]; food?: number }>; // kept safe in your house, by town
}

/** A piece of gear: generated, with a tile from the 1-bit pack and a value in gold. */
export interface Item {
  id: string;
  name: string;
  kind: 'weapon' | 'armor' | 'trinket' | 'potion';
  tile: number;
  attack?: number;
  hp?: number;
  heal?: number;
  value: number;
}

/** What a map remembers between visits: explored tiles, the slain, the current dungeon level. */
export interface MapMemory {
  seen?: string;
  killed?: string[]; // also gathered pickups ("pick:3")
  level?: number;
  key?: string; // population key the killed list belongs to (wild places)
  lamps?: string; // towns: the street lamps lit, as cell indices
  lampsAt?: number; // when they were last looked at (world minutes)
  ash?: Record<string, number>; // towns: cells where something burned, and the day
  scorched?: Record<string, number>; // towns: field cells burned black, and the day
  found?: number[]; // things found hidden in or behind props, by cell
  bodies?: Array<{ x: number; y: number; name: string; until: number; skinned?: boolean; butchered?: boolean }>; // beasts where they fell
}

export interface NewsItem {
  id?: number; // so people can know (and pass on) a particular piece of news
  day: number;
  location: string;
  text: string;
  heard: boolean;
}

/** A rumour of something to be found out in the wilds. */
export interface Lead {
  id: number;
  kind: 'cache' | 'beast' | 'lost' | 'hermit' | 'deserter';
  loc: string; // where it is
  town: string; // where the talk started
  news: number; // the news item that tells of it
  npc?: string; // who's lost, or who the hermit is
  day: number;
  known?: boolean;
  done?: boolean;
}

export interface Romance {
  a: string;
  b: string;
  stage: 'courting' | 'betrothed';
  since: number;
  weddingDay?: number;
  feast?: boolean; // the player helped fill the table
}

export interface Feud {
  a: string;
  b: string;
  cause: string; // reads after "Not after ..."
  since: number;
  heat: number; // 0..100 — cools apart, flares together
  lastMediated?: number;
}

/** A choice the player must make before doing anything else. */
export interface Pending {
  kind: string;
  npc?: string;
  prompt: string;
}

export interface WorldState {
  version: number;
  seed: number;
  day: number;
  minute: number; // minutes since midnight; walking the map moves the clock, a full day runs the simulation
  weather: string; // 'clear' | 'rain' | 'storm' | 'snow' | 'fog'
  rngState: number;
  player: Player;
  locations: Record<string, Location>;
  npcs: Record<string, NPC>;
  threats: Record<string, number>; // 'bandits', 'barrow', ... 0..100
  flags: Record<string, number | string | boolean>;
  news: NewsItem[];
  newsSeq?: number;
  romances: Romance[];
  feuds: Feud[];
  cooldowns: Record<string, number>; // "ruleId:subjectId" -> first day it may fire again
  maps: Record<string, MapMemory>;
  graves: Array<{ npc: string; loc: string; day: number }>;
  homes: Record<string, string>; // npc id -> town spot, for people who moved in during the game
  nextId: number; // for naming new people and items
  chronicle: Array<{ day: number; text: string }>; // the things you did that history will remember
  ended?: { day: number; reason: 'retired' | 'sealed' | 'burned'; text: string };
  pending?: Pending;
  leads?: Lead[];
}
