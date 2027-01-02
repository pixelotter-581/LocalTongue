// Dialogue in bubbles beside the text instead of in its place. A translation may then arrive when its line has gone already, and stays until there
// was time to read it. So the player never has to wait: every line is translated, one after the other. This part decides which words belong into which
// bubble. A line that is read twice gets only one, and what joins a text that stands there already does not say everything again.
import { grown, sameLine } from '../shared/layout.js';
import { behind, carryOver, telling, together, units } from '../shared/sentences.js';

const PAUSE = 2500; // ms: a sentence that follows the one before this soon goes into the same bubble
const SLIP = 1500; // ms: the same if the letters seemed to be gone in between
const BACK = 1000; // ms: a text that was gone for longer than this is shown again. Sentences that only move up in the box are back sooner
// Whoever leafs through the text is not reading it. So what has gone and still waits for its translation is left out if newer lines wait as well:
const WAITING = 3; // if there are more than so many of them,
const STALE = 5000; // or if it has been gone for so many ms, because a bubble that comes much later only confuses
// But what has been begun is finished. Otherwise a slow computer would begin every line and finish hardly any. Only a very long text is given up after that
// time as well, because the others would wait for it: as long as this many letters are missing, where a Chinese, Japanese or Korean one counts as two and a half
const LONG = 120;
const size = (text) => text.length + 1.5 * (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0);

export class Bubbles {
  /**
   * @param {object} o
   * @param {(line: { text, speaker, corrects, signal, onText }) => Promise<{ text, name, same, lost }|null>} o.translate
   * @param {(bubble: { id, name, text, done, standing, again }) => void} o.show  whenever something about it has changed. standing: its original is still
   *   on the screen; again: the player has come back to it after a while; without a text it is to be taken away again
   * @param {(line: { original, corrects, text, name, speaker, ms }) => void} [o.said]  a piece has been translated completely
   * @param {() => string} [o.target]  the player's language
   */
  constructor({ translate, show, said = () => {}, failed = () => {}, idle = () => {}, target = () => 'en', now = () => performance.now() }) {
    Object.assign(this, { translate, show, said, failed, idle, target, now, count: 0, hurry: 0 });
    this.clear();
  }

  /** Forget everything, such as when another frame is drawn. */
  clear() {
    for (const p of [this.running, ...(this.queue ?? [])]) p?.stop.abort();
    Object.assign(this, { standing: [], overlooked: [], speaker: '', text: '', last: null, queue: [], moved: false });
  }

