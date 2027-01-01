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

test('the letters of the next row do not pass for the border of a button', () => {
  const width = 400, height = 170, ground = [45, 48, 47], letters = [255, 255, 255];
  const draw = (...areas) => { const data = new Uint8ClampedArray(width * height * 4); for (const [x0, y0, x1, y1, c] of [[0, 0, width, height, ground], ...areas]) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * width + x) * 4); return { data, width, height }; };
  const word = (y, h, wide, n) => Array.from({ length: n }, (_, i) => [40 + i * wide, y, 40 + (i + 0.6) * wide | 0, y + h, letters]);
  // A title of two rows, the second one much larger and right below the first.
  const title = [...word(24, 26, 16, 16), ...word(56, 66, 30, 11)], first = { x: 34, y: 16, w: 268, h: 42 }, second = { x: 30, y: 46, w: 338, h: 88 };
  for (const [box, name] of [[first, 'first'], [second, 'second']]) {
    const c = textColors(draw(...title), box, [first, second].filter((b) => b !== box));
    assert.deepEqual([c.bg, c.fg, c.tight], [ground, letters, false], name);
  }
  // A button and a bar keep what they have, even if another row begins right below.
  const button = textColors(draw([26, 12, 310, 60, [168, 143, 85]], [29, 15, 307, 57, [90, 70, 40]], ...title), first, [second]);
  assert.deepEqual([button.bg, button.tight], [[90, 70, 40], true]);
  const bar = [32, 19, 306, 54, [60, 90, 170]], alone = textColors(draw(bar, ...title.slice(0, 16)), first), close = textColors(draw(bar, ...title), first, [second]);
  assert.deepEqual([close.bg, close.fg, close.tight], [alone.bg, alone.fg, alone.tight]);
});

test('letters of the rows above and below do not hide a bar', () => {
  // Measured on a display at 125 %: a question, "はい" in a bar and "いいえ" right below. The tails of the question and the tops of the last row reach into the edge around the middle one.
  const width = 400, height = 240, ground = [13, 16, 26], letters = [255, 255, 255], blue = [59, 90, 168];
  const question = { x: 50.9, y: 86.9, w: 310.2, h: 37.8 }, yes = { x: 54.1, y: 125.6, w: 82, h: 52.9, text: 'はい' }, no = { x: 55.5, y: 175.8, w: 93.9, h: 44.1 }, rows = [question, yes, no];
  /** step: from one stroke of the other rows to the next. Few of them only make the bar look too low, many spoil the colour of the edge. */
  const draw = (step, top = 0, bottom = 0, left = 53, right = 130) => {
    const data = new Uint8ClampedArray(width * height * 4), fill = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * width + x) * 4); };
    fill(0, 0, width, height, ground); fill(left, top, right, bottom, blue);
    for (let x = 54; x < 350; x += step) fill(x, 92, x + 4, 121, letters);
    for (const x of [66, 80, 96, 112]) fill(x, 138, x + 5, 166, letters);
    for (let x = 64; x < 140; x += step) fill(x, 183, x + 4, 212, letters);
    return { data, width, height };
  };
  for (const step of [14, 26]) {
    for (const bar of [[129, 175], [131, 172], [127, 176], [129, 175, 20, 380], [129, 175, 40, 138]]) for (const [dx, dy] of [[0, 0], [-1, 0.5], [0.6, -0.7]]) {
      const c = textColors(draw(step, ...bar), { ...yes, x: yes.x + dx, y: yes.y + dy }, [question, no]);
      assert.deepEqual([c.bg, c.fg, c.tight], [blue, letters, true], `strokes every ${step}, bar ${bar}, box moved by ${dx}, ${dy}`);
    }
    // Without a bar each of them stays on the ground that all three share.
    for (const row of rows) { const c = textColors(draw(step), row, rows.filter((o) => o !== row)); assert.deepEqual([c.bg, c.fg, c.tight], [ground, letters, false], `strokes every ${step}, no bar`); }
  }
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

