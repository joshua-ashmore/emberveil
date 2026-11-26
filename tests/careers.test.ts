import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choose, startConversation } from '../src/game/conversation.ts';
import { careerOf, TRADES } from '../src/game/careers.ts';
import { useOption } from '../src/game/scene/use.ts';
import { newGame, walkBeside } from './helpers.ts';

const keys = (c: { choices: Array<{ key: string; enabled: boolean }> }) => c.choices.filter((x) => x.enabled).map((x) => x.key);

test('every trade has a master somewhere, and ranks that pay more as you rise', () => {
  const g = newGame(71);
  const roles = new Set(Object.values(g.w.npcs).map((n) => n.role));
  for (const t of TRADES) {
    assert.ok(t.roles.some((r) => roles.has(r)), `${t.id} has a master`);
    for (let i = 1; i < t.ranks.length; i++) assert.ok(t.ranks[i].pay > t.ranks[i - 1].pay, `${t.id} pays more at rank ${i}`);
  }
});

test('taken on at the forge: shifts pay, and turning up earns a promotion and the discount', () => {
  const g = newGame(72, 'millbrook', 9 * 60);
  const smith = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'millbrook')!;
  smith.opinion = 20;
  assert.ok(walkBeside(g, smith.id));
  assert.ok(keys(startConversation(g, smith.id)).includes('career:hire'));
  choose(g, smith.id, 'career:hire');
  assert.equal(careerOf(g.w)?.trade, 'smithy');
  let gold = g.w.player.gold;
  for (let day = 0; day < 6; day++) {
    g.w.minute = 9 * 60;
    smith.location = 'millbrook';
    g.getScene()!.syncPeople(true);
    if (!walkBeside(g, smith.id)) assert.fail('beside the smith');
    assert.ok(keys(startConversation(g, smith.id)).includes('career:shift'), `shift on day ${day}`);
    choose(g, smith.id, 'career:shift');
    assert.ok(g.w.player.gold > gold, 'paid');
    gold = g.w.player.gold;
    assert.ok(!keys(startConversation(g, smith.id)).includes('career:shift'), 'once a day');
    g.advance(1);
  }
  assert.ok(careerOf(g.w)!.rank >= 1, 'promoted');
});

test('work a shift by using the place itself: the forge', () => {
  const g = newGame(73, 'millbrook', 9 * 60);
  const smith = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'millbrook')!;
  smith.opinion = 20;
  walkBeside(g, smith.id);
  choose(g, smith.id, 'career:hire');
  g.w.player.career!.lastShift = g.w.day - 1;
  if (g.w.player.inside) g.leaveBuilding();
  const s = g.getScene()!;
  const door = s.doors.g;
  [s.px, s.py] = [s.doorFronts.g.x, s.doorFronts.g.y];
  const gold = g.w.player.gold;
  assert.ok(useOption(s, door.x, door.y, 'shift'), 'the forge door offers a shift');
  assert.ok(g.w.player.gold > gold);
});

test('stop turning up and you are put back a rank, then let go', () => {
  const g = newGame(74, 'millbrook', 9 * 60);
  const smith = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'millbrook')!;
  smith.opinion = 20;
  walkBeside(g, smith.id);
  choose(g, smith.id, 'career:hire');
  g.w.player.career!.rank = 1;
  g.w.player.career!.standing = 8;
  g.advance(7);
  assert.equal(careerOf(g.w)?.rank, 0, 'demoted');
  g.advance(8);
  assert.equal(careerOf(g.w), undefined, 'let go');
});

test('a big job from your master, a move to a rival smith, and an apprentice of your own', () => {
  const g = newGame(75, 'millbrook', 9 * 60);
  const smith = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'millbrook')!;
  smith.opinion = 30;
  walkBeside(g, smith.id);
  choose(g, smith.id, 'career:hire');
  const c = careerOf(g.w)!;
  c.rank = 1;
  assert.ok(keys(startConversation(g, smith.id)).includes('career:quest'));
  choose(g, smith.id, 'career:quest');
  assert.equal(c.quest?.kind, 'shifts');
  for (let i = 0; i < 3; i++) {
    g.w.minute = 9 * 60;
    c.lastShift = g.w.day - 1;
    choose(g, smith.id, 'career:shift');
  }
  const gold = g.w.player.gold;
  choose(g, smith.id, 'career:report');
  assert.equal(c.quest, undefined, 'done');
  assert.ok(g.w.player.gold >= gold + 20, 'paid for the big job');

  // Highmoor's smith would have you, at the same rank.
  const rival = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'highmoor');
  if (rival) {
    rival.opinion = 25;
    rival.location = g.w.player.location = 'highmoor';
    g.getScene();
    assert.ok(keys(startConversation(g, rival.id)).includes('career:transfer'));
    choose(g, rival.id, 'career:transfer');
    assert.equal(careerOf(g.w)!.employer, rival.id);
    assert.equal(careerOf(g.w)!.rank, 1, 'kept your rank');
    assert.ok(smith.memories.some((m) => /left me/.test(m.text)), 'the old master minds');
  }
});

