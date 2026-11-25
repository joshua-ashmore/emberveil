// The Hollow: a bandit camp in a ravine, generated once per world. Who's there comes straight from the
// simulation — its strength sets how many cutthroats stand guard, villagers who fled to it appear by name
// (hostile if they hate you, willing to talk if not), and the chief waits in the great tent.

import { generateCamp } from '../../engine/map.ts';
import type { MonsterSpec, Point, WildDef } from '../../engine/map.ts';
import type { NPC } from '../../engine/types.ts';
import { clamp, is, kill, living, news, progressRequests } from '../../engine/world.ts';
import { breakHollow, leaderOf } from '../rules/threats.ts';

const initial = (n: NPC) => n.name.split(' ').pop()![0].toUpperCase();

export const hollow: WildDef = {
  id: 'hollow',
  sight: { day: 12, night: 6 },
  layout: (seed) => generateCamp(seed, 64, 20, 'whisperwood'),
  populationKey: (w) => `day${w.day}:${w.threats.bandits > 0 ? 'camp' : 'empty'}:${w.flags.leader ?? ''}:${(w.player.outlaw ?? 0) >= 25 ? 'friend' : ''}`,
  populate(w, rng, layout) {
    const b = w.threats.bandits;
    const leader = leaderOf(w);
    const shard = !w.player.goods['shard:hollow'] && !leader?.alive ? [{ ...layout.features.leader, kind: 'shard' as const, id: 'shard:hollow' }] : [];
    const outlaws = living(w).filter((n) => is(n, 'bandit') && n !== leader);
    const fence = outlaws.filter((n) => n.role === 'fence').map((n) => n.id);
    // Known as a friend of the outlaws: the camp lets you walk in.
    if ((w.player.outlaw ?? 0) >= 25 && !w.flags['deed:hollow']) {
      return { monsters: [], friends: [...outlaws.map((n) => n.id), ...(leader?.alive ? [leader.id] : [])], pickups: shard };
    }
    if (b <= 0) return { monsters: [], pickups: shard, friends: fence };
    const monsters: Array<MonsterSpec & { npc?: string; at?: Point }> = [];
    const guards = clamp(Math.round(b / 9), 1, 10);
    for (let i = 0; i < guards; i++) {
      monsters.push({ name: 'a Hollow cutthroat', glyph: 'b', hp: Math.round(8 + b / 10), attack: Math.round(3 + b / 20), gold: rng.int(2, 6), flees: 0.2 });
    }
    for (const o of outlaws.filter((o) => o.opinion < -20 && o.role !== 'fence')) {
      monsters.push({ name: o.name, glyph: initial(o), hp: 16, attack: 5, gold: rng.int(3, 8), npc: o.id });
    }
    if (leader?.alive) {
      monsters.push({ name: `${leader.name}, chief of the Hollow`, glyph: initial(leader), hp: 30, attack: 7, gold: 15, npc: leader.id, boss: true, at: layout.features.leader });
    }
    return { monsters, friends: outlaws.filter((o) => o.opinion >= -20 || o.role === 'fence').map((o) => o.id), pickups: shard };
  },
  onKill(w, m) {
    if (m.boss && m.npc) {
      const n = w.npcs[m.npc];
      w.pending = { kind: 'mercy', npc: n.id, prompt: `${n.name} lies beaten at your feet. Will you SPARE or KILL them?` };
      return [w.pending.prompt];
    }
    if (m.npc) {
      const n = w.npcs[m.npc];
      kill(w, n, 'cut down at the Hollow', { byPlayer: true });
      news(w, n.home, `${n.name}, who ran off to the Hollow, was killed when it was attacked.`);
      w.threats.bandits = clamp(w.threats.bandits - 4);
      return [`You know that face: ${n.name}, once of ${w.locations[n.home]?.name ?? 'the hills'}. They don't get up.`];
    }
    w.threats.bandits = clamp(w.threats.bandits - 5);
    w.player.outlaw = Math.max(0, (w.player.outlaw ?? 0) - 3);
    progressRequests(w, 'bandits');
    return [];
  },
  onCleared(w) {
    return w.pending || w.threats.bandits <= 0 ? [] : breakHollow(w);
  },
  onPickup() {
    return '';
  },
};
