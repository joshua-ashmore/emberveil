// Rumours worth chasing. Now and then the talk in a village is of something out in the wilds: a buried
// strongbox, a lost cart, a great beast. Hear it (from anyone who's heard it) and it goes in your journal;
// go and look, and it's really there.

import type { Rule } from '../engine/rules.ts';
import type { Lead, WorldState } from '../engine/types.ts';
import { hasTrait, kill, news, record, remember, residents, tag, untag, villages } from '../engine/world.ts';
import { makeNpc } from './names.ts';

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
    kind: 'cache',
    loc: 'hollow',
    texts: ["Smugglers used to run brandy through the ravine at {place}, before the bandits came. They say there's a cache down there nobody's found."],
    hint: "search {place} for the smugglers' cache",
  },
  {
    kind: 'lost',
    loc: 'whisperwood',
    texts: ['{who} went into {place} {why} and hasn\'t come back. {kin} is beside themself.'],
    hint: 'find {who} in {place} and bring them home',
  },
  {
    kind: 'hermit',
    loc: 'stones',
    texts: ["There's an old hermit living rough among {place} — {who}. Knew the old ways, once. Might teach them to someone who asked nicely."],
    hint: 'seek out {who}, the hermit, at {place}',
  },
  {
    kind: 'hermit',
    loc: 'pass',
    texts: ['A hermit has a hut in the rocks above {place} — {who}, an old soldier, they say. Folk who climb up to see them come back changed.'],
    hint: 'climb to {who}\'s hut above {place}',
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
  if (l.kind === 'deserter') return `find ${w.npcs[l.npc!]?.name ?? 'the deserter'}, the deserter, in the Whisperwood — and decide what to do`;
  const k = KINDS.find((x) => x.kind === l.kind && x.loc === l.loc && (!x.from || x.from === l.town)) ?? KINDS.find((x) => x.kind === l.kind && x.loc === l.loc) ?? KINDS[0];
  return k.hint.replace('{place}', w.locations[l.loc]?.name ?? 'the wilds').replace('{who}', (l.npc && w.npcs[l.npc]?.name) || 'them');
}

/** The lead about this person, if any is open. */
export const leadFor = (w: WorldState, npc: string) => openLeads(w).find((l) => l.npc === npc);

/** You found it, or killed it. */
export function closeLead(w: WorldState, id: number): string[] {
  const l = (w.leads ?? []).find((x) => x.id === id);
  if (!l || l.done) return [];
  l.done = true;
  const town = w.locations[l.town];
  if (l.kind === 'lost') {
    const n = w.npcs[l.npc!];
    if (!n?.alive) return [];
    untag(n, 'lost');
    n.location = n.home;
    const place = w.locations[n.home]?.name ?? 'home';
    for (const k of n.kin.map((id) => w.npcs[id]).filter((x) => x?.alive)) remember(w, k, { weight: 25, text: `you found ${n.name} in the woods and brought them home`, id: `lost:${n.id}` });
    for (const r of residents(w, n.home)) remember(w, r, { weight: 6, text: `you brought ${n.name} home safe`, id: `lost:${n.id}` });
    remember(w, n, { weight: 30, text: 'you found me when I was lost', id: `lost:${n.id}` });
    record(w, `You found ${n.name} lost in ${w.locations[l.loc]?.name ?? 'the wilds'} and brought them home to ${place}.`);
    news(w, n.home, `${n.name} is home! The traveller found them in ${w.locations[l.loc]?.name ?? 'the woods'}, cold and hungry but whole.`);
    return [`"Is it — you've come for me?" ${n.name} clings to you. You lead them back to ${place}.`];
  }
  if (l.kind === 'hermit') return [];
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
    // Nobody went looking: after a fortnight, the lost find their own way home — or don't.
    id: 'lost-alone',
    scope: 'world',
    when: ({ w }) => openLeads(w).some((l) => l.kind === 'lost' && w.day - l.day >= 14),
    fire({ w, rng }) {
      for (const l of openLeads(w).filter((x) => x.kind === 'lost' && w.day - x.day >= 14)) {
        l.done = true;
        const n = w.npcs[l.npc!];
        if (!n?.alive) continue;
        untag(n, 'lost');
        if (rng.chance(0.55)) {
          n.location = n.home;
          tag(n, 'sick');
          n.sickSince = w.day;
          news(w, n.home, `${n.name} stumbled home out of the woods after two weeks, half-starved and feverish.`);
        } else {
          n.location = n.home;
          kill(w, n, 'lost in the Whisperwood');
          news(w, n.home, `They found ${n.name} in the Whisperwood at last. Too late.`);
        }
      }
    },
  },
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
      let text = rng.pick(k.texts)!.replace('{place}', w.locations[k.loc].name);
      let npc: string | undefined;
      if (k.kind === 'lost') {
        // A child after a stray lamb, or an old one after mushrooms.
        const who = rng.pick(residents(w, town.id).filter((n) => (hasTrait(n, 'child') && n.age >= 6) || n.age >= 62));
        if (!who) return;
        const kin = who.kin.map((id) => w.npcs[id]).find((x) => x?.alive && x.location === town.id);
        npc = who.id;
        tag(who, 'lost');
        who.location = k.loc;
        text = text.replace('{who}', who.name).replace('{why}', hasTrait(who, 'child') ? 'after a stray lamb' : 'for mushrooms').replace('{kin}', kin?.name ?? 'Everyone');
      }
      if (k.kind === 'hermit') {
        const h = makeNpc(w, rng, { role: 'hermit', home: k.loc, age: rng.int(60, 78), traits: ['kind'] });
        h.name = `Old ${h.name}`;
        npc = h.id;
        text = text.replace('{who}', h.name);
      }
      const id = (w.flags.leadSeq = Number(w.flags.leadSeq ?? 0) + 1) as number;
      const nid = news(w, town.id, text);
      (w.leads ??= []).push({ id, kind: k.kind, loc: k.loc, town: town.id, news: nid, day: w.day, npc });
      // Old rumours nobody chased go stale.
      w.leads = w.leads.filter((l) => !l.done || w.day - l.day < 60).filter((l) => l.done || w.day - l.day < 80);
    },
  },
];
