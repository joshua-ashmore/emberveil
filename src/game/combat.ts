// Deliberately simple auto-resolved combat. Defeat isn't death — it costs time,
// and time is the one thing this world punishes you with.

import { nearestVillage } from '../engine/world.ts';
import { companionOf } from './companion.ts';
import type { Game } from './game.ts';

export interface Enemy {
  name: string;
  hp: number;
  attack: number;
}

export function fight(g: Game, enemy: Enemy): boolean {
  const p = g.w.player;
  let ehp = Math.round(enemy.hp);
  let rounds = 0;
  let taken = 0;
  while (ehp > 0 && p.hp > 0 && rounds < 60) {
    rounds++;
    ehp -= Math.max(1, g.rng.int(p.attack - 2, p.attack + 2));
    const ally = companionOf(g);
    if (ally?.fighter) ehp -= g.rng.int(1, ally.fighter.attack);
    if (ehp <= 0) break;
    const hit = g.rng.int(Math.ceil(enemy.attack / 2), Math.round(enemy.attack));
    p.hp -= hit;
    taken += hit;
  }
  if (p.hp <= 0) {
    p.hp = 0;
    g.say(`You fight ${enemy.name}... and fall.`);
    defeat(g);
    return false;
  }
  g.say(`You fight ${enemy.name}: ${rounds} bloody exchanges, ${taken} damage taken. (HP ${p.hp}/${p.maxHp})`);
  return true;
}

export function defeat(g: Game) {
  const p = g.w.player;
  delete p.pos;
  const v = nearestVillage(g.w, p.location);
  p.location = v.id;
  const ally = companionOf(g);
  if (ally) ally.location = v.id;
  p.gold = Math.floor(p.gold / 2);
  p.hp = Math.round(p.maxHp * 0.4);
  g.travelling = false;
  g.say(`Darkness. You wake on a cot in ${v.name}. Three days have passed, and your purse is lighter.`);
  g.advance(3);
}
