// The walkable view of a location: a hand-drawn town, a generated dungeon level, or a generated wild place.
// Player-facing but UI-agnostic — a renderer asks for ground(), drawables(), barks and ambient() sources;
// input calls move() / wait() / interact() / walkStep().
// Walking moves the clock a minute per step; the daily simulation runs when midnight passes.

import { dayOfSeason, seasonOf } from '../content/rules/calendar.ts';
import { burgled } from './standing.ts';
import { closeLead, leadFor } from '../content/leads.ts';
import { makeItem } from '../content/items.ts';
import type { DungeonDef, MonsterSpec, PickupKind, Point, TownDef, WildDef, WildLayout } from '../engine/map.ts';
import { DIRS, Grid, PASSABLE, buildingRegion, distanceField, fieldOfView, parseTown } from '../engine/map.ts';
import { INSIDE_WALK } from '../engine/interior.ts';
import type { InteriorPlan } from '../engine/interior.ts';
import { Rng } from '../engine/rng.ts';
import type { NPC } from '../engine/types.ts';
import { is, living, news, record } from '../engine/world.ts';
import { defeat } from './combat.ts';
import { commitCrime } from './crime.ts';
import { gain } from './gear.ts';
import type { ShopKind } from './conversation.ts';
import type { Game } from './game.ts';
import { openShop } from './shop.ts';
import { NIGHT_SIGHT, DUNGEON_SIGHT } from './scene/util.ts';
import * as companions from './scene/companions.ts';
import * as thievery from './scene/thievery.ts';
import * as townsfolk from './scene/townsfolk.ts';
import * as raids from './scene/raids.ts';
import * as places from './scene/places.ts';
import * as fighting from './scene/fighting.ts';
import * as look from './scene/look.ts';
import * as buildings from './scene/buildings.ts';
import * as interior from './scene/interior.ts';
import * as props from './scene/props.ts';
import * as lamps from './scene/lamps.ts';
import * as fire from './scene/fire.ts';
import * as firebug from './scene/firebug.ts';
import * as use from './scene/use.ts';
import * as sight from './scene/sight.ts';
import * as stealth from './scene/stealth.ts';
import { torchLit } from './torch.ts';
import { guildProgress } from './guild.ts';

export type Tone = 'ink' | 'mid' | 'faint' | 'bold' | 'dim' | 'ember';
export interface Cell {
  ch: string;
  tone: Tone;
}

export type Spec = MonsterSpec & { npc?: string; raider?: boolean };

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
  bucket?: boolean; // fighting a fire: carrying water to it
  held?: number; // grappled: turns before they break free
  prone?: number; // tripped: turns before they're up
  dazed?: boolean; // tripped or stunned: your next blow lands harder
  disarmed?: boolean; // their weapon knocked away: they hit softer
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
export type Opening = { talk: string } | { shop: ShopKind } | { use: Point };
/** A floating number or word over the map, for one turn. */
export interface Effect {
  x: number;
  y: number;
  text: string;
  kind: 'hit' | 'hurt' | 'heal';
  by?: string; // who struck the blow ('@' for you), so the picture can lunge
}
export interface Drawable {
  id: string;
  x: number;
  y: number;
  ch: string;
  tone: Tone;
  kind: 'player' | 'npc' | 'monster' | 'critter' | 'pickup' | 'body';
  bucket?: boolean; // carrying a pail of water
  holding?: 'torch'; // something lit in hand
  intent?: 'strike' | 'close' | 'flee' | 'stunned'; // what a foe means to do next
  aware?: 'suspicious' | 'noticed'; // how much they've noticed you, while you sneak
  crouched?: boolean; // you, sneaking
}
export interface Ambient {
  smoke: Point[];
  sparks: Point[];
  embers: Point[];
  /** Pools of light; `kind` warms them and says where the flame sits (a lamp's is up on its post). */
  lights: Array<Point & { r: number; kind?: 'lamp' | 'lantern' | 'fire' | 'torch' }>;
  /** Things burning: where, and how fiercely (0–100). */
  flames?: Array<Point & { heat: number }>;
  /** Indoors: how dark it is away from the lights (0 = broad day). */
  darkness?: number;
}

