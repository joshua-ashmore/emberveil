// Using things. Walking into a lamp, a well or a stall no longer does something by itself: you stand beside
// it, an icon shows there's something to do, and E (or a click, or the pad's E button) opens what you can
// do with it — light it or put it out, drink or fill a pail, buy, work a shift, sit a while, read the
// notices, pick a lock, set it alight. People are still talked to by walking into them, and doors still
// open when you walk through them; everything else waits to be asked.

import type { Point } from '../../engine/map.ts';
import { DIRS } from '../../engine/map.ts';
import { seasonOf } from '../../content/rules/calendar.ts';
import { openShop } from '../shop.ts';
import { shiftHere, workShift } from '../careers.ts';
import { burnable, burningAt, beatFlames, fillPail, throwWater } from './fire.ts';
import { playerToggle } from './lamps.ts';
import { propWords } from './props.ts';
import { doMove, movesOn } from './moves.ts';
import { examine, search } from './perceive.ts';
import { bodyAt, butcher, canKindle, cook, skin } from './hunting.ts';
import { ACTIONS } from '../skills.ts';
import type { PropKind } from './props.ts';
import type { Scene } from '../scene.ts';

export interface UseOption {
  key: string;
  label: string;
  /** Greyed out, and why. */
  why?: string;
  /** Ask before doing it (it's serious). */
  confirm?: string;
  /** Which heading it sits under: talk, hands, crime. */
  group?: 'talk' | 'hands' | 'crime';
  run: () => void;
}

export interface Usable extends Point {
  name: string;
  options: UseOption[];
}

const SIT = new Set<PropKind>(['bench', 'log', 'stump', 'table']);

/** A minute's rest, sitting down: a little breath back. */
function sitAWhile(scene: Scene, what: string) {
  const p = scene.g.w.player;
  const healed = Math.min(2, p.maxHp - p.hp);
  p.hp += healed;
  scene.g.say(`You sit on the ${what} a while and watch the town go by.${healed ? ` (+${healed} HP)` : ''}`);
  scene.endTurn(10);
}

function drink(scene: Scene, from: string) {
  const p = scene.g.w.player;
  const healed = Math.min(1, p.maxHp - p.hp);
  p.hp += healed;
  scene.g.say(`You drink from the ${from}. Cold, and good.${healed ? ' (+1 HP)' : ''}`);
}

const look = (scene: Scene, x: number, y: number, _words?: string): UseOption => ({
  key: 'examine',
  label: 'Examine',
  run: () => examine(scene, x, y),
});
const rummage = (scene: Scene, x: number, y: number): UseOption => ({ key: 'search', label: 'Search it', run: () => search(scene, x, y) });

/** Set it alight — the fire module does the work; this only offers it, and asks first. */
function burnOption(scene: Scene, x: number, y: number): UseOption | undefined {
  const t = burnable(scene, x, y);
  if (!t || burningAt(scene, x, y)) return undefined;
  const wet = ['rain', 'storm', 'snow'].includes(scene.g.w.weather);
  return {
    key: 'burn',
    label: `Set fire to ${t.name}…`,
    why: wet ? 'Everything is soaked' : undefined,
    confirm: `Set fire to ${t.name}? Fire spreads to whatever's beside it, and if anyone sees you it's arson.`,
    run: () => scene.burn({ x, y }),
  };
}

