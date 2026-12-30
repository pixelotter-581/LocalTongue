// Turns lines of a game into the player's language: context, names, repeats, and one queue so that
// the newest line on screen never waits behind an old one.
import { EventEmitter } from 'node:events';
import { alreadyIn, script } from '../shared/languages.js';
import { sameLine, similarity } from '../shared/layout.js';
import { isPlayer, menuWord, speakerWord } from '../shared/menu.js';
import { broken, calls, dialogueMessages, GENDERED, NARRATOR, readAnswer, signs, singlePrompt, tidy, unwrap } from '../shared/prompt.js';

// Always the likeliest word. The model card suggests drawing lots (temperature 0.7), but on 2,100 lines from games in five directions that was a little worse
// (COMET-22 by 0.23, 95 % range 0.02 to 0.44; MetricX-24 by 0.05, 0.00 to 0.11).
const SAMPLING = { temperature: 0, repeat_penalty: 1.05 };
const OMIT_I = ['ja', 'ko', 'zh'];
const MAX_HISTORY = 14; // lines kept in the running conversation before it starts over...
const MAX_TOKENS = 1000; // ...or roughly this much text...
const KEEP_HISTORY = 4; // ...with this many
const CAST = 12; // people listed at the top of the conversation
const OTHER_LETTERS = new Set(['zh', 'zh-TW', 'ja', 'ko', 'ru', 'uk', 'ar', 'th']); // languages that write foreign names in their own letters

/** Rough length of a text for the model: a token per character in Chinese, Japanese and Korean, one per 3.5 elsewhere. */
const tokens = (s) => { const wide = s.match(/[\u1100-\u11ff\u3040-\u9fff\uac00-\ud7af\uff00-\uffef]/g)?.length ?? 0; return wide + (s.length - wide) / 3.5; };

const SMALL = 'ァィゥェォッャュョヮ', LARGE = 'アイウエオツヤユヨワ';
/** What two spellings have in common that text recognition easily confuses: accents, small kana, l and I and 1, O and 0. */
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[ァィゥェォッャュョヮ]/g, (c) => LARGE[SMALL.indexOf(c)]).replace(/[1l|]/g, 'I').replace(/0/g, 'O').toLowerCase();

