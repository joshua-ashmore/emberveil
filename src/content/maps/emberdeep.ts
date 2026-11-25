// The Ember Deep: natural caverns under the hill above Thornwick, four levels, generated per world.
// Warm rock, ash, and the things that like it — and at the bottom, the Ember Heart, which keeps one
// of the three shards of the Emberveil.

import type { DungeonDef, MonsterSpec } from '../../engine/map.ts';
import { news, record } from '../../engine/world.ts';

const FOES: Array<Omit<MonsterSpec, 'hp' | 'attack' | 'gold'>> = [
  { name: 'a cave spider', glyph: 'a' },
  { name: 'a cave bat', glyph: 'v', flees: 0.5 },
  { name: 'an ash-slime', glyph: 'j' },
  { name: 'a fire imp', glyph: 'i' },
];

export const emberdeep: DungeonDef = {
  id: 'emberdeep',
  levels: 4,
  style: 'caves',
  exitTo: 'thornwick',
  monsters(w, level, rng) {
    if (w.player.goods['shard:deep'] || w.flags.deepCleared) return [];
    const out: MonsterSpec[] = [];
    const count = 2 + level + Math.floor((w.threats.veil ?? 0) / 30);
    for (let i = 0; i < count; i++) {
      const kind = FOES[Math.min(FOES.length - 1, level - 1 + (rng.chance(0.35) ? 1 : 0) - (rng.chance(0.3) ? 1 : 0))] ?? FOES[0];
      out.push({ ...kind, hp: 6 + level * 3, attack: 2 + level, gold: rng.int(1, 5) * level });
    }
    if (level === 4) out.push({ name: 'the Ember Heart', glyph: 'Ω', hp: 60, attack: 9, gold: 30, boss: true });
    return out;
  },
  onBossKilled(w) {
    w.flags.deepCleared = true;
    w.player.goods['shard:deep'] = 1;
    record(w, 'You went down into the Ember Deep and put out the Ember Heart, and took the shard it guarded.');
    news(w, 'thornwick', 'The hill above Thornwick has gone cold. Whatever burned in the Ember Deep is out.');
    return ['The Ember Heart gutters, flares, and goes out. In the cooling ash lies a shard of something that is still warm — an ember shard.'];
  },
};
