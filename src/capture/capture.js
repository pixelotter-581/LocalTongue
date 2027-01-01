// Hidden window that looks at the screen and listens to what the computer plays. Nothing is stored:
// pictures and sound go to the background worker and are forgotten.
import { Ground } from '../shared/backdrop.js';
import { Watcher } from '../shared/watch.js';
import { cut } from './cut.js';

const TICK = 30; // ms, the beat at which the watcher decides when nothing new comes
const APART = 55; // ms between two pictures at least: the watcher compares each with the one before
// Windows keeps two pictures of the screen in a queue, and the browser engine takes the older one. So a picture is about two intervals old when it
// arrives: 150 to 180 ms at 15 pictures a second, 85 ms at 30.
const RATE = 30;

let port;
const waiting = new Map();
let nextId = 1;
const portReady = new Promise((resolve) => {
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data !== 'lt-port') return;
    [port] = e.ports;
    // A new line means that the reader was started again: what the old one was asked will not be answered.
    for (const answer of waiting.values()) answer({ found: null });
    waiting.clear();
    port.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
    resolve();
  });
});

let state = { watch: null, voices: false, displayId: null };
let stream = null, reader = null, latest = null, fresh = false, audio = null, timer = null;

window.lt.on('capture', (next) => { attempts = 0; want(next); });
const fail = (e) => window.lt.call('capture-failed', String(e?.message ?? e));

let attempts = 0, again = null;
/** Just after waking up, or while Windows asks for the password, there may be no picture to be had. So it is tried for a while. */
async function want(next) {
  clearTimeout(again);
  try {
    await apply(next);
    if (attempts > 1) fail(''); // the message can go
    attempts = 0;
  } catch (e) {
    stop();
    if (++attempts > 1) fail(e);
    if (attempts < 20) again = setTimeout(() => want(state), 3000);
  }
}

function restart() {
  applying = applying.catch(() => {}).then(stop);
  want(state);
}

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
    if (wantVideo) { watch(next.watch); timer ??= setInterval(look, TICK); } else { clearInterval(timer); timer = null; place = ''; } // what still stands there afterwards is to be translated again
  });
  return applying;
}

async function start(video, sound) {
  // The browser engine only hands out sound together with a picture; without need the picture is dropped again.
  stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { max: video ? RATE : 1 }, width: { max: 7680 }, height: { max: 4320 } },
    audio: sound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
  });
  // Ended by Windows, not by us: the display or the sound output is gone, or its driver was renewed.
  for (const track of [...(video ? stream.getVideoTracks() : []), ...stream.getAudioTracks()]) track.addEventListener('ended', () => setTimeout(restart, 1000));
  if (video) {
    reader = new MediaStreamTrackProcessor({ track: stream.getVideoTracks()[0], maxBufferSize: 1 }).readable.getReader();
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
    if (timer) setTimeout(look, Math.max(0, APART - (performance.now() - lookedAt))); // not only at the next beat
  }
}

/** The output that Windows uses at the moment. */
async function usualOutput() {
  const d = (await navigator.mediaDevices.enumerateDevices()).find((x) => x.kind === 'audiooutput' && x.deviceId === 'default');
  return d ? `${d.label} ${d.groupId}` : '';
}
// Listening stays with the output it began with. When the player plugs in a headset, that one falls silent.
let output = '';
setInterval(async () => { if (audio && await usualOutput() !== output && audio) restart(); }, 2500);

async function startAudio(media) {
  output = await usualOutput();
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

const read = (image, recogniser, afresh) => new Promise((resolve) => {
  const id = nextId++;
  waiting.set(id, resolve);
  const data = image.data.buffer;
  // Copied on purpose: a transferred buffer arrives in the other process as null.
  port.postMessage({ type: 'read', id, data, width: image.width, height: image.height, place, recogniser, afresh, maxSide: 1280 });
});

let watched = null, place = '';
let ground = new Ground(), draft = new Ground(), ready = null;
let serial = 0; // tells which line a picture of the ground belongs to
/** A bar or a button fills itself. Everything else gets the game's own picture without the letters. */
const groupsOf = (event) => (event.answers ? event.answers.map((a) => ({ texts: a.color.tight ? null : [a], tall: a.lineHeight, plain: a.color.spread < 3 }))
  : [{ texts: [{ ...event.box, color: event.color }, ...(event.nameBox ? [{ ...event.nameBox, color: event.nameColor }] : [])], tall: event.lineHeight }]);
const watcher = new Watcher({
  async read(image, afresh) {
    const { found, ms } = await read(image, watched.recogniser, afresh);
    return found && { ...found, ms, image };
  },
  // The picture takes some 25 ms, and the watcher still waits whether more is being typed. It is needed only if the translation covers the original.
  prepare(found) { if (state.blend) ready = { image: found.image, patches: draft.begin(found.image, groupsOf(found), watcher.moving) }; },
  emit({ image, ...event }) {
    if (event.type === 'line') {
      event.serial = ++serial;
      const done = ready?.image === image && ready;
      if (done) [ground, draft] = [draft, ground];
      ready = null;
      if (!state.blend) ground.end();
      const patches = done ? done.patches : state.blend ? ground.begin(image, groupsOf(event), event.moving) : [];
      if (event.answers) event.answers = event.answers.map((a, i) => ({ ...a, patch: patches[i] })); else [event.patch] = patches;
    } else if (!event.goesOn) ground.end();
    window.lt.call('text', event);
  },
});

function watch(next) {
  const now = JSON.stringify(next);
  if (now !== place) { watcher.reset(); ground.end(); }
  place = now;
  watched = next;
}

let lookedAt = 0, cutting = false, missed = 0;
/** One picture may be lost while the display changes. Only if none can be had any more, the player is told. */
const look = () => tick().then((seen) => { if (seen) missed = 0; }, (e) => { if (++missed === 20) fail(e); });
async function tick() {
  if (cutting) return;
  let image = null;
  if (fresh && latest && performance.now() - lookedAt >= APART) {
    const at = place;
    fresh = false;
    lookedAt = performance.now();
    cutting = true;
    try { image = await cut(latest, watched.region); } finally { cutting = false; }
    if (place !== at) return; // the frame has been moved meanwhile
  }
  watcher.tick(image).catch(fail);
  const patches = image && ground.next(image);
  if (patches) window.lt.call('ground', { serial, patches });
  return Boolean(image);
}
/** For looking in from outside while testing. */
window.report = () => ({ port: Boolean(port), state, tracks: stream?.getTracks().map((x) => `${x.kind} ${x.readyState}`), latest: latest && [latest.displayWidth, latest.displayHeight], output, attempts, last: watcher.sent?.text, busy: watcher.busy, moved: Math.round(performance.now() - watcher.movedAt), waiting: waiting.size, timer: Boolean(timer) });