export class Scene {
  g: Game;
  loc: string;
  kind: 'town' | 'dungeon' | 'wild' | 'interior' = 'town';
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
  town?: TownDef;
  dungeon?: DungeonDef;
  wild?: WildDef;
  layout?: WildLayout;
  popKey = '';
  buildings: Record<string, Set<number>> = {};
  chimneys: Record<string, Point> = {};
  /** Lamps, barrels, woodpiles, bushes: what stands about the town, by cell. */
  props = new Map<number, props.Prop>();
  /** Street lamps burning, by cell. */
  lit = new Set<number>();
  /** Whatever's on fire: a prop or a field cell (`c:<cell>`) or a building (`b:<spot>`). */
  blazes = new Map<string, fire.Blaze>();
  /** The bell's been rung for a fire. */
  fireAlarm = false;
  /** You're carrying a pail of water; and how many you've thrown on this fire. */
  playerBucket = false;
  fireHelp = 0;
  fireSetByYou = false;
  /** How clearly you see each cell (0–1): line of sight, light, and which way you face. */
  view = new Float32Array(1);
  /** Something you just did with your hands (eat, stow, light), for the picture to show. */
  gesture?: { kind: 'eat' | 'stow' | 'light'; turn: number };
  /** What you can hear but not see. */
  heard: sight.Heard[] = [];
  /** When each loud thing was last mentioned in the log, by actor id. */
  announced = new Map<string, number>();
  /** How aware each person and beast is of you (0–100), which way they last looked, and where they were. */
  aware = new Map<string, number>();
  facings = new Map<string, [number, number]>();
  lastPos = new Map<string, [number, number]>();
  sneakSteps = 0;
  /** How much light falls where you stand (0–1), for being seen. */
  lightOnYou = 1;
  /** People knocked senseless, and the world-minute they come round. */
  outCold = new Map<string, number>();
  /** The way you last moved (or tried to): what E uses first. */
  facing?: [number, number];
  /** World time at the last turn on the map, to notice hours that passed without turns. */
  tickedAt = 0;
  /** What you set alight (for the blame, if nobody saw). */
  arsonWhat?: string;
  /** Bumped whenever the walkable ground changes, so cached routes are worked out afresh. */
  pathVersion = 0;
  churchyard: Point[] = [];
  up?: Point;
  down?: Point;
  rooms: Array<{ x: number; y: number; w: number; h: number }> = [];
  syncedDay = -1;
  unlocked = new Set<string>(); // doors you've picked tonight
  doorOf = new Map<number, string>(); // door cell -> building spot
  panicUntil = -1; // after violence, folk run for home
  lawCame = false;
  lastBark = new Map<string, number>();
  belled = '';
  raid?: { day: number; total: number; looted: number; killed: number; kind: 'bandits' | 'wights' };
  feudScene?: { a: string; b: string; until: number };
  // ---- buildings (town) ----
  /** The town as drawn, before the roofs went on. */
  floorPlan?: Grid;
  doors: Record<string, Point> = {};
  doorFronts: Record<string, Point> = {};
  cellBuilding = new Map<number, string>();
  /** Who's indoors, and in which building. */
  indoors = new Map<string, string>();
  /** Neighbours calling at your house, and until which turn. */
  visits = new Map<string, number>();
  /** You're inside one of the buildings; the town carries on without you on its streets. */
  away = false;
  // ---- inside a building ----
  parent?: Scene;
  building?: string;
  plan?: InteriorPlan;
  /** Someone woke and caught you here tonight. */
  woke = false;

  static supports(g: Game, loc: string): boolean {
    return !!(g.content.townFor(g.w, loc) || g.content.dungeons[loc] || g.content.wilds[loc]);
  }

