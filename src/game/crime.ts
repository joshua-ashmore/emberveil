// Crime and the law. Anyone awake who can see you is a witness: they remember, the story spreads as a
// rumour, and in a village with someone to keep the law, a fine goes on your head. Shops won't serve you
// there until it's settled, and the captain (or the elder) comes to find you.

import { awarenessOf, visibilityTo } from './scene/stealth.ts';
import { lineClear } from '../engine/map.ts';
import type { Point } from '../engine/map.ts';
import type { NPC } from '../engine/types.ts';
import { news, record, remember, residents } from '../engine/world.ts';
import { companionReacts } from './companion.ts';
import { crimeAtWork } from './careers.ts';
import type { Game } from './game.ts';
import type { Scene } from './scene.ts';

export type CrimeKind = 'trespass' | 'pickpocket' | 'theft' | 'assault' | 'arson' | 'murder';
export const SEVERITY: Record<CrimeKind, number> = { trespass: 1, pickpocket: 2, theft: 3, assault: 5, arson: 7, murder: 10 };
const PAST: Record<CrimeKind, string> = { trespass: 'broke into a house', pickpocket: 'picked the pocket of', theft: 'stole from', assault: 'attacked', arson: 'set fire to', murder: 'killed' };
const SAW: Record<CrimeKind, string> = { trespass: 'breaking into a house', pickpocket: 'picking the pocket of', theft: 'stealing from', assault: 'attacking', arson: 'setting fire to', murder: 'killing' };

/**
 * Everyone who sees it happen: awake, in line of sight, and able to make you out — by the light on you,
 * which way they're looking, how near, and whether you're crouched in the shadows (see scene/stealth.ts).
 * Anyone already watching you closely sees it too.
 */
export function witnesses(scene: Scene, at: Point, exclude: string[] = []): NPC[] {
  const w = scene.g.w;
  const out: NPC[] = [];
  for (const a of scene.actors) {
    if (a.kind !== 'npc' || a.ally || exclude.includes(a.id)) continue;
    const n = w.npcs[a.id];
    if (!n?.alive) continue;
    if (scene.peopled && /asleep|senseless/.test(scene.activity(n).label)) continue;
    const here = at.x === scene.px && at.y === scene.py;
    const sees = here ? visibilityTo(scene, a) >= 0.3 || awarenessOf(scene, a.id) >= 55 : Math.abs(a.x - at.x) + Math.abs(a.y - at.y) <= (scene.night ? 3 : 7) && lineClear(scene.grid, a.x, a.y, at.x, at.y);
    if (sees) out.push(n);
  }
  return out;
}

/** Who keeps the law in a village: the captain if there is one, otherwise the elder. */
export function lawOf(g: Game, loc: string): NPC | undefined {
  const rs = residents(g.w, loc);
  return rs.find((n) => n.role === 'captain') ?? rs.find((n) => n.role === 'elder');
}

export const fineHere = (g: Game, loc: string) => g.w.player.bounty?.[loc] ?? 0;

/**
 * A crime, at your position. Returns true if anyone saw it. `alsoSaw` are people who noticed regardless
 * of sight lines (a victim who caught you, a sleeper you woke).
 */
export function commitCrime(g: Game, scene: Scene, kind: CrimeKind, victim?: NPC, alsoSaw: NPC[] = []): boolean {
  const w = g.w;
  const p = w.player;
  companionReacts(g, scene, kind, victim);
  // The victim only counts if they noticed (they're in alsoSaw) — a lifted purse isn't felt.
  const unseeing = victim && (kind === 'murder' || kind === 'pickpocket' || kind === 'theft') ? [victim.id] : [];
  const seen = [...new Set([...witnesses(scene, { x: scene.px, y: scene.py }, unseeing), ...alsoSaw])].filter((n) => n.alive);
  if (!seen.length) return false;
  const sev = SEVERITY[kind];
  crimeAtWork(g, scene.loc, kind, victim);
  const whom = kind === 'arson' ? (victim ? ` ${victim.name}'s house` : ' the town') : victim && kind !== 'trespass' ? ` ${victim.name}` : '';
  const id = `crime:${kind}:${victim?.id ?? 'x'}:${w.day}`;
  for (const n of seen) remember(w, n, { weight: -Math.min(40, (n === victim ? 6 : 3) * sev), text: `you ${PAST[kind]}${whom}`, id });
  const place = w.locations[scene.loc];
  const nid = news(w, scene.loc, `${seen[0].name} saw the traveller ${SAW[kind]}${whom} in ${place.name}.`);
  const item = w.news.find((x) => x.id === nid);
  if (item) item.heard = true;
  p.outlaw = (p.outlaw ?? 0) + sev;
  // The watch walks the streets at night for a while; a house broken into keeps its door bolted.
  if (place.kind === 'village') w.flags[`patrol:${scene.loc}`] = w.day + 10;
  const house = kind === 'trespass' || kind === 'theft' ? (scene.kind === 'interior' ? scene.building : undefined) : undefined;
  if (house) w.flags[`bolted:${scene.loc}:${house}`] = w.day;
  const law = place.kind === 'village' ? lawOf(g, scene.loc) : undefined;
  if (law && law !== victim) {
    (p.bounty ??= {})[scene.loc] = (p.bounty[scene.loc] ?? 0) + sev * 8;
    g.say(`✦ ${seen[0].name} saw you. There's a fine of ${p.bounty[scene.loc]} gold on your head in ${place.name} — ${law.name} will want a word.`);
  } else g.say(`✦ ${seen[0].name} saw you.`);
  if (kind === 'murder' || kind === 'assault' || kind === 'arson') record(w, `You ${PAST[kind]}${whom}, and were seen.`);
  return true;
}
