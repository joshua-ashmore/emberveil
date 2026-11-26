// Fire. Strike a flint by a haystack, a woodpile, a field of ripe wheat or the wall of a house and it
// catches; left alone it grows, jumps to whatever's beside it, and burns it to ash — a house to a shell
// (rebuilt in time, if the town can afford it), a field to black stubble (and the town's food with it).
// Rain damps it down. When the bell goes, the town turns out: the able fetch water from the well, the
// river or a trough and throw it on the flames; children and the old stand back and watch. Set a fire
// where anyone can see and it's arson — the worst crime short of murder.

import type { Point } from '../../engine/map.ts';
import { DIRS } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { clamp, is, living, news, record, remember } from '../../engine/world.ts';
import { dayOfSeason, seasonOf } from '../../content/rules/calendar.ts';
import { commitCrime, lawOf } from '../crime.ts';
import { blameSomeone } from '../../content/arson.ts';
import { roofOver } from './buildings.ts';
import type { PropKind } from './props.ts';
import { cap, manhattan, NEIGHBOURS8 } from './util.ts';
import type { Scene, Actor } from '../scene.ts';

export interface Blaze {
  heat: number; // 0–100: at 100 it's burned
  x: number;
  y: number;
  cell?: number; // a prop or a field cell
  pt?: string; // a building
  set?: boolean; // you started it
  seen?: boolean; // and someone saw
}

const FIREPROOF = new Set<PropKind>(['lamp', 'stones', 'birdbath', 'anvil', 'quench', 'trough', 'ash']);
const WORDS: Partial<Record<PropKind, string>> = {
  haystack: 'the haystack', woodpile: 'the woodpile', cart: 'the handcart', crates: 'the crates', sacks: 'the sacks', millsacks: 'the flour sacks',
  barrel: 'the water butt', keg: 'the kegs', bench: 'the bench', table: 'the table', noticeboard: 'the notice board', washing: 'the washing',
  loomframe: 'the cloth frame', hides: 'the hides', nets: 'the nets', fishrack: 'the fish rack', dummy: 'the straw man', weapons: 'the spear rack',
  banner: 'the banner', bush: 'the bush', stump: 'the stump', scarecrow: 'the scarecrow', signpost: 'the signpost', chopblock: 'the chopping block',
  flowerbed: 'the flower bed', pots: 'the pots', herbs: 'the herb patch', flowers: 'the wildflowers',
};

const keyOf = (b: { cell?: number; pt?: string }) => (b.pt ? `b:${b.pt}` : `c:${b.cell}`);
const wet = (scene: Scene) => ['rain', 'storm', 'snow'].includes(scene.g.w.weather);
/** Late summer and autumn, the fields stand dry and ready to go up; spring's green shoots won't catch. */
const fieldsBurn = (scene: Scene) => ['summer', 'autumn'].includes(seasonOf(scene.g.w.day)) && !wet(scene);
/** How readily things burn this time of year: tinder-dry by late summer, damp in spring, cold in winter. */
export function dryness(day: number): number {
  const s = seasonOf(day);
  if (s === 'summer') return dayOfSeason(day) > 14 ? 1.45 : 1.15;
  return { spring: 0.65, autumn: 1, winter: 0.6 }[s];
}

/** What would burn at (x, y), if anything. */
export function burnable(scene: Scene, x: number, y: number): (Omit<Blaze, 'heat'> & { name: string }) | undefined {
  if (scene.kind !== 'town' || !scene.grid.inside(x, y)) return undefined;
  const i = scene.grid.idx(x, y);
  const prop = scene.props.get(i);
  if (prop) return FIREPROOF.has(prop.kind) ? undefined : { x, y, cell: i, name: WORDS[prop.kind] ?? 'it' };
  const pt = scene.cellBuilding.get(i);
  if (pt) return scene.burned(pt) ? undefined : { x, y, pt, name: scene.town!.buildings[pt] ?? 'the house' };
  const mem = scene.g.w.maps[scene.loc];
  if (scene.floorPlan?.get(x, y) === '"' && !mem?.scorched?.[i] && fieldsBurn(scene)) return { x, y, cell: i, name: 'the crops' };
  return undefined;
}

