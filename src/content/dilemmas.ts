// Choices with no right answer. Each sets two things you care about against each other, and the world
// remembers which way you went.
//
//   The ore price   Highmoor's miners want more for their iron; Millbrook won't pay. Back one town, or —
//                   if both trust you — carry terms between them. Leave it, and the carts stop.
//   The toll        On the pass, the brigands will let the road be for gold. Cheaper than a fight, and
//                   no one dies. But they'll be back for more, and Highmoor may hear you paid them.
//   The deserter    A Millbrook guard has run from their post and is hiding in the Whisperwood. Turn them
//                   in, keep their secret, or talk them into going back on their own.

import type { Rule } from '../engine/rules.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { clamp, news, record, remember, reputation, residents, tag, untag } from '../engine/world.ts';
import { leadFor } from './leads.ts';

export interface DilemmaChoice {
  key: string; // 'dl:...'
  label: string;
  enabled: boolean;
}

const elderOf = (w: WorldState, loc: string) => residents(w, loc).find((n) => n.role === 'elder');

/** What this person could ask you to decide, right now. */
export function dilemmaChoices(w: WorldState, npc: NPC): DilemmaChoice[] {
  const out: DilemmaChoice[] = [];
  // The ore price: either town's elder will hear you out.
  if (w.flags.oreDispute && npc.role === 'elder' && (npc.home === 'highmoor' || npc.home === 'millbrook') && npc.location === npc.home) {
    const trusted = reputation(w, 'highmoor') >= 15 && reputation(w, 'millbrook') >= 15;
    out.push(
      { key: 'dl:ore-highmoor', label: '"The miners do the dying down there. Pay them what the iron\'s worth."', enabled: true },
      { key: 'dl:ore-millbrook', label: '"Millbrook can\'t pay more than the iron fetches. Highmoor will have to live with it."', enabled: true },
      { key: 'dl:ore-broker', label: `"Let me carry terms between you — a fair price, both ways." ${trusted ? '' : '(both towns must think well of you)'}`, enabled: trusted },
    );
  }
  // The deserter, found.
  if (npc.status.includes('deserter') && npc.location === 'whisperwood') {
    out.push(
      { key: 'dl:desert-turn', label: `"You'll come back with me, ${npc.name}, and face Captain Hale."`, enabled: true },
      { key: 'dl:desert-keep', label: '"Go. I never saw you. Try Thornwick — no one asks questions there."', enabled: true },
      { key: 'dl:desert-persuade', label: '"Running won\'t fix it. Go back yourself — it\'ll go easier if you do."', enabled: npc.opinion >= 0 },
    );
  }
  return out;
}