  constructor(g: Game, from?: string, inside?: { parent: Scene; pt: string }) {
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
    if (inside) {
      interior.setupInterior(this, inside.parent, inside.pt);
      this.updateView();
      return;
    }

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
      this.floorPlan = new Grid([]);
      Object.assign(this.floorPlan, { w: this.grid.w, h: this.grid.h, cells: [...this.grid.cells] });
      buildings.findDoors(this);
      buildings.roofOver(this);
      props.decorate(this);
      fire.applyBurns(this);
      lamps.settleLamps(this);
      const n = this.grid.w * this.grid.h;
      this.visible = new Uint8Array(n);
      this.seen = new Uint8Array(n).fill(1); // you know your way around a town
      this.placePlayer(saved, from, this.points[this.town.spawn]);
      if (!this.passable(this.px, this.py)) {
        // An older save left you standing where there's now a roof: you step out of the door.
        const pt = this.cellBuilding.get(this.grid.idx(this.px, this.py));
        const p = this.nearestFree((pt && this.doorFronts[pt]) || this.points[this.town.spawn], true);
        this.px = p.x;
        this.py = p.y;
      }
      this.syncPeople(true);
    } else if (this.wild) {
      this.kind = 'wild';
      this.layout = this.wild.layout(w.seed);
      this.grid = this.layout.grid;
      this.exits = this.layout.exits;
      this.loadSeen();
      props.decorate(this);
      this.placePlayer(saved, from, this.layout.spawn);
      if (!this.passable(this.px, this.py)) {
        const p = this.nearestFree({ x: this.px, y: this.py }, true);
        [this.px, this.py] = [p.x, p.y];
      }
      this.populate();
    } else {
      this.kind = 'dungeon';
      const mem = (w.maps[this.loc] ??= {});
      this.enterLevel(saved ? (mem.level ?? 1) : 1, 'down', saved);
      if (!torchLit(w)) g.say(w.player.goods.torch ? "It's pitch dark in here. (T to light a torch.)" : "It's pitch dark in here, and you've no torch. You'll be feeling your way.");
    }
    this.spawnCritters();
    this.addCompanion(true);
    this.updateView();
    this.tickedAt = this.now;
  }

  // ---------- Your companion ----------

  addCompanion(arriving: boolean) { return companions.addCompanion(this, arriving); }

  get allyActor() {
    return this.actors.find((a) => a.ally);
  }

  companionAct() { return companions.companionAct(this); }

  hitAlly(m: Actor): boolean { return companions.hitAlly(this, m); }

  // ---------- Locks, strongboxes, light fingers ----------

  isLocked(x: number, y: number): boolean { return thievery.isLocked(this, x, y); }

  placeStrongboxes() { return thievery.placeStrongboxes(this); }

  offerPick(t: Point & { what: 'door' | 'chest' | 'box' }) { return thievery.offerPick(this, t); }

  pickLock(t: Point & { what: 'door' | 'chest' | 'box' }) { return thievery.pickLock(this, t); }

  buildingAt(x: number, y: number): string | undefined { return thievery.buildingAt(this, x, y); }

  pickpocket(id: string) { return thievery.pickpocket(this, id); }

  attackPerson(id: string) { return thievery.attackPerson(this, id); }

  provoke(id: string) { return thievery.provoke(this, id); }

  pacify(id: string) { return thievery.pacify(this, id); }

  placePlayer(saved: Point | undefined, from: string | undefined, fallback: Point) {
    const exit = from ? this.exits.find((e) => e.to === from) : undefined;
    const start = saved ?? this.nearestFree(exit ?? fallback, true);
    this.px = start.x;
    this.py = start.y;
  }

  /** Open ground inside a fence, starting from a point. */
  enclosure(p: Point): Point[] {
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
  get now() {
    return this.g.w.day * 1440 + this.g.w.minute;
  }

  passable(x: number, y: number) {
    return (this.kind === 'interior' ? INSIDE_WALK : PASSABLE).has(this.grid.get(x, y)) && !props.solidProp(this.props.get(this.grid.idx(x, y)));
  }
  actorAt(x: number, y: number) {
    return this.actors.find((a) => a.x === x && a.y === y);
  }
  free(x: number, y: number) {
    return this.passable(x, y) && !this.actorAt(x, y) && (this.away || !(x === this.px && y === this.py));
  }
  isExit(x: number, y: number) {
    return this.exits.some((e) => e.x === x && e.y === y);
  }
  get hostiles() {
    return this.actors.filter((a) => a.kind === 'monster');
  }
  /** Somewhere with townsfolk going about their day: a town, or inside one of its buildings. */
  get peopled() {
    return this.kind === 'town' || this.kind === 'interior';
  }
  get raiding() {
    return !!this.raid;
  }

  /** Closest walkable, unoccupied cell to p. */
  nearestFree(p: Point, avoidExits: boolean): Point {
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
  randomOpen(rng: Rng, minDist = 10): Point {
    const cells: Point[] = [];
    for (let y = 1; y < this.grid.h - 1; y++) {
      for (let x = 1; x < this.grid.w - 1; x++) {
        if (this.passable(x, y) && Math.abs(x - this.px) + Math.abs(y - this.py) > minDist) cells.push({ x, y });
      }
    }
    return rng.pick(cells) ?? { x: this.px, y: this.py };
  }

  burned(pt: string) {
    return this.g.w.flags[`burned:${this.loc}:${pt}`] !== undefined;
  }

  /** A wedding in the last day, or one about to happen; a harvest feast; the fair at each season's turning. */
  get festive(): boolean {
    if (this.kind !== 'town') return false;
    const w = this.g.w;
    if (w.flags[`feast:${this.loc}`] === w.day) return true;
    if (dayOfSeason(w.day) === 1 && this.g.here.food >= 30 && this.g.here.safety >= 30) return true;
    const last = w.flags[`wedding:${this.loc}`];
    if (typeof last === 'number' && w.day - last <= 1) return true;
    return w.romances.some((r) => r.stage === 'betrothed' && r.weddingDay! - w.day <= 1 && w.npcs[r.a].home === this.loc);
  }

  /** Who is being buried here today, if anyone. */
  get funeral(): string | undefined {
    const w = this.g.w;
    if (w.flags[`funeral:${this.loc}`] !== w.day) return undefined;
    const names = w.graves.filter((gr) => gr.loc === this.loc && gr.day >= w.day - 1).map((gr) => w.npcs[gr.npc].name);
    return names.length ? names.join(' and ') : undefined;
  }

  /** People and creatures you can currently see. */
  inSight(): Actor[] {
    return this.actors.filter((a) => this.sees(a.x, a.y));
  }

  /** Can you make out what's at (x, y) — in line, in light, and in the direction you're looking? */
  sees(x: number, y: number): boolean {
    return this.grid.inside(x, y) && this.view[this.grid.idx(x, y)] >= sight.SEEN;
  }

  sightRadius(): number {
    const w = this.g.w;
    const fog = w.weather === 'fog' ? 3 : w.weather === 'storm' ? 1 : 0;
    // How far a line of sight runs; light and which way you face decide the rest (see scene/sight.ts).
    if (this.kind === 'dungeon') return DUNGEON_SIGHT + 2;
    if (this.kind === 'interior') return 99; // walls are what stop you seeing
    if (this.kind === 'town') return w.weather === 'fog' ? 10 : 18;
    return Math.max(this.wild!.sight.day, 10) - fog;
  }

  // ---------- Townsfolk ----------

  homeOf(n: NPC): string { return townsfolk.homeOf(this.parent ?? this, n); }

  baseTarget(n: NPC): string { return townsfolk.baseTarget(this, n); }

  activity(n: NPC): { spot: string; label: string } { return townsfolk.activity(this.parent ?? this, n); }

  lawWants(n: NPC): boolean { return townsfolk.lawWants(this, n); }

  approaching(n: NPC): boolean { return townsfolk.approaching(this, n); }

  targetFor(n: NPC): Point { return townsfolk.targetFor(this, n); }

  syncPeople(reposition: boolean) { return townsfolk.syncPeople(this, reposition); }

  moveTownsfolk() { return townsfolk.moveTownsfolk(this); }

  // ---------- Buildings ----------

  background() { return buildings.background(this); }

  // ---------- Talk in the street ----------

  say(a: Actor, text: string, turns = 6) { return townsfolk.say(this, a, text, turns); }

  streetLife() { return townsfolk.streetLife(this); }

  // ---------- Raids, live ----------

  checkRaid() { return raids.checkRaid(this); }

  raidersAct(): boolean { return raids.raidersAct(this); }

  nearestExit(m: Point): Point { return raids.nearestExit(this, m); }

  stepAlong(m: Actor, field: Int16Array, dir: 1 | -1) { return raids.stepAlong(this, m, field, dir); }

  resolveRaid(abandoned: boolean) { return raids.resolveRaid(this, abandoned); }

  abandon() {
    fire.abandonFires(this);
    return raids.abandon(this);
  }

  // ---------- Animals ----------

  spawnCritters() { return places.spawnCritters(this); }

  moveCritters() { return places.moveCritters(this); }

  critterHidden(c: Critter) { return places.critterHidden(this, c); }

  // ---------- Wild places ----------

  populate() { return places.populate(this); }

  loadSeen() { return places.loadSeen(this); }

  // ---------- Dungeon ----------

  get memKey() {
    return this.kind === 'dungeon' ? `${this.loc}:${this.level}` : this.loc;
  }

  enterLevel(level: number, arriving: 'down' | 'up', at?: Point) { return places.enterLevel(this, level, arriving, at); }

  // ---------- Fighting ----------

  attack(m: Actor) { return fighting.attack(this, m); }

  defeated(m: Actor) { return fighting.defeated(this, m); }

  hitPlayer(m: Actor): boolean { return fighting.hitPlayer(this, m); }

  monstersAct(): boolean { return fighting.monstersAct(this); }

  // ---------- Player actions ----------

  move(dx: number, dy: number) {
    const w = this.g.w;
    if (w.pending) {
      this.g.say(w.pending.prompt);
      return;
    }
    this.prompt = undefined;
    if (dx || dy) this.facing = [dx, dy];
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
      const lost = this.kind === 'wild' ? leadFor(this.g.w, a.id) : undefined;
      if (lost?.kind === 'lost') {
        this.actors = this.actors.filter((x) => x !== a);
        this.g.say(...closeLead(this.g.w, lost.id));
        return this.endTurn(1);
      }
      this.hintUse(nx, ny); // people are talked to (and worse) with E, like everything else
      return;
    }
    if (a) {
      this.attack(a);
      this.endTurn(1);
      return;
    }
    // Things don't do anything just because you walk into them: E (or a click) asks what you'd like to do.
    const blaze = this.kind === 'town' && this.grid.inside(nx, ny) ? fire.burningAt(this, nx, ny) : undefined;
    if (blaze) return this.hintUse(nx, ny);
    if (!this.passable(nx, ny)) {
      if (use.usableAt(this, nx, ny)) return this.hintUse(nx, ny);
      this.bump(this.grid.get(nx, ny));
      return;
    }
    if (this.grid.get(nx, ny) === '+' && this.isLocked(nx, ny)) return this.hintUse(nx, ny);
    const into = this.kind === 'town' ? this.doorOf.get(this.grid.idx(nx, ny)) : undefined;
    if (into && this.doors[into] && !this.burned(into)) return this.g.enterBuilding(into);
    if (this.kind === 'interior' && this.grid.get(nx, ny) === 'E') return this.g.leaveBuilding();
    this.px = nx;
    this.py = ny;
    if (!stealth.sneaking(this)) this.sounds.push(`step:${this.footing(nx, ny)}`);
    this.moved = true;
    const critter = this.critters.find((c) => c.x === nx && c.y === ny);
    if (critter) {
      const hop = DIRS.map(([ddx, ddy]) => ({ x: nx + ddx, y: ny + ddy })).find((p) => this.free(p.x, p.y));
      if (hop) Object.assign(critter, hop);
      if (critter.kind === 'chicken' && this.g.rng.chance(0.3)) this.g.say('The chicken flaps indignantly out of your way.');
    }
    const tile = this.grid.get(nx, ny);
    const pick = this.pickups.find((p) => p.x === nx && p.y === ny);
    if (pick && (pick.kind === 'chest' || pick.kind === 'box')) this.hintUse(nx, ny);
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
    // A made road is quick going in town: every other step on it costs no time.
    const road = this.kind === 'town' && (tile === ':' || tile === '=') && !stealth.sneaking(this);
    this.stride = road ? !this.stride : false;
    this.endTurn(road && this.stride ? 0 : stealth.stepMinutes(this));
  }

  /** Alternates on roads, so walking them costs half the time. */
  stride = false;

  /** Pick up what you've walked onto. */
  take(p: Scene['pickups'][number]) {
    const w = this.g.w;
    this.gestureNow('stow');
    this.pickups = this.pickups.filter((x) => x !== p);
    (w.maps[this.memKey].killed ??= []).push(p.id);
    if (p.kind === 'herb') return void this.g.say(this.wild!.onPickup(w));
    if (p.id.startsWith('lead:')) {
      this.g.say(...closeLead(w, Number(p.id.slice(5))));
      return gain(this.g, makeItem(w, this.g.rng, 2), 'and');
    }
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
      guildProgress(this.g, 'box', { loc: this.loc, house: p.owner }, seen);
      burgled(w, this.loc, p.owner!);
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
  /** A minute goes by while you stand still (the clock ticking on its own). */
  idle() {
    if (this.g.w.pending || this.prompt) return;
    this.effects = [];
    this.sounds = [];
    this.endTurn(1);
  }

  /**
   * A fight is on: something hostile is awake, not running, and near. The clock stops ticking on its own and
   * waits for you, turn by turn.
   */
  get inCombat(): boolean {
    if (this.kind === 'interior') return false;
    return this.hostiles.some((m) => m.awake && !m.fled && Math.hypot(m.x - this.px, m.y - this.py) <= 9);
  }

  /** What a foe means to do next, for the icon over its head. */
  intentOf(m: Actor): 'strike' | 'close' | 'flee' | 'stunned' | undefined {
    if (m.kind !== 'monster' || !m.awake) return undefined;
    if ((m.held ?? 0) > 0 || (m.prone ?? 0) > 0) return 'stunned';
    if (m.fled || m.carrying) return 'flee';
    if (Math.abs(m.x - this.px) + Math.abs(m.y - this.py) === 1) return 'strike';
    return 'close';
  }

  /** You get ready to dodge the next blow. */
  dodge() {
    this.dodging = true;
    this.g.say('You set your feet and watch for the next blow.');
    this.endTurn(1);
  }
  dodging = false;

  wait() {
    if (this.g.w.pending) return this.g.say(this.g.w.pending.prompt);
    this.prompt = undefined;
    this.effects = [];
    this.sounds = [];
    this.endTurn(this.peopled && !this.raid && !this.blazes.size ? 10 : 1);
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

  offerTravel(to: string) {
    const e = this.g.here.exits.find((x) => x.to === to);
    if (!e) return;
    this.prompt = { to };
    const name = this.g.w.locations[to].name;
    this.g.say(`The way to ${name} (${e.days} day${e.days === 1 ? '' : 's'}). Press Y or Enter to set out.${this.raid ? ' (The raiders will have the town to themselves.)' : ''}`);
  }

  /** You walked into something you could use: say what it is, and that E does things with it. */
  hintUse(x: number, y: number) {
    const u = use.usableAt(this, x, y);
    if (!u) return;
    const name = u.name.replace(/^the /, 'The ').replace(/^./, (c) => c.toUpperCase());
    const what = u.options.filter((o) => o.key !== 'examine').slice(0, 3).map((o) => o.label.replace(/…$/, '').toLowerCase());
    this.g.say(`${name}. (E: ${what.length ? what.join(', ') : 'examine'}.)`);
  }

  /** What E would use now, and the things you can do with it. */
  useTarget() { return use.useTarget(this); }
  usableAt(x: number, y: number) { return use.usableAt(this, x, y); }

  /** Show a gesture: eating, stowing something, striking a light. */
  gestureNow(kind: 'eat' | 'stow' | 'light') {
    this.gesture = { kind, turn: (this.gesture?.turn ?? 0) + 1 };
  }

  /** Strike a flint by whatever's beside you. */
  burn(at?: Point) { return fire.playerBurn(this, at); }

  bump(tile: string) {
    const g = this.g;
    if (this.kind === 'interior') {
      if (tile === 'C' && this.plan!.kind === 'inn') {
        if (openShop(g, 'inn')) this.opening = { shop: 'inn' };
        else g.say('No one is minding the counter.');
        return;
      }
      if (tile === 'H') {
        const p = g.w.player;
        const lit = this.describe(0, 0, 'H')!.includes('crackles');
        const healed = lit ? Math.min(1, p.maxHp - p.hp) : 0;
        p.hp += healed;
        return void g.say(lit ? `You warm your hands at the fire.${healed ? ' (+1 HP)' : ''}` : 'The hearth is barely warm.');
      }
      if (tile === 'Q') return void g.say('You stand a moment before the altar. It is very quiet.');
      if (tile !== 'F') {
        const words = this.describe(0, 0, tile);
        if (words && tile !== '#') g.say(words);
        return;
      }
    }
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
        if (this.blazes.size) return fire.fillPail(this);
        const p = g.w.player;
        const healed = Math.min(1, p.maxHp - p.hp);
        p.hp += healed;
        g.say(`You draw a cup of cold water from the well.${healed ? ' (+1 HP)' : ''}`);
        break;
      }
      case '~':
        if (this.blazes.size) return fire.fillPail(this);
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
    const target = use.useTarget(this);
    if (target) return void (this.opening = { use: { x: target.x, y: target.y } });
    const exit = this.exits.find((e) => e.x === this.px && e.y === this.py);
    if (exit) return this.offerTravel(exit.to);
    if (this.kind === 'dungeon' && this.grid.get(this.px, this.py) === '<' && this.level === 1) return this.offerTravel(this.dungeon!.exitTo);
    this.g.say("There's nothing here to use. (Stand beside something — a lamp, the well, a stall, a door — and press E.)");
  }

  /**
   * One step of walking toward a clicked spot. If someone or something is there, stops beside it and
   * walks into it (talk, trade, fight). Returns 'stepped' to keep going, anything else to stop.
   */
  walkStep(tx: number, ty: number): 'stepped' | 'arrived' | 'blocked' {
    // Clicked on a building: make for its door, and go in.
    const pt = this.kind === 'town' ? this.cellBuilding.get(this.grid.idx(tx, ty)) : undefined;
    if (pt && this.doors[pt] && !this.burned(pt)) ({ x: tx, y: ty } = this.doors[pt]);
    if (this.px === tx && this.py === ty) return 'arrived';
    const target = this.actorAt(tx, ty);
    const solid = !this.passable(tx, ty) || !!target;
    const adjacent = Math.abs(this.px - tx) + Math.abs(this.py - ty) === 1;
    if (solid && adjacent) {
      if ((!target || target.kind === 'npc') && use.usableAt(this, tx, ty)) {
        this.facing = [tx - this.px, ty - this.py];
        this.opening = { use: { x: tx, y: ty } };
      } else this.move(tx - this.px, ty - this.py);
      return 'arrived';
    }
    const stepOn = (field: Int16Array) => {
      const here = field[this.grid.idx(this.px, this.py)];
      return here < 0 ? undefined : DIRS.find(([dx, dy]) => field[this.grid.idx(this.px + dx, this.py + dy)] === here - 1 && this.free(this.px + dx, this.py + dy));
    };
    const isGoal = (x: number, y: number) => x === tx && y === ty;
    // The shortest way; or, if someone's standing in it, a way around them.
    const next =
      stepOn(distanceField(this.grid, { x: tx, y: ty }, (x, y) => this.passable(x, y) || isGoal(x, y))) ??
      stepOn(distanceField(this.grid, { x: tx, y: ty }, (x, y) => (this.passable(x, y) && !this.actorAt(x, y)) || isGoal(x, y)));
    if (!next) return 'blocked';
    this.move(next[0], next[1]);
    return this.px === tx && this.py === ty ? 'arrived' : 'stepped';
  }

  /** You stepped this turn (for being heard). */
  moved = false;

  endTurn(minutes: number) {
    this.turnNo++;
    this.g.tick(minutes);
    this.tickedAt = this.now;
    if (this.g.w.player.location !== this.loc) return; // something moved you (a defeat)
    if (this.kind === 'interior') {
      interior.interiorTurn(this);
      this.updateView();
    } else if (this.kind === 'town') {
      this.syncPeople(false);
      this.updateView();
      if (!this.raidersAct()) return;
      if (!this.monstersAct()) return;
      this.moveTownsfolk();
      lamps.catchUpRounds(this, minutes);
      firebug.prowlCatchUp(this, minutes);
      fire.fireTurn(this);
    } else {
      if (this.wild && this.wild.populationKey(this.g.w) !== this.popKey) this.populate();
      this.updateView();
      if (!this.monstersAct()) return;
    }
    this.companionAct();
    this.moveCritters();
    this.updateView();
    stealth.updateAwareness(this, this.moved);
    this.moved = false;
    this.streetLife();
  }

  /** Re-read the world after time has passed outside the map (wait, rest, a text command). */
  refresh() {
    if (this.parent) {
      this.parent.syncPeople(false);
      interior.syncOccupants(this, false);
      return this.updateView();
    }
    this.syncPeople(false);
    // Hours went by off the map (a rest, a shift): the lamplighter did the rounds, and any fire had its way.
    if (this.kind === 'town') lamps.settleLamps(this);
    if (this.blazes.size && this.now - this.tickedAt > 10) fire.abandonFires(this);
    this.tickedAt = this.now;
    if (this.wild && this.wild.populationKey(this.g.w) !== this.popKey) this.populate();
    this.updateView();
  }

  updateView() {
    const w = this.g.w;
    this.visible.fill(0);
    const r = this.sightRadius();
    if (r >= 99 && this.kind !== 'interior') this.visible.fill(1);
    else fieldOfView(this.grid, this.px, this.py, r, this.visible);
    if (this.kind === 'interior') {
      // Walls (and windows, and the door) bounding any floor you can see are seen too.
      const { w: W, cells } = this.grid;
      const lit = this.visible.slice();
      for (let i = 0; i < lit.length; i++) {
        if (!lit[i] || !INSIDE_WALK.has(cells[i]) && !'HNDLXCFVQJRMUG!'.includes(cells[i])) continue;
        for (const d of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) {
          const j = i + d;
          if (j >= 0 && j < cells.length && 'WE#'.includes(cells[j])) this.visible[j] = 1;
        }
      }
      sight.computeView(this);
      for (let i = 0; i < this.visible.length; i++) if (this.visible[i]) this.seen[i] = 1; // a room is taken in at a glance
      return;
    }
    sight.computeView(this);
    if (this.kind !== 'town') {
      let changed = false;
      for (let i = 0; i < this.visible.length; i++) {
        if (this.view[i] >= 0.2 && !this.seen[i]) {
          this.seen[i] = 1;
          changed = true;
        }
      }
      if (changed) w.maps[this.memKey].seen = Array.from(this.seen, (v) => (v ? '1' : '0')).join('');
    }
    w.player.pos = { loc: this.loc, x: this.px, y: this.py };
  }

  // ---------- Describing ----------

  describe(x: number, y: number, tileOverride?: string): string | undefined { return look.describe(this, x, y, tileOverride); }

  describeActor(a: Actor): string { return look.describeActor(this, a); }

  // ---------- Drawing ----------

  forgeLit() { return look.forgeLit(this); }

  burnedAt(i: number) { return look.burnedAt(this, i); }

  graveAt(x: number, y: number) { return look.graveAt(this, x, y); }

  wallGlyph(x: number, y: number) { return look.wallGlyph(this, x, y); }

  rockFace(x: number, y: number, rock: string): Cell { return look.rockFace(this, x, y, rock); }

  terrain(x: number, y: number): Cell { return look.terrain(this, x, y); }

  ground(x: number, y: number): Cell { return look.ground(this, x, y); }

  drawables(): Drawable[] { return look.drawables(this); }
  /** What's underfoot, for the sound of your steps. */
  footing(x: number, y: number): 'grass' | 'path' | 'wood' | 'stone' | 'snow' | 'water' {
    const c = this.grid.get(x, y);
    if (this.kind === 'interior') return 'wood';
    if (this.kind === 'dungeon') return 'stone';
    if (c === '=') return 'wood';
    if (c === '~') return 'water';
    if (seasonOf(this.g.w.day) === 'winter' || this.g.w.weather === 'snow') return 'snow';
    if ([':', 'o', 'S', '+', '>', '<'].includes(c)) return 'path';
    return 'grass';
  }

  ambient(): Ambient { return look.ambient(this); }

  display(x: number, y: number): Cell { return look.display(this, x, y); }
}

