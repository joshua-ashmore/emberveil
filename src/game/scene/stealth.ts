// Sneaking, and being noticed. Crouch (C) and you move slower — unless you've trained at it — and quieter,
// and you're harder to see. Whether someone notices you depends on how much light falls on you, which way
// they're looking, how near you are, and whether they can hear you: a lit torch in the dark is a beacon; a
// crouched figure in shadow behind someone's back is near invisible. Each person (and beast) has an
// awareness of you that rises while they can see or hear you and fades when they can't. Wake a wolf, and
// it comes; be seen at a crime, and it's a crime witnessed.

import { lineClear } from '../../engine/map.ts';
import type { Point } from '../../engine/map.ts';
import { torchLit } from '../torch.ts';
import { guildProgress } from '../guild.ts';
import { practise, skillLevel } from '../skills.ts';
import type { Scene, Actor } from '../scene.ts';

export const sneaking = (scene: Scene) => !!scene.g.w.player.sneaking;

/** Crouch, or stand. */
export function toggleSneak(scene: Scene) {
  const p = scene.g.w.player;
  p.sneaking = !p.sneaking;
  scene.g.say(p.sneaking ? `You crouch low and move softly.${skillLevel(scene.g.w, 'stealth') >= 4 ? '' : ' (Slower — practice makes it quicker.)'}${torchLit(scene.g.w) ? ' (Your torch rather gives you away.)' : ''}` : 'You straighten up.');
}

/** Minutes a step takes: sneaking is slow until you've practised. */
export const stepMinutes = (scene: Scene) => (sneaking(scene) && skillLevel(scene.g.w, 'stealth') < 4 ? 2 : 1);

/** Which way someone is looking: the way they last moved (or toward where they're headed). */
function facingOf(scene: Scene, a: Actor): [number, number] | undefined {
  return scene.facings.get(a.id);
}

/** Note who moved which way, so we know where they're looking. */
export function trackFacings(scene: Scene) {
  for (const a of scene.actors) {
    const last = scene.lastPos.get(a.id);
    if (last && (last[0] !== a.x || last[1] !== a.y)) scene.facings.set(a.id, [Math.sign(a.x - last[0]), Math.sign(a.y - last[1])]);
    scene.lastPos.set(a.id, [a.x, a.y]);
  }
}

/** How plainly this person (or beast) can see you right now: 0 not at all … 1 plainly. */
export function visibilityTo(scene: Scene, a: Point & { id: string; kind?: string; awake?: boolean }): number {
  const me = { x: scene.px, y: scene.py };
  const d = Math.hypot(a.x - me.x, a.y - me.y);
  const reach = scene.kind === 'interior' ? 12 : 10;
  if (d > reach || !lineClear(scene.grid, a.x, a.y, me.x, me.y)) return 0;
  const w = scene.g.w;
  const n = a.kind === 'npc' ? w.npcs[a.id] : undefined;
  const label = n && scene.peopled ? scene.activity(n).label : '';
  if (/asleep|senseless/.test(label)) return 0;
  // Light on you: your torch, the lamps, the sky.
  const light = torchLit(w) ? 1 : scene.lightOnYou;
  // Looking your way?
  const f = facingOf(scene, a as Actor);
  let cone = 0.6;
  if (f && d > 1.5) {
    const cos = ((me.x - a.x) * f[0] + (me.y - a.y) * f[1]) / (d * Math.hypot(f[0], f[1]) || 1);
    cone = cos >= 0.3 ? 1 : cos >= -0.2 ? 0.5 : 0.15;
  } else if (d <= 1.5) cone = 1;
  const near = d <= 2 ? 1 : Math.max(0, 1 - (d - 2) / (reach - 1));
  // Crouching helps at a distance; right under someone's nose it barely does.
  const low = Math.max(0.12, 0.45 - skillLevel(w, 'stealth') * 0.03);
  const crouched = sneaking(scene) ? 1 - (1 - low) * Math.min(1, Math.max(0, (d - 1) / 3)) : 1;
  const busy = /working|at the|minding|hauling|selling|fishing|splitting|loading|mending|grinding|prayer|drinking|gossip|chatting/.test(label) ? 0.7 : 1;
  const sleepy = a.kind === 'monster' && !a.awake ? 0.55 : 1;
  return Math.min(1, light * 1.3 * cone * near * crouched * busy * sleepy * 1.6);
}

/** Can they hear you? Footsteps carry a few steps (further to a beast's ears); crouched, barely at all. */
function heardBy(scene: Scene, a: Point & { kind?: string }, moved: boolean): number {
  const d = Math.hypot(a.x - scene.px, a.y - scene.py);
  if (!moved) return 0;
  const ears = a.kind === 'monster' ? 2 : 1;
  if (sneaking(scene)) return d <= 1.5 ? 0.08 * ears : 0;
  return (d <= 3 ? 0.5 : d <= 6 ? 0.25 : 0) * ears;
}

/** One turn: everyone near you grows more (or less) aware of you. */
export function updateAwareness(scene: Scene, moved: boolean) {
  trackFacings(scene);
  const me = { x: scene.px, y: scene.py };
  let watched = false;
  for (const a of scene.actors) {
    if (a.ally) continue;
    if (Math.hypot(a.x - me.x, a.y - me.y) > 12) {
      scene.aware.delete(a.id);
      continue;
    }
    const seen = visibilityTo(scene, a);
    const heard = heardBy(scene, a, moved);
    const before = scene.aware.get(a.id) ?? 0;
    const after = Math.max(0, Math.min(100, before + (seen + heard) * 60 - 8));
    scene.aware.set(a.id, after);
    if (after > 10) watched = true;
    // Listening in for the fence: close, awake, and none the wiser.
    const job = scene.g.w.player.guild?.contract;
    if (job?.kind === 'spy' && job.target === a.id && Math.hypot(a.x - me.x, a.y - me.y) <= 4 && after < 40) {
      const n = scene.g.w.npcs[a.id];
      if (n && scene.peopled && !/asleep|senseless/.test(scene.activity(n).label)) guildProgress(scene.g, 'listen', { loc: scene.loc, target: a.id }, false);
    }
  }
  // Moving unseen where you might have been seen: that's how stealth is learned.
  if (sneaking(scene) && moved && watched) {
    scene.sneakSteps++;
    if (scene.sneakSteps % 4 === 0) practise(scene.g, 'stealth');
  }
}

export const awarenessOf = (scene: Scene, id: string) => scene.aware.get(id) ?? 0;

/** Has this one noticed you, properly? */
export const noticed = (scene: Scene, a: Actor) => awarenessOf(scene, a.id) >= 60 || visibilityTo(scene, a) >= 0.5;
