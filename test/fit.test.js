import test from 'node:test';
import assert from 'node:assert/strict';
import { colours, contrast, fitSize, readingTime } from '../src/overlay/fit.js';

test('uses the game\'s colours when they are even and readable, a dark plate otherwise', () => {
  assert.deepEqual(colours({ bg: [239, 227, 196], fg: [58, 42, 24], spread: 3 }, 'blend').bg, [239, 227, 196]);
  assert.equal(colours({ bg: [90, 80, 70], fg: [255, 255, 255], spread: 60 }, 'blend').plate, true);
  assert.deepEqual(colours({ bg: [20, 20, 30], fg: [40, 40, 50], spread: 2 }, 'blend').fg, [255, 255, 255], 'unreadable letters are replaced');
  assert.equal(Math.round(contrast([0, 0, 0], [255, 255, 255])), 21);
});

test('shrinks text only as far as needed', () => {
  const lines = (chars, width) => (size) => Math.ceil((chars * size) / width) * size * 1.3;
  assert.equal(fitSize(30, 10, 200, lines(40, 800)), 30);
  const s = fitSize(30, 10, 80, lines(120, 800));
  assert.ok(s < 30 && s > 10 && lines(120, 800)(s) <= 80);
});

test('leaves subtitles up long enough to read', () => {
  assert.equal(readingTime('完成了！'), 1600);
  assert.ok(readingTime('我们来得太晚了，药效已经过去，他们看得见我们了！') > 2800);
  assert.ok(readingTime('x'.repeat(2000)) <= 9000);
});