test('a bar is noticed behind a single character as well, and the row next to it keeps its own colours', () => {
  const width = 300, height = 130, ground = [20, 20, 30], bar = [40, 70, 160], letters = [240, 240, 240];
  const draw = (...areas) => { const data = new Uint8ClampedArray(width * height * 4); for (const [x0, y0, x1, y1, c] of [[0, 0, width, height, ground], ...areas]) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * width + x) * 4); return { data, width, height }; };
  const word = (x, y, wide) => Array.from({ length: Math.ceil(wide / 9) }, (_, i) => [x + i * 9, y, x + i * 9 + 4, y + 20, letters]);
  // The bar is hardly higher than the row: only further in its colour appears. "是" is as wide as it is high.
  const one = draw([70, 40, 280, 72, bar], ...word(84, 46, 24)), c = textColors(one, { x: 80, y: 39, w: 32, h: 34 });
  assert.deepEqual([c.bg, c.fg, c.tight], [bar, letters, true]);
  // The four strokes of "口" are no bar, even if the edge runs right along them.
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [2, 2]]) {
    const square = draw([85, 45, 107, 48, letters], [85, 64, 107, 67, letters], [85, 45, 88, 67, letters], [104, 45, 107, 67, letters]), m = textColors(square, { x: 79 + dx, y: 39 + dy, w: 34, h: 34 });
    assert.deepEqual([m.bg, m.fg], [ground, letters], `${[dx, dy]}`);
    // Bold strokes cover more than what they enclose.
    const bold = draw([85, 45, 107, 52, letters], [85, 60, 107, 67, letters], [85, 45, 91, 67, letters], [101, 45, 107, 67, letters]), n = textColors(bold, { x: 79 + dx, y: 39 + dy, w: 34, h: 34, text: '口' });
    assert.deepEqual([n.bg, n.fg], [ground, letters], `bold, ${[dx, dy]}`);
  }
  // Bold letters without a bar, such as "T" and "HEH": the gaps between them go from top to bottom. The edge inside runs through the strokes.
  const T = textColors(draw([85, 45, 109, 51, letters], [94, 51, 101, 74, letters]), { x: 80, y: 40, w: 34, h: 40, text: 'T' }), H = (x) => [[x, 45, x + 9, 75, letters], [x + 9, 54, x + 13, 64, letters], [x + 13, 45, x + 22, 75, letters]], E = (x) => [[x, 45, x + 9, 75, letters], ...[45, 56, 67].map((y) => [x + 9, y, x + 20, y + 8, letters])];
  assert.deepEqual([T.bg, T.fg], [ground, letters]);
  const heh = textColors(draw(...H(80), ...E(104), ...H(126), ...E(150), ...E(172)), { x: 75, y: 39, w: 122, h: 42, text: 'HEHEE' });
  assert.deepEqual([heh.bg, heh.fg], [ground, letters]);
  // The same letters in a bar that is two pixels larger.
  const dark = (list) => list.map((a) => [...a.slice(0, 4), ground]), inBar = textColors(draw([78, 43, 194, 77, [250, 210, 80]], ...dark([...H(80), ...E(104), ...H(126), ...E(150), ...E(172)])), { x: 73, y: 37, w: 126, h: 46, text: 'HEHEE' });
  assert.deepEqual([inBar.bg, inBar.fg, inBar.tight], [[250, 210, 80], ground, true]);
  // The box of the short word below reaches into the bar. That is neither its ground nor the colour of its letters.
  const two = draw([70, 30, 280, 66, [255, 255, 255]], ...word(84, 72, 24).map((a) => [...a.slice(0, 4), [200, 180, 90]])), d = textColors(two, { x: 80, y: 64, w: 32, h: 34 });
  assert.deepEqual([d.bg, d.fg], [ground, [200, 180, 90]]);
  // The text is almost as long as the bar, so one side of the edge lies outside of it: uneven there, but not right at the letters.
  const three = (end) => textColors(draw([20, 34, end, 88, [120, 140, 200]], ...word(40, 50, 200)), { x: 36, y: 42, w: 210, h: 34 }), e = three(248), f = three(280), g = three(243);
  assert.deepEqual([e.bg, e.tight, e.calm, e.spread > 11], [[120, 140, 200], false, true, true]);
  assert.deepEqual([f.bg, f.tight, f.calm, f.spread], [[120, 140, 200], false, true, 0]);
  assert.deepEqual([g.bg, g.calm], [[120, 140, 200], false]); // a frame or a picture right at the letters
  // The bar ends exactly where the box does.
  const h = textColors(draw([20, 34, 280, 76, [70, 80, 110]], ...word(40, 50, 200)), { x: 36, y: 42, w: 210, h: 34 });
  assert.deepEqual([h.bg, h.tight, h.calm, h.spread > 11], [[70, 80, 110], false, true, true]);
});

