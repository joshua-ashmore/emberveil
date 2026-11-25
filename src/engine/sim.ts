// One simulation tick = one in-game day. The world advances whether or not the player acts.

import { Rng } from './rng.ts';
import { runRules } from './rules.ts';
import type { DungeonDef, TownDef, WildDef } from './map.ts';
import type { RequestDef, Rule } from './rules.ts';
import type { NPC, WorldState } from './types.ts';
import { record, remember } from './world.ts';

export interface Content {
  createWorld(seed: number): WorldState;
  rules: Rule[];
  requests: Record<string, RequestDef>;
  dialogue(w: WorldState, rng: Rng, npc: NPC, ctx?: { doing?: string }): string[];
  checkTitles?(w: WorldState): string[]; // award titles earned; returns lines to show
  towns: Record<string, (seed: number) => TownDef>; // town plans, grown from the world seed
  townFor(w: WorldState, id: string): TownDef | undefined; // any town, hand-drawn or generated for this world
  upgrade?(w: WorldState): void; // bring an older save up to date with new places and people
  dungeons: Record<string, DungeonDef>; // underground levels generated fresh for each world
  wilds: Record<string, WildDef>; // outdoor places generated per world, repopulated as it changes
}

export function runDay(w: WorldState, content: Content) {
  w.day++;
  const rng = new Rng(w);
  runRules(w, rng, content.rules);

  // Unanswered requests expire, and the world remembers you weren't there.
  for (const npc of Object.values(w.npcs)) {
    const req = npc.request;
    if (!npc.alive || !req) continue;
    const def = content.requests[req.kind];
    if (req.progress >= def.goal) continue; // done, awaiting the player's return
    if (w.day > req.deadline) {
      delete npc.request;
      def.onExpire({ w, rng, npc }, req);
      if (req.accepted) {
        remember(w, npc, { weight: -8, text: `you gave ${npc.name} your word, and broke it`, id: `broke:${npc.id}:${w.day}` });
        record(w, `You gave ${npc.name} your word, and broke it.`);
      }
    }
  }
  if (w.day % 30 === 0) tidy(w);
}

/**
 * Keep saves small over a long life: the long dead keep their name and story but let go of their
 * memories, friendships and gossip; the living forget news nobody tells any more.
 */
export function tidy(w: WorldState) {
  const buried = new Map(w.graves.map((g) => [g.npc, g.day]));
  const longGone = new Set(Object.values(w.npcs).filter((n) => !n.alive && w.day - (buried.get(n.id) ?? 0) > 30).map((n) => n.id));
  const current = new Set(w.news.map((n) => n.id));
  for (const n of Object.values(w.npcs)) {
    if (longGone.has(n.id)) {
      n.memories = [];
      n.bonds = {};
      delete n.knows;
      continue;
    }
    for (const id of Object.keys(n.bonds)) if (longGone.has(id)) delete n.bonds[id];
    if (n.knows) n.knows = n.knows.filter((id) => current.has(id));
  }
}

/** Complete a request: reward, memories, and clear it. Returns lines to show the player. */
export function completeRequest(w: WorldState, content: Content, npc: NPC): string[] {
  const req = npc.request;
  if (!req) return [];
  delete npc.request;
  return content.requests[req.kind].onComplete({ w, rng: new Rng(w), npc }, req);
}
