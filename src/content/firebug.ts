// The night fires. Some weeks into the story, someone in one of the villages starts setting fires after dark
// — a haystack, then a woodpile, then worse. The law, wanting an answer, looks at the one person who's out
// every night with a flame in their hand: the lamplighter. The real culprit has their reasons (a grudge
// against a neighbour, or plain desperation). Stay up late in that town on a fire night and you might see
// who it is. Then: tell the law, or have a quiet word and let the secret lie.

import type { NPC, WorldState } from '../engine/types.ts';
import type { Rule } from '../engine/rules.ts';
import { clamp, feudsOf, living, news, otherSide, record, remember, residents } from '../engine/world.ts';
import { accusation } from './arson.ts';
import { lamplighterIn } from './lamplighter.ts';
import { townFor } from './maps/index.ts';

export interface Firebug {
  loc: string;
  culprit: string;
  began: number;
  fires: number;
  last: number; // the day of the last fire
  seen?: boolean; // you saw them do it
  over?: 'told' | 'kept' | 'stopped' | 'gone';
}

export function firebug(w: WorldState): Firebug | undefined {
  const raw = w.flags.firebug;
  if (typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw) as Firebug;
  } catch {
    return undefined;
  }
}
export const saveFirebug = (w: WorldState, f: Firebug) => (w.flags.firebug = JSON.stringify(f));
export const firebugActive = (w: WorldState) => {
  const f = firebug(w);
  return f && !f.over ? f : undefined;
};

/** Is tonight one of their nights? Two nights at least since the last, after the inn's shut. */
export function fireNight(w: WorldState): Firebug | undefined {
  const f = firebugActive(w);
  if (!f || !w.npcs[f.culprit]?.alive || w.npcs[f.culprit].location !== f.loc) return undefined;
  const h = w.minute / 60;
  const late = h >= 23.5 || h < 3;
  // After midnight it's still "last night".
  const night = h < 3 ? w.day - 1 : w.day;
  return late && night - f.last >= 2 ? f : undefined;
}

/** Why they do it, in their own words. */
export function motive(w: WorldState, f: Firebug): string {
  const n = w.npcs[f.culprit];
  const foe = feudsOf(w, n).map((x) => w.npcs[otherSide(x, n.id)]).find((x) => x?.alive && x.home === f.loc);
  if (foe) return `"${foe.name}. You don't know what ${foe.name} did to me — what they said, what they took. I wanted them to lie awake the way I do."`;
  if (n.traits.includes('desperate')) return '"I can\'t pay what I owe. If the stores burn, the price of grain goes up, and he said — the man from the Hollow said he\'d pay me for every fire. I\'m sorry. I\'m so sorry."';
  return '"I don\'t know. I don\'t know! I watch it catch and for a moment I don\'t feel anything else."';
}

function chooseCulprit(w: WorldState, loc: string, keeper: NPC): NPC | undefined {
  const folk = residents(w, loc).filter((n) => n.alive && n.id !== keeper.id && n.age >= 16 && !n.traits.includes('child') && !['elder', 'captain', 'priest', 'innkeeper'].includes(n.role) && !n.status.includes('companion'));
  const score = (n: NPC) => feudsOf(w, n).length * 3 + (n.traits.includes('desperate') ? 2 : 0) + (n.id.charCodeAt(n.id.length - 1) % 3) * 0.3;
  return folk.sort((a, b) => score(b) - score(a))[0];
}

const LINES = [
  (t: string) => `A haystack went up in the night in ${t}. Nobody saw how it started.`,
  (t: string) => `Another fire in ${t} last night — a woodpile this time, behind the houses. That's two.`,
  (t: string) => `A third fire in ${t}. Folk say whoever it is comes late, after the inn shuts. Some are sitting up with buckets.`,
];

export const firebugRules: Rule[] = [
  {
    id: 'firebug-begins',
    scope: 'world',
    chance: 0.04,
    when: ({ w }) => w.day >= 25 && w.flags.firebug === undefined,
    fire({ w, rng }) {
      const towns = ['ashford', 'millbrook', 'thornwick'].filter((id) => w.locations[id] && lamplighterIn(w, id));
      const loc = rng.pick(towns);
      if (!loc) return;
      const keeper = lamplighterIn(w, loc)!;
      const culprit = chooseCulprit(w, loc, keeper);
      if (!culprit) return;
      saveFirebug(w, { loc, culprit: culprit.id, began: w.day, fires: 1, last: w.day });
      news(w, loc, LINES[0](w.locations[loc].name));
    },
  },
  {
    // A fire night while you're elsewhere (or asleep): it happens off the map.
    id: 'firebug-strikes',
    scope: 'world',
    chance: 0.35,
    when: ({ w }) => {
      const f = firebugActive(w);
      // Elsewhere — or here, but nobody was up on the streets last night to see (you slept through it).
      const watched = typeof w.flags.firebugWatched === 'number' && w.flags.firebugWatched >= w.day - 1;
      return !!f && w.day - f.last >= 3 && (w.player.location !== f.loc || !watched) && !!w.npcs[f.culprit]?.alive;
    },
    fire({ w, rng }) {
      const f = firebugActive(w)!;
      firebugFire(w, f, rng.chance(0.5) ? 'a woodpile' : 'a haystack');
    },
  },
  {
    // Caught or not, it can't go on for ever: the culprit's fled — or simply stopped.
    id: 'firebug-ends',
    scope: 'world',
    when: ({ w }) => {
      const f = firebugActive(w);
      return !!f && (f.fires >= 7 || !w.npcs[f.culprit]?.alive || w.day - f.began > 60);
    },
    fire({ w }) {
      const f = firebugActive(w)!;
      f.over = 'stopped';
      saveFirebug(w, f);
      news(w, f.loc, `The night fires in ${w.locations[f.loc].name} have stopped, as suddenly as they began. Nobody was ever caught.`);
    },
  },
];

