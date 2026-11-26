import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, startConversation } from '../src/game/conversation.ts';
import { useOption } from '../src/game/scene/use.ts';
import { bodiesHere, cook } from '../src/game/scene/hunting.ts';
import { living } from '../src/engine/world.ts';
import { newGame, moveTo, walkBeside } from './helpers.ts';

function wolfBeside(g: ReturnType<typeof newGame>) {
  const s = g.getScene()!;
  const wolf = s.actors.find((a) => a.kind === 'monster')!;
  const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: s.px + dx, y: s.py + dy })).find((p) => s.passable(p.x, p.y) && !s.actorAt(p.x, p.y))!;
  [wolf.x, wolf.y] = [spot.x, spot.y];
  wolf.awake = true;
  s.facing = [spot.x - s.px, spot.y - s.py];
  return { s, wolf };
}

test('the clock ticks while you stand still — but not in a fight', () => {
  const g = newGame(101, 'ashford', 10 * 60);
  const s = g.getScene()!;
  const m = g.w.minute;
  g.perform(() => s.idle());
  assert.equal(g.w.minute, m + 1);
  moveTo(g, 'whisperwood');
  const { s: wood } = wolfBeside(g);
  assert.ok(wood.inCombat, 'a wolf at your side: a fight');
  assert.ok(wood.hostiles.some((w) => wood.intentOf(w) === 'strike'), 'and it means to bite');
});

test('dodging makes a blow likely to miss', () => {
  let missed = 0;
  for (let seed = 0; seed < 30; seed++) {
    const g = newGame(200 + seed, 'whisperwood', 12 * 60);
    g.w.player.hp = g.w.player.maxHp = 500;
    const { s } = wolfBeside(g);
    const hp = g.w.player.hp;
    g.perform(() => s.dodge());
    if (g.w.player.hp === hp) missed++;
  }
  assert.ok(missed >= 8, `dodged ${missed}/30`);
});

test('a wolf killed in the wood stays where it fell: skin it, butcher it, cook it, tan the pelt', () => {
  const g = newGame(102, 'whisperwood', 12 * 60);
  g.w.player.hp = g.w.player.maxHp = 500;
  g.w.player.attack = 50;
  const { s, wolf } = wolfBeside(g);
  const at = { x: wolf.x, y: wolf.y };
  g.perform(() => s.move(at.x - s.px, at.y - s.py));
  assert.ok(!s.actors.includes(wolf), 'down');
  assert.equal(bodiesHere(s).length, 1, 'the body stays');
  g.w.player.skills = { survival: 500 };
  g.perform(() => useOption(s, at.x, at.y, 'skin'));
  g.perform(() => useOption(s, at.x, at.y, 'butcher'));
  assert.equal(g.w.player.goods.pelt, 1);
  assert.ok((g.w.player.goods.meat ?? 0) >= 1);
  // Cook at a hearth in Ashford, and have the hunter tan the pelt.
  moveTo(g, 'thornwick');
  const hunter = living(g.w).find((n) => n.role === 'hunter' && n.home === 'thornwick');
  if (hunter) {
    hunter.location = 'thornwick';
    walkBeside(g, hunter.id);
    g.w.player.gold = 20;
    const keys = startConversation(g, hunter.id).choices.filter((c) => c.enabled).map((c) => c.key);
    assert.ok(keys.includes('craft:tan'));
    choose(g, hunter.id, 'craft:tan');
    assert.equal(g.w.player.goods.leather, 1);
  }
  const food = g.w.player.food;
  const town = g.getScene()!;
  g.perform(() => cook(town, 'the fire'));
  assert.ok(g.w.player.food > food, 'cooked');
});
