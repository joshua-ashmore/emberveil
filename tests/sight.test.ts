import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, moveTo } from './helpers.ts';

test('you see ahead of you, not behind; what you cannot see you may hear', () => {
  const g = newGame(81, 'whisperwood', 12 * 60);
  const s = g.getScene()!;
  const wolf = s.actors.find((a) => a.kind === 'monster')!;
  assert.ok(wolf, 'a wolf in the wood');
  // Put the wolf four steps behind you, in the open, and face away.
  const spot = [[0, 4], [4, 0], [0, -4], [-4, 0]].map(([dx, dy]) => ({ x: s.px + dx, y: s.py + dy, dx, dy })).find((p) => s.passable(p.x, p.y) && !s.actorAt(p.x, p.y))!;
  [wolf.x, wolf.y] = [spot.x, spot.y];
  wolf.awake = true;
  s.facing = [-Math.sign(spot.dx), -Math.sign(spot.dy)];
  s.updateView();
  assert.ok(!s.inSight().includes(wolf), 'behind you: not seen');
  assert.ok(s.heard.some((h) => h.id === wolf.id && h.kind === 'beast'), 'but heard');
  s.facing = [Math.sign(spot.dx), Math.sign(spot.dy)];
  s.updateView();
  assert.ok(s.inSight().includes(wolf), 'turn round and there it is');
  assert.ok(!s.heard.some((h) => h.id === wolf.id), 'seen, not just heard');
});

test('at night you see by lamplight and your own torch; underground only by your torch', () => {
  const g = newGame(82, 'ashford', 23 * 60 + 30);
  const s = g.getScene()!;
  s.updateView();
  const lit = (r: number) => {
    let n = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (s.sees(s.px + dx, s.py + dy)) n++;
    return n;
  };
  const before = lit(6);
  g.perform(() => g.exec('torch'));
  assert.ok(g.w.player.torch?.lit, 'torch lit');
  assert.ok(lit(6) > before, `a torch shows more (${before} → ${lit(6)})`);
  assert.equal(g.w.player.goods.torch, 2, 'one used');

  moveTo(g, 'barrow');
  g.w.player.torch!.lit = false;
  const d = g.getScene()!;
  d.updateView();
  let dark = 0;
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (d.sees(d.px + dx, d.py + dy)) dark++;
  g.perform(() => g.exec('torch'));
  d.updateView();
  let bright = 0;
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) if (d.sees(d.px + dx, d.py + dy)) bright++;
  assert.ok(dark <= 21, `in the dark you see only what's beside you (${dark})`);
  assert.ok(bright > dark * 1.8, `a torch lights the passage (${bright})`);
});

test('a torch burns down', () => {
  const g = newGame(83, 'ashford', 20 * 60);
  g.perform(() => g.exec('torch'));
  const said = g.perform(() => g.tick(4 * 60 + 1));
  assert.equal(g.w.player.torch, undefined);
  assert.ok(said.some((l) => /gutters/.test(l)));
});
