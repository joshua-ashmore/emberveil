// How a town treats you, by what you've done there: prices for the liked and the loathed, a discount for
// regulars, doors bolted after a burglary (with a dog on the step), the watch out walking after a crime.

import { reputation } from '../engine/world.ts';
import type { Location, WorldState } from '../engine/types.ts';

export const foodPrice = (food: number) => Math.max(1, Math.round(1 + (100 - food) / 20));

/** What your name is worth at a counter here: a multiplier on prices, and why. */
export function standing(w: WorldState, loc: string): { factor: number; why?: string } {
  const rep = reputation(w, loc);
  const regular = Number(w.flags[`regular:${loc}`] ?? 0) >= 5;
  if (rep <= -20) return { factor: 1.25, why: 'they charge a stranger with a bad name extra' };
  let factor = rep >= 40 ? 0.8 : rep >= 20 ? 0.9 : 1;
  if (regular) factor *= 0.9;
  const why = factor < 1 ? (rep >= 20 && regular ? "you're well liked, and a regular" : rep >= 20 ? "you're well liked here" : 'a regular gets a little off') : undefined;
  return { factor, why };
}

export const priceAt = (w: WorldState, loc: string, base: number) => Math.max(1, Math.round(base * standing(w, loc).factor));
export const foodPriceAt = (w: WorldState, l: Location) => priceAt(w, l.id, foodPrice(l.food));

/** Count a purchase: five and they know your face. */
export function custom(w: WorldState, loc: string) {
  const k = `regular:${loc}`;
  w.flags[k] = Number(w.flags[k] ?? 0) + 1;
}

const BOLTED_DAYS = 30;
/** A house that's been robbed keeps its door bolted (and a dog on the step) for a month. */
export const bolted = (w: WorldState, loc: string, pt: string) => {
  const d = w.flags[`bolted:${loc}:${pt}`];
  return typeof d === 'number' && w.day - d < BOLTED_DAYS;
};
/** After a crime the watch walks the streets at night for ten days. */
export const patrolling = (w: WorldState, loc: string) => Number(w.flags[`patrol:${loc}`] ?? -1) >= w.day;

export function burgled(w: WorldState, loc: string, pt: string) {
  w.flags[`bolted:${loc}:${pt}`] = w.day;
  w.flags[`patrol:${loc}`] = w.day + 10;
}
