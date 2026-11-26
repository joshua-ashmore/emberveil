// Where townsfolk go, what they do, and what they say to each other.

import { barkFor, chatterTopic } from '../../content/barks.ts';
import type { Point } from '../../engine/map.ts';
import { DIRS, distanceField } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { feudsOf, is, learn, living, news, npcsAt, otherSide } from '../../engine/world.ts';
import { fineHere, lawOf } from '../crime.ts';
import { patrolling } from '../standing.ts';
import { initial, manhattan, WORK } from './util.ts';
import { beingRebuilt, emergeAll, goIn, roofOver, wantBuilding } from './buildings.ts';
import type { Scene, Actor } from '../scene.ts';
import { nextLamp, onRounds, tendLamp } from './lamps.ts';
import { careerOf, titleOf, tradeOf } from '../careers.ts';
import { bonfireLit } from './look.ts';
import { onTheProwl, prowl, prowlSpot } from './firebug.ts';
import { isOutCold } from './moves.ts';
import { visibilityTo } from './stealth.ts';
import { firefight, onFireDuty } from './fire.ts';

export function homeOf(scene: Scene, n: NPC): string {
  const t = scene.town!;
  if (n.home !== scene.loc) return t.lodging;
  const w = scene.g.w;
  const candidates = [n.id, n.spouse, ...n.kin].filter((x): x is string => !!x).map((id) => w.homes[id] ?? t.homes[id]);
  return candidates.find((pt) => pt && !scene.burned(pt)) ?? t.lodging;
}

/** Where people gather out of doors: the town's social spot if it's open ground, else the green or the well. */
export function outdoors(scene: Scene): string {
  const t = scene.town!;
  if (!indoorSpot(scene, t.social)) return t.social;
  return scene.points.s && !indoorSpot(scene, 's') ? 's' : 'w';
}

/** A building, or a spot inside one (the inn's counter). */
function indoorSpot(scene: Scene, pt: string): boolean {
  const p = scene.points[pt];
  return !!scene.town!.buildings[pt] || (!!p && scene.cellBuilding.has(scene.grid.idx(p.x, p.y)));
}

/** What indoor trades come outside to do for a while. */
const STEP_OUT: Record<string, string> = {
  healer: 'drying herbs in the sun', weaver: 'hanging cloth out to dry', smith: 'cooling a blade by the door', innkeeper: 'rolling barrels in',
  priest: 'sweeping the chapel step', miller: 'loading flour sacks', woodcutter: 'stacking logs', hunter: 'scraping a hide',
  apprentice: 'hanging fish on the rack', netmaker: 'spreading nets out', elder: 'taking the air', captain: 'watching the road',
  baker: 'cooling loaves on the sill',
};
const CHORES = ['splitting kindling', 'beating a rug', 'sweeping the step', 'fetching water', 'mending the fence', 'pegging out washing', 'shelling peas on the step'];

export function baseTarget(scene: Scene, n: NPC): string {
  return scene.activity(n).spot;
}

/**
 * A person's day: breakfast at home, work, lunch (the inn if there is one and they fancy it), an
 * afternoon errand to the market or chores, an evening with friends, bed. Each person's timings shift
 * a little from day to day; funerals, weddings, raids and quarrels interrupt everything.
 */
