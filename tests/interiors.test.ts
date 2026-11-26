import { test } from 'node:test';
import { useOption } from '../src/game/scene/use.ts';
import assert from 'node:assert/strict';
import { generateInterior, INSIDE_WALK } from '../src/engine/interior.ts';
import type { BuildingKind } from '../src/engine/interior.ts';
import { DIRS, distanceField } from '../src/engine/map.ts';
import { Game } from '../src/game/game.ts';
import { content, newGame, walkTo } from './helpers.ts';

const KINDS: BuildingKind[] = ['cottage', 'farmhouse', 'healer', 'weaver', 'hunter', 'barn', 'inn', 'forge', 'chapel', 'hall', 'guardhouse', 'mill', 'longhouse', 'smokehouse'];

test('every kind of interior: all of it reachable from the door, with beds, seats and work', () => {
  for (const kind of KINDS) {
    for (let seed = 1; seed <= 40; seed++) {
      const p = generateInterior(seed * 7919, kind);
      const g = p.grid;
      const f = distanceField(g, p.inside, (x, y) => INSIDE_WALK.has(g.get(x, y)));
      g.cells.forEach((c, i) => {
        if (INSIDE_WALK.has(c) && c !== 'E') assert.ok(f[i] >= 0, `${kind}/${seed}: cell ${i % g.w},${Math.floor(i / g.w)} (${c}) cut off`);
      });
      for (const s of [...p.beds, ...p.seats, ...p.work]) assert.ok(INSIDE_WALK.has(g.get(s.x, s.y)), `${kind}/${seed}: spot on furniture`);
      assert.ok(p.seats.length && p.work.length, `${kind}/${seed}: somewhere to sit and work`);
      if (!['barn', 'smokehouse', 'chapel'].includes(kind)) assert.ok(p.beds.length, `${kind}/${seed}: no beds`);
    }
  }
});

test('every building in every town has a door you can reach, and roofs keep people out of sight', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    for (const loc of ['ashford', 'millbrook', 'thornwick']) {
      const g = newGame(seed, loc, 12 * 60);
      const s = g.getScene()!;
      const f = distanceField(s.grid, { x: s.px, y: s.py }, (x, y) => s.passable(x, y));
      for (const pt of Object.keys(s.buildings)) {
        if (s.burned(pt)) continue;
        assert.ok(s.doors[pt], `${loc}/${pt} has a door`);
        assert.ok(f[s.grid.idx(s.doorFronts[pt].x, s.doorFronts[pt].y)] >= 0, `${loc}/${pt} door reachable (seed ${seed})`);
      }
      for (const a of s.actors) assert.ok(s.passable(a.x, a.y), `${a.id} is standing on a roof`);
    }
  }
});

test('at night people are home in bed; you can walk in, and back out where you came in', () => {
  const g = newGame(21, 'ashford', 23 * 60 + 30);
  const s = g.getScene()!;
  assert.equal(s.indoors.get('bram'), 'a', 'Bram is home');
  assert.ok(!s.actors.some((a) => a.id === 'bram'));
  s.unlocked.add(`${s.doors.a.x},${s.doors.a.y}`); // as if you'd picked the lock
  walkTo(g, s.doors.a, 200);
  const inside = g.getScene()!;
  assert.equal(inside.kind, 'interior');
  assert.equal(g.w.player.inside, 'a');
  const bram = inside.actors.find((a) => a.id === 'bram')!;
  assert.ok(bram, 'Bram is in there');
  assert.equal(inside.grid.get(bram.x, bram.y), 'B', 'asleep in bed');
  assert.ok(inside.pickups.some((p) => p.kind === 'box'), 'and his strongbox');
  walkTo(g, inside.plan!.entrance, 80);
  const out = g.getScene()!;
  assert.equal(out, s);
  assert.equal(g.w.player.inside, undefined);
  assert.ok(Math.abs(out.px - s.doors.a.x) + Math.abs(out.py - s.doors.a.y) <= 2, 'on the doorstep (or just beside it, if someone is in the way)');
});

test('people come and go while you are inside, and the town keeps time', () => {
  const g = newGame(21, 'millbrook', 6 * 60 + 30);
  const s = g.getScene()!;
  walkTo(g, s.doors.i, 300);
  const inn = g.getScene()!;
  assert.equal(inn.kind, 'interior');
  const seen = new Set<string>();
  const before = g.w.minute;
  for (let i = 0; i < 60; i++) {
    g.perform(() => inn.wait());
    for (const a of inn.actors) seen.add(a.id);
  }
  assert.ok(g.w.minute > before + 500 || g.w.day > 1, 'time passed');
  assert.ok(seen.size >= 2, `someone came or went (${[...seen]})`);
  for (const a of inn.actors) assert.ok(inn.passable(a.x, a.y));
});

test('a save made indoors loads indoors', () => {
  const g = newGame(8, 'millbrook', 13 * 60);
  const s = g.getScene()!;
  walkTo(g, s.doors.g, 300);
  assert.equal(g.getScene()!.kind, 'interior');
  const g2 = Game.fromJSON(g.toJSON(), content);
  const s2 = g2.getScene()!;
  assert.equal(s2.kind, 'interior');
  assert.equal(s2.building, 'g');
  walkTo(g2, s2.plan!.entrance, 80);
  assert.equal(g2.getScene()!.kind, 'town');
});

test('the forge and the inn counter still trade from inside', () => {
  const g = newGame(8, 'millbrook', 12 * 60);
  const s = g.getScene()!;
  walkTo(g, s.doors.g, 300);
  const forge = g.getScene()!;
  const f = forge.grid.cells.indexOf('F');
  assert.ok(f >= 0, 'there is a forge');
  walkTo(g, { x: f % forge.grid.w, y: Math.floor(f / forge.grid.w) }, 60);
  const fx = f % forge.grid.w;
  const fy = Math.floor(f / forge.grid.w);
  const dir = DIRS.find(([dx, dy]) => forge.px + dx === fx && forge.py + dy === fy) ?? DIRS.find(([dx, dy]) => forge.grid.get(forge.px + dx, forge.py + dy) === 'F');
  assert.ok(dir, 'beside the forge');
  forge.move(dir![0], dir![1]);
  assert.equal(forge.opening, undefined, 'walking into it does nothing by itself');
  forge.interact();
  assert.deepEqual(forge.opening, { use: { x: forge.px + dir![0], y: forge.py + dir![1] } });
  assert.ok(useOption(forge, forge.px + dir![0], forge.py + dir![1], 'trade'));
  assert.deepEqual(forge.opening, { shop: 'smithy' });
});

test('you come in through the wall you walked up to: the door inside faces the same way as outside', () => {
  for (const seed of [1, 2, 3]) {
    for (const loc of ['ashford', 'millbrook', 'thornwick', 'highmoor']) {
      const g = newGame(seed, loc, 12 * 60);
      const town = g.getScene()!;
      for (const pt of Object.keys(town.doors)) {
        const door = town.doors[pt];
        const front = town.doorFronts[pt];
        const out = { x: front.x - door.x, y: front.y - door.y };
        [town.px, town.py] = [front.x, front.y];
        g.enterBuilding(pt);
        const s = g.getScene()!;
        const e = s.plan!.entrance;
        // Outside the door, inside the building: the same direction as on the street.
        assert.equal(s.grid.get(e.x + out.x, e.y + out.y), ' ', `${loc} ${pt}: door faces ${JSON.stringify(out)}`);
        assert.equal(s.grid.get(e.x - out.x, e.y - out.y), s.grid.get(s.plan!.inside.x, s.plan!.inside.y));
        g.leaveBuilding();
      }
    }
  }
});
