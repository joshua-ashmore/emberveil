import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, startConversation } from '../src/game/conversation.ts';
import { living } from '../src/engine/world.ts';
import { awarenessOf, visibilityTo } from '../src/game/scene/stealth.ts';
import { newGame, moveTo } from './helpers.ts';

test('crouched in the dark behind someone, you are hard to see; standing in their face with a torch, you are not', () => {
  const g = newGame(111, 'ashford', 21 * 60);
  const s = g.getScene()!;
  const a = s.actors.find((x) => x.kind === 'npc')!;
  // Put them three steps east of you, looking east (away).
  const spot = s.nearestFree({ x: s.px + 3, y: s.py }, true);
  [a.x, a.y] = [spot.x, spot.y];
  s.facings.set(a.id, [Math.sign(a.x - s.px) || 1, 0]);
  g.w.player.sneaking = true;
  s.updateView();
  const hidden = visibilityTo(s, a);
  g.w.player.sneaking = false;
  g.perform(() => g.exec('torch'));
  s.facings.set(a.id, [-(Math.sign(a.x - s.px) || 1), 0]);
  s.updateView();
  const plain = visibilityTo(s, a);
  assert.ok(hidden < 0.15, `crouched in shadow, behind them: ${hidden.toFixed(2)}`);
  assert.ok(plain > 0.5, `torch-lit and facing them: ${plain.toFixed(2)}`);
});

test('sneak past a sleeping wolf without waking it; stomp past and it wakes', () => {
  const run = (sneak: boolean) => {
    const g = newGame(112, 'whisperwood', 2 * 60);
    g.w.player.sneaking = sneak;
    const s = g.getScene()!;
    const wolf = s.actors.find((x) => x.kind === 'monster')!;
    wolf.awake = false;
    const spot = s.nearestFree({ x: s.px + 4, y: s.py }, true);
    [wolf.x, wolf.y] = [spot.x, spot.y];
    s.facings.set(wolf.id, [Math.sign(s.px - wolf.x) || -1, 0]);
    for (let i = 0; i < 6; i++) g.perform(() => s.move(0, i % 2 ? 1 : -1));
    return wolf.awake || awarenessOf(s, wolf.id) >= 60;
  };
  assert.equal(run(true), false, 'crouched: it sleeps on');
  assert.equal(run(false), true, 'standing, with your footsteps: it wakes');
});

test('the fence takes on someone with light fingers, and pays for a clean job', () => {
  const g = newGame(113, 'hollow', 12 * 60);
  const fence = living(g.w).find((n) => n.role === 'fence')!;
  fence.location = 'hollow';
  fence.opinion = 10;
  g.w.player.outlaw = 4;
  g.getScene();
  const keys = () => startConversation(g, fence.id).choices.filter((c) => c.enabled).map((c) => c.key);
  assert.ok(keys().includes('guild:join'));
  choose(g, fence.id, 'guild:join');
  assert.equal(g.w.player.guild?.rank, 0);
  choose(g, fence.id, 'guild:contract');
  const job = g.w.player.guild!.contract!;
  assert.equal(job.kind, 'purses');
  job.done = job.need;
  const gold = g.w.player.gold;
  choose(g, fence.id, 'guild:report');
  assert.equal(g.w.player.gold, gold + job.reward);
  assert.equal(g.w.player.guild!.done, 1);
  void moveTo;
});
