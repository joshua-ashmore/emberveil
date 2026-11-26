// How people look. Everyone has a look: skin, build, hair, clothes — inherited from their parents if they
// were born in the valley, chosen by you for yourself. The renderer draws it; the game just keeps it.

import type { Look, NPC, WorldState } from '../engine/types.ts';

export const SKINS = ['#f4d6bc', '#e8b993', '#cf9a6e', '#a8754d', '#7c5236', '#5a3a26'];
export const HAIR_COLOURS = ['#2a1c14', '#4b2e1c', '#7a4a26', '#b0783c', '#d9b25c', '#e8d9a8', '#8c8c8c', '#e6e6e0', '#9b3b22', '#2b2b38'];
export const CLOTHES = ['#7d3b33', '#3e5a7a', '#4d6b3a', '#7a6a3a', '#5b3f62', '#8a7f6c', '#a35a2c', '#2f4f4f', '#9c8a5a', '#6b2f45', '#3a3a46', '#c2b28a'];
export const HAIR_STYLES = ['short', 'long', 'bun', 'braid', 'curly', 'bald', 'tied', 'shaggy'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

const hash = (s: string) => Array.from(s).reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 2166136261);

/** A look for anyone who hasn't one stored: from their id, and their parents' if they have them. */
export function lookOf(w: WorldState, n: NPC): Look {
  if (n.look) return n.look;
  const h = hash(n.id + w.seed);
  const pick = <T>(xs: readonly T[], k: number) => xs[(h >>> k) % xs.length];
  const parents = n.kin.map((id) => w.npcs[id]).filter((p) => p && p.age > n.age + 14);
  const parent = parents[h % Math.max(1, parents.length)];
  const fromParent = parent ? lookOf(w, parent) : undefined;
  const old = n.age >= 60;
  const look: Look = {
    skin: fromParent && h % 3 ? fromParent.skin : (h >>> 3) % SKINS.length,
    hair: old && h % 4 ? 'short' : pick(HAIR_STYLES, 5),
    hairColour: old ? (h % 2 ? 6 : 7) : fromParent && (h >>> 7) % 2 ? fromParent.hairColour : (h >>> 9) % 6,
    build: n.traits.includes('child') ? 'child' : (h >>> 11) % 3 === 0 ? 'broad' : 'slim',
    top: (h >>> 13) % CLOTHES.length,
    bottom: (h >>> 17) % CLOTHES.length,
    beard: !n.traits.includes('child') && n.age > 20 && (h >>> 19) % 4 === 0,
  };
  return look;
}

export const defaultPlayerLook = (): Look => ({ skin: 1, hair: 'short', hairColour: 2, build: 'slim', top: 1, bottom: 3, beard: false });