  /** What stands there has turned out to be something else. */
  takeBack() {
    for (const bubble of new Set(this.standing.map((p) => p.part.bubble))) { for (const part of bubble.parts) this.#drop(part); this.#show(bubble); }
    Object.assign(this, { standing: [], text: '', last: null });
  }

  /** The text has gone from its place. Its bubble stays. */
  gone() {
    if (!this.moved) this.left = this.now();
    this.moved = true;
    for (const { part } of this.standing) this.#stands(part.bubble, false);
  }

  /**
   * A line has been read.
   * @param {boolean} [o.corrects]  the same line as before, only read better
   * @param {boolean} [o.afresh]  translate it once more, even if it reads the same: a name has been corrected by hand
   */
  line({ text, rows, speaker = '', corrects = false, afresh = false }) {
    const at = this.now(), { last, standing } = this, words = units(text, rows), other = speaker !== this.speaker;
    // Does this still belong to the newest bubble, as a better reading or typed further?
    const more = Boolean(last) && !other && grown(this.text.toLowerCase(), text.toLowerCase()), further = more && (at - last.at < (this.moved ? SLIP : PAUSE) || (!this.moved && !last.done));
    const known = other && !corrects ? [] : standing;
    let list = carryOver(known, words, corrects);
    const open = Boolean(last) && (corrects || further || (more && !this.moved && !list.includes(known.at(-1)))); // the last: a sentence that goes on after a pause
    const stayed = list.filter((p) => p.part);
    if (this.moved && !open && stayed.length < list.length && !telling(stayed.map((p) => p.text).join(' '))) list = carryOver([], words);
    // While rows move up, the newest one is easily overlooked once. What was missing below others that stayed is not said again when it returns.
    const kept = known.findLastIndex((p) => list.includes(p)), back = this.overlooked.filter((o) => at - o.at < PAUSE && !o.p.part.stop.signal.aborted);
    if (kept >= 0) list = list.map((p) => { const i = p.part ? -1 : back.findIndex((o) => sameLine(o.p.text, p.text)); return i < 0 ? p : back.splice(i, 1)[0].p; });
    this.overlooked = [...back, ...(kept < 0 || open ? [] : known.slice(kept + 1).map((p) => ({ p, at })))];
    // What was translated in one piece is translated in one piece again if a letter in it was wrong, or the name.
    const wrong = new Set(!open ? [] : other || afresh ? last.parts : known.filter((p) => !list.includes(p)).map((p) => p.part));
    list = list.map((p) => (wrong.has(p.part) ? { text: p.text, row: p.row, n: p.n } : p));
    for (const { part } of standing) if (!list.some((p) => p.part?.bubble === part.bubble) && !(open && part.bubble === last)) this.#stands(part.bubble, false);

    for (let i = 0; i < list.length; i++) {
      if (list[i].part) { this.#stands(list[i].part.bubble, true); continue; }
      const end = list.findIndex((p, j) => j > i && p.part), run = list.slice(i, end < 0 ? undefined : end), [first] = wrong;
      const bubble = first?.bubble ?? (open && !run[0].row ? last : this.#begin(speaker));
      const part = { bubble, text: together(run), pieces: run, row: Boolean(run[0].row), corrects: corrects || wrong.size > 0, stop: new AbortController(), before: '' };
      if (first) {
        // What is shown stays until the better translation is complete.
        part.before = this.#text([...wrong]);
        bubble.parts.splice(bubble.parts.indexOf(first), 1, part);
        for (const p of wrong) this.#drop(p);
        wrong.clear();
      } else bubble.parts.push(part);
      for (const p of run) p.part = part;
      Object.assign(bubble, { speaker, at, done: false });
      this.#stands(bubble, true);
      this.queue.push(part);
      i += run.length - 1;
    }
    // Nothing has taken the place of what was read wrongly: the right text has a bubble already.
    for (const p of wrong) { this.#drop(p); this.#show(p.bubble); }
    if (this.last && !this.last.parts.length) this.last = list.at(-1)?.part.bubble ?? null;
    if (this.moved && at - this.left > BACK && stayed.length === list.length) for (const b of new Set(list.map((p) => p.part.bubble))) this.#show(b, true);
    Object.assign(this, { standing: list, speaker, text, moved: false });
    if (!this.working) this.work = this.#work();
  }

  #begin(speaker) { return this.last = { id: ++this.count, speaker, name: '', parts: [], at: 0, standing: false, done: false }; }

  #stands(bubble, standing) { if (bubble.standing !== standing) { Object.assign(bubble, { standing, left: this.now() }); this.#show(bubble); } }

  #drop(part) {
    part.stop.abort();
    this.queue = this.queue.filter((p) => p !== part);
    part.bubble.parts = part.bubble.parts.filter((p) => p !== part);
  }

  #text(parts) { return parts.reduce((all, p) => behind(all, p.out ?? (p.before || p.now || ''), this.target(), p.row), ''); }

  #show(bubble, again = false) {
    const { id, name, parts, standing } = bubble, text = this.#text(parts);
    bubble.done = parts.every((p) => p.out !== undefined);
    if (text || bubble.seen) this.show({ id, name, text, done: bubble.done, standing, again });
    bubble.seen = Boolean(text);
  }

  /** Does this text stand in the box, in a bubble of its own? */
  says(text) { return Boolean(text) && this.standing.some((p) => p.text === text); }

  /** What stands in the box and has been translated, as Translator.stands() wants it. */
  known() {
    return [...new Set(this.standing.map((p) => p.part))].filter((part) => part.out).map((part) => ({ text: part.text, row: part.row, n: part.pieces.reduce((n, p) => n + p.n, 0), of: part, out: part.out }));
  }

  /** Resolves when nothing waits for its translation any more. hurry: the player waits for that, because a menu comes next. It counts as one more line that waits. */
  async rest({ hurry = false } = {}) {
    this.hurry += hurry;
    try { await this.work; } finally { this.hurry -= hurry; }
  }

  get #waiting() { return this.queue.length + Math.min(1, this.hurry); }

  #next() {
    const at = this.now(), spare = (p, i) => !p.bubble.standing && i < this.#waiting - 1 && (i < this.#waiting - WAITING || at - p.bubble.left > STALE);
    for (let p; (p = this.queue.find(spare));) { this.#drop(p); this.#show(p.bubble); } // its bubble may say something else as well, and must not wait for this
    return this.queue.shift();
  }

  /** One after the other, in the order in which they were said: each is translated in the light of those before it. */
  async #work() {
    this.working = true;
    for (let part; (part = this.#next());) {
      const { bubble, text, corrects, stop: { signal } } = this.running = part, began = this.now();
      try {
        const onText = (now, name) => {
          if (signal.aborted) return;
          Object.assign(part, { now });
          bubble.name = name;
          const late = this.#waiting && !bubble.standing && this.now() - Math.max(began, bubble.left) > STALE;
          if (late && (this.hurry || size(text) - size(now) > LONG)) { this.#drop(part); this.#show(bubble); } else if (!part.before) this.#show(bubble);
        };
        const got = await this.translate({ text, speaker: bubble.speaker, corrects, signal, onText });
        if (!got || signal.aborted) continue;
        if (got.lost) { this.#apart(part); continue; }
        Object.assign(part, { out: got.same ? '' : got.text, before: '' });
        bubble.name = got.name;
        if (!got.same) this.said({ original: text, corrects, ...got });
        this.#show(bubble);
      } catch (e) {
        // The next text that contains it tries again.
        this.#drop(part);
        this.standing = this.standing.filter((p) => p.part !== part);
        this.#show(bubble); // no half sentence stays behind
        this.failed(e);
      }
    }
    this.running = null;
    this.working = false;
    this.idle();
  }

  /** Of several messages below each other fewer have come back. So each is translated by itself. */
  #apart(part) {
    const { bubble, pieces, stop, corrects } = part, parts = pieces.map((p) => ({ bubble, text: p.text, pieces: [p], row: Boolean(p.row), corrects, stop, before: '' }));
    bubble.parts.splice(bubble.parts.indexOf(part), 1, ...parts);
    pieces.forEach((p, i) => { p.part = parts[i]; });
    this.queue.unshift(...parts);
  }
}
