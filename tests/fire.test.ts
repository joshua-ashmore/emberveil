import { test } from 'node:test';
import { useOption } from '../src/game/scene/use.ts';
import assert from 'node:assert/strict';
import { living } from '../src/engine/world.ts';
import { lampCells, lamplighter } from '../src/game/scene/lamps.ts';
import { burnTarget } from '../src/game/scene/fire.ts';
import { newGame } from './helpers.ts';

test('street lamps are lit at night and out by day, and you can light or snuff one', () => {
  const night = newGame(51, 'ashford', 21 * 60);
  const s = night.getScene()!;
  const all = lampCells(s);
  assert.ok(all.length >= 6, 'the town has lamps');
  assert.ok(lamplighter(s), 'someone keeps them');
  assert.equal(s.lit.size, all.length, 'all lit at night');
  const day = newGame(51, 'ashford', 12 * 60);
  assert.equal(day.getScene()!.lit.size, 0, 'out by day');

  // Walk into one: it goes out; again, and it's lit.
  const i = all[0];
  const W = s.grid.w;
  const lamp = { x: i % W, y: Math.floor(i / W) };
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: lamp.x + dx, y: lamp.y + dy, dx: -dx, dy: -dy })).find((p) => s.passable(p.x, p.y))!;
  [s.px, s.py] = [beside.x, beside.y];
  night.perform(() => s.move(beside.dx, beside.dy));
  assert.ok(s.lit.has(i), 'walking into it does nothing');
  night.perform(() => useOption(s, lamp.x, lamp.y, 'lamp'));
  assert.ok(!s.lit.has(i), 'snuffed');
  night.perform(() => useOption(s, lamp.x, lamp.y, 'lamp'));
  assert.ok(s.lit.has(i), 'lit again');
});

test('the lamplighter goes round at dusk lighting the lamps', () => {
  const g = newGame(52, 'ashford', 19 * 60 + 10);
  const s = g.getScene()!;
  assert.equal(s.lit.size, 0);
  const keeper = lamplighter(s)!;
  assert.match(s.activity(keeper).label, /lighting the street lamps/);
  for (let i = 0; i < 200 && s.lit.size === 0; i++) g.perform(() => s.move(0, 0));
  assert.ok(s.lit.size > 0, 'some lamps lit');
});

test('waiting through the evening, the lamplighter still gets round every lamp', () => {
  const g = newGame(56, 'ashford', 19 * 60);
  const s = g.getScene()!;
  const all = lampCells(s).length;
  for (let i = 0; i < 18 && s.lit.size < all; i++) g.perform(() => s.wait()); // ten minutes a go: three hours
  assert.equal(s.lit.size, all, `all ${all} lit, not ${s.lit.size}`);
});

test('wait until night, and the lamps are lit when you look up', () => {
  const g = newGame(57, 'ashford', 12 * 60);
  const s = g.getScene()!;
  assert.equal(s.lit.size, 0);
  g.perform(() => g.exec('wait until night'));
  assert.equal(g.getScene()!.lit.size, lampCells(s).length);
});

test('set a haystack alight: it spreads, the town fetches water, and arson is a crime', () => {
  const g = newGame(53, 'ashford', 11 * 60);
  g.w.weather = 'clear';
  const s = g.getScene()!;
  const W = s.grid.w;
  const stack = [...s.props].find(([, p]) => p.kind === 'haystack' || p.kind === 'woodpile')!;
  const at = { x: stack[0] % W, y: Math.floor(stack[0] / W) };
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).find((p) => s.passable(p.x, p.y))!;
  [s.px, s.py] = [beside.x, beside.y];
  s.updateView();
  const target = burnTarget(s)!;
  assert.ok(target, 'something to burn');
  g.perform(() => s.burn());
  assert.ok(s.blazes.size >= 1, 'it caught');
  // Stand back and let the town deal with it.
  [s.px, s.py] = [s.points.w.x, s.points.w.y + 2];
  let fetching = false;
  for (let i = 0; i < 60 && s.blazes.size; i++) {
    g.perform(() => s.wait());
    if (s.actors.some((a) => a.bucket) || living(g.w).some((n) => n.location === 'ashford' && /water/.test(s.activity(n).label))) fetching = true;
  }
  assert.ok(fetching, 'someone fetched water');
  for (let i = 0; i < 200 && s.blazes.size; i++) g.perform(() => s.wait());
  assert.equal(s.blazes.size, 0, 'burned out or put out');
  assert.ok(Object.keys(g.w.maps.ashford.ash ?? {}).length > 0, 'ash where the haystack stood');
  // It stays ash when you come back.
  g.w.player.location = 'millbrook';
  g.getScene();
  g.w.player.location = 'ashford';
  delete g.w.player.pos;
  const back = g.getScene()!;
  assert.equal(back.props.get(stack[0])?.kind, 'ash');
});