export function resolveDilemma(w: WorldState, npc: NPC, choice: string): string[] {
  const hm = w.locations.highmoor;
  const mb = w.locations.millbrook;
  const all = (loc: string, weight: number, text: string, id: string) => {
    for (const r of residents(w, loc)) remember(w, r, { weight, text, id });
  };
  switch (choice) {
    case 'ore-highmoor':
      delete w.flags.oreDispute;
      w.flags.oreDeal = 'highmoor';
      all('highmoor', 10, 'you stood up for Highmoor over the ore price', 'ore');
      all('millbrook', -6, 'you sided with Highmoor over the ore price', 'ore');
      if (hm) hm.prosperity = clamp(hm.prosperity + 10);
      record(w, 'You stood up for Highmoor\'s miners in the dispute over the price of iron.');
      news(w, 'millbrook', 'The ore price is settled — Highmoor\'s way. Osric grumbles that a good blade will cost more now.');
      news(w, 'highmoor', 'The valley will pay a fair price for our iron at last. The traveller argued our case.');
      return ['It is settled Highmoor\'s way. The miners will remember who spoke for them; Millbrook\'s smiths will remember too.'];
    case 'ore-millbrook':
      delete w.flags.oreDispute;
      w.flags.oreDeal = 'millbrook';
      all('millbrook', 8, 'you saw sense over the ore price', 'ore');
      all('highmoor', -10, 'you sold Highmoor\'s miners short over the ore price', 'ore');
      if (hm) (hm.prosperity = clamp(hm.prosperity - 8), (hm.food = clamp(hm.food - 6)));
      if (mb) mb.prosperity = clamp(mb.prosperity + 6);
      record(w, 'You sided with Millbrook in the dispute over the price of Highmoor iron.');
      news(w, 'highmoor', 'The ore price stays where it was. The miners spit when the traveller\'s name comes up.');
      return ['Millbrook keeps its price. Aldous is pleased. Up in Highmoor, they will go a little hungrier this winter, and they\'ll know whose doing it was.'];
    case 'ore-broker':
      delete w.flags.oreDispute;
      w.flags.oreDeal = 'fair';
      all('highmoor', 6, 'you brokered a fair price for our iron', 'ore');
      all('millbrook', 6, 'you brokered a fair price for Highmoor iron', 'ore');
      if (hm) hm.prosperity = clamp(hm.prosperity + 5);
      if (mb) mb.prosperity = clamp(mb.prosperity + 3);
      record(w, 'You carried terms between Highmoor and Millbrook until both agreed a fair price for iron.');
      news(w, 'millbrook', 'A fair price for Highmoor iron, agreed at last — the traveller walked the pass three times to broker it.');
      return ['Three trips over the pass, two elders, one price. Neither got all they wanted. Both shake your hand.'];
    case 'desert-turn': {
      untag(npc, 'deserter');
      npc.location = npc.home;
      closeLeadFor(w, npc);
      const captain = residents(w, npc.home).find((n) => n.role === 'captain');
      if (captain) remember(w, captain, { weight: 10, text: `you brought ${npc.name} back to face me`, id: `desert:${npc.id}` });
      remember(w, npc, { weight: -30, text: 'you dragged me back to Hale in chains', id: `desert:${npc.id}` });
      const sp = npc.spouse ? w.npcs[npc.spouse] : undefined;
      if (sp?.alive) remember(w, sp, { weight: -15, text: `you turned ${npc.name} in`, id: `desert:${npc.id}` });
      tag(npc, 'injured');
      record(w, `You brought ${npc.name} back to Millbrook to answer for deserting.`);
      news(w, npc.home, `${npc.name} was brought back by the traveller and flogged in the square for deserting. Captain Hale says the watch is the watch.`);
      return [`${npc.name} doesn't fight. They walk ahead of you all the way to Millbrook and don't say a word.`];
    }
    case 'desert-keep': {
      untag(npc, 'deserter');
      closeLeadFor(w, npc);
      const to = w.locations.thornwick ? 'thornwick' : npc.home;
      npc.home = to;
      npc.location = to;
      delete w.homes[npc.id];
      npc.role = 'labourer';
      remember(w, npc, { weight: 25, text: 'you let me go when you could have turned me in', id: `desert:${npc.id}` });
      w.flags[`secret:${npc.id}`] = w.day; // Hale may yet find out
      return [`${npc.name} grips your hand. "I owe you. I won't forget it." By morning they're gone toward ${w.locations[to]?.name ?? 'the west'}.`];
    }
    case 'desert-persuade': {
      untag(npc, 'deserter');
      npc.location = npc.home;
      closeLeadFor(w, npc);
      remember(w, npc, { weight: 15, text: 'you talked me into going back, and you were right', id: `desert:${npc.id}` });
      const captain = residents(w, npc.home).find((n) => n.role === 'captain');
      if (captain) remember(w, captain, { weight: 5, text: `${npc.name} came back of their own accord, on your word`, id: `desert:${npc.id}` });
      record(w, `You talked ${npc.name} into going back to the watch of their own accord.`);
      news(w, npc.home, `${npc.name} walked back into the guardhouse and owned up. Hale docked their pay and gave them the night watch for a month — no more.`);
      return [`${npc.name} is quiet a long time. "…You're right. I'll go back." They do.`];
    }
  }
  return [];
}

function closeLeadFor(w: WorldState, npc: NPC) {
  const l = leadFor(w, npc.id);
  if (l) l.done = true;
}

/** The parley on the pass: gold for a quiet road. */
export function payToll(w: WorldState): string[] {
  const p = w.player;
  const toll = 25 + Math.round((w.threats.pass ?? 0) / 2);
  if (p.gold < toll) return [`"${toll} gold, or we do this the other way." You don't have it.`];
  p.gold -= toll;
  w.threats.pass = 5;
  w.flags.tollPaid = w.day;
  w.flags.tolls = Number(w.flags.tolls ?? 0) + 1;
  p.outlaw = (p.outlaw ?? 0) + 4;
  record(w, `You paid the brigands of the Greyfell Pass ${toll} gold to let the road be.`);
  return [`You count out ${toll} gold. The brigands' leader bites a coin, grins, and waves the others back into the rocks. "Road's yours. For now."`];
}

