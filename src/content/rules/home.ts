// Your house, while you're away: the garden grows, and a fat stash draws thieves (unless the door has a
// good lock, or there's a hound on the hearth).

import type { Rule } from '../../engine/rules.ts';
import { news } from '../../engine/world.ts';

const has = (flags: Record<string, unknown>, loc: string, thing: string) => String(flags[`furnish:${loc}`] ?? '').split(',').includes(thing);

export const homeRules: Rule[] = [
  {
    // Where your days go — for the chronicle's reckoning of what kind of life it was.
    id: 'days-spent',
    scope: 'world',
    fire({ w }) {
      const k = `days:${w.player.location}`;
      w.flags[k] = Number(w.flags[k] ?? 0) + 1;
    },
  },
  {
    id: 'garden-grows',
    scope: 'location',
    when: ({ w, loc }) => w.flags[`house:${loc!.id}`] === 'n' && has(w.flags, loc!.id, 'garden'),
    fire({ w, loc }) {
      const s = ((w.player.stash ??= {})[loc!.id] ??= { gold: 0, items: [] });
      s.food = Math.min(12, (s.food ?? 0) + 0.5);
    },
  },
  {
    id: 'house-burgled',
    scope: 'location',
    cooldown: 20,
    chance: ({ w, loc }) => 0.04 * (has(w.flags, loc!.id, 'lock') ? 0.35 : 1) * (has(w.flags, loc!.id, 'hound') ? 0.35 : 1),
    when: ({ w, loc }) => {
      const s = w.player.stash?.[loc!.id];
      if (w.flags[`house:${loc!.id}`] !== 'n' || !s || w.player.location === loc!.id) return false;
      return s.gold + s.items.reduce((a, it) => a + it.value, 0) >= 60;
    },
    fire({ w, rng, loc }) {
      const s = w.player.stash![loc!.id];
      const gold = Math.round(s.gold * (0.3 + rng.next() * 0.3));
      s.gold -= gold;
      const item = s.items.length && rng.chance(0.5) ? s.items.splice(rng.int(0, s.items.length - 1), 1)[0] : undefined;
      w.flags[`patrol:${loc!.id}`] = w.day + 10;
      news(w, loc!.id, `Someone broke into the traveller's house while they were away${gold ? ` and took ${gold} gold` : ''}${item ? `${gold ? ' and' : ' and took'} ${item.name}` : ''}. The captain's asking questions.`);
    },
  },
];
