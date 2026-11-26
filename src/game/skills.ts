// Skills and actions. Skills grow by use: talk people round and you get better at it; pick pockets and
// your fingers get quicker; look closely at things and you start to notice more. Actions are the things
// you know how to do — some everyone knows (strike, shove, persuade, intimidate, pick a pocket, examine),
// the rest you learn from someone who'll teach you, for a price and an afternoon: the captain teaches
// grappling and disarming, the urchin how to trip a man and knock him cold, the innkeeper how to charm,
// the peddler how to lie and grease a palm, the hunter how to read tracks and skin a kill.

import type { NPC, WorldState } from '../engine/types.ts';
import { remember } from '../engine/world.ts';
import type { Game } from './game.ts';

export type Skill = 'persuasion' | 'intimidation' | 'deception' | 'charm' | 'athletics' | 'sleight' | 'stealth' | 'perception' | 'survival';

export const SKILLS: Record<Skill, { name: string; about: string }> = {
  persuasion: { name: 'Persuasion', about: 'Talking people round with reasons.' },
  intimidation: { name: 'Intimidation', about: 'Getting your way by menace. Works; leaves a mark.' },
  deception: { name: 'Deception', about: 'Lying well enough to be believed.' },
  charm: { name: 'Charm', about: 'Warmth, flattery, a coin in the right hand.' },
  athletics: { name: 'Athletics', about: 'Shoving, grappling, tripping — bodies against bodies.' },
  sleight: { name: 'Sleight of hand', about: 'Purses, pockets, things that move without being seen to.' },
  stealth: { name: 'Stealth', about: 'Not being seen, not being heard.' },
  perception: { name: 'Perception', about: 'Noticing: detail, hidden things, what people would rather you missed.' },
  survival: { name: 'Survival', about: 'Tracks, skinning, cooking over a fire.' },
};

export type Action =
  | 'shove' | 'grapple' | 'trip' | 'disarm' | 'knockout'
  | 'pickpocket'
  | 'persuade' | 'intimidate' | 'charm' | 'flatter' | 'deceive' | 'bribe'
  | 'examine' | 'search';

export const ACTIONS: Record<Action, { name: string; skill: Skill; about: string; known?: boolean }> = {
  shove: { name: 'Shove', skill: 'athletics', about: 'Push someone back a step. Rude in the street; useful in a fight.', known: true },
  grapple: { name: 'Grapple', skill: 'athletics', about: 'Seize and hold. A held foe can\'t strike back for a moment.' },
  trip: { name: 'Trip', skill: 'athletics', about: 'Put them on the ground: they lose a turn, and your next blow lands harder.' },
  disarm: { name: 'Disarm', skill: 'athletics', about: 'Knock the weapon out of an armed foe\'s hand: they hit softer after.' },
  knockout: { name: 'Knock out', skill: 'stealth', about: 'From behind, unseen: a blow that puts someone to sleep for an hour.' },
  pickpocket: { name: 'Pick a pocket', skill: 'sleight', about: 'Lighten a purse. Better when they\'re asleep or looking elsewhere.', known: true },
  persuade: { name: 'Persuade', skill: 'persuasion', about: 'Reason with them: win trust a little faster.', known: true },
  intimidate: { name: 'Intimidate', skill: 'intimidation', about: 'Lean on them: they tell you what they know — and remember it.', known: true },
  charm: { name: 'Charm', skill: 'charm', about: 'A warm word: most people warm to it; the proud may not.' },
  flatter: { name: 'Flatter', skill: 'charm', about: 'Praise: the proud lap it up; the brave see straight through it.' },
  deceive: { name: 'Deceive', skill: 'deception', about: 'Lie to get a better price or a secret. Caught, and they won\'t forget.' },
  bribe: { name: 'Bribe', skill: 'charm', about: 'A few coins for a friendlier ear. The proud are insulted.' },
  examine: { name: 'Examine', skill: 'perception', about: 'Look closely. The sharper your eye, the more you see.', known: true },
  search: { name: 'Search', skill: 'perception', about: 'Rummage for anything tucked away. Someone else\'s things? That\'s theft.', known: true },
};

