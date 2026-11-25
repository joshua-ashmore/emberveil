import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIRS, PASSABLE, distanceField } from '../src/engine/map.ts';
import { newGame } from './helpers.ts';

/** A sensible player: heads for the stairs (or the boss), fights what blocks it, retreats to rest when low. */
function clears(dungeon: string, seed: number, hp: number, attack: number): boolean {
  const g = newGame(seed);
  const p = g.w.player;
  p.maxHp = p.hp = hp;
  p.attack = attack;
  g.w.player.location = dungeon;
  delete p.pos;
  let rests = 0;
  for (let turn = 0; turn < 4000; turn++) {
    const s = g.getScene();
    if (!s || p.location !== dungeon) return false;
    if (g.w.flags.barrowCleared && dungeon === 'barrow') return true;
    if (g.w.flags.deepCleared && dungeon === 'emberdeep') return true;
    if (p.hp < p.maxHp * 0.25) {
      if (++rests > 6) return false;
      p.hp = p.maxHp;
      for (const a of s.actors) if (a.kind === 'monster') a.hp = a.maxHp;
      continue;
    }
    const foe = s.actors.find((a) => a.kind === 'monster' && Math.abs(a.x - s.px) + Math.abs(a.y - s.py) === 1);
    if (foe) {
      g.perform(() => s.move(foe.x - s.px, foe.y - s.py));
      continue;
    }
    const boss = s.actors.find((a) => a.boss);
    const di = s.grid.cells.indexOf('>');
    const goal = boss ?? (di >= 0 ? { x: di % s.grid.w, y: Math.floor(di / s.grid.w) } : undefined);
    if (!goal) return false;
    const f = distanceField(s.grid, goal, (x, y) => PASSABLE.has(s.grid.get(x, y)) || (x === goal.x && y === goal.y));
    const d = f[s.grid.idx(s.px, s.py)];
    const step = DIRS.find(([a, b]) => f[s.grid.idx(s.px + a, s.py + b)] === d - 1);
    g.perform(() => (step ? s.move(step[0], step[1]) : s.wait()));
  }
  return false;
}

for (const dungeon of ['barrow', 'emberdeep']) {
  test(`${dungeon}: unprepared players fail, well-equipped ones succeed`, () => {
    const seeds = Array.from({ length: 12 }, (_, i) => (i + 1) * 13);
    const fresh = seeds.filter((s) => clears(dungeon, s, 30, 4)).length;
    const geared = seeds.filter((s) => clears(dungeon, s, 60, 10)).length;
    assert.ok(fresh <= 2, `fresh cleared ${fresh}/12`);
    assert.ok(geared >= 10, `geared cleared ${geared}/12`);
  });
}
