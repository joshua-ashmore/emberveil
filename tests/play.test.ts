import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startConversation, choose } from '../src/game/conversation.ts';
import { openShop } from '../src/game/shop.ts';
import { recruit } from '../src/game/companion.ts';
import { tag } from '../src/engine/world.ts';
import { DIRS, distanceField } from '../src/engine/map.ts';
import { Game } from '../src/game/game.ts';
import { content, moveTo, newGame, walkBeside } from './helpers.ts';

test('a witnessed pickpocket brings a fine; shops refuse; the captain comes; paying settles it', () => {
  const g = newGame(44, 'millbrook', 12 * 60);
  assert.ok(walkBeside(g, 'marta')); // she's at work in the inn
  g.w.minute = 12 * 60; // however long the walk took, it's broad daylight
  const s = g.getScene()!;
  assert.equal(s.kind, 'interior');
  g.w.player.thief = 0;
  // Make sure someone else is watching: whoever else is in the inn, or Pell, brought in.
  let pell = s.actors.find((a) => a.kind === 'npc' && a.id !== 'marta' && !a.ally);
  if (!pell) {
    pell = { ...s.actors.find((a) => a.id === 'marta')!, id: 'pell', glyph: 'P', name: 'Pell' };
    s.actors.push(pell);
    g.w.npcs.pell.location = 'millbrook';
  }
  pell.x = s.px + (s.px > 1 ? -1 : 1);
  pell.y = s.py;
  g.perform(() => s.pickpocket('marta'));
  assert.ok((g.w.player.bounty?.millbrook ?? 0) > 0, 'fined');
  assert.equal(openShop(g, 'smithy')?.items.length ?? 0, 0, 'forge refuses');
  g.w.player.gold += 100;
  choose(g, 'hale', 'pay-fine');
  assert.equal(g.w.player.bounty?.millbrook, 0);
});

test('someone you beat begs for mercy, and can be spared', () => {
  const g = newGame(44, 'millbrook', 10 * 60);
  g.w.player.attack = 6;
  g.w.player.hp = g.w.player.maxHp = 300;
  assert.ok(walkBeside(g, 'osric')); // at his forge
  const s = g.getScene()!;
  for (let i = 0; i < 30 && !g.w.pending; i++) g.perform(() => s.attackPerson('osric'));
  assert.equal(g.w.pending?.kind, 'yield');
  g.perform(() => g.exec('spare'));
  assert.ok(g.w.npcs.osric.alive);
});

test('a companion follows you, fights beside you, and you can swap places with them', () => {
  const g = newGame(44, 'ashford', 10 * 60);
  g.w.npcs.tomas.opinion = 45;
  recruit(g, g.w.npcs.tomas);
  moveTo(g, 'whisperwood');
  const s = g.getScene()!;
  const ally = s.actors.find((a) => a.ally)!;
  assert.ok(ally, 'companion on the map');
  const [ax, ay, px, py] = [ally.x, ally.y, s.px, s.py];
  if (Math.abs(ax - px) + Math.abs(ay - py) === 1) {
    g.perform(() => s.move(ax - px, ay - py));
    assert.deepEqual([s.px, s.py, ally.x, ally.y], [ax, ay, px, py], 'swapped');
  }
  g.w.player.hp = g.w.player.maxHp = 500;
  g.w.player.attack = 2;
  const lines: string[] = [];
  for (let i = 0; i < 300 && s.actors.some((a) => a.kind === 'monster') && !lines.some((l) => l.startsWith('Tomas strikes')); i++) {
    const m = s.actors.find((a) => a.kind === 'monster' && !a.fled) ?? s.actors.find((a) => a.kind === 'monster')!; // don't chase the ones running away
    const f = distanceField(s.grid, m, (x, y) => s.passable(x, y) || (x === m.x && y === m.y));
    const d = f[s.grid.idx(s.px, s.py)];
    const st = DIRS.find(([p, q]) => f[s.grid.idx(s.px + p, s.py + q)] === d - 1);
    lines.push(...g.perform(() => (st ? s.move(st[0], st[1]) : s.wait())));
  }
  assert.ok(lines.some((l) => l.startsWith('Tomas strikes')), 'Tomas fought');
});