export const dilemmaRules: Rule[] = [
  {
    id: 'ore-dispute',
    scope: 'world',
    cooldown: 80,
    chance: 0.04,
    when: ({ w }) => !!w.locations.highmoor && !w.flags.oreDispute && !w.flags.oreDeal && (w.threats.pass ?? 0) < 50 && w.day > 15,
    fire({ w }) {
      w.flags.oreDispute = w.day;
      news(w, 'highmoor', 'The miners say they\'ll not send another cart of iron down the pass at Millbrook\'s price. The headman\'s gone to argue it.');
      news(w, 'millbrook', 'Highmoor wants more for its iron. Reeve Aldous says they can whistle for it. Osric is worried.');
    },
  },
  {
    // Nobody settles it: the carts stop for a while, and both towns are poorer.
    id: 'ore-dispute-sours',
    scope: 'world',
    when: ({ w }) => typeof w.flags.oreDispute === 'number' && w.day - (w.flags.oreDispute as number) > 25,
    fire({ w }) {
      delete w.flags.oreDispute;
      w.flags.oreStopped = w.day + 25;
      for (const id of ['highmoor', 'millbrook']) if (w.locations[id]) w.locations[id].prosperity = clamp(w.locations[id].prosperity - 6);
      news(w, 'millbrook', 'No iron from Highmoor this month — the price quarrel went nowhere. The forge is half cold.');
    },
  },
  {
    // Paid brigands come back for more, and word of a bribe travels.
    id: 'toll-due',
    scope: 'world',
    when: ({ w }) => typeof w.flags.tollPaid === 'number' && w.day - (w.flags.tollPaid as number) >= 30,
    fire({ w, rng }) {
      delete w.flags.tollPaid;
      w.threats.pass = clamp((w.threats.pass ?? 0) + 25);
      news(w, 'highmoor', 'The brigands are back on the pass, bolder than ever — and asking for "the traveller\'s usual".');
      if (rng.chance(0.5)) {
        const elder = elderOf(w, 'highmoor');
        if (elder) remember(w, elder, { weight: -10, text: 'you paid off the brigands instead of driving them out', id: 'toll' });
      }
    },
  },
  {
    id: 'deserter',
    scope: 'world',
    cooldown: 120,
    chance: 0.03,
    when: ({ w }) => w.day > 20 && !(w.leads ?? []).some((l) => !l.done && l.kind === 'deserter'),
    fire({ w, rng }) {
      const guard = rng.pick(residents(w, 'millbrook').filter((n) => n.role === 'guard' && !n.status.includes('companion')));
      if (!guard) return;
      tag(guard, 'deserter');
      guard.location = 'whisperwood';
      const id = (w.flags.leadSeq = Number(w.flags.leadSeq ?? 0) + 1) as number;
      const nid = news(w, 'millbrook', `${guard.name} has deserted the watch. Captain Hale has sworn to see them flogged. Someone saw them heading for the Whisperwood.`);
      (w.leads ??= []).push({ id, kind: 'deserter', loc: 'whisperwood', town: 'millbrook', news: nid, day: w.day, npc: guard.id });
    },
  },
  {
    // A deserter you let go: Hale may hear of it.
    id: 'secret-out',
    scope: 'npc',
    chance: 0.02,
    when: ({ w, npc }) => typeof w.flags[`secret:${npc!.id}`] === 'number',
    fire({ w, npc }) {
      delete w.flags[`secret:${npc!.id}`];
      const hale = residents(w, 'millbrook').find((n) => n.role === 'captain');
      if (hale) remember(w, hale, { weight: -15, text: `you let ${npc!.name} go when they deserted`, id: `secret:${npc!.id}` });
      news(w, 'millbrook', `Word reached Captain Hale that ${npc!.name} is living in ${w.locations[npc!.home]?.name ?? 'the west'} — and that the traveller knew all along.`);
    },
  },
];
