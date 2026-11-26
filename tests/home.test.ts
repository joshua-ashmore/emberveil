import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose } from '../src/game/conversation.ts';
import { HOUSE, owns, stashOf } from '../src/game/home.ts';
import { runDay } from '../src/engine/sim.ts';
import { tag } from '../src/engine/world.ts';
import { content, moveTo, newGame, walkBeside, walkTo } from './helpers.ts';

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

test('a house with a life: trophies on the wall, a garden, thieves for a fat stash, a friend who moves in', () => {
  const g = newGame(12, 'ashford', 10 * 60);
  const w = g.w;
  w.flags['house:ashford'] = HOUSE;
  w.player.home = 'ashford';
  w.player.goods['drake-scale'] = 1;
  w.flags.barrowCleared = true;
  w.flags['furnish:ashford'] = 'bed,garden';
  const town = g.getScene()!;
  [town.px, town.py] = [town.doorFronts[HOUSE].x, town.doorFronts[HOUSE].y];
  g.enterBuilding(HOUSE);
  const s = g.getScene()!;
  assert.equal(s.plan!.trophies?.length, 2, 'trophies hang on the wall');
  assert.match(s.describe(s.plan!.trophies![0].x, s.plan!.trophies![0].y) ?? '', /scale|circlet/);
  g.leaveBuilding();
  // Away for a while: the garden grows; a stash this fat gets noticed.
  stashOf(w, 'ashford').gold = 200;
  moveTo(g, 'millbrook');
  for (let d = 0; d < 200 && (d < 12 || stashOf(w, 'ashford').gold === 200); d++) runDay(w, content);
  assert.ok((stashOf(w, 'ashford').food ?? 0) >= 5, 'the garden grew');
  assert.ok(stashOf(w, 'ashford').gold < 200, 'thieves came');
  // A companion who likes you can move in.
  const tomas = w.npcs.tomas;
  tomas.opinion = 70;
  tomas.location = 'millbrook';
  w.player.companion = 'tomas';
  tag(tomas, 'companion');
  choose(g, 'tomas', 'move-in');
  assert.equal(w.homes.tomas, HOUSE);
  assert.equal(w.flags['housemate:ashford'], 'tomas');
});