test('word of mouth carries news between villages within a week', () => {
  const g = newGame(4);
  const warmHill = g.w.news.find((n) => n.location === 'thornwick')!;
  g.advance(7);
  assert.ok(Object.values(g.w.npcs).some((n) => n.home === 'ashford' && (n.knows ?? []).includes(warmHill.id!)));
});

test('the Kindled gather at the Old Stones by night, and can be exposed', () => {
  const g = newGame(52);
  tag(g.w.npcs.marta, 'kindled');
  g.w.threats.veil = 45;
  g.w.minute = 23 * 60;
  moveTo(g, 'stones');
  assert.ok(g.getScene()!.actors.some((a) => a.id === 'marta'));
  assert.ok(g.w.flags['known:marta']);
  g.w.minute = 10 * 60;
  moveTo(g, 'millbrook');
  startConversation(g, 'hale');
  choose(g, 'hale', 'expose:marta');
  assert.ok(!g.w.npcs.marta.status.includes('kindled'));
});

test('three shards and a priest seal the Veil and end the story', () => {
  const g = newGame(9, 'millbrook', 10 * 60);
  for (const s of ['shard:barrow', 'shard:hollow', 'shard:deep']) g.w.player.goods[s] = 1;
  const c = startConversation(g, 'ilse');
  assert.ok(c.choices.some((x) => x.key === 'seal'));
  choose(g, 'ilse', 'seal');
  assert.equal(g.w.ended?.reason, 'sealed');
  assert.ok(g.w.player.titles.includes('Keeper of the Veil'));
});

test('an old save loads and gains the newer places and people', () => {
  const g = newGame(5);
  const old = JSON.parse(g.toJSON());
  for (const id of ['thornwick', 'emberdeep', 'stones']) delete old.locations[id];
  for (const k of ['homes', 'chronicle', 'nextId']) delete old[k];
  for (const k of ['goods', 'bag', 'gear', 'titles']) delete old.player[k];
  for (const id of Object.keys(old.npcs)) if (['thornwick', 'hollow'].includes(old.npcs[id].home) && old.npcs[id].id.startsWith('n')) delete old.npcs[id];
  old.locations.whisperwood.exits = old.locations.whisperwood.exits.filter((e: { to: string }) => !['thornwick', 'stones'].includes(e.to));
  const g2 = Game.fromJSON(JSON.stringify(old), content);
  assert.ok(g2.w.locations.thornwick && g2.w.locations.stones);
  assert.ok(Object.values(g2.w.npcs).some((n) => n.role === 'fence'));
  assert.ok(g2.w.locations.whisperwood.exits.some((e) => e.to === 'stones'));
});

test('a famous hero is greeted by name in the street, and children tag along', async () => {
  const { famous } = await import('../src/game/scene/townsfolk.ts');
  const g = newGame(51, 'ashford', 11 * 60);
  g.w.player.titles = ['Friend of Ashford', 'Wolfsbane'];
  g.w.player.name = 'Sorrel';
  const s = g.getScene()!;
  assert.ok(famous(s));
  for (const a of s.actors.filter((x) => x.kind === 'npc')) g.w.npcs[a.id].opinion = 50;
  let heard = false;
  for (let i = 0; i < 400 && !heard; i++) {
    const a = s.actors.find((x) => x.kind === 'npc' && !x.ally);
    if (a) {
      const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: s.px + dx * 2, y: s.py + dy })).find((p) => s.passable(p.x, p.y) && !s.actorAt(p.x, p.y));
      if (spot) Object.assign(a, spot);
    }
    g.perform(() => s.wait());
    heard = [...s.barks.values()].some((b) => /Sorrel|Wolfsbane/.test(b.text));
  }
  assert.ok(heard, 'someone called out to you');
});
