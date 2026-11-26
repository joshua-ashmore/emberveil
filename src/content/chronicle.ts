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
  const name = p.name ? (p.titles.at(-1) ? `${p.name}, ${p.titles.at(-1)}` : p.name) : p.titles.at(-1) ?? 'the Traveller';
  const life = lifeOf(w);
  const title = ended?.reason === 'sealed' ? 'The Chronicle of the One Who Sealed the Veil' : ended?.reason === 'burned' ? 'The Last Chronicle of the Valley' : `The Chronicle of ${name}, ${life.epithet}`;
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
  // Your trade: the rank you reached, and where.
  const work = w.chronicle.filter((c) => /^You (took work|were made|were put back|were let go|gave notice)/.test(c.text));
  if (p.career || work.length) {
    const c = p.career;
    const last = [...work].reverse().find((x) => /^You (were made|took work|were put back)/.test(x.text))?.text ?? '';
    const title = last.match(/(?:were made|put back to|, as) ([^.:]+?)(?: at |\.|:|$)/)?.[1];
    const now = c ? `${c.shifts} shift${c.shifts === 1 ? '' : 's'} in, you were ${title ?? 'in work'} in ${w.locations[c.loc].name}${w.npcs[c.employer] ? `, working for ${w.npcs[c.employer].name}` : ''}.` : 'By the end you had no trade.';
    sections.push({ heading: 'Your trade', lines: [now] });
  }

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
  if (ended) sections.push({ heading: 'Afterwards', lines: life.after });
  return { title, sections };
}

/** The chronicle as plain text, to save or print. */
export function chronicleText(c: Chronicle): string {
  return [c.title.toUpperCase(), '', ...c.sections.flatMap((s) => [...(s.heading ? [s.heading, '-'.repeat(s.heading.length)] : []), ...s.lines, ''])].join('\n');
}

export type Life = 'outlaw' | 'hero' | 'householder' | 'highlander' | 'peacemaker' | 'worker' | 'wanderer' | 'traveller';

/** What kind of life it was, read from what you actually did — and what it left behind. */
export function lifeOf(w: WorldState): { kind: Life; epithet: string; after: string[] } {
  const p = w.player;
  const days = (loc: string) => Number(w.flags[`days:${loc}`] ?? 0);
  const deeds = [w.flags.drakeSlain, w.flags.barrowCleared, w.flags.deepCleared, w.flags.veilSealed, w.flags.passCleared, (w.leads ?? []).some((l) => l.kind === 'beast' && l.done), w.threats.bandits <= 0].filter(Boolean).length;
  const houses = Object.keys(w.flags).filter((k) => k.startsWith('house:')).map((k) => k.slice(6));
  const furnished = houses.reduce((a, loc) => a + String(w.flags[`furnish:${loc}`] ?? '').split(',').filter(Boolean).length, 0);
  const shifts = Object.keys(w.flags).filter((k) => k.startsWith('shifts:')).reduce((a, k) => a + Number(w.flags[k]), 0);
  const peace = w.chronicle.filter((c) => /peace|brokered|carried terms|talked .* into going back|made it up/i.test(c.text)).length + (w.flags.oreDeal === 'fair' ? 1 : 0);
  const visited = (p.visited ?? []).length;
  const spouse = p.spouse ? w.npcs[p.spouse] : undefined;
  const home = p.home ? w.locations[p.home]?.name : undefined;
  const total = Math.max(1, w.day);
  const kind: Life =
    (p.outlaw ?? 0) >= 40 ? 'outlaw'
    : deeds >= 3 ? 'hero'
    : houses.length && (spouse || furnished >= 4) ? 'householder'
    : days('highmoor') >= 20 && days('highmoor') / total >= 0.3 ? 'highlander'
    : peace >= 2 ? 'peacemaker'
    : shifts >= 15 ? 'worker'
    : visited >= 9 && !houses.length ? 'wanderer'
    : 'traveller';
  const epithet = {
    outlaw: 'Outlaw of the Hollow', hero: 'Hero of the Valley', householder: `Householder of ${home ?? 'the Valley'}`,
    highlander: 'of Highmoor', peacemaker: 'the Peacemaker', worker: 'Who Worked for Their Bread', wanderer: 'the Wanderer', traveller: 'the Traveller',
  }[kind];
  const after: string[] = [];
  after.push({
    outlaw: 'They tell your story in the Hollow still, by the cookfires, a little bigger every year. In the villages, mothers use your name to frighten children.',
    hero: 'Your name went into the songs. Children in three towns played at being you, and argued over who got to.',
    householder: `You grew old in your own house${home ? ` in ${home}` : ''}, with a fire that was always lit and a door that was always open. That, in the end, was the thing you were proudest of.`,
    highlander: 'You were a valley-born stranger in Highmoor once. By the end they buried you under the cairns with their own, which they do for no outsider.',
    peacemaker: 'Feuds were rarer, after you. When two neighbours fell out, someone would always say: "What would the traveller have done?" — and they would sit down and talk.',
    worker: 'Nobody sang about you. But half the valley had eaten bread from fields you hoed, or swung a blade you helped forge. You never minded.',
    wanderer: 'You never settled. Every road in the valley knew your boots, and every inn kept a bed for you just in case.',
    traveller: 'You came as a stranger and went as one, more or less. But the valley was different for your passing through it.',
  }[kind]);
  if (spouse) after.push(spouse.alive ? `${spouse.name} was beside you to the end.` : `${spouse.name} went before you. You visited the grave every season.`);
  const bondedWith = Object.keys(w.flags).filter((k) => k.startsWith('thread:') && String(w.flags[k]).includes('"done"')).map((k) => w.npcs[k.slice(7)]).filter((n) => n && n.id !== p.spouse);
  if (bondedWith.length) after.push(`${list(bondedWith.map((n) => n.name))} never forgot what you did for them.`);
  for (const v of villages(w)) {
    after.push(`${v.name} ${v.prosperity > 60 ? 'prospered for a generation' : v.prosperity > 35 ? 'got by, as it always had' : 'struggled for years after'}${v.id === 'highmoor' ? (w.flags.drakeSlain ? ', its skies free of the drake' : ', still watching the sky') : ''}.`);
  }
  return { kind, epithet, after };
}

