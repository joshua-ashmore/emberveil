// A trade of your own. Ask a master to take you on and you start at the bottom — bellows-hand at the
// forge, pot-washer at the inn, recruit in the watch — and work shifts: at their workplace (use the forge,
// the counter, the door) or by telling them you're here for your shift. Turn up and work well and you're
// promoted, with better pay and something more besides; miss days and you're dropped a rank, and in the
// end let go. Crimes in the town cost you standing; hurt your master, or set the town alight, and you're
// out on the spot. One trade at a time; you can always give notice.

import { trustOf } from './approach.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { clamp, living, news, record, remember } from '../engine/world.ts';
import type { Game } from './game.ts';

export interface Rank {
  title: string;
  pay: number;
}

export interface Trade {
  id: string;
  roles: string[]; // who can take you on
  name: string; // "the forge"
  ranks: Rank[];
  hours: number;
  from: number; // earliest hour a shift can start
  to: number; // latest
  /** Places (building markers or keywords) where you can start your shift by using something. */
  places?: string[];
  /** What the work is like, at each rank (indexed, last repeats). */
  work: string[];
  /** What you get, besides the pay, at each rank (shown when promoted). */
  perks?: string[];
  /** Anything a shift does to the world besides paying you. */
  effect?: (g: Game, rank: number) => string | void;
}

