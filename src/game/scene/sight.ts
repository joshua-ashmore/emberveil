// What you can see, and what you can hear. Seeing takes three things: a clear line, light to see by, and
// looking that way. You see best ahead of you, less to the sides, and only what's right beside you behind
// your back. By day the sky lights everything; at night only lamps, windows, fires — and your torch, if
// you carry one — and a little starlight, less in fog. Underground there's nothing but what you bring.
//
// What you can't see you may still hear: a wolf growling in the dark, footsteps behind you, voices round a
// corner, a fight down the street. Loud things carry further. You hear roughly where, not exactly.

import { darkOut } from '../../content/rules/calendar.ts';
import type { Point } from '../../engine/map.ts';
import { torchLit } from '../torch.ts';
import type { Scene } from '../scene.ts';

/** How visible a cell must be to count as seen (people and beasts drawn, hover words). */
export const SEEN = 0.35;

export interface Heard extends Point {
  id: string;
  kind: 'beast' | 'steps' | 'voices' | 'fight' | 'bark';
  strength: number; // 0–1
}

/** How much light falls on (x, y): sky, lamps and fires, your torch. 0 dark … 1 broad day. */
function lightAt(scene: Scene, lights: Array<Point & { r: number }>, sky: number, x: number, y: number): number {
  let l = sky;
  for (const s of lights) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < s.r) l = Math.max(l, Math.pow(1 - d / s.r, 0.6));
  }
  return l;
}

/** The sky's light, here and now. */
function skyLight(scene: Scene): number {
  const w = scene.g.w;
  if (scene.kind === 'dungeon') return 0;
  if (scene.kind === 'interior') return Math.max(0.12, 1 - (scene.ambient().darkness ?? 0) * 1.15);
  const h = w.minute / 60;
  const night = scene.night || h < 5 || h >= 22;
  const dark = night ? 0.14 : darkOut(w.day, w.minute) ? 0.5 : 1;
  const weather = w.weather === 'fog' ? 0.55 : w.weather === 'storm' ? 0.7 : w.weather === 'rain' ? 0.85 : 1;
  return dark * weather;
}

/** Where you're looking: the way you last moved (or face south, to begin with). */
const facingOf = (scene: Scene): [number, number] => scene.facing ?? [0, 1];

/**
 * Work out how clearly you see each cell (scene.view, 0–1) from the line-of-sight already in
 * scene.visible, and what you can hear but not see (scene.heard).
 */
export function computeView(scene: Scene) {
  const g = scene.grid;
  const n = g.w * g.h;
  if (scene.view.length !== n) scene.view = new Float32Array(n);
  scene.view.fill(0);
  const air = scene.ambient();
  const lights = air.lights;
  const sky = skyLight(scene);
  const [fx, fy] = facingOf(scene);
  const fl = Math.hypot(fx, fy) || 1;
  const reach = scene.kind === 'interior' ? 40 : sky >= 0.9 ? 18 : 16;
  for (let i = 0; i < n; i++) {
    if (!scene.visible[i]) continue;
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    const dx = x - scene.px;
    const dy = y - scene.py;
    const d = Math.hypot(dx, dy);
    if (d > reach) continue;
    // Looking that way? Ahead fully, the sides partly, behind only within arm's reach.
    let cone = 1;
    if (d > 1.5) {
      const cos = (dx * fx + dy * fy) / (d * fl);
      cone = cos >= 0.35 ? 1 : cos >= -0.15 ? 0.45 + (cos + 0.15) * 1.1 : d <= 2.5 ? 0.4 : 0;
    }
    if (!cone) continue;
    // Enough light? Close by you can make out shapes even in the dark.
    const light = Math.max(lightAt(scene, lights, sky, x, y), d <= 1.5 ? 0.55 : d <= 2.5 ? 0.3 : 0);
    const edge = Math.min(1, Math.max(0, (reach - d) / 4));
    scene.view[i] = Math.min(1, cone * Math.min(1, light * 1.6) * edge);
  }
  // You always know where you stand; and others see you by the light that falls on you.
  scene.view[g.idx(scene.px, scene.py)] = 1;
  scene.lightOnYou = lightAt(scene, lights.filter((l) => !(l.x === scene.px && l.y === scene.py && (l as { kind?: string }).kind === 'torch')), sky, scene.px, scene.py);
  computeHearing(scene);
}

