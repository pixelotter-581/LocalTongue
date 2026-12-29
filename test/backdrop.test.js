import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutLetters } from '../src/shared/backdrop.js';
import { colours } from '../src/overlay/fit.js';

/** Blue on the left, brown on the right, white strokes in front, some of them red, each with a black shadow. */
function scene(width = 600, height = 120) {
  const data = new Uint8ClampedArray(width * height * 4);
  const dot = (x, y, c) => data.set([...c, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) dot(x, y, x < 300 ? [40, 70, 120] : [110, 80, 50]);
  for (let s = 0; s < 40; s++) for (let y = 40; y < 68; y++) for (let k = 0; k < 6; k++) dot(60 + s * 11 + k, y, k > 3 ? [0, 0, 0] : s % 10 === 5 ? [230, 40, 40] : [250, 250, 250]);
  return { data, width, height };
}
const text = { x: 60, y: 38, w: 436, h: 32, color: { fg: [250, 250, 250], bg: [60, 74, 90], contrast: 180, spread: 24 } };

test('letters, their shadows and words in a second colour are taken out of the picture', () => {
  const p = withoutLetters(scene(), [text], 32);
  assert.ok(p.x < 60 && p.y < 38 && p.x + p.w > 496 && p.y + p.h > 70, JSON.stringify({ ...p, data: 0 }));
  const at = (x, y) => { const i = (Math.floor((y - p.y) / (p.h / p.height)) * p.width + Math.floor((x - p.x) / (p.w / p.width))) * 4; return [...p.data.slice(i, i + 4)]; };
  for (const [x, right] of [[80, [40, 70, 120]], [115, [40, 70, 120]], [180, [40, 70, 120]], [400, [110, 80, 50]], [470, [110, 80, 50]]]) {
    const [r, g, b, a] = at(x, 54);
    assert.equal(a, 255);
    assert.ok(Math.abs(r - right[0]) + Math.abs(g - right[1]) + Math.abs(b - right[2]) < 60, `${x}: ${[r, g, b]} instead of ${right}`);
  }
  assert.ok(at(250, p.y + 1)[3] < 40, 'clear at the edge');
});

/** The usual window of small role-playing games: green, darker towards the bottom, a white border close to the text, letters with a hard shadow. */
function rpgWindow(width = 700, height = 200) {
  const data = new Uint8ClampedArray(width * height * 4), ground = (y) => [50 - y * 0.18, 145 - y * 0.45, 75 - y * 0.25];
  const dot = (x, y, c) => data.set([...c, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) dot(x, y, x >= 10 && x < 26 ? [250, 250, 250] : x < 10 ? [48, 100, 160] : ground(y));
  for (const top of [40, 90]) for (let s = 0; s < 40; s++) for (const [shift, c] of [[4, [8, 24, 16]], [0, [225, 240, 255]]]) for (let y = 0; y < 28; y++) for (let k = 0; k < 4; k++) dot(36 + s * 14 + k + shift, top + y + shift, c);
  return { img: { data, width, height }, ground };
}

test('a border in the colour of the letters stays, and shadows leave no trace in an even box', () => {
  const { img, ground } = rpgWindow(), p = withoutLetters(img, [{ x: 34, y: 38, w: 560, h: 84, color: { fg: [225, 240, 255], bg: [40, 120, 60], contrast: 180, spread: 6 } }], 44);
  const cell = p.w / p.width, at = (x, y) => { const i = (Math.floor((y - p.y) / cell) * p.width + Math.floor((x - p.x) / cell)) * 4; return [...p.data.slice(i, i + 4)]; };
  for (let y = 40; y < 120; y += 7) assert.equal(at(18, y)[3], 0, `the border is covered at ${y}`);
  let sum = 0, n = 0, worst = 0;
  for (let y = 38; y < 122; y += 3) for (let x = 36; x < 590; x += 5) { const q = at(x, y), g = ground(y), d = Math.abs(q[0] - g[0]) + Math.abs(q[1] - g[1]) + Math.abs(q[2] - g[2]); assert.equal(q[3], 255); sum += d; n++; worst = Math.max(worst, d); }
  assert.ok(sum / n < 7 && worst < 45, `off by ${(sum / n).toFixed(1)} on average, ${worst.toFixed(0)} at worst`);
});

test('with the picture behind it the text keeps its colour and gets a soft edge', () => {
  assert.equal(colours({ ...text.color, spread: 40 }, 'blend').plate, true);
  const c = colours({ ...text.color, spread: 40 }, 'blend', true);
  assert.deepEqual([c.plate, c.alpha, c.fg], [false, 0, [250, 250, 250]]);
  assert.match(c.edge, /#000/);
  assert.match(colours({ fg: [20, 20, 20], bg: [230, 220, 200], contrast: 190, spread: 12 }, 'blend', true).edge, /#fff/);
  assert.equal(colours({ ...text.color, spread: 0 }, 'blend', true).edge, '');
});
