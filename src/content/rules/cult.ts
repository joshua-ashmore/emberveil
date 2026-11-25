// The Kindled: people who have come to want the Veil open. Once the sky turns red, the unhappy and the
// bitter are drawn in — quietly; nothing marks them. They feed the Veil, and now and then a building burns
// in the night with no one to blame. They can be found out: overheard, caught with an ember token, or
// seen gathering at the Old Stones after dark. Expose them to the law or a priest, or confront them.

import type { Rule } from '../../engine/rules.ts';
import type { NPC, WorldState } from '../../engine/types.ts';
import { clamp, hasTrait, is, living, news, record, residents, tag, untag } from '../../engine/world.ts';
import { townFor } from '../maps/index.ts';

export const cultists = (w: WorldState) => living(w).filter((n) => is(n, 'kindled'));
const KEEPERS = ['priest', 'captain', 'elder'];

/** Expose a cultist: they flee to the Hollow, and the Veil loses a little of its pull. */
export function expose(w: WorldState, n: NPC, by: string) {
  untag(n, 'kindled');
  tag(n, 'bandit');
  n.location = 'hollow';
  delete w.flags[`known:${n.id}`];
  w.threats.veil = clamp((w.threats.veil ?? 0) - 5);
  news(w, n.home, `${n.name} was exposed as one of the Kindled, and fled to the Hollow before dawn.`);
  record(w, `You exposed ${n.name} as one of the Kindled, with ${by}.`);
}

/** Confronted with proof, a cultist may turn back — if they think well enough of you. */
export function renounce(w: WorldState, n: NPC) {
  untag(n, 'kindled');
  delete w.flags[`known:${n.id}`];
  w.threats.veil = clamp((w.threats.veil ?? 0) - 3);
  record(w, `${n.name} renounced the Kindled when you showed them the token.`);
}

export const cultRules: Rule[] = [
  {
    id: 'kindling',
    scope: 'npc',
    cooldown: 20,
    chance: 0.01,
    when: ({ w, npc }) => {
      const n = npc!;
      if ((w.threats.veil ?? 0) < 25 || w.flags.veilSealed || is(n, 'kindled') || is(n, 'bandit') || is(n, 'companion')) return false;
      if (hasTrait(n, 'child') || KEEPERS.includes(n.role) || w.locations[n.home]?.kind !== 'village') return false;
      return (n.mood < 45 || hasTrait(n, 'desperate') || hasTrait(n, 'proud')) && cultists(w).length < 4;
    },
    fire({ npc }) {
      tag(npc!, 'kindled'); // no news: nobody knows
    },
  },
  {
    id: 'kindled-fire',
    scope: 'npc',
    cooldown: 15,
    chance: 0.03,
    when: ({ npc }) => is(npc!, 'kindled') && npc!.location === npc!.home,
    fire({ w, rng, npc }) {
      const n = npc!;
      const t = townFor(w, n.home);
      if (!t) return;
      const mine = w.homes[n.id] ?? t.homes[n.id];
      const targets = Object.entries(t.buildings).filter(([pt]) => pt !== mine && w.flags[`burned:${n.home}:${pt}`] === undefined);
      const target = rng.pick(targets);
      if (!target) return;
      w.flags[`burned:${n.home}:${target[0]}`] = w.day;
      w.flags[`burnedBy:${n.home}:${target[0]}`] = 'a fire nobody can explain';
      for (const r of residents(w, n.home)) r.mood = clamp(r.mood - 8);
      news(w, n.home, `Fire broke out at ${target[1]} in the night. No one knows how it started.`);
    },
  },
];
