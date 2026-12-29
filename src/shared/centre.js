// In a cutscene the voices stand in the middle of the stereo sound, music and effects are spread around them.
// What both channels have in common is therefore mostly speech, and a shout can be noticed in the middle of a battle.
// This is only for noticing: the speech model understands the whole sound better.
import { FRAME } from './segmenter.js';

const HALF = FRAME / 2;
// Used before and after, and neighbours overlap by half: together they add up to one.
const WINDOW = Float32Array.from({ length: FRAME }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / FRAME));

const COS = Float32Array.from({ length: HALF }, (_, i) => Math.cos((2 * Math.PI * i) / FRAME)), SIN = Float32Array.from({ length: HALF }, (_, i) => -Math.sin((2 * Math.PI * i) / FRAME));

/** Fourier transform of one frame, in place. */
function transform(re, im) {
  const n = FRAME;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2, step = n / size;
    for (let k = 0; k < half; k++) {
      const c = COS[k * step], s = SIN[k * step];
      for (let a = k; a < n; a += size) {
        const b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
}

export class Centre {
  constructor() { this.reset(); }

  reset() {
    this.mid = new Float32Array(FRAME); this.side = new Float32Array(FRAME); this.tail = new Float32Array(HALF);
    this.loud = new Float32Array(HALF + 1); this.wide = new Float32Array(HALF + 1);
  }

  /**
   * @param {Float32Array} mid  the average of both channels, one frame  @param {Float32Array} side  half of their difference
   * @returns {Float32Array | null}  what is in the middle, 16 ms late; null if the sound has no width, so that `mid` says it all
   */
  push(mid, side) {
    const out = new Float32Array(FRAME);
    let m = 0, s = 0;
    for (let i = 0; i < FRAME; i++) { m += mid[i] ** 2; s += side[i] ** 2; }
    for (const at of [0, HALF]) {
      for (const [kept, fresh] of [[this.mid, mid], [this.side, side]]) { kept.copyWithin(0, HALF); kept.set(fresh.subarray(at, at + HALF), HALF); }
      out.set(this.#half(), at);
    }
    return s > 0.01 * m ? out : null;
  }

  #half() {
    // Two real signals in one transform.
    const re = this.mid.map((v, i) => v * WINDOW[i]), im = this.side.map((v, i) => v * WINDOW[i]);
    transform(re, im);
    const mr = new Float32Array(HALF + 1), mi = new Float32Array(HALF + 1);
    for (let k = 0; k <= HALF; k++) {
      const o = (FRAME - k) % FRAME;
      mr[k] = (re[k] + re[o]) / 2; mi[k] = (im[k] - im[o]) / 2;
      const sr = (im[k] + im[o]) / 2, si = (re[o] - re[k]) / 2;
      this.loud[k] = (this.loud[k] + mr[k] ** 2 + mi[k] ** 2) / 2;
      this.wide[k] = (this.wide[k] + sr ** 2 + si ** 2) / 2;
    }
    const around = (a, k) => a[Math.max(0, k - 1)] + a[k] + a[Math.min(HALF, k + 1)];
    for (let k = 0; k <= HALF; k++) {
      const l = around(this.loud, k), w = around(this.wide, k), keep = Math.max(0, (l - w) / (l + w + 1e-12)) ** 4, o = (FRAME - k) % FRAME;
      re[k] = re[o] = mr[k] * keep; im[k] = -mi[k] * keep; im[o] = mi[k] * keep; // turned over: the way back
    }
    im[0] = im[HALF] = 0;
    transform(re, im);
    const out = new Float32Array(HALF);
    for (let i = 0; i < HALF; i++) { out[i] = this.tail[i] + (re[i] * WINDOW[i]) / FRAME; this.tail[i] = (re[i + HALF] * WINDOW[i + HALF]) / FRAME; }
    return out;
  }
}
