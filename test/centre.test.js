import assert from 'node:assert/strict';
import test from 'node:test';
import { Centre } from '../src/shared/centre.js';
import { FRAME, RATE } from '../src/shared/segmenter.js';

const tone = (hz, loud) => (i) => loud * Math.sin((2 * Math.PI * hz * i) / RATE);
/** Runs a signal through it. Gives the loudness of the difference between the result and what it should be, and of the result itself. */
function run(left, right, should) {
  const c = new Centre(); let off = 0, loud = 0, n = 0, none = 0;
  for (let f = 0; f < 60; f++) {
    const at = (i) => f * FRAME + i, mid = new Float32Array(FRAME), side = new Float32Array(FRAME);
    for (let i = 0; i < FRAME; i++) { const l = left(at(i)), r = right(at(i)); mid[i] = (l + r) / 2; side[i] = (l - r) / 2; }
    const out = c.push(mid, side);
    if (!out) { none++; continue; }
    if (f > 10) for (let i = 0; i < FRAME; i++) { off += (out[i] - should(at(i) - FRAME / 2)) ** 2; loud += out[i] ** 2; n++; }
  }
  return { off: Math.sqrt(off / n), loud: Math.sqrt(loud / n), none };
}

test('a voice in the middle stays as it is, what is on one side only disappears', () => {
  const voice = tone(300, 0.2), music = tone(1200, 0.4);
  const { off, loud } = run((i) => voice(i) + music(i), voice, voice);
  assert.ok(off < 0.02, `off by ${off.toFixed(3)}`);
  assert.ok(Math.abs(loud - 0.2 / Math.SQRT2) < 0.02, `loudness ${loud.toFixed(3)}`);
});

test('music that differs between the channels is much quieter afterwards', () => {
  const { loud } = run(tone(500, 0.4), (i) => 0.4 * Math.cos((2 * Math.PI * 500 * i) / RATE + 0.4), () => 0);
  assert.ok(loud < 0.02, `loudness ${loud.toFixed(3)}`);
});

test('sound without any width needs no second look', () => {
  const voice = tone(300, 0.2);
  assert.equal(run(voice, voice, voice).none, 60);
});