export function activity(scene: Scene, n: NPC): { spot: string; label: string } {
  const t = scene.town!;
  const w = scene.g.w;
  const h = w.minute / 60;
  const home = scene.homeOf(n);
  const seed = (Array.from(n.id).reduce((a, c) => a * 31 + c.charCodeAt(0), 7) + w.day * 17) >>> 0;
  const late = (seed % 3) * 0.5; // 0, 0.5 or 1 hour later than the next person
  const child = n.traits.includes('child');
  const has = (pt: string) => !!scene.points[pt] && !scene.burned(pt);
  if (scene.raid) return { spot: home, label: 'hiding indoors' };
  if (scene.panicUntil > scene.turnNo) return { spot: home, label: 'running home in fear' };
  if (is(n, 'sick')) return { spot: home, label: 'in bed with a fever' };
  if (is(n, 'injured')) return { spot: home, label: 'resting a wound' };
  if (scene.outCold.has(n.id)) return { spot: home, label: 'lying senseless' };
  const fire = onFireDuty(scene, n);
  if (fire) return fire;
  if (onTheProwl(scene, n)) return { spot: 'prowl', label: 'out late, for some reason' };
  const rounds = onRounds(scene, n);
  if (rounds) return { spot: 'lamps', label: rounds === 'light' ? 'lighting the street lamps' : 'putting out the street lamps' };
  // After a crime, the watch walks the town by night, from one open spot to the next.
  if ((n.role === 'captain' || n.role === 'guard') && patrolling(w, scene.loc) && (h >= 20 || h < 2)) {
    const beat = ['w', 'm', 'y', 's', 'p', 'f', 'l'].filter(has);
    if (beat.length) return { spot: beat[Math.floor(w.minute / 20 + (n.role === 'guard' ? 2 : 0)) % beat.length], label: 'on patrol' };
  }
  if (h < 6 + late || h >= 22.5 - (n.age > 60 ? 1.5 : 0) + late) return { spot: home, label: 'asleep' };
  if (h < 7 + late) return { spot: home, label: 'having breakfast' };
  if (scene.funeral && h >= 10 && h < 12 && has('y')) return { spot: 'y', label: 'at the funeral' };
  if (bonfireLit(scene) && h < 22.5 + late && (n.age < 70 || h < 21)) return { spot: outdoors(scene), label: n.traits.includes('child') ? 'running round the bonfire' : 'at the bonfire' };
  if (w.flags[`wedding:${scene.loc}`] === w.day && h >= 11 && h < 15) return { spot: t.social, label: 'at the wedding feast' };
  if (scene.feudScene && scene.turnNo < scene.feudScene.until) return { spot: t.social, label: 'watching the quarrel' };
  const out = outdoors(scene);
  const foul = ['rain', 'storm', 'snow'].includes(w.weather);
  if (child) return h < 19 ? { spot: seed % 3 === 0 || foul ? home : seed % 3 === 1 ? out : `yard:${home}`, label: 'playing' } : { spot: home, label: 'being called in for supper' };
  const work = t.work[n.role];
  let working = { spot: work && !scene.burned(work) ? work : out, label: WORK[n.role] ?? 'about their work' };
  // A burned house going back up: the town's labourers (and the family) lend a hand.
  const rebuilding = h >= 8 && h < 17 && !foul ? beingRebuilt(scene) : undefined;
  if (rebuilding && (['labourer', 'woodcutter', 'carter', 'farmhand', 'apprentice'].includes(n.role) || home === t.lodging && n.home === scene.loc)) {
    return { spot: `yard:${rebuilding}`, label: `rebuilding ${t.buildings[rebuilding]}` };
  }
  // Indoor trades step outside now and then: a breath of air, a job that wants the daylight.
  const slot = Math.floor(w.minute / 40);
  if (indoorSpot(scene, working.spot) && n.role !== 'innkeeper' && !foul && h >= 8 && h < 18 && (seed + slot * 7) % 4 === 0) {
    const wp = scene.points[working.spot];
    const b = (wp && scene.cellBuilding.get(scene.grid.idx(wp.x, wp.y))) ?? working.spot;
    working = { spot: `yard:${b}`, label: STEP_OUT[n.role] ?? 'taking a breather outside' };
  }
  if (n.role === 'innkeeper') return h < 23 ? working : { spot: home, label: 'asleep' };
  if (h >= 12 + late && h < 13 + late) {
    const inn = has('i') && seed % 2 === 0 && living(w).some((x) => x.role === 'innkeeper' && x.location === scene.loc);
    return inn ? { spot: 'i', label: 'eating at the inn' } : { spot: home, label: 'eating at home' };
  }
  if (h >= 16 + late && h < 17 + late) {
    const scarce = scene.g.here.food < 50;
    if (has('m') && (scarce || seed % 3 === 0)) return { spot: 'm', label: scarce ? 'queueing for bread at the market' : 'buying food at the market' };
    if (!foul && seed % 3 === 1) return { spot: `yard:${home}`, label: CHORES[seed % CHORES.length] };
    return { spot: home, label: 'doing chores at home' };
  }
  if (h >= 18 + late) {
    if (n.age > 60 && h >= 20) return foul || seed % 2 ? { spot: home, label: 'by the fire at home' } : { spot: `yard:${home}`, label: 'sitting out on the bench' };
    if (has('i') && (foul || (h >= 20 && seed % 3 === 0))) return { spot: 'i', label: 'drinking at the inn' };
    if (!foul && h < 21 && seed % 4 === 1) return { spot: `yard:${home}`, label: 'chatting over the fence' };
    return { spot: out, label: n.traits.includes('gossip') ? 'catching up on gossip' : 'passing the evening with friends' };
  }
  return working;
}

