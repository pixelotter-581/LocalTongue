import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cut } from '../src/capture/cut.js';

/** A made-up picture of the screen: every pixel says where it is. */
const pixel = (x, y) => [x & 255, y & 255, (x >> 8) * 16 + (y >> 8), 255];
function part(W, H, x, y, w, h) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (x + i >= 0 && y + j >= 0 && x + i < W && y + j < H) data.set(pixel(x + i, y + j), (j * w + i) * 4);
  return data;
}
let drawn = 0;
globalThis.ImageData = class { constructor(data, width, height) { assert.equal(data.length, width * height * 4); Object.assign(this, { data, width, height }); } };
globalThis.OffscreenCanvas = class {
  constructor(width, height) { Object.assign(this, { width, height }); }

  getContext() { let last; return { drawImage: (frame, ...rect) => { drawn++; last = [frame, rect]; }, getImageData: (_x, _y, w, h) => ({ data: part(last[0].displayWidth, last[0].displayHeight, last[1][0], last[1][1], w, h), width: w, height: h }) }; }
};
const plain = (W, H) => ({ displayWidth: W, displayHeight: H });
const frame = (W, H, seen = {}) => ({ ...plain(W, H), visibleRect: { x: 0, y: 0, width: W, height: H, ...seen }, async copyTo(out, { rect: { x, y, width, height }, format }) {
  assert.equal(format, 'RGBA');
  if (x % 2 || y % 2 || x + width > W || y + height > H) throw new TypeError('rect');
  if ((width % 2 && x + width !== W) || (height % 2 && y + height !== H)) throw new TypeError('colours of the blocks beside it');
  out.set(part(W, H, x, y, width, height));
} });
const same = async (a, b, where) => { const [p, q] = [await cut(a, where), await cut(b, where)]; assert.deepEqual([p.width, p.height], [q.width, q.height], JSON.stringify(where)); assert.ok(Buffer.from(p.data.buffer).equals(Buffer.from(q.data.buffer)), JSON.stringify(where)); };

test('the part that is copied is the one that would have been drawn, also from odd places', async () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const [W, H] of [[640, 400], [683, 385]]) for (let k = 0; k < 60; k++) {
    const x = rnd() * 0.8, y = rnd() * 0.8, where = { x, y, w: 0.02 + rnd() * (0.97 - x), h: 0.02 + rnd() * (0.97 - y) };
    await same(frame(W, H), plain(W, H), where);
  }
  drawn = 0;
  await same(frame(683, 385), plain(683, 385), { x: 0, y: 0, w: 1, h: 1 });
  await cut(frame(640, 400), { x: 0.3, y: 0.3, w: 0.001, h: 0.001 }); // never smaller than 8 by 8
  assert.equal(drawn, 1, 'only the one that cannot be copied was drawn');
});

test('what cannot be copied is drawn', async () => {
  drawn = 0;
  await same(frame(640, 400), plain(640, 400), { x: 0.5, y: 0.5, w: 0.6, h: 0.3 }); // reaches beyond the edge
  await same(frame(640, 400, { width: 320 }), plain(640, 400), { x: 0.1, y: 0.1, w: 0.3, h: 0.3 }); // stretched
  assert.equal(drawn, 4);
  const broken = { ...frame(640, 400), copyTo: async () => { throw new Error('not this kind'); } }, where = { x: 0.1, y: 0.1, w: 0.3, h: 0.3 };
  for (let k = 0; k < 5; k++) assert.equal((await cut(broken, where)).width, 192);
  assert.equal(drawn, 9);
  let asked = 0;
  await cut({ ...broken, copyTo: async () => { asked++; } }, where);
  assert.equal(asked, 0, 'after three refusals in a row it is not tried again');
});
