// The walkable view of a location: a hand-drawn town, a generated dungeon level, or a generated wild place.
// Player-facing but UI-agnostic — a renderer asks for ground(), drawables(), barks and ambient() sources;
// input calls move() / wait() / interact() / walkStep().
// Walking moves the clock a minute per step; the daily simulation runs when midnight passes.

import { barkFor, chatterTopic } from '../content/barks.ts';
import { applyRaid } from '../content/rules/threats.ts';
import { applyScorch } from '../content/rules/veil.ts';
import { makeItem } from '../content/items.ts';
import type { DungeonDef, MonsterSpec, PickupKind, Point, TownDef, WildDef, WildLayout } from '../engine/map.ts';
import { DIRS, Grid, PASSABLE, buildingRegion, distanceField, fieldOfView, generateCaves, generateLevel, parseTown } from '../engine/map.ts';
import { Rng } from '../engine/rng.ts';
import type { NPC } from '../engine/types.ts';
import { clamp, feudsOf, is, kill, learn, living, news, npcsAt, otherSide, partnerIn, record, remember, residents, romanceOf } from '../engine/world.ts';
import { defeat } from './combat.ts';
import { arrivalLine, companionOf, companionSays, dismiss } from './companion.ts';
import { commitCrime, fineHere, lawOf, witnesses } from './crime.ts';
import { foodPrice } from './commands.ts';
import { feelingWord } from './conversation.ts';
import { gain } from './gear.ts';
import type { ShopKind } from './conversation.ts';
import type { Game } from './game.ts';
import { openShop } from './shop.ts';

export type Tone = 'ink' | 'mid' | 'faint' | 'bold' | 'dim' | 'ember';
export interface Cell {
  ch: string;
  tone: Tone;
}

type Spec = MonsterSpec & { npc?: string; raider?: boolean };

export interface Actor {
  id: string;
  kind: 'npc' | 'monster';
  x: number;
  y: number;
  glyph: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
  gold: number;
  boss?: boolean;
  awake?: boolean;
  fled?: boolean;
  spec?: Spec;
  goal?: Point; // raiders: what they're after
  carrying?: boolean; // raiders: running off with loot
  ally?: boolean; // your companion
  citizen?: boolean; // a townsperson you've turned on: they can beg for mercy
  yielded?: boolean;
}

/** Animals and birds: not people, not enemies — just life. They never block you. */
export interface Critter {
  kind: 'chicken' | 'dog' | 'cat' | 'crow' | 'bird' | 'rat';
  ch: string;
  x: number;
  y: number;
  home: Point;
}

/** Something the front-end should show next: a conversation or a shop. */
export type Opening = { talk: string } | { shop: ShopKind };
/** A floating number or word over the map, for one turn. */
export interface Effect {
  x: number;
  y: number;
  text: string;
  kind: 'hit' | 'hurt' | 'heal';
}
export interface Drawable {
  id: string;
  x: number;
  y: number;
  ch: string;
  tone: Tone;
  kind: 'player' | 'npc' | 'monster' | 'critter' | 'pickup';
}
export interface Ambient {
  smoke: Point[];
  sparks: Point[];
  embers: Point[];
  lights: Array<Point & { r: number }>;
}

