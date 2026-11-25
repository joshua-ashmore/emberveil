import type { Rule } from '../../engine/rules.ts';
import { seasonOf } from './calendar.ts';
import { giveRequest, is, kill, living, news, tag, untag } from '../../engine/world.ts';

export const healthRules: Rule[] = [
  {
    id: 'fall-sick',
    scope: 'npc',
    cooldown: 40,
    chance: ({ w, npc }) => (0.002 + ((w.locations[npc!.home]?.food ?? 50) < 30 ? 0.007 : 0)) * (seasonOf(w.day) === 'winter' ? 1.5 : 1),
    when: ({ npc }) => !is(npc!, 'sick') && !is(npc!, 'bandit'),
    fire({ w, npc }) {
      const n = npc!;
      tag(n, 'sick');
      n.sickSince = w.day;
      // The local healer asks for help; with no healer at hand, the sick person asks themselves.
      const healer = living(w).find((h) => h.role === 'healer' && h !== n && !h.request && h.location === n.location);
      const asker = healer ?? (n.request ? undefined : n);
      if (asker) giveRequest(w, asker, 'herbs', 7, n.id);
      news(w, n.location, `${n.name} has taken a bad fever.`);
    },
  },
  {
    id: 'fever-death',
    scope: 'npc',
    chance: 0.06,
    when: ({ w, npc }) => is(npc!, 'sick') && w.day - (npc!.sickSince ?? w.day) >= 8,
    fire({ w, npc }) {
      kill(w, npc!, 'taken by fever');
      news(w, npc!.home, `${npc!.name} died of the fever.`);
    },
  },
  {
    id: 'fever-recover',
    scope: 'npc',
    // Food and a healer's care both help; most who are fed and tended pull through.
    chance: ({ w, npc }) => {
      const n = npc!;
      const fed = (w.locations[n.home]?.food ?? 50) > 50;
      const tended = living(w).some((h) => h.role === 'healer' && h !== n && h.location === n.location && !is(h, 'sick'));
      return 0.04 + (fed ? 0.04 : 0) + (tended ? 0.04 : 0);
    },
    when: ({ npc }) => is(npc!, 'sick'),
    fire({ w, npc }) {
      const n = npc!;
      untag(n, 'sick');
      for (const o of living(w)) if (o.request?.kind === 'herbs' && o.request.target === n.id) delete o.request;
      news(w, n.location, `${n.name} has pulled through the fever on their own.`);
    },
  },
  {
    id: 'injury-heal',
    scope: 'npc',
    chance: 0.08,
    when: ({ npc }) => is(npc!, 'injured'),
    fire({ npc }) {
      untag(npc!, 'injured');
    },
  },
];
