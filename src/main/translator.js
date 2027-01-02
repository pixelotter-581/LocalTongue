// Turns lines of a game into the player's language: context, names, repeats, and one queue so that
// the newest line on screen never waits behind an old one.
import { EventEmitter } from 'node:events';
import { alreadyIn, script } from '../shared/languages.js';
import { sameLine, SENTENCE, similarity } from '../shared/layout.js';
import { isPlayer, menuWord, speakerWord } from '../shared/menu.js';
import { broken, calls, dialogueMessages, GENDERED, NARRATOR, readAnswer, signs, singlePrompt, tidy, unwrap } from '../shared/prompt.js';
import { behind, carryOver, paired, telling, together, units } from '../shared/sentences.js';

// Always the likeliest word. The model card suggests drawing lots (temperature 0.7), but on 2,100 lines from games in five directions that was a little worse
// (COMET-22 by 0.23, 95 % range 0.02 to 0.44; MetricX-24 by 0.05, 0.00 to 0.11).
const SAMPLING = { temperature: 0, repeat_penalty: 1.05 };
// After the conversation has been shortened, what is kept stands further down in the engine's memory than it should. With this it is moved up there, not read again.
// That needs the engine's option -ctk f16: with q8_0 llama.cpp b13368 writes nothing but "3333" afterwards.
const MOVE = { n_cache_reuse: 16 };
const OMIT_I = ['ja', 'ko', 'zh'];
const MAX_HISTORY = 14; // lines kept in the running conversation before it starts over...
const MAX_TOKENS = 1000; // ...or roughly this much text...
const KEEP_HISTORY = 4; // ...with this many
const LONGER = 6; // lines more, as long as the engine is still reading the new beginning...
const ROOM = 1500; // ...and both conversations together are no longer than this. The engine has room for 2,048 tokens, and single texts need some of it.
const BREATH = 60; // ms without a line before it does
/** The places in the engine's memory. Each keeps what was read there last, so nothing else may use those of the conversation, which changes between its two: see #shorten(). */
export const PLACES = { conversation: [0, 4], texts: [1, 2, 3] };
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
    this.turn = 0; // number of the newest text in the dialogue box
    [this.slot] = PLACES.conversation; // where it stands now
    this.busy = 0; // lines being translated
    this.reset();
    this.#clearBox();
  }

  /** Forget the conversation, for example when another game starts. */
  reset({ game = '', names = new Map(), terms = [] } = {}) {
    this.forget();
    this.self = '';
    this.words = new Map(); // words that may be names, as spelled in the dialogue
    this.untranslated = new Set(); // names the model has left in Latin letters
    this.study?.abort();
    this.stacks = false; // does this game let sentences move up in the box while others join them?
    this.game = game;
    this.names = names;
    this.terms = terms;
  }

  /** Start over at the next line. */
  forget() { Object.assign(this, { history: [], cast: null, next: null }); }

  /** Names or terms have been changed by hand: what was translated with the old ones does not come back from memory either. */
  corrected() { this.forget(); this.cache.clear(); this.#clearBox(); }

  #clearBox() { this.leave(); this.standing = { speaker: '', list: [] }; }

  /** Nobody waits any longer for the translation that is under way. */
  leave() {
    const { piece } = this;
    this.piece = null;
    if (!piece) return;
    piece.stop.abort();
    for (const p of piece.parts) p.of = null;
  }

  /** The text has gone from its place. Where a game only moves sentences up, most of them are back a moment later, so there the translation goes on. */
  away() { this.moved = true; if (!this.stacks) this.leave(); }

  /** These sentences stand in the box and have been translated already: { text, row, n, of, out }, see box(). */
  stands(speaker, list) { this.standing = { speaker: this.#spelled(speaker), list }; this.moved = false; }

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

  /** What the model reads for this line. next: in the conversation that is to take over, see #shorten(). */
  #script(line, next = null) {
    const people = next ? next.cast : this.#people(), { self } = next ?? this, history = next ? this.history.slice(next.from) : this.history;
    const label = (l) => (l.speaker || l.heard || !self || script(l.text) === 'latin' ? l : { ...l, speaker: self });
    const names = self ? new Map([...this.names, [self, { to: GENDERED.get(this.target) }]]) : this.names;
    return dialogueMessages({ target: this.target, history: history.map(label), names, people, terms: this.terms, game: this.game, ...label(line) });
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
      for await (const piece of this.engine.stream([{ role: 'user', content: singlePrompt(`${word}: Hello.`, this.target) }], { ...SAMPLING, max_tokens: 40, signal: stop.signal, slot: PLACES.texts[0] })) answer += piece;
      const { name } = readAnswer(answer, { speaker: word });
      if (stop.signal.aborted) return;
      this.untranslated.delete(word);
      if (!name || script(name) === 'latin') return;
      this.#learnName(word, name);
      const to = this.names.get(word).to;
      if (!this.history.some((h) => mentions(h.text, word))) return;
      // Only this word changes, so the engine has little to read again. The list at the top follows when the conversation starts over anyway: that takes two seconds, and a quick player's next line would have to wait.
      this.history = this.history.map((h) => ({ ...h, translation: h.translation.replaceAll(word, to) }));
      for (const p of this.standing.list) p.out = p.out?.replaceAll(word, to);
      await this.prepare();
    } catch { /* another time */ } finally { if (this.study === stop) this.study = null; }
  }

  /**
   * Let the engine read the instruction and the earlier lines while nobody is waiting, so that the next
   * line can start at once. A line that arrives meanwhile interrupts this; what has been read stays read.
   * If another conversation is to take over, it is that one's turn, and once it has been read it does.
   */
  async prepare() {
    this.preparing?.abort();
    const stop = this.preparing = new AbortController(), { next } = this;
    let read = false;
    try {
      if (next) await new Promise((r) => setTimeout(r, BREATH)); // if the next line is waiting already, the engine is not to begin with this
      if (stop.signal.aborted) return;
      const { messages } = this.#script({ text: '' }, next);
      for await (const _ of this.engine.stream(messages, { ...MOVE, max_tokens: 1, temperature: 0, signal: stop.signal, slot: (next ?? this).slot })) break;
      read = !stop.signal.aborted;
    } catch { /* the real request will report it */ } finally { if (this.preparing === stop) this.preparing = null; }
    if (read && next && next === this.next) this.#takeOver();
  }

  setTarget(target) {
    if (target !== this.target) { this.target = target; this.reset(); this.#clearBox(); }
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
   * What the dialogue box shows now. Sentences that stood there before keep their translation, and one that is under way is finished:
   * some games let a new sentence join the others, or push the oldest one out. onText receives the translation of everything that stands there.
   * rows: those of the game, see units(). Resolves to { text, speaker, name, ms }, or null if another text has come. Every translated piece is
   * reported as a 'line' of its own.
   */
  async box({ text, rows, speaker = '', corrects = false, onText }) {
    const turn = ++this.turn, started = performance.now(), before = this.standing;
    speaker = this.#spelled(speaker);
    const now = units(text, rows);
    let list = carryOver(before.speaker === speaker ? before.list : [], now, corrects), stayed = list.filter((p) => before.list.includes(p));
    if (this.moved && stayed.length < list.length && !telling(stayed.map((p) => p.text).join(' '))) { list = carryOver([], now); stayed = []; }
    if (corrects) {
      // What was translated in one piece is translated in one piece again if a letter in it was wrong.
      const wrong = new Set(before.list.filter((p) => !list.includes(p)).map((p) => p.of));
      list.forEach((p, i) => { if (wrong.has(p.of)) list[i] = { text: p.text, row: p.row, n: p.n }; });
    }
    this.standing = { speaker, list };
    // The same text once more, after a look at a menu for example, says nothing about how the game does it.
    if (this.moved && stayed.length && (stayed.length < list.length || list.length < before.list.length)) this.stacks = true;
    this.moved = false;
    if (this.piece && !list.some((p) => p.of === this.piece)) this.leave();
    const everything = () => {
      let all = '', running = null;
      for (const p of list) if (p.out !== undefined || (p.of && p.of !== running)) all = behind(all, p.out ?? (running = p.of).now, this.target, p.row);
      return all;
    };
    const show = () => { const all = turn === this.turn && everything(); if (all) onText?.(all, this.names.get(speaker)?.to || this.piece?.name || speaker); };
    if (stayed.length) show();
    for (let i; (i = list.findIndex((p) => p.out === undefined)) >= 0;) {
      if (!list[i].of) { const end = list[i].alone ? i + 1 : list.findIndex((p, j) => j > i && (p.out !== undefined || p.of || p.alone)); this.#start(list.slice(i, end < 0 ? undefined : end), { speaker, corrects }); }
      const piece = list[i].of;
      piece.show = show;
      if (!(await piece.done) || turn !== this.turn) return null;
    }
    return { text: everything(), speaker, name: this.names.get(speaker)?.to ?? speaker, same: list.every((p) => p.same), ms: performance.now() - started };
  }

  /** Translate these sentences in one go. */
  #start(parts, { speaker, corrects }) {
    const piece = this.piece = { parts, now: '', name: '', stop: new AbortController() }, original = together(parts);
    for (const p of parts) p.of = piece;
    piece.done = this.line({ text: original, speaker, corrects, signal: piece.stop.signal, onText: (now, name) => { Object.assign(piece, { now, name }); piece.show?.(); } }).then((got) => {
      if (!got) return false;
      const alone = () => { for (const p of parts) Object.assign(p, { of: null, alone: true }); return true; };
      if (got.lost) return alone();
      const each = paired(parts.map((p) => p.text), got.text), { list } = this.standing, here = list.filter((p) => p.of === piece);
      if (!got.same && !parts[0].listed) this.emit('line', { original, corrects, ...got });
      if (each) { parts.forEach((p, i) => Object.assign(p, { out: each[i], same: got.same })); return true; }
      // Nothing tells which part of the translation belongs to which sentence, so from now on they are one. Unless some have gone meanwhile.
      if (here.length < parts.length) { for (const p of parts) p.listed = true; return alone(); }
      list.splice(list.indexOf(here[0]), here.length, { text: original, row: here[0].row, n: parts.length, of: piece, out: got.text, same: got.same });
      return true;
    }).finally(() => { if (this.piece === piece) this.piece = null; });
    // After a failure the next text that contains them tries again.
    piece.done.catch(() => { for (const p of parts) p.of = null; });
  }

  /**
   * Translate one line of dialogue. onText receives the growing translation. With corrects, the text is a better
   * reading of the line before and takes its place in the conversation. Without said, the line does not become part of it.
   * heard: it was spoken, so nobody knows by whom; in a text without a name it is the main character.
   * Resolves to { text, speaker, name, cached, ms }, or null if it was cancelled, or { lost: true } if of several messages below each other fewer have come back.
   */
  async line(line) {
    this.busy++;
    try { return await this.#line(line); } finally { if (!--this.busy && this.next) this.prepare(); }
  }

  async #line({ text, speaker = '', corrects = false, said = true, heard = false, signal, onText }) {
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
    const firstName = speaker && !prefix, rows = text.includes('\n');
    let answer = '';
    const shown = () => readAnswer(answer, { speaker: firstName ? speaker : '', to, prefix });
    try {
      for await (const piece of this.engine.stream(messages, { ...SAMPLING, ...MOVE, max_tokens: Math.min(400, 48 + text.length * 2), signal, slot: this.slot })) {
        answer += piece;
        const now = shown();
        if (now.text) onText?.(left + tidy(now.text, this.target, rows), this.names.get(speaker)?.to || now.name || speaker);
      }
    } catch (e) {
      if (signal?.aborted) return null;
      throw e;
    }
    if (signal?.aborted) return null;
    let { text: out, name } = shown();
    out = tidy(out, this.target, rows);
    if (rows && !SENTENCE.test(text) && out.split('\n').length < text.split('\n').length) return { lost: true };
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
  async single(text, { signal, slot = PLACES.texts[0], menu = false, source = this.source } = {}) {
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
    const lines = this.history.length, size = this.history.reduce((n, h) => n + tokens(h.text) + tokens(h.translation) + 8, 0);
    if (!this.next && lines <= MAX_HISTORY && size <= MAX_TOKENS) return;
    if (!this.next) this.#shorten();
    if (this.next && (lines > MAX_HISTORY + LONGER || this.#length() + this.#length(this.next) > ROOM)) this.#takeOver(); // nobody pauses, or there is no room for both: then the next line has to wait for once
    if (!this.next) this.prepare();
  }

  /** Roughly how much the engine has to keep for the conversation, or for the one that is to take over. */
  #length(next) { return this.#script({ text: '' }, next).messages.reduce((n, m) => n + tokens(m.content) + 4, 0); }

  /**
   * The conversation has become long and goes on with its last lines. The engine only forgets the others if the list at the top stays as it is, so another
   * order alone is no reason to change it. With somebody new on the list it has to read the list and all that is kept once more, which takes a weak laptop up to
   * ten seconds. It does that in another place, while nobody waits, and until then the old conversation goes on. (Listing new people only after a longer pause
   * was tried as well: in a scene of 36 lines full of names the model then left 12 more of them in Latin letters.)
   */
  #shorten() {
    const { cast, self } = this, from = this.history.length - KEEP_HISTORY, isIn = (list) => (p) => list?.some((q) => ['name', 'to', 'gender'].every((key) => q[key] === p[key]));
    this.cast = null;
    const people = this.#people();
    if (people.every(isIn(cast))) Object.assign(this, { cast, history: this.history.slice(from) });
    else {
      // Those who are listed already stay where they are, and new ones come last: what stands before them need not be read again.
      this.next = { cast: [...(cast ?? []).filter(isIn(people)), ...people.filter((p) => !isIn(cast)(p))], self: this.self, from, slot: PLACES.conversation.find((s) => s !== this.slot) };
      Object.assign(this, { cast, self });
    }
  }

  #takeOver() {
    const { slot } = this, { from, ...next } = this.next, { messages } = this.#script({ text: '' }, { cast: this.#people(), self: this.self, from: Infinity });
    Object.assign(this, next, { history: this.history.slice(from), next: null });
    // Of the old conversation only the beginning stays, for the one after the next. When the engine runs out of space, it empties the first place it finds, and that may be the new one.
    (async () => { try { for await (const _ of this.engine.stream(messages, { max_tokens: 1, temperature: 0, slot })) break; } catch { /* then it is emptied when space is needed */ } })();
  }
}