/** Has an unasked-about request, and comes looking for you. */
export function lawWants(scene: Scene, n: NPC): boolean {
  return !scene.lawCame && fineHere(scene.g, scene.loc) > 0 && lawOf(scene.g, scene.loc)?.id === n.id && !scene.raid;
}

export function approaching(scene: Scene, n: NPC): boolean {
  if (scene.away) return false;
  if (scene.lawWants(n)) {
    const a = scene.actors.find((x) => x.id === n.id);
    return !!a && a.kind === 'npc' && scene.visible[scene.grid.idx(a.x, a.y)] === 1;
  }
  const r = n.request;
  if (!r || r.accepted || r.approached || scene.raid || scene.night) return false;
  if (r.progress >= scene.g.content.requests[r.kind].goal) return false;
  const a = scene.actors.find((x) => x.id === n.id);
  return !!a && visibilityTo(scene, a) >= 0.25 && manhattan(a, { x: scene.px, y: scene.py }) <= 40;
}

/** Where this person wants to be right now. Feuding neighbours keep out of each other's way. */
export function targetFor(scene: Scene, n: NPC): Point {
  if (scene.approaching(n)) return { x: scene.px, y: scene.py };
  // Children trail after a famous hero, at a respectful distance.
  if (n.traits.includes('child') && famous(scene) && !scene.night && !scene.raid && manhattan({ x: scene.px, y: scene.py }, scene.actors.find((a) => a.id === n.id) ?? { x: -99, y: -99 }) <= 8) {
    return { x: scene.px + (n.id.length % 2 ? 2 : -2), y: scene.py + 1 };
  }
  let pt = scene.baseTarget(n);
  const feud = scene.feudScene && scene.turnNo < scene.feudScene.until ? scene.feudScene : undefined;
  if (!feud || (feud.a !== n.id && feud.b !== n.id)) {
    for (const f of feudsOf(scene.g.w, n)) {
      const o = scene.g.w.npcs[otherSide(f, n.id)];
      if (o?.alive && o.location === scene.loc && n.id > o.id && scene.baseTarget(o) === pt && !feud) pt = scene.homeOf(n);
    }
  }
  return spotFor(scene, pt, n);
}

const areas = new WeakMap<Scene, Map<string, Point[]>>();
/**
 * The cell this person heads for at a spot. Buildings: the door. Open ground — a field, the green, the
 * well — is spread out among everyone there, each with their own place, and they shift about now and then.
 * `yard:x` is the ground just outside building x.
 */
export function spotFor(scene: Scene, pt: string, n: NPC): Point {
  const t = scene.town!;
  const fallback = scene.points[t.spawn];
  if (pt === 'lamps') return nextLamp(scene, n) ?? scene.doorFronts[scene.homeOf(n)] ?? fallback;
  if (pt === 'fire' || pt === 'watch-fire') return fallback; // moved by firefight()
  if (pt === 'prowl') return prowlSpot(scene) ?? fallback;
  if (indoorSpot(scene, pt)) return scene.points[pt] ?? fallback;
  let cache = areas.get(scene);
  if (!cache) areas.set(scene, (cache = new Map()));
  let cells = cache.get(pt);
  if (!cells) {
    cells = pt.startsWith('yard:') ? yardCells(scene, pt.slice(5)) : openCells(scene, pt);
    cache.set(pt, cells);
  }
  if (!cells.length) return scene.points[pt] ?? fallback;
  const w = scene.g.w;
  const k = (Array.from(n.id + pt).reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0), 11) + Math.floor(w.minute / 50) * 2654435761) >>> 0;
  return cells[k % cells.length];
}

/** The walkable ground of a spot: the whole field if it's fenced, else a few steps round the point. */
function openCells(scene: Scene, pt: string): Point[] {
  const p = scene.points[pt];
  if (!p) return [];
  const g = scene.grid;
  const plan = scene.floorPlan ?? g;
  const fenced: Point[] = [];
  const seen = new Set([g.idx(p.x, p.y)]);
  const queue = [p];
  let open = false;
  while (queue.length && !open) {
    const c = queue.shift()!;
    fenced.push(c);
    if (fenced.length > 120) open = true;
    for (const [dx, dy] of DIRS) {
      const q = { x: c.x + dx, y: c.y + dy };
      const i = g.idx(q.x, q.y);
      if (seen.has(i) || !g.inside(q.x, q.y)) continue;
      const ch = plan.get(q.x, q.y);
      if (['-', '|', '+', ':', '#', 'T', '~', '='].includes(ch) || scene.cellBuilding.has(i)) continue;
      seen.add(i);
      queue.push(q);
    }
  }
  const inField = !open && plan.get(p.x, p.y) === '"';
  const cells: Point[] = [];
  if (inField) cells.push(...fenced.filter((c) => scene.passable(c.x, c.y)));
  else {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const q = { x: p.x + dx, y: p.y + dy };
        if (Math.abs(dx) + Math.abs(dy) <= 5 && scene.passable(q.x, q.y) && !scene.cellBuilding.has(g.idx(q.x, q.y)) && !scene.isExit(q.x, q.y)) cells.push(q);
      }
    }
  }
  return cells;
}

