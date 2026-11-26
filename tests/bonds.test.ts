import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPropose, threadLine, threadOf } from '../src/game/bonds.ts';
import { recruit } from '../src/game/companion.ts';
import { choose } from '../src/game/conversation.ts';
import { moveTo, newGame } from './helpers.ts';

test('a companion opens up, their wish can be seen through, and then they might marry you', () => {
  const g = newGame(21, 'ashford', 9 * 60);
  const w = g.w;
  const tomas = w.npcs.tomas;
  tomas.traits = tomas.traits.filter((t) => t !== 'brave');
  w.flags.barrowCleared = true; // so the wish is to see the Greyfells
  tomas.opinion = 50;
  recruit(g, tomas);
  const t = threadOf(w, 'tomas')!;
  assert.equal(t.kind, 'highlands');
  assert.equal(threadLine(w, 'tomas'), undefined, 'not told yet');
  g.perform(() => g.advance(2));
  assert.equal(threadOf(w, 'tomas')!.stage, 'told');
  assert.match(threadLine(w, 'tomas')!, /Highmoor/);
  moveTo(g, 'highmoor');
  g.perform(() => {});
  assert.equal(threadOf(w, 'tomas')!.stage, 'done');
  tomas.opinion = 80;
  assert.ok(canPropose(g, tomas));
  choose(g, 'tomas', 'propose');
  assert.equal(w.player.spouse, 'tomas');
});

test('a companion whose kin went to the Hollow wants them brought home', () => {
  const g = newGame(22, 'ashford', 9 * 60);
  const w = g.w;
  w.npcs.bram.status.push('bandit');
  w.npcs.bram.location = 'hollow';
  w.npcs.tomas.opinion = 45;
  recruit(g, w.npcs.tomas);
  assert.equal(threadOf(w, 'tomas')!.kind, 'outlaw-kin');
});

test('a companion who fell out with someone long ago wants to make peace, and does', () => {
  const g = newGame(23, 'ashford', 9 * 60);
  const w = g.w;
  const tomas = w.npcs.tomas;
  const other = Object.values(w.npcs).find((n) => n.alive && n.home === 'ashford' && !tomas.kin.includes(n.id) && n.id !== 'tomas' && n.age >= 18)!;
  tomas.bonds[other.id] = -70;
  tomas.opinion = 50;
  recruit(g, tomas);
  const t = threadOf(w, 'tomas')!;
  assert.equal(t.kind, 'mend');
  assert.equal(t.target, other.id);
  g.perform(() => g.advance(2));
  assert.equal(threadOf(w, 'tomas')!.stage, 'told');
  assert.match(threadLine(w, 'tomas')!, new RegExp(`peace with ${other.name}`));
  other.location = w.player.location;
  g.perform(() => {});
  assert.equal(threadOf(w, 'tomas')!.stage, 'done');
  assert.ok(tomas.bonds[other.id] > 0, 'they made up');
});

test('a companion with a sweetheart tells them, and then is spoken for', () => {
  const g = newGame(24, 'ashford', 9 * 60);
  const w = g.w;
  const tomas = w.npcs.tomas;
  const other = Object.values(w.npcs).find((n) => n.alive && n.home === 'ashford' && !tomas.kin.includes(n.id) && n.id !== 'tomas' && n.age >= 18 && !n.spouse)!;
  for (const id of Object.keys(tomas.bonds)) if (tomas.bonds[id] < 0) tomas.bonds[id] = 0;
  tomas.bonds[other.id] = 85;
  tomas.opinion = 50;
  recruit(g, tomas);
  assert.equal(threadOf(w, 'tomas')!.kind, 'sweetheart');
  g.perform(() => g.advance(2));
  other.location = w.player.location;
  g.perform(() => {});
  assert.equal(threadOf(w, 'tomas')!.stage, 'done');
  tomas.opinion = 90;
  assert.equal(canPropose(g, tomas), false, 'spoken for');
});

test('a companion remarks on the people you pass', () => {
  const g = newGame(25, 'ashford', 10 * 60);
  const w = g.w;
  w.npcs.tomas.opinion = 50;
  recruit(g, w.npcs.tomas);
  const scene = g.getScene()!;
  scene.addCompanion(false);
  const lines: string[] = [];
  for (let i = 0; i < 600 && !lines.some((l) => l.startsWith('Tomas:')); i++) {
    lines.push(...g.perform(() => scene.wait()));
  }
  assert.ok(lines.some((l) => l.startsWith('Tomas:')), 'Tomas says something as you go');
});
