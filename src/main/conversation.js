// Spoken lines on their way to the subtitle: first written down by the speech model, then translated. The two go on side by
// side, because the answer often begins before the question has been translated.
//
// A short pause ends a piece of speech, otherwise a line would have to wait for the reply to it. But people also pause in
// the middle of a sentence. The text tells: what is finished ends with a full stop, a question mark or an exclamation mark.
// A piece without one waits for the next.
const FINISHED = /(?:(?<!\.)\.|[!?。！？؟♪~～]|(?<=\p{Script=Greek})[;\u037e])["'”’»」』)\]]*$/u; // a Greek question ends with a semicolon
const JOINED = 160; // letters, about two rows

export const finished = (text) => FINISHED.test(text.trim());

/** Two pieces of one sentence, or two lines that share a subtitle. */
export const join = (a, b) => `${a}${/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}。、！？，]$/u.test(a) ? '' : ' '}${b}`;

export class Conversation {
  /**
   * @param {(piece: object) => Promise<string>} write      what is said in this piece, '' if nothing that needs a subtitle
   * @param {(text: string, piece: object) => Promise<void>} translate
   * Times in milliseconds. together: the next piece begins this soon if it belongs to the same sentence. rest: how long to wait for it to begin, longest: and to end.
   */
  constructor({ write, translate, together = 1500, rest = 900, longest = 4500, poll = 50, now = () => performance.now() }) {
    Object.assign(this, { write, translate, together, rest, longest, poll, now });
    this.clear();
  }

  /** Forget everything that waits, such as when the voices are switched off. */
  clear() { this.sound = []; this.said = []; this.since = null; this.turn = (this.turn ?? 0) + 1; }

  /** Somebody has begun to speak, or has stopped. */
  speaking(on) { this.since = on ? this.now() : null; }

  /** @param {{ begin: number, end: number }} piece  when the voice began and fell silent */
  add(piece) {
    this.sound.push(piece);
    if (this.sound.length > 4) this.sound.shift(); // far behind: what is said now matters more than what was said then
    this.#listen();
  }

  async #listen() {
    if (this.writing) return;
    while (this.sound.length) {
      const piece = this.writing = this.sound.shift(), turn = this.turn;
      try {
        const text = await this.write(piece);
        if (text && turn === this.turn) this.said.push({ ...piece, text });
      } finally { this.writing = null; }
      this.#speak();
    }
  }

  async #speak() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.said.length) {
        while (this.said.length === 1 && !finished(this.said[0].text) && this.#more(this.said[0])) await new Promise((resolve) => setTimeout(resolve, this.poll));
        if (this.said.length) await this.translate(...this.#next());
      }
    } finally { this.busy = false; }
  }

  /** Will this sentence go on? */
  #more({ end, text }) {
    if (text.length > 0.75 * JOINED) return false; // enough for one subtitle
    const waited = this.now() - end, next = this.writing ?? this.sound[0];
    if (next) return next.begin - end < this.together;
    return this.since === null ? waited < this.rest : this.since - end < this.together && waited < this.longest;
  }

  /** The next line, with the rest of its sentence. If too much waits, two lines share a subtitle. */
  #next() {
    let line = this.said.shift();
    const fits = () => this.said.length && line.text.length + this.said[0].text.length <= JOINED;
    while (fits() && (this.said.length > 1 || (!finished(line.text) && this.said[0].begin - line.end < this.together))) {
      const b = this.said.shift();
      line = { ...line, text: join(line.text, b.text), end: b.end };
    }
    return [line.text, line];
  }
}