/** The ground just outside a building's front: a few cells either side of the step. */
function yardCells(scene: Scene, pt: string): Point[] {
  const front = scene.doorFronts[pt];
  if (!front) return [];
  const g = scene.grid;
  const cells: Point[] = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const q = { x: front.x + dx, y: front.y + dy };
      if ((dx || dy) && scene.passable(q.x, q.y) && !scene.cellBuilding.has(g.idx(q.x, q.y)) && !scene.isExit(q.x, q.y)) cells.push(q);
    }
  }
  return cells;
}

/** Bring the cast in line with the simulation: arrivals, departures, the dead. */
export function syncPeople(scene: Scene, reposition: boolean) {
  if (scene.kind !== 'town') return;
  const w = scene.g.w;
  const here = npcsAt(w, scene.loc).filter((n) => !is(n, 'bandit') && !is(n, 'companion'));
  const ids = new Set(here.map((n) => n.id));
  scene.actors = scene.actors.filter((a) => a.kind === 'monster' || a.ally || ids.has(a.id));
  for (const id of [...scene.indoors.keys()]) if (!ids.has(id)) scene.indoors.delete(id);
  const newDay = scene.syncedDay !== w.day;
  scene.syncedDay = w.day;
  if (newDay || reposition) roofOver(scene); // a fire in the night, or a house rebuilt
  for (const n of here) {
    let a = scene.actors.find((x) => x.id === n.id);
    if ((a || scene.indoors.has(n.id)) && !reposition && !newDay) continue;
    const arriving = !a && !scene.indoors.has(n.id) && !reposition && !newDay;
    const pt = arriving ? undefined : wantBuilding(scene, n);
    if (pt) {
      goIn(scene, n.id, pt); // already indoors, where they'd be at this hour
      continue;
    }
    scene.indoors.delete(n.id);
    if (!a) {
      a = { id: n.id, kind: 'npc', glyph: initial(n), name: n.name, x: -1, y: -1, hp: 1, maxHp: 1, attack: 0, gold: 0 };
      scene.actors.push(a);
    }
    a.x = -1; // don't block our own placement
    // Someone arriving mid-day walks in along a road; everyone else is simply where they'd be.
    const road = arriving ? scene.g.rng.pick(scene.exits) : undefined;
    const p = scene.nearestFree(road ?? scene.targetFor(n), !road);
    a.x = p.x;
    a.y = p.y;
    if (arriving) scene.say(a, n.role === 'peddler' ? 'Fresh wares from the road!' : 'Home at last.');
  }
  scene.checkRaid();
}

const routes = new WeakMap<Scene, { version: number; fields: Map<string, Int16Array> }>();

