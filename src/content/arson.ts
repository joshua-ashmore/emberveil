// A fire nobody saw you set. The law wants someone to answer for it, and finds someone: whoever has a quarrel
// with the family, or a name for trouble, or simply no one to speak for them. You can go to the law and own
// up. If you don't, in three days they take the blame — a fine, the stocks, a name that sticks — and your
// chronicle remembers that you let them.

import type { NPC, WorldState } from '../engine/types.ts';
import type { Rule } from '../engine/rules.ts';
import { feudsOf, living, news, otherSide, record, remember, residents } from '../engine/world.ts';

export interface Accusation {
  suspect: string;
  day: number;
  what: string; // "the healer's house", "the haystack by Bram's farmhouse"
  law: string;
}

const KEY = (loc: string) => `arson:${loc}`;

export function accusation(w: WorldState, loc: string): Accusation | undefined {
  const raw = w.flags[KEY(loc)];
  if (typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw) as Accusation;
  } catch {
    return undefined;
  }
}

/** Someone has to answer for the fire. Returns the line the law says, or undefined if no one's blamed. */
export function blameSomeone(w: WorldState, loc: string, what: string, owner: NPC | undefined, law: NPC | undefined, exclude: string[]): string | undefined {
  if (!law || accusation(w, loc)) return undefined;
  const folk = residents(w, loc).filter((n) => n.alive && n.id !== law.id && n.id !== owner?.id && !exclude.includes(n.id) && n.age >= 13 && !n.status.includes('companion'));
  if (!folk.length) return undefined;
  const score = (n: NPC) =>
    (owner && feudsOf(w, owner).some((f) => otherSide(f, owner.id) === n.id) ? 6 : 0) +
    (n.traits.includes('desperate') ? 3 : 0) +
    (n.role === 'urchin' ? 3 : 0) +
    (n.opinion < 0 ? 1 : 0) +
    ((n.id.charCodeAt(n.id.length - 1) + w.day) % 3) * 0.5;
  const suspect = folk.sort((a, b) => score(b) - score(a))[0];
  const a: Accusation = { suspect: suspect.id, day: w.day, what, law: law.id };
  w.flags[KEY(loc)] = JSON.stringify(a);
  const line = `${law.name} says ${suspect.name} set the fire at ${what}. ${suspect.name} swears they never.`;
  const id = news(w, loc, line);
  const item = w.news.find((x) => x.id === id);
  if (item) item.heard = true;
  return line;
}

/** You own up to the law. */
export function confess(w: WorldState, loc: string): Accusation | undefined {
  const a = accusation(w, loc);
  if (!a) return undefined;
  delete w.flags[KEY(loc)];
  const suspect = w.npcs[a.suspect];
  if (suspect?.alive) remember(w, suspect, { weight: 25, text: `you owned up to the fire at ${a.what} when they were blaming me`, id: `cleared:${a.day}` });
  const law = w.npcs[a.law];
  if (law?.alive) remember(w, law, { weight: 4, text: 'you owned up to the fire yourself', id: `owned:${a.day}` });
  record(w, `You owned up to setting the fire at ${a.what}, and cleared ${suspect?.name ?? 'the one they blamed'}.`);
  news(w, loc, `The traveller owned up to the fire at ${a.what}. ${suspect?.name ?? 'Whoever was blamed'} is cleared.`);
  return a;
}

export const arsonRules: Rule[] = [
  {
    id: 'arson-verdict',
    scope: 'location',
    when: ({ w, loc }) => {
      const a = accusation(w, loc!.id);
      return !!a && w.day - a.day >= 3;
    },
    fire({ w, loc }) {
      const a = accusation(w, loc!.id)!;
      delete w.flags[KEY(loc!.id)];
      const suspect = w.npcs[a.suspect];
      if (!suspect?.alive) return;
      suspect.opinion = Math.max(-100, suspect.opinion); // they never knew it was you
      for (const n of living(w).filter((x) => x.home === loc!.id && x.id !== suspect.id)) {
        remember(w, n, { weight: 0, text: `${suspect.name} set the fire at ${a.what}`, id: `blamed:${a.day}` });
      }
      w.flags[`scapegoat:${suspect.id}`] = a.what;
      news(w, loc!.id, `${suspect.name} spent a day in the stocks for the fire at ${a.what}, and must pay for the damage. They still say it wasn't them.`);
      record(w, `You let ${suspect.name} take the blame for the fire you set at ${a.what}.`);
    },
  },
];
