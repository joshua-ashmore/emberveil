import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openShop } from '../src/game/shop.ts';
import { bolted, foodPriceAt, patrolling } from '../src/game/standing.ts';
import { content } from './helpers.ts';
import { newGame } from './helpers.ts';
import { runDay } from '../src/engine/sim.ts';

test('the well liked pay less, the hated pay more, and regulars get a little off', () => {
  const g = newGame(7, 'millbrook', 12 * 60);
  const l = g.w.locations.millbrook;
  const base = foodPriceAt(g.w, l);
  for (const n of Object.values(g.w.npcs)) if (n.home === 'millbrook') n.opinion = 50;
  assert.ok(foodPriceAt(g.w, l) <= base);
  const liked = openShop(g, 'market')!.items.find((i) => i.label === 'Healing draught')!.price;
  assert.ok(liked < 12, `draught ${liked}`);
  for (const n of Object.values(g.w.npcs)) if (n.home === 'millbrook') n.opinion = -40;
  const hated = openShop(g, 'market')!.items.find((i) => i.label === 'Healing draught')!.price;
  assert.ok(hated > 12, `draught ${hated}`);
});

test('the innkeeper who loves you puts you up for nothing', () => {
  const g = newGame(7, 'millbrook', 20 * 60);
  g.w.npcs.marta.opinion = 60;
  g.w.npcs.marta.location = 'millbrook';
  g.w.player.gold = 0;
  g.w.player.hp = 5;
  g.exec('rest');
  assert.equal(g.w.player.hp, g.w.player.maxHp);
  assert.equal(g.w.player.gold, 0);
});

test('a robbed house is bolted day and night, and the watch walks at night', () => {
  const g = newGame(7, 'ashford', 12 * 60);
  const s = g.getScene()!;
  const pt = 'b';
  g.w.flags[`bolted:ashford:${pt}`] = g.w.day;
  g.w.flags['patrol:ashford'] = g.w.day + 10;
  assert.ok(bolted(g.w, 'ashford', pt));
  assert.ok(patrolling(g.w, 'ashford'));
  const door = s.doors[pt];
  assert.ok(s.isLocked(door.x, door.y), 'bolted at noon');
  // The law keeps watch late at night.
  g.w.minute = 23 * 60;
  const law = Object.values(g.w.npcs).find((n) => n.home === 'ashford' && n.role === 'elder')!;
  assert.notEqual(s.activity(law).label, 'on patrol'); // the elder sleeps; only captains and guards patrol
  const gm = newGame(7, 'millbrook', 23 * 60);
  gm.w.flags['patrol:millbrook'] = gm.w.day + 10;
  assert.equal(gm.getScene()!.activity(gm.w.npcs.hale).label, 'on patrol');
});

test('people who think the world of you give you things', () => {
  const g = newGame(9, 'ashford', 12 * 60);
  for (const n of Object.values(g.w.npcs)) if (n.home === 'ashford') n.opinion = 80;
  const before = g.w.player.food + g.w.player.gold + g.w.player.herbs + g.w.player.hp;
  for (let d = 0; d < 20; d++) runDay(g.w, content);
  assert.ok(g.w.news.some((n) => /pressed|slipped|gave you|sharpened|sent over/.test(n.text)), 'a gift');
  assert.ok(g.w.player.food + g.w.player.gold + g.w.player.herbs + g.w.player.hp >= before);
});
