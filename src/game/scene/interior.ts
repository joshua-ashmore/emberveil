// Inside a building: its rooms and furniture, who's home and what they're doing (asleep in bed, at the
// table, at work), lamplight and firelight, and what happens if you're somewhere you shouldn't be at night.

import { skillLevel } from '../skills.ts';
import { torchLit } from '../torch.ts';
import { dawnHour, duskHour } from '../../content/rules/calendar.ts';
import { generateInterior, INSIDE_WALK, turnPlan } from '../../engine/interior.ts';
import type { Point } from '../../engine/map.ts';
import { DIRS, distanceField } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { is, living } from '../../engine/world.ts';
import { commitCrime } from '../crime.ts';
import { HOUSE, dressHouse, furnished, owns, trophiesOf } from '../home.ts';
import { KEPT, PUBLIC, emerge, goIn, kindOf, wantBuilding } from './buildings.ts';
import { cap, hash, initial, manhattan, WORK } from './util.ts';
import type { Ambient, Cell, Scene } from '../scene.ts';

const strHash = (s: string) => Array.from(s).reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);

export function setupInterior(scene: Scene, parent: Scene, pt: string) {
  const w = scene.g.w;
  scene.kind = 'interior';
  scene.parent = parent;
  scene.building = pt;
  scene.town = parent.town;
  scene.plan = generateInterior((w.seed ^ strHash(`${scene.loc}:${pt}`)) >>> 0, kindOf(parent, pt));
  // The empty house: bare until someone buys it, then furnished with what they've brought.
  if (pt === HOUSE) dressHouse(scene.plan, owns(w, scene.loc), furnished(w, scene.loc), owns(w, scene.loc) ? trophiesOf(w) : []);
  // Turn the room so its door is in the wall you walked in through.
  const door = parent.doors[pt];
  const front = parent.doorFronts[pt];
  if (door && front) {
    const out = { x: front.x - door.x, y: front.y - door.y };
    scene.plan = turnPlan(scene.plan, out.y < 0 ? 2 : out.x < 0 ? 1 : out.x > 0 ? 3 : 0);
  }
  scene.grid = scene.plan.grid;
  const n = scene.grid.w * scene.grid.h;
  scene.visible = new Uint8Array(n);
  scene.seen = new Uint8Array(n);
  scene.px = scene.plan.inside.x;
  scene.py = scene.plan.inside.y;
  w.maps[scene.loc] ??= {};
  parent.away = true;
  parent.actors = parent.actors.filter((a) => !a.ally); // your companion comes in with you
  syncOccupants(scene, true);
  scene.placeStrongboxes();
  const mine = pt === HOUSE && owns(w, scene.loc);
  if (mine && furnished(w, scene.loc).includes('hound')) {
    const p = scene.nearestFree(scene.plan.hearth ?? scene.plan.inside, false);
    scene.critters.push({ kind: 'dog', ch: 'd', x: p.x, y: p.y, home: { ...p } });
  }
  if (scene.plan.kind === 'inn' && scene.plan.hearth) {
    const p = scene.nearestFree(scene.plan.hearth, false);
    scene.critters.push({ kind: 'cat', ch: 'c', x: p.x, y: p.y, home: { ...p } });
  }
  scene.addCompanion(false);
  greet(scene);
}

/** Somebody awake inside says hello (or wonders what you're doing here). */
function greet(scene: Scene) {
  const w = scene.g.w;
  const awake = scene.actors.filter((a) => a.kind === 'npc' && !a.ally && !/asleep|bed|resting/.test(scene.activity(w.npcs[a.id]).label));
  const a = awake.sort((p, q) => manhattan(p, { x: scene.px, y: scene.py }) - manhattan(q, { x: scene.px, y: scene.py }))[0];
  if (!a) return;
  const n = w.npcs[a.id];
  const kind = scene.plan!.kind;
  const home = scene.homeOf(n) === scene.building && n.home === scene.loc;
  const line =
    kind === 'inn' && n.role === 'innkeeper' ? 'Come in out of the cold! Food, drink, a bed?'
    : kind === 'chapel' ? 'Peace be with you.'
    : kind === 'forge' && n.role === 'smith' ? 'Mind the sparks.'
    : home && n.opinion >= 30 ? 'Come in, come in! Sit by the fire.'
    : home && n.opinion <= -20 ? 'What do you want?'
    : home ? 'Oh — can I help you?'
    : 'Evening.';
  scene.say(a, line, 8);
}

