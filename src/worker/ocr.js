// Text recognition with PaddleOCR's small models (Apache-2.0), run by ONNX Runtime on the processor.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cropToTensor, sameLetters, textColors, typeSize } from '../shared/image.js';

const DET_MEAN = [0.485, 0.456, 0.406], DET_STD = [0.229, 0.224, 0.225];
const REC_MEAN = [0.5, 0.5, 0.5], REC_STD = [0.5, 0.5, 0.5];
const REC_HEIGHT = 48;
// The reader looks at strips of eight pixels, so narrow twins such as "ll" or "..." melt into one. Drawn wider they stay apart.
// Chinese and Japanese characters are wide enough and are read best as they are.
const WIDER = 1.3;

/** Turn the detector's probability map into upright boxes (connected areas, slightly enlarged). */
export function mapToBoxes(prob, w, h, { thresh = 0.2, boxThresh = 0.45, unclip = 1.4, minSize = 3 } = {}) {
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const boxes = [];
  for (let start = 0; start < prob.length; start++) {
    if (seen[start] || prob[start] <= thresh) continue;
    let top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, sum = 0, n = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const p = stack[--top];
      const x = p % w, y = (p / w) | 0;
      sum += prob[p]; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !seen[p - 1] && prob[p - 1] > thresh) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x < w - 1 && !seen[p + 1] && prob[p + 1] > thresh) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && !seen[p - w] && prob[p - w] > thresh) { seen[p - w] = 1; stack[top++] = p - w; }
      if (y < h - 1 && !seen[p + w] && prob[p + w] > thresh) { seen[p + w] = 1; stack[top++] = p + w; }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const score = sum / n;
    if (bw < minSize || bh < minSize || score < boxThresh) continue;
    const d = (bw * bh * unclip) / (2 * (bw + bh));
    boxes.push({ x: x0 - d, y: y0 - d, w: bw + 2 * d, h: bh + 2 * d, score });
  }
  return boxes;
}

/** Greedy CTC decoding: best class per step, repeats and blanks dropped, blank = 0. */
export function ctcDecode(logits, steps, classes, chars) {
  let text = '', conf = 0, n = 0, last = 0;
  for (let t = 0; t < steps; t++) {
    let best = 0, p = -Infinity;
    for (let c = 0, o = t * classes; c < classes; c++) if (logits[o + c] > p) { p = logits[o + c]; best = c; }
    if (best !== 0 && best !== last) { text += chars[best - 1] ?? ' '; conf += p; n++; }
    last = best;
  }
  return { text, conf: n ? conf / n : 0 };
}

// Accented letters of the languages offered. Others, such as the Latvian ņ, are plain letters with a speck of light.
const ACCENTED = new Set('áàâäãåąăæćčçďđéèêëěęğíìîïıİłñńňóòôöõőøœřśšşťúùûüůűýÿźžżßơư');
const plain = (c) => (c < '\u0080' || ACCENTED.has(c) || ACCENTED.has(c.toLowerCase()) || (c >= '\u1ea0' && c <= '\u1ef9') ? c : c.normalize('NFD').replace(/\p{M}/gu, '') || c);

const GERMAN = /[äöü]|(?<!\p{L})(und|nicht|ist|der|die|das|ein|ich|du|es|zu|sie|wir|ihr|mir|was)(?!\p{L})/iu;