export function moveTownsfolk(scene: Scene) {
  // Routes to each target are kept between turns; they only change when the ground does (a fire, a rebuild).
  let cache = routes.get(scene);
  if (!cache || cache.version !== scene.pathVersion || cache.fields.size > 400) routes.set(scene, (cache = { version: scene.pathVersion, fields: new Map() }));
  const fields = cache.fields;
  const rng = scene.g.rng;
  emergeAll(scene);
  for (const a of [...scene.actors]) {
    if (a.kind !== 'npc' || a.ally) continue;
    const n = scene.g.w.npcs[a.id];
    if (isOutCold(scene, a.id)) continue; // lying senseless where they fell
    if (firefight(scene, a, n)) continue;
    if (prowl(scene, a, n)) continue;
    if (tendLamp(scene, a, n)) continue;
    // Heading indoors: make for the door, and through it.
    const pt = wantBuilding(scene, n);
    if (pt && a.x === scene.doors[pt].x && a.y === scene.doors[pt].y) {
      goIn(scene, a.id, pt);
      continue;
    }
    const t = pt ? scene.doors[pt] : scene.targetFor(n);
    const key = `${t.x},${t.y}`;
    let field = fields.get(key);
    if (!field) {
      field = distanceField(scene.grid, t, (x, y) => scene.passable(x, y));
      fields.set(key, field);
    }
    const d = field[scene.grid.idx(a.x, a.y)];
    if (d < 0) continue;
    // They found you.
    if (scene.approaching(n) && d <= 1) {
      if (scene.lawWants(n)) {
        scene.lawCame = true;
        scene.say(a, 'You. A word — now.');
      } else {
        n.request!.approached = true;
        scene.say(a, 'A word, traveller!');
      }
      if (!scene.opening) scene.opening = { talk: n.id };
      continue;
    }
    renown(scene, a, n);
    const options = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy }))
      .filter((p) => scene.free(p.x, p.y) && !scene.isExit(p.x, p.y))
      .map((p) => ({ ...p, d: field![scene.grid.idx(p.x, p.y)] }));
    const hurry = scene.raid ? 1 : 0.8;
    if (d > 1 && rng.chance(hurry)) {
      const next = options.find((p) => p.d === d - 1);
      if (next) Object.assign(a, { x: next.x, y: next.y });
    } else if (d <= 3 && rng.chance(0.06)) {
      const idle = rng.pick(options.filter((p) => p.d >= 0 && p.d <= 3));
      if (idle) Object.assign(a, { x: idle.x, y: idle.y });
    }
  }
}

export function say(scene: Scene, a: Actor, text: string, turns = 6) {
  scene.barks.set(a.id, { text, until: scene.turnNo + turns });
}

/** People call out as you pass, chat in pairs, and feuds boil over in the street. */
export function streetLife(scene: Scene) {
  const w = scene.g.w;
  const rng = scene.g.rng;
  for (const [id, b] of scene.barks) if (b.until < scene.turnNo) scene.barks.delete(id);
  for (const [id, c] of scene.chatter) if (c.until < scene.turnNo) scene.chatter.delete(id);
  const people = scene.actors.filter((a) => a.kind === 'npc' && scene.visible[scene.grid.idx(a.x, a.y)]);
  const ctx = { raid: !!scene.raid, funeral: scene.hour >= 10 && scene.hour < 12 ? scene.funeral : undefined, wedding: w.flags[`wedding:${scene.loc}`] === w.day, night: scene.night };

  // Barks: at most one new one a turn, from someone near you who hasn't spoken in a while.
  const near = people.filter((a) => manhattan(a, { x: scene.px, y: scene.py }) <= 4 && !scene.barks.has(a.id) && scene.now - (scene.lastBark.get(a.id) ?? -1e9) > 45);
  const speaker = rng.pick(near);
  if (speaker && rng.chance(scene.raid ? 0.8 : 0.35)) {
    const doing = scene.peopled ? scene.activity(w.npcs[speaker.id]).label : '';
    scene.say(speaker, barkFor(w, rng, w.npcs[speaker.id], { ...ctx, doing }));
    scene.lastBark.set(speaker.id, scene.now);
  }

  // Chatter: two neighbours with nothing else to do.
  if (!scene.raid && rng.chance(0.08)) {
    for (const a of people) {
      if (scene.chatter.has(a.id)) continue;
      const b = people.find((o) => o !== a && !scene.chatter.has(o.id) && manhattan(a, o) === 1);
      if (!b) continue;
      const t: ReturnType<typeof chatterTopic> & { cult?: boolean } = chatterTopic(w, rng, w.npcs[a.id], w.npcs[b.id]);
      if (is(w.npcs[a.id], 'kindled') && is(w.npcs[b.id], 'kindled')) {
        Object.assign(t, { cult: true, topic: 'in low voices', line: rng.pick(['"Soon. The ember will free us all."', '"Tonight, at the stones. Bring the others."', '"When the sky opens, none of scene will matter."'])!, newsId: undefined });
      }
      scene.chatter.set(a.id, { with: b.id, ...t, until: scene.turnNo + 30 });
      scene.chatter.set(b.id, { with: a.id, ...t, until: scene.turnNo + 30, overheard: true });
      if (t.newsId) learn(w.npcs[b.id], t.newsId);
      scene.say(a, '…', 30);
      scene.say(b, '…', 30);
      break;
    }
  }

  // Close enough, and you overhear what they're saying.
  for (const [id, c] of scene.chatter) {
    if (c.overheard) continue;
    const a = scene.actors.find((x) => x.id === id);
    if (!a || manhattan(a, { x: scene.px, y: scene.py }) > 3 || !scene.visible[scene.grid.idx(a.x, a.y)]) continue;
    c.overheard = true;
    scene.g.say(`You overhear ${w.npcs[id].name} telling ${w.npcs[c.with].name}: ${c.line}`);
    if (c.cult) {
      w.flags[`known:${id}`] = true;
      w.flags[`known:${c.with}`] = true;
      scene.g.say(`✦ ${w.npcs[id].name} and ${w.npcs[c.with].name} are of the Kindled. Someone who keeps the law should hear of scene.`);
    }
    if (c.newsId) {
      const item = w.news.find((n) => n.id === c.newsId);
      if (item) item.heard = true;
    }
  }

  // A feud boils over in the street; a crowd gathers.
  if (scene.kind === 'town' && !scene.raid && !scene.feudScene && scene.hour >= 9 && scene.hour < 18 && rng.chance(0.004)) {
    const f = w.feuds.find((f) => f.heat >= 55 && w.npcs[f.a].location === scene.loc && w.npcs[f.b].location === scene.loc);
    if (f) scene.feudScene = { a: f.a, b: f.b, until: scene.turnNo + 40 };
  }
  if (scene.feudScene) {
    if (scene.turnNo >= scene.feudScene.until) scene.feudScene = undefined;
    else if (scene.turnNo % 4 === 0) {
      const pick = rng.pick([scene.feudScene.a, scene.feudScene.b])!;
      const a = scene.actors.find((x) => x.id === pick);
      if (a) scene.say(a, rng.pick(['Thief!', 'Liar!', 'Say that again!', 'You’ll pay for that!', 'Get out of my sight!'])!, 3);
      const onlooker = rng.pick(people.filter((p) => p.id !== scene.feudScene!.a && p.id !== scene.feudScene!.b));
      if (onlooker && rng.chance(0.5)) scene.say(onlooker, rng.pick(['Break it up!', 'Not again…', 'Let them settle it.'])!, 3);
    }
  }

  // Bells for a funeral or a wedding.
  const bellKey = `${w.day}:${ctx.funeral ? 'f' : ctx.wedding ? 'w' : ''}`;
  if ((ctx.funeral || ctx.wedding) && scene.belled !== bellKey && scene.hour >= 10) {
    scene.belled = bellKey;
    scene.sounds.push('bell');
    scene.g.say(ctx.funeral ? `The bell tolls. ${ctx.funeral} is laid to rest in the churchyard.` : 'Bells ring out for the wedding!');
  }
}