test('a master takes an apprentice, who learns the trade from your shifts', () => {
  const g = newGame(76, 'millbrook', 9 * 60);
  const smith = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'millbrook')!;
  smith.opinion = 30;
  walkBeside(g, smith.id);
  choose(g, smith.id, 'career:hire');
  const c = careerOf(g.w)!;
  c.rank = 3;
  const lad = Object.values(g.w.npcs).find((n) => n.alive && n.home === 'millbrook' && n.age >= 13 && n.age <= 25 && n.role !== 'smith')!;
  assert.ok(lad, 'someone young in Millbrook');
  lad.opinion = 20;
  lad.location = 'millbrook';
  assert.ok(keys(startConversation(g, lad.id)).includes('career:apprentice'));
  choose(g, lad.id, 'career:apprentice');
  for (let i = 0; i < 12; i++) {
    g.w.minute = 9 * 60;
    c.lastShift = g.w.day - 1;
    smith.location = 'millbrook';
    choose(g, smith.id, 'career:shift');
  }
  assert.equal(lad.role, 'smith', 'a smith in their own right');
  assert.equal(c.apprentice, undefined);
});

test('people too: walking into someone only says who they are; E offers talk, trade, your shift, or worse', async () => {
  const { useOption, useTarget } = await import('../src/game/scene/use.ts');
  const g = newGame(77, 'millbrook', 10 * 60);
  const smith = Object.values(g.w.npcs).find((n) => n.role === 'smith' && n.home === 'millbrook')!;
  walkBeside(g, smith.id);
  const s = g.getScene()!;
  const a = s.actors.find((x) => x.id === smith.id)!;
  g.perform(() => s.move(a.x - s.px, a.y - s.py));
  assert.equal(s.opening, undefined, 'no conversation just from walking into them');
  const u = useTarget(s)!;
  assert.equal(u.name, smith.name);
  const ks = u.options.map((o) => o.key);
  assert.equal(ks[0], 'talk');
  assert.ok(ks.includes('trade') && ks.includes('examine') && ks.includes('shove'));
  assert.ok(u.options.some((o) => o.key === 'pickpocket' && o.confirm), 'the bad ideas ask first');
  useOption(s, a.x, a.y, 'talk');
  assert.deepEqual(s.opening, { talk: smith.id });
});

test('talking: a greeting, then you ask — one answer at a time, greyed out once there is nothing new', async () => {
  const { startConversation: start, choose: pick } = await import('../src/game/conversation.ts');
  const g = newGame(78, 'millbrook', 10 * 60);
  const n = Object.values(g.w.npcs).find((x) => x.alive && x.location === 'millbrook' && x.role === 'innkeeper')!;
  const c = start(g, n.id);
  assert.ok(c.lines.length <= 3, `a greeting, not a speech: ${c.lines.join(' / ')}`);
  // Hear every piece of news they have, one per question.
  let asked = 0;
  while (keys(start(g, n.id)).includes('ask:news') && asked < 20) {
    const r = pick(g, n.id, 'ask:news');
    assert.equal(r.lines.filter((l) => l.startsWith('"')).length, 1, 'one item per ask');
    asked++;
  }
  const news = start(g, n.id).choices.find((x) => x.key === 'ask:news')!;
  assert.equal(news.enabled, false, 'nothing new: greyed out');
  assert.match(news.label, /nothing you haven't heard/);
  // The same for how they are.
  for (let i = 0; i < 10 && keys(start(g, n.id)).includes('ask:life'); i++) pick(g, n.id, 'ask:life');
  assert.ok(!keys(start(g, n.id)).includes('ask:life'));
  // Something new happens: they've news again.
  g.w.news.push({ id: 99999, day: g.w.day, location: 'millbrook', text: 'The mill wheel cracked in the night.', heard: false } as never);
  (n.knows ??= []).push(99999);
  assert.ok(keys(start(g, n.id)).includes('ask:news'), 'fresh news, fresh question');
});
