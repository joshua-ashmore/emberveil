import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playBot } from '../src/tools/bot.ts';

test('a bot player gets through 120 days without errors, and gets things done', () => {
  for (const seed of [1, 2]) {
    const r = playBot(seed, 120);
    assert.deepEqual(r.errors, [], `seed ${seed}`);
    assert.ok(r.done >= 3, `seed ${seed}: only ${r.done} requests done`);
    assert.ok((r.commands.work ?? 0) > 0 && (r.commands.go ?? 0) > 0);
  }
});
