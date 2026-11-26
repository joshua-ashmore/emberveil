import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose } from '../src/game/conversation.ts';
import { oreFlowing } from '../src/game/gear.ts';
import { reputation } from '../src/engine/world.ts';
import { runDay } from '../src/engine/sim.ts';
import { Rng } from '../src/engine/rng.ts';
import { content, moveTo, newGame } from './helpers.ts';

test('the ore price: back Highmoor and Millbrook minds; leave it and the carts stop', () => {
  const g = newGame(31, 'highmoor', 10 * 60);
  const w = g.w;
  w.flags.oreDispute = w.day;
  const elder = Object.values(w.npcs).find((n) => n.home === 'highmoor' && n.role === 'elder')!;
  const [hm, mb] = [reputation(w, 'highmoor'), reputation(w, 'millbrook')];
  choose(g, elder.id, 'dl:ore-highmoor');
  assert.equal(w.flags.oreDeal, 'highmoor');
  assert.ok(reputation(w, 'highmoor') > hm && reputation(w, 'millbrook') < mb);
  // Another world, nobody settles it.
  const g2 = newGame(32);
  g2.w.flags.oreDispute = g2.w.day;
  g2.w.threats.pass = 5;
  for (let d = 0; d < 27; d++) runDay(g2.w, content);
  assert.ok(!oreFlowing(g2.w), 'the carts stopped');
});

test('pay the brigands and the road clears — until they come back for more', () => {
  const g = newGame(33);
  const w = g.w;
  w.threats.pass = 50;
  w.player.gold = 200;
  moveTo(g, 'pass');
  g.exec('parley');
  assert.ok(w.threats.pass <= 5);
  assert.ok(!g.getScene()!.actors.some((a) => a.glyph === 'b'));
  for (let d = 0; d < 31; d++) runDay(w, content);
  assert.ok(w.threats.pass >= 25, 'back for more');
});

test('a deserter in the woods: turn them in, let them go, or talk them round', () => {
  for (const [choice, check] of [
    ['dl:desert-turn', (n: { location: string; home: string }) => n.location === 'millbrook'],
    ['dl:desert-keep', (n: { location: string; home: string }) => n.home === 'thornwick'],
    ['dl:desert-persuade', (n: { location: string; home: string }) => n.location === 'millbrook'],
  ] as const) {
    const g = newGame(34);
    const w = g.w;
    w.day = 30;
    const guard = Object.values(w.npcs).find((n) => n.role === 'guard' && n.home === 'millbrook')!;
    content.rules.find((r) => r.id === 'deserter')!.fire({ w, rng: new Rng(w) });
    assert.ok(guard.status.includes('deserter'), 'the guard deserted');
    moveTo(g, 'whisperwood');
    assert.ok(g.getScene()!.actors.some((a) => a.id === guard.id), 'hiding in the wood');
    guard.opinion = 10;
    choose(g, guard.id, choice);
    assert.ok(!guard.status.includes('deserter'));
    assert.ok(check(guard), choice);
  }
});