/** Who teaches what, for how much. */
export const TEACHERS: Array<{ roles: string[]; actions: Action[]; price: number }> = [
  { roles: ['captain', 'guard'], actions: ['grapple', 'disarm'], price: 15 },
  { roles: ['urchin', 'fence'], actions: ['trip', 'knockout'], price: 12 },
  { roles: ['innkeeper'], actions: ['charm', 'flatter'], price: 10 },
  { roles: ['peddler'], actions: ['deceive', 'bribe'], price: 12 },
  { roles: ['hunter', 'woodcutter'], actions: ['search'], price: 6 },
];

const XP = [0, 4, 12, 25, 45, 70, 100, 140, 190, 250];
export const levelOf = (xp: number) => {
  let l = 0;
  while (l + 1 < XP.length && xp >= XP[l + 1]) l++;
  return l;
};
export const skillLevel = (w: WorldState, s: Skill) => levelOf(w.player.skills?.[s] ?? 0);
export const nextAt = (xp: number) => XP[levelOf(xp) + 1];
/** How far through the current level, 0–1. */
export const progressOf = (xp: number) => {
  const l = levelOf(xp);
  const next = XP[l + 1];
  return next === undefined ? 1 : (xp - XP[l]) / (next - XP[l]);
};

/** Use a skill: a little better next time. Says so when you reach a new level. */
export function practise(g: Game, s: Skill, amount = 1) {
  const p = g.w.player;
  const before = levelOf(p.skills?.[s] ?? 0);
  (p.skills ??= {})[s] = (p.skills[s] ?? 0) + amount;
  const after = levelOf(p.skills[s]);
  if (after > before) g.aside(`✦ Your ${SKILLS[s].name.toLowerCase()} improves (level ${after}).`);
}

export const knows = (w: WorldState, a: Action) => !!ACTIONS[a].known || (w.player.known ?? []).includes(a);

/** A roll against how good you are: `base` for an untrained try, better with each level. */
export function check(g: Game, s: Skill, base: number, mod = 0): boolean {
  const chance = Math.max(0.05, Math.min(0.95, base + skillLevel(g.w, s) * 0.07 + mod));
  return g.rng.chance(chance);
}

/** What this person could teach you that you don't know yet. */
export function teachable(w: WorldState, n: NPC): Array<{ action: Action; price: number }> {
  const t = TEACHERS.find((x) => x.roles.includes(n.role));
  if (!t) return [];
  return t.actions.filter((a) => !knows(w, a)).map((action) => ({ action, price: t.price }));
}

export function learn(g: Game, n: NPC, a: Action, price: number) {
  const p = g.w.player;
  p.gold -= price;
  (p.known ??= []).push(a);
  g.tick(120);
  remember(g.w, n, { weight: 2, text: 'you came to me to learn', id: `taught:${a}` });
  practise(g, ACTIONS[a].skill, 2);
  g.say(`${n.name} spends the afternoon showing you how. ${TEACH_LINES[a] ?? ''} (You can now ${ACTIONS[a].name.toLowerCase()}: ${ACTIONS[a].about})`);
}

const TEACH_LINES: Partial<Record<Action, string>> = {
  grapple: '"Low, inside their reach, and don\'t let go." By the end your shoulders ache.',
  disarm: '"Watch the wrist, not the blade." You get it on the ninth try.',
  trip: '"Ankle, then shoulder. They never see it coming." The urchin dumps you in the mud twice to prove it.',
  knockout: '"Behind the ear. Not too hard — you want them waking up." You hope you never need it.',
  charm: '"Remember their name. Remember their mother\'s name." It sounds simple. It isn\'t.',
  flatter: '"Find the thing they\'re proud of, and admire it." The innkeeper practises on you, shamelessly.',
  deceive: '"A good lie\'s mostly truth." The peddler sells you a button you don\'t need, to make the point.',
  bribe: '"Never offer. Let them ask. Then be generous."',
  search: '"Look where you\'d hide it yourself. Then look where you wouldn\'t."',
};
