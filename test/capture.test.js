// The page that looks at the screen, in a made-up browser: the picture is the text that a test puts there, one stroke a letter.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Ground } from '../src/shared/backdrop.js';

const W = 480, H = 96, WHITE = [240, 240, 240, 255], wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let text = '', DARK = [20, 20, 30, 255], capture, connect, open = true, copied = 0, drawn = 0, copies = true;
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
  constructor({ track: t }) { this.readable = { getReader: () => ({ async read() { await wait(30); return t.ended || !open ? { done: true } : { value: { displayWidth: W, displayHeight: H, visibleRect: { x: 0, y: 0, width: W, height: H }, close() {}, async copyTo(out) { const { data } = picture(); await wait(3); if (!copies) throw new Error('not this kind'); copied++; out.set(data); } } }; }, async cancel() { t.ended = true; } }) }; }
};
globalThis.OffscreenCanvas = class { getContext() { return { drawImage() { drawn++; }, getImageData: picture }; } };
globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
const port = { postMessage({ type, id }) {
  if (type !== 'read') return;
  const seen = text, colour = { fg: WHITE.slice(0, 3), bg: DARK.slice(0, 3), contrast: 200, spread: 0 };
  setTimeout(() => port.onmessage({ data: { id, ms: 20, found: { speaker: '', width: W, height: H, text: seen, box: seen ? { x: 10, y: 20, w: seen.length * 9, h: 24 } : null, colours: seen ? [colour] : [], color: colour, lineHeight: 24, conf: 0.99 } } }), 20);
} };
await import('../src/capture/capture.js');
connect({ source: window, data: 'lt-port', ports: [port] });
after(() => { open = false; setImmediate(() => process.exit()); });

const watching = () => ({ displayId: 1, voices: false, watch: { region: { x: 0, y: 0, w: 1, h: 1 }, recogniser: 'auto' }, blend: true }), paused = { displayId: 1, voices: false, watch: null };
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
  assert.ok(copied > 5 && !drawn, 'only the framed part is converted');
});

test('what lies behind a line is sent again when the scene goes on, and no more once the line has gone', async () => {
  const grounds = () => events.filter((e) => e.type === 'ground').map((e) => e.message), middle = (p) => { const i = (Math.floor(p.height / 2) * p.width + Math.floor(p.width / 2)) * 4; return [...p.data.slice(i, i + 3)]; };
  const line = events.findLast((e) => e.type === 'line');
  assert.ok(Math.abs(middle(line.patch)[0] - 20) < 12, 'the picture without the letters comes with the line');
  await wait(300);
  assert.deepEqual(grounds(), [], 'nothing new as long as nothing moves');
  DARK = [90, 40, 30, 255];
  assert.ok(await until(() => grounds().length));
  const { serial, patches } = grounds().at(-1);
  assert.equal(serial, line.serial);
  assert.ok(patches.length === 1 && Math.abs(middle(patches[0])[0] - 90) < 15, `${middle(patches[0])}`);
  await wait(900);
  const { length } = grounds();
  await wait(300);
  assert.equal(grounds().length, length, 'the scene has come to rest');
  text = '';
  assert.ok(await until(() => events.at(-1).type !== 'line' && events.some((e, i) => i > events.indexOf(line) && (e.type === 'typing' || e.type === 'clear'))));
  DARK = [20, 90, 30, 255];
  const { length: last } = grounds();
  await wait(400);
  assert.equal(grounds().length, last);
});

test('the picture behind the letters is painted while it is still being watched whether more comes', async () => {
  const painted = [], { begin } = Ground.prototype;
  Ground.prototype.begin = function (image, groups, moving) { painted.push({ at: performance.now(), w: groups[0].texts[0].w }); return begin.call(this, image, groups, moving); };
  try {
    const before = lines().length;
    text = 'Go home.';
    assert.ok(await until(() => painted.length === 1));
    text = 'Go home. It is late.'; // more comes after all
    assert.ok(await until(() => lines().length > before));
    const line = events.findLast((e) => e.type === 'line'), late = performance.now();
    assert.deepEqual([line.text, lines().length], [text, before + 1]);
    assert.deepEqual(painted.map((p) => p.w), [72, 180], 'once for each text that seemed complete');
    assert.ok(late - painted[1].at > 15, `${late - painted[1].at} ms before the line`); // about 150; on a computer that is very busy it can be 38
    assert.ok(line.patch.w >= 180, 'and the picture is that of the whole line');
  } finally { Object.assign(Ground.prototype, { begin }); }
});

test('where the translation stands beside the text, no picture of what lies behind it is painted', async () => {
  const { begin } = Ground.prototype, { length } = events.filter((e) => e.type === 'ground');
  let painted = 0;
  Ground.prototype.begin = function (...o) { painted++; return begin.apply(this, o); };
  try {
    capture({ ...watching(), blend: false });
    for (const next of ['Who is there?', 'Only me.']) { text = next; assert.ok(await until(() => lines().at(-1) === next)); }
    DARK = [60, 20, 70, 255];
    await wait(300);
    assert.deepEqual([painted, events.filter((e) => e.type === 'ground').length, events.findLast((e) => e.type === 'line').patch], [0, length, undefined]);
  } finally { Object.assign(Ground.prototype, { begin }); capture(watching()); }
});

test('a kind of picture that cannot be copied is drawn', async () => {
  copies = false;
  text = 'The door is open now.';
  assert.ok(await until(() => lines().at(-1) === text));
  assert.ok(await until(() => drawn > 3), 'and goes on after the last refusal');
  assert.ok(!events.some((e) => e.type === 'capture-failed'));
});
