// Turns lines of a game into the player's language: context, names, repeats, and one queue so that
// the newest line on screen never waits behind an old one.
import { EventEmitter } from 'node:events';
import { alreadyIn } from '../shared/languages.js';
import { sameLine, similarity } from '../shared/layout.js';
import { menuWord } from '../shared/menu.js';
import { broken, dialogueMessages, readAnswer, signs, singlePrompt, tidy, unwrap } from '../shared/prompt.js';

const SAMPLING = { temperature: 0.7, top_p: 0.6, top_k: 20, min_p: 0, repeat_penalty: 1.05 }; // from the model card
const MAX_HISTORY = 14; // lines kept in the running conversation before it starts over...
const MAX_TOKENS = 1000; // ...or roughly this much text...
const KEEP_HISTORY = 4; // ...with this many
const CAST = 12; // people listed at the top of the conversation

/** Rough length of a text for the model: a token per character in Chinese, Japanese and Korean, one per 3.5 elsewhere. */
const tokens = (s) => { const wide = s.match(/[\u1100-\u11ff\u3040-\u9fff\uac00-\ud7af\uff00-\uffef]/g)?.length ?? 0; return wide + (s.length - wide) / 3.5; };

const SMALL = 'ァィゥェォッャュョヮ', LARGE = 'アイウエオツヤユヨワ';
/** What two spellings have in common that text recognition easily confuses: accents, small kana, l and I and 1, O and 0. */
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[ァィゥェォッャュョヮ]/g, (c) => LARGE[SMALL.indexOf(c)]).replace(/[1l|]/g, 'I').replace(/0/g, 'O').toLowerCase();

export class Translator extends EventEmitter {
  /** @param {{ stream: (messages, options) => AsyncIterable<string> }} engine */
  constructor(engine, { target = 'en', cacheSize = 4000 } = {}) {
    super();
    this.engine = engine;
    this.target = target;
    this.source = ''; // the language of the game, once known
    this.cacheSize = cacheSize;
    this.cache = new Map();
    this.reset();
  }

  /** Forget the conversation, for example when another game starts. */
  reset({ game = '', names = new Map(), terms = [] } = {}) {
    this.history = [];
    this.cast = null;
    this.words = new Map(); // words that may be names, as spelled in the dialogue
    this.game = game;
    this.names = names;
    this.terms = terms;
  }

  /** Start over at the next line: a name or a term has been changed by hand. */
  forget() { this.history = []; this.cast = null; }