export function burningAt(scene: Scene, x: number, y: number): Blaze | undefined {
  const i = scene.grid.idx(x, y);
  const c = scene.blazes.get(`c:${i}`);
  if (c) return c;
  const pt = scene.cellBuilding.get(i);
  return pt ? scene.blazes.get(`b:${pt}`) : undefined;
}

export function ignite(scene: Scene, b: Omit<Blaze, 'heat'>, heat = 6): Blaze {
  const blaze = { ...b, heat };
  scene.blazes.set(keyOf(b), blaze);
  return blaze;
}

/** What you'd set alight if you struck a flint now: a thing beside you before a wall, a wall before a field. */
export function burnTarget(scene: Scene) {
  if (scene.kind !== 'town') return undefined;
  const near = DIRS.map(([dx, dy]) => burnable(scene, scene.px + dx, scene.py + dy)).filter((b): b is NonNullable<typeof b> => !!b && !burningAt(scene, b.x, b.y));
  return near.find((b) => b.cell !== undefined && scene.props.has(b.cell)) ?? near.find((b) => b.pt) ?? near[0];
}

/** You strike a flint by whatever's next to you that will burn. */
export function playerBurn(scene: Scene, at?: Point) {
  const g = scene.g;
  if (scene.kind !== 'town') return g.say('Nothing here worth burning.');
  const pick = at ? burnable(scene, at.x, at.y) : burnTarget(scene);
  if (!pick) return g.say('There\'s nothing beside you that would burn. (Stand next to a haystack, a woodpile, a field or a wall.)');
  if (wet(scene)) return g.say(`You strike sparks at ${pick.name}, but everything is soaked. It won't catch.`);
  const blaze = ignite(scene, pick, pick.pt ? 8 : 15);
  blaze.set = true;
  scene.arsonWhat ??= pick.name;
  scene.sounds.push('hit');
  g.say(`You strike your flint. Sparks catch in ${pick.name}, and a little flame takes hold.`);
  const owner = pick.pt ? living(g.w).find((n) => n.location === scene.loc && n.home === scene.loc && scene.homeOf(n) === pick.pt) : undefined;
  blaze.seen = commitCrime(g, scene, 'arson', owner);
  if (blaze.seen) raiseAlarm(scene);
  scene.endTurn(1);
}

/** At the well (or the water's edge) while something burns: fill a pail. */
export function fillPail(scene: Scene) {
  if (scene.playerBucket) return scene.g.say('Your pail is already full. Get it to the fire!');
  scene.playerBucket = true;
  scene.g.say('You grab a pail and fill it. Now run!');
  scene.endTurn(1);
}

/** Throw your pail on the flames. */
export function throwWater(scene: Scene, b: Blaze) {
  scene.playerBucket = false;
  scene.fireHelp++;
  b.heat -= b.pt ? 14 : 40;
  scene.sounds.push('splash');
  scene.g.say(b.heat <= 0 ? 'You throw the water — hiss and steam — and that patch is out.' : 'You throw the water. Steam and a hiss — the flames fall back, then rise again.');
  if (b.heat <= 0) out(scene, b);
  scene.endTurn(1);
}

/** You beat at the flames beside you (or with water, if you had any — you don't). */
export function beatFlames(scene: Scene, b: Blaze) {
  b.heat -= b.pt ? 5 : 22;
  scene.g.say(b.pt ? 'You beat at the flames on the wall with your coat. It barely helps — they need water.' : 'You stamp and beat at the flames.');
  if (b.heat <= 0) out(scene, b);
  scene.endTurn(1);
}

function raiseAlarm(scene: Scene) {
  if (scene.fireAlarm) return;
  scene.fireAlarm = true;
  scene.sounds.push('bell');
  const shouter = scene.actors.find((a) => a.kind === 'npc' && !a.ally);
  if (shouter) scene.say(shouter, 'FIRE! Fire! Bring water!', 8);
  scene.g.say('Someone is shouting "Fire!" — and a bell starts ringing.');
}

/** A fire you set and nobody saw: once it's over, the law wants someone to answer for it. */
function lookForCulprit(scene: Scene, b: Blaze, what: string) {
  if (!b.set || b.seen) return;
  const g = scene.g;
  const owner = b.pt ? living(g.w).find((n) => n.home === scene.loc && scene.homeOf(n) === b.pt) : undefined;
  const companion = g.w.player.companion ? [g.w.player.companion] : [];
  const line = blameSomeone(g.w, scene.loc, scene.arsonWhat ?? what, owner, lawOf(g, scene.loc), companion);
  scene.arsonWhat = undefined;
  if (line) g.say(`(Word goes round: ${line})`);
}