test('rain puts out a fire, and nothing catches in a downpour', () => {
  const g = newGame(54, 'ashford', 11 * 60);
  const s = g.getScene()!;
  const W = s.grid.w;
  const stack = [...s.props].find(([, p]) => p.kind === 'woodpile' || p.kind === 'haystack')!;
  const at = { x: stack[0] % W, y: Math.floor(stack[0] / W) };
  const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).find((p) => s.passable(p.x, p.y))!;
  [s.px, s.py] = [beside.x, beside.y];
  g.w.weather = 'rain';
  const said = g.perform(() => s.burn());
  assert.equal(s.blazes.size, 0);
  assert.ok(said.some((l) => /won't catch/.test(l)));
});

test('a house set alight in plain sight: a fine, and the town turns out to save it', () => {
  const g = newGame(55, 'ashford', 11 * 60);
  g.w.weather = 'clear';
  const s = g.getScene()!;
  const pt = Object.keys(s.doorFronts).find((p) => p !== 'd')!;
  // Clear anything flammable beside the wall so it's the house that catches.
  const f = s.doorFronts[pt];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s.props.delete(s.grid.idx(f.x + dx, f.y + dy));
  [s.px, s.py] = [f.x, f.y];
  // Someone's watching.
  const n = living(g.w).find((x) => x.location === 'ashford' && x.age >= 18 && s.actors.some((a) => a.id === x.id))!;
  const a = s.actors.find((x) => x.id === n.id)!;
  [a.x, a.y] = [f.x + 2, f.y];
  s.updateView();
  assert.ok(burnTarget(s)?.pt, 'a wall to burn');
  g.perform(() => s.burn());
  assert.ok((g.w.player.bounty?.ashford ?? 0) > 0, 'arson is fined');
  assert.ok(s.fireAlarm, 'the bell rings');
  for (let i = 0; i < 300 && s.blazes.size; i++) g.perform(() => s.wait());
  assert.equal(s.blazes.size, 0);
});

test('hours passing off the map let a fire finish; you cannot rest or work through one', async () => {
  const { ignite } = await import('../src/game/scene/fire.ts');
  const g = newGame(58, 'ashford', 11 * 60);
  g.w.weather = 'clear';
  const s = g.getScene()!;
  const W = s.grid.w;
  const stack = [...s.props].find(([, p]) => p.kind === 'haystack' || p.kind === 'woodpile')!;
  ignite(s, { x: stack[0] % W, y: Math.floor(stack[0] / W), cell: stack[0] }, 60);
  const said = g.perform(() => g.exec('rest'));
  assert.ok(said.some((l) => /burning/.test(l)), 'no resting through a fire');
  g.tick(3 * 60); // three hours go by some other way
  g.getScene(); // the map catches up
  assert.equal(s.blazes.size, 0, 'the fire had its way');
  assert.equal(s.props.get(stack[0])?.kind, 'ash');
});

test('the night fires strike in the town you sleep in', async () => {
  const { firebug, saveFirebug } = await import('../src/content/firebug.ts');
  const g = newGame(59, 'ashford', 20 * 60);
  const culprit = living(g.w).find((n) => n.home === 'ashford' && n.role === 'shepherd')!;
  saveFirebug(g.w, { loc: 'ashford', culprit: culprit.id, began: g.w.day, fires: 1, last: g.w.day });
  for (let i = 0; i < 20 && firebug(g.w)!.fires < 2; i++) g.perform(() => g.exec('rest'));
  assert.ok(firebug(g.w)!.fires >= 2, 'a fire while you slept');
});
