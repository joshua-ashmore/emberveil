// The valley's people renew themselves: children are born and grow up, the old die, trades pass to
// sons and daughters, and when a town loses someone it can't do without, a newcomer arrives to fill the gap.
// Time is compressed for children (a year every 5 days) so a long game sees them grow up.

import type { Rule } from '../../engine/rules.ts';
import type { NPC, WorldState } from '../../engine/types.ts';
import { clamp, hasTrait, is, kill, living, news, residents, untag } from '../../engine/world.ts';
import { townFor } from '../maps/index.ts';
import { makeNpc } from '../names.ts';

const CHILD_YEAR = 5; // days per year of childhood
const ADULT_YEAR = 112; // days per year for everyone else: four seasons

/** Roles a village can't do without. If one empties, someone will come to fill it. */
export const KEY_ROLES: Record<string, string[]> = {
  ashford: ['elder', 'healer', 'farmer'],
  millbrook: ['elder', 'captain', 'innkeeper', 'smith', 'priest'],
  thornwick: ['elder', 'healer', 'fisher'],
  highmoor: ['elder', 'healer', 'smith', 'miner'],
};
const TRADE: Record<string, string> = { ashford: 'farmhand', millbrook: 'apprentice', thornwick: 'fisher', highmoor: 'miner' };

const holder = (w: WorldState, loc: string, role: string) => residents(w, loc).find((n) => n.role === role && !hasTrait(n, 'child'));

/** Where someone in this family lives, as a town spot. */
function familyHome(w: WorldState, n: NPC): string | undefined {
  const t = townFor(w, n.home);
  return w.homes[n.id] ?? t?.homes[n.id];
}

/** The home left empty by whoever last held a role here. */
function emptyHomeFor(w: WorldState, loc: string, role: string): string | undefined {
  const t = townFor(w, loc);
  if (!t) return undefined;
  const gone = Object.values(w.npcs).filter((n) => n.home === loc && n.role === role && (!n.alive || is(n, 'bandit') || n.location !== loc));
  for (const g of gone) {
    const pt = w.homes[g.id] ?? t.homes[g.id];
    if (pt) return pt;
  }
  return undefined;
}

export const populationRules: Rule[] = [
  {
    id: 'aging',
    scope: 'npc',
    fire({ w, npc }) {
      const n = npc!;
      if (hasTrait(n, 'child') && n.born !== undefined) {
        n.age = Math.floor((w.day - n.born) / CHILD_YEAR);
        if (n.age >= 16) {
          n.traits = n.traits.filter((t) => t !== 'child');
          n.role = TRADE[n.home] ?? 'labourer';
          news(w, n.home, `${n.name} has come of age, and works now as a ${n.role}.`);
        }
      } else if (w.day % ADULT_YEAR === 0) n.age++;
    },
  },
  {
    id: 'old-age',
    scope: 'npc',
    chance: ({ npc }) => 0.0015 * (npc!.age - 64),
    when: ({ npc }) => npc!.age >= 65 && !is(npc!, 'bandit'),
    fire({ w, npc }) {
      kill(w, npc!, 'died peacefully in old age');
      news(w, npc!.home, `${npc!.name} died in their sleep, full of years.`);
    },
  },
  {
    // One roll per couple (the partner with the lower id rolls).
    id: 'birth',
    scope: 'npc',
    cooldown: 40,
    chance: 0.012,
    when: ({ w, npc }) => {
      const n = npc!;
      const s = n.spouse ? w.npcs[n.spouse] : undefined;
      if (!s?.alive || n.id > s.id || n.location !== n.home || s.location !== n.home) return false;
      if (n.age < 18 || n.age > 45 || s.age < 18 || s.age > 45) return false;
      const kids = living(w).filter((k) => hasTrait(k, 'child') && k.kin.includes(n.id)).length;
      const home = w.locations[n.home];
      return kids < 3 && home?.kind === 'village' && home.food > 50 && residents(w, n.home).length < 16; // room, and bread, to spare
    },
    fire({ w, rng, npc }) {
      const a = npc!;
      const b = w.npcs[a.spouse!];
      const siblings = living(w).filter((k) => k.kin.includes(a.id) && k.kin.includes(b.id));
      const child = makeNpc(w, rng, { role: 'child', home: a.home, age: 0, born: w.day, kin: [a.id, b.id, ...siblings.map((s) => s.id)], traits: ['child'] });
      const home = familyHome(w, a) ?? familyHome(w, b);
      if (home) w.homes[child.id] = home;
      a.mood = clamp(a.mood + 20);
      b.mood = clamp(b.mood + 20);
      news(w, a.home, `A child was born to ${a.name} and ${b.name} — they've named the baby ${child.name}.`);
    },
  },
  {
    // A trade passes down the family before anyone thinks of sending for a stranger.
    id: 'succession',
    scope: 'location',
    cooldown: 5,
    when: ({ loc }) => !!KEY_ROLES[loc!.id],
    fire({ w, loc }) {
      for (const role of KEY_ROLES[loc!.id]) {
        if (holder(w, loc!.id, role)) continue;
        const gone = Object.values(w.npcs).filter((n) => n.home === loc!.id && n.role === role && !n.alive);
        const heir = residents(w, loc!.id).find((n) => !hasTrait(n, 'child') && gone.some((g) => n.kin.includes(g.id)) && !KEY_ROLES[loc!.id].includes(n.role));
        if (!heir) continue;
        const was = gone.find((g) => heir.kin.includes(g.id))!;
        heir.role = role;
        news(w, loc!.id, `${heir.name} has taken up ${was.name}'s place as ${role} of ${loc!.name}.`);
      }
    },
  },
  {
    id: 'newcomer',
    scope: 'location',
    cooldown: 10,
    chance: 0.12,
    when: ({ w, loc }) => {
      const l = loc!;
      if (l.kind !== 'village') return false;
      // An abandoned town is always resettled in the end; empty houses draw settlers even in hard times;
      // a thriving town draws people to fill its trades.
      if (residents(w, l.id).length < 2) return true;
      if (l.safety < 15) return false;
      if (residents(w, l.id).length < 3) return true;
      // A thinned-out village with food in its stores draws families to its empty houses.
      if (residents(w, l.id).length < 9 && l.food >= 30 && l.safety >= 25) return true;
      if (l.prosperity < 25 || l.food < 30 || l.safety < 25) return false;
      return (KEY_ROLES[l.id] ?? []).some((r) => !holder(w, l.id, r));
    },
    fire({ w, rng, loc }) {
      const l = loc!;
      const role = (KEY_ROLES[l.id] ?? []).find((r) => !holder(w, l.id, r)) ?? 'labourer';
      const n = makeNpc(w, rng, { role, home: l.id, age: rng.int(19, 42) });
      const home = emptyHomeFor(w, l.id, role);
      if (home) w.homes[n.id] = home;
      untag(n, 'displaced');
      news(w, l.id, `A newcomer, ${n.name}, has settled in ${l.name}${role !== 'labourer' ? ` as the new ${role}` : ''}.`);
    },
  },
];
