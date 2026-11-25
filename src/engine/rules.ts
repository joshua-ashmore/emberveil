// The rule (storylet) engine. Each rule is a small, independent "if the world looks like X,
// maybe do Y". Rules never reference each other — chains emerge because one rule's effects
// satisfy another rule's conditions. Adding content = appending rules; nothing else changes.

import type { Rng } from './rng.ts';
import type { Location, NPC, Request, WorldState } from './types.ts';

export type RuleScope = 'world' | 'location' | 'npc';

export interface RuleCtx {
  w: WorldState;
  rng: Rng;
  loc?: Location; // set for location-scoped rules
  npc?: NPC; // set for npc-scoped rules
}

export interface Rule {
  id: string;
  scope: RuleScope;
  /** Days before this rule can fire again for the same subject. */
  cooldown?: number;
  /** Probability per day once `when` passes. Default 1. */
  chance?: number | ((c: RuleCtx) => number);
  when?: (c: RuleCtx) => boolean;
  fire: (c: RuleCtx) => void;
}

/** Defines what a kind of request means: how it's described, completed and what ignoring it does. */
export interface RequestDef {
  title: string;
  goal: number; // progress needed to complete
  accepts?: 'food'; // giving this item to the asker counts as progress
  describe(w: WorldState, npc: NPC, req: Request): string;
  onComplete(c: RuleCtx & { npc: NPC }, req: Request): string[];
  onExpire(c: RuleCtx & { npc: NPC }, req: Request): void;
}

export function runRules(w: WorldState, rng: Rng, rules: Rule[]) {
  for (const rule of rules) {
    const subjects: Array<Partial<RuleCtx>> =
      rule.scope === 'world'
        ? [{}]
        : rule.scope === 'location'
          ? Object.values(w.locations).map((loc) => ({ loc }))
          : Object.values(w.npcs).map((npc) => ({ npc }));

    for (const s of subjects) {
      if (s.npc && !s.npc.alive) continue; // may have died earlier this tick
      const ctx: RuleCtx = { w, rng, ...s };
      const key = `${rule.id}:${s.loc?.id ?? s.npc?.id ?? 'world'}`;
      if ((w.cooldowns[key] ?? 0) > w.day) continue;
      if (rule.when && !rule.when(ctx)) continue;
      const p = typeof rule.chance === 'function' ? rule.chance(ctx) : (rule.chance ?? 1);
      if (p < 1 && !rng.chance(p)) continue;
      rule.fire(ctx);
      if (rule.cooldown) w.cooldowns[key] = w.day + rule.cooldown;
    }
  }
}
