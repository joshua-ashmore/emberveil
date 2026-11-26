import { test } from 'node:test';
import assert from 'node:assert/strict';
import { morningBrief } from '../src/game/brief.ts';
import { runDay } from '../src/engine/sim.ts';
import { content, newGame } from './helpers.ts';

test('the morning brief tells you what changed and who needs you', () => {
  const g = newGame(4, 'ashford', 9 * 60);
  const w = g.w;
  morningBrief(w); // first look: nothing to compare with
  w.player.met.push('wren');
  w.npcs.bram.request = { kind: 'wolves', issued: w.day, deadline: w.day + 2, progress: 0, known: true, noticed: true, accepted: true };
  w.locations.millbrook.food = 32;
  runDay(w, content);
  w.locations.millbrook.food = 20;
  w.npcs.wren.status.push('sick');
  const lines = morningBrief(w);
  assert.ok(lines.some((l) => /Millbrook's stores are running low/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /You promised Bram/.test(l)));
  assert.ok(lines.some((l) => /Wren has taken ill/.test(l)));
  assert.deepEqual(morningBrief(w), [], 'nothing new the same morning');
});
