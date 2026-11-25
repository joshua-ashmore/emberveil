// Generated gear, drawn from the 1-bit pack: weapons, armour, trinkets and potions.
// Tier (1–5) sets the base; quality and an occasional epithet make each one its own thing.

import type { Rng } from '../engine/rng.ts';
import type { Item, WorldState } from '../engine/types.ts';

type Base = { name: string; tile: number; attack?: number; hp?: number; heal?: number };

const WEAPONS: Base[] = [
  { name: 'Knife', tile: 130, attack: 1 },
  { name: 'Hatchet', tile: 380, attack: 2 },
  { name: 'Spear', tile: 179, attack: 2 },
  { name: 'Sword', tile: 326, attack: 3 },
  { name: 'Axe', tile: 429, attack: 4 },
  { name: 'War-hammer', tile: 381, attack: 4 },
  { name: 'Longsword', tile: 424, attack: 5 },
  { name: 'Greatsword', tile: 473, attack: 6 },
];
const ARMOUR: Base[] = [
  { name: 'Padded jerkin', tile: 81, hp: 5 },
  { name: 'Leather coat', tile: 82, hp: 8 },
  { name: 'Mail shirt', tile: 83, hp: 12 },
  { name: 'Scale coat', tile: 84, hp: 16 },
  { name: 'Plate harness', tile: 85, hp: 22 },
];
const TRINKETS: Base[] = [
  { name: 'Copper ring', tile: 337, hp: 3 },
  { name: 'Silver ring', tile: 338, hp: 6 },
  { name: 'Bone amulet', tile: 386, attack: 1 },
  { name: 'Ember amulet', tile: 435, attack: 2, hp: 4 },
];
const POTIONS: Base[] = [
  { name: 'Healing draught', tile: 578, heal: 15 },
  { name: 'Strong draught', tile: 669, heal: 30 },
];
const QUALITY: Array<[string, number]> = [['Rusted', -1], ['Plain', 0], ['Fine', 1], ['Masterwork', 2]];
const EPITHETS = ['of the Barrow', 'of Embers', 'of the Hollow', 'of the Old Kings', 'of Thornwick'];

const pickByTier = (rng: Rng, list: Base[], tier: number) => {
  const centre = Math.round(((tier - 1) / 4) * (list.length - 1));
  return list[Math.max(0, Math.min(list.length - 1, centre + rng.int(-1, 1)))];
};

export function makeItem(w: WorldState, rng: Rng, tier: number, kind?: Item['kind']): Item {
  const k = kind ?? rng.pick<Item['kind']>(['weapon', 'weapon', 'armor', 'armor', 'trinket', 'potion'])!;
  const id = `i${w.nextId++}`;
  if (k === 'potion') {
    const b = tier >= 3 && rng.chance(0.5) ? POTIONS[1] : POTIONS[0];
    return { id, name: b.name, kind: k, tile: b.tile, heal: b.heal, value: b.heal! };
  }
  const base = pickByTier(rng, k === 'weapon' ? WEAPONS : k === 'armor' ? ARMOUR : TRINKETS, tier);
  const [q, bonus] = QUALITY[Math.max(0, Math.min(3, rng.int(0, 1) + Math.floor(tier / 2)))];
  const epithet = rng.chance(0.15 + tier * 0.05) ? rng.pick(EPITHETS)! : '';
  const item: Item = { id, name: `${q === 'Plain' ? '' : q + ' '}${base.name.toLowerCase()}${epithet ? ' ' + epithet : ''}`, kind: k, tile: base.tile, value: 0 };
  item.name = item.name[0].toUpperCase() + item.name.slice(1);
  if (base.attack) item.attack = Math.max(1, base.attack + bonus + (epithet ? 1 : 0));
  if (base.hp) item.hp = Math.max(1, base.hp + bonus * 2 + (epithet ? 3 : 0));
  item.value = 6 + (item.attack ?? 0) * 7 + (item.hp ?? 0) * 2 + tier * 2;
  return item;
}

/** What it does, in a few words: "+3 attack", "+12 health", "heals 15". */
export function itemStats(it: Item): string {
  return [it.attack ? `+${it.attack} attack` : '', it.hp ? `+${it.hp} health` : '', it.heal ? `heals ${it.heal}` : ''].filter(Boolean).join(', ');
}
