// Check and preview maps:  npm run maps            (towns + Barrow for seed 1)
//                          npm run maps -- --seed=9
// Fails loudly if a named spot or exit can't be reached on foot, or a dungeon's stairs don't connect.

import { content } from '../content/index.ts';
import { distanceField, generateCaves, generateLevel, parseTown } from '../engine/map.ts';
import { PASSABLE } from '../engine/map.ts';
import { Game } from '../game/game.ts';

const seed = Number(process.argv.find((a) => a.startsWith('--seed='))?.split('=')[1] ?? 1);
let problems = 0;

import { townIds } from '../content/maps/index.ts';
for (const id of townIds) {
  const def = content.townFor({ seed } as never, id)!;
  const { grid, points, exits } = parseTown(def);
  const start = points[def.spawn];
  const dist = distanceField(grid, start, (x, y) => PASSABLE.has(grid.get(x, y)));
  const reach = (p: { x: number; y: number }) => dist[grid.idx(p.x, p.y)] >= 0;
  for (const [m, p] of Object.entries(points)) if (!reach(p)) (problems++, console.log(`✗ ${id}: spot '${m}' (${def.points[m]}) unreachable`));
  for (const e of exits) if (!reach(e)) (problems++, console.log(`✗ ${id}: exit to ${e.to} at ${e.x},${e.y} unreachable`));
  const used = [...Object.values(def.homes), ...Object.values(def.work), def.social, def.lodging, def.spawn, ...Object.keys(def.buildings)];
  for (const m of used) if (!points[m]) (problems++, console.log(`✗ ${id}: refers to spot '${m}' which isn't drawn on the map`));

  const g = Game.newGame(content, seed);
  g.mapMode = true;
  g.w.player.location = id;
  g.w.minute = 12 * 60;
  const scene = g.getScene()!;
  console.log(`\n${def.id} (${grid.w}×${grid.h}) at noon — ${scene.actors.map((a) => `${a.glyph}=${a.name}`).join(', ')}`);
  for (let y = 0; y < scene.grid.h; y++) {
    let line = '';
    for (let x = 0; x < scene.grid.w; x++) line += scene.display(x, y).ch;
    console.log(line);
  }
}

for (const [id, def] of Object.entries(content.dungeons)) {
  for (let level = 1; level <= def.levels; level++) {
    const final = level === def.levels;
    const lv = def.style === 'caves' ? generateCaves((seed ^ 0x5eed) >>> 0, level, final) : generateLevel(seed, level, final);
    const dist = distanceField(lv.grid, lv.up, (x, y) => PASSABLE.has(lv.grid.get(x, y)));
    const unreachableRooms = lv.rooms.filter((r) => dist[lv.grid.idx(r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2))] < 0).length;
    if (unreachableRooms) (problems++, console.log(`✗ ${id} level ${level}: ${unreachableRooms} rooms cut off`));
    if (lv.down && dist[lv.grid.idx(lv.down.x, lv.down.y)] < 0) (problems++, console.log(`✗ ${id} level ${level}: stairs down unreachable`));
    if ((level <= 2 || final) && !process.argv.includes('--quiet')) {
      console.log(`\n${id} level ${level}${final ? ' (final)' : ''}, seed ${seed}:`);
      console.log(Array.from({ length: lv.grid.h }, (_, y) => lv.grid.cells.slice(y * lv.grid.w, (y + 1) * lv.grid.w).join('')).join('\n'));
    }
  }
}

for (const [id, def] of Object.entries(content.wilds)) {
  const lay = def.layout(seed);
  const dist = distanceField(lay.grid, lay.spawn, (x, y) => PASSABLE.has(lay.grid.get(x, y)));
  for (const e of lay.exits) if (dist[lay.grid.idx(e.x, e.y)] < 0) (problems++, console.log(`✗ ${id}: road to ${e.to} unreachable (seed ${seed})`));
  for (const [name, p] of Object.entries(lay.features)) if (dist[lay.grid.idx(p.x, p.y)] < 0) (problems++, console.log(`✗ ${id}: ${name} unreachable (seed ${seed})`));
  const open = lay.grid.cells.filter((c) => PASSABLE.has(c)).length;
  console.log(`\n${id} (${lay.grid.w}×${lay.grid.h}), seed ${seed}, ${open} walkable cells:`);
  console.log(Array.from({ length: lay.grid.h }, (_, y) => lay.grid.cells.slice(y * lay.grid.w, (y + 1) * lay.grid.w).join('')).join('\n'));
}

console.log(problems ? `\n${problems} problem(s) found.` : '\nAll maps OK.');
process.exitCode = problems ? 1 : 0;
