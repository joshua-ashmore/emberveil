import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runDay } from '../src/engine/sim.ts';
import { living } from '../src/engine/world.ts';
import { content } from './helpers.ts';

function idle(seed: number, days: number) {
  const w = content.createWorld(seed);
  w.player.location = 'nowhere-in-particular';
  for (let d = 0; d < days; d++) runDay(w, content);
  return w;
}

test('an idle world stays alive and eventful for its first 100 days', () => {
  let pop = 0, deaths = 0, weddings = 0, veil = 0;
  const N = 25;
  for (let s = 1; s <= N; s++) {
    const w = idle(s, 100);
    pop += living(w).filter((n) => !n.status.includes('bandit')).length;
    deaths += Object.values(w.npcs).filter((n) => !n.alive).length;
    weddings += (w.flags['stat:weddings'] as number) ?? 0;
    veil += w.threats.veil;
  }
  assert.ok(pop / N > 14, `population ${pop / N}`);
  assert.ok(deaths / N < 6, `deaths ${deaths / N}`);
  assert.ok(weddings / N > 0.4, `weddings ${weddings / N}`);
  assert.ok(veil / N < 35, `veil ${veil / N}`);
});

test('left alone, the Emberveil eventually burns the valley', () => {
  let burned = 0;
  for (let s = 1; s <= 10; s++) if (idle(s, 500).ended?.reason === 'burned') burned++;
  assert.ok(burned >= 8, `burned in ${burned}/10`);
});

test('the same seed always makes the same history', () => {
  const a = idle(77, 120);
  idle(5, 200); // another world in between must leave no trace
  const b = idle(77, 120);
  assert.deepEqual(a.news.map((n) => n.text), b.news.map((n) => n.text));
});

test('saves stay small over a long life: the long dead let go of their memories', () => {
  const w = idle(9, 330);
  const json = JSON.stringify(w); // ~50 people in four towns: about 150 KB at day 330
  assert.ok(json.length < 220_000, `save is ${(json.length / 1024).toFixed(0)} KB`);
  const buried = new Map(w.graves.map((g) => [g.npc, g.day]));
  for (const n of Object.values(w.npcs)) {
    if (!n.alive && w.day - (buried.get(n.id) ?? w.day) > 60) assert.equal(n.memories.length, 0, `${n.name} still remembers`);
  }
});

test('after the ending, the valley lives on: hard years, but villages recover', () => {
  const homes = (w: ReturnType<typeof idle>) => ['ashford', 'millbrook', 'thornwick'].reduce((a, id) => a + Object.values(w.npcs).filter((n) => n.alive && n.home === id && n.location === id).length, 0);
  const samples: number[] = [];
  for (let seed = 1; seed <= 6; seed++) {
    const w = content.createWorld(seed);
    w.player.location = 'nowhere-in-particular';
    w.flags.veilSealed = true;
    w.threats.veil = 0;
    for (let d = 1; d <= 800; d++) {
      runDay(w, content);
      if (d >= 300 && d % 50 === 0) samples.push(homes(w));
    }
  }
  const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
  assert.ok(avg >= 15, `villagers at home averaged ${avg.toFixed(1)}`);
  assert.ok(Math.min(...samples) >= 5, `a valley fell to ${Math.min(...samples)}`);
});

test('the chronicle reads the life you led', async () => {
  const { lifeOf, writeChronicle } = await import('../src/content/chronicle.ts');
  const w = content.createWorld(41);
  w.player.outlaw = 50;
  assert.equal(lifeOf(w).kind, 'outlaw');
  w.player.outlaw = 0;
  w.flags.drakeSlain = w.flags.barrowCleared = w.flags.deepCleared = true;
  assert.equal(lifeOf(w).kind, 'hero');
  w.ended = { day: w.day, reason: 'retired', text: '' };
  const c = writeChronicle(w);
  assert.match(c.title, /Hero of the Valley/);
  assert.ok(c.sections.some((s) => s.heading === 'Afterwards'));
});
