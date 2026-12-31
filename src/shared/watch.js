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
// Text of another colour than the one read last cannot be seen coming that way: the answers below a question, what somebody else says.
// But whatever their colour, letters have many strong edges that stay where they are. New ones are a reason to read as well.
// Where several rows stand below each other, their colours are watched too: they may be answers to choose from, and the
// translation has to follow when another one is selected.
import { otherLook } from './answers.js';
import { change, Edges, ink, keepStill, share, thumbnail } from './image.js';
import { grown, onlySpeck, sameLine, similarity } from './layout.js';
import { stillThere, units } from './sentences.js';

const MOVED = 9; // step in brightness, 0..255, that counts as a change of the picture
const LETTERS = 46; // step in the share of text colour in one cell, 0..255, that counts as a change of the text
const DOT = 10; // the same for a full stop, where one is expected
const CALM = 110; // ms without change before reading
const DONE = 250; // ms without a new letter after which a line that ends like a sentence is finished
const READ = 170; // the same from the reading on, for when it is not certain when the last letter came
const HOLD = 480; // ms after which a line that seems to stop halfway is read again; it counts if it is still the same
const RETRY = 450; // ms between readings while the picture gives no rest
const TYPING = 900; // the same while the text is growing: it will come to rest by itself
const PATROL = 3000; // ms between readings when only the background moves
const STANDS = 2; // pictures in which an edge has to be where it was before it counts
const DENSE = 0.15; // share of the samples in a square that new edges must take up; letters have two or three times as many
const EARLY = 120; // ms between two readings at least when something new has appeared in an empty box
const CHOICE = 140; // ms before reading again when one of several answers looks different from before
const STILLS = 7; // pictures to combine for the second look
const SMALL = 0.04; // share of the cells that a blinking arrow may take up
const SIGN = 10; // cells that such a sign right behind the text may take up
const STIRRED = 0.1; // share of the picture beside the text that changes when the scene moves
const FINISHED = /[.!?…。！？♪~～"”’」』)\]*—–-]\s*$/;
/** Is nothing more to come? Answers rarely end with a full stop, but they are not typed out letter by letter either. */
const whole = (found) => Boolean(found.answers) || FINISHED.test(found.text);

/** The letters alone, for comparing. */
const bare = (text = '') => text.replace(/[^\p{L}\p{N}]/gu, '');
/** May both be the same name? It is small and stands alone, so a passing light easily changes a letter of it, or hides it altogether. */
const alike = (a, b) => [a, b].some((s) => !bare(s)) || similarity(bare(a), bare(b)) > 0.6;

export class Watcher {
  /**
   * @param {object} o
   * @param {(image, afresh: boolean) => Promise<object|null>} o.read  reads a picture: { speaker, text, box, colours, conf, ... }
   * @param {(event) => void} o.emit  { type: 'line', corrects, ...reading } | { type: 'typing', goesOn } | { type: 'clear' }; goesOn: the line reported still stands there, more is being typed after it
   * @param {(reading) => void} [o.prepare]  this will most likely be reported in a moment, as the very same object
   * @param {() => number} o.clock
   */
  constructor({ read, emit, prepare = () => {}, clock = () => performance.now() }) {
    Object.assign(this, { read, emit, prepare, clock });
    this.reset();
  }

  reset() {
    Object.assign(this, {
      run: (this.run ?? 0) + 1, busy: false, image: null, small: null, letters: null, colours: null, grid: [96, 24],
      atRead: null, most: null, movedAt: 0, readAt: -1e9, tall: 24, edges: new Edges(), news: false, pending: null, sent: null, shown: false, kept: false, before: null, empty: 0, blinks: null, goneAt: -1e9, mix: null, looks: null, looked: false, vain: 0, slips: 0, pendingAt: 0, typing: false, unrest: 0,
    });
  }

  /** Does the scene behind the text move all the time? A light here and there or a change of scene does not count. */
  get moving() { return this.unrest > 0.5; }

  /** Call regularly; image is the newest picture of the framed area, or null if nothing new has come. */
  async tick(image) {
    const now = this.clock();
    if (image) this.#look(image, now);
    if (this.busy || !this.small) return;
    const steady = this.#steady();
    if (this.pending && this.#rested(now, this.pendingAt) && whole(this.pending) && this.#complete()) this.#line(this.pending);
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
    this.edges.look(image);
    // The old letters are gone: take the old translation away now, not after the next reading.
    if ((this.shown || this.kept) && letters && this.atRead?.letters && this.#gone(letters)) { this.shown = this.kept = false; this.goneAt = now; this.emit({ type: 'typing' }); }
  }

  /** Has something with the edges of letters appeared since the picture read last? A short word fills three squares. */
  #appeared() {
    const { tall, edges: was } = this.atRead, { count, full } = this.edges.squares(tall, STANDS);
    let n = 0;
    for (let i = 0; i < count.length; i++) if (count[i] - was[i] >= DENSE * full) n++;
    return n >= 3;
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

  /**
   * Has at least this share of the letters of the line shown vanished? One of several answers may only have changed its colour.
   * Only the places where the text stands count: a lit window in the scene may have the colour of the letters, and flicker.
   */
  #gone(letters, share = this.sent?.answers ? 0.7 : 1 / 3) {
    const was = this.atRead.letters, [w, h] = this.grid, { places, width, height } = this.sent ?? {};
    let had = 0, lost = 0;
    for (const b of places ?? [{ x: 0, y: 0, w: width ?? 1, h: height ?? 1 }]) {
      const x0 = Math.floor((b.x * w) / (width ?? 1)), x1 = Math.ceil(((b.x + b.w) * w) / (width ?? 1)), y1 = Math.min(h, Math.ceil(((b.y + b.h) * h) / (height ?? 1)));
      for (let y = Math.max(0, Math.floor((b.y * h) / (height ?? 1))); y < y1; y++) for (let i = y * w + Math.max(0, x0), end = y * w + Math.min(w, x1); i < end; i++) if (was[i] > 40) { had++; if (letters[i] < was[i] * 0.45) lost++; }
    }
    return had > 3 && lost > had * share;
  }

  /** A full stop is too small to count as a change. But if one has come right behind a text that seemed to stop halfway, that text is complete now. */
  #ended() {
    const now = this.letters, was = this.atRead?.letters, row = this.pending.rows?.at(-1), [w, h] = this.grid, fx = w / this.pending.width, fy = h / this.pending.height;
    if (!row || !now || now.length !== was?.length) return false;
    const x = Math.floor((row.x + row.w) * fx);
    for (let j = Math.max(0, Math.floor(row.y * fy)); j < Math.min(h, (row.y + row.h) * fy); j++) for (let i = Math.max(0, x - 1); i < Math.min(w, x + 3); i++) if (now[j * w + i] > was[j * w + i] + DOT) return true;
    return false;
  }

  /** at: when the picture that was read was taken. What was still moving then may have been letters. */
  #rested(now, at) { return now - at >= READ || (this.movedAt <= at && now - this.movedAt >= DONE); }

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
    this.looked = false;
    if (!this.atRead) return true;
    const calm = now - this.movedAt >= CALM, waited = now - this.readAt;
    if (this.pending && calm && (waited >= HOLD || (!whole(this.pending) && this.#ended()))) return true;
    if (this.slips && waited >= Math.min(PATROL, CHOICE * 2 ** this.slips)) return true;
    if (this.letters && this.atRead.letters) {
      if (!steady) return calm || waited >= (this.typing ? TYPING : RETRY);
      if (waited >= (this.before ? RETRY : EARLY) && (this.news = this.#appeared())) return true;
      if (this.shown && waited >= Math.min(PATROL, (this.sent?.answers ? CHOICE : RETRY) * 2 ** this.vain) && this.#selected()) return this.looked = true;
      return waited >= PATROL && change(this.small, this.atRead.small) > MOVED;
    }
    return change(this.small, this.atRead.small) > MOVED && (calm || waited >= RETRY);
  }

  /** Has one of the rows lost the colour of its letters? Only for answers does that mean something in front of a moving scene, and so does the ground behind them. */
  #selected() { return (this.sent?.answers || !this.moving) && Boolean(this.looks?.some(({ box, colours }) => colours.some(([colour, was]) => share(this.image, box, colour) < 0.5 * was))); }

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
    const { image, small, run, news, before, edges: { sign } } = this;
    this.busy = true;
    Object.assign(this, { image: null, news: false });
    let found = null;
    try { found = await this.read(image); } finally { if (run === this.run) this.busy = false; }
    if (run !== this.run || !found) return;
    if (found.colours?.length) {
      const old = this.grid, known = this.colours;
      this.colours = found.colours;
      const cell = Math.max(6, (found.lineHeight || 24) / 3);
      const grid = [Math.max(8, Math.min(240, Math.round(image.width / cell))), Math.max(4, Math.min(120, Math.round(image.height / cell)))];
      this.grid = grid;
      if (grid[0] !== old[0] || grid[1] !== old[1]) this.blinks = null;
      // In another colour than before nobody has seen these letters come: the last one may have come just now.
      if (this.movedAt < now && found.text && !(known && this.#covers(ink(image, known, ...grid), found, image))) this.movedAt = now;
      // Look at the newest picture with the new eyes, or the comparison would mix two scales.
      this.letters = ink(this.image ?? image, this.colours, ...grid);
    }
    let letters = this.colours && ink(image, this.colours, ...this.grid);
    // Hardly anything of that colour where the text stands: it was measured wrongly, so go by the whole picture.
    if (letters && found.text && !this.#covers(letters, found, image)) this.colours = this.letters = letters = null;
    if (this.sent && found.text && this.sent.speaker === found.speaker && this.#same(this.sent, found)) this.#learnBlinks(letters); else this.blinks = null;
    this.atRead = { small, letters, tall: this.tall, edges: this.edges.squares(this.tall, 0, sign).count };
    this.looks = found.looks?.map((r) => ({ box: r, colours: [r.color.fg, ...(found.answers && r.color.spread < 12 ? [r.color.bg] : [])].map((c) => [c, share(image, r, c)]) }));
    this.readAt = now;
    this.#judge(found, now, steady && !(news && before && (grown(before.text, found.text) || similarity(before.text, found.text) <= 0.7)));
  }

  /** The same words from the same person? For answers the letters decide: a stray sign beside one of them does not make other answers, nor does it matter whether they were recognised as such again. */
  #same(a, b) { return bare(a.speaker) === bare(b.speaker) && ((a.answers && bare(a.text) === bare(b.text)) || (sameLine(a.text, b.text) && !grown(a.text, b.text))); }

  /** A name does not vanish while the words below it stay. If it is missing, it has only been overlooked this time. */
  #named(found) {
    const { sent } = this;
    if (!sent?.speaker || found.speaker || !found.text || !(this.shown || this.kept) || !(bare(found.text) === bare(sent.text) || grown(sent.text, found.text))) return found;
    return { ...found, speaker: sent.speaker, nameBox: sent.nameBox, answers: found.answers && sent.answers?.[0]?.name ? [sent.answers[0], ...found.answers] : found.answers };
  }

  /** Has the text moved? The first picture without the old letters may also be one in which they only begin to fade. But then the same text stands at the same place. */
  #moved({ text, rows, box, lineHeight }) {
    const { units: before, places } = this.sent;
    return this.readAt > this.goneAt || bare(units(text, rows)[0]?.text) !== bare(before[0]?.text) || (Boolean(box && places) && Math.abs(box.y - places[0].y) > 0.5 * lineHeight);
  }

  /** Has the first of several sentences gone? Where one row takes the place of another, most of the letters seem to be there still. */
  #scrolled({ text, rows }) { const { units: before } = this.sent; return before.length > 1 && bare(units(text, rows)[0]?.text) !== bare(before[0].text); }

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
    found = this.#named(found);
    this.typing = Boolean(before && found.text && grown(before.text, found.text));
    this.before = found.text ? { text: found.text, speaker: found.speaker, answers: found.answers, since: before && this.#same(before, found) ? before.since : at } : null;
    if (!found.text) {
      this.pending = null;
      // One empty reading can be a flash or a fade; the second one in a row counts.
      if (++this.empty === 2 || (this.empty === 1 && !this.shown)) { if (this.sent) this.emit({ type: 'clear' }); this.sent = null; this.shown = this.kept = false; }
      else if (this.empty < 2) this.atRead.small = null;
      return;
    }
    this.empty = 0;
    const slips = this.slips;
    this.slips = 0;
    // The letters have not changed since the last reading, so a different one is a slip, unless it comes twice. If it is almost the same,
    // it is one even then. Only a choice that has closed leaves almost the same text behind: a long question without its short answers.
    if (this.shown && unchanged && !found.answers && !this.#same(this.sent, found)) {
      const twice = Boolean(before) && this.#same(before, found), named = !bare(this.sent.speaker) && bare(this.sent.text) === bare(found.text); // its name has only appeared now
      if ((this.sent.answers || named) && !twice) this.slips = slips + 1; // look again soon
      if (!twice || (!this.sent.answers && !named && similarity(this.sent.text, found.text) > 0.7)) return;
    }
    if (this.sent && this.#same(this.sent, found)) {
      this.pending = null;
      // Did a row look different, but nothing else has been selected? Then the scene shines through, and there is less hurry the next time.
      if (this.looked) this.vain = found.answers && otherLook(this.sent.answers, found.answers) ? 0 : this.vain + 1;
      // Unless this was still a picture from before the letters went away.
      if (!this.shown && this.readAt > this.goneAt || found.answers && otherLook(this.sent.answers, found.answers)) this.#line(found);
      return;
    }
    const same = Boolean(this.sent) && bare(this.sent.speaker) === bare(found.speaker);
    // Some games let sentences move up while others join them. Those that have been reported are shown again at once, the new one when it is complete.
    const again = same && !this.kept && !this.sent.answers && !found.answers && (this.shown ? !unchanged && this.#scrolled(found) : this.#moved(found)) ? stillThere(this.sent.units, found) : null;
    if (again === found) { this.#line(found); return; }
    // Only more after what has been reported? A question often stands complete before the answers appear below it. Its name may be read differently then,
    // but the beginning of what somebody else says may also be the same by chance.
    const near = Boolean(this.sent) && alike(this.sent.speaker, found.speaker), words = Boolean(this.sent) && bare(this.sent.text) === bare(found.text);
    const goesOn = Boolean(again) || (Boolean(this.sent) && (near || Boolean(found.answers)) && grown(this.sent.text, found.text));
    // While the selection moves, a passing light may be read as a letter, or change the name above the text. What is shown stays until it has been read
    // differently twice in the same way, and then until the new translation is there.
    if (this.shown && !goesOn && ((near && words) || ((this.sent.answers || found.answers) && similarity(bare(this.sent.text), bare(found.text)) > 0.8))) {
      if (before && this.#same(before, found)) this.#line(this.sent.answers || found.answers ? found : { ...found, corrects: true }); else this.slips = slips + 1;
      return;
    }
    const stays = goesOn || words;
    if (this.shown || (this.kept && !stays)) { this.shown = false; this.kept = stays; this.emit({ type: 'typing', goesOn: stays }); }
    this.pending = found;
    this.pendingAt = at;
    const finished = whole(found);
    // Behind some texts the picture has the colour of the letters; there, equal readings have to do.
    if ((finished && this.#rested(now, at) && this.#complete()) || (before && this.before.since === before.since && at - before.since >= (finished ? 140 : 260))) this.#line(found);
    else if (again) {
      this.#line(again);
      Object.assign(this, { pending: found, shown: false, kept: true, mix: null });
      this.emit({ type: 'typing', goesOn: true });
    }
    if (finished && this.pending === found) this.prepare(found);
  }

  #line(found) {
    this.pending = null;
    if (this.sent?.text !== found.text) this.vain = 0;
    this.sent = { text: found.text, units: units(found.text, found.rows), speaker: found.speaker, conf: found.conf, answers: found.answers, nameBox: found.nameBox, places: found.box && found.width ? [found.box, found.nameBox].filter(Boolean) : null, width: found.width, height: found.height };
    this.tall = found.lineHeight || this.tall; // not from every reading: a spark may be taken for a tiny letter
    this.shown = true;
    this.kept = false;
    // Light letters on a darker picture or the other way round? With both at once there is no second look.
    const sides = (found.colours ?? []).map((c) => c.bg && Math.sign(c.fg[0] * 2 + c.fg[1] * 5 + c.fg[2] - c.bg[0] * 2 - c.bg[1] * 5 - c.bg[2]));
    this.mix = !found.answers && sides.length && sides.every((s) => s && s === sides[0]) ? { darkest: sides[0] > 0, count: 0, moved: false, small: this.small } : null;
    this.emit({ type: 'line', ...found, moving: this.moving });
  }
}
