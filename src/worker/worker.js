// Background process for the two small jobs that need ONNX Runtime: reading text and noticing speech.
// Pictures and sound come straight from the capture window; results go back there or to the main process.
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { Ocr } from './ocr.js';
import { Vad } from './vad.js';
import { Leveller, Segmenter, toWav } from '../shared/segmenter.js';

let ocr, vad, segmenter, port;
const leveller = new Leveller();
let queue = Promise.resolve();
let speaking = false;
let reader = { key: '', name: '', reads: 0 }; // what "auto" has settled on for the framed area
let before = null; // the picture read last, with its lines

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
    vad = Vad.create(ort, path.join(data.models, 'vad', 'silero_vad.onnx'));
    // Load the readers before the first line appears.
    Promise.all([ocr.detector(), ocr.recogniser('main')]).then(() => process.parentPort.postMessage({ type: 'ready' }), report);
  }
});

async function onMessage(m) {
  if (m.type === 'read') {
    const t = performance.now();
    try {
      const image = { data: new Uint8ClampedArray(m.data), width: m.width, height: m.height };
      const key = `${m.width}x${m.height}`;
      const auto = m.recogniser === 'auto';
      // Look again now and then, in case the first text seen was not typical.
      const known = auto && reader.key === key && reader.name && reader.reads++ % 60 !== 59;
      const recogniser = known ? reader.name : m.recogniser;
      if (m.afresh || before?.recogniser !== recogniser || before.key !== key) before = null;
      const { lines, recogniser: used } = await ocr.read(image, { recogniser, maxSide: m.maxSide, before, textHeight: before?.textHeight });
      if (auto && !known) reader = { key, name: lines.length ? used : '', reads: 0 };
      const heights = lines.map((l) => l.h).sort((p, q) => p - q);
      before = { key, recogniser: auto && lines.length ? reader.name : recogniser, image, lines, textHeight: heights[0] ?? before?.textHeight ?? 0 };
      port.postMessage({ type: 'lines', id: m.id, lines, ms: performance.now() - t });
    } catch (e) { port.postMessage({ type: 'lines', id: m.id, lines: [], error: String(e?.message ?? e) }); report(e); }
  } else if (m.type === 'audio') {
    // One frame after the other: the detector remembers what it has just heard.
    queue = queue.then(() => hear(new Float32Array(m.pcm))).catch(report);
  } else if (m.type === 'audio-reset') {
    queue = queue.then(async () => { (await vad).reset(); segmenter.reset(); speaking = false; });
  }
}

async function hear(frame) {
  const p = await (await vad).probability(leveller.raise(frame));
  const line = segmenter.push(frame, p);
  if (segmenter.talking !== speaking) {
    speaking = segmenter.talking;
    process.parentPort.postMessage({ type: 'speaking', speaking });
  }
  if (line) process.parentPort.postMessage({ type: 'speech', wav: toWav(line.samples), ms: line.ms, prob: line.prob });
}
