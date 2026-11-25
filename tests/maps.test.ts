import { test } from 'node:test';
import assert from 'node:assert/strict';
import { townIds } from '../src/content/maps/index.ts';
import { PASSABLE, distanceField, generateCaves, generateLevel, parseTown } from '../src/engine/map.ts';
import { content } from './helpers.ts';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

test('every town: all named spots and roads out can be reached on foot', () => {
  for (const seed of SEEDS) {
    for (const id of townIds) {
      const def = content.townFor({ seed } as never, id)!;
      const { grid, points, exits } = parseTown(def);
      const dist = distanceField(grid, points[def.spawn], (x, y) => PASSABLE.has(grid.get(x, y)));
      for (const [m, p] of Object.entries(points)) assert.ok(dist[grid.idx(p.x, p.y)] >= 0, `${id} seed ${seed}: spot ${m} cut off`);
      for (const e of exits) assert.ok(dist[grid.idx(e.x, e.y)] >= 0, `${id} seed ${seed}: road to ${e.to} cut off`);
    }
  }
});

test('every wild place: roads and features reachable', () => {
  for (const seed of SEEDS) {
    for (const [id, def] of Object.entries(content.wilds)) {
      const lay = def.layout(seed);
      const dist = distanceField(lay.grid, lay.spawn, (x, y) => PASSABLE.has(lay.grid.get(x, y)));
      for (const e of lay.exits) assert.ok(dist[lay.grid.idx(e.x, e.y)] >= 0, `${id} seed ${seed}: road to ${e.to} cut off`);
    }
  }
});

test('every dungeon level: stairs connect and creature pockets are reachable', () => {
  for (const seed of SEEDS) {
    for (const [id, def] of Object.entries(content.dungeons)) {
      for (let level = 1; level <= def.levels; level++) {
        const final = level === def.levels;
        const lv = def.style === 'caves' ? generateCaves((seed ^ 0x5eed) >>> 0, level, final) : generateLevel(seed, level, final);
        const dist = distanceField(lv.grid, lv.up, (x, y) => PASSABLE.has(lv.grid.get(x, y)));
        if (lv.down) assert.ok(dist[lv.grid.idx(lv.down.x, lv.down.y)] >= 0, `${id} ${level} seed ${seed}: stairs down cut off`);
        for (const r of lv.rooms) assert.ok(dist[lv.grid.idx(r.x + (r.w >> 1), r.y + (r.h >> 1))] >= 0, `${id} ${level} seed ${seed}: pocket cut off`);
      }
    }
  }
});