/** A fire set in the night: the tally goes up, the talk gets uglier, the law looks for someone. */
export function firebugFire(w: WorldState, f: Firebug, what: string, onTheMap = false) {
  f.fires++;
  f.last = w.day;
  const town = w.locations[f.loc];
  town.food = clamp(town.food - 2, 0, 100);
  if (f.fires <= 3) news(w, f.loc, LINES[Math.min(2, f.fires - 1)](town.name));
  if (f.fires === 4 && !onTheMap) {
    // Worse: a house.
    const t = townFor(w, f.loc);
    const yours = w.flags[`house:${f.loc}`];
    const house = Object.keys(t?.buildings ?? {}).find((pt) => w.flags[`burned:${f.loc}:${pt}`] === undefined && pt !== yours && !['i', 'h', 'r', 'q', 'g'].includes(pt) && t?.kinds?.[pt] === 'cottage');
    if (house) {
      w.flags[`burned:${f.loc}:${house}`] = w.day;
      w.flags[`burnedBy:${f.loc}:${house}`] = 'the night fires';
      news(w, f.loc, `The night fires took a house in ${town.name}: ${t!.buildings[house]}. They got out with their lives, and nothing else.`);
    }
  } else if (f.fires > 4) news(w, f.loc, `Fire again in ${town.name} last night, ${what}. Nobody sleeps easy any more.`);
  // After the second fire, the law points at the one who's out every night with a flame.
  const keeper = lamplighterIn(w, f.loc);
  const law = residents(w, f.loc).find((n) => n.role === 'captain') ?? residents(w, f.loc).find((n) => n.role === 'elder');
  if (f.fires === 2 && keeper && law && !accusation(w, f.loc)) {
    w.flags[`arson:${f.loc}`] = JSON.stringify({ suspect: keeper.id, day: w.day, what: 'the night fires', law: law.id });
    news(w, f.loc, `${law.name} has questioned ${keeper.name} about the night fires. "Who else is out every night with a flame?" ${keeper.name} swears it's not them.`);
  }
  saveFirebug(w, f);
}

/** You tell the law who it is. */
export function tellOnFirebug(w: WorldState): string {
  const f = firebugActive(w)!;
  const n = w.npcs[f.culprit];
  const keeper = lamplighterIn(w, f.loc);
  f.over = 'told';
  saveFirebug(w, f);
  const a = accusation(w, f.loc);
  if (a && a.suspect !== f.culprit) delete w.flags[`arson:${f.loc}`];
  remember(w, n, { weight: -50, text: 'you told the law it was me setting the fires', id: 'firebug-told' });
  if (keeper && keeper.id !== n.id) remember(w, keeper, { weight: 20, text: 'you cleared my name over the night fires', id: 'firebug-cleared' });
  for (const r of living(w).filter((x) => x.home === f.loc && x.id !== n.id)) remember(w, r, { weight: 6, text: 'you caught the one setting the night fires', id: 'firebug-caught' });
  w.player.gold += 15;
  news(w, f.loc, `${n.name} has been taken up for the night fires in ${w.locations[f.loc].name} — the traveller saw them at it. ${keeper ? `${keeper.name} is cleared.` : ''}`);
  record(w, `You caught ${n.name} setting the night fires in ${w.locations[f.loc].name}, and told the law.`);
  w.flags['deed:firebug'] = true;
  return `The town pays you 15 gold for catching them.`;
}

/** You have a quiet word instead. The fires stop; the secret stays between you. */
export function keepFirebugSecret(w: WorldState): void {
  const f = firebugActive(w)!;
  const n = w.npcs[f.culprit];
  f.over = 'kept';
  saveFirebug(w, f);
  remember(w, n, { weight: 20, text: 'you caught me at the fires and kept it to yourself', id: 'firebug-kept' });
  record(w, `You caught ${n.name} setting the night fires in ${w.locations[f.loc].name}, and kept their secret.`);
  const a = accusation(w, f.loc);
  if (a && a.suspect !== n.id) record(w, `${w.npcs[a.suspect]?.name ?? 'Someone else'} still carries the blame for them.`);
}
