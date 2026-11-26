// A day's honest work, and a place of your own. Every town has an empty house the elder will sell you;
// it starts bare, and fills with what you buy and bring home. Your stash keeps gold and gear safe there.

import { INSIDE_WALK } from '../engine/interior.ts';
import type { InteriorPlan } from '../engine/interior.ts';
import { DIRS } from '../engine/map.ts';
import type { Point } from '../engine/map.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { clamp, living, record, remember } from '../engine/world.ts';
import type { Command } from './commands.ts';
import type { Game } from './game.ts';

/** The empty house in every town carries this marker. */
export const HOUSE = 'n';
export const HOUSE_PRICE: Record<string, number> = { ashford: 60, millbrook: 90, thornwick: 50, highmoor: 45 };

export const owns = (w: WorldState, loc: string) => w.flags[`house:${loc}`] === HOUSE;

/** Buy the empty house (the elder sells it). */
export function buyHouse(g: Game, loc: string) {
  const w = g.w;
  w.flags[`house:${loc}`] = HOUSE;
  w.player.home = loc;
  const place = w.locations[loc].name;
  record(w, `You bought the empty house in ${place}, and made it your home.`);
}

// ---------- Furnishing ----------

interface Furnishing {
  id: string;
  name: string;
  price: number;
  needs?: [string, number]; // goods you must bring instead of (or as well as) gold
  ch: string; // what it is on the floor plan
  wall?: boolean; // stands against a wall
  light?: boolean;
}

export const FURNISHINGS: Furnishing[] = [
  { id: 'bed', name: 'a proper bed', price: 15, ch: 'B', wall: true },
  { id: 'table', name: 'a table and chairs', price: 12, ch: 'N' },
  { id: 'rug', name: 'a woven rug', price: 8, ch: ',' },
  { id: 'shelves', name: 'shelves', price: 10, ch: 'L', wall: true },
  { id: 'candles', name: 'candlesticks', price: 6, ch: '!', wall: true, light: true },
  { id: 'barrels', name: 'a cask of ale', price: 9, ch: 'X', wall: true },
  { id: 'loom', name: 'a loom', price: 25, ch: 'G', wall: true },
  { id: 'trophies', name: 'a rack of wolf pelts', price: 0, needs: ['pelt', 2], ch: 'J', wall: true },
  { id: 'lock', name: 'a stout lock on the door', price: 20, ch: '' },
  { id: 'hound', name: 'a hound to keep the house', price: 15, ch: '' },
  { id: 'garden', name: 'a vegetable plot out back', price: 10, ch: '' },
];

export const furnished = (w: WorldState, loc: string) => String(w.flags[`furnish:${loc}`] ?? '').split(',').filter(Boolean);

/** What you've done, hung on your walls. */
export function trophiesOf(w: WorldState): string[] {
  const out: string[] = [];
  if (w.player.goods['drake-scale']) out.push("Cinderwing's scale, as big as a shield, hangs on the wall. Visitors always ask.");
  if ((w.leads ?? []).some((l) => l.kind === 'beast' && l.done)) out.push("The Old Grey's pelt, stretched on a frame. Even dead it looks hungry.");
  if (w.flags.barrowCleared) out.push("The Barrow-King's rusted circlet, on a peg by the door.");
  if (w.flags.deepCleared) out.push('A lump of the Ember Heart, cold and black now, on a shelf.');
  if (w.flags.passCleared) out.push("A brigand's notched blade, taken on the Greyfell Pass.");
  if (w.flags.veilSealed) out.push('A pressed sprig of feverwort from the day the sky went out. You keep meaning to frame it.');
  return out;
}

const STRIP = new Set(['N', 'h', 'L', 'X', '!', 'G', 'J', 'U', 'D', ',', 'R', 'B']);

function reachableAll(plan: InteriorPlan): boolean {
  const g = plan.grid;
  let total = 0;
  for (const c of g.cells) if (INSIDE_WALK.has(c)) total++;
  const seen = new Set([g.idx(plan.inside.x, plan.inside.y)]);
  const q: Point[] = [plan.inside];
  for (let i = 0; i < q.length; i++) {
    for (const [dx, dy] of DIRS) {
      const p = { x: q[i].x + dx, y: q[i].y + dy };
      if (!seen.has(g.idx(p.x, p.y)) && INSIDE_WALK.has(g.get(p.x, p.y))) (seen.add(g.idx(p.x, p.y)), q.push(p));
    }
  }
  return seen.size >= total;
}

/**
 * The empty house as it stands: swept bare (just the hearth and the walls), then whatever you've bought
 * set out in the rooms, in the order you bought it.
 */