function out(scene: Scene, b: Blaze) {
  scene.blazes.delete(keyOf(b));
  if (![...scene.blazes.values()].some((x) => x.set)) lookForCulprit(scene, b, b.pt ? scene.town!.buildings[b.pt] : 'the edge of town');
  if (b.pt) {
    scene.g.say(`The fire at ${scene.town!.buildings[b.pt]} is out. The walls are blackened, but it stands.`);
    news(scene.g.w, scene.loc, `A fire at ${scene.town!.buildings[b.pt]} in ${scene.g.here.name} was put out before it took the house.`);
  }
}

/** Whatever's left when something burns. */
function burnOut(scene: Scene, b: Blaze) {
  const w = scene.g.w;
  const mem = (w.maps[scene.loc] ??= {});
  scene.blazes.delete(keyOf(b));
  const place = scene.g.here;
  if (![...scene.blazes.values()].some((x) => x.set)) lookForCulprit(scene, b, b.pt ? scene.town!.buildings[b.pt] : 'the edge of town');
  if (b.pt) {
    const name = scene.town!.buildings[b.pt];
    w.flags[`burned:${scene.loc}:${b.pt}`] = w.day;
    w.flags[`burnedBy:${scene.loc}:${b.pt}`] = b.set && b.seen ? 'the traveller, in plain sight' : 'a fire nobody can account for';
    roofOver(scene);
    const homeless = living(w).filter((n) => n.home === scene.loc && scene.homeOf(n) === b.pt);
    for (const n of homeless) if (b.set && b.seen) remember(w, n, { weight: -60, text: 'you burned my home to the ground', id: `burned:${b.pt}:${w.day}` });
    const line = `${cap(name)} burned down in ${place.name}${b.set && b.seen ? ' — and everyone knows who set it' : ''}.`;
    news(w, scene.loc, line);
    if (b.set) record(w, `${cap(name)} in ${place.name} burned down${b.seen ? '. You were seen setting the fire' : '. No one saw who set the fire'}.`);
    place.prosperity = clamp(place.prosperity - 6, 0, 100);
    scene.g.say(`${cap(name)} collapses in a roar of sparks. Only blackened walls are left.`);
    return;
  }
  const i = b.cell!;
  if (scene.props.has(i)) {
    scene.pathVersion++;
    scene.props.set(i, { kind: 'ash', v: scene.props.get(i)!.v });
    (mem.ash ??= {})[i] = w.day;
  } else {
    (mem.scorched ??= {})[i] = w.day;
    place.food = clamp(place.food - 0.5, 0, 100);
  }
}

/** You carried water with the rest of them: the town remembers. */
function thankFirefighter(scene: Scene) {
  const w = scene.g.w;
  for (const n of living(w).filter((x) => x.home === scene.loc)) remember(w, n, { weight: 6, text: 'you fought the fire with us, pail after pail', id: `firehelp:${w.day}` });
  const gift = scene.g.rng.int(3, 8);
  w.player.gold += gift;
  const a = scene.actors.find((x) => x.kind === 'npc' && !x.ally);
  if (a) scene.say(a, 'Thank you. Truly.', 6);
  scene.g.say(`The fire's out. Soot-faced, people clap you on the back; someone presses ${gift} gold into your hand. "You didn't have to do that."`);
}

/** On arriving: things burned lately are still ash; fields burned lately are still black. */
export function applyBurns(scene: Scene) {
  const w = scene.g.w;
  const mem = w.maps[scene.loc];
  if (!mem) return;
  for (const [k, day] of Object.entries(mem.ash ?? {})) {
    const i = Number(k);
    if (w.day - day > 12) delete mem.ash![k];
    else if (scene.props.has(i)) scene.props.set(i, { kind: 'ash', v: scene.props.get(i)!.v });
  }
  for (const [k, day] of Object.entries(mem.scorched ?? {})) if (w.day - day > (seasonOf(w.day) === 'spring' ? 6 : 24)) delete mem.scorched![k];
}

