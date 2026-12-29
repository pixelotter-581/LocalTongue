// Watches the framed dialogue box and reports each line once, as soon as it has finished appearing.
//
// Games type text out letter by letter, often in front of a picture that never stands still. So this does
// not ask "has the picture changed?" but "have the letters changed?": after the first reading the colour of
// the text is known, and only pixels of that colour count. One reading is then enough for most lines.
// Many games let a small sign blink after a finished line, often right behind the last letter. So only ink in new places
// counts as typing, not what comes and goes. And when something small has changed and the text turns out to be the same,
// that spot is left out of account until another text appears.
// Where the picture behind the text moves, a passing light can spoil a letter. So once the line has been reported,
// several pictures are combined into one that shows only what stands still, and that one is read as well.
import { change, ink, keepStill, thumbnail } from './image.js';
import { grown, onlySpeck, sameLine, similarity } from './layout.js';

const MOVED = 9; // step in brightness, 0..255, that counts as a change of the picture
const LETTERS = 46; // step in the share of text colour in one cell, 0..255, that counts as a change of the text
const CALM = 110; // ms without change before reading
const DONE = 170; // ms without change after which a line that ends like a sentence is finished
const HOLD = 480; // ms after which a line that seems to stop halfway is read again; it counts if it is still the same
const RETRY = 450; // ms between readings while the picture gives no rest
const TYPING = 900; // the same while the text is growing: it will come to rest by itself
const PATROL = 3000; // ms between readings when only the background moves
const STILLS = 7; // pictures to combine for the second look
const SMALL = 0.04; // share of the cells that a blinking arrow may take up
const SIGN = 10; // cells that such a sign right behind the text may take up
const STIRRED = 0.1; // share of the picture beside the text that changes when the scene moves
const FINISHED = /[.!?…。！？♪~～"”’」』)\]*—–-]\s*$/;

export class Watcher {
  /**
   * @param {object} o
   * @param {(image, afresh: boolean) => Promise<object|null>} o.read  reads a picture: { speaker, text, box, colours, conf, ... }
   * @param {(event) => void} o.emit  { type: 'line', corrects, ...reading } | { type: 'typing' } | { type: 'clear' }
   * @param {() => number} o.clock
   */
  constructor({ read, emit, clock = () => performance.now() }) {
    Object.assign(this, { read, emit, clock });
    this.reset();
  }

  reset() {
    Object.assign(this, {
      run: (this.run ?? 0) + 1, busy: false, image: null, small: null, letters: null, colours: null, grid: [96, 24],
      atRead: null, most: null, movedAt: 0, readAt: -1e9, pending: null, sent: null, shown: false, before: null, empty: 0, blinks: null, goneAt: -1e9, mix: null, pendingAt: 0, typing: false, steady: false, unrest: 0,
    });
  }

  /** Does the scene behind the text move all the time? A light here and there or a change of scene does not count. */
  get moving() { return this.unrest > 0.5; }

  /** The line on display is unchanged and needs nothing more: looking less often will do. */
  get quiet() { return this.shown && this.steady && !this.mix && !this.pending && !this.busy; }

  /** Call regularly; image is the newest picture of the framed area, or null if nothing new has come. */
  async tick(image) {
    const now = this.clock();
    if (image) this.#look(image, now);
    if (this.busy || !this.small) return;
    const steady = this.steady = this.#steady();
    if (this.pending && now - this.pendingAt >= DONE && FINISHED.test(this.pending.text) && this.#complete()) this.#line(this.pending);
    if (image && this.mix && this.shown) {
      // A light in front of a letter does no harm here, only a change of the text does.
      if (!this.letters || !this.atRead?.letters || this.#gone(this.letters, 0.12)) this.mix = null;
      else if (this.#collect(image)) { await this.#secondLook(); return; }
    }
    if (!this.image || !this.#due(now, steady)) return;
    await this.#reading(now, steady);
  }

  #look(image, now) {
    const small = thumbnail(image, 128, 32);
    const letters = this.colours && ink(image, this.colours, ...this.grid);
    if (letters && this.letters ? this.#typed(letters) : change(small, this.small) > MOVED) this.movedAt = now;
    if (this.small && letters?.length === this.letters?.length) this.unrest += ((this.#stirred(small, letters) > STIRRED) - this.unrest) / 10;
    Object.assign(this, { image, small, letters });
    // The old letters are gone: take the old translation away now, not after the next reading.
    if (this.shown && letters && this.atRead?.letters && this.#gone(letters)) { this.shown = false; this.goneAt = now; this.emit({ type: 'typing' }); }
  }

  /** Share of the picture that has changed, apart from where there are or were letters. */
  #stirred(small, letters) {
    const [w, h] = this.grid;
    let free = 0, moved = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 128; x++) {
      const c = Math.floor(((y + 0.5) * h) / 32) * w + Math.floor(((x + 0.5) * w) / 128);
      if (letters && [c, c - 1, c + 1, c - w, c + w].some((i) => letters[i] || this.letters[i])) continue;
      free++;
      if (Math.abs(small[y * 128 + x] - this.small[y * 128 + x]) > MOVED) moved++;
    }
    return moved / Math.max(400, free);
  }

  /** Is there ink where none has been since this text began, or has the text gone? */
  #typed(letters) {
    if (this.most?.length !== letters.length) this.most = Uint8Array.from(this.letters.length === letters.length ? this.letters : letters);
    const { most, blinks } = this;
    let added = false, lost = 0;
    for (let i = 0; i < letters.length; i++) {
      if (blinks?.[i]) continue;
      if (letters[i] > most[i] + LETTERS) added = true;
      else if (letters[i] < most[i] - LETTERS) lost++;
      if (letters[i] > most[i]) most[i] = letters[i];
    }
    if (lost <= SIGN) return added;
    most.set(letters);
    return true;
  }

  /** Has at least this share of the letters of the line shown vanished? */
  #gone(letters, share = 1 / 3) {
    const was = this.atRead.letters;
    let had = 0, lost = 0;
    for (let i = 0; i < was.length; i++) if (was[i] > 40) { had++; if (letters[i] < was[i] * 0.45) lost++; }
    return had > 3 && lost > had * share;
  }

  /** The text is still the one that was read last. */
  #steady() { return Boolean(this.letters && this.atRead?.letters && change(this.letters, this.atRead.letters, this.blinks) <= LETTERS); }

  /** Has nothing been added to the text read last? Only places where typing would go on are looked at, not an arrow in the corner. */
  #complete() {
    const now = this.letters, was = this.atRead?.letters, { box, lineHeight } = this.pending;
    if (!now || !was || now.length !== was.length) return false;
    const [w, h] = this.grid, fx = w / this.pending.width, fy = h / this.pending.height;
    const x0 = Math.floor(box.x * fx) - 1, x1 = Math.ceil((box.x + box.w) * fx) + 3, y0 = Math.floor(box.y * fy), y1 = Math.ceil((box.y + box.h) * fy), y2 = Math.ceil((box.y + box.h + 1.5 * lineHeight) * fy);
    for (let y = Math.max(0, y0); y < Math.min(h, y2); y++) {
      for (let x = Math.max(0, x0); x < Math.min(w, y < y1 ? x1 : x0 + 9); x++) if (Math.abs(now[y * w + x] - was[y * w + x]) > LETTERS) return false;
    }
    return true;
  }

  #due(now, steady) {
    if (!this.atRead) return true;
    const calm = now - this.movedAt >= CALM, waited = now - this.readAt;
    if (this.pending && calm && waited >= HOLD) return true;
    if (this.letters && this.atRead.letters) {
      if (!steady) return calm || waited >= (this.typing ? TYPING : RETRY);
      return waited >= PATROL && change(this.small, this.atRead.small) > MOVED;
    }
    return change(this.small, this.atRead.small) > MOVED && (calm || waited >= RETRY);
  }

  /** Adds the picture to the collection; true when there are enough and the background really moves. */
  #collect(image) {
    const { mix } = this;
    mix.moved ||= change(this.small, mix.small) > MOVED;
    if (!mix.data) Object.assign(mix, { data: new Uint8ClampedArray(image.data), width: image.width, height: image.height });
    else if (mix.width === image.width && mix.height === image.height) keepStill(mix, image, mix.darkest);
    if (++mix.count < STILLS) return false;
    if (!mix.moved) this.mix = null;
    return mix.moved;
  }

  async #secondLook() {
    const { run, sent, mix } = this;
    this.mix = null;
    this.busy = true;
    let found = null;
    try { found = await this.read({ data: mix.data, width: mix.width, height: mix.height }, true); } finally { if (run === this.run) this.busy = false; }
    if (run !== this.run || !found?.text || this.sent !== sent || !this.shown) return;
    const letters = (r) => `${r.speaker}|${r.text}`.replace(/[^\p{L}\p{N}|]/gu, '');
    if (letters(found) === letters(sent) || (found.speaker === sent.speaker && onlySpeck(sent.text, found.text)) || found.conf < Math.min(0.8, sent.conf) || similarity(found.text, sent.text) < 0.6) return;
    this.#line({ ...found, corrects: true });
    this.mix = null;
  }

  async #reading(now, steady) {
    const { image, small, run } = this;
    this.busy = true;
    this.image = null;
    let found = null;
    try { found = await this.read(image); } finally { if (run === this.run) this.busy = false; }
    if (run !== this.run || !found) return;
    if (found.colours?.length) {
      this.colours = found.colours;
      const old = this.grid;
      const cell = Math.max(6, (found.lineHeight || 24) / 3);
      const grid = [Math.max(8, Math.min(240, Math.round(image.width / cell))), Math.max(4, Math.min(120, Math.round(image.height / cell)))];
      this.grid = grid;
      if (grid[0] !== old[0] || grid[1] !== old[1]) this.blinks = null;
      // Look at the newest picture with the new eyes, or the comparison would mix two scales.
      this.letters = ink(this.image ?? image, this.colours, ...grid);
    }
    let letters = this.colours && ink(image, this.colours, ...this.grid);
    // Hardly anything of that colour where the text stands: it was measured wrongly, so go by the whole picture.
    if (letters && found.text && !this.#covers(letters, found, image)) this.colours = this.letters = letters = null;
    if (this.sent && found.text && this.sent.speaker === found.speaker && this.#same(this.sent, found)) this.#learnBlinks(letters); else this.blinks = null;
    this.atRead = { small, letters };
    this.readAt = now;
    this.#judge(found, now, steady);
  }

  #same(a, b) { return a.speaker === b.speaker && sameLine(a.text, b.text) && !grown(a.text, b.text); }

  #covers(letters, { text, box }, image) {
    const [w, h] = this.grid, fx = w / image.width, fy = h / image.height;
    let inked = 0;
    for (let y = Math.floor(box.y * fy); y < Math.min(h, (box.y + box.h) * fy); y++) for (let x = Math.floor(box.x * fx); x < Math.min(w, (box.x + box.w) * fx); x++) if (letters[y * w + x] > 24) inked++;
    return inked >= 0.8 * text.replace(/[\s\p{P}]/gu, '').length;
  }

  /** The text is the same, yet these cells differ from the last reading: remember them if they are few. */
  #learnBlinks(letters) {
    const was = this.atRead?.letters;
    if (!was || !letters || was.length !== letters.length) return;
    const blinks = this.blinks ?? new Uint8Array(letters.length);
    for (let i = 0; i < letters.length; i++) if (Math.abs(letters[i] - was[i]) > LETTERS / 2) blinks[i] = 1;
    if (blinks.reduce((n, b) => n + b, 0) <= Math.max(6, letters.length * SMALL)) this.blinks = blinks;
  }

  /** @param {number} at  when the picture was taken  @param {boolean} unchanged  the letters were those of the reading before */
  #judge(found, at, unchanged) {
    const now = this.clock(), before = this.before;
    this.typing = Boolean(before && found.text && grown(before.text, found.text));
    this.before = found.text ? { text: found.text, speaker: found.speaker, since: before && this.#same(before, found) ? before.since : at } : null;
    if (!found.text) {
      this.pending = null;
      // One empty reading can be a flash or a fade; the second one in a row counts.
      if (++this.empty === 2 || (this.empty === 1 && !this.shown)) { if (this.sent) this.emit({ type: 'clear' }); this.sent = null; this.shown = false; }
      else if (this.empty < 2) this.atRead.small = null;
      return;
    }
    this.empty = 0;
    // The letters have not changed, so a different reading is a slip, unless it comes twice.
    if (this.shown && unchanged && !this.#same(this.sent, found) && (similarity(this.sent.text, found.text) > 0.7 || !(before && this.#same(before, found)))) return;
    if (this.sent && this.#same(this.sent, found)) {
      this.pending = null;
      // Unless this was still a picture from before the letters went away.
      if (!this.shown && this.readAt > this.goneAt) this.#line(found);
      return;
    }
    if (this.shown) { this.shown = false; this.emit({ type: 'typing' }); }
    this.pending = found;
    this.pendingAt = at;
    const finished = FINISHED.test(found.text);
    // Behind some texts the picture has the colour of the letters; there, equal readings have to do.
    if ((finished && now - at >= DONE && this.#complete()) || (before && this.before.since === before.since && at - before.since >= (finished ? 140 : 260))) this.#line(found);
  }

  #line(found) {
    this.pending = null;
    this.sent = { text: found.text, speaker: found.speaker, conf: found.conf };
    this.shown = true;
    // Light letters on a darker picture or the other way round? With both at once there is no second look.
    const sides = (found.colours ?? []).map((c) => c.bg && Math.sign(c.fg[0] * 2 + c.fg[1] * 5 + c.fg[2] - c.bg[0] * 2 - c.bg[1] * 5 - c.bg[2]));
    this.mix = sides.length && sides.every((s) => s && s === sides[0]) ? { darkest: sides[0] > 0, count: 0, moved: false, small: this.small } : null;
    this.emit({ type: 'line', ...found, moving: this.moving });
  }
}
