// Text recognition with PaddleOCR's small models (Apache-2.0), run by ONNX Runtime on the processor.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cropToTensor, sameLetters, stacked, stillThere, textColors, typeSize, widen } from '../shared/image.js';
import { isYesOrNo } from '../shared/menu.js';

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

// A speck of light above a letter is easily taken for an accent, but it leaves the plain letter possible as well. A real accent is nearly always read with certainty.
const CERTAIN = 0.98;
// Only nearly: on a restless background one in fourteen is not. In an English text almost all of them are in names ("Zoë", "Škoda"), so a word with a capital letter is left as it was read.
const NAME = /\p{Lu}\p{L}*$/u;

/**
 * Greedy CTC decoding: best class per step, repeats and blanks dropped, blank = 0.
 * @param {Int32Array} [plain]  for texts without accents, from withoutAccents(): where the reader is not certain of one, take the plain letter, except in names
 */
export function ctcDecode(logits, steps, classes, chars, plain) {
  let text = '', conf = 0, n = 0, last = 0;
  const near = (t, c) => Math.max(...[t - 1, t, t + 1].map((s) => (s >= 0 && s < steps ? logits[s * classes + c] : 0)));
  for (let t = 0; t < steps; t++) {
    let best = 0, p = -Infinity;
    for (let c = 0, o = t * classes; c < classes; c++) if (logits[o + c] > p) { p = logits[o + c]; best = c; }
    if (best !== 0 && best !== last) {
      const e = plain?.[best], letter = chars[best - 1] ?? ' ';
      text += e && (p < CERTAIN || near(t, e) > 1 - CERTAIN) && !NAME.test(text + letter) ? chars[e - 1] : letter;
      conf += p; n++;
    }
    last = best;
  }
  return { text, conf: n ? conf / n : 0 };
}

// Accented letters of the languages offered. Others, such as the Latvian ņ, are plain letters with a speck of light, and ø is a slanted o.
const ACCENTED = new Set('áàâäãåąăæćčçďđéèêëěęğíìîïıİłñńňóòôöõőœřśšşťúùûüůűýÿźžżßơư');
const plain = (c) => (c === 'ø' ? 'o' : c === 'Ø' ? 'O' : c < '\u0080' || ACCENTED.has(c) || ACCENTED.has(c.toLowerCase()) || (c >= '\u1ea0' && c <= '\u1ef9') ? c : c.normalize('NFD').replace(/\p{M}/gu, '') || c);

/** For every class of the recogniser that is a Latin letter with an accent: the class of the same letter without it, otherwise 0. */
export function withoutAccents(chars) {
  const at = new Map(chars.map((c, i) => [c, i + 1])), other = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ħ: 'h', ı: 'i', ø: 'o', Ø: 'O' };
  return Int32Array.from([0, ...chars.map((c) => { const e = other[c] ?? c.normalize('NFD').replace(/\p{M}/gu, ''); return e !== c && /^[a-z]$/i.test(e) ? at.get(e) ?? 0 : 0; })]);
}

const GERMAN = /[äöü]|(?<!\p{L})(und|nicht|ist|der|die|das|ein|ich|du|es|zu|sie|wir|ihr|mir|was)(?!\p{L})/iu;

