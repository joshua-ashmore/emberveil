// A gentle "what now?": the next thing worth doing, worked out from where you are and what you've done.
// Shown in the side panel; never an order, and quiet once you've found your feet.

import type { NPC } from '../engine/types.ts';
import { living } from '../engine/world.ts';
import { companionOf, whyNot } from './companion.ts';
import { fineHere, lawOf } from './crime.ts';
import { leadHint, leadKnown, openLeads } from '../content/leads.ts';
import type { Game } from './game.ts';
import { openingStep } from './opening.ts';

const WHAT: Record<string, (n: NPC, g: Game) => string> = {
  wolves: () => 'hunt the wolves in the Whisperwood',
  herbs: () => 'gather feverwort in the Whisperwood (it grows in the hollows)',
  food: () => 'bring food (buy it at a market)',
  bandits: () => 'break the outlaws at the Hollow',
  barrow: () => 'clear the Old Barrow, past Millbrook',
  deliver: () => 'carry the parcel',
  heirloom: () => 'find the heirloom in the Whisperwood',
  pelts: () => 'bring wolf pelts from the Whisperwood',
  wedding: () => 'bring food for the wedding feast',
};

export function nextStep(g: Game): string | undefined {
  const w = g.w;
  const p = w.player;
  if (w.ended) return undefined;
  const here = w.locations[p.location];
  const been = (loc: string) => (p.visited ?? []).includes(loc);

  // Trouble first.
  if (fineHere(g, p.location) > 0) {
    const law = lawOf(g, p.location);
    return `You're wanted in ${here.name}. Pay your fine to ${law?.name ?? 'the law'} — or keep out of sight.`;
  }
  if (p.hp < p.maxHp * 0.35) return 'You need rest. Eat (I), use feverwort, or sleep at an inn.';
  const opening = openingStep(g);
  if (opening) return opening;

  // Promises you've made.
  const promised = living(w).filter((n) => n.request?.accepted);
  for (const n of promised) {
    const r = n.request!;
    const def = g.content.requests[r.kind];
    const where = w.locations[n.location]?.name ?? 'home';
    if (r.progress >= def.goal) return `${def.title}: done — go back to ${n.name} in ${where}.`;
    const left = r.deadline - w.day;
    return `${def.title}: ${(WHAT[r.kind] ?? (() => 'see your journal'))(n, g)} for ${n.name}.${left <= 3 ? ` (${Math.max(0, left)} day${left === 1 ? '' : 's'} left!)` : ''}`;
  }

  // Someone here wants you.
  const asking = living(w).find((n) => n.location === p.location && n.request && !n.request.accepted && n.request.progress < g.content.requests[n.request.kind].goal);
  if (asking && !w.player.inside) return `${asking.name} wants a word. Stand beside them and press E (or click their name).`;

  // A rumour you could chase.
  const lead = openLeads(w).find((l) => leadKnown(w, l));
  if (lead && w.day - lead.day < 30 && p.gold < 120) return `A rumour from ${w.locations[lead.town].name}: ${leadHint(w, lead)}.`;

  // The great story, once you know of it.
  const shards = ['shard:barrow', 'shard:hollow', 'shard:deep'].filter((s) => p.goods[s]).length;
  if (w.flags.veilKnown && !w.flags.veilSealed) {
    if (shards === 3) return 'You have all three ember shards. Take them to a priest to seal the Veil.';
    return `Ember shards: ${shards} of 3 — the Old Barrow, the Hollow, the Ember Deep. (Your journal has more.)`;
  }
  if ((w.threats.veil ?? 0) >= 30 && !w.flags.veilKnown) return 'The sky burns red at dusk. Ask a priest what it means.';

  // Finding your feet.
  if (!been('whisperwood')) return 'The Whisperwood lies north of Ashford: wolves, herbs, and roads to everywhere. (M for the map.)';
  if (!been('millbrook')) return 'Millbrook, the market town: a forge for arms, an inn for rest, and news from the roads.';
  if (p.gold < 8 && here.kind === 'village' && w.flags[`worked:${p.location}`] !== w.day && w.minute < 16 * 60) return 'Short of coin? Put in a shift — at the forge, the inn, the mill or the fields (type "work").';
  if (!p.gear?.weapon && p.gold >= 15) return "You've gold enough for a weapon — Osric's forge in Millbrook.";
  const friend = living(w).find((n) => n.location === p.location && !whyNot(g, n));
  if (friend && !companionOf(g)) return `${friend.name} thinks well of you. Ask them to travel with you.`;
  if (!w.flags.barrowCleared) return 'The Old Barrow, past Millbrook, is said to hold treasure — and worse. Go armed.';
  if (!been('thornwick')) return 'Thornwick, the lake village, lies through the Whisperwood to the west.';
  if (!been('highmoor')) return 'South of Millbrook, a pass climbs to the Greyfells and Highmoor, where a drake hunts the flocks.';
  if (!w.flags.drakeSlain && p.maxHp + p.attack * 4 >= 70) return "Highmoor's drake, Cinderwing, nests in the Drake's Crag. You might be ready.";
  if (!p.home && p.gold >= 50) return 'Every town has an empty house. Ask an elder — you could put down roots.';
  return undefined;
}
