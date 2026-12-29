import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalSpeed, packed, windowAt } from '../src/main/system.js';

test('a point on the screen in one number, also left of or above the main display', () => {
  for (const [x, y] of [[0, 0], [900, 500], [-1920, 300], [40, -1080], [-1, -1]]) {
    const both = Buffer.alloc(8);
    both.writeBigInt64LE(packed({ x, y }));
    assert.deepEqual([both.readInt32LE(0), both.readInt32LE(4)], [x, y]);
  }
});

test('without PowerShell there is no answer, and no error', { skip: process.platform === 'win32' }, async () => {
  assert.equal(await windowAt({ x: 1, y: 1 }), null);
  assert.equal(await normalSpeed(process.pid + 1e6), false);
  assert.equal(await normalSpeed(undefined), false);
});
