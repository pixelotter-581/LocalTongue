// The page that looks at the screen, in a made-up browser: the picture is the text that a test puts there, one stroke a letter.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';

const W = 480, H = 96, WHITE = [240, 240, 240, 255], DARK = [20, 20, 30, 255], wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let text = '', capture, connect, open = true;
const events = [];
const until = async (condition, ms = 10_000) => { for (const end = performance.now() + ms; performance.now() < end; await wait(10)) if (condition()) return true; return false; };

function picture() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < data.length; i += 4) data.set(DARK, i);
  for (const [n, c] of [...text].entries()) if (c !== ' ') for (let y = 20; y < 44; y++) for (let x = 10 + n * 9; x < 15 + n * 9; x++) if ((c.charCodeAt(0) + (y >> 2)) % 3) data.set(WHITE, (y * W + x) * 4);
  return { data, width: W, height: H };
}
const track = () => ({ stop() { this.ended = true; }, addEventListener() {} });
globalThis.window = { lt: { on: (_name, action) => { capture = action; }, call: (name, event) => events.push(name === 'text' ? event : { type: name, message: event }) }, addEventListener: (_name, action) => { connect = action; } };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { enumerateDevices: async () => [], async getDisplayMedia() { let list = [track()]; return { getVideoTracks: () => list, getAudioTracks: () => [], getTracks: () => list, removeTrack(t) { list = list.filter((o) => o !== t); } }; } } } });
globalThis.MediaStreamTrackProcessor = class {
  constructor({ track: t }) { this.readable = { getReader: () => ({ async read() { await wait(30); return t.ended || !open ? { done: true } : { value: { displayWidth: W, displayHeight: H, close() {} } }; }, async cancel() { t.ended = true; } }) }; }
};
globalThis.OffscreenCanvas = class { getContext() { return { drawImage() {}, getImageData: picture }; } };
const port = { postMessage({ type, id }) {
  if (type !== 'read') return;
  const seen = text, colour = { fg: WHITE.slice(0, 3), bg: DARK.slice(0, 3), contrast: 200, spread: 0 };
  setTimeout(() => port.onmessage({ data: { id, ms: 20, found: { speaker: '', width: W, height: H, text: seen, box: seen ? { x: 10, y: 20, w: seen.length * 9, h: 24 } : null, colours: seen ? [colour] : [], color: colour, lineHeight: 24, conf: 0.99 } } }), 20);
} };
await import('../src/capture/capture.js');
connect({ source: window, data: 'lt-port', ports: [port] });
after(() => { open = false; setImmediate(() => process.exit()); });

const watching = () => ({ displayId: 1, voices: false, watch: { region: { x: 0, y: 0, w: 1, h: 1 }, recogniser: 'auto' } }), paused = { displayId: 1, voices: false, watch: null };
const lines = () => events.filter((e) => e.type === 'line').map((e) => e.text);

test('the line that still stands there after a pause is reported again', async () => {
  text = 'Take the lamp and go.';
  capture(watching());
  assert.ok(await until(() => lines().length === 1), 'the line is reported');
  capture(watching()); // nothing has changed
  await wait(700);
  assert.equal(lines().length, 1);
  capture(paused);
  await wait(200);
  capture(watching());
  assert.ok(await until(() => lines().length === 2), 'and once more after the pause');
  assert.deepEqual(lines(), ['Take the lamp and go.', 'Take the lamp and go.']);
  assert.ok(!events.some((e) => e.type === 'capture-failed'), JSON.stringify(events.filter((e) => e.message)));
});
