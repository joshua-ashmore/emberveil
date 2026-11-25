// Barks: the short things people say as you pass. Chosen from what's going on in their lives right now,
// so walking through town tells you how the town is doing without opening a single menu.

import type { Rng } from '../engine/rng.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { feudsOf, is, knownNews, otherSide, romanceOf, partnerIn } from '../engine/world.ts';
import { requests } from './requests.ts';
import { seasonOf } from './rules/calendar.ts';

export interface BarkContext {
  raid: boolean;
  funeral?: string; // name(s) of the dead being buried today
  wedding: boolean;
  night: boolean;
  doing?: string; // what they're up to right now
}

const ROLE: Record<string, string[]> = {
  smith: ['Mind the sparks!', 'Good steel takes time.'],
  innkeeper: ['Rooms upstairs!', 'Stew’s on.'],
  peddler: ['Fresh wares from the road!', 'Buttons! Needles! News!'],
  farmer: ['Weeds never sleep.', 'Rain or shine, the field wants tending.'],
  farmhand: ['Back’s killing me.', 'Nearly done here.'],
  priest: ['Blessings on you.', 'The chapel door is always open.'],
  captain: ['Keep your blade close.', 'Quiet night, so far.'],
  urchin: ['Spare a coin?', 'I know a secret…'],
  elder: ['Mind how you go.', 'In my day…'],
  healer: ['Wash your hands, traveller.', 'Feverwort, if you see any.'],
  fisher: ['They’re biting today.', 'Smell that? Smoked eel.'],
  hunter: ['Wolf sign by the old oak.', 'Quiet. I’m listening.'],
  weaver: ['Mind the loom!', 'Good wool this year.'],
  labourer: ['Back to it.', 'Long day.'],
  apprentice: ['The master says I’m slow.', 'I’ll have my own forge one day.'],
  child: ['Are you a knight?', 'Catch me!', 'What’s in the pack?'],
};

