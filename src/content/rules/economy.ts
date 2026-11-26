import type { Rule } from '../../engine/rules.ts';
import { growth, seasonOf } from './calendar.ts';
import { clamp, hasTrait, is, kill, news, residents, tag, valley, villages } from '../../engine/world.ts';

export const economyRules: Rule[] = [
  {
    id: 'harvest',
    scope: 'location',
    when: ({ loc }) => loc!.kind === 'village',
    fire({ w, loc }) {
      const l = loc!;
      const cold = seasonOf(w.day) === 'winter' ? 0.3 : 0;
      const eaters = residents(w, l.id).length * 0.42 + 1 + cold; // everyone in town eats
      const grown = l.production * (0.6 + l.safety / 250) * growth(w); // fear keeps people out of the fields
      l.food = clamp(l.food + grown - eaters);
      // Prosperity follows full stores and safe roads — slowly, both ways: a bad winter dents it,
      // a few good seasons mend it.
      const target = clamp(l.food * 0.6 + l.safety * 0.6 - 10);
      l.prosperity = clamp(l.prosperity + (target - l.prosperity) * 0.03);
    },
  },
  {
    // Trade evens out the villages — but only while the peddler lives and the roads are passable.
    id: 'trade',
    scope: 'world',
    when: ({ w }) => w.threats.bandits < 60,
    fire({ w }) {
      // A peddler moves goods briskly; without one, carters still haul what they can — if the roads allow.
      const c = Object.values(w.npcs).find((n) => hasTrait(n, 'traveller'));
      const peddler = !!c && c.alive && !is(c, 'bandit') && w.threats.bandits < 50;
      const amount = peddler ? 2.5 : 1.2;
      const byFood = [...valley(w)].sort((a, b) => a.food - b.food);
      const poor = byFood[0];
      const rich = byFood[byFood.length - 1];
      if (rich.food - poor.food > 10) {
        rich.food -= amount;
        poor.food += amount;
        rich.prosperity = clamp(rich.prosperity + 0.2);
        poor.prosperity = clamp(poor.prosperity + 0.2);
      }
    },
  },
  {
    id: 'peddler-travel',
    scope: 'npc',
    cooldown: 4,
    when: ({ npc }) => hasTrait(npc!, 'traveller') && !is(npc!, 'bandit'),
    fire({ w, rng, npc }) {
      const n = npc!;
      const dest = valley(w).find((v) => v.id !== n.location) ?? w.locations[n.home];
      const ambush = w.threats.bandits / 250;
      if (rng.chance(ambush)) {
        if (w.threats.bandits > 50 && rng.chance(0.3)) {
          kill(w, n, 'killed by bandits on the road');
          news(w, dest.id, `${n.name}'s cart was found burned on the road. Of ${n.name}, only blood.`);
          return;
        }
        tag(n, 'injured');
        n.mood = clamp(n.mood - 20);
        w.threats.bandits = clamp(w.threats.bandits + 2);
        news(w, dest.id, `${n.name} limped into ${dest.name}, robbed blind by bandits on the road.`);
      } else {
        dest.prosperity = clamp(dest.prosperity + 2);
      }
      n.location = dest.id;
    },
  },
  {
    id: 'flock-recover',
    scope: 'location',
    when: ({ w, loc }) => typeof w.flags[`flockLost:${loc!.id}`] === 'number' && w.day - (w.flags[`flockLost:${loc!.id}`] as number) >= 30,
    fire({ w, loc }) {
      // Every flock lost is restocked in time (not just the last one).
      const lost = Number(w.flags[`flocksLost:${loc!.id}`] ?? 1);
      loc!.production += 2 * lost;
      delete w.flags[`flockLost:${loc!.id}`];
      delete w.flags[`flocksLost:${loc!.id}`];
      news(w, loc!.id, `New lambs graze the fields of ${loc!.name} again.`);
    },
  },
  {
    id: 'festival',
    scope: 'location',
    cooldown: 40,
    chance: 0.08,
    when: ({ loc }) => loc!.kind === 'village' && loc!.food > 75 && loc!.prosperity > 60,
    fire({ w, loc }) {
      const rs = residents(w, loc!.id);
      w.flags[`feast:${loc!.id}`] = w.day;
      for (const r of rs) r.mood = clamp(r.mood + 15);
      const fans = rs.filter((r) => r.opinion >= 30);
      news(
        w,
        loc!.id,
        fans.length >= 2
          ? `${loc!.name} held a harvest feast. ${fans[0].name} raised a cup to you, and the whole hall cheered.`
          : `${loc!.name} held a harvest feast that went on till dawn.`,
      );
    },
  },
];
