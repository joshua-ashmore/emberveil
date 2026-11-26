// The Game wraps a WorldState and turns text commands into output lines.
// It never touches the console or filesystem — front-ends (CLI, browser) handle I/O.

import { tendOpening } from './opening.ts';
import { tendThreads } from './bonds.ts';
import { morningBrief } from './brief.ts';
import { Rng } from '../engine/rng.ts';
import { completeRequest, runDay } from '../engine/sim.ts';
import type { Content } from '../engine/sim.ts';
import type { Location, NPC, NewsItem, WorldState } from '../engine/types.ts';
import { news, npcsAt, progressRequests, record } from '../engine/world.ts';
import { applyRaid } from '../content/rules/threats.ts';
import { applyScorch } from '../content/rules/veil.ts';
import { commands } from './commands.ts';
import { Scene } from './scene.ts';
import { comeOut } from './scene/buildings.ts';
import { careerDay } from './careers.ts';
import { guildDay } from './guild.ts';
import { burnTorch } from './torch.ts';
import { companionApproves, companionOf } from './companion.ts';

export class Game {
  w: WorldState;
  content: Content;
  rng: Rng;
  travelling = false;
  lastVerb = '';
  /** True when a front-end shows the walkable map (text-only commands defer to it). */
  mapMode = false;
  /** News from days that just passed, worth showing as a summary (local, or about people you know). */
  digest: NewsItem[] = [];
  /** Letters that reached you while days passed: requests from people you know, wedding invitations. */
  letters: string[] = [];
  /** This morning's news: what changed, and who needs you. */
  brief: string[] = [];
  private scene?: Scene;
  /** Inside one of the town's buildings (its scene has the town as parent). */
  interior?: Scene;
  private lastLoc?: string;
  private out: string[] = [];

  constructor(w: WorldState, content: Content) {
    this.w = w;
    this.content = content;
    this.rng = new Rng(w);
  }

  static newGame(content: Content, seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0): Game {
    return new Game(content.createWorld(seed), content);
  }

  static fromJSON(json: string, content: Content): Game {
    const w = JSON.parse(json) as WorldState;
    // Upgrade saves from older versions so they keep working as the game grows.
    w.romances ??= [];
    w.feuds ??= [];
    for (const n of Object.values(w.npcs)) {
      n.kin ??= [];
      n.age ??= 30;
    }
    w.minute ??= 8 * 60;
    w.player.met ??= [];
    w.weather ??= 'clear';
    w.graves ??= [];
    w.homes ??= {};
    w.nextId ??= 1000;
    w.chronicle ??= [];
    const p = w.player;
    p.goods ??= {};
    p.bag ??= [];
    p.gear ??= {};
    p.titles ??= [];
    w.maps ??= {};
    content.upgrade?.(w);
    // News before rumours carried ids: number it, and let each place know its own.
    if (w.news.some((n) => n.id === undefined)) {
      for (const n of w.news) n.id ??= w.newsSeq = (w.newsSeq ?? 0) + 1;
      for (const p of Object.values(w.npcs)) p.knows ??= w.news.filter((n) => n.location === p.home).map((n) => n.id!).slice(-30);
    }
    w.version = 5;
    return new Game(w, content);
  }

  toJSON(): string {
    return JSON.stringify(this.w);
  }

  get here(): Location {
    return this.w.locations[this.w.player.location];
  }

  say(...lines: string[]) {
    this.out.push(...lines);
  }

  /** Lines that belong in the log, not in whatever window is open (a conversation, a shop). */
  asides: string[] = [];
  aside(...lines: string[]) {
    this.asides.push(...lines);
  }

  intro(): string[] {
    this.out = [];
    this.say(
      'EMBERVEIL — a living-world prototype',
      '',
      'You arrive in Ashford with a battered knife, a pack and twenty gold. The world will go on',
      'with or without you. Help people, or don\'t — they will remember either way.',
      'Type "help" for commands.',
      '',
    );
    this.exec('look');
    return this.out;
  }

  handle(input: string): string[] {
    this.out = [];
    this.exec(input);
    tendOpening(this);
    return [...this.out, ...this.asides.splice(0)];
  }

  /** Run something that may print, and collect what it printed — plus who now thinks differently of you. */
  perform(fn: () => void): string[] {
    this.out = [];
    const day = this.w.day;
    const before = new Map(Object.values(this.w.npcs).map((n) => [n.id, n.opinion]));
    fn();
    tendThreads(this);
    tendOpening(this);
    if (this.w.day === day) this.noteOpinions(before);
    else this.collectDigest(day);
    const titles = this.content.checkTitles?.(this.w) ?? [];
    if (titles.length) this.say(...titles);
    return this.out;
  }

