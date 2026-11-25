// The chronicle: your story, written from what actually happened. Your deeds (recorded as you did them),
// the people who loved and hated you and why, the valley's weddings, births and graves, and how it ended.

import type { NPC, WorldState } from '../engine/types.ts';
import { living, villages } from '../engine/world.ts';
import { seasonOf } from './rules/calendar.ts';
import { veilWords } from './rules/veil.ts';

export interface Chronicle {
  title: string;
  sections: Array<{ heading?: string; lines: string[] }>;
}

const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function writeChronicle(w: WorldState): Chronicle {
  const p = w.player;
  const ended = w.ended;
  const name = p.titles.at(-1) ?? 'the Traveller';
  const title = ended?.reason === 'sealed' ? 'The Chronicle of the One Who Sealed the Veil' : ended?.reason === 'burned' ? 'The Last Chronicle of the Valley' : `The Chronicle of ${name}`;
  const years = Math.floor(w.day / 112);
  const span = years >= 1 ? `${years} year${years > 1 ? 's' : ''} and ${w.day % 112} days` : `${w.day} days`;
  const close =
    ended?.reason === 'sealed' ? 'the Emberveil was sealed, and the sky over the valley was clear again'
    : ended?.reason === 'burned' ? 'the Veil opened, and the valley burned'
    : ended?.reason === 'retired' ? 'you set down your pack for good'
    : `it is ${seasonOf(w.day)}, and the story is not over yet`;

  const sections: Chronicle['sections'] = [];
  sections.push({ lines: [`You came to Ashford in high summer with a battered knife, a pack and twenty gold. That was ${span} ago; and now ${close}.`] });

  if (w.chronicle.length) sections.push({ heading: 'What you did', lines: w.chronicle.map((c) => `Day ${c.day}. ${c.text}`) });
  if (p.titles.length) sections.push({ heading: 'What they called you', lines: [list(p.titles.map((t) => `“${t}”`)) + '.'] });
  if (p.home) sections.push({ lines: [`You made your home in ${w.locations[p.home].name}.`] });

  const met = p.met.map((id) => w.npcs[id]).filter(Boolean);
  const best = (n: NPC, sign: 1 | -1) => [...n.memories].filter((m) => Math.sign(m.weight) === sign).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0];
  const loved = met.filter((n) => n.opinion >= 25).sort((a, b) => b.opinion - a.opinion).slice(0, 4);
  const hated = met.filter((n) => n.opinion <= -20).sort((a, b) => a.opinion - b.opinion).slice(0, 3);
  const people: string[] = [];
  for (const n of loved) {
    const m = best(n, 1);
    people.push(`${n.name}${n.alive ? '' : ' (now dead)'} loved you${m ? `, for ${m.text.replace(/^you /, 'how you ')}` : ''}.`);
  }
  for (const n of hated) {
    const m = best(n, -1);
    people.push(`${n.name}${n.alive ? '' : ' (now dead)'} never forgave you${m ? ` — ${m.text}` : ''}.`);
  }
  if (people.length) sections.push({ heading: 'Those who remember you', lines: people });

  const valley: string[] = [];
  const weddings = w.news.filter((n) => / were married in /.test(n.text)).map((n) => n.text.split(' were married')[0]);
  if (weddings.length) valley.push(`There were weddings: ${list(weddings.slice(0, 5))}${weddings.length > 5 ? `, and ${weddings.length - 5} more` : ''}.`);
  const born = Object.values(w.npcs).filter((n) => n.born !== undefined && n.born > 0);
  if (born.length) valley.push(`Children were born: ${list(born.slice(0, 6).map((n) => n.name))}${born.length > 6 ? ` and ${born.length - 6} more` : ''}.`);
  const arrived = w.news.filter((n) => n.text.startsWith('A newcomer, ')).map((n) => n.text.slice(12).split(',')[0]);
  if (arrived.length) valley.push(`Newcomers settled: ${list(arrived.slice(0, 6))}.`);
  const graves = w.graves.map((g) => w.npcs[g.npc]);
  if (graves.length) {
    valley.push(`And there were graves. ${graves.slice(0, 10).map((n) => `${n.name}, ${n.causeOfDeath}`).join('; ')}${graves.length > 10 ? `; and ${graves.length - 10} others` : ''}.`);
  }
  if (valley.length) sections.push({ heading: 'The valley in those days', lines: valley });

  const state: string[] = [];
  state.push(w.threats.bandits <= 0 ? 'The Hollow stood empty.' : `The Hollow still held ${w.threats.bandits > 60 ? 'a small army of' : 'a band of'} outlaws.`);
  state.push(w.flags.barrowCleared ? 'The Old Barrow slept.' : 'The Old Barrow was restless still.');
  state.push(`The Emberveil was ${veilWords(w)}.`);
  for (const v of villages(w)) {
    const folk = living(w).filter((n) => n.home === v.id && n.location === v.id).length;
    state.push(`${v.name}: ${folk} souls, stores ${v.food > 60 ? 'full' : v.food > 30 ? 'adequate' : 'nearly empty'}.`);
  }
  sections.push({ heading: 'How things stood', lines: state });
  return { title, sections };
}

/** The chronicle as plain text, to save or print. */
export function chronicleText(c: Chronicle): string {
  return [c.title.toUpperCase(), '', ...c.sections.flatMap((s) => [...(s.heading ? [s.heading, '-'.repeat(s.heading.length)] : []), ...s.lines, ''])].join('\n');
}