test('a frame around a row or lines above and below it are no bar, but a bar may have a border', () => {
  const width = 300, height = 110, ground = [20, 20, 30], white = [240, 240, 240], gold = [200, 160, 60], blue = [60, 90, 170];
  /** Letters 26 pixels high from x = 60 on; d: how far from them the lines are, t: how thick. */
  const see = (wide, text, paint) => {
    const data = new Uint8ClampedArray(width * height * 4), fill = (x0, y0, x1, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...c, 255], (y * width + x) * 4); };
    fill(0, 0, width, height, ground); paint(fill, 60 + wide);
    for (let x = 60; x < 60 + wide; x += 12) { fill(x, 40, x + 5, 66, white); fill(x + 5, 50, x + 9, 55, white); }
    return [0, 2, 4].map((p) => textColors({ data, width, height }, { x: 58 - p, y: 38 - p, w: wide + 4 + 2 * p, h: 30 + 2 * p, text }));
  };
  const frame = (d, t, c, inside = ground) => (fill, end) => { fill(60 - d - t, 40 - d - t, end + d + t, 66 + d + t, c); fill(60 - d, 40 - d, end + d, 66 + d, inside); };
  const lines = (d, t, c) => (fill, end) => { fill(54, 40 - d - t, end + 6, 40 - d, c); fill(54, 66 + d, end + 6, 66 + d + t, c); };
  for (const [wide, text] of [[180, 'Save your progress?'], [33, '是']]) for (const d of [3, 5, 8]) for (const [t, c] of [[1, white], [2, gold], [2, white]]) {
    for (const [name, paint] of [['frame', frame(d, t, c)], ['lines', lines(d, t, c)]]) for (const r of see(wide, text, paint)) assert.deepEqual([r.bg, r.fg], [ground, white], `${name} ${[text, d, t]}`);
    for (const r of see(wide, text, frame(d, t, c, blue))) assert.deepEqual([r.bg, r.fg], [blue, white], `border ${[text, d, t]}`);
    for (const r of see(wide, text, (fill, end) => fill(60, 66 + d, end, 66 + d + t, c))) assert.deepEqual([r.bg, r.fg], [ground, white], `underlined ${[text, d, t]}`);
  }
  // The bar ends where the letters do, and something of its colour stands above it: the soft edges of the row before.
  for (const r of see(180, 'Save your progress?', (fill, end) => { fill(56, 37, end + 4, 66, blue); for (let x = 70; x < end; x += 20) fill(x, 32, x + 2, 34, blue); })) assert.deepEqual([r.bg, r.fg, r.tight], [blue, white, true]);
  // Letters with a dark shadow that fills the gaps between them, in a bar with soft edges; the shadows of the row above reach into the picture as well.
  for (const r of see(180, 'Save your progress?', (fill, end) => { fill(54, 35, end + 6, 71, [42, 56, 100]); fill(55, 36, end + 5, 70, blue); fill(58, 47, end + 2, 58, ground); for (let x = 60; x < end; x += 12) { fill(x - 2, 38, x + 7, 68, ground); fill(x, 29, x + 8, 34, [70, 70, 80]); } }).slice(1)) assert.deepEqual([r.bg, r.fg, r.tight], [blue, white, true]);
  // The same with an edge that is soft over two pixels: neither the outermost row nor the next one shows the colour of the bar.
  for (const r of see(180, 'No', (fill, end) => { fill(54, 35, end + 6, 71, [42, 56, 100]); fill(56, 37, end + 4, 69, blue); for (let x = 60; x < end; x += 12) fill(x, 29, x + 8, 34, [70, 70, 80]); }).slice(1)) assert.deepEqual([r.bg, r.fg, r.tight], [blue, white, true]);
  // A ground that is hardly brighter than its surroundings is no bar, and neither is the mixture at the edges of soft letters.
  for (const r of see(180, 'Save your progress?', (fill, end) => { for (let x = 60; x < end; x += 12) { fill(x - 1, 39, x + 6, 67, [56, 56, 66]); fill(x + 5, 49, x + 10, 56, [56, 56, 66]); } })) assert.deepEqual([r.bg, r.tight], [ground, false]);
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

