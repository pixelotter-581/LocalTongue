// Background process for the two small jobs that need ONNX Runtime: reading text and noticing speech.
// Pictures and sound come straight from the capture window; results go back there or to the main process.
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { Ocr } from './ocr.js';
import { BoxReader } from './reader.js';
import { Vad } from './vad.js';
import { Centre } from '../shared/centre.js';
import { FRAME, Leveller, Segmenter, toWav } from '../shared/segmenter.js';

let ocr, ears, segmenter, port;
const centre = new Centre();
let queue = Promise.resolve();
let speaking = false;
let reader = null, place = ''; // for the framed area, with what it has learned there

const report = (e) => process.parentPort.postMessage({ type: 'error', message: String(e?.stack ?? e) });

process.parentPort.on('message', ({ data, ports }) => {
  if (data.type === 'read-screen') {
    ocr.read({ data: new Uint8ClampedArray(data.data), width: data.width, height: data.height }, { recogniser: data.recogniser, maxSide: 1920 })
      .then(({ lines }) => process.parentPort.postMessage({ type: 'screen-lines', id: data.id, lines }), (e) => process.parentPort.postMessage({ type: 'screen-lines', id: data.id, error: String(e?.message ?? e) }));
    return;
  }
  if (data.type === 'start') {
    port?.close();
    port = ports[0];
    port.on('message', (m) => { onMessage(m.data).catch(report); });
    port.start();
    if (ocr) return; // only the other end is new
    ocr = new Ocr(ort, path.join(data.models, 'ocr'), { threads: data.threads });
    segmenter = new Segmenter();
    ears = Vad.create(ort, path.join(data.models, 'vad', 'silero_vad.onnx')).then((vad) => [vad, vad.twin()].map((v) => ({ vad: v, leveller: new Leveller() })));
    // Load the readers before the first line appears. If the program has to find out which script it is, it needs all of them.
    Promise.all([ocr.detector(), ocr.recogniser('main')]).then(async () => {
      process.parentPort.postMessage({ type: 'ready' });
      if (data.auto) for (const name of ['korean', 'cyrillic']) await ocr.recogniser(name);
    }).catch(report);
  }
});

async function onMessage(m) {
  if (m.type === 'read') {
    const t = performance.now();
    try {
      const image = { data: new Uint8ClampedArray(m.data), width: m.width, height: m.height };
      if (!reader || m.place !== place) { place = m.place; reader = new BoxReader(ocr, m.recogniser); }
      port.postMessage({ type: 'read', id: m.id, found: await reader.read(image, { afresh: m.afresh, maxSide: m.maxSide }), ms: performance.now() - t });
    } catch (e) { port.postMessage({ type: 'read', id: m.id, found: null }); report(e); }
  } else if (m.type === 'audio') {
    // One frame after the other: the detector remembers what it has just heard.
    queue = queue.then(() => hear(new Float32Array(m.pcm, 0, FRAME), new Float32Array(m.pcm, FRAME * 4, FRAME))).catch(report);
  } else if (m.type === 'audio-reset') {
    queue = queue.then(async () => { for (const e of await ears) e.vad.reset(); centre.reset(); segmenter.reset(); speaking = false; });
  }
}

/** Somebody speaks if it can be heard in the whole sound or in the middle of it. What is said is read from the whole sound. */
async function hear(frame, side) {
  const [whole, inside] = await ears, middle = centre.push(frame, side);
  const p = Math.max(await whole.vad.probability(whole.leveller.raise(frame)), middle ? await inside.vad.probability(inside.leveller.raise(middle)) : 0);
  const line = segmenter.push(frame, p);
  if (segmenter.talking !== speaking) {
    speaking = segmenter.talking;
    process.parentPort.postMessage({ type: 'speaking', speaking });
  }
  if (line) process.parentPort.postMessage({ type: 'speech', wav: toWav(line.samples), ms: line.ms, prob: line.prob, began: line.began, ended: line.ended });
}
