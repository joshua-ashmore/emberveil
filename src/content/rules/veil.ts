// The Emberveil. Under the valley sleeps an ember that was bound, long ago, by three shards. The binding is
// failing. It thins a little every day, and faster for every grave dug and while the Old Barrow is at its
// worst. As it thins: omens; then ember-wights walking into villages by night; then failing harvests;
// and at the last, if no one gathers the shards and seals it, the Veil opens and the valley burns.

import type { Rng } from '../../engine/rng.ts';
import type { Rule } from '../../engine/rules.ts';
import type { Location, WorldState } from '../../engine/types.ts';
import { clamp, kill, living, news, record, remember, residents, villages } from '../../engine/world.ts';

export const SHARDS = ['shard:barrow', 'shard:hollow', 'shard:deep'] as const;
export const shardsHeld = (w: WorldState) => SHARDS.filter((s) => w.player.goods[s]).length;

const OMENS: Array<[number, string]> = [
  [20, 'At dusk the western sky burned red long after the sun had set. The old folk would not say what it meant.'],
  [40, 'Things walk at night now — shapes like people, burning without fire. They call them ember-wights.'],
  [60, 'The crops are failing in the fields: the stalks scorched brown, though there has been no fire.'],
  [80, 'The ground is warm underfoot everywhere in the valley now. Dogs will not sleep. The Veil is thinning.'],
  [92, 'The sky is the colour of a forge at noon. Whatever is under the valley is nearly awake.'],
];

/** How the sky looks, in words, for the journal and the map. */
export function veilWords(w: WorldState): string {
  if (w.flags.veilSealed) return 'sealed — the sky is clear';
  const v = w.threats.veil ?? 0;
  if (v < 20) return 'quiet';
  if (v < 40) return 'uneasy — red skies at dusk';
  if (v < 60) return 'thinning — ember-wights walk at night';
  if (v < 80) return 'failing — the crops scorch in the fields';
  return 'almost open — the ground is hot underfoot';
}

/** What ember-wights do to a village. `share` 0..1 is how much they got done before being driven off. */
export function applyScorch(w: WorldState, rng: Rng, l: Location, share: number, defended: boolean): string {
  if (share <= 0) return `Ember-wights came out of the dark into ${l.name} — and were driven back before they could touch a thing.`;
  l.food = clamp(l.food - rng.int(5, 12) * share);
  l.safety = clamp(l.safety - 6 * share);
  let extra = '';
  const victims = residents(w, l.id).filter((n) => !n.traits.includes('child'));
  if (victims.length && rng.chance(0.25 * share)) {
    const v = rng.pick(victims)!;
    kill(w, v, 'burned where they stood, though nothing near them burned');
    extra = ` ${v.name} was found burned where they stood, though nothing near them burned.`;
  }
  for (const r of residents(w, l.id)) r.mood = clamp(r.mood - 8 * share);
  return defended
    ? `Ember-wights walked into ${l.name} in the night. They were driven back, but not before thatch began to smoulder.${extra}`
    : `Ember-wights walked through ${l.name} in the night. Thatch smouldered and the stores were scorched.${extra}`;
}

export const LORE = [
  '"The old stories? Very well. There is an ember under the valley — older than the Barrow, older than the kings in it."',
  '"The first priests could not put it out, so they bound it, with a veil woven of three shards cut from its own heart."',
  '"One shard was buried with the Barrow-King. One was carried off, so the tale goes, by whoever ruled the robbers in the Hollow. And one was left where the ember burns closest — down in the Ember Deep, above Thornwick."',
  '"Bring all three to a priest, and the Veil can be woven again. Leave it, and one day the sky will catch."',
];

/** Seal the Veil: the ending you fought for. */
export function sealVeil(w: WorldState, priest: string) {
  for (const s of SHARDS) delete w.player.goods[s];
  w.flags.veilSealed = true;
  w.threats.veil = 0;
  record(w, `With ${priest}, you wove the three ember shards back into the Veil, and sealed the ember beneath the valley.`);
  for (const v of villages(w)) {
    news(w, v.id, 'The red is gone from the sky. The ground is cool again. They say the traveller sealed the Emberveil.');
    for (const r of residents(w, v.id)) remember(w, r, { weight: 25, text: 'you sealed the Emberveil and saved the valley', id: 'sealed' });
  }
  w.ended = { day: w.day, reason: 'sealed', text: 'The Emberveil is sealed.' };
}

export const veilRules: Rule[] = [
  {
    id: 'veil',
    scope: 'world',
    when: ({ w }) => !w.flags.veilSealed && !w.ended,
    fire({ w }) {
      const before = (w.threats.veil ??= 5);
      let grow = 0.1 + living(w).filter((n) => n.status.includes('kindled')).length * 0.06;
      if (w.threats.barrow > 70) grow += 0.1;
      const seen = (w.flags.veilGraves as number) ?? 0;
      if (w.graves.length > seen) {
        grow += (w.graves.length - seen) * 1.0; // every grave feeds it
        w.flags.veilGraves = w.graves.length;
      }
      w.threats.veil = clamp(before + grow);
      for (const [at, text] of OMENS) {
        if (w.threats.veil >= at && !w.flags[`omen:${at}`]) {
          w.flags[`omen:${at}`] = true;
          for (const v of villages(w)) news(w, v.id, text);
        }
      }
      if (w.threats.veil >= 100) {
        for (const v of villages(w)) news(w, v.id, 'The Veil opened. The sky caught, and the valley burned.');
        w.ended = { day: w.day, reason: 'burned', text: 'The Emberveil opened, and the valley burned.' };
      }
    },
  },
  {
    id: 'ember-wights',
    scope: 'location',
    cooldown: 7,
    chance: ({ w }) => clamp(((w.threats.veil ?? 0) - 38) / 400, 0, 0.12),
    when: ({ w, loc }) => loc!.kind === 'village' && (w.threats.veil ?? 0) >= 40 && !w.flags.veilSealed && living(w).some((n) => n.home === loc!.id),
    fire({ w, rng, loc }) {
      const l = loc!;
      if (w.flags.liveRaids && w.player.location === l.id) {
        w.flags[`raid:${l.id}`] = rng.int(2, 4);
        w.flags[`raidKind:${l.id}`] = 'wights';
        return;
      }
      news(w, l.id, applyScorch(w, rng, l, 1, false));
    },
  },
];