  /** "✦ Bram will remember this kindly." Only for people you know or who are here. */
  private noteOpinions(before: Map<string, number>) {
    const met = new Set(this.w.player.met);
    const changed = Object.values(this.w.npcs)
      .filter((n) => n.alive && (met.has(n.id) || n.location === this.w.player.location))
      .map((n) => ({ n, d: Math.round(n.opinion - (before.get(n.id) ?? n.opinion)) }))
      .filter(({ d }) => Math.abs(d) >= 4)
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    for (const { n, d } of changed.slice(0, 4)) {
      this.say(`✦ ${n.name} ${d > 0 ? 'will remember this kindly' : 'will remember this'} (${d > 0 ? '+' : ''}${d})`);
    }
    if (changed.length > 4) this.say(`✦ …and ${changed.length - 4} others`);
  }

  private collectDigest(fromDay: number) {
    const known = this.w.player.met.map((id) => this.w.npcs[id].name);
    this.digest = this.w.news.filter(
      (n) => n.day > fromDay && (n.location === this.w.player.location || known.some((name) => n.text.includes(name))),
    );
    for (const n of this.digest) n.heard = true;

    const w = this.w;
    const met = new Set(w.player.met);
    this.letters = [];
    for (const n of Object.values(w.npcs)) {
      const r = n.request;
      if (!n.alive || !r || r.known || r.issued <= fromDay || n.location === w.player.location || !met.has(n.id) || n.opinion < 5) continue;
      r.known = true;
      this.letters.push(`From ${n.name}, in ${w.locations[n.location].name}: ${this.content.requests[r.kind].describe(w, n, r)}`);
    }
    for (const r of w.romances) {
      const [a, b] = [w.npcs[r.a], w.npcs[r.b]];
      if (r.stage === 'betrothed' && r.weddingDay! - 8 > fromDay && (met.has(a.id) || met.has(b.id))) {
        this.letters.push(`An invitation: ${a.name} and ${b.name} will be married in ${w.locations[a.home].name} on day ${r.weddingDay}. You are welcome at the feast.`);
      }
    }
  }

  /** The walkable view of where you are, or undefined if this place has no map. */
  getScene(): Scene | undefined {
    const loc = this.w.player.location;
    const been = (this.w.player.visited ??= []);
    if (!been.includes(loc)) been.push(loc);
    const from = this.lastLoc !== loc ? this.lastLoc : undefined;
    this.lastLoc = loc;
    if (this.scene && this.scene.loc !== loc) this.scene.abandon();
    // A raid that was meant to happen around you, somewhere you no longer are, happens without you.
    for (const key of Object.keys(this.w.flags)) {
      const other = key.startsWith('raid:') ? key.slice(5) : undefined;
      if (other && other !== loc) {
        const scorch = this.w.flags[`raidKind:${other}`] === 'wights';
        news(this.w, other, (scorch ? applyScorch : applyRaid)(this.w, this.rng, this.w.locations[other], 1, false));
        delete this.w.flags[key];
        delete this.w.flags[`raidKind:${other}`];
      }
    }
    if (from !== undefined) delete this.w.player.inside; // you left the building when you left the town
    if (!Scene.supports(this, loc)) return (this.scene = this.interior = undefined);
    if (!this.scene || this.scene.loc !== loc) {
      this.interior = undefined;
      this.scene = new Scene(this, from);
    } else if (!this.interior) this.scene.refresh();
    const inside = this.w.player.inside;
    if (inside && this.scene.kind === 'town' && this.scene.doors[inside] && !this.scene.burned(inside)) {
      if (this.interior?.building !== inside) this.interior = new Scene(this, undefined, { parent: this.scene, pt: inside });
      else this.interior.refresh();
      return this.interior;
    }
    if (inside) delete this.w.player.inside;
    if (this.interior) {
      this.interior = undefined;
      this.scene.away = false;
    }
    return this.scene;
  }

  /** Step through a door into one of the town's buildings. */
  enterBuilding(pt: string) {
    const town = this.scene!;
    this.w.player.inside = pt;
    this.interior = new Scene(this, undefined, { parent: town, pt });
    const name = town.town!.buildings[pt];
    this.say(`You step into ${name}.`);
  }

  /** Rebuild the room you're standing in (after furnishing it), keeping your place. */
  rebuildInterior() {
    const old = this.interior;
    if (!old?.parent || !old.building) return;
    const [x, y] = [old.px, old.py];
    this.interior = new Scene(this, undefined, { parent: old.parent, pt: old.building });
    if (this.interior.passable(x, y)) [this.interior.px, this.interior.py] = [x, y];
    this.interior.updateView();
  }