export const TRADES: Trade[] = [
  {
    id: 'smithy', roles: ['smith'], name: 'the forge', hours: 4, from: 7, to: 15, places: ['forge'],
    ranks: [{ title: 'bellows-hand', pay: 4 }, { title: 'apprentice smith', pay: 6 }, { title: 'journeyman smith', pay: 9 }, { title: 'master smith', pay: 13 }],
    work: ['You pump the bellows until the coals roar white.', 'You draw out nails and hinges while the smith watches your hammer.', 'You forge a blade blank on your own, and get only a grunt — which is praise.', 'The others bring their mistakes to you now.'],
    perks: ['', 'The smith knocks a quarter off what you buy.', 'A quarter off at the forge, and the smith lets you keep the offcuts.', 'Half off at the forge: it might as well be yours.'],
  },
  {
    id: 'inn', roles: ['innkeeper'], name: 'the inn', hours: 4, from: 15, to: 21, places: ['inn'],
    ranks: [{ title: 'pot-washer', pay: 3 }, { title: 'server', pay: 5 }, { title: 'cellarman', pay: 7 }, { title: "the innkeeper's right hand", pay: 10 }],
    work: ['Greasy water to your elbows, pot after pot.', 'You carry ale and stew till late. Someone tips you; someone tries to pinch you.', 'Down in the cellar, tapping barrels and minding the stock.', 'You run the room while the innkeeper sits for once.'],
    perks: ['', 'You eat free at the inn.', 'A bed at the inn whenever you want one, free.', 'A bed and a share of the takings.'],
  },
  {
    id: 'watch', roles: ['captain'], name: 'the watch', hours: 4, from: 0, to: 24,
    ranks: [{ title: 'recruit', pay: 4 }, { title: 'watchman', pay: 6 }, { title: 'sergeant of the watch', pay: 9 }, { title: 'lieutenant', pay: 12 }],
    work: ['You walk the streets with a lantern and a spear too heavy for you.', 'You walk your beat; people nod to you now.', 'You set the rounds and check the night posts.', 'The captain asks your opinion before deciding.'],
    perks: ['', 'Thieves keep clear of the streets you walk.', 'The watch keeps a sharper eye on the roads: fewer bandits.', 'Raiders think twice about this town.'],
    effect: (g, rank) => {
      g.w.threats.bandits = clamp((g.w.threats.bandits ?? 0) - 0.5 * (rank + 1));
      g.here.safety = clamp(g.here.safety + 1 + rank);
    },
  },
  {
    id: 'farm', roles: ['farmer'], name: 'the farm', hours: 4, from: 6, to: 15,
    ranks: [{ title: 'field hand', pay: 3 }, { title: 'ploughman', pay: 5 }, { title: 'farm foreman', pay: 8 }],
    work: ['You hoe and weed and carry, from dawn till your back gives out.', 'You walk behind the plough, the furrow straight as a rule.', 'You set the hands to their work and see the yield counted.'],
    perks: ['', 'More food from the fields for every shift you work.', 'The farm feeds the town better with you running it.'],
    effect: (g, rank) => void (g.here.food = clamp(g.here.food + 1 + rank)),
  },
  {
    id: 'mill', roles: ['miller'], name: 'the mill', hours: 4, from: 6, to: 15, places: ['mill'],
    ranks: [{ title: 'sack-carrier', pay: 3 }, { title: "miller's hand", pay: 5 }, { title: 'under-miller', pay: 8 }],
    work: ['Up the ladder, down the ladder, floury to the elbow.', 'You dress the stones and mind the hopper.', 'You run the mill while the miller haggles with the carters.'],
    perks: ['', 'You take home a little flour each shift.', 'You take home flour, and the town eats better.'],
    effect: (g, rank) => void (rank > 0 && ((g.w.player.food += 1), rank > 1 && (g.here.food = clamp(g.here.food + 1)))),
  },
  {
    id: 'bakery', roles: ['baker'], name: 'the bakery', hours: 3, from: 4, to: 11, places: ['market'],
    ranks: [{ title: 'dough hand', pay: 3 }, { title: "baker's help", pay: 5 }, { title: 'journeyman baker', pay: 7 }],
    work: ['You knead until the dough is smooth as skin.', 'You mind the ovens and shape the loaves.', 'The first loaves out are yours to judge.'],
    perks: ['', 'A loaf to take home each shift.', 'Two loaves to take home, and the town eats better.'],
    effect: (g, rank) => void (rank > 0 && ((g.w.player.food += rank), rank > 1 && (g.here.food = clamp(g.here.food + 1)))),
  },
  {
    id: 'healer', roles: ['healer'], name: "the healer's house", hours: 3, from: 7, to: 17,
    ranks: [{ title: 'herb-gatherer', pay: 3 }, { title: "healer's assistant", pay: 5 }, { title: 'healer', pay: 8 }],
    work: ['You sort and bundle herbs until your fingers are green.', 'You grind, steep and bandage under the healer\'s eye.', 'The sick ask for you by name.'],
    perks: ['', 'A sprig of feverwort to keep from every shift.', 'Two sprigs of feverwort a shift, and the sick mend faster.'],
    effect: (g, rank) => void (rank > 0 && (g.w.player.herbs += rank)),
  },
  {
    id: 'weaving', roles: ['weaver'], name: 'the loom', hours: 4, from: 7, to: 17,
    ranks: [{ title: 'carder', pay: 3 }, { title: 'spinner', pay: 5 }, { title: 'weaver', pay: 7 }],
    work: ['You card wool until it floats like smoke.', 'The wheel hums; the thread runs fine and even.', 'You weave a length of cloth with a pattern of your own.'],
  },
  {
    id: 'fishing', roles: ['fisher', 'netmaker'], name: 'the boats', hours: 4, from: 5, to: 14,
    ranks: [{ title: 'net-mender', pay: 3 }, { title: 'deckhand', pay: 5 }, { title: 'boat-master', pay: 8 }],
    work: ['You knot torn mesh on the shore, fingers stinking of fish.', 'Out on the water at first light, hauling until your hands burn.', 'You read the water and choose where the nets go down.'],
    perks: ['', 'A fish to take home each shift.', 'Bigger catches: the town eats better.'],
    effect: (g, rank) => void (rank > 0 && ((g.w.player.food += 1), rank > 1 && (g.here.food = clamp(g.here.food + 2)))),
  },
  {
    id: 'mine', roles: ['miner'], name: 'the mine', hours: 5, from: 6, to: 13,
    ranks: [{ title: 'ore-hauler', pay: 5 }, { title: 'miner', pay: 7 }, { title: 'mine overseer', pay: 11 }],
    work: ['You push loaded carts up from the dark until your arms shake.', 'You work the seam by lamplight, listening to the rock.', 'You decide where they dig, and answer for it.'],
    perks: ['', '', 'Highmoor prospers from the seams you find.'],
    effect: (g, rank) => void (rank > 1 && (g.here.prosperity = clamp(g.here.prosperity + 1))),
  },
  {
    id: 'carting', roles: ['carter'], name: 'the carts', hours: 3, from: 6, to: 16,
    ranks: [{ title: 'loader', pay: 3 }, { title: 'driver', pay: 5 }, { title: 'carter', pay: 8 }],
    work: ['Sacks and barrels up onto the cart, one after another.', 'You drive the cart to the mill and back, the mule doing most of the thinking.', 'Your carts, your routes, your prices.'],
  },
  {
    id: 'woods', roles: ['woodcutter', 'hunter'], name: 'the woods', hours: 4, from: 6, to: 16,
    ranks: [{ title: 'log-splitter', pay: 3 }, { title: 'woodsman', pay: 5 }, { title: 'forester', pay: 7 }],
    work: ['Thock. Thock. The pile of split logs grows taller than you.', 'You fell a tree where you meant it to fall.', 'You mark which trees come down this year, and which stand.'],
  },
  {
    id: 'flock', roles: ['shepherd'], name: 'the flock', hours: 4, from: 6, to: 16,
    ranks: [{ title: "shepherd's help", pay: 3 }, { title: 'shepherd', pay: 4 }, { title: 'head shepherd', pay: 6 }],
    work: ['You chase strays back through the gate. The dog does most of it.', 'You walk the flock to the high grass and back.', 'You know every ewe by her face.'],
  },
  {
    id: 'chapel', roles: ['priest'], name: 'the chapel', hours: 3, from: 6, to: 19, places: ['chapel'],
    ranks: [{ title: 'sexton', pay: 2 }, { title: 'acolyte', pay: 4 }, { title: 'deacon', pay: 6 }],
    work: ['You sweep the chapel and tend the graves.', 'You light the candles and say the words at the small services.', 'People bring you their troubles now.'],
    perks: ['', 'The town sleeps a little easier.', 'People come to you to settle quarrels.'],
    effect: (g, rank) => void (rank > 0 && living(g.w).filter((n) => n.home === g.here.id).forEach((n) => (n.mood = clamp(n.mood + rank)))),
  },
  {
    id: 'hall', roles: ['elder'], name: 'the village business', hours: 3, from: 8, to: 17,
    ranks: [{ title: 'runner', pay: 3 }, { title: 'clerk', pay: 5 }, { title: 'reeve', pay: 9 }],
    work: ['You run messages from door to door.', 'You keep the tallies of grain and debts.', 'You keep the village\'s accounts and its peace.'],
    perks: ['', '', 'The village prospers under your hand.'],
    effect: (g, rank) => void (rank > 1 && (g.here.prosperity = clamp(g.here.prosperity + 1))),
  },
];

