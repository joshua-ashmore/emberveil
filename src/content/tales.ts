// Tales. What you do doesn't stay where you did it. Once a deed is the talk of one village — enough people
// there remember it strongly — it travels: carters, pedlars and cousins carry it over the hills, and a week
// on they're telling it in the next village too, a little fainter and a little taller with each telling.
// So a hero is greeted warmly in a village they've never set foot in, and a murderer finds doors shut.

import type { Rule } from '../engine/rules.ts';
import type { Memory } from '../engine/types.ts';
import { remember, residents, villages } from '../engine/world.ts';

/** The strongest deed a village is talking about, if enough of them remember it. */
function talkOfTheTown(w: Parameters<Rule['fire']>[0]['w'], loc: string): { m: Memory; teller: string } | undefined {
  const folk = residents(w, loc);
  const count = new Map<string, { m: Memory; n: number; teller: string }>();
  for (const r of folk) {
    for (const m of r.memories) {
      if (Math.abs(m.weight) < 15 || m.id.startsWith('tale:')) continue;
      const c = count.get(m.id) ?? { m, n: 0, teller: r.id };
      c.n++;
      if (Math.abs(m.weight) > Math.abs(c.m.weight)) c.m = m;
      count.set(m.id, c);
    }
  }
  const best = [...count.values()].filter((c) => c.n >= 3).sort((a, b) => Math.abs(b.m.weight) * b.n - Math.abs(a.m.weight) * a.n)[0];
  return best && { m: best.m, teller: best.teller };
}

export const taleRules: Rule[] = [
  {
    id: 'tales-travel',
    scope: 'world',
    cooldown: 7,
    fire({ w, rng }) {
      const vs = villages(w);
      for (const from of vs) {
        const tale = talkOfTheTown(w, from.id);
        if (!tale) continue;
        for (const to of vs) {
          if (to.id === from.id) continue;
          for (const r of residents(w, to.id)) {
            if (r.memories.some((m) => m.id === tale.m.id || m.id === `tale:${tale.m.id}`) || !rng.chance(0.6)) continue;
            const grows = tale.m.weight > 0 ? ' — and it grows with every telling' : ' — or worse, depending who tells it';
            remember(w, r, { weight: Math.round(tale.m.weight * 0.35), text: `${tale.m.text}${grows}`, id: `tale:${tale.m.id}`, source: tale.teller });
          }
        }
      }
    },
  },
];