export function dressHouse(plan: InteriorPlan, owned: boolean, things: string[], trophies: string[] = []) {
  const g = plan.grid;
  for (let i = 0; i < g.cells.length; i++) if (STRIP.has(g.cells[i])) g.cells[i] = '.';
  plan.lights = plan.lights.filter((l) => l.kind !== 'candle');
  plan.beds = [];
  plan.seats = [];
  plan.work = [];
  plan.box = undefined;
  if (!owned) return;
  const near = (p: Point, ch: string) => DIRS.some(([dx, dy]) => g.get(p.x + dx, p.y + dy) === ch);
  const floor: Point[] = [];
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.get(x, y) === '.') floor.push({ x, y });
  const byWall = floor.filter((p) => near(p, '#') || near(p, 'W'));
  const open = floor.filter((p) => !near(p, '#') && !near(p, 'W') && !near(p, 'E'));
  const keepClear = (p: Point) => (Math.abs(p.x - plan.inside.x) <= 1 && Math.abs(p.y - plan.inside.y) <= 1) || (plan.hearth && p.x === plan.hearth.x && p.y === plan.hearth.y);
  const place = (cells: Array<[Point, string]>) => {
    if (cells.some(([p]) => g.get(p.x, p.y) !== '.' || keepClear(p))) return false;
    for (const [p, c] of cells) g.set(p.x, p.y, c);
    if (reachableAll(plan)) return true;
    for (const [p] of cells) g.set(p.x, p.y, '.');
    return false;
  };
  for (const id of things) {
    const f = FURNISHINGS.find((x) => x.id === id);
    if (!f || !f.ch) continue;
    if (f.id === 'rug') {
      const c = plan.hearth ?? plan.inside;
      for (let y = c.y; y <= c.y + 1; y++) for (let x = c.x - 1; x <= c.x + 1; x++) if (g.get(x, y) === '.') g.set(x, y, ',');
      continue;
    }
    if (f.id === 'table') {
      for (const p of open) if (place([[p, 'N'], [{ x: p.x - 1, y: p.y }, 'h'], [{ x: p.x + 1, y: p.y }, 'h']])) {
        plan.seats.push({ x: p.x - 1, y: p.y }, { x: p.x + 1, y: p.y });
        break;
      }
      continue;
    }
    // Beds prefer the back wall; everything else any wall.
    const spots = f.id === 'bed' ? [...byWall].sort((a, b) => a.y - b.y) : byWall;
    for (const p of spots) {
      if (!place([[p, f.ch]])) continue;
      if (f.id === 'bed') plan.beds.push(p);
      if (f.light) plan.lights.push({ ...p, kind: 'candle' });
      if (f.id === 'loom') plan.work.push(p);
      break;
    }
  }
  // Trophies on the walls.
  plan.trophies = [];
  for (const text of trophies) {
    const p = byWall.find((q) => g.get(q.x, q.y) === '.' && !keepClear(q) && place([[q, 'J']]));
    if (p) plan.trophies.push({ ...p, text });
  }
  if (!plan.seats.length) plan.seats.push(plan.hearth ?? plan.inside);
  if (!plan.work.length) plan.work.push(plan.seats[0]);
}

// ---------- Day jobs ----------

interface Job {
  id: string;
  where: string; // building kind you'd do it in, or 'outdoors'
  role: string; // who you work for
  town?: string;
  doing: string;
  pay: number;
  food?: number; // to the town's stores
  yours?: number; // food for you
  hp?: number;
}

const JOBS: Job[] = [
  { id: 'forge', where: 'forge', role: 'smith', doing: 'You work the bellows and haul iron for {n} till your arms ache.', pay: 7 },
  { id: 'inn', where: 'inn', role: 'innkeeper', doing: 'You wash pots, carry casks and wait tables for {n}. They feed you at the end of it.', pay: 5, hp: 8 },
  { id: 'mill', where: 'mill', role: 'miller', doing: 'You hump sacks of grain up to the millstones for {n}.', pay: 5, food: 2 },
  { id: 'smokehouse', where: 'smokehouse', role: 'apprentice', doing: 'You gut and hang fish in the smoke with {n}.', pay: 4, food: 2, yours: 1 },
  { id: 'fields', where: 'outdoors', role: 'farmer', town: 'ashford', doing: 'You spend the shift in the fields with {n}, hoeing and hauling.', pay: 4, food: 3 },
  { id: 'flock', where: 'outdoors', role: 'shepherd', town: 'ashford', doing: 'You walk the flock up to the high pasture with {n} and back.', pay: 4, food: 2 },
  { id: 'nets', where: 'outdoors', role: 'fisher', town: 'thornwick', doing: 'You haul nets on the lake with {n}. Your share of the catch is yours to keep.', pay: 3, food: 2, yours: 2 },
  { id: 'mine', where: 'outdoors', role: 'miner', town: 'highmoor', doing: 'You go down the mine with {n} and swing a pick by lamplight till the bell.', pay: 7 },
  { id: 'carting', where: 'outdoors', role: 'carter', town: 'millbrook', doing: 'You load and unload {n}\'s cart from dawn to noon.', pay: 5 },
];