/** Who should be in here, from the town outside: add the newly arrived, drop those who've gone. */
export function syncOccupants(scene: Scene, reposition: boolean) {
  const parent = scene.parent!;
  const w = scene.g.w;
  const ids = [...parent.indoors].filter(([, b]) => b === scene.building).map(([id]) => id);
  const want = new Set(ids);
  scene.actors = scene.actors.filter((a) => a.kind !== 'npc' || a.ally || want.has(a.id));
  for (const id of ids) {
    if (scene.actors.some((a) => a.id === id)) continue;
    const n = w.npcs[id];
    if (!n) continue;
    const a = { id, kind: 'npc' as const, glyph: initial(n), name: n.name, x: -1, y: -1, hp: 1, maxHp: 1, attack: 0, gold: 0 };
    scene.actors.push(a);
    const p = scene.nearestFree(reposition ? spotFor(scene, n) : scene.plan!.inside, false);
    a.x = p.x;
    a.y = p.y;
  }
}

/** Where in the building someone should be, given what they're doing. */
export function spotFor(scene: Scene, n: NPC): Point {
  const plan = scene.plan!;
  const w = scene.g.w;
  const label = scene.activity(n).label;
  const t = scene.town!;
  const workHere = t.work[n.role] && scene.parent!.cellBuilding.get(scene.parent!.grid.idx(scene.parent!.points[t.work[n.role]]?.x ?? -1, scene.parent!.points[t.work[n.role]]?.y ?? -1)) === scene.building;
  const cat = /asleep|in bed|resting|hiding|fear/.test(label) ? 'bed'
    : /eating|breakfast|supper/.test(label) ? 'seat'
    : /fire|chores/.test(label) ? 'fire'
    : workHere && (label === WORK[n.role] || label === 'about their work') ? 'work'
    : 'seat';
  const list = cat === 'bed' ? (plan.beds.length ? plan.beds : plan.seats) : cat === 'work' ? plan.work : cat === 'fire' ? [plan.hearth ?? plan.seats[0]] : plan.seats;
  // Share them out in a fixed order, so people don't swap beds every turn.
  const same = scene.actors
    .filter((a) => a.kind === 'npc' && !a.ally)
    .map((a) => w.npcs[a.id])
    .filter((m) => m && scene.activity(m).label === label)
    .map((m) => m.id)
    .sort();
  const k = Math.max(0, same.indexOf(n.id));
  return list[k % list.length];
}

/** People inside go about their business, or walk to the door if they're leaving. */
export function moveOccupants(scene: Scene) {
  const parent = scene.parent!;
  const w = scene.g.w;
  const rng = scene.g.rng;
  for (const a of [...scene.actors]) {
    if (a.kind !== 'npc' || a.ally) continue;
    const n = w.npcs[a.id];
    const leaving = wantBuilding(parent, n) !== scene.building;
    const t = leaving ? scene.plan!.inside : spotFor(scene, n);
    if (leaving && manhattan(a, t) === 0) {
      scene.actors = scene.actors.filter((x) => x !== a);
      emerge(parent, a.id);
      continue;
    }
    if (a.x === t.x && a.y === t.y) continue;
    const field = distanceField(scene.grid, t, (x, y) => scene.passable(x, y));
    const d = field[scene.grid.idx(a.x, a.y)];
    if (d < 0 || !rng.chance(leaving ? 0.95 : 0.8)) continue;
    const next = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] === d - 1 && scene.free(p.x, p.y));
    if (next) Object.assign(a, next);
  }
}

