import { test } from 'node:test';
import assert from 'node:assert/strict';
import { content, moveTo, newGame } from './helpers.ts';

test('over the pass: Highmoor and its people, the drake, the brigands', () => {
  const g = newGame(5);
  const w = g.w;
  assert.ok(w.locations.millbrook.exits.some((e) => e.to === 'pass'));
  assert.ok(Object.values(w.npcs).filter((n) => n.home === 'highmoor').length >= 7);
  assert.ok(w.threats.drake > 0 && w.threats.pass > 0);
  moveTo(g, 'highmoor');
  assert.equal(g.getScene()!.kind, 'town');
  moveTo(g, 'pass');
  const s = g.getScene()!;
  assert.equal(s.kind, 'wild');
  assert.deepEqual(s.exits.map((e) => e.to).sort(), ['highmoor', 'millbrook']);
});

test('clearing the brigands off the pass makes it safe', () => {
  const g = newGame(5);
  g.w.threats.pass = 12;
  moveTo(g, 'pass');
  const s = g.getScene()!;
  g.w.player.hp = g.w.player.maxHp = 999;
  g.w.player.attack = 50;
  for (const a of s.actors.filter((x) => x.glyph === 'b')) {
    a.x = s.px + 1;
    a.y = s.py;
    for (let i = 0; i < 10 && s.actors.includes(a); i++) g.perform(() => s.move(1, 0));
  }
  if (g.w.threats.pass <= 5) assert.ok(g.w.flags.passCleared);
  assert.ok(g.w.threats.pass < 12);
});

test('an old save gains the Greyfells', () => {
  const g = newGame(6);
  const w = structuredClone(g.w);
  for (const id of ['pass', 'highmoor', 'crag']) delete w.locations[id];
  w.locations.millbrook.exits = w.locations.millbrook.exits.filter((e) => e.to !== 'pass');
  content.upgrade!(w);
  assert.ok(w.locations.highmoor && w.locations.millbrook.exits.some((e) => e.to === 'pass'));
});

test('the valleys are bound together: Highmoor iron at the forge while the pass is open, the drake strays if ignored', async () => {
  const { oreFlowing, smithStock } = await import('../src/game/gear.ts');
  const { runDay } = await import('../src/engine/sim.ts');
  const g = newGame(8);
  g.w.threats.pass = 10;
  assert.ok(oreFlowing(g.w));
  const open = smithStock(g.w).length;
  g.w.threats.pass = 80;
  for (const k of Object.keys(g.w.flags)) if (k.startsWith('stock:')) delete g.w.flags[k];
  assert.ok(!oreFlowing(g.w));
  assert.ok(smithStock(g.w).length < open, 'fewer, plainer blades with the pass closed');
  g.w.threats.drake = 95;
  for (let d = 0; d < 60; d++) runDay(g.w, content);
  assert.ok(g.w.news.some((n) => /over the hills from the Greyfells/.test(n.text)), 'the drake came over the pass');
});
