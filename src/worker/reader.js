// Reads one framed dialogue box again and again and remembers what helps to read it: the last picture, where
// the rows of text usually stand, and who has spoken. Used by the program and by scripts/replay.mjs alike.
import { ink, onlyInk } from '../shared/image.js';
import { describe, similarity } from '../shared/layout.js';
import { repair } from './ocr.js';

const WELL_READ = 0.97;
const BUSY = 12; // unevenness of the picture behind the letters from which the rows are looked for in full size

/** Text in a dialogue box begins at the same places from line to line. Remembers them as { x, y, h, n }. */
export class Places {
  constructor() { this.all = []; }

  learn(lines) {
    for (const l of lines) {
      if (l.conf < WELL_READ || (l.text.match(/\p{L}/gu)?.length ?? 0) < 4) continue;
      const p = this.all.find((o) => Math.abs(o.y - l.y) < 0.35 * o.h && Math.abs(o.h - l.h) < 0.3 * o.h && Math.abs(o.x - l.x) < 1.5 * o.h);
      if (!p) this.all.push({ x: l.x, y: l.y, h: l.h, n: 1 });
      else Object.assign(p, { x: Math.min(p.x, l.x), y: p.y + (l.y - p.y) / 4, h: p.h + (l.h - p.h) / 4, n: p.n + 1 });
    }
    if (this.all.length > 12) this.all = this.all.sort((a, b) => b.n - a.n).slice(0, 8);
  }

  /**
   * The finder has put something bright beside or above the text into the same box. Where should the text itself be?
   * Returns boxes at the usual places that this one covers, or nothing if it lies as usual.
   */
  within(b) {
    const right = b.x + b.w;
    const covered = this.all.filter((p) => p.n > 1 && right > p.x + 1.5 * p.h && b.x < p.x + 1.5 * p.h && Math.min(b.y + b.h, p.y + p.h) - Math.max(b.y, p.y) > 0.6 * p.h);
    if (!covered.some((p) => b.x < p.x - 0.35 * p.h || b.h > 1.3 * p.h)) return [];
    // It begins where other rows begin: then nothing foreign is in it. The row before may have begun with a dash that was not read.
    if (this.all.some((p) => p.n > 1 && !covered.includes(p) && Math.abs(b.x - p.x) < 0.2 * p.h && b.h <= 1.3 * p.h)) return [];
    // Of several places at the same height, the most usual one.
    const same = (p, q) => Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 0.4 * Math.min(p.h, q.h);
    return covered.filter((p) => !covered.some((q) => q !== p && same(p, q) && (q.n > p.n || (q.n === p.n && q.x < p.x)))).sort((p, q) => p.y - q.y).map((p) => ({ x: p.x, y: p.y, w: right - p.x, h: p.h, score: b.score }));
  }
}

/**
 * What stays in its place while one line of dialogue follows the other does not belong to it: the buttons "Save" and
 * "Skip" below the text, the name of the place, a sign that says "Auto".
 */
export class Fixtures {
  constructor() { this.all = []; }

  static #other(a, b) { return !a.startsWith(b) && !b.startsWith(a) && similarity(a, b) < 0.6; }

