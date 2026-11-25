// The Old Barrow: five levels, generated fresh for every world from its seed.
// The restless dead grow more numerous as the barrow threat rises.

import type { DungeonDef, MonsterSpec } from '../../engine/map.ts';
import type { WorldState } from '../../engine/types.ts';
import { news, progressRequests, record } from '../../engine/world.ts';

const FOES: Array<Omit<MonsterSpec, 'hp' | 'attack' | 'gold'>> = [
  { name: 'a shambling corpse', glyph: 'z' },
  { name: 'a skeletal hound', glyph: 'h' },
  { name: 'a barrow-wight', glyph: 'w' },
  { name: "a grave-robber's ghost", glyph: 'g' },
];

/** Shared by the text `delve` command and the map, so both routes end the same way. */
export function clearBarrow(w: WorldState): string[] {
  w.flags.barrowCleared = true;
  w.threats.barrow = 0;
  w.player.gold += 40;
  progressRequests(w, 'barrow');
  w.player.goods['shard:barrow'] = 1;
  record(w, 'You went down into the Old Barrow and laid the Barrow-King to rest, and took the ember shard from his crown.');
  news(w, 'millbrook', 'The Old Barrow has gone quiet. They say someone went down and put the dead king back to sleep.');
  return ['The Barrow-King crumbles to dust. Among the grave-goods you find 40 gold — and set in his crown, a shard of something warm: an ember shard.'];
}

export const barrow: DungeonDef = {
  id: 'barrow',
  levels: 5,
  exitTo: 'millbrook',
  monsters(w, level, rng) {
    if (w.flags.barrowCleared) return [];
    const out: MonsterSpec[] = [];
    const count = 1 + level + Math.floor(w.threats.barrow / 30);
    for (let i = 0; i < count; i++) {
      const kind = FOES[Math.min(FOES.length - 1, level - 1 + (rng.chance(0.3) ? 1 : 0))];
      out.push({ ...kind, hp: 5 + level * 3, attack: 1 + level, gold: rng.int(1, 4) * level });
    }
    if (level === 5) out.push({ name: 'the Barrow-King', glyph: 'K', hp: 53, attack: 9, gold: 0, boss: true });
    return out;
  },
  onBossKilled: clearBarrow,
};