/** How loud each thing is, in cells it carries. */
function loudness(scene: Scene, a: Scene['actors'][number]): [Heard['kind'], number] | undefined {
  if (a.ally) return undefined;
  if (a.kind === 'monster') {
    const beast = !a.spec?.raider && !a.spec?.npc;
    if (a.awake && !a.fled) return beast ? ['beast', 12] : ['fight', 10];
    return beast ? ['beast', 5] : ['steps', 5];
  }
  if (scene.barks.has(a.id) || scene.chatter.has(a.id)) return ['voices', 8];
  return ['steps', 4];
}

function computeHearing(scene: Scene) {
  const out: Heard[] = [];
  const me = { x: scene.px, y: scene.py };
  const fighting = scene.effects.length > 0;
  for (const a of scene.actors) {
    if (scene.view[scene.grid.idx(a.x, a.y)] >= SEEN) continue;
    const loud = loudness(scene, a);
    if (!loud) continue;
    const [kind, range] = loud;
    const d = Math.hypot(a.x - me.x, a.y - me.y);
    const r = fighting && kind === 'fight' ? range + 4 : range;
    if (d > r) continue;
    // Roughly where: the further off, the vaguer.
    const fuzz = Math.round(d / 5);
    const jx = ((a.id.charCodeAt(0) + scene.turnNo) % (fuzz * 2 + 1)) - fuzz;
    const jy = ((a.id.charCodeAt(a.id.length - 1) + scene.turnNo * 3) % (fuzz * 2 + 1)) - fuzz;
    out.push({ id: a.id, x: a.x + jx, y: a.y + jy, kind, strength: Math.max(0.15, 1 - d / r) });
  }
  for (const [i, c] of scene.critters.entries()) {
    if (c.kind !== 'dog' || scene.view[scene.grid.idx(c.x, c.y)] >= SEEN) continue;
    const d = Math.hypot(c.x - me.x, c.y - me.y);
    if (d <= 9 && scene.night) out.push({ id: `critter${i}`, x: c.x, y: c.y, kind: 'bark', strength: 1 - d / 9 });
  }
  scene.heard = out;
  announce(scene, out);
}

const WORDS: Record<Heard['kind'], string> = { beast: 'something growling', steps: 'footsteps', voices: 'voices', fight: 'fighting', bark: 'a dog barking' };

/** Say what you hear, now and then — beasts and fights, not every footstep. */
function announce(scene: Scene, heard: Heard[]) {
  const loud = heard.filter((h) => (h.kind === 'beast' || h.kind === 'fight') && h.strength >= 0.3);
  for (const h of loud) {
    const last = scene.announced.get(h.id) ?? -99;
    if (scene.turnNo - last < 25) continue;
    scene.announced.set(h.id, scene.turnNo);
    const a = scene.actors.find((x) => x.id === h.id);
    const what = h.kind === 'beast' && a ? (a.awake ? `${a.name.replace(/^an? /, 'a ')} growling` : `${a.name.replace(/^an? /, 'a ')} moving`) : WORDS[h.kind];
    scene.g.say(`(You hear ${what}, somewhere to the ${direction(scene, h)}.)`);
    return; // one at a time
  }
}

export function direction(scene: Scene, p: Point): string {
  const dx = p.x - scene.px;
  const dy = p.y - scene.py;
  const ang = Math.atan2(dy, dx);
  return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
}

/** Your torch, for the light about you. */
export const carriesLight = (scene: Scene) => torchLit(scene.g.w);