/** Night, in a house that isn't open to you: a sleeper may wake. */
export function trespass(scene: Scene) {
  if (scene.woke || !isPrivateNow(scene)) return;
  const w = scene.g.w;
  const me = { x: scene.px, y: scene.py };
  const sleepers = scene.actors.filter((a) => a.kind === 'npc' && !a.ally && manhattan(a, me) <= 5);
  for (const a of sleepers) {
    const soft = w.player.sneaking ? Math.max(0.15, 0.4 - skillLevel(w, 'stealth') * 0.03) : 1;
    const lit = w.player.torch?.lit ? 2 : 1;
    if (!scene.g.rng.chance((manhattan(a, me) <= 2 ? 0.08 : 0.03) * soft * lit)) continue;
    const n = w.npcs[a.id];
    scene.woke = true;
    scene.say(a, 'Who\'s there?! Thief!', 8);
    scene.g.say(`${n.name} wakes, and sees you standing in their home.`);
    commitCrime(scene.g, scene, 'trespass', n, [n]);
    return;
  }
}

export function isPrivateNow(scene: Scene): boolean {
  const pt = scene.building!;
  const parent = scene.parent!;
  if (!(scene.hour >= 22 || scene.hour < 6)) return false;
  const kind = kindOf(parent, pt);
  if (PUBLIC.has(kind)) return false;
  return KEPT.has(kind) || living(scene.g.w).some((n) => n.home === scene.loc && scene.homeOf(n) === pt);
}

/** One turn indoors: the town outside moves on, people here move about. */
export function interiorTurn(scene: Scene) {
  scene.parent!.background();
  callOnYou(scene);
  syncOccupants(scene, false);
  moveOccupants(scene);
  trespass(scene);
}

/** At home by day, now and then a neighbour knocks and comes in for a while. */
function callOnYou(scene: Scene) {
  const w = scene.g.w;
  const town = scene.parent!;
  if (scene.building !== HOUSE || !owns(w, scene.loc) || scene.hour < 9 || scene.hour >= 20 || town.visits.size) return;
  if (!scene.g.rng.chance(1 / 120)) return;
  const friend = town.actors.find((a) => a.kind === 'npc' && !a.ally && w.npcs[a.id]?.opinion >= 25 && !w.npcs[a.id].traits.includes('child') && !scene.actors.some((b) => b.id === a.id));
  if (!friend) return;
  const n = w.npcs[friend.id];
  town.visits.set(n.id, town.turnNo + 45);
  goIn(town, n.id, HOUSE);
  const lines = [
    `"I was passing — thought I'd see how you're settling in."`,
    `"Brought you something from my kitchen. Don't argue."`,
    `"Have you heard the news? No? Sit down, then."`,
    `"I'll not stay long. Well. Maybe one cup."`,
  ];
  const line = lines[(n.id.length + w.day) % lines.length];
  scene.g.say(`A knock — ${n.name} lets themself in. ${line}`);
  if (line.includes('kitchen')) w.player.food += 1;
}

const isDark = (scene: Scene) => scene.night || scene.hour < 7 || scene.hour >= 19;

function hearthLit(scene: Scene) {
  const kind = scene.plan!.kind;
  const people = scene.actors.some((a) => a.kind === 'npc' && !a.ally);
  if (kind === 'inn' || kind === 'smokehouse') return true;
  if (scene.building === HOUSE && owns(scene.g.w, scene.loc)) return isDark(scene) || scene.hour < 9 || scene.g.w.weather !== 'clear'; // your own fire
  const cold = scene.g.w.weather === 'snow' || scene.g.w.weather === 'storm' || scene.g.w.weather === 'rain';
  return people && (isDark(scene) || scene.hour < 9 || cold);
}

