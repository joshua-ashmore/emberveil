// The ordinary folk of the valley: the shepherds, bakers, carters, millers and netmakers who fill the
// houses between the people you meet first. Generated per world, real to the simulation like anyone else.

import { Rng } from '../engine/rng.ts';
import type { NPC, WorldState } from '../engine/types.ts';
import { makeNpc } from './names.ts';

interface Household {
  town: string;
  spot: string;
  adults: string[]; // roles; two adults make a married couple
  children?: number;
}

const HOUSEHOLDS: Household[] = [
  { town: 'ashford', spot: 'e', adults: ['shepherd', 'weaver'], children: 1 },
  { town: 'ashford', spot: 'g', adults: ['labourer', 'labourer'] },
  { town: 'ashford', spot: 'j', adults: ['woodcutter'] },
  { town: 'millbrook', spot: 'a', adults: ['baker', 'baker'], children: 2 },
  { town: 'millbrook', spot: 'b', adults: ['carter'] },
  { town: 'millbrook', spot: 'c', adults: ['guard', 'labourer'] },
  { town: 'millbrook', spot: 'd', adults: ['miller', 'miller'], children: 1 },
  { town: 'millbrook', spot: 'e', adults: ['fisher'] },
  { town: 'thornwick', spot: 'd', adults: ['netmaker', 'netmaker'], children: 1 },
  { town: 'thornwick', spot: 'g', adults: ['woodcutter'] },
];

/** Fill the towns' houses. Idempotent: a world (or an old save) gets them once. */
export function addTownsfolk(w: WorldState) {
  if (w.flags.townsfolk) return;
  w.flags.townsfolk = true;
  const rng = new Rng({ rngState: (w.seed ^ 0xf01c5) >>> 0 });
  for (const h of HOUSEHOLDS) {
    if (!w.locations[h.town]) continue;
    const adults: NPC[] = h.adults.map((role, i) =>
      makeNpc(w, rng, { role, home: h.town, age: role === 'fisher' && i === 0 && h.adults.length === 1 ? rng.int(55, 66) : rng.int(22, 50) }),
    );
    if (adults.length === 2) {
      const [a, b] = adults;
      a.spouse = b.id;
      b.spouse = a.id;
      a.bonds[b.id] = 70 + rng.int(0, 15);
      b.bonds[a.id] = a.bonds[b.id];
    }
    const kids: NPC[] = [];
    for (let k = 0; k < (h.children ?? 0); k++) {
      const age = rng.int(4, 13);
      kids.push(makeNpc(w, rng, { role: 'child', home: h.town, age, born: w.day - age * 5, kin: adults.map((a) => a.id), traits: ['child'] }));
    }
    for (const n of [...adults, ...kids]) w.homes[n.id] = h.spot;
    // Neighbours know each other a little.
    const town = Object.values(w.npcs).filter((n) => n.home === h.town && n.alive && !n.status.includes('bandit'));
    for (const n of adults) {
      for (const o of town) {
        if (o === n || n.bonds[o.id] !== undefined) continue;
        n.bonds[o.id] = rng.int(5, 35);
        o.bonds[n.id] ??= rng.int(5, 35);
      }
    }
  }
}