/** Is this name or term in the text? "Ash" is not in "Ashes", but Chinese and Japanese have no spaces to go by. */
export function mentions(text, name) {
  for (let i = text.indexOf(name); name && i >= 0; i = text.indexOf(name, i + 1)) {
    const inWord = (a, b) => /[\p{L}\p{M}\p{N}]/u.test(a) && /[\p{L}\p{M}\p{N}]/u.test(b) && ![a, b].some((c) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u.test(c));
    if (!inWord(text[i - 1] ?? ' ', name[0]) && !inWord(name.at(-1), text[i + name.length] ?? ' ')) return true;
  }
  return false;
}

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
    this.self = '';
    this.words = new Map(); // words that may be names, as spelled in the dialogue
    this.untranslated = new Set(); // names the model has left in Latin letters
    this.study?.abort();
    this.game = game;
    this.names = names;
    this.terms = terms;
  }

  /** Start over at the next line. */
  forget() { this.history = []; this.cast = null; }

  /** Names or terms have been changed by hand: what was translated with the old ones does not come back from memory either. */
  corrected() { this.forget(); this.cache.clear(); }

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
      const lately = (name) => this.history.findLastIndex((h) => h.speaker === name || mentions(h.text, name));
      const you = this.#you(), main = !you ? [] : [{ name: `I (${NARRATOR})`, gender: you }, ...[...this.names].filter(([name]) => isPlayer(name, this.source)).map(([name, v]) => ({ name, to: v.to, gender: you }))];
      const others = [...this.names].filter(([name, v]) => name && (v.to || v.gender) && !this.#nameless(name)).map(([name, v]) => ({ name, ...v }))
        .map((p) => ({ ...p, seen: lately(p.name) })).sort((a, b) => b.seen - a.seen).slice(0, CAST);
      this.cast = [...main, ...others];
      // These languages leave "I" out nearly everywhere, so there the line itself has to say who speaks. But only in games that show names: elsewhere anybody may have said it.
      this.self = you && OMIT_I.includes(this.source) && [...this.names.keys()].some(Boolean) ? `${NARRATOR} (${you === 'f' ? 'a woman' : 'a man'})` : '';
    }
    return this.cast;
  }

  /**
   * Is the player's own character a woman or a man? The player says so once for each game; it is kept under the empty
   * name, because this character often speaks without one. Asked only where "I was tired" depends on it.
   */
  #you() { return GENDERED.has(this.target) ? this.names.get('')?.gender || [...this.names].find(([n, v]) => v.gender && isPlayer(n, this.source))?.[1].gender : undefined; }

  /** "Me" and "You" stand in front of their lines, but are nobody's name in what the others say. */
  #nameless(name) { return Boolean(speakerWord(name, this.target, this.source)); }

  /**
   * Who is spoken to? Whoever is called by name, otherwise the last of the others who said something. In the scenes of
   * Battle for Wesnoth that is right for 94 lines of 100. Without it the model takes everybody for a man, or everybody for a woman.
   */
  #listener(speaker, text) {
    if (!GENDERED.has(this.target) || !speaker) return '';
    const called = [...this.names.keys()].find((n) => n && n !== speaker && calls(text, n));
    if (called) return called;
    const other = this.history.slice(-6).findLast((h) => h.speaker !== speaker && (h.speaker || (!h.heard && this.#you())));
    return other ? other.speaker || NARRATOR : '';
  }

  #script(line) {
    const people = this.#people(), { self } = this, label = (l) => (l.speaker || l.heard || !self || script(l.text) === 'latin' ? l : { ...l, speaker: self });
    const names = self ? new Map([...this.names, [self, { to: GENDERED.get(this.target) }]]) : this.names;
    return dialogueMessages({ target: this.target, history: this.history.map(label), names, people, terms: this.terms, game: this.game, ...label(line) });
  }

  /** "Give it to Wren." - "把它交给Wren。" Somebody who is only talked about keeps the Latin letters in the middle of a Chinese sentence. */
  #noteUntranslated(text, out) {
    if (!OTHER_LETTERS.has(this.target)) return;
    for (const [word] of text.matchAll(/(?<!\p{L})\p{Lu}(?=\p{L}*\p{Ll})\p{L}{2,}/gu)) if (mentions(out, word) && !this.names.get(word)?.to && !this.#nameless(word)) this.untranslated.add(word);
  }

  /** So such a name is translated once on its own, while nobody is waiting, and the conversation goes on with it. */
  async learnMentioned() {
    const [word] = this.untranslated;
    if (!word || this.study) return;
    const stop = this.study = new AbortController();
    try {
      let answer = '';
      for await (const piece of this.engine.stream([{ role: 'user', content: singlePrompt(`${word}: Hello.`, this.target) }], { ...SAMPLING, max_tokens: 40, signal: stop.signal, slot: 1 })) answer += piece;
      const { name } = readAnswer(answer, { speaker: word });
      if (stop.signal.aborted) return;
      this.untranslated.delete(word);
      if (!name || script(name) === 'latin') return;
      this.#learnName(word, name);
      const to = this.names.get(word).to;
      if (!this.history.some((h) => mentions(h.text, word))) return;
      // Only this word changes, so the engine has little to read again. The list at the top follows when the conversation starts over anyway: that takes two seconds, and a quick player's next line would have to wait.
      this.history = this.history.map((h) => ({ ...h, translation: h.translation.replaceAll(word, to) }));
      await this.prepare();
    } catch { /* another time */ } finally { if (this.study === stop) this.study = null; }
  }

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
   * reading of the line before and takes its place in the conversation. Without said, the line does not become part of it.
   * heard: it was spoken, so nobody knows by whom; in a text without a name it is the main character.
   * Resolves to { text, speaker, name, cached, ms }, or null if it was cancelled.
   */
  async line({ text, speaker = '', corrects = false, said = true, heard = false, signal, onText }) {
    const started = performance.now();
    const whole = text, bare = unwrap(text), [left, right] = signs(bare, this.target);
    text = bare.text;
    if (corrects && this.history.length && similarity(this.history.at(-1).text, text) > 0.6) this.history.pop();
    this.preparing?.abort();
    this.study?.abort();
    speaker = this.#spelled(speaker);
    this.#noteWords(text);
    if (alreadyIn(text, this.target, this.source)) return { text: whole, speaker, name: speaker, same: true, ms: 0 };
    this.#learnName(speaker, speakerWord(speaker, this.target, this.source));
    const to = this.#listener(speaker, text), key = this.#key(heard ? 'heard' : 'line', `${speaker}>${to}`, text);
    const hit = this.cache.get(key);
    if (hit && (!speaker || this.names.get(speaker)?.to)) { // the name has to be known as well
      this.#remember(key, hit);
      if (said) this.#addHistory({ speaker, to, text, translation: hit, heard });
      return { text: left + hit + right, speaker, name: this.names.get(speaker)?.to ?? speaker, cached: true, ms: performance.now() - started };
    }
    const { messages, prefix } = this.#script({ text, speaker, to, heard });
    const firstName = speaker && !prefix;
    let answer = '';
    const shown = () => readAnswer(answer, { speaker: firstName ? speaker : '', to, prefix });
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
    this.#noteUntranslated(text, out);
    if (said) this.#addHistory({ speaker, to, text, translation: out, heard });
    return { text: left + out + right, speaker, name: this.names.get(speaker)?.to ?? speaker, ms: performance.now() - started };
  }

  /** An answer that the player may choose: translated in the light of the conversation, but nobody has said it yet. */
  async answer(text, { signal } = {}) {
    const word = !this.terms.some(([a]) => a === text) && menuWord(text, this.target, this.source);
    return word || ((await this.line({ text, said: false, signal }))?.text ?? null);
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
    const terms = [...this.terms, ...[...this.names].filter(([n, v]) => v.to && v.to !== n && !this.#nameless(n)).map(([n, v]) => [n, v.to])].filter(([n]) => mentions(text, n));
    let answer = '';
    try {
      const messages = [{ role: 'user', content: singlePrompt(bare.text, this.target, terms) }];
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

  #addHistory(line) {
    const last = this.history.at(-1), { speaker, text } = line;
    if (last && last.speaker === speaker && sameLine(last.text, text)) return;
    if (last && last.speaker === speaker && text.length > last.text.length && text.startsWith(last.text)) this.history.pop(); // the rest of a line that paused halfway
    this.history.push(line);
    // Starting over costs one longer reading, so it happens rarely and drops a lot at once.
    if (this.history.length > MAX_HISTORY || this.history.reduce((n, h) => n + tokens(h.text) + tokens(h.translation) + 8, 0) > MAX_TOKENS) {
      this.cast = null;
      this.#people();
      this.history = this.history.slice(-KEEP_HISTORY);
      this.prepare();
    }
  }
}
