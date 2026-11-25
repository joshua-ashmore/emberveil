// Titles: what people come to call you. Earned by what you do, not by grinding — and each one makes you a
// little harder to kill, because a valley that believes in you looks after you.

import type { WorldState } from '../engine/types.ts';
import { record, reputation } from '../engine/world.ts';

const stat = (w: WorldState, k: string) => (w.flags[`stat:${k}`] as number) ?? 0;

interface Title {
  name: string;
  check: (w: WorldState) => boolean;
  hp: number;
  attack: number;
}

const TITLES: Title[] = [
  { name: 'Friend of Ashford', check: (w) => reputation(w, 'ashford') >= 25, hp: 5, attack: 0 },
  { name: 'Friend of Millbrook', check: (w) => reputation(w, 'millbrook') >= 25, hp: 5, attack: 0 },
  { name: 'Friend of Thornwick', check: (w) => reputation(w, 'thornwick') >= 25, hp: 5, attack: 0 },
  { name: 'Wolfbane', check: (w) => stat(w, 'wolves') >= 8, hp: 3, attack: 1 },
  { name: 'Warden of the Valley', check: (w) => !!w.flags['deed:defended'], hp: 5, attack: 1 },
  { name: 'Bane of the Hollow', check: (w) => !!w.flags['deed:hollow'], hp: 5, attack: 1 },
  { name: 'Barrow-warden', check: (w) => !!w.flags.barrowCleared, hp: 5, attack: 0 },
  { name: 'Ember-quencher', check: (w) => !!w.flags.deepCleared, hp: 5, attack: 0 },
  { name: 'Peacemaker', check: (w) => stat(w, 'peace') >= 2, hp: 5, attack: 0 },
  { name: "Healer's Hand", check: (w) => stat(w, 'cured') >= 3, hp: 5, attack: 0 },
  { name: 'Keeper of the Veil', check: (w) => !!w.flags.veilSealed, hp: 10, attack: 0 },
];

/** Award any titles newly earned. Returns lines to tell the player. */
export function checkTitles(w: WorldState): string[] {
  const p = w.player;
  const out: string[] = [];
  for (const t of TITLES) {
    if (p.titles.includes(t.name) || !t.check(w)) continue;
    p.titles.push(t.name);
    p.maxHp += t.hp;
    p.hp += t.hp;
    p.attack += t.attack;
    record(w, `Folk began to call you ${t.name}.`);
    out.push(`✦ Folk have begun to call you “${t.name}”. (+${t.hp} health${t.attack ? `, +${t.attack} attack` : ''})`);
  }
  return out;
}