const NIGHT_SIGHT = 7;
const DUNGEON_SIGHT = 6;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const hash = (x: number, y: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
/** "Captain Hale" -> H, "Old Edda" -> E. */
const initial = (n: NPC) => n.name.split(' ').pop()![0].toUpperCase();
const NEIGHBOURS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const manhattan = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// Double-line walls, chosen by which neighbours are also wall: N=1 E=2 S=4 W=8.
const WALLS = ['■', '║', '═', '╚', '║', '║', '╔', '╠', '═', '╝', '═', '╩', '╗', '╣', '╦', '╬'];

const bar = (hp: number, max: number, width = 6) => {
  const full = Math.max(0, Math.round((hp / max) * width));
  return '▰'.repeat(full) + '▱'.repeat(width - full);
};

const WORK: Record<string, string> = {
  farmer: 'working the fields', farmhand: 'working the fields', elder: 'hearing folk out by the well', healer: 'grinding herbs',
  captain: 'keeping watch', innkeeper: 'minding the counter', smith: 'at the anvil', priest: 'at prayer', urchin: 'hanging about the market',
  peddler: 'hawking wares', fisher: 'fishing from the shore', hunter: 'setting snares', weaver: 'at the loom', labourer: 'hauling and mending',
  apprentice: 'running errands for the smokehouse',
};

const CRITTER_NAMES: Record<Critter['kind'], string> = {
  chicken: 'A chicken, pecking at nothing.',
  dog: 'A scruffy dog. It seems to like you.',
  cat: 'The inn cat, judging you.',
  crow: 'A crow. They gather where the crops fail.',
  bird: 'A small brown bird.',
  rat: 'A rat, fat on something you would rather not think about.',
};

export class Scene {
  g: Game;
  loc: string;
  kind: 'town' | 'dungeon' | 'wild' = 'town';
  grid: Grid;
  points: Record<string, Point> = {};
  exits: Array<Point & { to: string }> = [];
  actors: Actor[] = [];
  critters: Critter[] = [];
  pickups: Array<Point & { id: string; kind: PickupKind; owner?: string; locked?: boolean }> = [];
  px = 0;
  py = 0;
  visible: Uint8Array;
  seen: Uint8Array;
  level = 1;
  prompt?: { to?: string; pick?: Point & { what: 'door' | 'chest' | 'box' } };
  /** Set by an action; the front-end opens it and clears it. */
  opening?: Opening;
  /** What happened this turn, for animation. */
  effects: Effect[] = [];
  /** Sounds worth playing this turn: 'hit', 'hurt', 'bell', 'step'. */
  sounds: string[] = [];
  /** Lines people are saying right now, by actor id. */
  barks = new Map<string, { text: string; until: number }>();
  /** Pairs murmuring together: actor id -> what about. */
  chatter = new Map<string, { with: string; topic: string; line: string; newsId?: number; until: number; overheard?: boolean; cult?: boolean }>();
  turnNo = 0;
  private town?: TownDef;
  private dungeon?: DungeonDef;
  private wild?: WildDef;
  private layout?: WildLayout;
  private popKey = '';
  private buildings: Record<string, Set<number>> = {};
  private chimneys: Record<string, Point> = {};
  private churchyard: Point[] = [];
  private up?: Point;
  private down?: Point;
  private rooms: Array<{ x: number; y: number; w: number; h: number }> = [];
  private syncedDay = -1;
  private unlocked = new Set<string>(); // doors you've picked tonight
  private doorOf = new Map<number, string>(); // door cell -> building spot
  private panicUntil = -1; // after violence, folk run for home
  private lawCame = false;
  private lastBark = new Map<string, number>();
  private belled = '';
  private raid?: { day: number; total: number; looted: number; killed: number; kind: 'bandits' | 'wights' };
  private feudScene?: { a: string; b: string; until: number };

  static supports(g: Game, loc: string): boolean {
    return !!(g.content.townFor(g.w, loc) || g.content.dungeons[loc] || g.content.wilds[loc]);
  }

  constructor(g: Game, from?: string) {
    this.g = g;
    const w = g.w;
    this.loc = w.player.location;
    this.town = g.content.townFor(w, this.loc);
    this.dungeon = g.content.dungeons[this.loc];
    this.wild = g.content.wilds[this.loc];
    const saved = w.player.pos?.loc === this.loc ? w.player.pos : undefined;
    this.grid = Grid.filled(1, 1, ' ');
    this.visible = new Uint8Array(1);
    this.seen = new Uint8Array(1);

    if (this.town) {
      const parsed = parseTown(this.town);
      this.grid = parsed.grid;
      this.points = parsed.points;
      this.exits = parsed.exits;
      for (const pt of Object.keys(this.town.buildings)) {
        if (!this.points[pt]) continue;
        const cells = buildingRegion(this.grid, this.points[pt]);
        this.buildings[pt] = cells;
        // The chimney: the middle of the building's top wall.
        const ys = [...cells].map((i) => Math.floor(i / this.grid.w));
        const top = Math.min(...ys);
        const xs = [...cells].filter((i) => Math.floor(i / this.grid.w) === top).map((i) => i % this.grid.w);
        this.chimneys[pt] = { x: Math.round((Math.min(...xs) + Math.max(...xs)) / 2), y: top };
      }
      if (this.points.y) this.churchyard = this.enclosure(this.points.y);
      for (const [pt, cells] of Object.entries(this.buildings)) for (const i of cells) if (this.grid.cells[i] === '+') this.doorOf.set(i, pt);
      const n = this.grid.w * this.grid.h;
      this.visible = new Uint8Array(n);
      this.seen = new Uint8Array(n).fill(1); // you know your way around a town
      this.placePlayer(saved, from, this.points[this.town.spawn]);
      this.syncPeople(true);
      this.placeStrongboxes();
    } else if (this.wild) {
      this.kind = 'wild';
      this.layout = this.wild.layout(w.seed);
      this.grid = this.layout.grid;
      this.exits = this.layout.exits;
      this.loadSeen();
      this.placePlayer(saved, from, this.layout.spawn);
      this.populate();
    } else {
      this.kind = 'dungeon';
      const mem = (w.maps[this.loc] ??= {});
      this.enterLevel(saved ? (mem.level ?? 1) : 1, 'down', saved);
    }
    this.spawnCritters();
    this.addCompanion(true);
    this.updateView();
  }

  // ---------- Your companion ----------

  private addCompanion(arriving: boolean) {
    const c = companionOf(this.g);
    if (!c || this.actors.some((a) => a.id === c.id)) return;
    c.location = this.loc;
    const p = this.nearestFree({ x: this.px, y: this.py }, true);
    this.actors.push({ id: c.id, kind: 'npc', glyph: initial(c), name: c.name, x: p.x, y: p.y, hp: 1, maxHp: 1, attack: 0, gold: 0, ally: true });
    if (arriving && arrivalLine(this.loc) && this.g.rng.chance(0.7)) companionSays(this.g, this, arrivalLine(this.loc));
  }

  private get allyActor() {
    return this.actors.find((a) => a.ally);
  }

  /** Your companion strikes whatever's next to them, or keeps up with you. */
  private companionAct() {
    const a = this.allyActor;
    const c = companionOf(this.g);
    if (!a || !c?.fighter) return;
    const foe = this.hostiles.find((m) => manhattan(m, a) === 1);
    if (foe) {
      const dmg = Math.max(1, this.g.rng.int(c.fighter.attack - 1, c.fighter.attack + 1));
      foe.hp -= dmg;
      foe.awake = true;
      if (foe.citizen && !foe.yielded && foe.hp <= foe.maxHp * 0.25) foe.hp = Math.max(1, foe.hp);
      this.effects.push({ x: foe.x, y: foe.y, text: `−${dmg}`, kind: 'hit' });
      this.g.say(`${c.name} strikes ${foe.name}. (${dmg})`);
      if (foe.hp <= 0 || (foe.citizen && foe.hp <= foe.maxHp * 0.25)) this.defeated(foe);
      return;
    }
    if (manhattan(a, { x: this.px, y: this.py }) <= 1) return;
    const field = distanceField(this.grid, { x: this.px, y: this.py }, (x, y) => this.passable(x, y));
    const d = field[this.grid.idx(a.x, a.y)];
    const next = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => field[this.grid.idx(p.x, p.y)] === d - 1 && this.free(p.x, p.y));
    if (next) Object.assign(a, next);
    else if (d < 0 || d > 6) Object.assign(a, this.nearestFree({ x: this.px, y: this.py }, true)); // catches up
  }

  /** A foe hits your companion instead of you. Returns true if they took the blow. */
  private hitAlly(m: Actor): boolean {
    const a = this.allyActor;
    const c = companionOf(this.g);
    if (!a || !c?.fighter || manhattan(m, a) !== 1) return false;
    const hit = this.g.rng.int(Math.ceil(m.attack / 2), m.attack);
    c.fighter.hp -= hit;
    this.effects.push({ x: a.x, y: a.y, text: `−${hit}`, kind: 'hurt' });
    this.g.say(`${cap(m.name)} hits ${c.name}. (${hit})`);
    if (c.fighter.hp <= c.fighter.maxHp * 0.3 && c.fighter.hp > 0 && this.g.rng.chance(0.5)) companionSays(this.g, this, '"I can\'t take much more of this!"');
    if (c.fighter.hp <= 0) {
      this.actors = this.actors.filter((x) => x !== a);
      delete this.g.w.player.companion;
      kill(this.g.w, c, 'fell fighting beside you');
      record(this.g.w, `${c.name} fell fighting beside you.`);
      news(this.g.w, c.home, `${c.name} fell in a fight, travelling with the traveller. They will be buried at home.`);
      this.g.say(`${c.name} falls, and doesn't get up.`);
    }
    return true;
  }

  // ---------- Locks, strongboxes, light fingers ----------

  /** Doors are locked at night on homes, the forge and the hall — not the inn, not the chapel. */
  isLocked(x: number, y: number): boolean {
    if (this.kind !== 'town' || !(this.hour >= 22 || this.hour < 6)) return false;
    const pt = this.doorOf.get(this.grid.idx(x, y));
    if (!pt || pt === 'i' || pt === 'h' || this.unlocked.has(`${x},${y}`) || this.burned(pt)) return false;
    const lived = living(this.g.w).some((n) => n.home === this.loc && this.homeOf(n) === pt);
    return lived || pt === 'g' || pt === 'r';
  }

  /** Every lived-in home keeps a locked strongbox. It refills by the week. */
  private placeStrongboxes() {
    const w = this.g.w;
    const week = Math.floor(w.day / 7);
    for (const pt of Object.keys(this.buildings)) {
      if (this.burned(pt) || pt === 'i' || pt === 'h') continue;
      const lived = living(w).some((n) => n.home === this.loc && this.homeOf(n) === pt);
      if (!lived || w.flags[`box:${this.loc}:${pt}`] === week) continue;
      const at = this.points[pt];
      if (at) this.pickups.push({ ...at, id: `box:${this.loc}:${pt}`, kind: 'box', owner: pt, locked: true });
    }
  }

  private offerPick(t: Point & { what: 'door' | 'chest' | 'box' }) {
    this.prompt = { pick: t };
    const n = this.g.w.player.goods.lockpick ?? 0;
    this.g.say(n ? `Locked. Press Y to pick the lock (${n} lockpick${n === 1 ? '' : 's'}).` : `Locked. You'd need a lockpick — someone in Millbrook might know where to get one.`);
  }

  private pickLock(t: Point & { what: 'door' | 'chest' | 'box' }) {
    const w = this.g.w;
    const p = w.player;
    if (!(p.goods.lockpick > 0)) return void this.g.say("You'll need a lockpick.");
    const chance = Math.max(0.1, Math.min(0.95, 0.45 + (p.thief ?? 0) * 0.06 - (t.what === 'door' ? 0 : 0.05)));
    if (this.g.rng.chance(chance)) {
      p.thief = Math.min(10, (p.thief ?? 0) + 0.5);
      this.g.say('The lock gives with a soft click.');
      if (t.what === 'door') this.unlocked.add(`${t.x},${t.y}`);
      else {
        const box = this.pickups.find((q) => q.x === t.x && q.y === t.y);
        if (box) {
          box.locked = false;
          this.take(box);
        }
      }
    } else if (this.g.rng.chance(0.35)) {
      p.goods.lockpick--;
      this.g.say('Snap — the pick breaks in the lock.');
    } else this.g.say("The pins won't set. You could try again.");
    // Noise in the night can wake someone inside.
    if (this.kind === 'town' && this.night && this.g.rng.chance(0.2)) {
      const pt = t.what === 'door' ? this.doorOf.get(this.grid.idx(t.x, t.y)) : this.pickups.find((q) => q.x === t.x && q.y === t.y)?.owner ?? this.buildingAt(t.x, t.y);
      const sleeper = living(w).find((n) => n.location === this.loc && n.home === this.loc && pt && this.homeOf(n) === pt);
      if (sleeper) {
        this.g.say(`Inside, ${sleeper.name} wakes and shouts!`);
        commitCrime(this.g, this, t.what === 'door' ? 'trespass' : 'theft', sleeper, [sleeper]);
      }
    }
    this.endTurn(1);
  }

  private buildingAt(x: number, y: number): string | undefined {
    for (const [pt, cells] of Object.entries(this.buildings)) if (cells.has(this.grid.idx(x, y))) return pt;
    return undefined;
  }

  /** Lift a purse from someone next to you. */
  pickpocket(id: string) {
    const w = this.g.w;
    const p = w.player;
    const a = this.actors.find((x) => x.id === id);
    const n = w.npcs[id];
    if (!a || !n || manhattan(a, { x: this.px, y: this.py }) !== 1) return void this.g.say('You need to be right next to them.');
    if (n.traits.includes('child')) return void this.g.say('Not from a child.');
    if (a.ally) return void this.g.say('Not from your own companion.');
    if (w.flags[`picked:${id}`] === w.day) return void this.g.say(`${n.name}'s purse is already lighter today.`);
    const asleep = this.kind === 'town' && this.activity(n).label === 'asleep';
    const chance = Math.max(0.1, Math.min(0.95, 0.5 + (p.thief ?? 0) * 0.05 + (asleep ? 0.3 : 0) + (this.night ? 0.1 : 0) - (n.traits.includes('brave') ? 0.1 : 0)));
    this.prompt = undefined;
    this.effects = [];
    if (this.g.rng.chance(chance)) {
      w.flags[`picked:${id}`] = w.day;
      p.thief = Math.min(10, (p.thief ?? 0) + 0.5);
      const rich = ['elder', 'innkeeper', 'smith', 'peddler', 'captain'].includes(n.role) ? 2 : 1;
      const gold = this.g.rng.int(2, 10) * rich;
      p.gold += gold;
      this.g.say(`Your fingers find ${n.name}'s purse. (+${gold} gold)`);
      if (is(n, 'kindled')) {
        p.goods[`token:${n.id}`] = 1;
        w.flags[`known:${n.id}`] = true;
        this.g.say(`Tucked in with the coins: a little token, warm to the touch, carved with a flame. ${n.name} is one of the Kindled.`);
      } else if (this.g.rng.chance(0.12)) gain(this.g, makeItem(w, this.g.rng, 1, this.g.rng.chance(0.5) ? 'potion' : 'trinket'), 'And');
      commitCrime(this.g, this, 'pickpocket', n, []);
    } else {
      this.g.say(`${n.name} catches your wrist. "What do you think you're doing?"`);
      commitCrime(this.g, this, 'pickpocket', n, [n]);
    }
    this.endTurn(1);
  }

  /** Turn on someone. They fight back; beaten, they beg; others run or join in. */
  attackPerson(id: string) {
    const a = this.actors.find((x) => x.id === id);
    const n = this.g.w.npcs[id];
    if (!a || !n) return;
    if (n.traits.includes('child')) return void this.g.say("You can't bring yourself to.");
    if (a.ally) return void dismiss(this.g, '"You\'d raise a hand to me? We\'re done."');
    if (manhattan(a, { x: this.px, y: this.py }) !== 1) return void this.g.say(`You need to be next to ${n.name}.`);
    this.effects = [];
    const first = a.kind === 'npc';
    this.provoke(id);
    if (first) commitCrime(this.g, this, 'assault', n, [n]);
    this.attack(a);
    this.endTurn(1);
  }

  /** A townsperson becomes a foe: they fight back, and nearby folk flee. */
  provoke(id: string) {
    const a = this.actors.find((x) => x.id === id);
    const n = this.g.w.npcs[id];
    if (!a || !n || a.kind === 'monster') return;
    const brave = n.traits.includes('brave');
    const [hp, attack] = n.role === 'captain' ? [30, 7] : n.role === 'smith' ? [22, 6] : n.role === 'hunter' ? [18, 5] : n.age > 60 ? [8, 2] : [12, 3];
    Object.assign(a, { kind: 'monster', hp: hp + (brave ? 6 : 0), maxHp: hp + (brave ? 6 : 0), attack: attack + (brave ? 1 : 0), gold: this.g.rng.int(0, 6), awake: true, citizen: true, spec: { name: n.name, glyph: a.glyph, hp, attack, gold: 0, npc: id } });
    this.panicUntil = this.turnNo + 40;
  }

  /** Back to being a person (spared, or the fight is over). */
  pacify(id: string) {
    const a = this.actors.find((x) => x.id === id);
    if (!a) return;
    Object.assign(a, { kind: 'npc', citizen: false, yielded: false, awake: false });
    delete a.spec;
  }

  private placePlayer(saved: Point | undefined, from: string | undefined, fallback: Point) {
    const exit = from ? this.exits.find((e) => e.to === from) : undefined;
    const start = saved ?? this.nearestFree(exit ?? fallback, true);
    this.px = start.x;
    this.py = start.y;
  }

  /** Open ground inside a fence, starting from a point. */
  private enclosure(p: Point): Point[] {
    const out: Point[] = [];
    const seen = new Set([this.grid.idx(p.x, p.y)]);
    const queue = [p];
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i];
      out.push(c);
      for (const [dx, dy] of DIRS) {
        const n = { x: c.x + dx, y: c.y + dy };
        const k = this.grid.idx(n.x, n.y);
        if (this.grid.inside(n.x, n.y) && !seen.has(k) && this.grid.get(n.x, n.y) === ' ') {
          seen.add(k);
          queue.push(n);
        }
      }
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  // ---------- Queries ----------

  get hour() {
    return Math.floor(this.g.w.minute / 60);
  }
  get night() {
    return this.hour >= 20 || this.hour < 6;
  }
  private get now() {
    return this.g.w.day * 1440 + this.g.w.minute;
  }

  passable(x: number, y: number) {
    return PASSABLE.has(this.grid.get(x, y));
  }
  actorAt(x: number, y: number) {
    return this.actors.find((a) => a.x === x && a.y === y);
  }
  private free(x: number, y: number) {
    return this.passable(x, y) && !this.actorAt(x, y) && !(x === this.px && y === this.py);
  }
  private isExit(x: number, y: number) {
    return this.exits.some((e) => e.x === x && e.y === y);
  }
  private get hostiles() {
    return this.actors.filter((a) => a.kind === 'monster');
  }
  get raiding() {
    return !!this.raid;
  }

  /** Closest walkable, unoccupied cell to p. */
  private nearestFree(p: Point, avoidExits: boolean): Point {
    const seen = new Set([this.grid.idx(p.x, p.y)]);
    const queue = [p];
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i];
      if (this.free(c.x, c.y) && !(avoidExits && this.isExit(c.x, c.y))) return c;
      for (const [dx, dy] of DIRS) {
        const n = { x: c.x + dx, y: c.y + dy };
        if (this.grid.inside(n.x, n.y) && !seen.has(this.grid.idx(n.x, n.y))) {
          seen.add(this.grid.idx(n.x, n.y));
          queue.push(n);
        }
      }
    }
    return p;
  }

  /** A random walkable cell, preferably well away from you. */
  private randomOpen(rng: Rng, minDist = 10): Point {
    const cells: Point[] = [];
    for (let y = 1; y < this.grid.h - 1; y++) {
      for (let x = 1; x < this.grid.w - 1; x++) {
        if (this.passable(x, y) && Math.abs(x - this.px) + Math.abs(y - this.py) > minDist) cells.push({ x, y });
      }
    }
    return rng.pick(cells) ?? { x: this.px, y: this.py };
  }

  private burned(pt: string) {
    return this.g.w.flags[`burned:${this.loc}:${pt}`] !== undefined;
  }

  /** A wedding in the last day, or one about to happen here. */
  get festive(): boolean {
    if (this.kind !== 'town') return false;
    const w = this.g.w;
    const last = w.flags[`wedding:${this.loc}`];
    if (typeof last === 'number' && w.day - last <= 1) return true;
    return w.romances.some((r) => r.stage === 'betrothed' && r.weddingDay! - w.day <= 1 && w.npcs[r.a].home === this.loc);
  }

  /** Who is being buried here today, if anyone. */
  private get funeral(): string | undefined {
    const w = this.g.w;
    if (w.flags[`funeral:${this.loc}`] !== w.day) return undefined;
    const names = w.graves.filter((gr) => gr.loc === this.loc && gr.day >= w.day - 1).map((gr) => w.npcs[gr.npc].name);
    return names.length ? names.join(' and ') : undefined;
  }

  /** People and creatures you can currently see. */
  inSight(): Actor[] {
    return this.actors.filter((a) => this.visible[this.grid.idx(a.x, a.y)]);
  }

  private sightRadius(): number {
    const w = this.g.w;
    const fog = w.weather === 'fog' ? 3 : w.weather === 'storm' ? 1 : 0;
    if (this.kind === 'dungeon') return DUNGEON_SIGHT;
    if (this.kind === 'town') return (this.night ? NIGHT_SIGHT : 99) - fog * (this.night ? 1 : 0) - (w.weather === 'fog' && !this.night ? 99 - 10 : 0);
    return (this.night ? this.wild!.sight.night : this.wild!.sight.day) - fog;
  }

  // ---------- Townsfolk ----------

  private homeOf(n: NPC): string {
    const t = this.town!;
    if (n.home !== this.loc) return t.lodging;
    const w = this.g.w;
    const candidates = [n.id, n.spouse, ...n.kin].filter((x): x is string => !!x).map((id) => w.homes[id] ?? t.homes[id]);
    return candidates.find((pt) => pt && !this.burned(pt)) ?? t.lodging;
  }

  private baseTarget(n: NPC): string {
    return this.activity(n).spot;
  }

  /**
   * A person's day: breakfast at home, work, lunch (the inn if there is one and they fancy it), an
   * afternoon errand to the market or chores, an evening with friends, bed. Each person's timings shift
   * a little from day to day; funerals, weddings, raids and quarrels interrupt everything.
   */
  activity(n: NPC): { spot: string; label: string } {
    const t = this.town!;
    const w = this.g.w;
    const h = w.minute / 60;
    const home = this.homeOf(n);
    const seed = (Array.from(n.id).reduce((a, c) => a * 31 + c.charCodeAt(0), 7) + w.day * 17) >>> 0;
    const late = (seed % 3) * 0.5; // 0, 0.5 or 1 hour later than the next person
    const child = n.traits.includes('child');
    const has = (pt: string) => !!this.points[pt] && !this.burned(pt);
    if (this.raid) return { spot: home, label: 'hiding indoors' };
    if (this.panicUntil > this.turnNo) return { spot: home, label: 'running home in fear' };
    if (is(n, 'sick')) return { spot: home, label: 'in bed with a fever' };
    if (is(n, 'injured')) return { spot: home, label: 'resting a wound' };
    if (h < 6 + late || h >= 22.5 - (n.age > 60 ? 1.5 : 0) + late) return { spot: home, label: 'asleep' };
    if (h < 7 + late) return { spot: home, label: 'having breakfast' };
    if (this.funeral && h >= 10 && h < 12 && has('y')) return { spot: 'y', label: 'at the funeral' };
    if (w.flags[`wedding:${this.loc}`] === w.day && h >= 11 && h < 15) return { spot: t.social, label: 'at the wedding feast' };
    if (this.feudScene && this.turnNo < this.feudScene.until) return { spot: t.social, label: 'watching the quarrel' };
    if (child) return h < 19 ? { spot: seed % 2 ? t.social : home, label: 'playing' } : { spot: home, label: 'being called in for supper' };
    const work = t.work[n.role];
    const working = { spot: work && !this.burned(work) ? work : t.social, label: WORK[n.role] ?? 'about their work' };
    if (n.role === 'innkeeper') return h < 23 ? working : { spot: home, label: 'asleep' };
    if (h >= 12 + late && h < 13 + late) {
      const inn = has('i') && seed % 2 === 0 && living(w).some((x) => x.role === 'innkeeper' && x.location === this.loc);
      return inn ? { spot: 'i', label: 'eating at the inn' } : { spot: home, label: 'eating at home' };
    }
    if (h >= 16 + late && h < 17 + late) {
      const scarce = this.g.here.food < 50;
      if (has('m') && (scarce || seed % 3 === 0)) return { spot: 'm', label: scarce ? 'queueing for bread at the market' : 'buying food at the market' };
      return { spot: home, label: 'doing chores at home' };
    }
    if (h >= 18 + late) {
      if (n.age > 60 && h >= 20) return { spot: home, label: 'by the fire at home' };
      return { spot: t.social, label: n.traits.includes('gossip') ? 'catching up on gossip' : 'passing the evening with friends' };
    }
    return working;
  }

  /** Has an unasked-about request, and comes looking for you. */
  private lawWants(n: NPC): boolean {
    return !this.lawCame && fineHere(this.g, this.loc) > 0 && lawOf(this.g, this.loc)?.id === n.id && !this.raid;
  }

  private approaching(n: NPC): boolean {
    if (this.lawWants(n)) {
      const a = this.actors.find((x) => x.id === n.id);
      return !!a && a.kind === 'npc' && this.visible[this.grid.idx(a.x, a.y)] === 1;
    }
    const r = n.request;
    if (!r || r.accepted || r.approached || this.raid || this.night) return false;
    if (r.progress >= this.g.content.requests[r.kind].goal) return false;
    const a = this.actors.find((x) => x.id === n.id);
    return !!a && this.visible[this.grid.idx(a.x, a.y)] === 1 && manhattan(a, { x: this.px, y: this.py }) <= 40;
  }

  /** Where this person wants to be right now. Feuding neighbours keep out of each other's way. */
  targetFor(n: NPC): Point {
    if (this.approaching(n)) return { x: this.px, y: this.py };
    let pt = this.baseTarget(n);
    const scene = this.feudScene && this.turnNo < this.feudScene.until ? this.feudScene : undefined;
    if (!scene || (scene.a !== n.id && scene.b !== n.id)) {
      for (const f of feudsOf(this.g.w, n)) {
        const o = this.g.w.npcs[otherSide(f, n.id)];
        if (o?.alive && o.location === this.loc && n.id > o.id && this.baseTarget(o) === pt && !scene) pt = this.homeOf(n);
      }
    }
    return this.points[pt] ?? this.points[this.town!.spawn];
  }

  /** Bring the cast in line with the simulation: arrivals, departures, the dead. */
  syncPeople(reposition: boolean) {
    if (this.kind !== 'town') return;
    const w = this.g.w;
    const here = npcsAt(w, this.loc).filter((n) => !is(n, 'bandit') && !is(n, 'companion'));
    const ids = new Set(here.map((n) => n.id));
    this.actors = this.actors.filter((a) => a.kind === 'monster' || a.ally || ids.has(a.id));
    const newDay = this.syncedDay !== w.day;
    this.syncedDay = w.day;
    for (const n of here) {
      let a = this.actors.find((x) => x.id === n.id);
      if (a && !reposition && !newDay) continue;
      const arriving = !a && !reposition && !newDay;
      if (!a) {
        a = { id: n.id, kind: 'npc', glyph: initial(n), name: n.name, x: -1, y: -1, hp: 1, maxHp: 1, attack: 0, gold: 0 };
        this.actors.push(a);
      }
      a.x = -1; // don't block our own placement
      // Someone arriving mid-day walks in along a road; everyone else is simply where they'd be.
      const road = arriving ? this.g.rng.pick(this.exits) : undefined;
      const p = this.nearestFree(road ?? this.targetFor(n), !road);
      a.x = p.x;
      a.y = p.y;
      if (arriving) this.say(a, n.role === 'peddler' ? 'Fresh wares from the road!' : 'Home at last.');
    }
    this.checkRaid();
  }

  private moveTownsfolk() {
    const fields = new Map<string, Int16Array>();
    const rng = this.g.rng;
    for (const a of this.actors) {
      if (a.kind !== 'npc' || a.ally) continue;
      const n = this.g.w.npcs[a.id];
      const t = this.targetFor(n);
      const key = `${t.x},${t.y}`;
      let field = fields.get(key);
      if (!field) {
        field = distanceField(this.grid, t, (x, y) => this.passable(x, y));
        fields.set(key, field);
      }
      const d = field[this.grid.idx(a.x, a.y)];
      if (d < 0) continue;
      // They found you.
      if (this.approaching(n) && d <= 1) {
        if (this.lawWants(n)) {
          this.lawCame = true;
          this.say(a, 'You. A word — now.');
        } else {
          n.request!.approached = true;
          this.say(a, 'A word, traveller!');
        }
        if (!this.opening) this.opening = { talk: n.id };
        continue;
      }
      const options = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy }))
        .filter((p) => this.free(p.x, p.y) && !this.isExit(p.x, p.y))
        .map((p) => ({ ...p, d: field![this.grid.idx(p.x, p.y)] }));
      const hurry = this.raid ? 1 : 0.8;
      if (d > 1 && rng.chance(hurry)) {
        const next = options.find((p) => p.d === d - 1);
        if (next) Object.assign(a, { x: next.x, y: next.y });
      } else if (d <= 3 && rng.chance(0.06)) {
        const idle = rng.pick(options.filter((p) => p.d >= 0 && p.d <= 3));
        if (idle) Object.assign(a, { x: idle.x, y: idle.y });
      }
    }
  }

  // ---------- Talk in the street ----------

  private say(a: Actor, text: string, turns = 6) {
    this.barks.set(a.id, { text, until: this.turnNo + turns });
  }

  /** People call out as you pass, chat in pairs, and feuds boil over in the street. */
  private streetLife() {
    const w = this.g.w;
    const rng = this.g.rng;
    for (const [id, b] of this.barks) if (b.until < this.turnNo) this.barks.delete(id);
    for (const [id, c] of this.chatter) if (c.until < this.turnNo) this.chatter.delete(id);
    const people = this.actors.filter((a) => a.kind === 'npc' && this.visible[this.grid.idx(a.x, a.y)]);
    const ctx = { raid: !!this.raid, funeral: this.hour >= 10 && this.hour < 12 ? this.funeral : undefined, wedding: w.flags[`wedding:${this.loc}`] === w.day, night: this.night };

    // Barks: at most one new one a turn, from someone near you who hasn't spoken in a while.
    const near = people.filter((a) => manhattan(a, { x: this.px, y: this.py }) <= 4 && !this.barks.has(a.id) && this.now - (this.lastBark.get(a.id) ?? -1e9) > 45);
    const speaker = rng.pick(near);
    if (speaker && rng.chance(this.raid ? 0.8 : 0.35)) {
      const doing = this.kind === 'town' ? this.activity(w.npcs[speaker.id]).label : '';
      this.say(speaker, barkFor(w, rng, w.npcs[speaker.id], { ...ctx, doing }));
      this.lastBark.set(speaker.id, this.now);
    }

    // Chatter: two neighbours with nothing else to do.
    if (!this.raid && rng.chance(0.08)) {
      for (const a of people) {
        if (this.chatter.has(a.id)) continue;
        const b = people.find((o) => o !== a && !this.chatter.has(o.id) && manhattan(a, o) === 1);
        if (!b) continue;
        const t: ReturnType<typeof chatterTopic> & { cult?: boolean } = chatterTopic(w, rng, w.npcs[a.id], w.npcs[b.id]);
        if (is(w.npcs[a.id], 'kindled') && is(w.npcs[b.id], 'kindled')) {
          Object.assign(t, { cult: true, topic: 'in low voices', line: rng.pick(['"Soon. The ember will free us all."', '"Tonight, at the stones. Bring the others."', '"When the sky opens, none of this will matter."'])!, newsId: undefined });
        }
        this.chatter.set(a.id, { with: b.id, ...t, until: this.turnNo + 30 });
        this.chatter.set(b.id, { with: a.id, ...t, until: this.turnNo + 30, overheard: true });
        if (t.newsId) learn(w.npcs[b.id], t.newsId);
        this.say(a, '…', 30);
        this.say(b, '…', 30);
        break;
      }
    }

    // Close enough, and you overhear what they're saying.
    for (const [id, c] of this.chatter) {
      if (c.overheard) continue;
      const a = this.actors.find((x) => x.id === id);
      if (!a || manhattan(a, { x: this.px, y: this.py }) > 3 || !this.visible[this.grid.idx(a.x, a.y)]) continue;
      c.overheard = true;
      this.g.say(`You overhear ${w.npcs[id].name} telling ${w.npcs[c.with].name}: ${c.line}`);
      if (c.cult) {
        w.flags[`known:${id}`] = true;
        w.flags[`known:${c.with}`] = true;
        this.g.say(`✦ ${w.npcs[id].name} and ${w.npcs[c.with].name} are of the Kindled. Someone who keeps the law should hear of this.`);
      }
      if (c.newsId) {
        const item = w.news.find((n) => n.id === c.newsId);
        if (item) item.heard = true;
      }
    }

    // A feud boils over in the street; a crowd gathers.
    if (this.kind === 'town' && !this.raid && !this.feudScene && this.hour >= 9 && this.hour < 18 && rng.chance(0.004)) {
      const f = w.feuds.find((f) => f.heat >= 55 && w.npcs[f.a].location === this.loc && w.npcs[f.b].location === this.loc);
      if (f) this.feudScene = { a: f.a, b: f.b, until: this.turnNo + 40 };
    }
    if (this.feudScene) {
      if (this.turnNo >= this.feudScene.until) this.feudScene = undefined;
      else if (this.turnNo % 4 === 0) {
        const pick = rng.pick([this.feudScene.a, this.feudScene.b])!;
        const a = this.actors.find((x) => x.id === pick);
        if (a) this.say(a, rng.pick(['Thief!', 'Liar!', 'Say that again!', 'You’ll pay for that!', 'Get out of my sight!'])!, 3);
        const onlooker = rng.pick(people.filter((p) => p.id !== this.feudScene!.a && p.id !== this.feudScene!.b));
        if (onlooker && rng.chance(0.5)) this.say(onlooker, rng.pick(['Break it up!', 'Not again…', 'Let them settle it.'])!, 3);
      }
    }

    // Bells for a funeral or a wedding.
    const bellKey = `${w.day}:${ctx.funeral ? 'f' : ctx.wedding ? 'w' : ''}`;
    if ((ctx.funeral || ctx.wedding) && this.belled !== bellKey && this.hour >= 10) {
      this.belled = bellKey;
      this.sounds.push('bell');
      this.g.say(ctx.funeral ? `The bell tolls. ${ctx.funeral} is laid to rest in the churchyard.` : 'Bells ring out for the wedding!');
    }
  }

  // ---------- Raids, live ----------

  /** If the simulation sent raiders while you're here, they come in along the roads. */
  private checkRaid() {
    const w = this.g.w;
    const n = w.flags[`raid:${this.loc}`];
    if (typeof n !== 'number') return;
    if (this.raid && this.raid.day !== w.day) return this.resolveRaid(true);
    if (this.raid) return;
    const kind = w.flags[`raidKind:${this.loc}`] === 'wights' ? 'wights' : 'bandits';
    this.raid = { day: w.day, total: n, looted: 0, killed: 0, kind };
    const rng = this.g.rng;
    const targets = [this.points.m, ...Object.keys(this.buildings).filter((pt) => !this.burned(pt)).map((pt) => this.points[pt])].filter(Boolean);
    for (let i = 0; i < n; i++) {
      const road = rng.pick(this.exits)!;
      const p = this.nearestFree(road, false);
      const spec: Spec =
        kind === 'wights'
          ? { name: 'an ember-wight', glyph: 'e', hp: 12, attack: 5, gold: 0, raider: true }
          : { name: 'a raider', glyph: 'b', hp: 9, attack: 4, gold: rng.int(2, 6), flees: 0.3, raider: true };
      this.actors.push({ id: `raid${i}`, kind: 'monster', x: p.x, y: p.y, glyph: spec.glyph, name: spec.name, hp: spec.hp, maxHp: spec.hp, attack: spec.attack, gold: spec.gold, spec, goal: rng.pick(targets) });
    }
    this.sounds.push('bell');
    this.g.say(
      kind === 'wights'
        ? 'Figures walk in out of the dark, burning without fire — ember-wights! Stop them before they touch the houses.'
        : 'Shouts in the dark — raiders are in the town! Stop them before they reach the stores.',
    );
  }

  private raidersAct(): boolean {
    const raiders = this.hostiles.filter((a) => a.spec?.raider);
    if (!raiders.length) return true;
    const toPlayer = distanceField(this.grid, { x: this.px, y: this.py }, (x, y) => this.passable(x, y));
    for (const m of raiders) {
      const dp = toPlayer[this.grid.idx(m.x, m.y)];
      const running = m.carrying || (m.spec?.flees && m.hp <= m.maxHp * m.spec.flees);
      if (!running && dp >= 0 && dp <= 4 && this.visible[this.grid.idx(m.x, m.y)]) m.awake = true;
      if (m.awake && !running) {
        if (dp === 1) {
          if (!this.hitPlayer(m)) return false;
        } else this.stepAlong(m, toPlayer, -1);
        continue;
      }
      const goal = running ? this.nearestExit(m) : m.goal!;
      const field = distanceField(this.grid, goal, (x, y) => this.passable(x, y) || (x === goal.x && y === goal.y));
      const d = field[this.grid.idx(m.x, m.y)];
      if (running && d === 0) {
        this.actors = this.actors.filter((a) => a !== m); // got away
        continue;
      }
      if (!running && d <= 1) {
        m.carrying = true;
        this.raid!.looted++;
        if (this.visible[this.grid.idx(m.x, m.y)]) this.g.say(this.raid!.kind === 'wights' ? 'An ember-wight lays its hand on a doorframe, and the wood begins to smoulder.' : 'A raider breaks in and comes out with a sack of grain!');
        continue;
      }
      this.stepAlong(m, field, -1);
    }
    if (!this.hostiles.some((a) => a.spec?.raider)) this.resolveRaid(false);
    return true;
  }

  private nearestExit(m: Point): Point {
    return [...this.exits].sort((a, b) => manhattan(a, m) - manhattan(b, m))[0];
  }

  private stepAlong(m: Actor, field: Int16Array, dir: 1 | -1) {
    const d = field[this.grid.idx(m.x, m.y)];
    const next = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find(
      (p) => field[this.grid.idx(p.x, p.y)] === d + dir && (this.free(p.x, p.y) || (this.isExit(p.x, p.y) && !this.actorAt(p.x, p.y) && !(p.x === this.px && p.y === this.py))),
    );
    if (next) Object.assign(m, next);
  }

  /** The raid ends: the simulation learns how it went. `abandoned` = you left, or day broke. */
  private resolveRaid(abandoned: boolean) {
    const w = this.g.w;
    const r = this.raid;
    if (!r) return;
    const remaining = this.hostiles.filter((a) => a.spec?.raider);
    this.actors = this.actors.filter((a) => !a.spec?.raider);
    const looted = abandoned ? r.looted + remaining.filter((a) => !a.carrying).length : r.looted;
    const share = clamp(looted / r.total, 0, 1);
    const defended = r.killed > 0;
    const line = (r.kind === 'wights' ? applyScorch : applyRaid)(w, new Rng(w), w.locations[this.loc], share, defended);
    news(w, this.loc, line);
    if (!abandoned) w.news[w.news.length - 1].heard = true;
    if (defended) {
      const foe = r.kind === 'wights' ? 'the ember-wights' : 'the raiders';
      const text = share === 0 ? `you drove ${foe} out of ${w.locations[this.loc].name} single-handed` : `you fought ${foe} in ${w.locations[this.loc].name}`;
      w.flags['deed:defended'] = true;
      record(w, `${text[0].toUpperCase()}${text.slice(1)} on day ${r.day}.`.replace(/^You/, 'You'));
      for (const n of residents(w, this.loc)) remember(w, n, { weight: share === 0 ? 14 : 7, text, id: `raid:${this.loc}:${r.day}` });
    }
    delete w.flags[`raid:${this.loc}`];
    delete w.flags[`raidKind:${this.loc}`];
    this.raid = undefined;
    if (!abandoned) this.g.say(line);
  }

  /** Leaving mid-raid: whatever was still going on happens without you. */
  abandon() {
    if (this.raid) this.resolveRaid(true);
  }

  // ---------- Animals ----------

  private spawnCritters() {
    const rng = new Rng({ rngState: (this.g.w.seed ^ hash(this.loc.length, this.level)) >>> 0 });
    const add = (kind: Critter['kind'], ch: string, near: Point | undefined, count: number) => {
      if (!near) return;
      for (let i = 0; i < count; i++) {
        const p = this.nearestFree({ x: near.x + rng.int(-3, 3), y: near.y + rng.int(-2, 2) }, true);
        this.critters.push({ kind, ch, x: p.x, y: p.y, home: { ...p } });
      }
    };
    const loc = this.g.here;
    if (this.kind === 'town') {
      if (this.loc === 'ashford') add('chicken', 'c', this.points.a && { x: this.points.a.x + 7, y: this.points.a.y + 2 }, 3);
      add('dog', 'd', this.points[this.town!.social], 1);
      if (this.loc === 'millbrook') add('cat', 'c', this.points.i && { x: this.points.i.x - 2, y: this.points.i.y + 4 }, 1);
      if (loc.food < 35) add('crow', 'v', this.points.f ?? this.points.m, 4);
    } else if (this.kind === 'wild') {
      if (this.loc === 'whisperwood') for (let i = 0; i < 5; i++) add('bird', 'v', this.randomOpen(rng, 4), 1);
      else if (this.g.w.threats.bandits <= 0) add('crow', 'v', this.layout!.features.leader, 3);
    } else add('rat', 'r', this.rooms[rng.int(0, this.rooms.length - 1)] && { x: this.rooms[1]?.x ?? this.px, y: this.rooms[1]?.y ?? this.py }, 2);
  }

  private moveCritters() {
    const rng = this.g.rng;
    const me = { x: this.px, y: this.py };
    for (const c of [...this.critters]) {
      const d = manhattan(c, me);
      if ((c.kind === 'crow' || c.kind === 'bird') && d <= 3) {
        // Startled: off they go, two cells a turn, away from you.
        const away = { x: c.x + Math.sign(c.x - me.x || 1) * 2, y: c.y + Math.sign(c.y - me.y || 1) };
        if (!this.grid.inside(away.x, away.y) || away.x <= 0 || away.y <= 0 || away.x >= this.grid.w - 1 || away.y >= this.grid.h - 1) {
          this.critters = this.critters.filter((x) => x !== c);
        } else Object.assign(c, away);
        continue;
      }
      if (c.kind === 'dog' && d > 2 && d < 8 && rng.chance(0.5)) {
        const step = DIRS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter((p) => this.free(p.x, p.y)).sort((a, b) => manhattan(a, me) - manhattan(b, me))[0];
        if (step) Object.assign(c, step);
        continue;
      }
      if (rng.chance(c.kind === 'rat' ? 0.6 : 0.35)) {
        const step = rng.pick(DIRS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy })).filter((p) => this.free(p.x, p.y) && !this.isExit(p.x, p.y) && manhattan(p, c.home) <= 6));
        if (step) Object.assign(c, step);
      }
    }
  }

  private critterHidden(c: Critter) {
    return this.night && (c.kind === 'chicken' || c.kind === 'bird' || c.kind === 'crow');
  }

  // ---------- Wild places ----------

  /** Fill the place with whoever's there today. The slain and the gathered stay gone until it changes. */
  private populate() {
    const w = this.g.w;
    const def = this.wild!;
    const key = def.populationKey(w);
    const mem = (w.maps[this.loc] ??= {});
    if (mem.key !== key) {
      mem.key = key;
      mem.killed = [];
    }
    this.popKey = key;
    const done = new Set(mem.killed ?? []);
    let h = w.seed >>> 0;
    for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    const rng = new Rng({ rngState: h });
    const pop = def.populate(w, rng, this.layout!);
    this.actors = [];
    pop.monsters.forEach((s, i) => {
      const id = `m${i}`;
      if (done.has(id)) return;
      const p = this.nearestFree(s.at ?? this.randomOpen(rng), true);
      this.actors.push({ id, kind: 'monster', x: p.x, y: p.y, glyph: s.glyph, name: s.name, hp: s.hp, maxHp: s.hp, attack: s.attack, gold: s.gold, boss: s.boss, spec: s });
    });
    for (const id of pop.friends ?? []) {
      const n = w.npcs[id];
      const p = this.nearestFree(this.randomOpen(rng), true);
      this.actors.push({ id, kind: 'npc', glyph: initial(n), name: n.name, x: p.x, y: p.y, hp: 1, maxHp: 1, attack: 0, gold: 0 });
    }
    this.pickups = (pop.pickups ?? [])
      .map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? `pick:${i}`, kind: p.kind ?? ('herb' as PickupKind), owner: p.owner }))
      .filter((p) => !done.has(p.id));
  }

  private loadSeen() {
    const mem = (this.g.w.maps[this.memKey] ??= {});
    const n = this.grid.w * this.grid.h;
    this.seen = new Uint8Array(n);
    if (mem.seen) for (let i = 0; i < n; i++) this.seen[i] = mem.seen.charCodeAt(i) === 49 ? 1 : 0;
    this.visible = new Uint8Array(n);
  }

  // ---------- Dungeon ----------

  private get memKey() {
    return this.kind === 'dungeon' ? `${this.loc}:${this.level}` : this.loc;
  }

  private enterLevel(level: number, arriving: 'down' | 'up', at?: Point) {
    const w = this.g.w;
    const d = this.dungeon!;
    this.level = level;
    w.maps[this.loc].level = level;
    if (this.loc === 'barrow') w.flags.barrowDepth = Math.max((w.flags.barrowDepth as number) ?? 0, level - 1);
    const gen = d.style === 'caves' ? generateCaves((w.seed ^ 0x5eed) >>> 0, level, level === d.levels) : generateLevel(w.seed, level, level === d.levels);
    this.grid = gen.grid;
    this.up = gen.up;
    this.down = gen.down;
    this.rooms = gen.rooms;
    this.loadSeen();
    const start = at ?? (arriving === 'up' && this.down ? this.down : this.up!);
    this.px = start.x;
    this.py = start.y;

    // The dead are the same each visit (same seed) — minus the ones you've already put down.
    const rng = new Rng({ rngState: (Math.imul(w.seed, 31) + level * 7919) >>> 0 });
    const killed = new Set(w.maps[this.memKey].killed ?? []);
    this.actors = [];
    d.monsters(w, level, rng).forEach((s, i) => {
      const id = `${level}:${i}`;
      if (killed.has(id)) return;
      const room = s.boss ? this.rooms[this.rooms.length - 1] : this.rooms[rng.int(1, this.rooms.length - 1)];
      const spot = s.boss
        ? { x: room.x + Math.floor(room.w / 2), y: room.y + 1 }
        : { x: room.x + rng.int(0, room.w - 1), y: room.y + rng.int(0, room.h - 1) };
      const p = this.nearestFree(spot, false);
      this.actors.push({ id, kind: 'monster', x: p.x, y: p.y, glyph: s.glyph, name: s.name, hp: s.hp, maxHp: s.hp, attack: s.attack, gold: s.gold, boss: s.boss, spec: s });
    });
    // Every level hides one old chest.
    this.pickups = [];
    const chestRoom = this.rooms[rng.int(1, this.rooms.length - 1)];
    if (chestRoom && !killed.has(`chest:${level}`)) {
      const p = this.nearestFree({ x: chestRoom.x + 1, y: chestRoom.y + 1 }, false);
      this.pickups.push({ ...p, id: `chest:${level}`, kind: 'chest', locked: level >= 2 && rng.chance(0.5) });
    }
    this.critters = [];
    if (this.rooms.length > 1) this.spawnCritters();
    this.addCompanion(false);
  }

  // ---------- Fighting ----------

  private attack(m: Actor) {
    const w = this.g.w;
    const p = w.player;
    const dmg = Math.max(1, this.g.rng.int(p.attack - 2, p.attack + 2));
    m.hp -= dmg;
    m.awake = true;
    // Someone you've turned on always gets the chance to beg before the killing blow.
    if (m.citizen && !m.yielded && m.hp <= m.maxHp * 0.25) m.hp = Math.max(1, m.hp);
    this.effects.push({ x: m.x, y: m.y, text: `−${dmg}`, kind: 'hit' });
    this.sounds.push('hit');
    if (m.hp > 0 && !(m.citizen && m.hp <= m.maxHp * 0.25)) {
      this.g.say(`You strike ${m.name}. (${dmg})`);
      return;
    }
    this.defeated(m);
  }

  /** Something you (or your companion) fought is down. */
  private defeated(m: Actor) {
    const w = this.g.w;
    const p = w.player;
    if (m.citizen && m.spec?.npc) {
      const n = w.npcs[m.spec.npc];
      if (m.hp > 0 && !m.yielded) {
        m.yielded = true;
        w.pending = { kind: 'yield', npc: n.id, prompt: `${n.name} drops to their knees. "Enough! Please!" Will you SPARE or KILL them?` };
        return void this.g.say(w.pending.prompt);
      }
      this.actors = this.actors.filter((a) => a !== m);
      kill(w, n, 'killed by the traveller', { byPlayer: true });
      this.g.say(`${n.name} falls, and is still.`);
      commitCrime(this.g, this, 'murder', n, []);
      news(w, this.loc, `${n.name} was killed in ${w.locations[this.loc].name}.`);
      return;
    }
    this.actors = this.actors.filter((a) => a !== m);
    p.gold += m.gold;
    const verb = this.kind === 'dungeon' ? 'destroy' : m.boss ? 'bring down' : 'cut down';
    this.g.say(`You ${verb} ${m.name}.${m.gold ? ` (+${m.gold} gold)` : ''}${m.carrying ? ' The stolen grain spills back into the street.' : ''}`);
    if (m.spec?.raider) {
      this.raid!.killed++;
      if (m.carrying) this.raid!.looted--;
      if (!this.hostiles.some((a) => a.spec?.raider)) this.resolveRaid(false);
      return;
    }
    (w.maps[this.memKey].killed ??= []).push(m.id);
    const tier = Math.min(5, this.level + (this.loc === 'emberdeep' ? 1 : 0));
    if (this.kind === 'dungeon') {
      if (this.loc === 'barrow') w.threats.barrow = clamp(w.threats.barrow - 2);
      if (m.boss) {
        this.g.say(...this.dungeon!.onBossKilled(w));
        gain(this.g, makeItem(w, this.g.rng, 5), 'Among the remains you find');
      } else if (this.g.rng.chance(0.22)) gain(this.g, makeItem(w, this.g.rng, tier), 'It drops');
    } else if (this.wild) {
      if (this.loc === 'hollow' && !m.spec?.npc && this.g.rng.chance(0.15)) gain(this.g, makeItem(w, this.g.rng, 2), 'They drop');
      this.g.say(...this.wild.onKill(w, m.spec!));
      if (!this.hostiles.length) this.g.say(...(this.wild.onCleared?.(w) ?? []));
    }
  }

  /** A foe strikes you. Returns false if you fell. */
  private hitPlayer(m: Actor): boolean {
    const w = this.g.w;
    const hit = this.g.rng.int(Math.ceil(m.attack / 2), m.attack);
    w.player.hp -= hit;
    this.effects.push({ x: this.px, y: this.py, text: `−${hit}`, kind: 'hurt' });
    this.sounds.push('hurt');
    this.g.say(`${cap(m.name)} hits you. (${hit})`);
    if (w.player.hp > 0) return true;
    w.player.hp = 0;
    this.g.say(this.kind === 'dungeon' ? 'You fall among the bones.' : 'You fall, and the world goes dark.');
    this.abandon();
    defeat(this.g);
    return false;
  }

  /** Returns false if the player fell. */
  private monstersAct(): boolean {
    const field = distanceField(this.grid, { x: this.px, y: this.py }, (x, y) => this.passable(x, y));
    for (const m of this.hostiles) {
      if (m.spec?.raider) continue;
      const d = field[this.grid.idx(m.x, m.y)];
      if (!m.awake && d >= 0 && d <= 8 && this.visible[this.grid.idx(m.x, m.y)]) {
        m.awake = true;
        this.g.say(`${cap(m.name)} ${m.glyph === 'w' && this.kind === 'wild' ? 'catches your scent' : 'sees you'}, and comes on.`);
        continue;
      }
      if (!m.awake || d < 0) continue;
      // The wounded may run: a gap opens, and you choose whether to chase.
      if (m.spec?.flees && m.hp <= m.maxHp * m.spec.flees) {
        const away = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find((p) => field[this.grid.idx(p.x, p.y)] > d && this.free(p.x, p.y));
        if (away) {
          if (!m.fled) this.g.say(`${cap(m.name)} ${m.glyph === 'w' ? 'yelps and breaks' : 'breaks'} away, bleeding.`);
          m.fled = true;
          Object.assign(m, away);
          continue;
        }
      }
      if (d === 1 && !(this.allyActor && this.g.rng.chance(0.4) && this.hitAlly(m))) {
        if (!this.hitPlayer(m)) return false;
      } else if (d === 1) {
        // took a swing at your companion instead
      } else if (!this.hitAlly(m)) {
        const next = DIRS.map(([dx, dy]) => ({ x: m.x + dx, y: m.y + dy })).find((p) => field[this.grid.idx(p.x, p.y)] === d - 1 && this.free(p.x, p.y));
        if (next) Object.assign(m, next);
      }
    }
    return true;
  }

  // ---------- Player actions ----------

  move(dx: number, dy: number) {
    const w = this.g.w;
    if (w.pending) {
      this.g.say(w.pending.prompt);
      return;
    }
    this.prompt = undefined;
    this.effects = [];
    this.sounds = [];
    const nx = this.px + dx;
    const ny = this.py + dy;
    const a = this.actorAt(nx, ny);
    if (a?.ally) {
      // Swap places with your companion rather than bumping into them.
      Object.assign(a, { x: this.px, y: this.py });
      this.px = nx;
      this.py = ny;
      return this.endTurn(1);
    }
    if (a?.kind === 'npc') {
      this.opening = { talk: a.id }; // talking takes no time
      return;
    }
    if (a) {
      this.attack(a);
      this.endTurn(1);
      return;
    }
    if (!this.passable(nx, ny)) {
      this.bump(this.grid.get(nx, ny));
      return;
    }
    if (this.grid.get(nx, ny) === '+' && this.isLocked(nx, ny)) return this.offerPick({ x: nx, y: ny, what: 'door' });
    this.px = nx;
    this.py = ny;
    this.sounds.push('step');
    const critter = this.critters.find((c) => c.x === nx && c.y === ny);
    if (critter) {
      const hop = DIRS.map(([ddx, ddy]) => ({ x: nx + ddx, y: ny + ddy })).find((p) => this.free(p.x, p.y));
      if (hop) Object.assign(critter, hop);
      if (critter.kind === 'chicken' && this.g.rng.chance(0.3)) this.g.say('The chicken flaps indignantly out of your way.');
    }
    const tile = this.grid.get(nx, ny);
    const pick = this.pickups.find((p) => p.x === nx && p.y === ny);
    if (pick?.locked) this.offerPick({ x: nx, y: ny, what: pick.kind === 'box' ? 'box' : 'chest' });
    else if (pick) this.take(pick);
    const exit = this.exits.find((e) => e.x === nx && e.y === ny);
    if (exit) this.offerTravel(exit.to);
    if (this.kind === 'dungeon' && tile === '>') {
      this.enterLevel(this.level + 1, 'down');
      this.g.say(this.level === this.dungeon!.levels ? 'You descend into a vast, cold tomb. Something waits here.' : `You descend to level ${this.level}.`);
    } else if (this.kind === 'dungeon' && tile === '<') {
      if (this.level === 1) this.offerTravel(this.dungeon!.exitTo);
      else {
        this.enterLevel(this.level - 1, 'up');
        this.g.say(`You climb back to level ${this.level}.`);
      }
    }
    this.endTurn(1);
  }

  /** Pick up what you've walked onto. */
  private take(p: Scene['pickups'][number]) {
    const w = this.g.w;
    this.pickups = this.pickups.filter((x) => x !== p);
    (w.maps[this.memKey].killed ??= []).push(p.id);
    if (p.kind === 'herb') return void this.g.say(this.wild!.onPickup(w));
    if (p.kind === 'chest') {
      const gold = this.g.rng.int(4, 12) * this.level;
      w.player.gold += gold;
      this.g.say(`You prise open an old chest: ${gold} gold inside,`);
      return gain(this.g, makeItem(w, this.g.rng, Math.min(5, this.level + (this.loc === 'emberdeep' ? 1 : 0))), 'and');
    }
    if (p.kind === 'heirloom' && p.owner) {
      w.player.goods[`heirloom:${p.owner}`] = 1;
      const owner = w.npcs[p.owner];
      if (owner?.request?.kind === 'heirloom') owner.request.progress = 1;
      return void this.g.say(`Half-buried in the leaf litter: ${owner?.name ?? 'someone'}'s lost heirloom. You pocket it.`);
    }
    if (p.kind === 'box') {
      const name = this.town!.buildings[p.owner!] ?? 'a house';
      w.flags[`box:${this.loc}:${p.owner}`] = Math.floor(w.day / 7);
      const gold = this.g.rng.int(8, 25);
      w.player.gold += gold;
      this.g.say(`You open the strongbox in ${name}: ${gold} gold.`);
      if (this.g.rng.chance(0.2)) gain(this.g, makeItem(w, this.g.rng, 2), 'And');
      const owners = living(w).filter((n) => n.home === this.loc && this.homeOf(n) === p.owner);
      const seen = commitCrime(this.g, this, 'theft', owners[0], []);
      if (!seen) {
        const id = news(w, this.loc, `Someone broke into ${name} and took ${owners[0]?.name ?? 'the family'}'s savings. Nobody saw a thing.`);
        const item = w.news.find((x) => x.id === id);
        if (item) item.heard = true;
      }
      return;
    }
    if (p.kind === 'shard') {
      w.player.goods['shard:hollow'] = 1;
      record(w, "You took the ember shard from the chief's tent in the Hollow.");
      this.g.say("In the chief's great tent, wrapped in an oily rag: a shard of something warm. An ember shard.");
    }
  }

  /** Let a little time pass. */
  wait() {
    if (this.g.w.pending) return this.g.say(this.g.w.pending.prompt);
    this.prompt = undefined;
    this.effects = [];
    this.sounds = [];
    this.endTurn(this.kind === 'town' && !this.raid ? 10 : 1);
  }

  /** Accept the pending prompt: set out on a road, or pick a lock. */
  confirm() {
    const to = this.prompt?.to;
    const pick = this.prompt?.pick;
    this.prompt = undefined;
    if (pick) return this.pickLock(pick);
    if (to) {
      this.abandon();
      this.g.exec(`go ${to}`);
    }
  }

  private offerTravel(to: string) {
    const e = this.g.here.exits.find((x) => x.to === to);
    if (!e) return;
    this.prompt = { to };
    const name = this.g.w.locations[to].name;
    this.g.say(`The way to ${name} (${e.days} day${e.days === 1 ? '' : 's'}). Press Y or Enter to set out.${this.raid ? ' (The raiders will have the town to themselves.)' : ''}`);
  }

  private bump(tile: string) {
    const g = this.g;
    switch (tile) {
      case 'S':
        if (g.here.food < 25) g.say('The market stalls stand empty. There is no food to be had.');
        else this.opening = { shop: 'market' };
        break;
      case 'F':
        if (openShop(g, 'smithy')) this.opening = { shop: 'smithy' };
        else g.say(this.describe(0, 0, 'F') ?? 'The forge is cold.');
        break;
      case '_':
        if (openShop(g, 'inn') && this.loc === 'millbrook') this.opening = { shop: 'inn' };
        break;
      case 'o': {
        const p = g.w.player;
        const healed = Math.min(1, p.maxHp - p.hp);
        p.hp += healed;
        g.say(`You draw a cup of cold water from the well.${healed ? ' (+1 HP)' : ''}`);
        break;
      }
      case '~':
        g.say('The water is cold and deep.');
        break;
      case 'A':
        g.say(this.hostiles.length ? 'Rough canvas, patched and smoke-stained. Someone is snoring inside.' : 'An empty tent, flapping in the wind.');
        break;
      case '|':
        if (this.kind === 'wild') g.say('A palisade of sharpened stakes. The trail (·) runs through a gap in it.');
        break;
      case 'x':
        g.say(this.hostiles.length ? 'A cookfire. Something that was once a rabbit turns on the spit.' : 'Cold ashes.');
        break;
    }
  }

  /** Use whatever is next to you: talk, trade, drink, or take the road you're standing on. */
  interact() {
    if (this.g.w.pending) return this.g.say(this.g.w.pending.prompt);
    const near = DIRS.map(([dx, dy]) => ({ x: this.px + dx, y: this.py + dy }));
    const person = near.map((p) => this.actorAt(p.x, p.y)).find((a) => a?.kind === 'npc');
    if (person) return void (this.opening = { talk: person.id });
    const thing = near.map((p) => this.grid.get(p.x, p.y)).find((c) => 'SF_o'.includes(c));
    if (thing) return this.bump(thing);
    const exit = this.exits.find((e) => e.x === this.px && e.y === this.py);
    if (exit) return this.offerTravel(exit.to);
    if (this.kind === 'dungeon' && this.grid.get(this.px, this.py) === '<' && this.level === 1) return this.offerTravel(this.dungeon!.exitTo);
    this.g.say("There's nothing here to use. (Walk into people and things to use them.)");
  }

  /**
   * One step of walking toward a clicked spot. If someone or something is there, stops beside it and
   * walks into it (talk, trade, fight). Returns 'stepped' to keep going, anything else to stop.
   */
  walkStep(tx: number, ty: number): 'stepped' | 'arrived' | 'blocked' {
    if (this.px === tx && this.py === ty) return 'arrived';
    const target = this.actorAt(tx, ty);
    const solid = !this.passable(tx, ty) || !!target;
    const adjacent = Math.abs(this.px - tx) + Math.abs(this.py - ty) === 1;
    if (solid && adjacent) {
      this.move(tx - this.px, ty - this.py);
      return 'arrived';
    }
    const field = distanceField(this.grid, { x: tx, y: ty }, (x, y) => this.passable(x, y) || (x === tx && y === ty));
    const here = field[this.grid.idx(this.px, this.py)];
    if (here < 0) return 'blocked';
    const next = DIRS.find(([dx, dy]) => {
      const x = this.px + dx;
      const y = this.py + dy;
      return field[this.grid.idx(x, y)] === here - 1 && this.free(x, y);
    });
    if (!next) return 'blocked';
    this.move(next[0], next[1]);
    return this.px === tx && this.py === ty ? 'arrived' : 'stepped';
  }

  private endTurn(minutes: number) {
    this.turnNo++;
    this.g.tick(minutes);
    if (this.g.w.player.location !== this.loc) return; // something moved you (a defeat)
    if (this.kind === 'town') {
      this.syncPeople(false);
      this.updateView();
      if (!this.raidersAct()) return;
      if (!this.monstersAct()) return;
      this.moveTownsfolk();
    } else {
      if (this.wild && this.wild.populationKey(this.g.w) !== this.popKey) this.populate();
      this.updateView();
      if (!this.monstersAct()) return;
    }
    this.companionAct();
    this.moveCritters();
    this.updateView();
    this.streetLife();
  }

  /** Re-read the world after time has passed outside the map (wait, rest, a text command). */
  refresh() {
    this.syncPeople(false);
    if (this.wild && this.wild.populationKey(this.g.w) !== this.popKey) this.populate();
    this.updateView();
  }

  updateView() {
    const w = this.g.w;
    this.visible.fill(0);
    const r = this.sightRadius();
    if (r >= 99) this.visible.fill(1);
    else fieldOfView(this.grid, this.px, this.py, r, this.visible);
    if (this.kind !== 'town') {
      let changed = false;
      for (let i = 0; i < this.visible.length; i++) {
        if (this.visible[i] && !this.seen[i]) {
          this.seen[i] = 1;
          changed = true;
        }
      }
      if (changed) w.maps[this.memKey].seen = Array.from(this.seen, (v) => (v ? '1' : '0')).join('');
    }
    w.player.pos = { loc: this.loc, x: this.px, y: this.py };
  }

  // ---------- Describing ----------

  /** Words for whatever is at (x, y) — and, where the simulation explains it, why it is that way. */
  describe(x: number, y: number, tileOverride?: string): string | undefined {
    const w = this.g.w;
    const g = this.g;
    const loc = g.here;
    if (!tileOverride) {
      if (!this.grid.inside(x, y) || !this.seen[this.grid.idx(x, y)]) return undefined;
      if (x === this.px && y === this.py) return `You. ${w.player.hp}/${w.player.maxHp} HP ${bar(w.player.hp, w.player.maxHp)}`;
      const lit = this.visible[this.grid.idx(x, y)];
      const a = lit ? this.actorAt(x, y) : undefined;
      if (a) return this.describeActor(a);
      const critter = lit ? this.critters.find((c) => c.x === x && c.y === y && !this.critterHidden(c)) : undefined;
      if (critter) return CRITTER_NAMES[critter.kind];
      const pk = lit ? this.pickups.find((p) => p.x === x && p.y === y) : undefined;
      if (pk) {
        return {
          herb: 'Feverwort — pale and bitter. Good against fever, or your own wounds. Walk over it to gather it.',
          chest: 'An old chest, iron-bound. Walk onto it to open it.',
          heirloom: `Something glints in the leaf litter. ${pk.owner ? `Could it be ${w.npcs[pk.owner]?.name}'s lost heirloom?` : ''}`,
          shard: 'Something warm glows in the dark: an ember shard.',
          box: `A strongbox${pk.locked ? ', locked' : ''}. Whatever's in it isn't yours.`,
        }[pk.kind];
      }
      const grave = this.graveAt(x, y);
      if (grave) {
        const n = w.npcs[grave.npc];
        return `Here lies ${n.name}, ${n.role} — ${n.causeOfDeath}. Day ${grave.day}.`;
      }
      if (this.churchyard.some((p) => p.x === x && p.y === y)) return 'The churchyard.';
      if (this.grid.get(x, y) === '+' && this.isLocked(x, y)) return 'A door, locked for the night.';
      const exit = this.exits.find((e) => e.x === x && e.y === y);
      if (exit) {
        const e = loc.exits.find((r) => r.to === exit.to);
        return `The way to ${w.locations[exit.to].name}${e ? ` — ${e.days} day${e.days === 1 ? '' : 's'} on foot` : ''}.`;
      }
      for (const [pt, cells] of Object.entries(this.buildings)) {
        if (!cells.has(this.grid.idx(x, y))) continue;
        const name = cap(this.town!.buildings[pt]);
        const burned = w.flags[`burned:${this.loc}:${pt}`];
        if (typeof burned === 'number') {
          const by = w.flags[`burnedBy:${this.loc}:${pt}`] ?? 'raiders';
          const left = Math.max(0, 25 - (w.day - burned));
          return `${name} — a burned shell. Torched by ${by} on day ${burned}. ${loc.prosperity > 20 ? `Rebuilt in about ${left} days.` : 'No one can afford to rebuild it.'}`;
        }
        const folk = living(w).filter((n) => n.home === this.loc && this.homeOf(n) === pt && !is(n, 'bandit')).map((n) => n.name);
        return folk.length ? `${name}. Home of ${folk.join(' and ')}.` : `${name}.`;
      }
    }
    const c = tileOverride ?? this.grid.get(x, y);
    switch (c) {
      case 'S':
        return loc.food >= 25 ? `Market stalls. Food is ${foodPrice(loc.food)}g — prices rise as the stores fall.` : `Empty market stalls. ${loc.name}'s stores are nearly gone.`;
      case 'F': {
        const smith = living(w).find((n) => n.role === 'smith' && n.home === this.loc);
        if (this.forgeLit()) return `${smith!.name}'s forge, glowing hot. Walk into it to trade.`;
        const dead = Object.values(w.npcs).find((n) => n.role === 'smith' && !n.alive);
        if (!smith && dead) return `A cold forge. ${dead.name} is dead — ${dead.causeOfDeath}.`;
        if (smith && smith.location !== this.loc) return `A cold forge. ${smith.name} isn't in town.`;
        return 'The forge is banked for the night.';
      }
      case '"':
        return loc.food >= 35 ? 'Wheat, ripening.' : `Withered crops. ${loc.name} is going hungry.`;
      case 'o':
        return 'The well. Walk into it for a drink.';
      case '~':
        return 'Water, cold and deep.';
      case 'T':
        return 'Old trees.';
      case '_':
        return this.loc === 'millbrook' ? 'The inn counter. Walk into it for a bed.' : 'A table.';
      case 'A':
        return this.hostiles.length ? 'A bandit tent.' : 'An abandoned tent.';
      case 'x':
        return this.hostiles.length ? 'A cookfire.' : 'Cold ashes.';
      case '^':
        return 'Sheer rock.';
      case '>':
        return 'Stairs leading down, into colder air.';
      case '<':
        return this.level === 1 ? 'Stairs up, to daylight.' : 'Stairs leading up.';
      case '%':
        return 'Old bones.';
      case '|':
        return this.kind === 'wild' ? 'A palisade of sharpened stakes.' : 'A fence.';
      case '-':
        return 'A fence.';
    }
    if (this.town) {
      for (const [m, p] of Object.entries(this.points)) {
        if (Math.abs(p.x - x) + Math.abs(p.y - y) <= 1 && !this.town.buildings[m]) return cap(this.town.points[m]) + '.';
      }
    }
    return undefined;
  }

  private describeActor(a: Actor): string {
    const w = this.g.w;
    if (a.kind === 'monster') {
      const state = a.carrying ? ' — running off with stolen grain' : a.fled ? ' — fleeing' : a.awake ? '' : " — hasn't noticed you";
      return `${cap(a.name)} ${bar(a.hp, a.maxHp)}${state}`;
    }
    const n = w.npcs[a.id];
    const bits = [`${n.name}, ${n.role}`];
    const st = n.status.filter((s) => !['displaced', 'returned'].includes(s));
    if (st.length) bits.push(st.join(', '));
    if (w.player.met.includes(n.id)) bits.push(feelingWord(n.opinion));
    if (n.spouse) bits.push(w.npcs[n.spouse].alive ? `married to ${w.npcs[n.spouse].name}` : `widowed (${w.npcs[n.spouse].name})`);
    const r = romanceOf(w, n);
    if (r) bits.push(r.stage === 'betrothed' ? `to marry ${partnerIn(w, r, n.id).name} on day ${r.weddingDay}` : `courting ${partnerIn(w, r, n.id).name}`);
    for (const f of feudsOf(w, n)) bits.push(`feuding with ${w.npcs[otherSide(f, n.id)].name}`);
    if (n.request && n.request.progress < this.g.content.requests[n.request.kind].goal) bits.push(n.request.accepted ? 'waiting on your promise' : 'wants a word');
    if (a.ally && n.fighter) bits.push(`travelling with you ${bar(n.fighter.hp, n.fighter.maxHp)}`);
    if (w.flags[`known:${n.id}`]) bits.push('one of the Kindled');
    const chat = this.chatter.get(a.id);
    if (chat) bits.push(`talking with ${w.npcs[chat.with].name} ${chat.topic}`);
    else if (this.kind === 'town') bits.push(this.activity(n).label);
    return bits.join(' · ');
  }

  // ---------- Drawing ----------

  private forgeLit() {
    const smith = living(this.g.w).find((n) => n.role === 'smith' && n.location === this.loc);
    return !!smith && this.hour >= 7 && this.hour < 19 && !this.burned('g');
  }

  private burnedAt(i: number) {
    for (const [pt, cells] of Object.entries(this.buildings)) if (this.burned(pt) && cells.has(i)) return true;
    return false;
  }

  private graveAt(x: number, y: number) {
    if (!this.churchyard.length) return undefined;
    const graves = this.g.w.graves.filter((gr) => gr.loc === this.loc);
    // Graves fill the churchyard in rows, leaving the path from the gate clear.
    const plots = this.churchyard.filter((p) => p.x % 2 === 0 && !(p.x === this.points.y.x));
    const i = plots.findIndex((p) => p.x === x && p.y === y);
    return i >= 0 ? graves[i] : undefined;
  }

  private wallGlyph(x: number, y: number) {
    const wall = (c: string) => c === '#' || c === '+';
    const g = this.grid;
    const k = (wall(g.get(x, y - 1)) ? 1 : 0) | (wall(g.get(x + 1, y)) ? 2 : 0) | (wall(g.get(x, y + 1)) ? 4 : 0) | (wall(g.get(x - 1, y)) ? 8 : 0);
    return WALLS[k];
  }

  /** Solid rock is blank; only its face (next to open ground) is drawn, as hatched stone. */
  private rockFace(x: number, y: number, rock: string): Cell {
    for (const [dx, dy] of NEIGHBOURS8) if (this.grid.get(x + dx, y + dy) !== rock && this.grid.inside(x + dx, y + dy)) return { ch: '▒', tone: 'mid' };
    return { ch: ' ', tone: 'ink' };
  }

  /** The ground itself, before people and lighting. */
  terrain(x: number, y: number): Cell {
    const c = this.grid.get(x, y);
    const h = hash(x, y);
    const loc = this.g.here;

    if (this.kind === 'dungeon') {
      if (c === '#') return this.rockFace(x, y, '#');
      if (c === '.') return { ch: '·', tone: 'faint' };
      if (c === '%') return { ch: h % 2 ? ',' : '%', tone: 'faint' };
      return { ch: c, tone: 'bold' }; // stairs
    }
    if (this.kind === 'wild') {
      switch (c) {
        case '^':
          return this.rockFace(x, y, '^');
        case 'A':
          return { ch: '▲', tone: 'ink' };
        case 'x':
          return this.hostiles.length ? { ch: '☼', tone: 'ember' } : { ch: '∴', tone: 'faint' };
        case '|':
          return { ch: '║', tone: 'ink' };
      }
    }

    if (this.burnedAt(this.grid.idx(x, y))) {
      if (c === '#' || c === '+') return { ch: '░', tone: 'mid' };
      return { ch: h % 3 ? '▒' : '░', tone: 'faint' };
    }
    if (this.graveAt(x, y)) return { ch: '†', tone: 'ink' };
    if (this.festive && (c === ' ' || c === ':')) {
      const s = this.points[this.town!.social];
      if (s && Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) <= 4 && h % 4 === 0) return { ch: '*', tone: 'mid' };
    }
    switch (c) {
      case '#':
        return { ch: this.wallGlyph(x, y), tone: 'ink' };
      case '+':
        return { ch: '∩', tone: 'ink' };
      case '.':
        return { ch: ' ', tone: 'ink' };
      case ':':
        return { ch: this.isExit(x, y) ? '◇' : '·', tone: 'mid' };
      case ' ':
        if (this.g.w.weather === 'snow' && h % 5 === 0) return { ch: '·', tone: 'faint' };
        return { ch: h % 17 === 0 ? "'" : h % 17 === 1 ? ',' : ' ', tone: 'faint' };
      case 'T':
        return { ch: h % 3 === 0 ? '♠' : '♣', tone: 'ink' };
      case '~':
        return { ch: h % 3 === 0 ? '~' : '≈', tone: 'mid' };
      case '"': // crops wither in a famine
        return loc.food >= 35 ? { ch: '"', tone: 'mid' } : { ch: h % 2 ? ',' : ' ', tone: 'faint' };
      case 'o':
        return { ch: 'o', tone: 'ink' };
      case '_':
        return { ch: '╤', tone: 'ink' };
      case 'F':
        return this.forgeLit() ? { ch: '☼', tone: 'ember' } : { ch: '▲', tone: 'faint' };
      case 'S':
        return loc.food >= 25 ? { ch: '■', tone: 'ink' } : { ch: '□', tone: 'faint' };
      case '=':
        return { ch: '═', tone: 'mid' };
      case '-':
        return { ch: '─', tone: 'mid' };
      case '|':
        return { ch: '│', tone: 'mid' };
      default:
        return { ch: c, tone: 'ink' };
    }
  }

  /** The ground at (x, y) as you know it: lit, remembered (dim), or unknown (blank). No one standing on it. */
  ground(x: number, y: number): Cell {
    const i = this.grid.idx(x, y);
    if (!this.seen[i]) return { ch: ' ', tone: 'ink' };
    const t = this.terrain(x, y);
    return this.visible[i] ? t : { ch: t.ch, tone: 'dim' };
  }

  /** Everything that stands on the ground and can be seen: you, people, foes, animals, things to gather. */
  drawables(): Drawable[] {
    const out: Drawable[] = [];
    const lit = (x: number, y: number) => this.visible[this.grid.idx(x, y)] === 1;
    const PICK: Record<PickupKind, [string, Tone]> = { herb: ['*', 'bold'], chest: ['¤', 'bold'], heirloom: ['♦', 'bold'], shard: ['◆', 'ember'], box: ['¤', 'mid'] };
    for (const p of this.pickups) if (lit(p.x, p.y)) out.push({ id: p.id, x: p.x, y: p.y, ch: PICK[p.kind][0], tone: PICK[p.kind][1], kind: 'pickup' });
    this.critters.forEach((c, i) => {
      if (lit(c.x, c.y) && !this.critterHidden(c)) out.push({ id: `critter${i}`, x: c.x, y: c.y, ch: c.ch, tone: 'mid', kind: 'critter' });
    });
    for (const a of this.actors) {
      if (!lit(a.x, a.y)) continue;
      out.push({ id: a.id, x: a.x, y: a.y, ch: a.glyph, tone: a.kind === 'monster' && a.awake && !a.fled ? 'ember' : 'bold', kind: a.kind });
    }
    out.push({ id: '@', x: this.px, y: this.py, ch: '@', tone: 'bold', kind: 'player' });
    return out;
  }

  /** Smoke, sparks, embers and lights, for the renderer to animate. */
  ambient(): Ambient {
    const w = this.g.w;
    const out: Ambient = { smoke: [], sparks: [], embers: [], lights: [] };
    const h = this.hour;
    const outdoorsDark = this.kind !== 'dungeon' && (this.night || h < 7 || h >= 19);
    if (this.kind === 'town') {
      for (const [pt, top] of Object.entries(this.chimneys)) {
        const burned = w.flags[`burned:${this.loc}:${pt}`];
        if (typeof burned === 'number') {
          if (w.day - burned <= 2) {
            out.smoke.push({ x: top.x, y: top.y });
            const cells = [...this.buildings[pt]];
            for (let k = 0; k < 4; k++) {
              const i = cells[(k * 7) % cells.length];
              out.embers.push({ x: i % this.grid.w, y: Math.floor(i / this.grid.w) });
            }
          }
          continue;
        }
        const occupied = this.actors.some((a) => a.kind === 'npc' && this.buildings[pt].has(this.grid.idx(a.x, a.y)));
        const hearth = (pt === 'i' || (pt === 'g' && this.forgeLit())) || (occupied && (h < 9 || h >= 17));
        if (hearth) out.smoke.push({ x: top.x, y: top.y - 1 });
        if (occupied && outdoorsDark && h < 23) {
          const door = [...this.buildings[pt]].map((i) => ({ x: i % this.grid.w, y: Math.floor(i / this.grid.w) })).find((p) => this.grid.get(p.x, p.y) === '+');
          if (door) out.lights.push({ ...door, r: 2.5 });
        }
      }
      if (this.forgeLit()) {
        const f = this.grid.cells.indexOf('F');
        if (f >= 0) {
          out.sparks.push({ x: f % this.grid.w, y: Math.floor(f / this.grid.w) });
          out.lights.push({ x: f % this.grid.w, y: Math.floor(f / this.grid.w), r: 4 });
        }
      }
      if (this.festive && this.points[this.town!.social]) out.lights.push({ ...this.points[this.town!.social], r: 5 });
    }
    if (this.kind === 'wild' && this.hostiles.length) {
      this.grid.cells.forEach((c, i) => {
        if (c !== 'x') return;
        const p = { x: i % this.grid.w, y: Math.floor(i / this.grid.w) };
        out.smoke.push(p);
        out.lights.push({ ...p, r: 5 });
        out.sparks.push(p);
      });
    }
    if (outdoorsDark) out.lights.push({ x: this.px, y: this.py, r: this.kind === 'town' ? 4.5 : 3.5 });
    return out;
  }

  /** Text-only rendering, for tools and tests. */
  display(x: number, y: number): Cell {
    const d = this.drawables().find((a) => a.x === x && a.y === y && a.kind !== 'critter');
    return d ? { ch: d.ch, tone: d.tone } : this.ground(x, y);
  }
}
