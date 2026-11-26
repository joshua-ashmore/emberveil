import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playBot } from '../src/tools/bot.ts';

test('a bot player gets through 120 days without errors, and gets things done', () => {
  for (const seed of [1, 2]) {
    const r = playBot(seed, 120);
    assert.deepEqual(r.errors, [], `seed ${seed}`);
    assert.ok(r.done >= 3, `seed ${seed}: only ${r.done} requests done`);
    const worked = (r.commands.work ?? 0) + (r.commands['choose:job'] ?? 0) + (r.commands['choose:career'] ?? 0);
    assert.ok(worked > 0 && (r.commands.go ?? 0) > 0, `seed ${seed}: worked ${worked}, travelled ${r.commands.go ?? 0}`);
  }
});
