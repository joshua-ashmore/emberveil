// Wearing, using, buying and selling gear. Worn gear's bonuses are applied straight to your stats,
// so the rest of the game (combat, health) needs to know nothing about it.

import { itemStats, makeItem } from '../content/items.ts';
import { Rng } from '../engine/rng.ts';
import type { Item, WorldState } from '../engine/types.ts';
import type { Game } from './game.ts';

const SLOT = { weapon: 'weapon', armor: 'armor', trinket: 'trinket' } as const;
/** "Leather coat of Thornwick" -> "leather coat of Thornwick" (keep proper names capitalised). */
const lc = (name: string) => name[0].toLowerCase() + name.slice(1);

function apply(w: WorldState, it: Item, sign: 1 | -1) {
  const p = w.player;
  p.attack += sign * (it.attack ?? 0);
  p.maxHp += sign * (it.hp ?? 0);
  p.hp = Math.max(1, Math.min(p.maxHp, p.hp + sign * (it.hp ?? 0)));
}

export function equip(g: Game, id: string) {
  const p = g.w.player;
  const it = p.bag.find((x) => x.id === id);
  if (!it || it.kind === 'potion') return;
  const slot = SLOT[it.kind];
  const old = p.gear[slot];
  if (old) {
    apply(g.w, old, -1);
    p.bag.push(old);
  }
  p.bag = p.bag.filter((x) => x !== it);
  p.gear[slot] = it;
  apply(g.w, it, 1);
  g.say(`You take up the ${lc(it.name)} (${itemStats(it)}).${old ? ` The ${lc(old.name)} goes in your pack.` : ''}`);
}

export function unequip(g: Game, slot: keyof Game['w']['player']['gear']) {
  const p = g.w.player;
  const it = p.gear[slot];
  if (!it) return;
  apply(g.w, it, -1);
  delete p.gear[slot];
  p.bag.push(it);
  g.say(`You put the ${lc(it.name)} away.`);
}

export function drink(g: Game, id: string) {
  const p = g.w.player;
  const it = p.bag.find((x) => x.id === id);
  if (!it?.heal) return;
  const healed = Math.min(it.heal, p.maxHp - p.hp);
  p.hp += healed;
  p.bag = p.bag.filter((x) => x !== it);
  g.say(`You drink the ${lc(it.name)}. (+${healed} HP)`);
}

/** Loot: put an item in your pack and say so. */
export function gain(g: Game, it: Item, how: string) {
  g.w.player.bag.push(it);
  if (g.mapMode) g.getScene()?.gestureNow('stow');
  g.say(`${how} ${/^[aeiou]/i.test(it.name) ? 'an' : 'a'} ${lc(it.name)} (${itemStats(it)}).`);
}

/** Highmoor's ore reaches the valley's forges while the pass is open and there are miners to dig it. */
export function oreFlowing(w: WorldState): boolean {
  if (!w.locations.highmoor || (w.threats.pass ?? 0) >= 50 || Number(w.flags.oreStopped ?? 0) > w.day) return false;
  return Object.values(w.npcs).some((n) => n.alive && n.role === 'miner' && n.home === 'highmoor' && n.location === 'highmoor');
}

/** What the smith has on the rack this week — generated, and the same all week. */
export function smithStock(w: WorldState): Item[] {
  const week = Math.floor(w.day / 7);
  const key = `stock:${week}`;
  const cached = w.flags[key];
  if (typeof cached === 'string') return JSON.parse(cached) as Item[];
  const rng = new Rng({ rngState: (w.seed ^ Math.imul(week + 1, 2654435761)) >>> 0 });
  const stock = [makeItem(w, rng, 1, 'weapon'), makeItem(w, rng, 2, 'weapon'), makeItem(w, rng, 1, 'armor'), makeItem(w, rng, 2, 'armor'), makeItem(w, rng, 2, 'trinket')];
  // Highmoor iron, when the carts get over the pass: better blades on the rack.
  if (oreFlowing(w)) stock.push(makeItem(w, rng, 3, 'weapon'), makeItem(w, rng, 3, 'armor'));
  for (const k of Object.keys(w.flags)) if (k.startsWith('stock:')) delete w.flags[k];
  w.flags[key] = JSON.stringify(stock);
  return stock;
}

export function buyFromSmith(g: Game, id: string, price: number) {
  const w = g.w;
  const stock = smithStock(w);
  const it = stock.find((x) => x.id === id);
  if (!it || w.player.gold < price) return g.say("You can't afford that.");
  w.player.gold -= price;
  w.flags[`stock:${Math.floor(w.day / 7)}`] = JSON.stringify(stock.filter((x) => x !== it));
  gain(g, it, `You buy`);
}

export function sell(g: Game, id: string) {
  const p = g.w.player;
  const it = p.bag.find((x) => x.id === id);
  if (!it) return;
  const price = Math.max(1, Math.floor(it.value / 2));
  p.bag = p.bag.filter((x) => x !== it);
  p.gold += price;
  g.say(`You sell the ${lc(it.name)} for ${price} gold.`);
}
