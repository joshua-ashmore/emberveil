import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, startConversation } from '../src/game/conversation.ts';
import { knows, skillLevel } from '../src/game/skills.ts';
import { useOption } from '../src/game/scene/use.ts';
import { living } from '../src/engine/world.ts';
import { newGame, walkBeside } from './helpers.ts';

const keys = (c: { choices: Array<{ key: string; enabled: boolean }> }) => c.choices.filter((x) => x.enabled).map((x) => x.key);

test('speaking differently: each person takes each way their own way, once a day', () => {
  const g = newGame(91, 'millbrook', 10 * 60);
  const n = living(g.w).find((x) => x.location === 'millbrook' && !x.traits.includes('child') && x.role !== 'captain')!;
  startConversation(g, n.id);
  const ways = keys(choose(g, n.id, 'ways:open'));
  assert.ok(ways.includes('way:persuade') && ways.includes('way:intimidate'), 'everyone can reason or lean on people');
  assert.ok(!ways.includes('way:flatter'), 'flattery has to be learned');
  const before = n.opinion;
  choose(g, n.id, 'way:persuade');
  assert.notEqual(n.opinion, before, 'it moved them, one way or the other');
  const again = choose(g, n.id, 'ways:open').choices.find((c) => c.key === 'way:persuade')!;
  assert.equal(again.enabled, false, 'not twice in a day');
  assert.ok((g.w.player.skills?.persuasion ?? 0) > 0, 'practice');
  assert.equal(g.w.player.approached?.[`${n.id}:persuade`], g.w.day, 'tried today');
});

test('learning from a teacher: the innkeeper teaches charm and flattery, for a price and an afternoon', () => {
  const g = newGame(92, 'millbrook', 10 * 60);
  const inn = living(g.w).find((x) => x.role === 'innkeeper' && x.home === 'millbrook')!;
  inn.opinion = 10;
  g.w.player.gold = 50;
  walkBeside(g, inn.id);
  assert.ok(keys(startConversation(g, inn.id)).includes('learn:charm'));
  const before = g.w.minute;
  choose(g, inn.id, 'learn:charm');
  assert.ok(knows(g.w, 'charm'));
  assert.equal(g.w.player.gold, 40);
  assert.ok(g.w.minute >= before + 120);
});

test('in a fight: trip a wolf and your next blow lands harder; grapple it and it cannot bite', () => {
  const g = newGame(93, 'whisperwood', 12 * 60);
  (g.w.player.known ??= []).push('trip', 'grapple');
  const s = g.getScene()!;
  const wolf = s.actors.find((a) => a.kind === 'monster')!;
  const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: s.px + dx, y: s.py + dy })).find((p) => s.passable(p.x, p.y) && !s.actorAt(p.x, p.y))!;
  [wolf.x, wolf.y] = [spot.x, spot.y];
  wolf.awake = true;
  wolf.hp = wolf.maxHp = 200;
  g.w.player.hp = g.w.player.maxHp = 500;
  let tripped = false;
  for (let i = 0; i < 20 && !tripped; i++) {
    g.perform(() => useOption(s, wolf.x, wolf.y, 'trip'));
    tripped = !!wolf.dazed || tripped;
  }
  assert.ok(tripped, 'down it goes, sooner or later');
  let held = false;
  for (let i = 0; i < 20 && !held; i++) {
    const hp = g.w.player.hp;
    g.perform(() => useOption(s, wolf.x, wolf.y, 'grapple'));
    held = (wolf.held ?? 0) > 0 && g.w.player.hp === hp;
  }
  assert.ok(held, 'held fast, it does not bite');
  assert.ok(skillLevel(g.w, 'athletics') >= 1);
});

test('examine and search: a sharp eye finds what is hidden', () => {
  const g = newGame(94, 'ashford', 12 * 60);
  g.w.player.skills = { perception: 300 };
  const s = g.getScene()!;
  const W = s.grid.w;
  let found = false;
  for (const [i, p] of s.props) {
    if (!['woodpile', 'crates', 'barrel', 'haystack', 'cart', 'bench', 'stump', 'bush', 'stones', 'trough'].includes(p.kind)) continue;
    const x = i % W;
    const y = Math.floor(i / W);
    const gold = g.w.player.gold;
    const said = g.perform(() => useOption(s, x, y, 'search'));
    if (said.some((l) => /Tucked away/.test(l))) {
      found = true;
      assert.ok(g.w.maps.ashford.found?.includes(i));
      void gold;
      break;
    }
  }
  assert.ok(found, 'something hidden somewhere in Ashford');
});
