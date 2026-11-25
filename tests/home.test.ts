import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose } from '../src/game/conversation.ts';
import { HOUSE, owns } from '../src/game/home.ts';
import { newGame, walkBeside, walkTo } from './helpers.ts';

test('a shift at the forge pays, and the smith remembers it; once a day', () => {
  const g = newGame(11, 'millbrook', 9 * 60);
  assert.ok(walkBeside(g, 'osric'));
  assert.equal(g.getScene()!.kind, 'interior');
  const gold = g.w.player.gold;
  const opinion = g.w.npcs.osric.opinion;
  g.exec('work');
  assert.ok(g.w.player.gold > gold, 'paid');
  assert.ok(g.w.npcs.osric.opinion > opinion, 'liked');
  const again = g.w.player.gold;
  g.exec('work');
  assert.equal(g.w.player.gold, again, 'once a day');
});

test('buy the empty house from the elder, furnish it, stash things in it', () => {
  const g = newGame(11, 'ashford', 10 * 60);
  g.w.player.gold = 200;
  assert.ok(walkBeside(g, 'edda'));
  choose(g, 'edda', 'settle');
  assert.ok(owns(g.w, 'ashford'));
  assert.equal(g.w.player.home, 'ashford');
  // Walk home and in.
  let s = g.getScene()!;
  if (s.kind === 'interior') (walkTo(g, s.plan!.entrance, 80), (s = g.getScene()!));
  assert.ok(walkTo(g, s.doors[HOUSE], 300));
  s = g.getScene()!;
  assert.equal(s.kind, 'interior');
  assert.equal(s.building, HOUSE);
  const bare = s.grid.cells.filter((c) => c === 'B').length;
  assert.equal(bare, 0, 'bare when bought');
  g.exec('furnish bed');
  g.exec('furnish table');
  s = g.getScene()!;
  assert.equal(s.grid.cells.filter((c) => c === 'B').length, 1);
  assert.ok(s.grid.cells.includes('N'));
  const gold = g.w.player.gold;
  g.exec('store gold 20');
  assert.equal(g.w.player.gold, gold - 20);
  g.exec('fetch gold 5');
  assert.equal(g.w.player.gold, gold - 15);
});
