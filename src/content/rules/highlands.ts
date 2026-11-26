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
      // Bolder by the week — but it slows as it nears its full size and hunger.
      const d = w.threats.drake ?? 0;
      w.threats.drake = clamp(d + 0.5 * (1 - d / 105));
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
      w.threats.drake = clamp((w.threats.drake ?? 0) - 1); // fed, it lies up a while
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
    // Left alone long enough, the drake goes further afield: over the pass, to the valley's flocks.
    id: 'drake-over-the-pass',
    scope: 'world',
    cooldown: 12,
    chance: 0.25,
    when: ({ w }) => !!w.locations.highmoor && !w.flags.drakeSlain && (w.threats.drake ?? 0) >= 65,
    fire({ w, rng }) {
      const target = rng.pick(['millbrook', 'ashford'].filter((id) => w.locations[id]))!;
      const l = w.locations[target];
      l.food = clamp(l.food - rng.int(4, 9));
      l.safety = clamp(l.safety - 5);
      news(w, target, `A drake came over the hills from the Greyfells in the night and took sheep from the ${target === 'ashford' ? 'high fields' : 'water meadows'}. They say it's Highmoor's drake, grown bold.`);
    },
  },
  {
    // Brigands drift back onto a road nobody walks with a sword.
    id: 'pass-brigands',
    scope: 'world',
    when: ({ w }) => !!w.locations.pass,
    fire({ w }) {
      // Brigands drift in — slower as the road gets crowded with them; past a point, fat on tolls, some drift
      // off again. With the Hollow strong there are more of them to come.
      const p = w.threats.pass ?? 0;
      w.threats.pass = clamp(p + (w.threats.bandits > 50 ? 0.5 : 0.25) * (1 - p / 85) - (p >= 40 ? 0.15 : 0));
      if ((w.threats.pass ?? 0) > 30) delete w.flags.passCleared;
      const h = w.locations.highmoor;
      if (!h) return;
      // The road is Highmoor's lifeline: ore out, grain in. Millbrook's market does well from it too.
      const mb = w.locations.millbrook;
      if ((w.threats.pass ?? 0) < 50) {
        h.food = clamp(h.food + 0.4);
        h.prosperity = clamp(h.prosperity + 0.05);
        if (mb && mb.food > 40) mb.food = clamp(mb.food - 0.2);
        if (mb) mb.prosperity = clamp(mb.prosperity + 0.04);
      } else h.prosperity = clamp(h.prosperity - 0.1);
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
