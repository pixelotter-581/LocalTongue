// Reads one framed dialogue box again and again and remembers what helps to read it: the last picture, where
// the rows of text usually stand, and who has spoken. Used by the program and by scripts/replay.mjs alike.
import { aims, alone, answers, earlyRows, loneSign, remember, wasPointer } from '../shared/answers.js';
import { ink, onlyInk, share, textColors } from '../shared/image.js';
import { colorDistance, describe, firstWord, grown, SENTENCE, similarity } from '../shared/layout.js';
import { isButtonBar, isButtons, isYesOrNo } from '../shared/menu.js';
import { letters, mayEnd } from '../shared/sentences.js';
import { Tongue } from '../shared/tongue.js';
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

/** Is b found in a, and not only the beginning of another word there, like "No" in "Nobody"? */
function within(a, b) {
  const i = a.indexOf(b), letter = /[\p{L}--[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]]/v;
  return i >= 0 && !(letter.test(b.at(-1)) && letter.test(a[i + b.length] ?? '')) && !(letter.test(b[0]) && letter.test(a[i - 1] ?? ''));
}

/** A question. A speaker called "???" asks nothing. */
const ASKS = /\p{L}[^\p{L}]*[?？]["'”’»」』)\]]*$/u;

/**
 * What stays in its place while one line of dialogue follows the other does not belong to it: the buttons "Save" and
 * "Skip" below the text, the name of the place, or "Next" at the end of every line. Answers to choose from stand below
 * many a question as well, but they go away in between, and they come back together, one below the other.
 */
export class Fixtures {
  constructor() { this.all = []; this.bar = []; }

  static #other(a, b) { return !a.startsWith(b) && !b.startsWith(a) && similarity(a, b) < 0.6; }
  static #level(a, b) { return Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5 * Math.min(a.h, b.h); }

  /** Do they begin at the same place, or stand around the same middle, as the rows of a dialogue do? A pointer in front of one may be a part of it. */
  static #column(a, b) {
    const signs = [a, b].some((o) => /^[^\p{L}\p{N}]/u.test(o.text)) ? 1.6 : 0.5;
    return Math.abs(a.x - b.x) < signs * b.h || Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 0.5 * b.h;
  }

  /** Where other texts come and go, the dialogue stands. What was seen there several times is no button, but a question above changing answers. */
  #passing(o) {
    const others = this.all.filter((p) => p !== o && Math.abs(o.y - p.y) < 0.4 * Math.max(o.h, p.h) && Fixtures.#column(o, p) && !p.text.includes(o.text) && !o.text.includes(p.text) && similarity(p.text, o.text) < 0.6);
    const fleeting = others.filter((p) => p.beside.length < 3).length;
    return fleeting > 1 && fleeting > others.length - fleeting;
  }

  /** The little buttons of most visual novels are known by their words, so they do not get into the first lines either. The name or a row of the text may stand beside them. */
  #buttons(lines) {
    const found = new Set();
    for (const l of lines) {
      if (found.has(l) || !isButtons(l.text)) continue;
      const all = lines.filter((o) => o === l || Fixtures.#level(o, l)).sort((a, b) => a.x - b.x);
      let from = all.findIndex((o) => isButtons(o.text)), to = all.findLastIndex((o) => isButtons(o.text));
      // A word that is not in the table belongs to it as well if it stands there in the same type and colour and at the same distance as the others.
      const space = (i) => all[i + 1].x - all[i].x - all[i].w, usual = Math.max(0, ...all.slice(from, to).map((_, i) => space(from + i)));
      const text = lines.filter((o) => !Fixtures.#level(o, l) && !isButtons(o.text)), small = text.length > 0 && l.h < 0.8 * Math.min(...text.map((o) => o.h));
      const alike = (o) => Math.abs(o.h - l.h) < 0.25 * l.h, one = (o, i) => o && [...o.text].length < 15 && !SENTENCE.test(o.text) && alike(o) && colorDistance(o.color?.fg, l.color?.fg) < 60 && space(i) < 1.6 * usual;
      while (one(all[from - 1], from - 1)) from--;
      while (one(all[to + 1], to)) to++;
      let row = all.slice(from, to + 1);
      // "… until I come / back." The last word of the text stands further away. If the buttons are smaller than the text, their type shows that it is none.
      const gaps = row.slice(1).map((o, i) => o.x - row[i].x - row[i].w), far = (g, o) => !(small && alike(o) && isButtons(o.text)) && g > 4 * l.h && gaps.filter((v) => v > 0.4 * g).length < 2;
      if (far(gaps[0], row[0])) row.shift(); else if (far(gaps.at(-1), row.at(-1))) row.pop();
      if (isButtonBar(row.map((o) => o.text).join(''))) for (const o of row) found.add(o);
    }
    for (const { text, x, y, w, h } of found) {
      const old = this.bar.find((o) => Fixtures.#level(o, { y, h }) && Math.abs(o.x - x) < 0.5 * h && Math.abs(o.w - w) < h);
      if (old) Object.assign(old, { text, x, y, w, h }); else this.bar.push({ text, x, y, w, h });
    }
    this.bar = this.bar.slice(-30);
    return found;
  }

  /** What has gone, while another text stands there? Keeps the rows that were there last without it. */
  #missing(lines, image) {
    // Buttons beside each other are found singly at one time and in one piece at another.
    const over = (o, l) => Fixtures.#level(o, l) && o.x < l.x + l.w && l.x < o.x + o.w, same = (o, l) => within(l.text, o.text) || within(o.text, l.text) || similarity(o.text, l.text) > 0.6;
    for (const o of this.all) {
      if (o.beside.length > 2 || lines.some((l) => over(o, l) && same(o, l))) continue;
      const now = lines.filter((l) => [...l.text].length > 1 && Math.abs(o.y - l.y) > 0.5 * o.h).map((l) => l.text).join(' ');
      if (!o.gone || o.back) {
        // Small grey buttons are overlooked now and then. In that case the picture still has about as much of their colour in this place, and no other text is found there.
        const taken = lines.some((l) => over(o, l) && Math.min(o.x + o.w, l.x + l.w) - Math.max(o.x, l.x) > 0.6 * o.w), ink = !taken && image && o.fg ? share(image, o, o.fg) / o.ink : 0;
        if (now.length < 4 || (ink >= 0.5 && ink <= 2) || !o.beside.every((t) => Fixtures.#other(t, now))) continue;
      }
      Object.assign(o, { gone: lines, back: '' });
    }
  }

  /** Could these two be answers to the same question? They stand beside each other, or not far below each other, though the selected one may be moved to the right. */
  static #company(r, l) {
    if (Fixtures.#level(r, l)) return [r, l].every((o) => [...o.text].length < 25 && !SENTENCE.test(o.text) && !isButtons(o.text)) && Math.abs(r.h - l.h) < 0.25 * l.h;
    return Math.abs(r.y - l.y) < 6 * l.h && (Math.min(r.x + r.w, l.x + l.w) > Math.max(r.x, l.x) || Math.abs(r.x - l.x) < 1.6 * l.h);
  }

  /**
   * Could this be an answer? It stands below a question, for many games show the next question in the same moment, above the same answers. But a small label
   * apart from the answers, like the name of the place in a corner, is none. Or it is one of several entries below a text, all as large as the text itself:
   * buttons are smaller. seen: the rows that count, with what stands beside them now
   */
  #answers(l, lines, speakers, seen) {
    const above = lines.filter((r) => r.y < l.y - 0.5 * l.h && !speakers.has(r.text)), type = (r) => r.size || 0.76 * r.h, large = (r) => type(r) > 0.85 * Math.max(...above.map(type));
    const asks = above.filter((r) => ASKS.test(r.text)), end = Math.max(...asks.map((r) => r.y + r.h)), larger = lines.filter((r) => r.y + r.h / 2 > end && type(l) < 0.85 * type(r));
    if (asks.length) return larger.length < 2 || larger.some((r) => Fixtures.#company(r, l));
    // The last row of the text is no company. What belongs to the entries has stood there with another text as well.
    const stays = ({ known, rest }) => known?.beside.some((t) => Fixtures.#other(t, rest)), near = (r) => (Fixtures.#level(r, l) ? !isButtons(r.text) : Fixtures.#company(r, l));
    return above.length > 0 && large(l) && seen.some((s) => s.l !== l && above.some((r) => r !== s.l && r.y < s.l.y - 0.5 * s.l.h) && large(s.l) && Math.abs(s.l.h - l.h) < 0.25 * l.h && near(s.l) && stays(s));
  }

  /** Has it come back together with others? null if that cannot be told, because the text above them has come at the same time. */
  #together(o, l, lines, speakers) {
    const words = (r) => /\p{L}{2}|\p{Lo}/u.test(r.text) && !speakers.has(r.text), like = (g, r) => Fixtures.#level(g, r) && Fixtures.#column(g, r) && (g.text === r.text || grown(g.text, r.text) || similarity(g.text, r.text) > 0.6);
    // Two signs beside each other, "Next  Hide", may come with every finished line. Answers stand below a question, or they are as large as the text and close below it.
    const above = lines.filter((r) => r.y < l.y - 0.5 * l.h && !speakers.has(r.text)), close = above.length > 0 && l.h > 0.85 * Math.min(...above.map((r) => r.h)) && l.y - Math.max(...above.map((r) => r.y + r.h)) < 1.5 * l.h;
    const pair = close || above.some((r) => ASKS.test(r.text)), beside = lines.filter((r) => r !== l && words(r) && Fixtures.#company(r, l) && (pair || !Fixtures.#level(r, l))), others = beside.filter((r) => !o.gone.some((g) => like(g, r)));
    // Those that have been away as well belong to it for certain, even if one of them was found a little later.
    if (beside.some((r) => { const p = this.#known(r); return p?.gone && (others.includes(r) || !p.gone.some((g) => like(g, l))); })) return true;
    if (!others.length) return false;
    // New ones may also be the rest of the text, unless that was complete already.
    const text = o.gone.filter((g) => words(g) && g.y < others[0].y - 0.5 * g.h);
    return text.length && SENTENCE.test(text.at(-1).text) && text.every((g) => lines.some((r) => like(g, r) && !grown(g.text, r.text))) ? true : null;
  }

  #known(l) { return this.all.find((o) => o.text === l.text && Math.abs(o.x - l.x) < 0.4 * l.h && Math.abs(o.y - l.y) < 0.4 * l.h); }

  /** @param {Set<string>} speakers  their names stay as well  @param {object} [image]  the picture  @returns {object[]} the rows without what stands there all the time */
  without(lines, speakers, image) {
    const buttons = this.#buttons(lines);
    this.#missing(lines, image);
    // Single signs do not count: an arrow that is read as "D" and moves from answer to answer makes no new text.
    const seen = lines.filter((l) => !buttons.has(l)).map((l) => ({ l, known: this.#known(l), rest: lines.filter((o) => o !== l && [...o.text].length > 1 && Math.abs(o.y - l.y) > 0.5 * l.h).map((o) => o.text).join(' ') })).filter(({ rest }) => rest.length > 3);
    for (const { known, rest } of seen) if (known?.back && Fixtures.#other(known.back, rest)) known.gone = null; // it has stayed since then
    for (const { l, known, rest } of seen) {
      const fg = l.color?.fg, look = image && fg ? { fg, ink: share(image, l, fg) } : {};
      if (!known) { this.all.push({ text: l.text, x: l.x, y: l.y, w: l.w, h: l.h, beside: [rest], ...look }); continue; }
      if (known.beside.length < 3) {
        const together = known.gone ? this.#together(known, l, lines, speakers) : false;
        if (known.gone) known.back ||= rest;
        if (together) known.beside = [];
        // Rows that appear one after the other while a line is typed out are one and the same line. Other entries stand at the end of both, so what comes before them is compared.
        const begun = (t) => { let n = 0; while (n < t.length && t.at(-1 - n) === rest.at(-1 - n)) n++; return n < t.length && rest.startsWith(t.slice(0, t.length - n).trimEnd()); };
        const same = known.beside.findLastIndex((t) => !Fixtures.#other(t, rest) || begun(t)), asked = this.#answers(l, lines, speakers, seen);
        if (same >= 0) {
          if (asked && begun(known.beside[same])) known.beside.splice(same, 1); // it has turned out to be a question
          else if (!known.beside[same].startsWith(rest)) known.beside[same] = rest;
        } else if (together !== null && !asked && !known.beside.some((t) => t.endsWith(` ${rest}`))) known.beside.push(rest); // the other entries alone: no text stands there yet
      }
      this.all.splice(this.all.indexOf(known), 1);
      this.all.push(Object.assign(known, look));
    }
    this.all = this.all.slice(-120);
    // Buttons beside each other are found singly at one time and in one piece at another, so go by the place. But where dialogue has stood as well, before or after a menu, other words are dialogue again.
    // The bar is known by its words.
    const settled = [...this.bar, ...this.all.filter((o) => o.beside.length > 2 && !speakers.has(o.text) && !isYesOrNo(o.text) && !this.#passing(o))];
    const says = (a, b) => within(a, b) || (b.length > 2 && a.includes(b)), over = (o, l) => (Math.min(o.y + o.h, l.y + l.h) - Math.max(o.y, l.y) > 0.6 * Math.min(o.h, l.h) ? Math.max(0, Math.min(o.x + o.w, l.x + l.w) - Math.max(o.x, l.x)) : 0);
    const covered = (l) => {
      const like = (o, t) => says(t, o.text) || says(o.text, t) || similarity(o.text, t) > 0.6, there = settled.filter((o) => over(o, l) && (!this.bar.includes(o) || like(o, l.text))), button = (t) => there.some((o) => like(o, t));
      if (there.length && !button(l.text) && this.all.some((p) => p.beside.length < 3 && p.text !== l.text && over(p, l) && !button(p.text))) return 0;
      return there.reduce((n, o) => n + over(o, l), 0) / l.w;
    };
    const kept = lines.filter((l) => speakers.has(l.text) || isYesOrNo(l.text) || covered(l) < 0.6), middle = (l) => l.y + l.h / 2;
    // A single sign close in front of a row is the pointer of a choice, not a button.
    const points = (l) => [...l.text].length === 1 && kept.some((o) => o.x > l.x && o.x - l.x - l.w < 1.2 * o.h && Math.abs(middle(o) - middle(l)) < 0.4 * o.h);
    return lines.filter((l) => kept.includes(l) || points(l));
  }
}

/** The same row, or the beginning of it while it is still being typed out? */
const alike = (a, b) => a.startsWith(b) || b.startsWith(a) || similarity(a, b) > 0.8;

export class BoxReader {
  /** @param {import('./ocr.js').Ocr} ocr  @param {string} recogniser  'auto' or the name of one */
  constructor(ocr, recogniser = 'auto') {
    Object.assign(this, { ocr, wanted: recogniser, settled: '', reads: 0, doubts: 0, vain: 0, before: null, height: 0, places: new Places(), speakers: new Set(), fixtures: new Fixtures(), colours: null, looks: null, ends: [], begun: [], nameAt: null, tongue: new Tongue(), said: '' });
  }

  /** @param {boolean} [o.afresh]  a second look: do not rely on the last picture */
  async read(image, { afresh = false, maxSide = 1280 } = {}) {
    // Look again now and then, in case the first text seen was not typical.
    const known = this.wanted !== 'auto' ? this.wanted : this.reads++ % 60 !== 59 && this.settled;
    if (afresh || (this.before && known !== this.before.recogniser)) this.before = null;
    this.ocr.english = this.tongue.language === 'en';
    const options = { recogniser: known || 'auto', maxSide, before: this.before, textHeight: this.before ? this.height : 0, places: this.places };
    let seen = await this.ocr.read(image, options);
    // What cannot be read may be in another script. Choose anew at once, for a picture that stands still is not read a second time. If that was in vain, it is probably a pattern in the picture.
    if (seen.strange && known && this.wanted === 'auto' && (this.vain < 2 || this.vain % 10 === 0)) {
      const other = await this.ocr.read(image, { ...options, recogniser: 'auto', before: null, textHeight: 0 });
      if (other.recogniser === known) this.vain++; else { seen = other; this.settled = other.recogniser; this.vain = 0; }
    } else if (seen.strange) this.vain++;
    let { lines, recogniser, strange } = seen, own = this.fixtures.without(lines, this.speakers, image), found = describe(own, this.speakers);
    if (!found.text && this.colours && this.#inked(image)) {
      // There are letters, but the picture behind them has led the finder astray. Look for the colour of the text alone.
      const other = await this.ocr.read(image, { ...options, textHeight: 0, findIn: onlyInk(image, this.colours) }), rows = this.fixtures.without(other.lines, this.speakers, image), better = describe(rows, this.speakers);
      if (better.text && better.conf > 0.85) { lines = other.lines; own = rows; found = better; }
    }
    if (found.text && !found.speaker) {
      const name = await this.#name(image, lines, recogniser), named = name && describe([name, ...own], this.speakers);
      if (named?.speaker) { lines = [name, ...lines]; own = [name, ...own]; found = named; }
    }
    const choice = found.text ? await this.#choice(own, image, recogniser) : null;
    if (choice) found = { ...found, ...choice };
    if (!known) this.settled = found.text ? recogniser : '';
    // Perhaps what cannot be read is in another script: choose again. But not every time, it may be a pattern in the picture.
    if (!strange) this.doubts = 0;
    else if (this.doubts++ < 4 || this.doubts % 20 === 0) this.settled = '';
    if (found.text) {
      // The language is told by whole lines, so each counts once another one has come.
      if (this.said && !alike(this.said, found.text)) this.tongue.heard(this.said);
      this.said = found.text;
      this.colours = found.colours;
      // Rows of large letters are found in a smaller picture just as well, but only in front of an even ground.
      this.height = lines.some((l) => l.color.spread > BUSY) ? 0 : Math.min(...lines.map((l) => l.h));
      if (found.speaker && found.conf > 0.9) this.speakers.add(found.speaker);
      this.places.learn(lines);
      if (found.conf > 0.9 && !found.answers) this.#ended(own, image.width);
      if (found.speaker && found.nameBox && found.conf > 0.9) this.#nameSeen(found.nameBox);
    }
    this.before = { recogniser: recogniser ?? (known || this.settled), image, lines };
    // Once more over the whole text: a word may go on in the next row.
    const centred = Boolean(found.text) && !found.answers && this.#centred(found, image.width);
    return { ...found, centred, rows: this.#rows(found.rows, centred, image.width), text: found.answers ? found.text : repair(found.text), width: image.width, height: image.height };
  }

  /**
   * Does the game centre its text? Rows of different length tell. If there is only one, the last text does that began at the same place or had the
   * same middle. With nothing to go by, a short row in the middle of the frame counts as centred.
   */
  #centred({ text, rows }, width) {
    const [first] = rows, near = (a, b) => Math.abs(a - b) < 0.35 * first.h, tells = (r) => near(r.x + r.w / 2, first.x + first.w / 2) - near(r.x, first.x);
    this.begun = this.begun.filter((o) => !alike(o.text, text));
    const told = Math.sign(rows.slice(1).reduce((n, r) => n + tells(r), 0)) || this.begun.map(tells).findLast(Boolean);
    this.begun = [...this.begun, { text, ...first }].slice(-8);
    const right = width - first.x - first.w;
    return told ? told > 0 : rows.length === 1 && first.w < 0.6 * width && first.x > 0.15 * width && Math.abs(first.x - right) < 0.12 * width;
  }

  /**
   * Which rows begin anew on purpose? Where the first word would have fitted on the row before. If nothing longer has been seen here, rows that end before
   * the middle of the frame have room.
   */
  #rows(rows, centred, width) {
    const [first] = rows, middle = first && first.x + first.w / 2, reach = Math.max(this.#reach(rows), ...rows.map((r) => r.x + r.w)), usual = first && first.x + 0.6 * (width - 2 * first.x);
    const widest = centred ? Math.max(2 * (reach - middle), 0.5 * width) : Math.max(reach, usual ?? 0), room = (r) => widest - (centred ? r.w : r.x + r.w);
    return rows.map(({ x, y, w, h, text }, i) => ({ x, y, w, h, letters: letters(text), begins: i > 0 && room(rows[i - 1]) > 1.6 * firstWord(rows[i]) + 0.4 * h && mayEnd(rows[i - 1].text, text) }));
  }

  /** Keep the rows that have come furthest to the right, eight for every place where rows begin. What the frame cuts off is no text of the game. */
  #ended(lines, width) {
    for (const { text, x, w, h } of lines) {
      if (x < 0.2 * h || x + w > width - 0.2 * h) continue;
      const end = x + w, k = this.ends.findIndex((e) => alike(e.text, text));
      if (k < 0) this.ends.push({ text, x, end }); else if (end > this.ends[k].end) this.ends[k] = { text, x, end };
      const beside = this.ends.filter((e) => Math.abs(e.x - x) < 2 * h);
      if (beside.length > 8) this.ends.splice(this.ends.indexOf(beside.reduce((a, b) => (b.end < a.end ? b : a))), 1);
    }
    this.ends = this.ends.slice(-40);
  }

  /**
   * How far to the right has other text come here? What stands there now does not show whether there was room for more. What neither began at the
   * same place nor had the same middle was something else, for example a page in a window that lay here before the game.
   */
  #reach(lines) {
    const here = (e) => lines.some((l) => Math.abs(e.x - l.x) < 2 * l.h || Math.abs(e.x + e.end - 2 * l.x - l.w) < l.h);
    return Math.max(0, ...this.ends.filter((e) => here(e) && !lines.some((l) => alike(l.text, e.text))).map((e) => e.end));
  }

  #nameSeen({ x, y, h }) {
    const p = this.nameAt;
    if (p && Math.abs(p.x - x) < 0.6 * h && Math.abs(p.y - y) < 0.6 * h) Object.assign(p, { x: p.x + (x - p.x) / 4, y: p.y + (y - p.y) / 4, h: p.h + (h - p.h) / 4, n: Math.min(9, p.n + 1) });
    else if (!p || --p.n < 1) this.nameAt = { x, y, h, n: 1 };
  }

  /** The finder overlooks a name of two letters now and then. Where names usually stand and nothing was found, it looks once more, at that strip alone. */
  async #name(image, lines, recogniser) {
    const p = this.nameAt;
    if (!p || p.n < 2 || lines.some((l) => Math.min(l.y + l.h, p.y + p.h) - Math.max(l.y, p.y) > 0.3 * Math.min(l.h, p.h) && l.x < p.x + 6 * p.h && l.x + l.w > p.x - p.h)) return null;
    const x = Math.max(0, p.x - p.h), y = Math.max(0, p.y - 0.6 * p.h), area = { x, y, w: Math.min(image.width - x, 12 * p.h), h: Math.min(image.height - y, 2.2 * p.h) };
    const rows = (await this.ocr.readIn(image, area, { recogniser, minConf: 0.88 })).filter((l) => Math.abs(l.x - p.x) < 0.6 * p.h && Math.abs(l.y - p.y) < 0.4 * p.h && l.h > 0.7 * p.h && l.h < 1.5 * p.h && /\p{L}{2}|\p{Lo}/u.test(l.text));
    return rows.length === 1 ? rows[0] : null;
  }

  /** Is there an arrow, a hand or a heart in front of one row? Returns the lines without it and the one it points at, if any. */
  async #pointer(lines, image, recogniser) {
    const lone = loneSign(lines), found = [];
    if (lone) { const rest = lines.filter((l) => l !== lone.sign); return { lines: rest, lone, row: alone(image, lone.row, rest) && lone.row }; }
    for (const { row, x } of earlyRows(image, lines)) {
      // The second reading stays with the row for as long as its letters are the same.
      if (row.rest?.at !== x) row.rest = { at: x, line: await this.ocr.from(image, row, x, recogniser) };
      row.rest.line.color = row.color; // the letters may be the same, but in another colour
      const sign = wasPointer(row.text, row.rest.line.text, aims(image, row.rest.line));
      row.rest.line.aimed = sign === 'aimed';
      if (sign) found.push(row);
    }
    if (found.length !== 1) return { lines, row: found.length ? false : null };
    const [row] = found, rest = lines.map((l) => (l === row ? row.rest.line : l));
    return alone(image, row.rest.line, rest) ? { lines: rest, row: row.rest.line } : { lines, row: false };
  }

  /** Can the player choose between several answers here? */
  async #choice(lines, image, recogniser) {
    if (lines.length < 2) { this.looks = null; return { looks: null }; }
    // A row whose letters are the same was not read again; it may have been selected all the same.
    const { before } = this, lost = (l, c) => share(image, l, c) < 0.5 * share(before.image, l, c);
    for (const l of lines) if (before?.lines.includes(l) && (lost(l, l.color.fg) || lost(l, l.color.bg))) l.color = textColors(image, l, lines.filter((o) => o !== l));
    const reach = this.#reach(lines), pointer = await this.#pointer(lines, image, recogniser), choice = pointer.row && answers(pointer.lines, { known: this.speakers, image, before: this.looks, reach, pointer: pointer.row });
    if (choice || pointer.lone) lines = pointer.lines; // otherwise it may have been a letter after all
    const found = choice || answers(lines, { known: this.speakers, image, before: this.looks, reach, pointer: pointer.row === false ? false : undefined }), tall = Math.max(...lines.map((l) => l.h));
    const looks = lines.filter((l) => l.h > 0.6 * tall).map(({ x, y, w, h, color }) => ({ x, y, w, h, color })); // no specks of light
    this.looks = remember(lines, this.looks, image.width, found);
    if (!found) return { looks };
    const list = found.list.map((b) => ({ ...b, text: repair(b.text) })), name = list.find((b) => b.name), texts = list.filter((b) => !b.name);
    const x = Math.min(...texts.map((b) => b.x)), y = Math.min(...texts.map((b) => b.y)), w = Math.max(...texts.map((b) => b.x + b.w)) - x, h = Math.max(...texts.map((b) => b.y + b.h)) - y;
    return { speaker: found.speaker, nameBox: name ? { x: name.x, y: name.y, w: name.w, h: name.h } : null, text: texts.map((b) => b.text).join('\n'), box: { x, y, w, h }, answers: list, looks };
  }

  #inked(image) { return ink(image, this.colours, 96, 24).reduce((n, v) => n + (v > 40), 0) > 6; }
}