function candlesLit(scene: Scene) {
  if (scene.plan!.kind === 'chapel') return true;
  if (scene.building === HOUSE && owns(scene.g.w, scene.loc)) return isDark(scene);
  const w = scene.g.w;
  return isDark(scene) && scene.actors.some((a) => a.kind === 'npc' && !a.ally && !/asleep/.test(scene.activity(w.npcs[a.id]).label));
}

/** Firelight and candlelight in the gloom; daylight through the windows. */
/** How much daylight comes in through the windows: rising slowly after dawn, fading slowly after dusk. */
function daylight(scene: Scene): number {
  const w = scene.g.w;
  const h = w.minute / 60;
  const dawn = dawnHour(w.day);
  const dusk = duskHour(w.day);
  const up = Math.min(1, Math.max(0, (h - (dawn - 0.5)) / 2));
  const down = Math.min(1, Math.max(0, (dusk + 1.5 - h) / 2));
  return Math.min(up, down) * (w.weather === 'storm' ? 0.7 : w.weather === 'rain' || w.weather === 'fog' ? 0.85 : 1);
}

export function ambientInside(scene: Scene): Ambient {
  const dark = isDark(scene);
  const day = daylight(scene);
  const out: Ambient = { smoke: [], sparks: [], embers: [], lights: [], darkness: 0.3 + 0.44 * (1 - day) };
  const fire = hearthLit(scene);
  const candles = candlesLit(scene);
  const forge = scene.parent!.forgeLit();
  for (const l of scene.plan!.lights) {
    if (l.kind === 'window' && day > 0.08) out.lights.push({ x: l.x, y: l.y, r: 2 + 4 * day });
    if (l.kind === 'hearth') {
      if (fire) {
        out.lights.push({ x: l.x, y: l.y, r: 6.5 });
        out.embers.push({ x: l.x, y: l.y });
      } else out.lights.push({ x: l.x, y: l.y, r: 1.5 });
    }
    if (l.kind === 'candle' && candles) out.lights.push({ x: l.x, y: l.y, r: 3 });
    if (l.kind === 'forge' && forge) {
      out.lights.push({ x: l.x, y: l.y, r: 6 });
      out.sparks.push({ x: l.x, y: l.y });
    }
  }
  if (torchLit(scene.g.w)) out.lights.push({ x: scene.px, y: scene.py, r: 5, kind: 'torch' });
  void dark;
  return out;
}

/** How the inside of a building is drawn. */
export function terrainInside(scene: Scene, x: number, y: number): Cell {
  const c = scene.grid.get(x, y);
  const h = hash(x, y);
  switch (c) {
    case '#':
      return { ch: scene.wallGlyph(x, y), tone: 'ink' };
    case 'W':
      return { ch: '□', tone: 'mid' };
    case 'E':
      return { ch: '∩', tone: 'bold' };
    case '.':
      return { ch: h % 9 === 0 ? '·' : ' ', tone: 'faint' };
    case ',':
      return { ch: '░', tone: 'mid' };
    case 'B':
      return { ch: '≡', tone: 'ink' };
    case 'h':
      return { ch: 'h', tone: 'mid' };
    case 'P':
      return { ch: '═', tone: 'mid' };
    case 'O':
      return { ch: '"', tone: 'mid' };
    case 'N':
    case 'D':
      return { ch: 'π', tone: 'ink' };
    case 'L':
      return { ch: 'Ш', tone: 'mid' };
    case 'X':
      return { ch: 'ø', tone: 'mid' };
    case 'H':
      return hearthLit(scene) ? { ch: '☼', tone: 'ember' } : { ch: '∩', tone: 'faint' };
    case '!':
      return candlesLit(scene) ? { ch: '¡', tone: 'ember' } : { ch: 'i', tone: 'faint' };
    case 'C':
      return { ch: '═', tone: 'bold' };
    case 'F':
      return scene.parent!.forgeLit() ? { ch: '☼', tone: 'ember' } : { ch: '▲', tone: 'faint' };
    case 'V':
      return { ch: '┬', tone: 'ink' };
    case 'Q':
      return { ch: '†', tone: 'bold' };
    case 'J':
      return { ch: '╫', tone: 'mid' };
    case 'R':
      return { ch: '╪', tone: 'mid' };
    case 'M':
      return { ch: '◎', tone: 'ink' };
    case 'U':
      return { ch: 'U', tone: 'mid' };
    case 'G':
      return { ch: '╬', tone: 'mid' };
    default:
      return { ch: ' ', tone: 'faint' };
  }
}