/** The jobs going here, right now: who'd take you on, and for what. */
export function jobsHere(g: Game): Array<{ job: Job; boss: NPC }> {
  const w = g.w;
  const loc = g.here;
  if (loc.kind !== 'village') return [];
  const hour = w.minute / 60;
  if (hour < 6 || hour >= 17) return [];
  const indoors = g.mapMode && g.interior ? g.interior.plan?.kind : undefined;
  const out: Array<{ job: Job; boss: NPC }> = [];
  for (const job of JOBS) {
    if (job.town && job.town !== loc.id) continue;
    if (g.mapMode && indoors !== undefined && job.where !== indoors) continue;
    if (g.mapMode && indoors === undefined && job.where !== 'outdoors') continue;
    const boss = living(w).find((n) => n.role === job.role && n.home === loc.id && n.location === loc.id && !n.status.includes('sick'));
    if (boss && boss.opinion > -30) out.push({ job, boss });
  }
  return out;
}

function work(g: Game, args: string[]) {
  const w = g.w;
  const p = w.player;
  if (g.here.kind !== 'village') return g.say("There's no work to be had out here.");
  if (w.flags[`worked:${p.location}`] === w.day) return g.say("You've done a shift already today. Come back tomorrow.");
  if ((p.bounty?.[p.location] ?? 0) > 0) return g.say('Nobody here will hire someone with a fine on their head.');
  const all = jobsHere(g);
  if (!all.length) {
    const hour = w.minute / 60;
    if (hour < 6 || hour >= 17) return g.say('Work starts at dawn and is done by evening. Come back in the morning.');
    return g.say(g.mapMode ? 'Nobody here needs a hand. Try the forge, the inn, the mill — or ask in the fields.' : 'Nobody here needs a hand today.');
  }
  const pick = args.length ? all.find((j) => j.job.id.startsWith(args[0])) : all[0];
  if (!pick) return g.say(`Work going here: ${all.map((j) => j.job.id).join(', ')}.`);
  const { job, boss } = pick;
  const loc = g.here;
  w.flags[`worked:${p.location}`] = w.day;
  const pay = Math.max(1, Math.round(job.pay * (0.7 + loc.prosperity / 100) * (boss.opinion >= 30 ? 1.25 : 1)));
  p.gold += pay;
  if (job.food) loc.food = clamp(loc.food + job.food);
  if (job.yours) p.food += job.yours;
  if (job.hp) p.hp = Math.min(p.maxHp, p.hp + job.hp);
  remember(w, boss, { weight: 4, text: 'you put in an honest day\'s work beside me', id: `work:${boss.id}:${w.day}` });
  const shifts = (w.flags[`shifts:${boss.id}`] = Number(w.flags[`shifts:${boss.id}`] ?? 0) + 1) as number;
  g.say(job.doing.replace('{n}', boss.name), `${boss.name} pays you ${pay} gold.${job.yours ? ` (+${job.yours} food)` : ''}`);
  if (shifts === 5) g.say(`"You're a good worker," ${boss.name} says. "There's always a place for you here."`);
  g.tick(4 * 60);
}

// ---------- Commands ----------

export const stashOf = (w: WorldState, loc: string) => ((w.player.stash ??= {})[loc] ??= { gold: 0, items: [] });

function atHome(g: Game): boolean {
  const w = g.w;
  if (!owns(w, w.player.location)) return false;
  return !g.mapMode || (!!g.interior && g.interior.building === HOUSE);
}

