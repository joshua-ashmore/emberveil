// Rumours worth chasing. Now and then the talk in a village is of something out in the wilds: a buried
// strongbox, a lost cart, a great beast. Hear it (from anyone who's heard it) and it goes in your journal;
// go and look, and it's really there.

import type { Rule } from '../engine/rules.ts';
import type { Lead, WorldState } from '../engine/types.ts';
import { news, record, remember, residents, villages } from '../engine/world.ts';

interface LeadKind {
  kind: Lead['kind'];
  loc: string;
  from?: string; // only told in this town
  texts: string[]; // {place}
  hint: string; // what the journal says to do
}

const KINDS: LeadKind[] = [
  {
    kind: 'cache',
    loc: 'whisperwood',
    from: 'highmoor',
    texts: ["A Highmoor miner swears his brother buried a purse of silver in {place}, down in the valley, before he ran off to the Hollow. He never came back for it."],
    hint: 'search {place} for a Highmoor miner\'s buried silver',
  },
  {
    kind: 'cache',
    loc: 'pass',
    from: 'millbrook',
    texts: ['A carter lost his strongbox on {place} when the brigands jumped him. He says they never found where it rolled.'],
    hint: 'search {place} for a carter\'s lost strongbox',
  },
  {
    kind: 'cache',
    loc: 'whisperwood',
    texts: [
      'Old Hob the tinker swore he buried his savings in {place}, before the wolves ran him off. Nobody ever dug them up.',
      "A merchant's cart overturned in {place} last spring. They say the strongbox was never found.",
    ],
    hint: 'search {place} for a buried strongbox',
  },
  {
    kind: 'cache',
    loc: 'stones',
    texts: ['They say the Kindled hid an offering among the Old Stones — silver, for the fire. Someone could take it.'],
    hint: 'search the Old Stones for a hidden offering',
  },
  {
    kind: 'beast',
    loc: 'whisperwood',
    texts: ["Shepherds talk of a wolf in {place} the size of a pony — the Old Grey, they call it. It's taken a lamb a week since midsummer."],
    hint: 'hunt the Old Grey in {place}',
  },
];

/** True once you've heard it (and from then on, even if the news is long forgotten). */
export function leadKnown(w: WorldState, l: Lead): boolean {
  if (l.known) return true;
  if (w.news.find((n) => n.id === l.news)?.heard) l.known = true;
  return !!l.known;
}

export const openLeads = (w: WorldState) => (w.leads ?? []).filter((l) => !l.done);

export function leadHint(w: WorldState, l: Lead): string {
  const k = KINDS.find((x) => x.kind === l.kind && x.loc === l.loc && (!x.from || x.from === l.town)) ?? KINDS.find((x) => x.kind === l.kind && x.loc === l.loc) ?? KINDS[0];
  return k.hint.replace('{place}', w.locations[l.loc]?.name ?? 'the wilds');
}

/** You found it, or killed it. */
export function closeLead(w: WorldState, id: number): string[] {
  const l = (w.leads ?? []).find((x) => x.id === id);
  if (!l || l.done) return [];
  l.done = true;
  const town = w.locations[l.town];
  if (l.kind === 'beast') {
    w.player.goods.pelt = (w.player.goods.pelt ?? 0) + 3;
    for (const r of residents(w, l.town)) remember(w, r, { weight: 10, text: 'you killed the Old Grey', id: `lead:${l.id}` });
    record(w, `You hunted down the Old Grey, the great wolf of the Whisperwood.`);
    news(w, l.town, `The Old Grey is dead! The traveller brought back its pelt. The shepherds of ${town?.name ?? 'the valley'} will sleep easier.`);
    return ['The Old Grey falls at last. Its pelt alone is worth a fortune. (+3 pelts)', `They'll hear of this in ${town?.name ?? 'the villages'}.`];
  }
  const gold = 25 + ((l.id * 7) % 20);
  w.player.gold += gold;
  record(w, `You followed a rumour into ${w.locations[l.loc]?.name ?? 'the wilds'}, and found what was hidden there.`);
  return [`So the stories were true. You dig out a rusted box: ${gold} gold inside,`];
}

export const leadRules: Rule[] = [
  {
    id: 'rumoured-lead',
    scope: 'world',
    cooldown: 14,
    chance: 0.3,
    when: ({ w }) => openLeads(w).length < 2,
    fire({ w, rng }) {
      const open = openLeads(w);
      const choices = KINDS.filter((k) => w.locations[k.loc] && (!k.from || w.locations[k.from]) && !open.some((l) => l.kind === k.kind && l.loc === k.loc));
      const k = rng.pick(choices);
      const town = k?.from ? w.locations[k.from] : rng.pick(villages(w));
      if (!k || !town) return;
      const text = rng.pick(k.texts)!.replace('{place}', w.locations[k.loc].name);
      const id = (w.flags.leadSeq = Number(w.flags.leadSeq ?? 0) + 1) as number;
      const nid = news(w, town.id, text);
      (w.leads ??= []).push({ id, kind: k.kind, loc: k.loc, town: town.id, news: nid, day: w.day });
      // Old rumours nobody chased go stale.
      w.leads = w.leads.filter((l) => !l.done || w.day - l.day < 60).filter((l) => l.done || w.day - l.day < 80);
    },
  },
];
