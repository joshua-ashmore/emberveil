// Headless simulation: run the world for N days with a player who does nothing,
// and print its history. Use this to tune rules — if the world dies in 20 days or
// nothing happens in 100, the numbers need adjusting.
//
//   npm run sim -- 120 --seed=42
//   npm run sim -- 120 --runs=50     (summary statistics across many seeds)

import { content } from '../content/index.ts';
import { runDay } from '../engine/sim.ts';
import { living, villages } from '../engine/world.ts';

const days = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 90);
const seed = Number(process.argv.find((a) => a.startsWith('--seed='))?.split('=')[1] ?? 1);
const runs = Number(process.argv.find((a) => a.startsWith('--runs='))?.split('=')[1] ?? 1);

if (runs === 1) {
  const w = content.createWorld(seed);
  w.player.location = 'nowhere-in-particular';
  for (let i = 0; i < days; i++) runDay(w, content);
  for (const n of w.news) console.log(`Day ${String(n.day).padStart(3)} [${n.location}] ${n.text}`);
  console.log('\n--- After', days, 'days (seed', seed + ') ---');
  for (const v of villages(w)) console.log(`${v.name}: food ${v.food.toFixed(0)} safety ${v.safety.toFixed(0)} prosperity ${v.prosperity.toFixed(0)}`);
  console.log(`Bandits ${w.threats.bandits.toFixed(0)} · Barrow ${w.threats.barrow.toFixed(0)}`);
  const dead = Object.values(w.npcs).filter((n) => !n.alive);
  const born = Object.values(w.npcs).filter((n) => n.born !== undefined).length;
  const arrived = Object.values(w.npcs).filter((n) => n.id.startsWith('n') && n.born === undefined).length;
  console.log(`Population ${living(w).filter((n) => !n.status.includes('bandit')).length} (born ${born}, newcomers ${arrived})`);
  console.log(`Alive ${living(w).length}, dead: ${dead.map((n) => `${n.name} (${n.causeOfDeath})`).join('; ') || 'none'}`);
  console.log(`Outlaws: ${living(w).filter((n) => n.status.includes('bandit')).map((n) => n.name).join(', ') || 'none'}`);
  const stat = (k: string) => (w.flags[`stat:${k}`] as number) ?? 0;
  const couples = living(w).filter((n) => n.spouse && w.npcs[n.spouse].alive && n.id < n.spouse).map((n) => `${n.name} & ${w.npcs[n.spouse!].name}`);
  console.log(`Weddings ${stat('weddings')} · feuds started ${stat('feuds')} · feud killings ${stat('feudDeaths')}`);
  console.log(`Married now: ${couples.join(', ') || 'none'} · active feuds: ${w.feuds.map((f) => `${w.npcs[f.a].name}/${w.npcs[f.b].name} (${Math.round(f.heat)})`).join(', ') || 'none'}`);
} else {
  let deaths = 0, leaders = 0, starving = 0, outlaws = 0, weddings = 0, feuds = 0, feudDeaths = 0, pop = 0, births = 0, veil = 0, burned = 0;
  for (let s = 1; s <= runs; s++) {
    const w = content.createWorld(s);
    w.player.location = 'nowhere-in-particular';
    for (let i = 0; i < days; i++) runDay(w, content);
    deaths += Object.values(w.npcs).filter((n) => !n.alive).length;
    leaders += w.flags.leader ? 1 : 0;
    starving += villages(w).filter((v) => v.food < 20).length;
    outlaws += living(w).filter((n) => n.status.includes('bandit')).length;
    weddings += (w.flags['stat:weddings'] as number) ?? 0;
    pop += living(w).filter((n) => !n.status.includes('bandit')).length;
    births += Object.values(w.npcs).filter((n) => n.born !== undefined).length;
    veil += w.threats.veil ?? 0;
    burned += w.ended?.reason === 'burned' ? 1 : 0;
    feuds += (w.flags['stat:feuds'] as number) ?? 0;
    feudDeaths += (w.flags['stat:feudDeaths'] as number) ?? 0;
  }
  console.log(`${runs} worlds × ${days} days, player idle:`);
  console.log(`  Emberveil at end ${(veil / runs).toFixed(0)} · valley burned in ${burned}/${runs}`);
  const start = Object.values(content.createWorld(1).npcs).length;
  console.log(`  population at end ${(pop / runs).toFixed(1)} (started ${start}) · births ${(births / runs).toFixed(1)}`);
  console.log(`  avg weddings ${(weddings / runs).toFixed(2)} · feuds ${(feuds / runs).toFixed(2)} · feud killings ${(feudDeaths / runs).toFixed(2)}`);
  console.log(`  avg deaths ${(deaths / runs).toFixed(1)} · bandit chief rose in ${leaders}/${runs} · starving villages at end ${(starving / runs).toFixed(2)} · avg outlaws ${(outlaws / runs).toFixed(1)}`);
}
