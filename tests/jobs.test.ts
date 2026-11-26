import { test } from 'node:test';
import { useOption } from '../src/game/scene/use.ts';
import assert from 'node:assert/strict';
import { choose, startConversation } from '../src/game/conversation.ts';
import { accusation } from '../src/content/arson.ts';
import { living } from '../src/engine/world.ts';
import { lampCells, lamplighter } from '../src/game/scene/lamps.ts';
import { newGame, walkBeside } from './helpers.ts';

const keys = (c: { choices: Array<{ key: string; enabled: boolean }> }) => c.choices.filter((x) => x.enabled).map((x) => x.key);

test('a day of work in the fields: hours pass, gold and goodwill, and not twice in a day', () => {
  const g = newGame(61, 'ashford', 9 * 60);
  g.w.day = 40; // summer
  const farmer = living(g.w).find((n) => n.role === 'farmer' && n.location === 'ashford')!;
  assert.ok(walkBeside(g, farmer.id));
  const gold = g.w.player.gold;
  const before = g.w.minute;
  const c = startConversation(g, farmer.id);
  assert.ok(keys(c).includes('job:fields'));
  choose(g, farmer.id, 'job:fields');
  assert.equal(g.w.player.gold, gold + 5);
  assert.ok(g.w.minute >= before + 180);
  assert.ok(!keys(startConversation(g, farmer.id)).includes('job:fields'), 'once a day');
});

test('do the lamp rounds yourself and get paid when every lamp is lit', () => {
  const g = newGame(62, 'ashford', 18 * 60);
  const s = g.getScene()!;
  const keeper = lamplighter(s)!;
  assert.ok(walkBeside(g, keeper.id));
  assert.ok(keys(startConversation(g, keeper.id)).includes('job:lamps'));
  choose(g, keeper.id, 'job:lamps');
  const gold = g.w.player.gold;
  const W = s.grid.w;
  for (const i of lampCells(s)) {
    const lamp = { x: i % W, y: Math.floor(i / W) };
    const b = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: lamp.x + dx, y: lamp.y + dy, dx: -dx, dy: -dy })).find((p) => s.passable(p.x, p.y) && !s.actorAt(p.x, p.y))!;
    [s.px, s.py] = [b.x, b.y];
    if (!s.lit.has(i)) g.perform(() => useOption(s, lamp.x, lamp.y, 'lamp'));
  }
  assert.equal(s.lit.size, lampCells(s).length);
  assert.equal(g.w.player.gold, gold + 4);
});

test('a fire nobody saw you set: the law blames someone, and you can own up', () => {
  const g = newGame(63, 'ashford', 3 * 60); // the dead of night
  g.w.weather = 'clear';
  const s = g.getScene()!;
  const W = s.grid.w;
  const stack = [...s.props].find(([, p]) => p.kind === 'haystack' || p.kind === 'woodpile')!;
  const at = { x: stack[0] % W, y: Math.floor(stack[0] / W) };
  const b = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).find((p) => s.passable(p.x, p.y))!;
  s.actors = s.actors.filter((a) => a.kind !== 'npc'); // no one about
  [s.px, s.py] = [b.x, b.y];
  g.perform(() => s.burn());
  assert.equal(g.w.player.bounty?.ashford ?? 0, 0, 'unseen');
  for (let i = 0; i < 300 && s.blazes.size; i++) g.perform(() => s.wait());
  const a = accusation(g.w, 'ashford');
  assert.ok(a, 'someone is blamed');
  const law = g.w.npcs[a!.law];
  law.location = 'ashford';
  g.w.minute = 10 * 60;
  g.getScene()!.syncPeople(true);
  const suspect = g.w.npcs[a!.suspect];
  const before = suspect.opinion;
  assert.ok(keys(startConversation(g, law.id)).includes('confess-arson'));
  choose(g, law.id, 'confess-arson');
  assert.equal(accusation(g.w, 'ashford'), undefined, 'cleared');
  assert.ok((g.w.player.bounty?.ashford ?? 0) > 0, 'fined');
  assert.ok(suspect.opinion > before, 'grateful');
});

test('the night fires: stay up, see who it is, and tell the law (or keep their secret)', async () => {
  const { firebug, saveFirebug } = await import('../src/content/firebug.ts');
  const { firebugTarget } = await import('../src/game/scene/firebug.ts');
  const g = newGame(64, 'ashford', 23 * 60 + 40);
  g.w.weather = 'clear';
  const culprit = living(g.w).find((n) => n.location === 'ashford' && n.role === 'shepherd')!;
  saveFirebug(g.w, { loc: 'ashford', culprit: culprit.id, began: g.w.day - 6, fires: 1, last: g.w.day - 4 });
  const s = g.getScene()!;
  s.syncPeople(true);
  const target = firebugTarget(s)!;
  assert.ok(target !== undefined, 'something to burn tonight');
  // Wait by the target, where you'll see.
  const W = s.grid.w;
  const at = { x: target % W, y: Math.floor(target / W) };
  const spot = s.nearestFree({ x: at.x + 2, y: at.y }, true);
  [s.px, s.py] = [spot.x, spot.y];
  s.updateView();
  for (let i = 0; i < 40 && !firebug(g.w)!.seen; i++) g.perform(() => s.move(0, 0));
  assert.ok(firebug(g.w)!.seen, `you saw ${culprit.name} at it`);
  assert.equal(firebug(g.w)!.fires, 2);
  // Tell the law.
  const law = living(g.w).find((n) => n.role === 'elder' && n.home === 'ashford')!;
  law.location = 'ashford';
  const gold = g.w.player.gold;
  assert.ok(keys(startConversation(g, law.id)).includes('firebug-tell'));
  choose(g, law.id, 'firebug-tell');
  assert.equal(firebug(g.w)!.over, 'told');
  assert.equal(g.w.player.gold, gold + 15);
});

test('night fires while you are away: the lamplighter gets the blame; keep the secret and it stays that way', async () => {
  const { firebug, firebugFire, saveFirebug, keepFirebugSecret } = await import('../src/content/firebug.ts');
  const { lamplighterIn } = await import('../src/content/lamplighter.ts');
  const g = newGame(65, 'millbrook', 12 * 60);
  const keeper = lamplighterIn(g.w, 'ashford')!;
  const culprit = living(g.w).find((n) => n.home === 'ashford' && n.role === 'shepherd')!;
  saveFirebug(g.w, { loc: 'ashford', culprit: culprit.id, began: 1, fires: 1, last: 1 });
  firebugFire(g.w, firebug(g.w)!, 'a woodpile');
  assert.equal(accusation(g.w, 'ashford')?.suspect, keeper.id, 'the lamplighter is blamed');
  const f = firebug(g.w)!;
  f.seen = true;
  saveFirebug(g.w, f);
  keepFirebugSecret(g.w);
  assert.equal(firebug(g.w)!.over, 'kept');
});