const ringCache = new WeakMap<Scene, Map<string, Point[]>>();
/** The cells just outside a building, where fire leaps to and from it. */
function ringOf(scene: Scene, pt: string): Point[] {
  let m = ringCache.get(scene);
  if (!m) ringCache.set(scene, (m = new Map()));
  let r = m.get(pt);
  if (!r) {
    const g = scene.grid;
    const cells = scene.buildings[pt];
    const seen = new Set<number>();
    r = [];
    for (const i of cells) {
      for (const [dx, dy] of NEIGHBOURS8) {
        const x = (i % g.w) + dx;
        const y = Math.floor(i / g.w) + dy;
        const j = g.idx(x, y);
        if (g.inside(x, y) && !cells.has(j) && !seen.has(j)) (seen.add(j), r.push({ x, y }));
      }
    }
    m.set(pt, r);
  }
  return r;
}

/** A minute of fire: it grows, spreads, burns out — or the rain beats it. */
export function fireTurn(scene: Scene) {
  if (!scene.blazes.size) {
    if (scene.fireAlarm && scene.fireHelp >= 2 && !scene.fireSetByYou) thankFirefighter(scene);
    scene.fireAlarm = false;
    scene.fireHelp = 0;
    scene.fireSetByYou = false;
    scene.playerBucket = false;
    return;
  }
  if ([...scene.blazes.values()].some((b) => b.set)) scene.fireSetByYou = true;
  const rng = scene.g.rng;
  const damp = wet(scene) ? 7 : 0;
  const dry = dryness(scene.g.w.day);
  for (const b of [...scene.blazes.values()]) {
    b.heat += (b.pt ? 2.5 : 6) * dry - damp;
    if (b.heat <= 0) {
      out(scene, b);
      continue;
    }
    if (b.heat >= 25) raiseAlarm(scene);
    if (b.heat >= 35) {
      const around: Point[] = b.pt ? ringOf(scene, b.pt) : NEIGHBOURS8.map(([dx, dy]) => ({ x: b.x + dx, y: b.y + dy }));
      for (const q of around) {
        const t = burnable(scene, q.x, q.y);
        if (!t || burningAt(scene, q.x, q.y)) continue;
        const crop = t.cell !== undefined && !scene.props.has(t.cell);
        const chance = t.pt ? 0.025 : crop ? (b.pt ? 0.02 : 0.1) : b.pt ? 0.03 : 0.05;
        if (rng.chance(chance * dry)) ignite(scene, { x: t.x, y: t.y, cell: t.cell, pt: t.pt, set: b.set, seen: b.seen });
      }
    }
    if (b.heat >= 100) burnOut(scene, b);
  }
}

// ---------------------------------------------------------------- the town turns out

/** When the bell's rung: the able fight the fire; the young and old watch from a safe way off. */
export function onFireDuty(scene: Scene, n: NPC): { spot: string; label: string } | undefined {
  if (!scene.fireAlarm || !scene.blazes.size || scene.raid) return undefined;
  if (n.traits.includes('child') || n.age >= 68 || is(n, 'sick') || is(n, 'injured')) return { spot: 'watch-fire', label: 'watching the fire, frightened' };
  const a = scene.actors.find((x) => x.id === n.id);
  return { spot: 'fire', label: a?.bucket ? 'running water to the fire' : 'fetching water for the fire' };
}

/** Distances out from a set of cells, over walkable ground. */
function fieldFrom(scene: Scene, goals: Point[]): Int16Array {
  const g = scene.grid;
  const d = new Int16Array(g.w * g.h).fill(-1);
  const queue: number[] = [];
  for (const p of goals) {
    const i = g.idx(p.x, p.y);
    if (g.inside(p.x, p.y) && scene.passable(p.x, p.y) && d[i] < 0) (d[i] = 0, queue.push(i));
  }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    for (const [dx, dy] of DIRS) {
      const j = g.idx(x + dx, y + dy);
      if (g.inside(x + dx, y + dy) && d[j] < 0 && scene.passable(x + dx, y + dy)) (d[j] = d[i] + 1, queue.push(j));
    }
  }
  return d;
}

