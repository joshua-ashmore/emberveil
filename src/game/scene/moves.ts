// Moves: what you can do to someone with your hands besides hit them. Shove anyone (rude, in the street);
// in a fight, grapple a foe to stop them striking, trip them so your next blow lands harder, knock a weapon
// from their hand; and — if you've learned how — come up on someone unseen and knock them senseless for an
// hour. Each draws on a skill, and each use makes you a little better at it.

import { DIRS } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { remember } from '../../engine/world.ts';
import { commitCrime } from '../crime.ts';
import { guildProgress } from '../guild.ts';
import { check, knows, practise } from '../skills.ts';
import type { Action } from '../skills.ts';
import type { Scene, Actor } from '../scene.ts';
import { cap, manhattan } from './util.ts';

const away = (scene: Scene, a: Actor) => {
  const dx = Math.sign(a.x - scene.px);
  const dy = Math.sign(a.y - scene.py);
  const q = { x: a.x + dx, y: a.y + dy };
  return scene.free(q.x, q.y) && !scene.isExit(q.x, q.y) ? q : undefined;
};

const nameOf = (scene: Scene, a: Actor) => (a.kind === 'npc' ? scene.g.w.npcs[a.id]?.name ?? a.name : a.name);
const armed = (a: Actor) => a.kind === 'monster' && (!!a.spec?.raider || !!a.spec?.npc || /bandit|raider|brigand|skeleton|wight|outlaw/.test(a.name));

/** What you could do with your hands to this actor, beside striking them. */
export function movesOn(scene: Scene, a: Actor): Action[] {
  if (manhattan(a, { x: scene.px, y: scene.py }) !== 1 || a.ally) return [];
  const w = scene.g.w;
  const out: Action[] = ['shove'];
  if (a.kind === 'monster') {
    if (knows(w, 'grapple') && !a.boss) out.push('grapple');
    if (knows(w, 'trip')) out.push('trip');
    if (knows(w, 'disarm') && armed(a) && !a.disarmed) out.push('disarm');
  } else if (knows(w, 'knockout') && !scene.outCold.has(a.id) && !w.npcs[a.id]?.traits.includes('child')) out.push('knockout');
  return out;
}

export function doMove(scene: Scene, a: Actor, move: Action) {
  const g = scene.g;
  const who = nameOf(scene, a);
  scene.effects = [];
  switch (move) {
    case 'shove': {
      const ok = check(g, 'athletics', a.boss ? 0.25 : 0.6);
      practise(g, 'athletics');
      const q = away(scene, a);
      if (ok && q) {
        Object.assign(a, q);
        g.say(`You shove ${who} back a step.`);
      } else g.say(`You shove ${who}, but they don't budge.`);
      if (a.kind === 'npc') {
        const n = g.w.npcs[a.id];
        remember(g.w, n, { weight: -4, text: 'you shoved me in the street', id: `shoved:${g.w.day}` });
        scene.say(a, n.traits.includes('brave') || n.traits.includes('proud') ? 'Touch me again and see.' : 'Hey! What was that for?', 4);
      }
      break;
    }
    case 'grapple':
      if (check(g, 'athletics', 0.45)) {
        a.held = 2;
        a.awake = true;
        g.say(`You get hold of ${who} and hang on. They can't strike while you hold them.`);
      } else g.say(`${cap(who)} twists out of your grip.`);
      practise(g, 'athletics', 2);
      break;
    case 'trip':
      if (check(g, 'athletics', 0.5)) {
        a.prone = 1;
        a.dazed = true;
        a.awake = true;
        g.say(`You hook ${who}'s legs and down they go. Strike now — it'll land harder.`);
      } else g.say(`${cap(who)} stumbles, but stays up.`);
      practise(g, 'athletics', 2);
      break;
    case 'disarm':
      if (check(g, 'athletics', 0.45)) {
        a.disarmed = true;
        a.attack = Math.max(1, a.attack - 2);
        g.say(`You knock the weapon from ${who}'s hand. They'll hit softer now.`);
      } else g.say(`${cap(who)} keeps a grip on their weapon.`);
      practise(g, 'athletics', 2);
      break;
    case 'knockout':
      knockout(scene, a);
      return;
  }
  scene.endTurn(1);
}

/** From behind, unseen: a blow that puts someone to sleep for an hour. Seen doing it, it's assault. */
function knockout(scene: Scene, a: Actor) {
  const g = scene.g;
  const w = g.w;
  const n = w.npcs[a.id] as NPC;
  const asleep = /asleep/.test(scene.activity(n).label);
  const busy = /working|at the|minding|hauling|selling|fishing|splitting|loading|mending|grinding|praying|at prayer/.test(scene.activity(n).label);
  const ok = check(g, 'stealth', 0.35, (asleep ? 0.4 : 0) + (busy ? 0.15 : 0) + (scene.night ? 0.1 : 0) - (n.traits.includes('brave') ? 0.1 : 0));
  practise(g, 'stealth', 2);
  if (!ok) {
    g.say(`${n.name} turns at the last moment. "What are you— get away from me!"`);
    remember(w, n, { weight: -15, text: 'you came at me from behind', id: `ko:${w.day}` });
    commitCrime(g, scene, 'assault', n, [n]);
    scene.endTurn(1);
    return;
  }
  scene.outCold.set(n.id, w.day * 1440 + w.minute + 60);
  g.say(`One blow behind the ear, and ${n.name} folds without a sound. They'll come round in an hour, with a headache and no idea why.`);
  const seen = commitCrime(g, scene, 'assault', n, []);
  guildProgress(g, 'knockout', { loc: scene.loc, target: n.id }, seen);
  scene.endTurn(1);
}

/** Who's out cold right now (and wake those whose hour is up). */
export function isOutCold(scene: Scene, id: string): boolean {
  const until = scene.outCold.get(id);
  if (until === undefined) return false;
  const w = scene.g.w;
  if (w.day * 1440 + w.minute >= until) {
    scene.outCold.delete(id);
    const a = scene.actors.find((x) => x.id === id);
    if (a) scene.say(a, 'Ugh… my head…', 5);
    return false;
  }
  return true;
}

/** A held or tripped foe loses its turn. Returns true if it did. */
export function stunned(scene: Scene, m: Actor): boolean {
  if (m.held && m.held > 0) {
    m.held--;
    if (!m.held) scene.g.say(`${cap(m.name)} breaks free of your grip.`);
    return true;
  }
  if (m.prone && m.prone > 0) {
    m.prone--;
    return true;
  }
  return false;
}

export { DIRS };