export type Career = NonNullable<WorldState['player']['career']>;

/** Standing needed to be promoted to each rank (index = the rank you'd reach). */
const NEEDS = [0, 6, 16, 30];

export const careerOf = (w: WorldState): Career | undefined => w.player.career as Career | undefined;
export const tradeOf = (c: Career) => TRADES.find((t) => t.id === c.trade)!;
export const titleOf = (c: Career) => tradeOf(c).ranks[c.rank].title;
/** Your rank in a trade, or -1. For perks: the smith's discount, the inn's free bed. */
export const rankIn = (w: WorldState, trade: string, loc?: string) => {
  const c = careerOf(w);
  return c && c.trade === trade && (!loc || c.loc === loc) ? c.rank : -1;
};

const tradeFor = (n: NPC) => TRADES.find((t) => t.roles.includes(n.role));
const hourOf = (g: Game) => g.w.minute / 60;

/** What you can say to this person about work: ask to be taken on, start your shift, give notice. */
export function careerChoices(g: Game, n: NPC): Array<{ key: string; label: string; enabled: boolean }> {
  const t = tradeFor(n);
  const c = careerOf(g.w);
  if (!t || n.location !== g.w.player.location || n.home !== n.location) return [];
  const out: Array<{ key: string; label: string; enabled: boolean }> = [];
  if (c?.employer === n.id) {
    const s = shiftHere(g, undefined);
    if (s) out.push({ key: 'career:shift', label: `"I'm here for my shift." [${s.label.replace(/^Work your shift as /, '')}${s.why ? ` — ${s.why}` : ''}]`, enabled: !s.why });
    out.push({ key: 'career:quit', label: `"I'm giving notice. I'm leaving ${t.name}."`, enabled: true });
    return out;
  }
  if (c && c.trade === t.id) return out; // another master of your own trade: see moreCareerChoices
  const fine = g.w.player.bounty?.[n.location] ?? 0;
  const why = c ? `you already work at ${tradeOf(c).name} in ${g.w.locations[c.loc].name}` : fine ? 'not with a fine on your head' : trustOf(g.w, n) < 5 ? `${n.name} doesn't know you well enough` : '';
  out.push({ key: 'career:hire', label: `"Would you take me on?" [${cap(t.ranks[0].title)} at ${t.name}: ${t.ranks[0].pay} gold a shift${why ? ` — ${why}` : ''}]`, enabled: !why });
  return out;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function hire(g: Game, n: NPC) {
  const t = tradeFor(n)!;
  g.w.player.career = { trade: t.id, employer: n.id, loc: n.location, rank: 0, shifts: 0, standing: 0, lastShift: g.w.day, hired: g.w.day, missed: 0 } satisfies Career;
  remember(g.w, n, { weight: 3, text: 'you came to me asking for honest work', id: `hired:${g.w.day}` });
  record(g.w, `You took work at ${t.name} in ${g.here.name}, as ${t.ranks[0].title}.`);
  g.say(`${n.name} looks you up and down. "Right. ${cap(t.ranks[0].title)}, to start. ${t.hours} hours a shift, ${t.ranks[0].pay} gold. Turn up, work hard, and we'll see."`);
}

/** Can you start a shift here (at `place`, or by asking your master if undefined)? */
export function shiftHere(g: Game, place: string | undefined): { label: string; why?: string } | undefined {
  const c = careerOf(g.w);
  if (!c || c.loc !== g.w.player.location) return undefined;
  const t = tradeOf(c);
  if (place !== undefined && !worksAt(g, c, place)) return undefined;
  const r = t.ranks[c.rank];
  const h = hourOf(g);
  const busy = g.getScene();
  const why = busy?.blazes.size ? "not now — there's a fire" : busy?.raid ? 'not now — raiders in the streets' : c.lastShift === g.w.day && c.shifts > 0 ? "you've worked today" : h < t.from || h >= t.to ? `shifts start between ${t.from}:00 and ${t.to}:00` : !g.w.npcs[c.employer]?.alive ? 'your master is gone' : undefined;
  return { label: `Work your shift as ${r.title} (${t.hours} hours, ${r.pay} gold)`, why };
}

/** Is `place` (a building marker, or 'forge' / 'market') where this job is done? */
function worksAt(g: Game, c: Career, place: string): boolean {
  const scene = g.getScene();
  const town = scene?.parent ?? scene;
  if (!town?.town) return false;
  const kind = town.town.kinds?.[place] ?? place;
  if ((tradeOf(c).places ?? []).includes(kind)) return true;
  const boss = g.w.npcs[c.employer];
  const spot = boss && town.town.work[boss.role];
  if (!spot) return false;
  if (spot === place) return true;
  const p = town.points[spot];
  return !!p && town.cellBuilding.get(town.grid.idx(p.x, p.y)) === place;
}

/** Put in a shift: hours pass, you're paid, the work does its bit — and you may be promoted. */
export function workShift(g: Game) {
  const c = careerOf(g.w)!;
  const t = tradeOf(c);
  const boss = g.w.npcs[c.employer];
  const r = t.ranks[c.rank];
  g.tick(t.hours * 60);
  g.w.player.gold += r.pay;
  c.shifts++;
  c.lastShift = g.w.day;
  c.missed = 0;
  c.standing += 2 + (boss && boss.opinion >= 40 ? 1 : 0);
  const extra = t.effect?.(g, c.rank);
  g.say(t.work[Math.min(c.rank, t.work.length - 1)], `${t.hours} hours later: ${r.pay} gold.${extra ? ` ${extra}` : ''}`, ...afterShift(g, c));
  if (boss && c.shifts % 3 === 0) remember(g.w, boss, { weight: 2, text: 'you work hard for me', id: `worked:${Math.floor(c.shifts / 3)}` });
  const next = t.ranks[c.rank + 1];
  if (next && c.standing >= NEEDS[c.rank + 1] && (boss?.opinion ?? 0) >= 10 * c.rank) {
    c.rank++;
    const perk = t.perks?.[c.rank];
    g.say(`✦ ${boss?.name ?? 'Your master'} claps you on the shoulder. "You've earned it. From today you're ${next.title}." (${next.pay} gold a shift${perk ? `. ${perk}` : ''})`);
    record(g.w, `You were made ${next.title} at ${t.name} in ${g.here.name}.`);
    news(g.w, c.loc, `The traveller has been made ${next.title} at ${t.name}.`);
  }
  g.getScene()?.refresh();
}

export function quit(g: Game) {
  const c = careerOf(g.w)!;
  const t = tradeOf(c);
  delete g.w.player.career;
  record(g.w, `You gave notice at ${t.name} in ${g.w.locations[c.loc].name}, after ${c.shifts} shifts as ${t.ranks[c.rank].title}.`);
  g.say(`"Well. Good luck to you." You're no longer ${t.ranks[c.rank].title} at ${t.name}.`);
}

/** Lost standing: a rank down, or out of the door. Returns the line to say, if anything changed. */
export function demote(w: WorldState, why: string, out = false): string | undefined {
  const c = careerOf(w);
  if (!c) return undefined;
  const t = tradeOf(c);
  const boss = w.npcs[c.employer];
  if (out || c.rank === 0) {
    delete w.player.career;
    record(w, `You were let go from ${t.name} in ${w.locations[c.loc].name}: ${why}.`);
    return `${boss?.name ?? 'Your master'} has let you go from ${t.name}: ${why}.`;
  }
  c.rank--;
  c.standing = NEEDS[c.rank] + 1;
  c.missed = 0;
  record(w, `You were put back to ${t.ranks[c.rank].title} at ${t.name}: ${why}.`);
  return `${boss?.name ?? 'Your master'} has put you back to ${t.ranks[c.rank].title}: ${why}.`;
}

/** A crime in the town you work in costs you standing; the worst crimes cost you the place. */
export function crimeAtWork(g: Game, loc: string, kind: string, victim?: NPC) {
  const c = careerOf(g.w);
  if (!c || c.loc !== loc) return;
  const grave = kind === 'murder' || kind === 'arson' || kind === 'assault' || victim?.id === c.employer;
  if (grave) {
    const line = demote(g.w, kind === 'arson' ? 'nobody keeps on a fire-setter' : victim?.id === c.employer ? 'you turned on your own master' : 'they won\'t have a brute in their employ', true);
    if (line) g.say(`✦ ${line}`);
    return;
  }
  c.standing -= 4;
  if (c.standing < NEEDS[c.rank] - 4) {
    const line = demote(g.w, 'word of what you did got back to them');
    if (line) g.say(`✦ ${line}`);
  }
}

/**
 * Each morning: a job not turned up to slips. Three days away costs standing; a week, a rank (or the job,
 * at the bottom); a fortnight and you're let go. Your master dying ends it too.
 */
export function careerDay(w: WorldState): string | undefined {
  const c = careerOf(w);
  if (!c) return undefined;
  const boss = w.npcs[c.employer];
  if (!boss?.alive) {
    delete w.player.career;
    record(w, `Your work at ${tradeOf(c).name} ended when ${boss?.name ?? 'your master'} died.`);
    return `With ${boss?.name ?? 'your master'} gone, there's no more work for you at ${tradeOf(c).name}.`;
  }
  if (c.quest && w.day > c.quest.due) {
    const q = c.quest;
    delete c.quest;
    c.lastQuest = w.day;
    c.standing -= 4;
    return `You didn't see ${q.title} through in time. ${boss.name} isn't pleased.`;
  }
  const away = w.day - c.lastShift;
  if (away >= 14) return demote(w, 'you stopped turning up', true);
  if (away >= 3) c.standing -= 1;
  if (away > 0 && away % 7 === 0) {
    c.missed++;
    return demote(w, `you've not been in for ${away} days`);
  }
  return undefined;
}

// ---------------------------------------------------------------- bigger jobs, rivals, apprentices

type Quest = NonNullable<Career['quest']>;

/** The big job a master hands a trusted hand, by trade. */
function questFor(g: Game, c: Career): Quest {
  const day = g.w.day;
  switch (c.trade) {
    case 'smithy': return { kind: 'shifts', title: 'twenty spearheads for the watch', need: 3, done: 0, due: day + 5, reward: 20 };
    case 'watch': return { kind: 'hollow', title: 'taking the fight to the Hollow', need: 10, done: 0, due: day + 8, reward: 25, start: g.w.threats.bandits ?? 0 };
    case 'inn': return { kind: 'food', title: 'food for a feast', need: 5, done: 0, due: day + 6, reward: 15 };
    case 'farm':
    case 'mill':
    case 'bakery':
    case 'fishing': return { kind: 'shifts', title: 'getting the harvest in early', need: 3, done: 0, due: day + 4, reward: 15 };
    default: return { kind: 'shifts', title: 'a big order', need: 3, done: 0, due: day + 5, reward: 12 };
  }
}

const QUEST_ASK: Record<string, string> = {
  smithy: '"The captain wants twenty spearheads by week\'s end. Three extra shifts at the anvil, and they\'re done. Can you do it?"',
  watch: '"The Hollow\'s getting bold. I want them pushed back — hard. Go and break a few heads out there, and come back and tell me."',
  inn: '"We\'re putting on a feast. I\'ll need five portions of food on top of what we\'ve got — bring them to me."',
};

/** More to say to your master: a bigger job, how it's going; and to others of your trade, or a likely lad. */
export function moreCareerChoices(g: Game, n: NPC): Array<{ key: string; label: string; enabled: boolean }> {
  const c = careerOf(g.w);
  if (!c || n.location !== g.w.player.location) return [];
  const t = tradeOf(c);
  const out: Array<{ key: string; label: string; enabled: boolean }> = [];
  if (c.employer === n.id) {
    if (c.quest) out.push({ key: 'career:report', label: `"About ${c.quest.title}…" [${questProgress(g, c.quest)}]`, enabled: true });
    else if (c.rank >= 1 && (c.lastQuest ?? -99) + 12 <= g.w.day) out.push({ key: 'career:quest', label: '"Is there anything bigger I could take on?"', enabled: true });
    return out;
  }
  // Another master of the same trade: move to them, keeping your rank.
  if (t.roles.includes(n.role) && n.home === n.location) {
    const boss = g.w.npcs[c.employer];
    out.push({ key: 'career:transfer', label: `"Would you take me on — as ${titleOf(c)}?" [Leave ${boss?.name ?? 'your master'} for ${n.name}${n.opinion < 20 ? ` — ${n.name} doesn't know you well enough` : ''}]`, enabled: n.opinion >= 20 });
  }
  // A master can take on an apprentice of their own.
  const top = c.rank === t.ranks.length - 1;
  if (top && c.loc === n.home && !c.apprentice && n.age >= 13 && n.age <= 25 && !t.roles.includes(n.role) && n.id !== c.employer && !n.status.includes('companion')) {
    out.push({ key: 'career:apprentice', label: `"Would you like to learn ${t.name === 'the forge' ? 'smithing' : `the work at ${t.name}`} from me?"${n.opinion < 15 ? ` (${n.name} doesn't know you well enough)` : ''}`, enabled: n.opinion >= 15 });
  }
  return out;
}

function questProgress(g: Game, q: Quest): string {
  const left = q.due - g.w.day;
  const when = left > 0 ? `${left} day${left === 1 ? '' : 's'} left` : 'due today';
  if (q.kind === 'shifts') return `${q.done}/${q.need} extra shifts, ${when}`;
  if (q.kind === 'food') return `bring ${q.need} food (you have ${g.w.player.food}), ${when}`;
  return `the Hollow pushed back ${Math.max(0, (q.start ?? 0) - (g.w.threats.bandits ?? 0))}/${q.need}, ${when}`;
}

export function takeQuest(g: Game, n: NPC) {
  const c = careerOf(g.w)!;
  c.quest = questFor(g, c);
  g.say(`${n.name}: ${QUEST_ASK[c.trade] ?? `"There's a big order come in. Three extra shifts in the next few days and it's done. Up to it?"`}`, `(${c.quest.title}: ${questProgress(g, c.quest)}. ${c.quest.reward} gold when it's done.)`);
}

export function reportQuest(g: Game, n: NPC) {
  const c = careerOf(g.w)!;
  const q = c.quest!;
  const p = g.w.player;
  const done = q.kind === 'shifts' ? q.done >= q.need : q.kind === 'food' ? p.food >= q.need : (q.start ?? 0) - (g.w.threats.bandits ?? 0) >= q.need;
  if (!done) return g.say(`${n.name}: "Not yet, then. ${questProgress(g, q)}."`);
  if (q.kind === 'food') p.food -= q.need;
  p.gold += q.reward;
  c.standing += 6;
  delete c.quest;
  c.lastQuest = g.w.day;
  remember(g.w, n, { weight: 8, text: `you saw ${q.title} through for me`, id: `quest:${g.w.day}` });
  record(g.w, `You saw ${q.title} through for ${n.name} at ${tradeOf(c).name}.`);
  if (c.trade === 'inn') g.w.flags[`feast:${c.loc}`] = g.w.day;
  if (['farm', 'mill', 'bakery', 'fishing'].includes(c.trade)) g.here.food = clamp(g.here.food + 8);
  g.say(`${n.name} counts out ${q.reward} gold. "Done, and done well. I won't forget it."${c.trade === 'inn' ? ' (The feast is tonight — the whole town will be there.)' : ''}`);
}

export function transfer(g: Game, n: NPC) {
  const c = careerOf(g.w)!;
  const old = g.w.npcs[c.employer];
  if (old) remember(g.w, old, { weight: -10, text: `you left me to work for ${n.name}`, id: `left:${g.w.day}` });
  c.employer = n.id;
  c.loc = n.location;
  c.lastShift = g.w.day;
  delete c.quest;
  delete c.apprentice;
  record(g.w, `You left ${old?.name ?? 'your master'} to work for ${n.name} in ${g.here.name}, as ${titleOf(c)}.`);
  g.say(`${n.name} grins. "${old ? `${old.name}'s loss.` : 'Welcome.'} ${cap(titleOf(c))} it is — same pay, and better company."`);
}

export function takeApprentice(g: Game, n: NPC) {
  const c = careerOf(g.w)!;
  c.apprentice = n.id;
  c.taught = 0;
  remember(g.w, n, { weight: 10, text: 'you offered to teach me a trade', id: `apprenticed:${g.w.day}` });
  record(g.w, `You took ${n.name} on as your apprentice at ${tradeOf(c).name}.`);
  g.say(`${n.name}'s face lights up. "Yes! When do I start?" (They'll work your shifts with you: a little more pay, and in time they'll know the trade.)`);
}

/** Called after each shift: the big job moves on; an apprentice learns, and one day stands on their own. */
export function afterShift(g: Game, c: Career): string[] {
  const lines: string[] = [];
  if (c.quest?.kind === 'shifts') c.quest.done++;
  const a = c.apprentice ? g.w.npcs[c.apprentice] : undefined;
  if (c.apprentice && !a?.alive) delete c.apprentice;
  else if (a) {
    c.taught = (c.taught ?? 0) + 1;
    g.w.player.gold += 2;
    lines.push(`${a.name} works beside you. (+2 gold)`);
    if (c.taught >= 12) {
      const t = tradeOf(c);
      const role = t.roles[0];
      a.role = role;
      remember(g.w, a, { weight: 25, text: 'you taught me my trade', id: 'taught' });
      record(g.w, `${a.name}, your apprentice, became a ${t.ranks[1]?.title ?? role} in their own right.`);
      news(g.w, c.loc, `${a.name} has finished their apprenticeship at ${t.name}, under the traveller.`);
      lines.push(`✦ ${a.name} has learned all you can teach. They're a ${role} now, in their own right.`);
      delete c.apprentice;
      delete c.taught;
    }
  }
  return lines;
}
