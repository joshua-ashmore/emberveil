import { test } from 'node:test';
import assert from 'node:assert/strict';
import { living } from '../src/engine/world.ts';
import { beginOpening, openingStep } from '../src/game/opening.ts';
import { nextStep } from '../src/game/guide.ts';
import { newGame } from './helpers.ts';

test('the first hour: greet someone, buy food, take on a request, win a fight', () => {
  const g = newGame(31, 'ashford', 9 * 60);
  const w = g.w;
  beginOpening(g);
  assert.match(nextStep(g)!, /^1 of 4 · .* Stand beside them and press E/);

  const someone = w.npcs[w.flags.greeter as string];
  g.perform(() => g.exec(`talk ${someone.id}`));
  assert.match(openingStep(g)!, /^2 of 4 · Buy some food/);

  g.perform(() => g.exec('buy food 1'));
  const asker = living(w).find((n) => n.request && !n.request.accepted);
  if (asker) {
    assert.match(openingStep(g)!, /^3 of 4/);
    asker.location = w.player.location;
    g.perform(() => g.exec(`promise ${asker.id}`));
  }
  assert.match(openingStep(g)!, /^4 of 4 · Win a fight/);

  w.flags.firstWin = w.day;
  g.perform(() => {});
  assert.equal(openingStep(g), undefined, 'done');
  assert.ok(g.asides.some((l) => l.includes('found your feet')), 'said in the log, not in the conversation');
});

test('old saves and plain new games have no opening', () => {
  const g = newGame(32, 'ashford', 9 * 60);
  assert.equal(openingStep(g), undefined);
});
