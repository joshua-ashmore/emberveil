import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadKnown, openLeads } from '../src/content/leads.ts';
import { runDay } from '../src/engine/sim.ts';
import { content, moveTo, newGame } from './helpers.ts';

test('rumours of buried treasure and great beasts turn up, and are really there', () => {
  const kinds = new Set<string>();
  for (const seed of [3, 4, 5, 6]) {
  const g = newGame(seed, 'ashford', 10 * 60);
  for (let d = 0; d < 60 && openLeads(g.w).length < 2; d++) runDay(g.w, content);
  const leads = openLeads(g.w);
  assert.ok(leads.length >= 1, 'a rumour started');
  for (const l of leads) {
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
