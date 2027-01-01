// A text sentence by sentence. In some games a new sentence joins those that stand there already, or pushes the oldest one out:
// subtitles on top of each other, messages of a battle, novels that fill a whole page. What stays keeps its translation.
import { goesOn, isCjk, joinText, sameLine, SENTENCE, union } from './layout.js';

/** The end of a sentence, with the signs that close a quotation behind it. */
const END = /([.!?…。！？؟।]+)["'”’»」』)\]]*(\s+|(?=[\u3040-\u30ff\u3400-\u9fff「『（【]))/gu;
/** "Mr. Smith", "J. R. Smith": the full stop belongs to the word. */
const SHORTENED = /(?:^|[^\p{L}])(?:\p{Lu}|Mr|Mrs|Ms|Dr|St|Sr|Jr|Prof|Capt|Cpt|Lt|Col|Gen|Sgt|Maj|Hr|Fr|Mme|Mlle|Nr|No|vs|ca|bzw|г|ул|им)\.$/u;
const LETTER = /[\p{L}\p{N}]/gu, bare = (text) => (text.match(LETTER) ?? []).join('');
export const letters = (text) => text.match(LETTER)?.length ?? 0;

// Words behind which a Japanese or Chinese sentence goes on, and how Korean ones end.
const JAPANESE_OPEN = /[てでにをはがものとへやばらし]$/u, CHINESE_OPEN = /[的地得和与與在把被从從向对對给給是为為以而且但或跟将將]$/u, KOREAN_END = /[다요까죠네군자라음임함됨]$/u;
/**
 * Many games write their messages without full stops. Could one end with this row, and the next row be another one? Where the game breaks its rows by hand,
 * a sentence often goes on although there was room left. In Japanese a word may even go on: 見 | つかったら
 */
export function mayEnd(row, next) {
  if (goesOn(row) || /^\P{L}*\p{Ll}/u.test(next)) return false;
  if (/\p{Script=Hangul}$/u.test(row)) return KOREAN_END.test(row);
  if (/[\u3040-\u30ff]/.test(row + next)) return !JAPANESE_OPEN.test(row) && !(/[\p{Script=Han}\p{Script=Katakana}ー]$/u.test(row) && /^\p{Script=Hiragana}/u.test(next));
  return !CHINESE_OPEN.test(row);
}

/**
 * The sentences of a text: { text, from, row }. One that goes on after dots or a quotation stays in one piece: "Well... maybe.", "'Stop!' she cried."
 * @param {Array<{ letters: number, begins: boolean }>} [rows]  the rows of the game. Where one begins anew on purpose, a sentence begins, even if the
 *   game writes no full stops; row tells so
 */
export function units(text, rows = []) {
  const cuts = new Map([[0, false]]), starts = new Set();
  let n = 0, last = 0, end = 0;
  for (const r of rows) { if (r.begins && n) starts.add(n); n += r.letters; }
  n = 0;
  if (starts.size) for (const { index, 0: { length } } of text.matchAll(LETTER)) {
    // Signs that close a sentence stand before the space, those that open one behind it.
    if (starts.has(n++)) { const gap = text.slice(end, index), space = gap.match(/\s+/), open = gap.search(/["'“‘„«「『(（\[【¿¡–—-]/u); cuts.set(space ? end + space.index + space[0].length : open < 0 ? index : end + open, true); }
    end = index + length;
  }
  for (const m of text.matchAll(END)) {
    const to = m.index + m[0].length, before = text.slice(last, m.index + m[1].length), next = text.slice(to).match(/^[\s"'“‘„«「『(（\[【¿¡–—-]*(.)/u)?.[1];
    if (!next || !bare(before) || /\p{Ll}/u.test(next)) continue;
    if (/^(?:\.{2,}|…+)$/.test(m[1]) && !/\p{Lu}/u.test(next)) continue; // no capitals, so nothing tells whether a new sentence begins
    if (m[1] === '.' && SHORTENED.test(before)) continue;
    if (!cuts.has(to)) cuts.set(to, false);
    last = to;
  }
  const list = [...cuts].sort((a, b) => a[0] - b[0]);
  return list.map(([from, row], i) => ({ text: text.slice(from, list[i + 1]?.[0]).trim(), from, row })).filter((u) => u.text);
}
export const sentences = (text) => units(text).map((u) => u.text);

/** Several of them as one text again, as the game wrote them. */
export const together = (list) => list.map((u) => u.text).reduce((a, b, i) => (list[i].row && !SENTENCE.test(a) ? `${a}\n${b}` : joinText(a, b)));

const asks = (s) => /[?？؟]["'”’»」』)\]]*$/.test(s);
/** The translation of each sentence, if the translated text has as many rows or sentences and the questions are in the same places. Otherwise null. */
export function paired(list, translation) {
  const rows = translation.split('\n'), fits = (out) => out.length === list.length && out.every((s, i) => asks(s) === asks(list[i]));
  return [rows, rows.flatMap(sentences)].find(fits) ?? null;
}

/**
 * What stood there before and still does? In the new list everything that has stayed is an entry of the old one, and what is new has only its text.
 * @param {Array<{ text: string, n: number }>} before  n: number of sentences in it
 * @param {Array<{ text: string, row?: boolean }>} now
 * @param {boolean} [exactly]  every letter has to be the same
 */
export function carryOver(before, now, exactly = false) {
  const list = [], joined = (i, n) => now.slice(i, i + n).map((u) => u.text).reduce(joinText, ''), same = (a, b) => bare(a) === bare(b) || (!exactly && sameLine(a, b));
  let k = 0;
  for (let i = 0; i < now.length;) {
    let hit = before.findIndex((p, j) => j >= k && i + p.n <= now.length && same(p.text, joined(i, p.n))), n = before[hit]?.n;
    // The rows at the top go one by one, so of the first entry only the end may be left. Its translation stays whole.
    if (hit < 0 && !list.length) for (n = now.length; n > 0 && hit < 0; n--) { const end = bare(joined(0, n)); if (end.length > (isCjk(end[0]) ? 3 : 7)) hit = before.findIndex((p) => bare(p.text).endsWith(end)); if (hit >= 0) break; }
    if (hit < 0) { const { text, row } = now[i++]; list.push({ text, row, n: 1 }); continue; }
    before[hit].row = now[i].row;
    list.push(before[hit]);
    k = hit + 1;
    i += n;
  }
  return list;
}

/** Many lines begin with "Yes." or "What?", so that alone does not show that the old text still stands there. */
export const telling = (text) => letters(text) > (/[\u3040-\u9fff]/.test(text) ? 3 : 4);

/**
 * Some of the sentences reported before stand at the top of what has just been read, and more is being typed below them. Returns the reading without the
 * new ones, or null if the first sentence is a new one.
 */
export function stillThere(before, found) {
  const now = units(found.text, found.rows), old = before.map(({ text }) => ({ text, n: 1 })), list = carryOver(old, now), k = list.findIndex((p) => !old.includes(p));
  if (k < 0) return found;
  if (!k || !found.rows) return null;
  const text = found.text.slice(0, now[k].from).trim();
  if (!telling(text)) return null;
  let n = letters(text);
  const rows = found.rows.filter((r) => { const there = n > 0; n -= r.letters; return there; });
  return { ...found, text, rows, box: rows.map(({ x, y, w, h }) => ({ x, y, w, h })).reduce(union) };
}

/** Two sentences of a translation behind each other, or below each other. In Chinese and Japanese there is no space between them, unless nothing else sets them apart. */
export function behind(a, b, target, row = false) {
  if (!a || !b) return a || b;
  return row ? `${a}\n${b}` : `${a}${/^(zh|ja)/.test(target) && !/[\p{L}\p{N}]$/u.test(a) ? '' : ' '}${b}`;
}
