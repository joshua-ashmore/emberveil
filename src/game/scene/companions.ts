// Your companion on the map: following, fighting, getting hurt.

import { DIRS, distanceField } from '../../engine/map.ts';
import { kill, news, record } from '../../engine/world.ts';
import { arrivalLine, companionOf, companionSays } from '../companion.ts';
import { cap, initial, manhattan } from './util.ts';
import { remark } from './remarks.ts';
import type { Scene, Actor } from '../scene.ts';

export function addCompanion(scene: Scene, arriving: boolean) {
  const c = companionOf(scene.g);
  if (!c || scene.actors.some((a) => a.id === c.id)) return;
  c.location = scene.loc;
  const p = scene.nearestFree({ x: scene.px, y: scene.py }, true);
  scene.actors.push({ id: c.id, kind: 'npc', glyph: initial(c), name: c.name, x: p.x, y: p.y, hp: 1, maxHp: 1, attack: 0, gold: 0, ally: true });
  if (arriving && arrivalLine(scene.loc) && scene.g.rng.chance(0.7)) companionSays(scene.g, scene, arrivalLine(scene.loc));
}

/** Your companion strikes whatever's next to them, or keeps up with you. */
export function companionAct(scene: Scene) {
  const a = scene.allyActor;
  const c = companionOf(scene.g);
  if (!a || !c?.fighter) return;
  const foe = scene.hostiles.find((m) => manhattan(m, a) === 1);
  if (foe) {
    const dmg = Math.max(1, scene.g.rng.int(c.fighter.attack - 1, c.fighter.attack + 1));
    foe.hp -= dmg;
    foe.awake = true;
    if (foe.citizen && !foe.yielded && foe.hp <= foe.maxHp * 0.25) foe.hp = Math.max(1, foe.hp);
    scene.effects.push({ x: foe.x, y: foe.y, text: `−${dmg}`, kind: 'hit', by: a.id });
    scene.g.say(`${c.name} strikes ${foe.name}. (${dmg})`);
    if (foe.hp <= 0 || (foe.citizen && foe.hp <= foe.maxHp * 0.25)) scene.defeated(foe);
    return;
  }
  remark(scene);
  if (manhattan(a, { x: scene.px, y: scene.py }) <= 1) return;
  const field = distanceField(scene.grid, { x: scene.px, y: scene.py }, (x, y) => scene.passable(x, y));
  const d = field[scene.grid.idx(a.x, a.y)];
  const next = DIRS.map(([dx, dy]) => ({ x: a.x + dx, y: a.y + dy })).find((p) => field[scene.grid.idx(p.x, p.y)] === d - 1 && scene.free(p.x, p.y));
  if (next) Object.assign(a, next);
  else if (d < 0 || d > 6) Object.assign(a, scene.nearestFree({ x: scene.px, y: scene.py }, true)); // catches up
}

/** A foe hits your companion instead of you. Returns true if they took the blow. */
export function hitAlly(scene: Scene, m: Actor): boolean {
  const a = scene.allyActor;
  const c = companionOf(scene.g);
  if (!a || !c?.fighter || manhattan(m, a) !== 1) return false;
  const hit = scene.g.rng.int(Math.ceil(m.attack / 2), m.attack);
  c.fighter.hp -= hit;
  scene.effects.push({ x: a.x, y: a.y, text: `−${hit}`, kind: 'hurt', by: m.id });
  scene.g.say(`${cap(m.name)} hits ${c.name}. (${hit})`);
  if (c.fighter.hp <= c.fighter.maxHp * 0.3 && c.fighter.hp > 0 && scene.g.rng.chance(0.5)) companionSays(scene.g, scene, '"I can\'t take much more of this!"');
  if (c.fighter.hp <= 0) {
    scene.actors = scene.actors.filter((x) => x !== a);
    delete scene.g.w.player.companion;
    kill(scene.g.w, c, 'fell fighting beside you');
    record(scene.g.w, `${c.name} fell fighting beside you.`);
    news(scene.g.w, c.home, `${c.name} fell in a fight, travelling with the traveller. They will be buried at home.`);
    scene.g.say(`${c.name} falls, and doesn't get up.`);
  }
  return true;
}