/** Someone standing there: talk, trade, your shift — or worse. */
function personAt(scene: Scene, x: number, y: number): Usable | undefined {
  const a = scene.actorAt(x, y);
  if (!a || a.kind !== 'npc') return undefined;
  const g = scene.g;
  const n = g.w.npcs[a.id];
  if (!n) return undefined;
  const opts: UseOption[] = [{ key: 'talk', label: `Talk to ${n.name}`, run: () => void (scene.opening = { talk: n.id }) }, { key: 'examine', label: `Examine ${n.name}`, run: () => examine(scene, x, y) }];
  if (a.ally) {
    opts.push({ key: 'swap', label: 'Swap places', run: () => scene.move(x - scene.px, y - scene.py) });
    return { x, y, name: n.name, options: opts };
  }
  const shop = n.role === 'smith' ? 'smithy' : n.role === 'innkeeper' ? 'inn' : undefined;
  if (shop && openShop(g, shop)) opts.push({ key: 'trade', label: n.role === 'smith' ? 'See what they’re selling' : 'Ask for food, drink, a bed', run: () => void (scene.opening = { shop }) });
  if (g.w.player.career?.employer === n.id) {
    const s = shiftHere(g, undefined);
    if (s) opts.push({ key: 'shift', label: s.label, why: s.why, run: () => workShift(g) });
  }
  for (const o of opts) o.group ??= 'talk';
  for (const mv of movesOn(scene, a)) {
    if (mv === 'knockout') opts.push({ key: 'knockout', group: 'crime', label: `Knock ${n.name} out (from behind)`, confirm: `Knock ${n.name} out? If anyone sees, it's assault. Better if they're asleep, busy, or it's dark.`, run: () => doMove(scene, a, 'knockout') });
    else opts.push({ key: mv, group: 'hands', label: `${ACTIONS[mv].name} ${n.name}`, run: () => doMove(scene, a, mv) });
  }
  if (!n.traits.includes('child')) {
    opts.push({ key: 'pickpocket', group: 'crime', label: `Pick ${n.name}'s pocket`, confirm: `Pick ${n.name}'s pocket? If you're seen, it's a crime — and they may feel it.`, run: () => scene.pickpocket(n.id) });
    opts.push({ key: 'attack', group: 'crime', label: `Attack ${n.name}…`, confirm: `Attack ${n.name}? They'll fight back. Anyone who sees will remember it; if you kill them, it's murder.`, run: () => scene.attackPerson(n.id) });
  }
  return { x, y, name: n.name, options: opts };
}

/** A foe beside you: strike, or one of the moves you know. */
function foeAt(scene: Scene, x: number, y: number): Usable | undefined {
  const a = scene.actorAt(x, y);
  if (!a || a.kind !== 'monster') return undefined;
  const opts: UseOption[] = [{ key: 'strike', group: 'hands', label: `Strike ${a.name}`, run: () => scene.move(x - scene.px, y - scene.py) }];
  for (const mv of movesOn(scene, a)) opts.push({ key: mv, group: 'hands', label: `${ACTIONS[mv].name}${mv === 'shove' ? ' it back' : ''} — ${ACTIONS[mv].about.split(/[.:]/)[0].toLowerCase()}`, run: () => doMove(scene, a, mv) });
  return { x, y, name: a.name, options: opts };
}