/** Mend what the shapes alone cannot tell, such as a capital I and a small l: where only one of them makes a word, use it. */
export const repair = (t) => (GERMAN.test(t) ? t.replace(/(?<=\p{L}[aeiouäöü])B(?!\p{Lu})/gu, 'ß') : t)
  .replace(/\p{Script=Latin}/gu, plain)
  .replace(/(^|[\s"“'‘(¿¡.!?…—-])l(?=['’](?:m|ve|ll|d)(?![\p{L}]))/gu, '$1I')
  .replace(/(^|[.!?…]["”']?\s+|\s)l(?=\s+\p{Ll})/gu, '$1I')
  .replace(/(?<=\p{Ll})I(?=\p{Ll})/gu, 'l')
  // Chinese characters that look like katakana, between katakana.
  .replace(/(?<=[\u30a1-\u30fa\u30fc])[卜口二力工夕八一](?![\u4e00-\u9fff])|(?<![\u4e00-\u9fff])[卜口二力工夕八](?=[\u30a1-\u30fa\u30fc])/g, (c) => 'トロニカエタハー'['卜口二力工夕八一'.indexOf(c)])
  // Small kana read as large ones, in combinations that are never written that way.
  .replace(/(?<=[シジ])[ヤユヨ]|(?<=チ)[ヤユ]/g, (c) => 'ャュョ'['ヤユヨ'.indexOf(c)])
  // Korean is written with a space after punctuation, which the reader likes to swallow.
  .replace(/(?<=\p{Script=Hangul}[.,!?…])(?=\p{L})/gu, ' ')
  // Dots melt together or come out as a mixture. One spelling for all, or the same line would look like two.
  .replace(/[.…]{2,}/gu, /[\u3040-\u30ff\u4e00-\u9fff]/.test(t) ? '……' : '...')
  // Specks of light between or behind words.
  .replace(/(?<=\p{L})[º°•](?=\p{L})/gu, ' ')
  .replace(/(?<=[\p{L}\p{N}][.!?…])\s+[.·•°ºo]$/gu, '');

const isScreen = (img) => img.width * img.height > 1.2e6;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export class Ocr {
  constructor(ort, dir, { threads = 2 } = {}) {
    this.ort = ort;
    this.dir = dir;
    this.options = { intraOpNumThreads: threads, interOpNumThreads: 1, executionMode: 'sequential', graphOptimizationLevel: 'all', logSeverityLevel: 3,
      enableMemPattern: false, // every picture has another size
      extra: { session: { intra_op: { allow_spinning: '0' } } } }; // no busy waiting: the game needs the processor
    this.rec = new Map();
    this.wide = false; // the text read last was in narrow letters
  }

  async #session(name, options = {}) {
    const file = path.join(this.dir, name, 'inference.onnx');
    return this.ort.InferenceSession.create(file, { ...this.options, ...options });
  }

  /**
   * ONNX Runtime keeps its memory for the next picture. That makes reading dialogue a third faster, but one whole
   * screen would leave 300 MB behind. So screens have a session of their own that keeps nothing.
   */
  async detector(screen = false) {
    if (screen) return (this.detScreen ??= this.#session('det', { enableCpuMemArena: false }));
    return (this.det ??= this.#session('det'));
  }

  /** @param {'main'|'korean'|'cyrillic'} name */
  async recogniser(name) {
    if (!this.rec.has(name)) {
      this.rec.set(name, (async () => {
        const chars = JSON.parse(await readFile(path.join(this.dir, name, 'chars.json'), 'utf8'));
        return { session: await this.#session(name), chars };
      })());
    }
    return this.rec.get(name);
  }

  async detect(img, maxSide = 1280) {
    const session = await this.detector(isScreen(img));
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(32, Math.round((img.width * k) / 32) * 32), h = Math.max(32, Math.round((img.height * k) / 32) * 32);
    const input = cropToTensor(img, 0, 0, img.width, img.height, w, h, DET_MEAN, DET_STD);
    const out = await session.run({ [session.inputNames[0]]: new this.ort.Tensor('float32', input, [1, 3, h, w]) });
    const map = out[session.outputNames[0]];
    const mh = map.dims.at(-2), mw = map.dims.at(-1);
    const fx = img.width / mw, fy = img.height / mh;
    return mapToBoxes(map.data, mw, mh).map((b) => {
      const x = Math.max(0, b.x * fx), y = Math.max(0, b.y * fy);
      return { x, y, w: Math.min(img.width, (b.x + b.w) * fx) - x, h: Math.min(img.height, (b.y + b.h) * fy) - y, score: b.score };
    });
  }

  async recognise(img, box, name = 'main', wide = this.wide) {
    const { session, chars } = await this.recogniser(name);
    const w = Math.min(3200, Math.max(48, Math.ceil((REC_HEIGHT * box.w * (wide || name !== 'main' ? WIDER : 1)) / box.h)));
    const input = cropToTensor(img, box.x, box.y, box.w, box.h, w, REC_HEIGHT, REC_MEAN, REC_STD);
    const out = await session.run({ [session.inputNames[0]]: new this.ort.Tensor('float32', input, [1, 3, REC_HEIGHT, w]) });
    const t = out[session.outputNames[0]];
    return ctcDecode(t.data, t.dims[1], t.dims[2], chars);
  }

  /**
   * Which reader suits this picture? The main one knows Latin letters, Chinese and Japanese; Korean and
   * Cyrillic have their own. Tries all three on the largest pieces of text and trusts the surest,
   * as long as it really found letters of its script.
   */
  async choose(img, boxes) {
    const sample = [...boxes].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 3);
    const own = { korean: /\p{Script=Hangul}/gu, cyrillic: /\p{Script=Cyrillic}/gu };
    let best = 'main', bestScore = 0;
    for (const name of ['main', 'korean', 'cyrillic']) {
      let score = 0, share = 0;
      for (const b of sample) {
        const { text, conf } = await this.recognise(img, b, name);
        score += conf / sample.length;
        if (own[name]) share += (text.match(own[name])?.length ?? 0) / Math.max(1, text.replace(/[\s\d\p{P}]/gu, '').length) / sample.length;
      }
      if (name === 'main') bestScore = score;
      else if (share > 0.4 && score > bestScore + 0.02) { best = name; bestScore = score; }
    }
    return best;
  }

  /**
   * Find and read all text. Returns { lines: [{ text, conf, x, y, w, h, color }], recogniser } from top to bottom.
   * @param {{ image, lines }} [o.before]  the previous picture of the same place: rows that have not changed are not read again
   * @param {number} [o.textHeight]  usual height of a row, if known: large letters are found in a somewhat smaller picture just as well
   */
  async read(img, { recogniser = 'main', maxSide = 1280, minConf = 0.55, before, textHeight = 0 } = {}) {
    const longest = Math.max(img.width, img.height);
    const enough = textHeight ? Math.max(320, Math.min(maxSide, longest * Math.min(1, 28 / textHeight))) : maxSide;
    let boxes = await this.detect(img, enough);
    if (!boxes.length && enough < Math.min(maxSide, longest)) boxes = await this.detect(img, maxSide);
    boxes.sort((a, b) => a.y - b.y || a.x - b.x);
    if (recogniser === 'auto') recogniser = boxes.length ? await this.choose(img, boxes) : 'main';
    const lines = [];
    for (const b of boxes) {
      const near = 0.2 * b.h;
      const old = before?.lines.find((l) => Math.abs(l.x - b.x) < near && Math.abs(l.y - b.y) < near && Math.abs(l.w - b.w) < near && Math.abs(l.h - b.h) < near && sameLetters(before.image, img, l, l.color));
      if (old) { lines.push(old); continue; }
      let { text, conf } = await this.recognise(img, b, recogniser, isScreen(img) ? false : this.wide);
      if (conf >= minConf && (text.match(/\p{L}/gu)?.length ?? 0) > 3) {
        const wide = !CJK.test(text);
        // A screen is a mixture of many texts, so there only those are read again that were hard to read.
        const again = isScreen(img) ? wide && conf < 0.97 : wide !== this.wide;
        if (!isScreen(img)) this.wide = wide;
        if (again && recogniser === 'main') ({ text, conf } = await this.recognise(img, b, recogniser, wide));
      }
      const t = repair(text.replace(/\s+/g, ' ').trim());
      if (!t || conf < minConf) continue;
      const color = textColors(img, b);
      lines.push({ text: t, conf, x: b.x, y: b.y, w: b.w, h: b.h, color, size: typeSize(img, b, color, t) });
    }
    return { lines, recogniser };
  }
}