const fields = new WeakMap<Scene, { turn: number; water: Int16Array; fire: Int16Array }>();
function fieldsFor(scene: Scene) {
  let f = fields.get(scene);
  if (f && f.turn === scene.turnNo) return f;
  const g = scene.grid;
  // Water: beside the well, a pond or river, a trough or a water butt.
  const water: Point[] = [];
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const c = g.get(x, y);
      const p = scene.props.get(g.idx(x, y));
      if (c === 'o' || c === '~' || p?.kind === 'trough' || p?.kind === 'quench' || p?.kind === 'barrel') for (const [dx, dy] of DIRS) water.push({ x: x + dx, y: y + dy });
    }
  }
  const fire: Point[] = [];
  for (const b of scene.blazes.values()) {
    fire.push(...(b.pt ? ringOf(scene, b.pt) : NEIGHBOURS8.map(([dx, dy]) => ({ x: b.x + dx, y: b.y + dy }))));
  }
  f = { turn: scene.turnNo, water: fieldFrom(scene, water), fire: fieldFrom(scene, fire) };
  fields.set(scene, f);
  return f;
}

function stepDown(scene: Scene, a: Actor, field: Int16Array): boolean {
  const d = field[scene.grid.idx(a.x, a.y)];
  if (d <= 0) return false;
  const next = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] === d - 1 && scene.free(p.x, p.y));
  if (next) Object.assign(a, next);
  return true;
}

/** The blaze beside someone standing at the fire's edge. */
function blazeBeside(scene: Scene, a: Point): Blaze | undefined {
  for (const [dx, dy] of NEIGHBOURS8) {
    const b = burningAt(scene, a.x + dx, a.y + dy);
    if (b) return b;
  }
  return undefined;
}

/** One turn of someone fighting (or watching) the fire. Returns true if that was their turn. */
export function firefight(scene: Scene, a: Actor, n: NPC): boolean {
  const duty = onFireDuty(scene, n);
  if (!duty) {
    a.bucket = false;
    return false;
  }
  const f = fieldsFor(scene);
  if (duty.spot === 'watch-fire') {
    // Close enough to see, not to be singed.
    const d = f.fire[scene.grid.idx(a.x, a.y)];
    if (d > 6 || d < 0) stepDown(scene, a, f.fire);
    else if (scene.g.rng.chance(0.04)) scene.say(a, scene.g.rng.pick(['Oh, no, no…', 'Is everyone out?', 'Look at it go!', 'Gods keep us.'])!, 4);
    return true;
  }
  if (!a.bucket) {
    if (f.water[scene.grid.idx(a.x, a.y)] === 0) {
      a.bucket = true;
      if (scene.g.rng.chance(0.2)) scene.say(a, 'Water! Here!', 3);
      return true;
    }
    stepDown(scene, a, f.water);
    return true;
  }
  const b = blazeBeside(scene, a);
  if (b) {
    a.bucket = false;
    b.heat -= b.pt ? 11 : 34;
    scene.sounds.push('splash');
    if (scene.g.rng.chance(0.25)) scene.say(a, scene.g.rng.pick(['More water!', 'Keep it coming!', "It's spreading!", 'Again!'])!, 3);
    if (b.heat <= 0) out(scene, b);
    return true;
  }
  stepDown(scene, a, f.fire);
  return true;
}

/** Fire, for the pictures and the ink: where, and how fierce. A building burns in patches across its roof. */
export function flames(scene: Scene): Array<Point & { heat: number }> {
  const out: Array<Point & { heat: number }> = [];
  for (const b of scene.blazes.values()) {
    if (!b.pt) {
      out.push({ x: b.x, y: b.y, heat: b.heat });
      continue;
    }
    const cells = [...scene.buildings[b.pt]];
    const k = Math.max(1, Math.round((b.heat / 100) * cells.length * 0.6));
    const step = Math.max(1, Math.floor(cells.length / k));
    // Starting where it caught, spreading across.
    const start = cells.reduce((best, i, j) => (manhattan({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) }, b) < manhattan({ x: cells[best] % scene.grid.w, y: Math.floor(cells[best] / scene.grid.w) }, b) ? j : best), 0);
    for (let j = 0; j < k; j++) {
      const i = cells[(start + j * step) % cells.length];
      out.push({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w), heat: b.heat });
    }
  }
  return out;
}

/** You leave town while something's burning: the big fires take what they were taking; the small ones are put out. */
export function abandonFires(scene: Scene) {
  for (const b of [...scene.blazes.values()]) {
    if (b.heat >= 45 && !wet(scene)) burnOut(scene, b);
    else scene.blazes.delete(keyOf(b));
  }
  scene.fireAlarm = false;
}
