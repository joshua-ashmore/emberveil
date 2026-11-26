import { test } from 'node:test';
import { useOption } from '../src/game/scene/use.ts';
import assert from 'node:assert/strict';
import { leadKnown, openLeads } from '../src/content/leads.ts';
import { runDay } from '../src/engine/sim.ts';
import { content, moveTo, newGame } from './helpers.ts';

test('rumours of buried treasure and great beasts turn up, and are really there', () => {
  const kinds = new Set<string>();
  for (let seed = 3; seed < 40 && kinds.size < 2; seed++) {
  const g = newGame(seed, 'ashford', 10 * 60);
  for (let d = 0; d < 90 && openLeads(g.w).filter((x) => x.kind === 'cache' || x.kind === 'beast').length < 1; d++) runDay(g.w, content);
  const leads = openLeads(g.w);
  assert.ok(leads.length >= 1, 'a rumour started');
  for (const l of leads.filter((x) => x.kind === 'cache' || x.kind === 'beast')) {
    g.w.news.find((n) => n.id === l.news)!.heard = true;
    assert.ok(leadKnown(g.w, l));
    moveTo(g, l.loc);
    const s = g.getScene()!;
    if (l.kind === 'cache') {
      const box = s.pickups.find((p) => p.id === `lead:${l.id}`);
      assert.ok(box, 'the strongbox is there');
      const gold = g.w.player.gold;
      const step = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => s.passable(box!.x - dx, box!.y - dy) && !s.actorAt(box!.x - dx, box!.y - dy))!;
      [s.px, s.py] = [box!.x - step[0], box!.y - step[1]];
      g.perform(() => s.move(step[0], step[1]));
      g.perform(() => useOption(s, box!.x, box!.y, 'open'));
      assert.ok(g.w.player.gold > gold);
    } else {
      const beast = s.actors.find((a) => a.id === `lead${l.id}`);
      assert.ok(beast, 'the beast is there');
      g.w.player.hp = g.w.player.maxHp = 999;
      g.w.player.attack = 40;
      beast!.x = s.px + 1;
      beast!.y = s.py;
      for (let i = 0; i < 20 && s.actors.includes(beast!); i++) g.perform(() => s.move(1, 0));
      assert.ok((g.w.player.goods.pelt ?? 0) >= 3);
    }
    assert.ok(l.done, 'the rumour is settled');
    kinds.add(l.kind);
  }
  }
  assert.deepEqual([...kinds].sort(), ['beast', 'cache']);
});

test('the lost can be found and led home; hermits teach; nobody looking ends badly or barely', async () => {
  const { choose } = await import('../src/game/conversation.ts');
  const { leadFor } = await import('../src/content/leads.ts');
  const seen = new Set<string>();
  for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
    const g = newGame(seed, 'ashford', 10 * 60);
    for (let d = 0; d < 120 && !openLeads(g.w).some((l) => l.kind === 'lost' || l.kind === 'hermit'); d++) runDay(g.w, content);
    const l = openLeads(g.w).find((x) => x.kind === 'lost' || x.kind === 'hermit');
    if (!l) continue;
    seen.add(l.kind);
    const n = g.w.npcs[l.npc!];
    moveTo(g, l.loc);
    const s = g.getScene()!;
    const a = s.actors.find((x) => x.id === n.id);
    assert.ok(a, `${n.name} is out there`);
    if (l.kind === 'lost') {
      const step = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => s.passable(a!.x - dx, a!.y - dy) && !s.actorAt(a!.x - dx, a!.y - dy))!;
      [s.px, s.py] = [a!.x - step[0], a!.y - step[1]];
      g.perform(() => s.move(step[0], step[1]));
      assert.equal(n.location, n.home, 'home again');
      assert.ok(!n.status.includes('lost'));
    } else {
      const hp = g.w.player.maxHp;
      const herbs = g.w.player.herbs;
      choose(g, n.id, 'learn');
      assert.ok(g.w.player.maxHp > hp || g.w.player.herbs > herbs, 'taught something');
      assert.ok(!leadFor(g.w, n.id));
    }
    assert.ok(l.done);
  }
  assert.deepEqual([...seen].sort(), ['hermit', 'lost']);
});