  /** Do they begin at the same place, or stand around the same middle, as the rows of a dialogue do? */
  static #inPlace(a, b) {
    return Math.abs(a.y - b.y) < 0.4 * Math.max(a.h, b.h) && (Math.abs(a.x - b.x) < 0.5 * b.h || Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 0.5 * b.h);
  }

  /** Where other texts come and go, the dialogue stands. What was seen there several times is no button, but a question above changing answers. */
  #passing(o) {
    const others = this.all.filter((p) => p !== o && Fixtures.#inPlace(o, p) && !p.text.includes(o.text) && !o.text.includes(p.text) && similarity(p.text, o.text) < 0.6);
    const fleeting = others.filter((p) => p.beside.length < 3).length;
    return fleeting > 1 && fleeting > others.length - fleeting;
  }

  /** @param {Set<string>} speakers  their names stay as well  @returns {object[]} the rows without what stands there all the time */
  without(lines, speakers) {
    for (const l of lines) {
      // Single signs do not count: an arrow that is read as "D" and moves from answer to answer makes no new text.
      const rest = lines.filter((o) => o !== l && [...o.text].length > 1 && Math.abs(o.y - l.y) > 0.5 * l.h).map((o) => o.text).join(' ');
      if (rest.length < 4) continue;
      const known = this.all.find((o) => o.text === l.text && Math.abs(o.x - l.x) < 0.4 * l.h && Math.abs(o.y - l.y) < 0.4 * l.h);
      // Rows that appear one after the other while a line is typed out are one and the same line.
      if (!known) this.all.push({ text: l.text, x: l.x, y: l.y, w: l.w, h: l.h, beside: [rest] });
      else if (known.beside.length < 3) {
        const same = known.beside.findLastIndex((t) => !Fixtures.#other(t, rest));
        if (same < 0) known.beside.push(rest); else if (!known.beside[same].startsWith(rest)) known.beside[same] = rest;
      }
      if (known) { this.all.splice(this.all.indexOf(known), 1); this.all.push(known); }
    }
    this.all = this.all.slice(-40);
    // Buttons beside each other are found singly at one time and in one piece at another, so go by the place.
    const settled = this.all.filter((o) => o.beside.length > 2 && !speakers.has(o.text) && !this.#passing(o));
    const share = (l) => settled.reduce((n, o) => n + (Math.min(o.y + o.h, l.y + l.h) - Math.max(o.y, l.y) > 0.6 * Math.min(o.h, l.h) ? Math.max(0, Math.min(o.x + o.w, l.x + l.w) - Math.max(o.x, l.x)) : 0), 0) / l.w;
    const kept = lines.filter((l) => speakers.has(l.text) || share(l) < 0.6), middle = (l) => l.y + l.h / 2;
    // A single sign close in front of a row is the pointer of a choice, not a button.
    const points = (l) => [...l.text].length === 1 && kept.some((o) => o.x > l.x && o.x - l.x - l.w < 1.2 * o.h && Math.abs(middle(o) - middle(l)) < 0.4 * o.h);
    return lines.filter((l) => kept.includes(l) || points(l));
  }
}

export class BoxReader {
  /** @param {import('./ocr.js').Ocr} ocr  @param {string} recogniser  'auto' or the name of one */
  constructor(ocr, recogniser = 'auto') {
    Object.assign(this, { ocr, wanted: recogniser, settled: '', reads: 0, doubts: 0, before: null, height: 0, places: new Places(), speakers: new Set(), fixtures: new Fixtures(), colours: null });
  }

  /** @param {boolean} [o.afresh]  a second look: do not rely on the last picture */
  async read(image, { afresh = false, maxSide = 1280 } = {}) {
    // Look again now and then, in case the first text seen was not typical.
    const known = this.wanted !== 'auto' ? this.wanted : this.reads++ % 60 !== 59 && this.settled;
    if (afresh || (this.before && known !== this.before.recogniser)) this.before = null;
    const options = { recogniser: known || 'auto', maxSide, before: this.before, textHeight: this.before ? this.height : 0, places: this.places };
    let { lines, recogniser, strange } = await this.ocr.read(image, options), found = describe(this.fixtures.without(lines, this.speakers), this.speakers);
    if (!found.text && this.colours && this.#inked(image)) {
      // There are letters, but the picture behind them has led the finder astray. Look for the colour of the text alone.
      const other = await this.ocr.read(image, { ...options, textHeight: 0, findIn: onlyInk(image, this.colours) }), better = describe(this.fixtures.without(other.lines, this.speakers), this.speakers);
      if (better.text && better.conf > 0.85) { lines = other.lines; found = better; }
    }
    if (!known) this.settled = found.text ? recogniser : '';
    // Perhaps what cannot be read is in another script: choose again. But not every time, it may be a pattern in the picture.
    if (!strange) this.doubts = 0;
    else if (this.doubts++ < 4 || this.doubts % 20 === 0) this.settled = '';
    if (found.text) {
      this.colours = found.colours;
      // Rows of large letters are found in a smaller picture just as well, but only in front of an even ground.
      this.height = lines.some((l) => l.color.spread > BUSY) ? 0 : Math.min(...lines.map((l) => l.h));
      if (found.speaker && found.conf > 0.9) this.speakers.add(found.speaker);
      this.places.learn(lines);
    }
    this.before = { recogniser: known || this.settled, image, lines };
    // Once more over the whole text: a word may go on in the next row.
    return { ...found, text: repair(found.text), width: image.width, height: image.height };
  }

  #inked(image) { return ink(image, this.colours, 96, 24).reduce((n, v) => n + (v > 40), 0) > 6; }
}
