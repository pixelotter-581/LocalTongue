import test from 'node:test';
import assert from 'node:assert/strict';
import { onlyInk, stillThere, textColors, typeSize, widen } from '../src/shared/image.js';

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
  // A sign in the same colour below the word, and the accent on a capital.
  const word = [[4, 14, 33], [16, 14, 33], [28, 19, 39]];
  assert.ok(Math.abs(typeSize(picture([...word, [80, 44, 48]]), { x: 0, y: 8, w: 100, h: 38 }, white, 'Tap') - 27) < 1.5);
  assert.ok(Math.abs(typeSize(picture([...word, [5, 9, 12]]), { x: 0, y: 8, w: 40, h: 34 }, white, 'Čap') - 27) < 1.5);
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

test('a bar that closely fits the text is its background', () => {
  const width = 300, height = 120, data = new Uint8ClampedArray(width * height * 4);
  const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * width + x) * 4); };
  const letters = (y) => { for (let i = 0; i < 9; i++) fill(66 + i * 10, y, 70 + i * 10, y + 24, [255, 255, 255]); };
  fill(0, 0, width, height, [11, 15, 31]); fill(55, 24, 167, 69, [60, 90, 170]); letters(34); letters(82);
  for (const [dx, dy, dw, dh] of [[0, 0, 0, 0], [0.7, 0.03, 0.5, 0.43], [4, 3, -8, -6], [-2, -3, 4, 5]]) {
    const { bg, fg } = textColors({ data, width, height }, { x: 50 + dx, y: 21 + dy, w: 120 + dw, h: 49 + dh });
    assert.deepEqual([bg, fg], [[60, 90, 170], [255, 255, 255]], `${[dx, dy, dw, dh]}`);
  }
  assert.deepEqual(textColors({ data, width, height }, { x: 58, y: 76, w: 106, h: 38 }).bg, [11, 15, 31]);
});

test('the colour of very thin letters is not taken for that of the ground', () => {
  const width = 300, height = 40, data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < data.length; i += 4) data.set([18, 20, 34], i);
  for (let k = 0; k < 14; k++) for (let y = 12; y < 28; y++) data.set([245, 245, 245], (y * width + 24 + k * 18) * 4); // one pixel wide
  const { fg, bg } = textColors({ data, width, height }, { x: 20, y: 8, w: 250, h: 24 });
  assert.deepEqual([fg, bg], [[245, 245, 245], [18, 20, 34]]);
});

test('only what has the colour of the text stays in the picture', () => {
  const data = new Uint8ClampedArray([250, 251, 250, 255, 10, 11, 12, 255, 56, 76, 72, 255, 246, 252, 250, 255]);
  const { data: out } = onlyInk({ data, width: 4, height: 1 }, [{ fg: [248, 252, 250], contrast: 180 }]);
  assert.ok(out[0] > 230 && out[12] > 230, `letters ${out[0]}, ${out[12]}`);
  assert.deepEqual([out[4], out[8]], [30, 30]);
});

test('a thin letter beside the box is noticed, a small sign or a frame is not', () => {
  const img = picture([]), dot = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.data.fill(255, (y * 400 + x) * 4, (y * 400 + x) * 4 + 3); };
  dot(60, 24, 86, 26); // 一
  dot(302, 30, 307, 35); // the sign for the next page
  const box = { x: 90, y: 8, w: 200, h: 35 }, color = { ...white, contrast: 250 };
  const left = widen(img, box, color, -1);
  assert.ok(left.x < 60 && left.x > 50 && Math.abs(left.x + left.w - 290) < 1e-6, JSON.stringify(left));
  assert.equal(widen(img, box, color, 1), null);
  assert.equal(widen(img, box, color, -1, 3), null); // another box stands there
  dot(0, 24, 90, 26); // a line across
  assert.equal(widen(img, box, color, -1), null);
});

test('the first letter of a pixel font is found across a wide gap, the border of the window is not taken for a letter', () => {
  const img = picture([]), dot = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.data.fill(255, (y * 400 + x) * 4, (y * 400 + x) * 4 + 3); };
  const box = { x: 90, y: 8, w: 200, h: 35 }, color = { ...white, contrast: 250 };
  dot(88, 14, 90, 16); // the foot of the letter the box begins with
  dot(64, 13, 78, 36); // the letter before it, ten columns away
  dot(40, 0, 48, img.height); // the border
  const left = widen(img, box, color, -1);
  assert.ok(left && left.x < 64 && left.x > 50, JSON.stringify(left));
  assert.equal(widen(img, { ...box, x: 54, w: 236 }, color, -1), null); // beside a complete row there is only the border
});

test('two thin letters that have gone are not taken for still being there', () => {
  const box = { x: 0, y: 8, w: 40, h: 32 }, text = picture([[4, 14, 33], [16, 14, 33]]);
  assert.equal(stillThere(text, picture([[4, 14, 33], [16, 14, 33], [300, 14, 33]]), box), true);
  assert.equal(stillThere(text, picture([]), box), false);
  assert.equal(stillThere(text, picture([[4, 14, 33], [28, 14, 33]]), box), false);
});