/** Words for furniture and rooms. */
export function describeInside(scene: Scene, x: number, y: number, tile?: string): string | undefined {
  const c = tile ?? scene.grid.get(x, y);
  const kind = scene.plan!.kind;
  const t = scene.town!;
  const trophy = scene.plan!.trophies?.find((p) => p.x === x && p.y === y);
  if (trophy && c === 'J') return trophy.text;
  switch (c) {
    case 'B': {
      const owners = living(scene.g.w).filter((n) => n.home === scene.loc && scene.homeOf(n) === scene.building && !is(n, 'bandit'));
      return kind === 'inn' ? 'A guest bed. The sheets are almost clean.' : kind === 'barn' ? 'A straw pallet, for travellers and the down-on-their-luck.' : owners.length ? `A bed. This is ${owners.map((o) => o.name).join(' and ')}'s house.` : 'A bed.';
    }
    case 'H':
      return hearthLit(scene) ? 'The hearth. The fire crackles and spits. (E to warm yourself.)' : 'The hearth, banked low: ash and a few red embers.';
    case '!':
      return candlesLit(scene) ? 'A tallow candle, burning low.' : 'A candle, unlit.';
    case 'N':
      return 'A table, scarred with knife marks and rings from cups.';
    case 'D':
      return 'A writing desk, piled with tallies, letters and complaints.';
    case 'L':
      return kind === 'healer' ? 'Shelves of dried herbs and stoppered jars.' : kind === 'hall' ? 'Shelves of ledgers and rolled maps.' : 'Shelves: crocks, jars, folded cloth.';
    case 'X':
      return kind === 'mill' ? 'Sacks of flour, stacked high.' : kind === 'inn' ? 'Casks of ale.' : 'Barrels and sacks.';
    case 'C':
      return 'The counter. (E for food or a room.)';
    case 'V':
      return 'An anvil, worn bright on top.';
    case 'Q':
      return 'The altar. A plain cloth, a bowl of water, and candles either side.';
    case 'J':
      return kind === 'hunter' ? 'Pelts and snares, hung up to dry.' : 'A rack of spears and old swords.';
    case 'R':
      return 'Racks of fish and eel, slowly smoking.';
    case 'M':
      return 'The millstones, grinding with the turn of the wheel.';
    case 'U':
      return 'A cauldron of something green and medicinal.';
    case 'G':
      return 'A loom, half-way through a length of grey wool.';
    case 'P':
      return kind === 'chapel' ? 'A pew, polished smooth by generations.' : 'A long bench.';
    case 'O':
      return 'Straw, for sleeping on.';
    case ',':
      return 'A rug, rather worn.';
    case 'W':
      return isDark(scene) ? 'A shuttered window.' : 'A window. Daylight falls through the warped glass.';
    case 'E':
      return `The door, out to ${scene.g.here.name}.`;
    case 'h':
      return 'A chair.';
    case 'F':
      return undefined; // the forge has its own words
  }
  if (c === '.' || c === ' ') {
    const room = scene.plan!.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    if (room) return `${cap(t.buildings[scene.building!])}: ${room.name}.`;
  }
  return undefined;
}

export const walkableInside = (c: string) => INSIDE_WALK.has(c);
