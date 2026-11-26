// The morning brief: what changed in the valley since you last looked, and who needs you. A world that
// runs on without you is only worth coming back to if you can see what it did while you were away.

import { seasonOf, dayOfSeason } from '../content/rules/calendar.ts';
import { leadHint, leadKnown, openLeads } from '../content/leads.ts';
import type { WorldState } from '../engine/types.ts';
import { living, villages } from '../engine/world.ts';

interface Snapshot {
  day: number;
  food: Record<string, number>;
  safety: Record<string, number>;
  threats: Record<string, number>;
  stash: Record<string, number>;
  garden?: Record<string, number>;
  sick: string[];
}

function snap(w: WorldState): Snapshot {
  const food: Record<string, number> = {};
  const safety: Record<string, number> = {};
  for (const v of villages(w)) (food[v.id] = Math.round(v.food), (safety[v.id] = Math.round(v.safety)));
  const stash: Record<string, number> = {};
  const garden: Record<string, number> = {};
  for (const [loc, s] of Object.entries(w.player.stash ?? {})) (stash[loc] = s.gold, (garden[loc] = s.food ?? 0));
  const met = new Set(w.player.met);
  return { day: w.day, garden, food, safety, threats: Object.fromEntries(Object.entries(w.threats).map(([k, v]) => [k, Math.round(v)])), stash, sick: living(w).filter((n) => met.has(n.id) && n.status.includes('sick')).map((n) => n.id) };
}

const THREAT: Record<string, [number, string][]> = {
  bandits: [[60, 'The bandits are strong now — the roads are dangerous.'], [40, 'Bandits are gathering in the Hollow.']],
  drake: [[75, "Highmoor's drake is hunting further afield — even the valley's flocks aren't safe."], [50, 'The drake over Highmoor grows bolder.']],
  pass: [[60, 'Brigands hold the Greyfell Pass. No carts are getting through.'], [40, 'Brigands are thickening on the Greyfell Pass.']],
  veil: [[60, 'The sky burns red every dusk now. Time is short.'], [30, 'The sky has a red edge at dusk that it never used to.']],
  barrow: [[60, 'The dead are stirring in the Old Barrow.']],
};

/** Lines for this morning, or nothing if it was a quiet night. Keeps its own memory in the world. */
export function morningBrief(w: WorldState): string[] {
  const before = (typeof w.flags.briefSnap === 'string' ? JSON.parse(w.flags.briefSnap) : undefined) as Snapshot | undefined;
  const now = snap(w);
  w.flags.briefSnap = JSON.stringify(now);
  if (!before || before.day >= w.day || w.ended) return [];
  const out: string[] = [];
  const name = (id: string) => w.locations[id]?.name ?? id;
  // Towns turning for the worse (or better).
  for (const v of villages(w)) {
    const f0 = before.food[v.id] ?? v.food;
    if (f0 >= 30 && v.food < 30) out.push(`${name(v.id)}'s stores are running low.`);
    else if (f0 < 30 && v.food >= 40) out.push(`${name(v.id)} has food in its stores again.`);
    const s0 = before.safety[v.id] ?? v.safety;
    if (s0 >= 40 && v.safety < 40) out.push(`People in ${name(v.id)} are afraid.`);
  }
  // Threats crossing a line.
  for (const [k, levels] of Object.entries(THREAT)) {
    const was = before.threats[k] ?? 0;
    const is = w.threats[k] ?? 0;
    const crossed = levels.find(([at]) => was < at && is >= at);
    if (crossed) out.push(crossed[1]);
  }
  // Your promises, close to their day.
  for (const n of living(w).filter((x) => x.request?.accepted)) {
    const left = n.request!.deadline - w.day;
    if (left >= 0 && left <= 2) out.push(`You promised ${n.name} — ${left === 0 ? 'today is the last day' : `${left} day${left === 1 ? '' : 's'} left`}.`);
  }
  // People you know, newly sick; weddings and funerals.
  const met = new Set(w.player.met);
  for (const n of living(w).filter((x) => met.has(x.id) && x.status.includes('sick') && !before.sick.includes(x.id))) out.push(`${n.name} has taken ill in ${name(n.location)}.`);
  for (const r of w.romances.filter((x) => x.stage === 'betrothed' && x.weddingDay === w.day)) out.push(`${w.npcs[r.a].name} and ${w.npcs[r.b].name} marry today in ${name(w.npcs[r.a].home)}.`);
  for (const g of w.graves.filter((x) => x.day === w.day - 1 && met.has(x.npc))) out.push(`${w.npcs[g.npc]?.name ?? 'Someone you knew'} died yesterday. They'll be buried in ${name(g.loc)}.`);
  // Home.
  for (const [loc, gold] of Object.entries(before.stash)) {
    const s = w.player.stash?.[loc];
    if (s && s.gold < gold) out.push(`Your house in ${name(loc)} was broken into. ${gold - s.gold} gold is gone.`);
  }
  for (const [loc, s] of Object.entries(w.player.stash ?? {})) {
    if ((before.garden?.[loc] ?? 0) < 4 && (s.food ?? 0) >= 4) out.push(`The garden behind your house in ${name(loc)} is ready to bring in.`);
  }
  // The season turning, and a rumour you've not followed.
  if (dayOfSeason(w.day) === 1) out.push(`It's the first day of ${seasonOf(w.day)}. There'll be a fair in the squares.`);
  const lead = openLeads(w).find((l) => leadKnown(w, l) && w.day - l.day === 3);
  if (lead) out.push(`Still unfollowed: ${leadHint(w, lead)}.`);
  return out.slice(0, 7);
}
