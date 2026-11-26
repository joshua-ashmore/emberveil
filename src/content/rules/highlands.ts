// The Greyfells: the drake grows bolder and hungrier, brigands gather on the pass if no one clears them,
// and Highmoor lives or dies by its flocks and the road to the valley.

import type { Rule } from '../../engine/rules.ts';
import { clamp, kill, news, residents } from '../../engine/world.ts';

export const highlandRules: Rule[] = [
  {
    id: 'drake-grows',
    scope: 'world',
    when: ({ w }) => !!w.locations.highmoor && !w.flags.drakeSlain,
    fire({ w }) {
      w.threats.drake = clamp((w.threats.drake ?? 0) + 0.35);
    },
  },
  {
    id: 'drake-strikes',
    scope: 'world',
    cooldown: 3,
    chance: ({ w }) => (w.threats.drake ?? 0) / 350,
    when: ({ w }) => !!w.locations.highmoor && !w.flags.drakeSlain,
    fire({ w, rng }) {
      const h = w.locations.highmoor;
      h.food = clamp(h.food - rng.int(5, 12));
      h.safety = clamp(h.safety - 6);
      const victims = residents(w, 'highmoor').filter((n) => !n.traits.includes('child'));
      if ((w.threats.drake ?? 0) > 65 && victims.length > 3 && rng.chance(0.25)) {
        const v = rng.pick(victims)!;
        kill(w, v, 'burned by the drake');
        news(w, 'highmoor', `The drake came down in the night. ${v.name} was caught on the high path, and burned.`);
      } else news(w, 'highmoor', rng.pick(['The drake took sheep off the high pasture again.', 'Fire on the hillside at dusk — the drake, hunting. Two ewes gone.', 'A shadow crossed the sun at noon, and the flock scattered into the scree.'])!);
    },
  },
  {
    // Brigands drift back onto a road nobody walks with a sword.
    id: 'pass-brigands',
    scope: 'world',
    when: ({ w }) => !!w.locations.pass,
    fire({ w }) {
      w.threats.pass = clamp((w.threats.pass ?? 0) + (w.threats.bandits > 50 ? 0.5 : 0.25));
      if ((w.threats.pass ?? 0) > 30) delete w.flags.passCleared;
      const h = w.locations.highmoor;
      if (!h) return;
      // The road is Highmoor's lifeline: ore out, grain in.
      if ((w.threats.pass ?? 0) < 50) (h.food = clamp(h.food + 0.4), (h.prosperity = clamp(h.prosperity + 0.05)));
      else h.prosperity = clamp(h.prosperity - 0.1);
    },
  },
  {
    id: 'pass-closed',
    scope: 'world',
    cooldown: 25,
    when: ({ w }) => (w.threats.pass ?? 0) >= 60,
    fire({ w }) {
      news(w, 'highmoor', 'No carts over the pass this week. The brigands hold the road, and the grain sacks are getting light.');
      news(w, 'millbrook', 'A carter came back from the pass with an arrow in his shoulder. Nobody else is going.');
    },
  },
];