  /** A small label is misread more easily than a whole line. If the same name has been seen in a likely spelling, use that. */
  #spelled(name) {
    if (!name || this.names.has(name)) return name;
    const key = fold(name), same = (word) => fold(word) === key;
    return [...this.names.keys()].find(same) ?? [...this.words].filter(([word, n]) => n >= (this.words.get(name) ?? 0) && same(word)).sort((a, b) => b[1] - a[1])[0]?.[0] ?? name;
  }

  #noteWords(text) {
    for (const word of text.match(/[\u30a1-\u30fa\u30fc]{3,}|\p{Lu}[\p{L}'’-]{2,}/gu) ?? []) {
      const n = this.words.get(word) ?? 0;
      this.words.delete(word);
      this.words.set(word, n + 1);
      if (this.words.size > 500) this.words.delete(this.words.keys().next().value);
    }
  }

  /**
   * Who is listed at the top of the conversation, with translated name and sex. The model then keeps the names of
   * people who are only talked about, too. Chosen when a conversation begins and left alone while it lasts.
   */
  #people() {
    if (!this.cast || !this.history.length) {
      const lately = this.history.map((h) => h.speaker);
      this.cast = [...this.names].filter(([, v]) => v.to || v.gender).map(([name, v]) => ({ name, ...v }))
        .sort((a, b) => lately.lastIndexOf(b.name) - lately.lastIndexOf(a.name)).slice(0, CAST);
    }
    return this.cast;
  }

  #script(line) { return dialogueMessages({ target: this.target, history: this.history, names: this.names, people: this.#people(), terms: this.terms, game: this.game, ...line }); }

  /**
   * Let the engine read the instruction and the earlier lines while nobody is waiting, so that the next
   * line can start at once. A line that arrives meanwhile interrupts this; what has been read stays read.
   */
  async prepare() {
    this.preparing?.abort();
    const stop = this.preparing = new AbortController();
    const { messages } = this.#script({ text: '' });
    try { for await (const _ of this.engine.stream(messages, { max_tokens: 1, temperature: 0, signal: stop.signal })) break; } catch { /* the real request will report it */ } finally { if (this.preparing === stop) this.preparing = null; }
  }

  setTarget(target) {
    if (target !== this.target) { this.target = target; this.reset(); }
  }

  #key(kind, speaker, text) { return `${this.target}\u0001${kind}\u0001${speaker}\u0001${text}`; }

  #remember(key, value) {
    this.cache.delete(key);
    this.cache.set(key, value);
    if (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value);
  }

  /** A name the model has just translated for the first time. */
  #learnName(speaker, to) {
    if (!speaker || !to || to.length > 40) return;
    const known = this.names.get(speaker) ?? {};
    if (known.to) return;
    this.names.set(speaker, { ...known, to: tidy(to, this.target) });
    this.emit('name', speaker, this.names.get(speaker));
  }

  /**
   * Translate one line of dialogue. onText receives the growing translation. With corrects, the text is a better
   * reading of the line before and takes its place in the conversation.
   * Resolves to { text, speaker, name, cached, ms }, or null if it was cancelled.
   */
  async line({ text, speaker = '', corrects = false, signal, onText }) {
    const started = performance.now();
    const whole = text, bare = unwrap(text), [left, right] = signs(bare, this.target);
    text = bare.text;
    if (corrects && this.history.length && similarity(this.history.at(-1).text, text) > 0.6) this.history.pop();
    this.preparing?.abort();
    speaker = this.#spelled(speaker);
    this.#noteWords(text);
    if (alreadyIn(text, this.target, this.source)) return { text: whole, speaker, name: speaker, same: true, ms: 0 };
    const key = this.#key('line', speaker, text);
    const hit = this.cache.get(key);
    if (hit) {
      this.#remember(key, hit);
      this.#addHistory(speaker, text, hit);
      return { text: left + hit + right, speaker, name: this.names.get(speaker)?.to ?? speaker, cached: true, ms: performance.now() - started };
    }
    const { messages, prefix } = this.#script({ text, speaker });
    const firstName = speaker && !prefix;
    let answer = '';
    const shown = () => readAnswer(answer, { speaker: firstName ? speaker : '', prefix });
    try {
      for await (const piece of this.engine.stream(messages, { ...SAMPLING, max_tokens: Math.min(400, 48 + text.length * 2), signal })) {
        answer += piece;
        const now = shown();
        if (now.text) onText?.(left + tidy(now.text, this.target), this.names.get(speaker)?.to || now.name || speaker);
      }
    } catch (e) {
      if (signal?.aborted) return null;
      throw e;
    }
    if (signal?.aborted) return null;
    let { text: out, name } = shown();
    out = tidy(out, this.target);
    const confused = broken(out, text);
    if (confused || this.#echo(text, out)) {
      // Once more without context. A confused conversation tends to stay confused, so that one starts afresh.
      if (confused) this.forget();
      out = await this.single(text, { signal });
      if (out === null) return null;
    } else if (firstName) this.#learnName(speaker, name);
    this.#remember(key, out);
    this.#addHistory(speaker, text, out);
    return { text: left + out + right, speaker, name: this.names.get(speaker)?.to ?? speaker, ms: performance.now() - started };
  }

  /** Now and then the model translates one of the lines before a second time instead of the new one. */
  #echo(text, out) {
    return out.length >= 6 && this.history.slice(-4).some((h) => similarity(out, h.translation) > 0.6 && similarity(text, h.text) < 0.6);
  }

  /** Translate a text on its own (menus, signs). With menu, words that all menus share are looked up. */
  async single(text, { signal, slot = 1, menu = false, source = this.source } = {}) {
    if (alreadyIn(text, this.target, source)) return text;
    const word = menu && !this.terms.some(([a]) => a === text) && menuWord(text, this.target, source);
    if (word) return word;
    const key = this.#key('single', '', text), bare = unwrap(text), [left, right] = signs(bare, this.target);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const terms = [...this.terms, ...[...this.names].filter(([n, v]) => v.to && v.to !== n && text.includes(n)).map(([n, v]) => [n, v.to])];
    let answer = '';
    try {
      const messages = [{ role: 'user', content: singlePrompt(bare.text, this.target, terms.filter(([a]) => text.includes(a))) }];
      for await (const piece of this.engine.stream(messages, { ...SAMPLING, max_tokens: Math.min(600, 48 + text.length * 2), signal, slot })) answer += piece;
    } catch (e) {
      if (signal?.aborted) return null;
      throw e;
    }
    if (signal?.aborted) return null;
    let out = tidy(answer, this.target);
    if (broken(out, text)) return text;
    out = left + out + right;
    this.#remember(key, out);
    return out;
  }

  #addHistory(speaker, text, translation) {
    const last = this.history.at(-1);
    if (last && last.speaker === speaker && sameLine(last.text, text)) return;
    if (last && last.speaker === speaker && text.length > last.text.length && text.startsWith(last.text)) this.history.pop(); // the rest of a line that paused halfway
    this.history.push({ speaker, text, translation });
    // Starting over costs one longer reading, so it happens rarely and drops a lot at once.
    if (this.history.length > MAX_HISTORY || this.history.reduce((n, h) => n + tokens(h.text) + tokens(h.translation) + 8, 0) > MAX_TOKENS) {
      this.cast = null;
      this.#people();
      this.history = this.history.slice(-KEEP_HISTORY);
      this.prepare();
    }
  }
}