export function barkFor(w: WorldState, rng: Rng, npc: NPC, ctx: BarkContext): string {
  const opts: string[] = [];
  const add = (weight: number, ...lines: string[]) => {
    for (let i = 0; i < weight; i++) opts.push(...lines);
  };
  if (ctx.raid) return rng.pick(['Raiders! Bar the doors!', 'Help! They’re at the stores!', 'Bandits — get inside!'])!;
  if (ctx.funeral) return rng.pick([`Rest easy, ${ctx.funeral}.`, `Gone too soon.`, `I'll miss ${ctx.funeral}.`])!;
  if (ctx.wedding) add(4, 'To the happy couple!', 'A wedding! At last, some joy.', 'Dance with me!');
  const d = ctx.doing ?? '';
  if (d.includes('queueing')) add(4, 'Bread’s dearer every week.', 'Is there any left?', 'Don’t push!');
  else if (d.includes('market')) add(3, 'Two loaves, please.', 'Fresh eggs? Lovely.', 'What’s good today?');
  if (d.startsWith('eating')) add(3, 'Mm. Stew again.', 'Pass the salt.', 'Can’t talk — eating.');
  if (d.includes('breakfast')) add(2, 'Too early for this.', 'Morning. Barely.');
  if (d.includes('evening') || d.includes('gossip')) add(3, 'Another round!', 'Sit, sit — tell me everything.', 'You’ll never guess who…');
  if (d === 'playing') add(5, 'Catch me!', 'Are you a knight?', 'Tag! You’re it!');
  if (d.includes('fire')) add(2, 'My old bones like the warm.');

  const r = npc.request;
  if (r?.accepted && r.progress < requests[r.kind].goal) add(4, `Any luck? With the ${requests[r.kind].title.toLowerCase()}?`);
  if (r && r.progress >= requests[r.kind].goal) add(5, 'Well? Is it done?');
  if (is(npc, 'sick')) add(5, '*cough* …stay back.', 'Can’t… shake this fever.');
  if (is(npc, 'injured')) add(3, 'Ow. Mind the arm.');
  const rom = romanceOf(w, npc);
  if (rom) add(2, rom.stage === 'betrothed' ? `Day ${rom.weddingDay}! You'll come?` : `Have you seen ${partnerIn(w, rom, npc.id).name}?`);
  const feud = feudsOf(w, npc).sort((a, b) => b.heat - a.heat)[0];
  if (feud && feud.heat >= 30) add(3, `Don’t get me started on ${w.npcs[otherSide(feud, npc.id)].name}.`);
  const lost = Object.entries(npc.bonds).map(([id, b]) => ({ o: w.npcs[id], b })).find(({ o, b }) => o && !o.alive && b >= 40 && w.day - (o.diedOn ?? 0) < 20);
  if (lost) add(3, `I keep thinking about ${lost.o.name}.`);
  const home = w.locations[npc.home];
  if (home?.kind === 'village' && home.food < 25) add(3, 'Not a crust left in the house.', 'The children are hungry.');
  if (home?.kind === 'village' && home.safety < 40) add(2, 'Stay off the roads after dark.');

  if (npc.opinion >= 40) add(3, 'There’s our hero!', 'Good to see you, friend!');
  else if (npc.opinion >= 15) add(1, 'Morning!', 'Well met.');
  else if (npc.opinion <= -30) add(3, 'Hmph.', 'Keep walking.', 'You’ve some nerve.');

  const season = seasonOf(w.day);
  if (w.weather === 'storm') add(2, 'Get inside, you fool!');
  else if (w.weather === 'rain') add(1, 'Wet again.');
  else if (w.weather === 'snow') add(1, 'Cold enough to crack stones.');
  else if (w.weather === 'fog') add(1, 'Can’t see my own feet.');
  if (season === 'autumn') add(1, 'Harvest’s nearly in.');
  if (ctx.night) add(2, 'Late to be wandering.');
  add(1, ...(ROLE[npc.role] ?? ['…']));
  return rng.pick(opts) ?? '…';
}

/** What two people are murmuring about, when you hover over them. */
/**
 * What two people are murmuring about: `topic` for hover text, `line` for when you're close enough to
 * overhear, and the news id if it's a piece of news (so overhearing it counts as hearing it).
 */
export function chatterTopic(w: WorldState, rng: Rng, a: NPC, b: NPC): { topic: string; line: string; newsId?: number } {
  const mem = a.memories.filter((m) => Math.abs(m.weight) >= 6 && !m.source).sort((x, y) => Math.abs(y.weight) - Math.abs(x.weight))[0];
  if (mem && rng.chance(0.45)) {
    const tone = mem.weight > 0 ? 'I tell you,' : 'Mark my words,';
    return { topic: `about you — ${mem.text}`, line: `"${tone} that traveller — ${mem.text.replace(/^you /, 'they ').replace(/\byour\b/g, 'their')}."` };
  }
  // Prefer news the listener hasn't heard: that's what's worth saying.
  const fresh = knownNews(w, a, 15).filter((x) => !(b.knows ?? []).includes(x.id!));
  const n = rng.pick(fresh.length ? fresh : knownNews(w, a, 15));
  if (n) {
    const opener = rng.pick(['Did you hear?', 'They say', 'Word is,', 'I had it from the peddler:', 'Between you and me,'])!;
    return { topic: `about the news — ${n.text.charAt(0).toLowerCase()}${n.text.slice(1)}`, line: `"${opener} ${n.text.charAt(0).toLowerCase()}${n.text.slice(1)}"`, newsId: n.id };
  }
  const idle = rng.pick(['"…and then the goat ate the whole hat."', '"Rain tomorrow, my knee says."', '"Have you tried Marta\'s new ale?"', '"My back, my back."'])!;
  return { topic: 'about nothing much', line: idle };
}
