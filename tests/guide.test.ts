import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, startConversation } from '../src/game/conversation.ts';
import { nextStep } from '../src/game/guide.ts';
import { moveTo, newGame } from './helpers.ts';

test('the guide walks you through the opening', () => {
  const g = newGame(31);
  assert.match(nextStep(g)!, /Bram wants a word/);
  startConversation(g, 'bram');
  choose(g, 'bram', 'promise');
  assert.match(nextStep(g)!, /Wolves at the flock: hunt the wolves/);
  g.w.npcs.bram.request!.progress = 1;
  assert.match(nextStep(g)!, /done — go back to Bram/);
  delete g.w.npcs.bram.request;
  for (const n of Object.values(g.w.npcs)) delete n.request;
  assert.match(nextStep(g)!, /Whisperwood/);
  moveTo(g, 'whisperwood');
  assert.match(nextStep(g)!, /Millbrook/);
});

test('trouble comes first: a fine, or your wounds', () => {
  const g = newGame(31, 'millbrook');
  g.w.player.bounty = { millbrook: 12 };
  assert.match(nextStep(g)!, /wanted in Millbrook/);
  g.w.player.bounty = {};
  g.w.player.hp = 3;
  assert.match(nextStep(g)!, /rest/);
});

test('once the Veil is known, the guide counts shards', () => {
  const g = newGame(31);
  for (const n of Object.values(g.w.npcs)) delete n.request;
  g.w.flags.veilKnown = true;
  g.w.player.goods['shard:barrow'] = 1;
  assert.match(nextStep(g)!, /1 of 3/);
});