  /** Back out onto the street. */
  leaveBuilding() {
    const town = this.scene!;
    delete this.w.player.inside;
    this.interior = undefined;
    comeOut(town);
    this.say(`You step out into ${this.here.name}.`);
  }

  /** Move the clock on. Crossing midnight runs a day of the simulation. */
  tick(minutes: number) {
    const out = burnTorch(this.w, minutes);
    if (out) this.say(out);
    this.w.minute += minutes;
    while (this.w.minute >= 24 * 60) {
      this.w.minute -= 24 * 60;
      this.advance(1);
    }
  }

  get clock(): string {
    const m = this.w.minute;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  exec(input: string) {
    const words = input.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    const [verb, ...args] = words;
    this.lastVerb = verb;
    if (this.w.pending && !['spare', 'kill', 'help', 'status', 'look', 'l'].includes(verb)) {
      this.say(this.w.pending.prompt);
      return;
    }
    const cmd = commands.find((c) => c.verbs.includes(verb));
    if (!cmd) {
      this.say(`I don't understand "${verb}". Type "help".`);
      return;
    }
    cmd.run(this, args);
  }

  statusLine(): string {
    const p = this.w.player;
    return `Day ${this.w.day} ${this.clock} · ${this.here.name} · HP ${p.hp}/${p.maxHp} · ${p.gold}g`;
  }

  /** Let time pass. Events at the player's location are shown as they happen. */
  advance(days: number) {
    // Raids play out on the map only if you're standing in the town to see them.
    this.w.flags.liveRaids = this.mapMode && !this.travelling;
    if (this.w.player.torch) this.w.player.torch.lit = false; // nobody sleeps (or travels for days) with a torch burning
    for (let i = 0; i < days; i++) {
      runDay(this.w, this.content);
      const ally = companionOf(this);
      if (ally?.fighter) ally.fighter.hp = Math.min(ally.fighter.maxHp, ally.fighter.hp + 8);
      const fines = this.w.player.bounty;
      if (fines) for (const k of Object.keys(fines)) fines[k] = Math.max(0, fines[k] - 1); // memories fade, slowly
      const slack = careerDay(this.w);
      if (slack) this.say(`✦ ${slack}`);
      const job = guildDay(this.w);
      if (job) this.say(`✦ ${job}`);
      if (!this.travelling) this.reportLocal();
    }
    const lines = morningBrief(this.w);
    if (lines.length && this.mapMode) this.brief = lines;
    else if (lines.length) this.say('', '— This morning —', ...lines.map((l) => `  · ${l}`));
  }

  reportLocal() {
    const loc = this.w.player.location;
    for (const n of this.w.news) {
      if (!n.heard && n.location === loc) {
        n.heard = true;
        this.say(`  ‣ Day ${n.day}: ${n.text}`);
      }
    }
    for (const npc of npcsAt(this.w, loc)) {
      if (npc.request && !npc.request.noticed) {
        npc.request.noticed = true;
        this.say(`  ‣ ${npc.name} catches your eye. They look like they want a word.`);
      }
    }
  }

  /** On arriving in a village: catch up on what happened elsewhere while you were away. */
  hearRumours() {
    const here = npcsAt(this.w, this.w.player.location);
    const known = new Set(here.flatMap((n) => n.knows ?? []));
    const unheard = this.w.news.filter((n) => !n.heard && n.location !== this.w.player.location && n.id !== undefined && known.has(n.id) && this.w.day - n.day <= 20);
    if (!unheard.length) return;
    this.say('', 'Over a cup at the well, you catch up on what folk here have heard:');
    for (const n of unheard.slice(-5)) this.say(`  · ${n.text}`);
    for (const n of unheard) n.heard = true;
  }

  /** Find someone at the player's location by any part of their name. */
  findHere(query: string): NPC | undefined {
    const q = query.trim();
    const here = npcsAt(this.w, this.w.player.location);
    if (!q) return here.length === 1 ? here[0] : undefined;
    return here.find((n) => n.id === q || n.name.toLowerCase().split(' ').some((part) => part.startsWith(q)));
  }

  /** If this NPC has a finished request, hand it in. */
  tryComplete(npc: NPC): boolean {
    const req = npc.request;
    if (!req || req.progress < this.content.requests[req.kind].goal) return false;
    record(this.w, `You helped ${npc.name}: ${this.content.requests[req.kind].title.toLowerCase()}.`);
    this.w.flags.firstDone ??= this.w.day;
    companionApproves(this, this.interior ?? this.scene, `you helped ${npc.name}`);
    this.say(...completeRequest(this.w, this.content, npc));
    return true;
  }

  /** Mark progress on every active request of a kind (e.g. you killed wolves — whoever asked is satisfied). */
  progress(kind: string, amount = 1) {
    progressRequests(this.w, kind, amount);
  }
}