/** You're someone, now: you have a name in the valley. */
export function famous(scene: Scene): boolean {
  const w = scene.g.w;
  return w.player.titles.length >= 2 || !!w.flags.drakeSlain || !!w.flags.veilSealed;
}

/** People who know your name say it as you pass: a title, a greeting, a mutter, by what you are to them. */
function renown(scene: Scene, a: Actor, n: NPC) {
  const w = scene.g.w;
  const p = w.player;
  // Folk in the town you work in know you by your trade.
  const c = careerOf(w);
  if (c && c.loc === scene.loc && !scene.night && !scene.raid && !scene.barks.has(a.id) && manhattan(a, { x: scene.px, y: scene.py }) <= 3 && scene.g.rng.chance(0.05)) {
    const title = titleOf(c);
    const line = c.employer === n.id
      ? scene.g.rng.pick([`There's my ${title}.`, c.lastShift === w.day ? 'Good work today.' : 'Are you working today, or not?'])!
      : c.rank >= 2 ? scene.g.rng.pick([`Morning, ${title}!`, `Good day, ${title}.`])! : scene.g.rng.pick([`Off to ${tradeOf(c).name}?`, `Morning! How's ${tradeOf(c).name}?`])!;
    return scene.say(a, line, 5);
  }
  if (!p.titles.length || scene.night || scene.raid || scene.barks.has(a.id)) return;
  if (manhattan(a, { x: scene.px, y: scene.py }) > 3 || !scene.g.rng.chance(0.04)) return;
  const title = p.titles.at(-1)!;
  const name = p.name ?? 'traveller';
  const line =
    n.traits.includes('child') ? `It's ${title}! It's really them!`
    : n.opinion >= 40 ? scene.g.rng.pick([`Good day to you, ${name}!`, `${title}! Bless you.`, `There goes ${title}.`])!
    : n.opinion <= -20 ? scene.g.rng.pick([`${title}, they call them. Hmph.`, 'Keep walking.'])!
    : `That's ${title}, that is.`;
  scene.say(a, line, 5);
}
