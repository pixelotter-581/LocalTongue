// Hidden window that looks at the screen and listens to what the computer plays. Nothing is stored:
// pictures and sound go to the background worker and are forgotten.
import { describe } from '../shared/layout.js';
import { Watcher } from '../shared/watch.js';

const TICK = 60; // ms between looks at the framed area

let port;
const waiting = new Map();
let nextId = 1;
const portReady = new Promise((resolve) => {
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data !== 'lt-port') return;
    [port] = e.ports;
    // A new line means that the reader was started again: what the old one was asked will not be answered.
    for (const answer of waiting.values()) answer({ lines: [], ms: 0 });
    waiting.clear();
    port.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
    resolve();
  });
});

let state = { watch: null, voices: false, displayId: null };
let stream = null, reader = null, latest = null, fresh = false, audio = null, timer = null;

window.lt.on('capture', (next) => { apply(next).catch(fail); });
const fail = (e) => window.lt.call('capture-failed', String(e?.message ?? e));

let applying = Promise.resolve();
/** Bring the running streams in line with what is wanted. Calls are handled strictly in order. */
function apply(next) {
  applying = applying.catch(() => {}).then(async () => {
    await portReady;
    const moved = next.displayId !== state.displayId;
    state = next;
    const wantVideo = Boolean(next.watch), wantAudio = next.voices;
    if (stream && (moved || (!wantVideo && !wantAudio) || (wantAudio && !stream.getAudioTracks().length) || (wantVideo && !stream.getVideoTracks().length))) stop();
    if (!stream && (wantVideo || wantAudio)) await start(wantVideo, wantAudio);
    if (stream && !wantAudio) stopAudio();
    if (stream && !wantVideo) stopVideo();
    if (wantVideo) { watch(next.watch); timer ??= setInterval(tick, TICK); } else { clearInterval(timer); timer = null; }
  });
  return applying;
}

async function start(video, sound) {
  // The browser engine only hands out sound together with a picture; without need the picture is dropped again.
  stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { max: video ? 15 : 1 }, width: { max: 7680 }, height: { max: 4320 } },
    audio: sound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
  });
  if (video) {
    const track = stream.getVideoTracks()[0];
    track.addEventListener('ended', () => { if (state.watch) { stop(); setTimeout(() => apply(state).catch(fail), 1000); } });
    reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
    pump(reader);
  }
  if (sound && stream.getAudioTracks().length) await startAudio(new MediaStream(stream.getAudioTracks()));
}

async function pump(r) {
  for (;;) {
    const { value, done } = await r.read().catch(() => ({ done: true }));
    if (done) return;
    if (r !== reader) { value.close(); return; }
    latest?.close();
    latest = value;
    fresh = true;
  }
}

async function startAudio(media) {
  port.postMessage({ type: 'audio-reset' });
  const context = new AudioContext({ sampleRate: 16000 });
  await context.audioWorklet.addModule('frames.js');
  const node = new AudioWorkletNode(context, 'frames', { numberOfOutputs: 0 });
  node.port.onmessage = ({ data }) => port.postMessage({ type: 'audio', pcm: data });
  context.createMediaStreamSource(media).connect(node);
  audio = { context, node };
}

function stopAudio() {
  if (!audio) return;
  audio.node.port.onmessage = null;
  audio.context.close();
  audio = null;
  for (const t of stream?.getAudioTracks() ?? []) { t.stop(); stream.removeTrack(t); }
}

function stopVideo() {
  reader?.cancel().catch(() => {});
  reader = null;
  latest?.close();
  latest = null;
  for (const t of stream?.getVideoTracks() ?? []) { t.stop(); stream.removeTrack(t); }
}

function stop() {
  stopAudio();
  stopVideo();
  for (const t of stream?.getTracks() ?? []) t.stop();
  stream = null;
}

const canvas = new OffscreenCanvas(8, 8);
const pen = canvas.getContext('2d', { willReadFrequently: true });

/** The framed part of the newest picture, in the screen's own pixels. */
function crop(frame, r) {
  const W = frame.displayWidth, H = frame.displayHeight;
  const w = Math.max(8, Math.round(r.w * W)), h = Math.max(8, Math.round(r.h * H));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  pen.drawImage(frame, Math.round(r.x * W), Math.round(r.y * H), w, h, 0, 0, w, h);
  return pen.getImageData(0, 0, w, h);
}

const read = (image, recogniser, afresh) => new Promise((resolve) => {
  const id = nextId++;
  waiting.set(id, resolve);
  const data = image.data.buffer;
  // Copied on purpose: a transferred buffer arrives in the other process as null.
  port.postMessage({ type: 'read', id, data, width: image.width, height: image.height, recogniser, afresh, maxSide: 1280 });
});

let watched = null;
const watcher = new Watcher({
  async read(image, afresh) {
    const { width, height } = image;
    const { lines, ms } = await read(image, watched.recogniser, afresh);
    return { ...describe(lines), width, height, ms };
  },
  emit: (event) => window.lt.call('text', event),
});

function watch(next) {
  if (JSON.stringify(next) !== JSON.stringify(watched)) watcher.reset();
  watched = next;
}

let skipped = false;
function tick() {
  if (watcher.quiet && (skipped = !skipped)) return;
  const image = fresh && latest ? crop(latest, watched.region) : null;
  fresh = false;
  watcher.tick(image).catch(fail);
}
/** For looking in from outside while testing. */
window.report = () => ({ port: Boolean(port), state, tracks: stream?.getTracks().map((x) => `${x.kind} ${x.readyState}`), latest: latest && [latest.displayWidth, latest.displayHeight], last: watcher.sent?.text, busy: watcher.busy, moved: Math.round(performance.now() - watcher.movedAt), waiting: waiting.size, timer: Boolean(timer) });