export const homeCommands: Command[] = [
  {
    verbs: ['work', 'job'],
    usage: 'work [forge|inn|mill|fields|nets…]',
    help: 'Put in a shift for someone: coin, and their good opinion.',
    run: work,
  },
  {
    verbs: ['store', 'stash'],
    usage: 'store <gold n | item | all>',
    help: 'Put gold or gear away in your house.',
    run(g, args) {
      if (!atHome(g)) return g.say('You can only stash things in a house of your own.');
      const p = g.w.player;
      const s = stashOf(g.w, p.location);
      if (args[0] === 'gold') {
        const n = Math.min(p.gold, Math.max(0, parseInt(args[1] ?? `${p.gold}`, 10) || 0));
        p.gold -= n;
        s.gold += n;
        return g.say(`You put ${n} gold under the floorboards. (${s.gold} stored)`);
      }
      const q = args.join(' ');
      const items = q === 'all' || !q ? [...p.bag] : p.bag.filter((it) => it.name.toLowerCase().includes(q));
      if (!items.length) return g.say(q ? `You aren't carrying "${q}".` : 'Your pack is empty.');
      p.bag = p.bag.filter((it) => !items.includes(it));
      s.items.push(...items);
      g.say(`You put away ${items.map((it) => it.name).join(', ')}.`);
    },
  },
  {
    verbs: ['fetch', 'retrieve'],
    usage: 'fetch <gold n | food | item | all>',
    help: 'Take gold or gear from your house.',
    run(g, args) {
      if (!atHome(g)) return g.say('Your things are in your house.');
      const p = g.w.player;
      const s = stashOf(g.w, p.location);
      if (args[0] === 'gold') {
        const n = Math.min(s.gold, Math.max(0, parseInt(args[1] ?? `${s.gold}`, 10) || 0));
        s.gold -= n;
        p.gold += n;
        return g.say(`You take ${n} gold from the stash. (${s.gold} left)`);
      }
      if (args[0] === 'food') {
        const n = Math.floor(s.food ?? 0);
        if (!n) return g.say('Nothing ready in the garden yet.');
        s.food = (s.food ?? 0) - n;
        p.food += n;
        return g.say(`You bring in ${n} from the garden: onions, beans, a cabbage or two. (+${n} food)`);
      }
      const q = args.join(' ');
      if (!q) return g.say(`In your stash: ${s.gold} gold${s.items.length ? `, ${s.items.map((it) => it.name).join(', ')}` : ''}${(s.food ?? 0) >= 1 ? `; ${Math.floor(s.food!)} food from the garden` : ''}.`);
      const items = q === 'all' ? [...s.items] : s.items.filter((it) => it.name.toLowerCase().includes(q));
      if (!items.length) return g.say(`There's no "${q}" in your stash.`);
      s.items = s.items.filter((it) => !items.includes(it));
      p.bag.push(...items);
      g.say(`You take ${items.map((it) => it.name).join(', ')}.`);
    },
  },
  {
    verbs: ['furnish'],
    usage: 'furnish <bed|table|rug|shelves|candles|barrels|loom|trophies|lock|hound|garden>',
    help: 'Buy furniture for your house (and see it there).',
    run(g, args) {
      if (!atHome(g)) return g.say('Stand in your own house to furnish it.');
      const w = g.w;
      const p = w.player;
      const key = `furnish:${p.location}`;
      const have = String(w.flags[key] ?? '').split(',').filter(Boolean);
      const f = FURNISHINGS.find((x) => x.id === args[0]);
      if (!f) {
        const left = FURNISHINGS.filter((x) => !have.includes(x.id) || x.id === 'candles' || x.id === 'bed');
        return g.say('You could add: ' + left.map((x) => `${x.id} (${x.needs ? `${x.needs[1]} ${x.needs[0]}s` : `${x.price}g`})`).join(', ') + '.');
      }
      if (have.includes(f.id) && !['candles', 'bed', 'shelves', 'barrels'].includes(f.id)) return g.say(`You already have ${f.name}.`);
      if (p.gold < f.price) return g.say(`${f.name[0].toUpperCase() + f.name.slice(1)} costs ${f.price} gold.`);
      if (f.needs && (p.goods[f.needs[0]] ?? 0) < f.needs[1]) return g.say(`You'd need ${f.needs[1]} ${f.needs[0]}s for that.`);
      p.gold -= f.price;
      if (f.needs) p.goods[f.needs[0]] -= f.needs[1];
      have.push(f.id);
      w.flags[key] = have.join(',');
      g.say(
        f.id === 'lock' ? 'A smith fits a heavy lock to your door. Let them try now.'
        : f.id === 'hound' ? 'A shaggy hound adopts your hearth as its own. It growls at strangers and thumps its tail for you.'
        : f.id === 'garden' ? 'You dig a plot behind the house and plant it. In a few days there will be something to bring in (fetch food).'
        : `You set out ${f.name}. It's starting to feel like home.`,
      );
      if (g.mapMode) g.rebuildInterior();
    },
  },
];