/** Everything you could do with what's at (x, y), if anything. */
export function usableAt(scene: Scene, x: number, y: number): Usable | undefined {
  const g = scene.g;
  const w = g.w;
  if (!scene.grid.inside(x, y)) return undefined;
  const person = personAt(scene, x, y) ?? foeAt(scene, x, y);
  if (person) return person;
  const i = scene.grid.idx(x, y);
  const tile = scene.grid.get(x, y);
  const opts: UseOption[] = [];
  const add = (o: UseOption | undefined) => o && opts.push(o);
  const at = (name: string) => (opts.length ? { x, y, name, options: opts } : undefined);

  // Something burning: fight it.
  const blaze = scene.kind === 'town' ? burningAt(scene, x, y) : undefined;
  if (blaze) {
    if (scene.playerBucket) add({ key: 'water', label: 'Throw your pail of water on it', run: () => throwWater(scene, blaze) });
    add({ key: 'beat', label: 'Beat at the flames', run: () => beatFlames(scene, blaze) });
    return at(blaze.pt ? scene.town!.buildings[blaze.pt] : 'the fire');
  }

  // A beast where it fell: skin it, butcher it.
  const body = bodyAt(scene, x, y);
  if (body) {
    if (!body.skinned) add({ key: 'skin', label: 'Skin it (with your knife)', run: () => skin(scene, body) });
    if (!body.butchered) add({ key: 'butcher', label: 'Cut meat from it', run: () => butcher(scene, body) });
    add({ key: 'examine', label: 'Examine', run: () => void g.say(`${body.name.replace(/^an? /, 'The ').replace(/^the /, 'The ')}, dead${body.skinned ? ', skinned' : ''}${body.butchered ? ' and picked to the bone' : ''}. It'll be gone by tomorrow — the crows will see to that.`) });
    return at(`the dead ${body.name.replace(/^an? |^the /, '')}`);
  }

  // Chests and strongboxes: open them (or try the lock) when you mean to.
  const box = scene.pickups.find((p) => p.x === x && p.y === y && (p.kind === 'chest' || p.kind === 'box'));
  if (box) {
    const name = box.kind === 'box' ? 'the strongbox' : 'the chest';
    if (box.locked) {
      const picks = w.player.goods.lockpick ?? 0;
      add({ key: 'pick', label: `Pick the lock (${picks} lockpick${picks === 1 ? '' : 's'})`, why: picks ? undefined : 'You have no lockpicks', run: () => scene.pickLock({ x, y, what: box.kind === 'box' ? 'box' : 'chest' }) });
    } else add({ key: 'open', label: `Open ${name}`, run: () => (scene.take(box), scene.endTurn(1)) });
    add(look(scene, x, y));
    return at(name);
  }

  // Things standing about.
  const prop = scene.props.get(i);
  if (prop && prop.kind !== 'ash' && prop.kind !== 'flowers' && prop.kind !== 'fern' && prop.kind !== 'heather' && prop.kind !== 'mushrooms') {
    const words = propWords(prop, scene);
    const name = words.replace(/[.(].*$/s, '').replace(/^An? /, 'the ').replace(/^The /, 'the ').trim().toLowerCase() || prop.kind;
    switch (prop.kind) {
      case 'lamp': {
        const lit = scene.lit.has(i);
        add({ key: 'lamp', label: lit ? 'Put the lamp out' : 'Light the lamp', run: () => (playerToggle(scene, i), scene.endTurn(1)) });
        break;
      }
      case 'noticeboard':
        add({
          key: 'read',
          label: 'Read the notices',
          run: () => {
            const local = w.news.filter((n) => n.location === scene.loc && w.day - n.day <= 12).slice(-3);
            g.say('Pinned to the board:', ...(local.length ? local.map((n) => `  · ${n.text}`) : ['  · A lost goat (brown, answers to Bess).', '  · Wanted: a strong back at harvest.']));
          },
        });
        break;
      case 'signpost':
        add({
          key: 'read',
          label: 'Read the signpost',
          run: () => void g.say(`The arms point: ${g.here.exits.map((e) => `${w.locations[e.to].name} (${e.days} day${e.days === 1 ? '' : 's'})`).join(', ')}.`),
        });
        break;
      case 'trough':
      case 'barrel':
        if (scene.blazes.size) add({ key: 'pail', label: 'Fill a pail', run: () => fillPail(scene) });
        add({ key: 'drink', label: 'Drink', run: () => (drink(scene, prop.kind === 'trough' ? 'trough' : 'water butt'), scene.endTurn(1)) });
        break;
      case 'quench':
        if (scene.blazes.size) add({ key: 'pail', label: 'Fill a pail', run: () => fillPail(scene) });
        break;
      case 'berries': {
        const ripe = ['summer', 'autumn'].includes(seasonOf(w.day));
        const key = `picked:${scene.loc}:${i}`;
        add({
          key: 'pick',
          label: 'Pick berries',
          why: !ripe ? 'Nothing ripe' : w.flags[key] === w.day ? 'Picked clean today' : undefined,
          run: () => {
            w.flags[key] = w.day;
            w.player.food += 1;
            g.say('You pick a handful of berries, scratched for your trouble. (+1 food)');
            scene.endTurn(5);
          },
        });
        break;
      }
      case 'dummy':
        add({ key: 'practise', label: 'Practise your swing', run: () => (g.say('You hack at the straw man until your arms ache. It does not fight back.'), scene.endTurn(10)) });
        break;
      case 'firering':
        add({ key: 'cook', label: 'Build a fire and cook your meat', why: !(w.player.goods.meat ?? 0) ? 'no raw meat' : !canKindle(scene) ? 'no flame: light a torch, or find a flint' : undefined, run: () => cook(scene, 'a fire in the old ring') });
        break;
      case 'menhir':
        add({ key: 'touch', label: 'Lay a hand on the stone', run: () => void g.say('The stone is warm, though the day is not. For a moment you hear something like breath.') });
        break;
    }
    if (SIT.has(prop.kind)) add({ key: 'sit', label: `Sit a while`, run: () => sitAWhile(scene, prop.kind === 'table' ? 'bench by the table' : prop.kind) });
    if (prop.kind !== 'lamp' && prop.kind !== 'flowerbed') add(rummage(scene, x, y));
    add(burnOption(scene, x, y));
    add(look(scene, x, y, words));
    return at(name);
  }

  // The town's fixtures, and what's inside.
  if (scene.kind === 'interior') return insideUsable(scene, x, y, tile);
  switch (tile) {
    case 'o':
      if (scene.blazes.size) add({ key: 'pail', label: 'Fill a pail', run: () => fillPail(scene) });
      add({ key: 'drink', label: 'Draw a cup of water', run: () => (drink(scene, 'well'), scene.endTurn(1)) });
      add(look(scene, x, y));
      return at('the well');
    case '~':
      if (scene.blazes.size) {
        add({ key: 'pail', label: 'Fill a pail', run: () => fillPail(scene) });
        return at('the water');
      }
      return undefined;
    case 'S':
      add({ key: 'buy', label: 'See what’s for sale', why: g.here.food < 25 ? 'The stalls stand empty' : undefined, run: () => void (scene.opening = { shop: 'market' }) });
      add(shiftOption(scene, 'market'));
      add(look(scene, x, y));
      return at('the market stalls');
    case 'F':
      add({ key: 'trade', label: 'Trade with the smith', why: openShop(g, 'smithy') ? undefined : 'The forge is closed', run: () => void (scene.opening = { shop: 'smithy' }) });
      add(shiftOption(scene, 'forge'));
      add(look(scene, x, y));
      return at('the forge');
    case '_':
      add({ key: 'trade', label: 'Ask for a bed', run: () => void (scene.opening = { shop: 'inn' }) });
      return at('the counter');
    case '+': {
      const pt = scene.doorOf.get(i);
      if (!pt || scene.burned(pt)) return undefined;
      const locked = scene.isLocked(x, y);
      if (!locked) add({ key: 'enter', label: 'Go in', run: () => scene.g.enterBuilding(pt) });
      add({ key: 'knock', label: 'Knock', run: () => knock(scene, pt) });
      if (locked) {
        const picks = w.player.goods.lockpick ?? 0;
        add({ key: 'pick', label: `Pick the lock (${picks} lockpick${picks === 1 ? '' : 's'})`, why: picks ? undefined : 'You have no lockpicks', run: () => scene.pickLock({ x, y, what: 'door' }) });
      }
      add(shiftOption(scene, pt));
      add(burnOption(scene, x, y));
      add(look(scene, x, y));
      return at(scene.town!.buildings[pt]);
    }
    case 'A':
    case 'x':
      if (tile === 'x') add({ key: 'cook', label: 'Cook your meat', why: !(w.player.goods.meat ?? 0) ? 'no raw meat' : scene.hostiles.length || canKindle(scene) ? undefined : 'the fire is cold', run: () => cook(scene, 'the campfire') });
      add(look(scene, x, y));
      return at(tile === 'A' ? 'the tent' : 'the fire');
  }
  // A house wall: you can set it alight from here (and that's all).
  const pt = scene.kind === 'town' ? scene.cellBuilding.get(i) : undefined;
  if (pt && !scene.burned(pt)) {
    const b = burnOption(scene, x, y);
    if (b) return { x, y, name: scene.town!.buildings[pt], options: [b, look(scene, x, y)] };
  }
  return undefined;
}

function knock(scene: Scene, pt: string) {
  const inside = [...scene.indoors].filter(([, b]) => b === pt).map(([id]) => scene.g.w.npcs[id]).filter((n) => n?.alive);
  const awake = inside.filter((n) => !/asleep/.test(scene.activity(n).label));
  if (!inside.length) return void scene.g.say('You knock. Nobody answers.');
  if (!awake.length) return void scene.g.say('You knock. Somewhere inside, someone snores.');
  scene.g.say(`You knock. ${awake[0].name} calls out: "${scene.night ? "Who's that, this time of night?" : "Come in, it's open!"}"`);
}

/** If you're employed here, work a shift. */
function shiftOption(scene: Scene, place: string): UseOption | undefined {
  const s = shiftHere(scene.g, place);
  if (!s) return undefined;
  return { key: 'shift', label: s.label, why: s.why, run: () => workShift(scene.g) };
}

/** Inside: the counter, the hearth, the altar, beds, the forge and the tools of each trade. */
function insideUsable(scene: Scene, x: number, y: number, tile: string): Usable | undefined {
  const g = scene.g;
  const kind = scene.plan?.kind;
  const opts: UseOption[] = [];
  const add = (o: UseOption | undefined) => o && opts.push(o);
  const words = scene.describe(x, y, tile);
  const done = (name: string) => (opts.length ? { x, y, name, options: [...opts, look(scene, x, y, words)] } : undefined);
  switch (tile) {
    case 'C':
      if (kind === 'inn') add({ key: 'trade', label: 'Food, drink, a bed', why: openShop(g, 'inn') ? undefined : 'No one is minding the counter', run: () => void (scene.opening = { shop: 'inn' }) });
      add(shiftOption(scene, scene.building ?? ''));
      return done('the counter');
    case 'H': {
      const lit = (words ?? '').includes('crackles');
      if ((g.w.player.goods.meat ?? 0) > 0) add({ key: 'cook', label: 'Cook your meat', why: lit ? undefined : 'the fire is out', run: () => cook(scene, 'the hearth') });
      add({
        key: 'warm',
        label: 'Warm your hands',
        run: () => {
          const p = g.w.player;
          const healed = lit ? Math.min(1, p.maxHp - p.hp) : 0;
          p.hp += healed;
          g.say(lit ? `You warm your hands at the fire.${healed ? ' (+1 HP)' : ''}` : 'The hearth is barely warm.');
          scene.endTurn(5);
        },
      });
      return done('the hearth');
    }
    case 'Q':
      add({ key: 'pray', label: 'Kneel a while', run: () => (g.say('You kneel before the altar. It is very quiet, and for a while your thoughts are too.'), scene.endTurn(15)) });
      return done('the altar');
    case 'P':
      add({ key: 'sit', label: 'Sit a while', run: () => sitAWhile(scene, 'pew') });
      return done('the pew');
    case 'h':
      add({ key: 'sit', label: 'Sit down', run: () => sitAWhile(scene, 'chair') });
      return done('the chair');
    case 'B': {
      const mine = g.w.player.inside && g.w.flags[`house:${g.w.player.location}`] === g.w.player.inside;
      const free = kind === 'barn' || kind === 'smokehouse';
      if (mine) add({ key: 'sleep', label: 'Sleep until morning', run: () => g.exec('rest') });
      else if (free) add({ key: 'sleep', label: 'Sleep here until morning (rough, but free)', run: () => g.exec('rest rough') });
      return done('the bed') ?? { x, y, name: 'the bed', options: [look(scene, x, y, words)] };
    }
    case 'F':
      add({ key: 'trade', label: 'Trade with the smith', why: openShop(g, 'smithy') ? undefined : 'The forge is closed', run: () => void (scene.opening = { shop: 'smithy' }) });
      add(shiftOption(scene, scene.building ?? ''));
      return done('the forge');
    case 'V':
    case 'M':
    case 'G':
    case 'U':
    case 'R':
      add(shiftOption(scene, scene.building ?? ''));
      return done({ V: 'the anvil', M: 'the millstone', G: 'the loom', U: 'the cauldron', R: 'the drying rack' }[tile]!) ?? { x, y, name: 'it', options: [look(scene, x, y, words)] };
  }
  return undefined;
}

/** What E would use right now: what you're facing, else anything beside you (or under you). */
export function useTarget(scene: Scene): Usable | undefined {
  const f = scene.facing;
  const spots: Point[] = [];
  if (f) spots.push({ x: scene.px + f[0], y: scene.py + f[1] });
  for (const [dx, dy] of DIRS) spots.push({ x: scene.px + dx, y: scene.py + dy });
  spots.push({ x: scene.px, y: scene.py });
  for (const p of spots) {
    const a = scene.actorAt(p.x, p.y);
    if (a?.ally) continue;
    const u = usableAt(scene, p.x, p.y);
    if (u) return u;
  }
  return undefined;
}

/** Do one of a thing's options, by key (for typed commands, tests and the bot). */
export function useOption(scene: Scene, x: number, y: number, key: string): boolean {
  const o = usableAt(scene, x, y)?.options.find((q) => q.key === key);
  if (!o || o.why) return false;
  o.run();
  return true;
}
