import test from 'node:test';
import assert from 'node:assert/strict';
import { ink, sameLetters } from '../src/shared/image.js';
import { sameLine } from '../src/shared/layout.js';
import { Watcher } from '../src/shared/watch.js';

const W = 480, H = 96, WHITE = { fg: [240, 240, 240], contrast: 200 };
/** A picture with one bar per letter; behind them a grey that may move. */
function picture(text, shift = 0) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 20 + 60 * ((((x + shift) >> 5) + (y >> 5)) % 2); data.set([v, v, v, 255], (y * W + x) * 4); }
  [...text].forEach((c, n) => { if (c !== ' ') for (let y = 20; y < 44; y++) for (let x = 10 + n * 9; x < 15 + n * 9; x++) if ((c.charCodeAt(0) + (y >> 2)) % 3) data.set([240, 240, 240, 255], (y * W + x) * 4); });
  return { width: W, height: H, data, text };
}
/** Plays pictures every 60 ms; a reading takes 60 ms. Returns the events with their times. */
async function play(frames, extra = {}) {
  let now = 0, reads = 0; const events = [], moving = [];
  const w = new Watcher({ clock: () => now, emit: (e) => { events.push([now, e.type, e.text]); if (e.type === 'line') moving.push(e.moving); }, read: async (i) => { reads++; return { speaker: '', width: W, height: H, text: i.text, box: i.text ? { x: 10, y: 20, w: i.text.length * 9, h: 24 } : null, colours: i.text ? [WHITE] : [], lineHeight: 24, conf: 0.99 }; }, ...extra });
  for (const f of frames) { await w.tick(f); now += 60; }
  return { events, reads, moving };
}
const line = 'Take the lamp and go.';
const typed = (s, move) => Array.from({ length: s.length }, (_, i) => picture(s.slice(0, i + 1), move ? i * 7 : 0));
const still = (s, n, move) => Array.from({ length: n }, (_, i) => picture(s, move ? 500 + i * 7 : 0));

test('a typed-out line is reported once, soon after its last letter', async () => {
  for (const move of [false, true]) {
    const { events, reads, moving } = await play([...still('', 5, move), ...typed(line, move), ...still(line, 60, move)]);
    const lines = events.filter((e) => e[1] === 'line' && e[2] === line), end = (5 + line.length - 1) * 60;
    assert.equal(lines.length, 1, JSON.stringify(events));
    assert.ok(lines[0][0] - end <= 420, `after ${lines[0][0] - end} ms`);
    assert.ok(reads < 20, `${reads} readings`);
    assert.equal(moving[0], move, 'does the scene move?');
  }
});

test('the old translation goes away as soon as the letters change', async () => {
  const next = 'Who is there?';
  const { events } = await play([...still(line, 20, true), ...typed(next, true), ...still(next, 20, true)]);
  const gone = events.find((e) => e[1] === 'typing'), at = 20 * 60;
  assert.ok(gone && gone[0] - at <= 60, JSON.stringify(events));
  assert.deepEqual(events.filter((e) => e[1] === 'line').map((e) => e[2]), [line, next]);
});

test('text that disappears is cleared', async () => {
  const { events } = await play([...still(line, 20), ...still('', 40, true)]);
  assert.equal(events.at(-1)[1], 'clear');
});

test('a changed number is a new line, a misread letter is not', () => {
  assert.equal(sameLine('You received 5 gold coins from him.', 'You received 6 gold coins from him.'), false);
  assert.equal(sameLine('You received 5 gold coins from him.', 'You receіved 5 gold coins from him.'), true);
  assert.equal(sameLine('Wren is afraid of the dark, too', '6 Wren is afraid of the dark, too. .'), true);
  assert.equal(sameLine('5 gold coins received from him.', '6 gold coins received from him.'), false);
  assert.equal(sameLine('…She said that?', '...She said that?'), true);
  assert.equal(sameLine('Then I drink slowly.', 'Then I drink slowly...'), true);
  assert.equal(sameLine('No.', 'So.'), false);
});

test('letters are compared without the background', () => {
  const box = { x: 8, y: 18, w: 200, h: 28 };
  assert.equal(sameLetters(picture(line), picture(line, 40), box, WHITE), true);
  assert.equal(sameLetters(picture(line), picture(line.replace('lamp', 'rope'), 40), box, WHITE), false);
  assert.equal(ink(picture(''), [WHITE], 48, 10).some((v) => v), false);
});

test('an arrow that blinks after the line costs a few readings, not endless ones', async () => {
  const arrow = (p) => { for (let y = 70; y < 82; y++) for (let x = 455; x < 467; x++) p.data.set([240, 240, 240, 255], (y * W + x) * 4); return p; };
  const frames = [...typed(line, true), ...Array.from({ length: 200 }, (_, i) => { const p = picture(line, 500 + i * 7); return Math.floor(i / 8) % 2 ? arrow(p) : p; })];
  const next = 'Who is there?';
  const { events, reads } = await play([...frames, ...typed(next, true), ...still(next, 20, true)]);
  assert.deepEqual(events.filter((e) => e[1] === 'line').map((e) => e[2]), [line, next]);
  assert.ok(reads < 30, `${reads} readings in ${frames.length * 0.06} seconds`);
});

test('in front of a moving picture the line is read a second time from several pictures', async () => {
  const misread = line.replace('lamp', 'lårnp');
  const read = async (i, afresh) => ({ speaker: '', width: W, height: H, text: afresh ? line : i.text && misread, box: i.text || afresh ? { x: 10, y: 20, w: line.length * 9, h: 24 } : null, colours: [{ ...WHITE, bg: [40, 40, 40] }], lineHeight: 24, conf: 0.95 });
  const said = async (move) => (await play([...still('', 5, move), ...still(line, 40, move)], { read })).events.filter((e) => e[1] === 'line').map((e) => e[2]);
  assert.deepEqual(await said(true), [misread, line]);
  assert.deepEqual(await said(false), [misread]); // a still picture would look the same the second time
});

test('a sign that blinks right behind the last letter does not hold the line up', async () => {
  const blinking = (n) => Array.from({ length: n }, (_, i) => picture(i % 6 < 3 ? `${line}#` : line, 500 + i * 7));
  // The reader does not take the sign for a letter.
  const read = async (i) => { const text = i.text.replace('#', ''); return { speaker: '', width: W, height: H, text, box: text ? { x: 10, y: 20, w: text.length * 9, h: 24 } : null, colours: text ? [WHITE] : [], lineHeight: 24, conf: 0.99 }; };
  const { events } = await play([...still('', 5, true), ...typed(line, true), ...blinking(80)], { read });
  const lines = events.filter((e) => e[1] === 'line'), end = (5 + line.length - 1) * 60;
  assert.deepEqual(lines.map((e) => e[2]), [line], JSON.stringify(events));
  assert.ok(lines[0][0] - end <= 480, `after ${lines[0][0] - end} ms`);
});