/** Strokes in place of letters, 4 wide with 6 between them, in front of one colour: what(k, y) tells the colour of each point, or nothing for the ground; k runs from -2 to 7. */
function strokes(ground, what, width = 420, height = 60) {
  const data = new Uint8ClampedArray(width * height * 4), dot = (x, y, c) => data.set([...c, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) dot(x, y, ground);
  for (let s = 0; s < 35; s++) for (let y = 14; y < 46; y++) for (let k = -2; k < 8; k++) { const c = what(k, y - 16); if (c) dot(20 + s * 10 + k, y, c); }
  return { data, width, height };
}
const letter = (k, y) => k >= 0 && k < 4 && y >= 0 && y < 28, box = { x: 16, y: 12, w: 354, h: 36 };

test('white letters with a dark edge are white, however much the edge stands out from a bright scene', () => {
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], edged = (inner, outer) => (k, y) => (letter(k, y) ? inner : k < 6 && y >= -2 && y < 30 ? outer : null);
  for (const ground of [[150, 155, 160], [215, 130, 85], [40, 60, 90]]) {
    const c = textColors(strokes(ground, edged(WHITE, BLACK)), box);
    assert.deepEqual([c.fg, c.edge], [WHITE, BLACK], `in front of ${ground}`);
    assert.ok(c.contrast > 25);
  }
  const yellow = textColors(strokes([205, 130, 90], edged([255, 210, 110], BLACK)), box);
  assert.deepEqual([yellow.fg, yellow.edge], [[255, 210, 110], BLACK]);
  const black = textColors(strokes([120, 90, 60], edged(BLACK, WHITE)), box);
  assert.deepEqual([black.fg, black.edge], [BLACK, WHITE], 'and black letters with a white edge are black');
});

test('a shadow falls to the right of the letters and is not taken for them', () => {
  const WHITE = [255, 255, 255], BLACK = [0, 0, 0], shadowed = (k, y) => (letter(k, y) ? WHITE : letter(k - 2, y - 2) ? BLACK : null);
  for (const ground of [[219, 151, 87], [60, 80, 60]]) assert.deepEqual([textColors(strokes(ground, shadowed), box).fg, textColors(strokes(ground, shadowed), box).edge], [WHITE, BLACK], `in front of ${ground}`);
});

test('letters without an edge keep their colour, on one ground, on a bar and in front of stripes', () => {
  const plain = (c) => (k, y) => (letter(k, y) ? c : null);
  const dark = textColors(strokes([230, 225, 210], plain([40, 30, 30])), box);
  assert.deepEqual([dark.fg, dark.edge], [[40, 30, 30], undefined]);
  const bar = textColors(strokes([20, 20, 40], (k, y) => (letter(k, y) ? [255, 255, 255] : [170, 40, 40])), box); // a bar that hardly reaches beyond the text
  assert.deepEqual([bar.fg, bar.edge], [[255, 255, 255], undefined]);
  const stripes = strokes([90, 80, 70], plain([255, 255, 255]));
  for (let i = 0, x = 0; i < stripes.data.length; i += 4, x = (x + 1) % stripes.width) if (stripes.data[i] === 90 && (x >> 5) % 3 === 0) stripes.data.set([30, 90, 160, 255], i);
  assert.deepEqual([textColors(stripes, box).fg, textColors(stripes, box).edge], [[255, 255, 255], undefined]);
});
