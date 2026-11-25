// Seasons and weather. 28-day seasons; the game opens in high summer. Weather persists for a few days at a
// time and is drawn from what the season allows. Other rules read seasonFactor()/weather to shape the world.

import type { Rule } from '../../engine/rules.ts';
import type { WorldState } from '../../engine/types.ts';
import { news, villages } from '../../engine/world.ts';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];
const SEASON_LENGTH = 28;
const START_OFFSET = SEASON_LENGTH + 10; // day 1 = summer, day 11

export const seasonOf = (day: number): Season => SEASONS[Math.floor((day - 1 + START_OFFSET) / SEASON_LENGTH) % 4];
export const dayOfSeason = (day: number) => ((day - 1 + START_OFFSET) % SEASON_LENGTH) + 1;

/** How well crops grow today. Autumn is the harvest; winter is lean. */
export function growth(w: WorldState): number {
  const season = { spring: 0.95, summer: 1.05, autumn: 1.25, winter: 0.8 }[seasonOf(w.day)];
  const weather = { clear: 1, rain: 1.1, storm: 0.75, snow: 0.9, fog: 1 }[w.weather as 'clear'] ?? 1;
  const scorched = (w.threats.veil ?? 0) >= 60 && !w.flags.veilSealed ? 0.85 : 1;
  return season * weather * scorched;
}

const WEATHER: Record<Season, Array<[string, number]>> = {
  spring: [['clear', 5], ['rain', 4], ['storm', 1], ['fog', 2]],
  summer: [['clear', 8], ['rain', 2], ['storm', 2], ['fog', 1]],
  autumn: [['clear', 4], ['rain', 4], ['storm', 1], ['fog', 3]],
  winter: [['clear', 3], ['snow', 5], ['fog', 2], ['storm', 1]],
};

const SEASON_NEWS: Record<Season, string> = {
  spring: 'Spring has come. The thaw runs in every ditch, and the fields are sown.',
  summer: 'Summer. Long light evenings, and the wheat stands tall.',
  autumn: 'Autumn, and the harvest. Every hand is in the fields.',
  winter: 'Winter has come to the valley. The stores will have to last.',
};

export const calendarRules: Rule[] = [
  {
    id: 'weather',
    scope: 'world',
    fire({ w, rng }) {
      const season = seasonOf(w.day);
      const allowed = WEATHER[season];
      if (!allowed.some(([k]) => k === w.weather) || rng.chance(0.4)) {
        const total = allowed.reduce((s, [, n]) => s + n, 0);
        let roll = rng.next() * total;
        for (const [kind, n] of allowed) {
          roll -= n;
          if (roll <= 0) {
            w.weather = kind;
            break;
          }
        }
      }
      if (dayOfSeason(w.day) === 1) for (const v of villages(w)) news(w, v.id, SEASON_NEWS[season]);
    },
  },
];
