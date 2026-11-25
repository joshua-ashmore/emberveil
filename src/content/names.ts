// Names and new people. Everyone born or arriving gets a name nobody living shares, a couple of traits,
// and a place in a family — so they're as real to the simulation as the people who started the game.

import type { Rng } from '../engine/rng.ts';
import type { NPC, WorldState } from '../engine/types.ts';

const NAMES = [
  'Alda', 'Bren', 'Cael', 'Dara', 'Edric', 'Fen', 'Gwen', 'Hob', 'Isla', 'Jory', 'Kit', 'Lark', 'Mab', 'Ned',
  'Orla', 'Piers', 'Quill', 'Rook', 'Sela', 'Tam', 'Una', 'Vale', 'Wynn', 'Yara', 'Ash', 'Brin', 'Cora', 'Dunn',
  'Elsa', 'Finn', 'Greta', 'Hal', 'Ivo', 'Jessa', 'Kell', 'Lio', 'Moss', 'Nell', 'Oswin', 'Pip', 'Rhea', 'Sim',
  'Tilda', 'Ulf', 'Vera', 'Wat', 'Agna', 'Bede', 'Cass', 'Dov', 'Esk', 'Fay', 'Gil', 'Hesk', 'Ines', 'Joss',
];
const TRAITS = ['kind', 'proud', 'gossip', 'brave', 'desperate'];

export function newName(w: WorldState, rng: Rng): string {
  const taken = new Set(Object.values(w.npcs).map((n) => n.name.split(' ').pop()));
  const free = NAMES.filter((n) => !taken.has(n));
  return rng.pick(free.length ? free : NAMES)! + (free.length ? '' : ' the Younger');
}

/** Create a person and add them to the world. */
export function makeNpc(
  w: WorldState,
  rng: Rng,
  o: { role: string; home: string; age: number; name?: string; kin?: string[]; traits?: string[]; born?: number },
): NPC {
  const id = `n${w.nextId++}`;
  const traits = o.traits ?? [rng.pick(TRAITS)!, ...(rng.chance(0.4) ? [rng.pick(TRAITS)!] : [])].filter((t, i, a) => a.indexOf(t) === i);
  const npc: NPC = {
    id,
    name: o.name ?? newName(w, rng),
    role: o.role,
    home: o.home,
    location: o.home,
    alive: true,
    traits,
    status: [],
    opinion: 0,
    mood: 60,
    memories: [],
    bonds: {},
    age: o.age,
    kin: o.kin ?? [],
  };
  if (o.born !== undefined) npc.born = o.born;
  for (const k of npc.kin) {
    npc.bonds[k] = 80;
    const rel = w.npcs[k];
    if (rel) {
      rel.bonds[id] = 80;
      if (!rel.kin.includes(id)) rel.kin.push(id);
    }
  }
  w.npcs[id] = npc;
  return npc;
}
