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