/** Mend what the shapes alone cannot tell, such as a capital I and a small l: where only one of them makes a word, use it. */
export const repair = (t) => (GERMAN.test(t) ? t.replace(/(?<=\p{L}[aeiouäöü])B(?!\p{Lu})/gu, 'ß') : t)
  .replace(/\p{Script=Latin}/gu, plain)
  .replace(/(^|[\s"“'‘(¿¡.!?…—-])l(?=['’](?:m|ve|ll|d)(?![\p{L}]))/gu, '$1I')
  .replace(/(^|[.!?…]["”']?\s+|\s)l(?=\s+\p{Ll})/gu, '$1I')
  .replace(/(?<=\p{Ll})I(?=\p{Ll})/gu, 'l')
  .replace(/(?<=(?<!\p{L})(?:I|you|s?he|it|we|they|who|that|there)['’])(?:I[lI]|lI)(?!\p{L})/giu, 'll')
  // Chinese characters that look like katakana, between katakana.
  .replace(/(?<=[\u30a1-\u30fa\u30fc])[卜口二力工夕八一](?![\u4e00-\u9fff])|(?<![\u4e00-\u9fff])[卜口二力工夕八](?=[\u30a1-\u30fa\u30fc])/g, (c) => 'トロニカエタハー'['卜口二力工夕八一'.indexOf(c)])
  // The other way round, beside a Chinese character: 二人, 入口, 協力, 工場, 夕方, 八月. A number may stand before カ (3カ国).
  .replace(/(?<![\u30a1-\u30fa\u30fc])[ロニエタハ](?=[\u4e00-\u9fff])|(?<=[\u4e00-\u9fff])[ロニカタ](?![\u30a1-\u30fa\u30fc])/g, (c) => '口二力工夕八'['ロニカエタハ'.indexOf(c)])
  // Small kana read as large ones, in combinations that are never written that way.
  .replace(/(?<=[シジ])[ヤユヨ]|(?<=チ)[ヤユ]/g, (c) => 'ャュョ'['ヤユヨ'.indexOf(c)])
  .replace(/(?<=[\u30a1-\u30fa])(?<!ドイ)ツ(?=[トド])/g, 'ッ')
  // These three look the same in both kana: go by the letters beside them.
  .replace(/(?<![\u30a1-\u30fa\u30fc])[ヘベペ](?![\u30a1-\u30fa\u30fc])/g, (c) => 'へべぺ'['ヘベペ'.indexOf(c)])
  .replace(/(?<=[\u30a1-\u30fa\u30fc])[へべぺ](?=[\u30a1-\u30fa\u30fc])/g, (c) => 'ヘベペ'['へべぺ'.indexOf(c)])
  // A long vowel at the end of a cry, read as the number one.
  .replace(/(?<=[ぁ-おかがなねはへまゃやゅゆょよらわ])一(?=[。、！？!?…」』♪~～]|$)/g, 'ー')
  // 行< is 行く.
  .replace(/(?<=[\u3040-\u30ff\u4e00-\u9fff])[<＜](?![<＜\w])/g, (c) => (/[\u3040-\u30ff]/.test(t) ? 'く' : c))
  // Korean is written with a space after punctuation, which the reader likes to swallow.
  .replace(/(?<=\p{Script=Hangul}[.,!?…])(?=\p{L})/gu, ' ')
  // Dots melt together or come out as a mixture. One spelling for all, or the same line would look like two.
  .replace(/[.…]{2,}/gu, /[\u3040-\u30ff\u4e00-\u9fff]/.test(t) ? '……' : '...')
  // Specks of light between or behind words.
  .replace(/(?<=\p{L})[º°•](?=\p{L})/gu, ' ')
  .replace(/(?<=[\p{L}\p{N}][.!?…])\s+[.·•°ºo]$|(?<=[。！？…」』）])[.,·•]$/gu, '');

const clean = (s) => repair(s.replace(/\s+/g, ' ').trim());
const letters = (s) => s.replace(/[^\p{L}\p{N}ー]/gu, '');
const sameRow = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.6 * Math.min(a.h, b.h);

/** Two boxes in one row that run into each other share a letter: make them one. Flat ones right behind a letter are dots ("……"), but not a row of text beside something tall. */
export function joinOverlaps(boxes) {
  const out = [];
  for (const b of [...boxes].sort((p, q) => p.x - q.x)) {
    const dots = (o) => b.w > 1.6 * b.h && b.h < 0.6 * o.h && o.h < 1.6 * o.w && b.x - o.x - o.w < 0.7 * o.h;
    const a = out.find((o) => sameRow(o, b) && ((o.x + o.w > b.x && Math.max(o.h, b.h) < 1.6 * Math.min(o.h, b.h)) || dots(o)));
    if (!a) { out.push({ ...b }); continue; }
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    Object.assign(a, { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, score: Math.min(a.score, b.score) });
  }
  return out.sort((p, q) => p.y - q.y || p.x - q.x);
}
/** Pixels between a box and the next one in the same row. */
const room = (b, boxes, side) => Math.min(Infinity, ...boxes.filter((o) => (side < 0 ? o.x < b.x && o.x + o.w <= b.x + 1 : o.x > b.x && o.x >= b.x + b.w - 1) && sameRow(o, b)).map((o) => (side < 0 ? b.x - o.x - o.w : o.x - b.x - b.w)));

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
    this.english = false; // the text in the frame is most likely English, which has no accents. Elsewhere on the screen there may be anything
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

  /** Text in one part of the picture, where the finder has perhaps missed a short row. */
  async readIn(img, area, { recogniser = 'main', minConf = 0.9 } = {}) {
    const boxes = await this.detect(img, 1280, area), lines = [];
    for (const b of boxes) lines.push(...await this.#row(img, b, boxes, { recogniser, minConf }));
    return lines;
  }

  /** @param {'main'|'korean'|'cyrillic'} name */
  async recogniser(name) {
    if (!this.rec.has(name)) {
      this.rec.set(name, (async () => {
        const chars = JSON.parse(await readFile(path.join(this.dir, name, 'chars.json'), 'utf8'));
        return { session: await this.#session(name), chars, plain: withoutAccents(chars) };
      })());
    }
    return this.rec.get(name);
  }

  /** @param {{x, y, w, h}} [area]  the part of the picture to look at */
  async detect(img, maxSide = 1280, area = { x: 0, y: 0, w: img.width, h: img.height }) {
    const session = await this.detector(isScreen(img));
    const k = Math.min(1, maxSide / Math.max(area.w, area.h));
    const w = Math.max(32, Math.round((area.w * k) / 32) * 32), h = Math.max(32, Math.round((area.h * k) / 32) * 32);
    const input = cropToTensor(img, area.x, area.y, area.w, area.h, w, h, DET_MEAN, DET_STD);
    const out = await session.run({ [session.inputNames[0]]: new this.ort.Tensor('float32', input, [1, 3, h, w]) });
    const map = out[session.outputNames[0]];
    const mh = map.dims.at(-2), mw = map.dims.at(-1);
    const fx = area.w / mw, fy = area.h / mh;
    return mapToBoxes(map.data, mw, mh).map((b) => {
      const x = Math.max(0, b.x * fx), y = Math.max(0, b.y * fy);
      return { x: area.x + x, y: area.y + y, w: Math.min(area.w, (b.x + b.w) * fx) - x, h: Math.min(area.h, (b.y + b.h) * fy) - y, score: b.score };
    });
  }

  async recognise(img, box, name = 'main', wide = this.wide) {
    const { session, chars, plain } = await this.recogniser(name);
    const w = Math.min(3200, Math.max(48, Math.ceil((REC_HEIGHT * box.w * (wide || name !== 'main' ? WIDER : 1)) / box.h)));
    const input = cropToTensor(img, box.x, box.y, box.w, box.h, w, REC_HEIGHT, REC_MEAN, REC_STD);
    const out = await session.run({ [session.inputNames[0]]: new this.ort.Tensor('float32', input, [1, 3, REC_HEIGHT, w]) });
    const t = out[session.outputNames[0]];
    return ctcDecode(t.data, t.dims[1], t.dims[2], chars, this.english && !isScreen(img) ? plain : undefined);
  }

  /** The same row once more, but beginning further to the right. */
  async from(img, row, x, recogniser) {
    const box = { x, y: row.y, w: row.x + row.w - x, h: row.h }, { text, conf } = await this.recognise(img, box, recogniser);
    return { ...row, ...box, text: clean(text), conf };
  }

  /**
   * Which reader suits this picture? The main one knows Latin letters, Chinese and Japanese; Korean and
   * Cyrillic have their own. These two are taken when they read some letters of their script more surely than
   * the main one reads the same place. A name in Latin letters or an arrow beside the text decides nothing.
   */
  async choose(img, boxes) {
    const sample = [...boxes].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 3), own = { korean: /\p{Script=Hangul}/gu, cyrillic: /\p{Script=Cyrillic}/gu };
    const main = [];
    for (const b of sample) main.push(await this.recognise(img, b, 'main'));
    let best = 'main', most = 1.5; // letters
    for (const name of ['korean', 'cyrillic']) {
      let seen = 0;
      for (const [i, b] of sample.entries()) {
        const { text, conf } = await this.recognise(img, b, name), n = text.match(own[name])?.length ?? 0;
        if (conf > main[i].conf + 0.02 && n >= 0.5 * letters(text).length) seen += n * conf;
      }
      if (seen > most) { best = name; most = seen; }
    }
    return best;
  }

  /**
   * Find and read all text. Returns { lines: [{ text, conf, x, y, w, h, color }], recogniser, strange } from top to bottom.
   * strange: something in the shape of a row of text could not be read; it may be in another script.
   * @param {{ image, lines }} [o.before]  the previous picture of the same place: rows that have not changed are not read again
   * @param {number} [o.textHeight]  usual height of a row, if known: large letters are found in a somewhat smaller picture just as well
   * @param {import('./reader.js').Places} [o.places]  where rows usually stand
   * @param {{ data, width, height }} [o.findIn]  the same picture in a form in which the rows are easier to find
   */
  async read(img, { recogniser = 'main', maxSide = 1280, minConf = 0.55, before, textHeight = 0, places, findIn = img } = {}) {
    const longest = Math.max(img.width, img.height);
    const enough = textHeight ? Math.max(320, Math.min(maxSide, longest * Math.min(1, 28 / textHeight))) : maxSide;
    let boxes = await this.detect(findIn, enough);
    if (!boxes.length && enough < Math.min(maxSide, longest)) boxes = await this.detect(findIn, maxSide);
    boxes.sort((a, b) => a.y - b.y || a.x - b.x);
    if (recogniser === 'auto') recogniser = boxes.length ? await this.choose(img, boxes) : 'main';
    boxes = joinOverlaps(boxes);
    const lines = [];
    let strange = false;
    for (const b of boxes) {
      const near = 0.2 * b.h;
      const old = before?.lines.filter(({ found: l }) => Math.abs(l.x - b.x) < near && Math.abs(l.y - b.y) < near && Math.abs(l.w - b.w) < near && Math.abs(l.h - b.h) < near) ?? [];
      const rows = old.length && old.every((l) => sameLetters(before.image, img, l, l.color)) ? old : await this.#stack(img, b, boxes, { recogniser, minConf }) ?? await this.#row(img, b, boxes, { recogniser, minConf, places });
      if (b.w > 1.2 * b.h && !rows.some((l) => l.conf > 0.88 && letters(l.text))) strange = true;
      lines.push(...rows);
    }
    // Short rows are not found every time. What stood there before and has not changed is still there.
    const covered = (l) => boxes.some((b) => Math.min(l.x + l.w, b.x + b.w) - Math.max(l.x, b.x) > 0.3 * Math.min(l.w, b.w) && Math.min(l.y + l.h, b.y + b.h) - Math.max(l.y, b.y) > 0.3 * Math.min(l.h, b.h));
    for (const l of before?.lines ?? []) if (l.conf > 0.9 && !lines.includes(l) && !covered(l) && stillThere(before.image, img, l)) lines.push(l);
    return { lines: lines.sort((a, b) => a.y - b.y || a.x - b.x), recogniser, strange };
  }

  /**
   * Characters one below the other, with no other text beside them, are read one by one. Two such columns, or one on a whole screen, are more often a text that is written downwards, unless they say "是" and "否",
   * or are as short as "右 左" and "上 下" below a row of text. A scroll bar or the border of the box is found as a tall box as well, but there are no characters in it.
   */
  async #stack(img, found, boxes, options) {
    const own = stacked(img, found), below = boxes.some((b) => b.w > 2.5 * b.h && b.y + b.h < found.y + 0.3 * found.w), short = (parts) => below && parts.length < 4;
    const text = (b) => { const parts = b.w > 1.5 * b.h ? null : stacked(img, b); return parts ? !(short(parts) && short(own)) : b.w > 1.5 * b.h; };
    const parts = own && boxes.some((b) => b !== found && Math.min(b.y + b.h, found.y + found.h) - Math.max(b.y, found.y) > 0.5 * Math.min(b.h, found.h) && text(b)) ? null : own, rows = [];
    for (const b of parts ?? []) rows.push(...await this.#row(img, b, parts, options));
    return parts && rows.length === parts.length && rows.every((l) => l.conf > 0.8 && CJK.test(l.text) && [...letters(l.text)].length === 1 && (!isScreen(img) || isYesOrNo(l.text))) ? rows.map((l) => ({ ...l, found })) : null;
  }

  /** Read what stands in one of the boxes found: as a rule one row of text. */
  async #row(img, found, boxes, { recogniser, minConf, places }) {
    const others = boxes.filter((b) => b !== found), screen = isScreen(img), line = (b, text, conf, color = textColors(img, { ...b, text }, others)) => ({ text, conf, x: b.x, y: b.y, w: b.w, h: b.h, color, size: typeSize(img, b, color, text), found });
    let { text, conf } = await this.recognise(img, found, recogniser, screen ? false : this.wide);
    if (conf >= minConf && letters(text).length > 3) {
      const wide = !CJK.test(text);
      // A screen is a mixture of many texts, so there only those are read again that were hard to read.
      const again = screen ? wide && conf < 0.97 : wide !== this.wide;
      if (!screen) this.wide = wide;
      if (again && recogniser === 'main') ({ text, conf } = await this.recognise(img, found, recogniser, wide));
    }
    // Not sure, and the box is not where the text usually stands: is it read better there?
    const better = [];
    for (const b of conf < 0.975 && places ? places.within(found) : []) {
      const r = await this.recognise(img, b, recogniser);
      if (r.conf > Math.max(0.9, conf + 0.01) && clean(r.text)) better.push(line(b, clean(r.text), r.conf));
    }
    if (better.length) return better;
    text = clean(text);
    if (!text || conf < minConf) return [];
    // Thin letters at either end are easily overlooked, such as 一 or へ in front of a busy picture.
    const color = textColors(img, { ...found, text }, others);
    let box = found;
    for (const side of screen || color.contrast < 40 ? [] : [-1, 1]) {
      const wider = widen(img, box, color, side, room(box, boxes, side));
      if (!wider) continue;
      const r = await this.recognise(img, wider, recogniser), t = clean(r.text);
      if (r.conf > conf - 0.03 && letters(t).length > letters(text).length && letters(t).includes(letters(text).slice(1, -1))) { box = wider; text = t; conf = r.conf; }
    }
    return [line(box, text, conf, color)];
  }
}
