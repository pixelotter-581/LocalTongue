import test from 'node:test';
import assert from 'node:assert/strict';
import { textColors, typeSize } from '../src/shared/image.js';

/** White blocks on black in place of letters: [x, top, bottom] each, 8 pixels wide. */
function picture(letters, width = 400, height = 50) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, top, bottom] of letters) for (let y = top; y < bottom; y++) for (let k = x; k < x + 8; k++) data.fill(255, (y * width + k) * 4, (y * width + k) * 4 + 3);
  return { data, width, height };
}
const white = { fg: [255, 255, 255], bg: [0, 0, 0] };

test('measures the type on the letters, not on the box around them', () => {
  // 27 pixel type: small letters 14 high, tall ones 19, tails reach 6 below the line.
  const row = [...'afternoon light is gone by now'].flatMap((c, i) => (c === ' ' ? [] : [[4 + i * 12, 'ftlhbi'.includes(c) ? 14 : 19, 'gy'.includes(c) ? 39 : 33]]));
  const img = picture(row), text = 'afternoon light is gone by now';
  for (const h of [30, 34, 40]) assert.ok(Math.abs(typeSize(img, { x: 0, y: 25 - h / 2, w: 370, h }, white, text) - 27) < 1.5, `box of ${h}`);
  assert.ok(Math.abs(typeSize(picture([[4, 14, 33], [16, 14, 33], [28, 14, 33]]), { x: 0, y: 8, w: 40, h: 32 }, white, 'MAP') - 27) < 1.5);
  assert.ok(Math.abs(typeSize(picture([[4, 10, 34], [32, 10, 34]]), { x: 0, y: 6, w: 60, h: 32 }, white, '地図') - 27) < 1.5);
  assert.equal(typeSize(img, { x: 0, y: 8, w: 370, h: 34 }, { fg: [0, 0, 0], bg: [0, 0, 0] }, text), 0); // nothing to tell letters by
});

test('the border of a button is not taken for the background of its text', () => {
  const width = 200, height = 60, data = new Uint8ClampedArray(width * height * 4);
  const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * width + x) * 4); };
  fill(0, 0, width, height, [20, 20, 40]); fill(10, 8, 190, 52, [168, 143, 85]); fill(13, 11, 187, 49, [227, 214, 176]);
  for (let i = 0; i < 9; i++) fill(60 + i * 9, 20, 66 + i * 9, 40, [43, 33, 22]);
  const { bg, fg, spread } = textColors({ data, width, height }, { x: 56, y: 12, w: 86, h: 38 });
  assert.deepEqual([bg, fg], [[227, 214, 176], [43, 33, 22]]);
  assert.ok(spread < 26);
});
