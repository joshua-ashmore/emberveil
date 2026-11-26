// Examining and searching. Look closely at something and you see what anyone would; with a sharper eye you
// notice more — how old a thing is, who's been at it, and whether something's been tucked away behind it.
// Search a woodpile or a stack of crates and you may turn up a few coins, a torch, a sprig of feverwort, or
// bits worth keeping (rope, nails, flint, cloth, scrap iron). Rummaging in someone else's things, seen,
// is theft. People can be examined too: a keen eye catches a hidden token, smoke on someone's sleeves.

import type { Point } from '../../engine/map.ts';
import { firebugActive } from '../../content/firebug.ts';
import { is } from '../../engine/world.ts';
import { commitCrime } from '../crime.ts';
import { check, practise, skillLevel } from '../skills.ts';
import type { PropKind } from './props.ts';
import type { Scene } from '../scene.ts';
import { hash, manhattan } from './util.ts';

export type Find = { what: string; gold?: number; goods?: string; count?: number; herbs?: number };

/** Hidden in or behind a prop, decided by the world seed: about one in five things hides something. */
function hiddenAt(scene: Scene, i: number): Find | undefined {
  const w = scene.g.w;
  const prop = scene.props.get(i);
  if (!prop || ['lamp', 'flowers', 'fern', 'heather', 'mushrooms', 'herbs'].includes(prop.kind)) return undefined;
  const found = w.maps[scene.loc]?.found ?? [];
  if (found.includes(i)) return undefined;
  const h = hash(i + w.seed, scene.loc.length * 97 + scene.loc.charCodeAt(0));
  if (h % 5 !== 0) return undefined;
  const pick = (h >> 3) % 8;
  return [
    { what: 'a few coins, wrapped in a rag', gold: 2 + (h % 5) },
    { what: 'a torch, wrapped in oilcloth', goods: 'torch', count: 1 },
    { what: 'a sprig of dried feverwort', herbs: 1 },
    { what: 'a coil of good rope', goods: 'rope', count: 1 },
    { what: 'a handful of nails', goods: 'nails', count: 3 },
    { what: 'a flint, sharp and dark', goods: 'flint', count: 1 },
    { what: 'a scrap of fine cloth', goods: 'cloth', count: 1 },
    { what: 'a twist of scrap iron', goods: 'iron', count: 1 },
  ][pick];
}

/** Whose is it? Things standing right by a house belong to that house (unless it's yours). */
function ownerOf(scene: Scene, p: Point): string | undefined {
  if (scene.kind !== 'town') return undefined;
  const yours = scene.g.w.flags[`house:${scene.loc}`];
  for (const [pt, cells] of Object.entries(scene.buildings)) {
    if (pt === yours) continue;
    for (const i of cells) if (manhattan({ x: i % scene.grid.w, y: Math.floor(i / scene.grid.w) }, p) <= 2) return pt;
  }
  return undefined;
}

const DETAIL: Partial<Record<PropKind, [string, string]>> = {
  // [a sharp eye notices…, a very sharp eye notices…]
  woodpile: ['Split this week — the ends are still pale.', 'The stack\'s been pulled apart and put back, near the bottom.'],
  haystack: ['Last year\'s hay, mostly. Someone\'s been sleeping in it.', 'There\'s a hollow worked into the side, out of sight of the road.'],
  barrel: ['Rainwater, with a skin of leaves.', 'The staves near the bottom have been prised and nailed back.'],
  crates: ['Stencilled from Highmoor — ore crates, reused.', 'One crate\'s lighter than the others, and its lid sits crooked.'],
  cart: ['A wheel wants a new rim.', 'Something\'s been wedged under the bed boards.'],
  bench: ['Worn smooth where the old men sit.', 'Initials cut underneath: two names, and a heart.'],
  noticeboard: ['Some notices are older than others; one\'s been torn down.', 'Pinned behind the rest: a note in a careful hand, unsigned.'],
  stump: ['Felled clean — a good axe.', 'The heart\'s rotted out; it\'s hollow inside.'],
  log: ['Beetles have been at it.', 'Hollow at one end — something\'s been pushed inside.'],
  boulder: ['Lichen on the north side, as you\'d expect.', 'A stone at its foot has been moved, and moved back.'],
  menhir: ['The carving is a spiral, worn almost away.', 'Under the spiral, fresher: a little flame, scratched with a knife.'],
  scarecrow: ['The coat was good once.', 'There\'s something in the coat\'s inside pocket.'],
};

/** A close look at what's at (x, y). Sharper eyes see more. */
export function examine(scene: Scene, x: number, y: number) {
  const g = scene.g;
  const lvl = skillLevel(g.w, 'perception');
  const i = scene.grid.idx(x, y);
  const base = scene.describe(x, y) ?? 'Nothing out of the ordinary.';
  const out = [base];
  const prop = scene.props.get(i);
  const d = prop && DETAIL[prop.kind];
  if (d && lvl >= 1) out.push(d[0]);
  const hidden = hiddenAt(scene, i);
  if (hidden && (lvl >= 3 || (lvl >= 1 && check(g, 'perception', 0.2)))) {
    out.push(d?.[1] ?? 'You notice something tucked away behind it.');
    scene.g.w.flags[`spotted:${scene.loc}:${i}`] = scene.g.w.day;
  }
  // People: what a keen eye catches.
  const a = scene.actorAt(x, y);
  const n = a?.kind === 'npc' ? g.w.npcs[a.id] : undefined;
  if (n) {
    if (lvl >= 1) out.push(n.mood < -20 ? `${n.name} looks worn down — something's weighing on them.` : n.mood > 30 ? `${n.name} looks well, and easy in themselves.` : `${n.name} seems ordinary enough.`);
    if (lvl >= 2 && is(n, 'kindled')) out.push('A cord at their neck — something warm hangs from it, under the shirt.');
    const bug = firebugActive(g.w);
    if (lvl >= 2 && bug?.culprit === n.id && g.w.day - bug.last <= 2) out.push('Their sleeves smell faintly of smoke.');
  }
  practise(g, 'perception');
  g.say(...out);
}

/** Rummage through it. Takes a little while; finds what's hidden, if your eye is good enough. */
export function search(scene: Scene, x: number, y: number) {
  const g = scene.g;
  const w = g.w;
  const i = scene.grid.idx(x, y);
  const hidden = hiddenAt(scene, i);
  const spotted = w.flags[`spotted:${scene.loc}:${i}`] !== undefined;
  practise(g, 'perception');
  scene.endTurn(10);
  if (!hidden || !(spotted || check(g, 'perception', 0.3))) return void g.say('You rummage about, and find nothing worth taking.');
  ((w.maps[scene.loc] ??= {}).found ??= []).push(i);
  const p = w.player;
  if (hidden.gold) p.gold += hidden.gold;
  if (hidden.herbs) p.herbs += hidden.herbs;
  if (hidden.goods) p.goods[hidden.goods] = (p.goods[hidden.goods] ?? 0) + (hidden.count ?? 1);
  scene.gestureNow('stow');
  g.say(`Tucked away: ${hidden.what}.${hidden.gold ? ` (+${hidden.gold} gold)` : ''}`);
  const owner = ownerOf(scene, { x, y });
  if (owner) commitCrime(g, scene, 'theft');
}
