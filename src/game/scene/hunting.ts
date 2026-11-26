// What's left after a fight in the wilds: the body lies where it fell for a day. With your knife you can
// skin it (a pelt, if your hand is steady) and butcher it (meat to cook). A hunter will tan pelts into
// leather, which the smith, weaver and peddler buy; meat is cooked over a fire — a hearth, a campfire, or
// one you build at an old fire ring with a torch or a flint — and feeds you better than bread.

import type { Point } from '../../engine/map.ts';
import { check, practise } from '../skills.ts';
import type { Scene } from '../scene.ts';

export interface Body extends Point {
  name: string;
  until: number; // world minutes
  skinned?: boolean;
  butchered?: boolean;
}

const now = (scene: Scene) => scene.g.w.day * 1440 + scene.g.w.minute;

/** Is this a beast with a hide worth taking? */
export const hasHide = (name: string) => /wolf|Old Grey|boar|stag|bear|hound/.test(name) && !/ember|hell|ghost|wight/.test(name);

export function bodiesHere(scene: Scene): Body[] {
  const mem = (scene.g.w.maps[scene.memKey] ??= {});
  const t = now(scene);
  mem.bodies = (mem.bodies ?? []).filter((b) => b.until > t);
  return mem.bodies;
}

/** A beast is down: it stays where it fell for a day. */
export function leaveBody(scene: Scene, at: Point, name: string) {
  if (!hasHide(name) || scene.kind === 'dungeon') return;
  bodiesHere(scene).push({ x: at.x, y: at.y, name, until: now(scene) + 24 * 60 });
}

export const bodyAt = (scene: Scene, x: number, y: number) => bodiesHere(scene).find((b) => b.x === x && b.y === y);

export function skin(scene: Scene, b: Body) {
  const g = scene.g;
  b.skinned = true;
  const ok = check(g, 'survival', 0.6);
  practise(g, 'survival', 2);
  scene.endTurn(15);
  if (!ok) return void g.say('You work your knife under the hide, but slip — it tears. Not worth keeping.');
  g.w.player.goods.pelt = (g.w.player.goods.pelt ?? 0) + 1;
  scene.gestureNow('stow');
  g.say(`You skin ${b.name.replace(/^an? /, 'the ')} with your knife, and roll the pelt. (${g.w.player.goods.pelt} pelt${g.w.player.goods.pelt === 1 ? '' : 's'})`);
}

export function butcher(scene: Scene, b: Body) {
  const g = scene.g;
  b.butchered = true;
  const n = check(g, 'survival', 0.5) ? 2 : 1;
  practise(g, 'survival');
  scene.endTurn(15);
  g.w.player.goods.meat = (g.w.player.goods.meat ?? 0) + n;
  scene.gestureNow('stow');
  g.say(`You cut ${n === 2 ? 'two good joints' : 'what meat you can'} and wrap ${n === 2 ? 'them' : 'it'}. It'll want cooking. (${g.w.player.goods.meat} raw meat)`);
}

/** Cook all your raw meat over a fire. A steady hand wastes less. */
export function cook(scene: Scene, over: string) {
  const g = scene.g;
  const p = g.w.player;
  const raw = p.goods.meat ?? 0;
  if (!raw) return void g.say('You have no meat to cook.');
  let good = 0;
  for (let i = 0; i < raw; i++) if (check(g, 'survival', 0.65)) good++;
  practise(g, 'survival', raw);
  p.goods.meat = 0;
  p.food += good * 2 + (raw - good);
  scene.endTurn(30);
  g.say(`You cook the meat over ${over}. ${good === raw ? 'It comes out well — juicy and smoky.' : good ? 'Some of it chars; most is good.' : 'You burn it, mostly. Still edible.'} (+${good * 2 + (raw - good)} food)`);
}

/** Can you make a fire here? A lit torch or a flint will do it. */
export const canKindle = (scene: Scene) => !!scene.g.w.player.torch?.lit || (scene.g.w.player.goods.flint ?? 0) > 0;
