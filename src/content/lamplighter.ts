// Who lights the lamps in each town: the first of the working folk, by trade, who lives there.

import type { NPC, WorldState } from '../engine/types.ts';
import { living } from '../engine/world.ts';

const WHO = ['labourer', 'apprentice', 'guard', 'farmhand', 'carter', 'netmaker', 'peddler', 'miner', 'shepherd', 'woodcutter', 'fisher', 'hunter'];

export function lamplighterIn(w: WorldState, loc: string): NPC | undefined {
  const folk = living(w)
    .filter((n) => n.home === loc && !n.traits.includes('child') && n.age >= 14 && !n.status.includes('bandit') && !n.status.includes('companion'))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const role of WHO) {
    const n = folk.find((x) => x.role === role);
    if (n) return n;
  }
  return undefined;
}
