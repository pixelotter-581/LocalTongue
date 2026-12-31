// Answers to choose from inside the framed dialogue: "Yes" and "No", or a numbered list below what has just been said.
//
// They must not be run together like the rows of a sentence, and each has to stay in its place, or nobody could tell which
// one the game's arrow points at. But dialogue is broken into rows by hand as well, so short rows alone prove nothing.
// Something has to show that there is a choice: the rows are numbered; an arrow or a small picture stands in front of one
// of them; one has another colour or a bar behind it; or the same rows were there a moment ago, and another one stood out.
import { colorDistance, firstWord, goesOn, isCjk, joinText, mergeRows, PARTICLE, present, SENTENCE, similarity, splitSpeaker, withoutSigns } from './layout.js';
import { share } from './image.js';
import { isMenuWord } from './menu.js';
import { sentences } from './sentences.js';

const ARROW = /^[►▶▷▸❯❱→☞>]+\s*(?=[^\s>])/u;
const NUMBER = /^(?:[(（[［]\s?([\d０-９]{1,2})\s?[)）\]］]|([\d０-９]{1,2})\s?[.．:：)）、]|([\d０-９]{1,2})\s[-–—](?=\s))\s*(?=\S)/u;
const ASKS = /[?？:：]["'”’»」』)\]]*$/u;
const LOWER = /^\P{L}*\p{Ll}/u, UPPER = /^\P{L}*\p{Lu}/u; // how a row begins: like the rest of a sentence, or like a new one

/** Short and without a full stop, like a name or an entry of a menu. */
const brief = (text) => !SENTENCE.test(text) && !/[,;，、]/.test(text) && text.split(/\s+/).length <= 4 && [...text].length <= (isCjk(text[0] ?? '') ? 10 : 24);
/** Can the grounds behind these texts be compared? Below a row with a bar behind it, the ground seems a little uneven, because the bar reaches into it. */
const even = (colors) => colors.every((c) => c?.calm || c?.spread < (colors.some((o) => o?.tight) ? 45 : 12));
/** Letters in clearly another colour, or another even ground behind them. */
const unlike = (a, b) => colorDistance(a?.fg, b?.fg) > 60 || (even([a, b]) && colorDistance(a.bg, b.bg) > 35);
/** How far a pixel has to be from the colour of the ground to belong to a pointer. What shines through a dark box is fainter than the letters, a pointer is not. */
const clear = ({ fg, bg }) => Math.max(48, 0.35 * colorDistance(fg, bg));
const holds = (b, r) => { const x = r.x + r.w / 2, y = r.y + r.h / 2; return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; };
const numberOf = (r) => { const m = r.text.match(NUMBER); return m ? Number((m[1] ?? m[2] ?? m[3]).normalize('NFKC')) : NaN; };
const middle = (r) => r.y + r.h / 2;
const level = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.6 * Math.min(a.h, b.h);
const bare = (r) => r.text.replace(ARROW, '').replace(NUMBER, '');
/** The texts alone, to tell whether they are the same as before. */
const letters = (r) => r.text.replace(/[^\p{L}\p{N}]/gu, '');
const said = (rows) => rows.map(letters).join('|');

const length = (r) => [...bare(r)].length, cjk = (r) => isCjk(bare(r).match(/\p{L}/u)?.[0] ?? '');
const brisk = (r) => length(r) < (cjk(r) || /\p{Script=Hangul}/u.test(r.text) ? 8 : 24);
const NAME = /^(?:\p{Lu}[\p{L}\p{M}'’-]+[\s.!?]*){2,3}$/u;
/**
 * Does row a end like a sentence that goes on in row b? list: each row could be a whole answer, so a short one may end with a particle or a small word.
 * But not a long one, nor "I came to speak with" above "Elder Rowan".
 */
const leads = (a, b, list) => goesOn(a.text, list && brisk(a) && !(NAME.test(bare(b)) && /\s\p{Ll}/u.test(bare(a))));
/** Do the words show that the sentence goes on from row a to row b, however much room was left? "Only the brave / Captain Harkon / can help you now." end: how the text ends; list: as in flows() */
const continues = (a, b, end, list) => leads(a, b, list) || (!SENTENCE.test(a.text) && UPPER.test(bare(a)) && /^\p{Ll}/u.test(bare(b)) && SENTENCE.test(end));

/**
 * Could these rows be answers as they stand, each complete by itself? Then "是的", "北へ" and "Komm mit" do not show that a sentence goes on.
 * They stand below a question or are very short, they all begin alike, and they end alike.
 */
function complete(rows) {
  const asked = rows.findIndex((r, i) => i < rows.length - 1 && ASKS.test(r.text)), below = rows.slice(asked + 1), stops = below.filter((r) => /[.!…。！]["'”’»」』)\]]*$/u.test(r.text)).length, small = below.filter((r) => /^\p{Ll}/u.test(bare(r))).length;
  return below.length > 1 && (asked >= 0 || below.every((r) => cjk(r) && length(r) < 5)) && [0, below.length].includes(small) && [0, below.length].includes(stops);
}

/** "是的", "没有的": a whole answer, not a word in front of a noun. */
const SO = /^\P{L}*[不没当]?(?:是|好|对|有|会|行|真|能|要|可以|没有|当然|愿意)的$/u;
/** Rows broken by hand at the end of a phrase: "你听说了吗？ / 村长的 / 女儿不见了". One ends with a particle, the last one does not, and they are not all as short as "北へ". */
function phrases(rows) {
  const below = rows.slice(rows.findIndex((r, i) => i < rows.length - 1 && ASKS.test(r.text)) + 1), open = below.map((r) => PARTICLE.test(r.text) && !SO.test(bare(r)));
  return open.includes(true) && !open.at(-1) && !below.every((r) => cjk(r) && length(r) < 5);
}

/**
 * Does the text of one row go on in the next? Only if the sentence is open and there was no room left for the next word.
 * edge: how far to the right the text may reach; list: each row could be a whole answer; small: the answers themselves begin with small letters; sure: that there are answers is certain already
 */
function flows(last, r, edge, list, small, sure) {
  const h = Math.min(last.h, r.h), gap = r.y - last.y - last.h;
  if (level(last, r) || gap > 1.1 * h || gap < -0.5 * h) return false;
  if (leads(last, r, list)) return true;
  if (SENTENCE.test(last.text)) return false;
  const free = edge - last.x - last.w, need = firstWord(r);
  if (LOWER.test(r.text) && !small) return free < 2.5 * need + 2 * h;
  if (free > (sure && UPPER.test(r.text) ? need : 1.2 * need + 0.3 * h)) return false;
  const words = bare(last);
  return isCjk(words[0] ?? '') ? [...words].length > 8 : words.length >= 24 || words.split(' ').length > 3;
}

/**
 * An arrow in front of a row is easily read as a letter, ▶ as D for instance. Such a lone sign stands in front of one row only,
 * and the row above or below begins where the text after it begins. Returns { sign, row }.
 */
export function loneSign(lines) {
  const first = (l) => !lines.some((o) => o !== l && level(o, l) && o.x < l.x), found = [];
  for (const sign of lines) {
    if ([...sign.text.trim()].length !== 1 || !first(sign)) continue;
    const [row] = lines.filter((o) => o !== sign && level(o, sign)).sort((a, b) => a.x - b.x), gap = row && row.x - sign.x - sign.w;
    if (!row || gap < 0.1 * row.h || gap > 1.6 * row.h) continue;
    if (lines.some((o) => !level(o, row) && first(o) && Math.abs(middle(o) - middle(row)) < 2.2 * row.h && Math.abs(o.x - row.x) < 0.3 * row.h)) found.push({ sign, row });
  }
  return found.length === 1 ? found[0] : null;
}

/** How much stands out from the ground in every column of the picture from x0 to x1, at the height of this row, and how high it stands there on average. */
function columns({ data, width, height }, { y, h, color: { bg } }, x0, x1) {
  const n = new Uint16Array(Math.max(0, x1 - x0)), at = new Float64Array(n.length);
  for (let j = Math.max(0, Math.round(y + 0.08 * h)); j < Math.min(height, Math.round(y + 0.92 * h)); j++) for (let x = 0, i = (j * width + x0) * 4; x < n.length; x++, i += 4) {
    if (Math.abs(data[i] - bg[0]) > 48 || Math.abs(data[i + 1] - bg[1]) > 48 || Math.abs(data[i + 2] - bg[2]) > 48) { n[x]++; at[x] += (j - y) / h; }
  }
  return { n, at };
}

/**
 * A frame drawn by hand takes in a little of what lies around the box: some of the scene, then the border. Where does the inside begin, for each of the rows?
 * list: how much stands out in every column from the left edge of the picture, row by row
 */
function insides({ data, width }, list, rows) {
  const down = [...rows].sort((a, b) => a.y - b.y);
  // A border runs on between the rows. A small line in front of each answer does not.
  const runsOn = (x) => down.every((r, k) => {
    const from = Math.round(r.y + r.h), to = k + 1 < down.length ? Math.round(down[k + 1].y) : from;
    let n = 0;
    for (let y = from; y < to; y++) { const i = (y * width + x) * 4; if ([0, 1, 2].some((c) => Math.abs(data[i + c] - r.color.bg[c]) > 48)) n++; }
    return n >= 0.6 * (to - from);
  });
  let border = -1;
  if (rows.length > 1) for (let x = 0; x < Math.min(...list.map((n) => n.length)); x++) if (list.every((n, k) => n[x] > 0.6 * rows[k].h) && runsOn(x)) border = x;
  return list.map((n) => { let x = border + 1; while (x < n.length && n[x]) x++; return x; });
}

/**
 * A pointer that stands close to the text is found as a part of its row. That row then begins further to the left than the one above or below it, and
 * just before the place where those begin there is a gap in the picture. Returns such rows, each with the place x where its text may really begin.
 * A bracket such as 「 stands in the right half of its place, so a row that opens with one says nothing about where the others begin.
 */
export function earlyRows(image, lines) {
  const first = lines.filter((l) => l.color?.bg && !lines.some((o) => o !== l && level(o, l) && o.x < l.x)), found = [];
  const start = (l) => { const x0 = Math.max(0, Math.round(l.x - 0.3 * l.h)), at = columns(image, l, x0, Math.min(image.width, Math.round(l.x + 0.6 * l.h))).n.findIndex((v) => v > 0); return at < 0 ? l.x : x0 + at; };
  for (const row of first) {
    const { h } = row, edges = first.filter((o) => o !== row && !/^[「『（〈《【〔［]/u.test(o.text) && Math.abs(middle(o) - middle(row)) < 2.2 * h && o.x > row.x + 0.2 * h && o.x < row.x + 2 * h).map(start);
    if (!edges.length) continue;
    const x0 = Math.max(0, Math.round(row.x - 0.35 * h)), { n, at } = columns(image, row, x0, Math.min(image.width, Math.round(Math.max(...edges) + 0.3 * h))), gap = Math.max(2, Math.round(0.06 * h));
    let best = null;
    for (const e of edges) for (let x = Math.max(gap, Math.round(e - 0.22 * h) - x0); x < Math.min(n.length, e + 0.22 * h - x0); x++) {
      if (!n[x] || n.subarray(x - gap, x).some((v) => v)) continue;
      const off = Math.abs(x0 + x - e), from = n.findIndex((v) => v > 0), ink = n.subarray(0, x).reduce((a, v) => a + v, 0);
      // Quotation marks stand high or low in the row, a pointer in the middle.
      const height = at.subarray(0, x).reduce((a, v) => a + v, 0) / ink;
      if (ink < 0.008 * h * h || x - from > 2 * h || height < 0.33 || height > 0.72 || (best && off >= best.off)) continue;
      best = { row, x: x0 + x - gap / 2, off };
    }
    if (best) found.push(best);
  }
  return found;
}

/**
 * Was it a pointer that stood in front of the text? whole: the row as it was read first, rest: read without its beginning.
 * Then the first reading has left it out or shows a sign there, but no letters. 'aimed' if it was read as an arrow. What begins with a quotation mark or an asterisk is speech.
 * points: the sign has the shape of an arrow, so it was not a quotation mark, even if it was read as one
 */
export function wasPointer(whole, rest, points = false) {
  const a = [...whole.trim()], b = rest.trim();
  if (!b) return false;
  let n = 0, like = -1;
  for (let i = 0; i < Math.min(4, a.length); i++) { const s = similarity(a.slice(i).join('').trim(), b); if (s > like + 0.001) { like = s; n = i; } }
  const sign = a.slice(0, n).join('');
  if (like > 0.85 && points && /^["“”'‘’]+\s*$/.test(sign)) return 'aimed';
  return like > 0.85 && !/[\p{L}\p{N}"“„‟«‹‘‚「『《〈【（([{*＊※]/u.test(sign) && (/[►▶▷▸❯❱→☞>»›]/u.test(sign) ? 'aimed' : true);
}

/**
 * Does the sign in front of this row point at it? An arrow, a triangle or a hand is higher on one side than on the other.
 * Bullets, asterisks and the ornaments beside a name look the same on both sides, and so do hearts and diamonds.
 */
export function aims({ data, width, height }, row) {
  const { h, color: { bg } } = row, x0 = Math.max(0, Math.round(row.x - 2.4 * h)), high = [], least = clear(row.color);
  let apart = false;
  for (let x = Math.round(row.x) - 1; x >= x0; x--) {
    let top = -1, bottom = -1;
    for (let y = Math.max(0, Math.round(row.y + 0.08 * h)), end = Math.min(height, Math.round(row.y + 0.92 * h)); y < end; y++) {
      const i = (y * width + x) * 4;
      if (Math.abs(data[i] - bg[0]) > least || Math.abs(data[i + 1] - bg[1]) > least || Math.abs(data[i + 2] - bg[2]) > least) { if (top < 0) top = y; bottom = y; }
    }
    // The sign ends where nothing more comes for a while. Further out there may be the edge of the box.
    if (top < 0) { apart = true; if (high.length && high.slice(-Math.ceil(0.25 * h)).every((v) => !v)) break; if (high.length) high.push(0); } else if (apart) high.push(bottom - top + 1); // until then it is still the first letter
    if (high.length > 1.8 * h) return false;
  }
  while (high.length && !high.at(-1)) high.pop();
  if (Math.max(0, ...high) < 0.28 * h) return false; // too small to tell
  const part = Math.max(1, Math.round(0.4 * high.length)), mean = (list) => list.reduce((a, v) => a + v, 0) / list.length, sides = mean(high.slice(0, part)) / mean(high.slice(-part));
  return sides > 1.5 || sides < 0.67;
}

/** Does the sign stand in front of this row only? Where others have one as well, they are bullets. rows: the first text of every row */
export function alone(image, row, rows) {
  // What stands close to the text, without the edge of the box, which runs on above and below the row.
  const firsts = [row, ...rows.filter((o) => o !== row && !level(o, row))], all = firsts.map((r) => columns(image, r, 0, Math.max(0, Math.round(r.x))).n), inner = insides(image, all, firsts);
  const sign = (r) => { const k = firsts.indexOf(r), from = Math.max(inner[k], Math.round(r.x - 1.7 * r.h)), full = 0.8 * r.h; return all[k].reduce((sum, v, x) => (x >= from && v < full ? sum + v : sum), 0) / (r.h * r.h); };
  const own = sign(row);
  // A question may begin further to the left. If a sign was read there, it has one, too.
  return rows.every((o) => o === row || level(o, row) || (o.x < row.x - 0.45 * row.h ? !/^[^\p{L}\p{N}\s"'“”„«»‘’‚「」『』(（\[【<《¿¡.…。、-]\s*\S/u.test(o.text) : sign(o) < Math.max(0.012, 0.25 * own)));
}

/**
 * The rows of text in a picture of this width. The little arrow in the corner that asks for a key is sometimes read as a letter or a number,
 * and so is a light in the scene, which is much smaller than the letters of the text.
 */
function rowsOf(lines, width) {
  const heights = lines.filter((l) => [...l.text].length > 1).map((l) => l.h).sort((a, b) => a - b), usual = heights[heights.length >> 1] ?? 0;
  const merged = mergeRows(withoutSigns(lines.filter((l) => Math.max(l.w, l.h) > 0.35 * usual), { screen: true }), 1.6, true), beside = [];
  // Entries beside each other are read from left to right, though "Accept" reaches further down than "Decline" and is found a little higher or lower.
  for (const r of merged) if (beside.length && level(beside.at(-1)[0], r)) beside.at(-1).push(r); else beside.push([r]);
  const rows = beside.flatMap((b) => (b.every((r) => brief(r.text)) ? b.sort((p, q) => p.x - q.x) : b)), last = rows.at(-1), others = rows.slice(0, -1);
  const sign = width && last && [...last.text].length <= 2 && last.x > 0.6 * width && others.every((o) => o.x + 0.5 * o.w < last.x && !level(o, last));
  return sign ? others : rows;
}

/** The rows that all look different from all others, while those look alike among themselves. They have to stand together. */
function odd(rows) {
  for (const r of rows) {
    const rest = rows.filter((o) => unlike(o.color, r.color)), own = rows.filter((o) => !rest.includes(o)), at = rows.indexOf(own[0]);
    if (rest.length && own.length <= rest.length && own.every((o, i) => rows[at + i] === o) && own.every((o) => rest.every((q) => unlike(o.color, q.color))) && rest.every((o) => !unlike(o.color, rest[0].color))) return own;
  }
  return null;
}

/** Where the arrow stands, the others are indented by its width. "> You found a key." with the next row right below is no choice. */
function arrowRow(rows) {
  const marked = rows.filter((r) => ARROW.test(r.text)), [a] = marked, others = rows.filter((r) => r !== a);
  if (marked.length !== 1) return null;
  return others.every((o) => o.x > a.x + 0.35 * a.h) || (a.text[0] !== '>' && others.some((o) => Math.abs(o.x - a.x) > 0.35 * a.h)) ? a : null;
}

/** Has the whole row this look, from the first letter to the last? In the middle of a sentence it is mostly some words of a row that are coloured. */
function throughout(image, r) {
  if (!image?.data?.length || !r.color?.bg) return false;
  const w = Math.min(r.w / 2, 1.5 * r.h);
  return [r.color.fg, r.color.bg].every((c) => { const all = share(image, r, c); return all > 0 && [r.x, r.x + r.w - w].every((x) => share(image, { ...r, x, w }, c) > 0.4 * all); });
}

/** Which of these rows has something in front of it that the others do not have: a hand, a heart, an arrow that was not read as a letter? */
export function pointed(image, rows) {
  // No room in front of a row, or a picture behind the text: then it cannot be told.
  if (rows.length < 2 || rows.some((r) => !r.color?.bg || r.color.spread > 12 || r.x < 0.6 * r.h)) return null;
  const { data, width, height } = image;
  // How many pixels stand out from the ground, for every column from the left edge up to the text.
  const before = rows.map((r) => {
    const { bg } = r.color, n = new Uint16Array(Math.round(r.x - 0.1 * r.h)), least = clear(r.color);
    for (let y = Math.max(0, Math.round(r.y + 0.1 * r.h)), end = Math.min(height, Math.round(r.y + 0.9 * r.h)); y < end; y++) for (let x = 0, i = y * width * 4; x < n.length; x++, i += 4) {
      if (Math.abs(data[i] - bg[0]) > least || Math.abs(data[i + 1] - bg[1]) > least || Math.abs(data[i + 2] - bg[2]) > least) n[x]++;
    }
    return n;
  });
  // Sometimes the hand was taken for a part of the row: where others begin further to the right, what stands before that and has neither the colour of
  // the ground nor that of the letters counts as well. The soft edges of the letters lie between the two colours. Windows often draws them with a red and
  // a blue side, which cancel each other out over a few pixels.
  const inside = (r) => {
    const { bg, fg } = r.color, further = rows.map((o) => o.x).filter((x) => x > r.x + 0.3 * r.h && x < r.x + 1.8 * r.h), way = fg.map((v, k) => v - bg[k]), long = way.reduce((sum, v) => sum + v * v, 0) || 1;
    let sum = 0;
    if (further.length) for (let y = Math.max(0, Math.round(r.y + 0.1 * r.h)), end = Math.min(height, Math.round(r.y + 0.9 * r.h)); y < end; y++) for (let x = Math.max(2, Math.round(r.x - 0.1 * r.h)), to = Math.min(width - 2, Math.round(Math.min(...further) - 0.1 * r.h)); x < to; x++) {
      const i = (y * width + x) * 4, off = [0, 1, 2].map((k) => (data[i - 8 + k] + data[i - 4 + k] + data[i + k] + data[i + 4 + k] + data[i + 8 + k]) / 5 - bg[k]);
      const part = (off[0] * way[0] + off[1] * way[1] + off[2] * way[2]) / long;
      if (off.some((v, k) => Math.abs(v - part * way[k]) > 34)) sum++;
    }
    return sum / (r.h * r.h) > 0.05 ? sum : 0;
  };
  // A column in which something stands in front of several rows belongs to the edge of the box. The rest is measured in squares as high as the row.
  const inner = insides(image, before, rows);
  const mine = rows.map((r, k) => (before[k].reduce((sum, n, x) => (n && x >= inner[k] && x > r.x - 2.4 * r.h && !before.some((o, j) => j !== k && o[x]) ? sum + n : sum), 0) + inside(r)) / (r.h * r.h)), most = Math.max(...mine);
  const one = most > 0.018 && mine.filter((m) => m > 0.25 * most).length === 1 ? rows[mine.indexOf(most)] : null;
  return one && alone(image, one, rows) ? one : null;
}

/**
 * @param {object[]} lines  rows as they were read
 * @param {object} [o]
 * @param {Set<string>} [o.known]  who has spoken before
 * @param {{ data, width, height }} [o.image]  to look for a pointer in front of the rows
 * @param {object} [o.before]  what remember() has kept of the last reading
 * @param {object|false} [o.pointer]  the line in front of which a pointer has been found already; false: signs stand in front of several, so they are no pointers
 * @param {number} [o.reach]  how far to the right the text in this place has reached so far
 * @returns {null | { speaker: string, list: object[], texts: string, starts: Set<string> }}  texts, starts: to be handed to remember(); list: the texts, each with its place as in readScreen, its mark ("2. ", "▶ "),
 *   whether it is the name, and whether it was said before the choice
 */
export function answers(lines, { known = new Set(), image, before, pointer: line, reach = 0 } = {}) {
  const width = image?.width ?? 0, rows = rowsOf(lines, width);
  if (rows.length < 2 || rows.length > 30) return null;
  const numbers = rows.filter((r) => numberOf(r) >= 0), counted = numbers.length > 1 && numberOf(numbers[0]) <= 1 && numbers.every((r, i) => numberOf(r) === numberOf(numbers[0]) + i);
  const edge = Math.max(0.6 * width, reach, ...rows.map((r) => r.x + r.w)), end = (r) => r.x + r.w, low = rows.every((r) => LOWER.test(bare(r))), whole = complete(rows);
  // The longest row alone does not show how far the text may reach. If nothing else has come about as far, what begins like an entry below it is one: with a capital letter, or small like all the others.
  const alone = (a, b) => end(a) - Math.max(reach, ...rows.filter((o) => o !== a).map(end)) > 1.2 * firstWord(b) + 0.3 * a.h;
  const goes = (a, b, small, sure, list = whole) => flows(a, b, edge, list, small, sure) && (leads(a, b, list) || !(low || UPPER.test(b.text)) || !alone(a, b));
  const prose = rows.some((r, i) => i && (SENTENCE.test(r.text) || (/[,;，、]/.test(r.text) && [...r.text].length > (isCjk(r.text[0]) ? 14 : 40)) || (i > 1 && goes(rows[i - 1], r, low))));
  // "◆ Mara" above what she says: the sign belongs to the name.
  const ornament = (r) => r === rows[0] && prose && brief(bare(r)) && !isMenuWord(bare(r));
  let pointer = (line && rows.find((r) => holds(r, line))) ?? null;
  if (pointer && ornament(pointer)) pointer = null;
  let arrow = counted || pointer ? null : arrowRow(rows);
  if (arrow && ornament(arrow)) arrow = null;

  // Is the first row somebody's name? It often has a colour of its own, just like the selected one of several answers.
  const { speaker, nameRow } = splitSpeaker(rows, known), shift = moved(before, rows);
  const words = rows.every((r) => isMenuWord(r.text)), entries = rows.length > 2 && rows.every((r) => brief(r.text) && !isCjk(r.text[0])) && [/^\P{L}*[\p{Lu}\d]/u, LOWER].some((all) => rows.every((r) => all.test(r.text)));
  // If something else shows already what is selected, a first row that alone has another colour or stands further out is no entry.
  const [top, ...below] = rows, chosen = pointer ?? arrow ?? below.find((r) => below.every((o) => o === r || (even([o.color, r.color]) && colorDistance(o.color.bg, r.color.bg) > 35)));
  const apart = Boolean(chosen) && chosen !== top && below.length > 1 && (below.every((r) => colorDistance(top.color?.fg, r.color?.fg) > 60) || below.every((r) => r === arrow || r.x > top.x + 0.3 * top.h));
  const named = nameRow === rows[0] && rows[0] !== arrow && rows[0] !== pointer && rows[0] !== numbers[0] && !(arrow && rows.length < 3) && !words && !shift?.includes(0) && (known.has(speaker) || !entries || apart);
  const texts = named ? rows.slice(1) : rows;

  // What shows that there is a choice?
  let sure = counted ? numbers : arrow ? [arrow] : [], selected = arrow, coloured = [];
  if (!sure.length && texts.length > 1) {
    // On a page of a novel, where most rows hold several sentences, something bright beside one of them belongs to the scene.
    const page = texts.length > 5 && 2 * texts.filter((r) => sentences(r.text).length > 1).length >= texts.length;
    pointer ??= image && line !== false && !page ? pointed(image, texts) : null;
    // In front of the first row there may also be a bullet, an asterisk or an ornament. "* You found a key." with the next sentence below is no choice.
    if (pointer && pointer === texts[0] && (ornament(pointer) || !(texts.every((r) => brief(r.text)) || line?.aimed || aims(image, pointer) || before?.choice === said(texts)))) pointer = null;
    const other = pointer ? null : odd(texts);
    // Something in front of a row in the middle of a sentence is hardly a pointer, unless it has the shape of an arrow and the row could be the beginning of an answer.
    if (pointer) { if (pointer === texts[0] || !goes(texts[texts.indexOf(pointer) - 1], pointer) || ((low || !LOWER.test(bare(pointer))) && (line?.aimed || aims(image, pointer)))) sure = [selected = pointer]; }
    else if (other) {
      // A coloured row in the middle of a sentence is no answer.
      const at = texts.indexOf(other[0]), prev = texts[at - 1], next = texts[at + other.length], end = texts.at(-1).text;
      // Where the colour covers a row from the first letter to the last, one clear end is enough: then the text has only happened to come that far on the other side.
      // Unless its words go on there: a selected answer has its colour from beginning to end.
      const small = texts.every((r) => LOWER.test(bare(r))), list = whole && !phrases(rows), runs = [prev && goes(prev, other[0], small, false, list), next && goes(other.at(-1), next, small, false, list)].filter((v) => v !== undefined);
      const inside = (prev && continues(prev, other[0], end, list)) || (next && continues(other.at(-1), next, end, list)) || (other.every((r) => throughout(image, r)) ? runs.every(Boolean) : runs.some(Boolean));
      // Mara: "I need your help. Find the crown." Somebody speaks, and one sentence is coloured: that is no choice either.
      const hint = named && texts.length < 3 && texts.some((r) => SENTENCE.test(r.text)) && texts.every((r) => !r.color?.tight);
      if (!inside && !hint && !ornament(other[0])) sure = [selected = other[0], next].filter(Boolean), coloured = other;
    }
    if (!sure.length && shift) { sure = shift.map((i) => rows[i]); selected = rows[shift[1]]; }
  }
  const last = rows.at(-1), beside = rows.filter((r) => level(r, last)), pair = !sure.length && beside.length > 1 && beside.every((r, i) => brief(r.text) && (!i || r.x - beside[i - 1].x - beside[i - 1].w > 2 * r.h));
  if (pair) sure = [selected = beside[0]]; // "Yes      No" side by side in the last row
  if (!sure.length) return null;

  // What has been selected begins an answer, and so does what stands below it. That remains true when another one is selected.
  const starts = new Set(before?.starts), small = /^\p{Ll}/u.test(bare(sure[0])), groups = [];
  for (const r of coloured.slice(1)) starts.delete(letters(r));
  for (const r of sure) if (letters(r)) starts.add(letters(r));
  for (const [i, r] of rows.entries()) {
    const own = groups.at(-1), prev = rows[i - 1], numbered = counted && r.y > numbers[0].y;
    if (own && !sure.includes(r) && !starts.has(letters(r)) && !(named && i === 1) && (numbered ? !level(prev, r) && r.y - prev.y - prev.h < 1.1 * r.h : goes(prev, r, small, true))) own.push(r); else groups.push([r]);
  }
  const begin = named ? 1 : 0;
  if (groups.length - begin < 2) return null;

  // What was said before the choice: everything above the first number, or a question, or a text of several rows.
  const at = groups.findIndex((g) => g[0] === (counted ? numbers[0] : selected)), text = (g) => g.reduce((t, r) => joinText(t, r.text.trim()), '');
  let first = counted || pair ? at : begin;
  if (!counted && !pair) {
    const asks = groups.findLastIndex((g, i) => i >= begin && i < at && (ASKS.test(text(g)) || (i === begin && g.length > 1)));
    if (asks >= 0 && groups.length - asks > 2 && !groups.slice(asks + 1).some((g) => ASKS.test(text(g)))) first = asks + 1;
  }
  const list = aligned(present(groups, 0, width), pointer).map((b) => {
    const i = groups.findIndex((g) => holds(b, g[0]) || g.some((r) => holds(b, r))), mark = i < first ? '' : b.text.match(counted ? NUMBER : ARROW)?.[0] ?? '';
    return { ...b, text: b.text.slice(mark.length), mark, name: named && i === 0, said: i < first };
  });
  return { speaker: named ? speaker : '', list, texts: said(texts), starts };
}

const look = ({ fg, bg, spread, calm }) => ({ fg, bg, spread, calm });
/**
 * What has to be known at the next reading to notice that another answer has been selected. before: what was kept last time; width: of the picture;
 * found: what answers() has returned
 */
export function remember(lines, before, width = 0, found = null) {
  const rows = rowsOf(lines, width), texts = rows.map((r) => r.text).join('\n');
  return { texts, looks: rows.map((r) => look(r.color ?? {})), moved: moved(before, rows), choice: found?.texts ?? null, starts: found?.starts ?? (before?.texts === texts ? before.starts : undefined) };
}

/** Every row is measured on its own, so their beginnings differ by a few pixels, and with a picture in front a row seems to begin too early. All that begin at about the same place get the same edge. */
function aligned(list, pointer) {
  const beside = (b, o, reach = 0.6) => o.x - b.x < reach * b.lineHeight && b.x - o.x < 0.6 * b.lineHeight;
  return list.map((b) => {
    // What fills a bar completely counts as centred, like the text on a button. But here others may begin at the same edge.
    if (b.centred && list.some((o) => !o.centred && beside(b, o))) b = { ...b, centred: false };
    if (b.centred) return b;
    const hand = pointer && holds(b, pointer), reach = hand ? 1.8 : 0.6;
    const edges = list.filter((o) => !o.centred && !o.color?.tight && beside(b, o, reach) && !(pointer && holds(o, pointer))).map((o) => o.x).sort((p, q) => p - q), by = edges[Math.ceil((edges.length - 1) / 2)] - b.x;
    if (!edges.length) return b;
    // The bar begins before the text.
    if (b.color?.tight) return { ...b, indent: Math.max(0, by) };
    // The original letters must remain covered.
    return by > (hand ? reach : 0.2) * b.lineHeight ? b : { ...b, x: b.x + by, w: b.w - by };
  });
}

/** The same rows as before, but one has lost the look that another one has taken on: the numbers of the two. As long as they stay, it is not forgotten. */
function moved(before, rows) {
  if (!before || before.looks.length !== rows.length || before.texts !== rows.map((r) => r.text).join('\n')) return null;
  const other = rows.flatMap((r, i) => (unlike(r.color, before.looks[i]) ? [i] : []));
  for (const a of other) for (const b of other) if (a !== b && !unlike(rows[b].color, before.looks[a]) && !unlike(rows[a].color, before.looks[b])) return [a, b];
  return before.moved ?? null;
}

/**
 * Has another answer been selected? Then the translation has to follow. The rows must have changed each in its own way:
 * if all of them become lighter together, only the scene behind them is another one.
 */
export function otherLook(a, b) {
  if (a?.length !== b?.length || a.some((x, i) => x.mark !== b[i].mark)) return true;
  const steps = (key) => a.map((x, i) => b[i].color[key].map((v, k) => v - x.color[key][k]));
  const apart = (list, limit) => list.some((x) => colorDistance(x, list[0]) > limit);
  return apart(steps('fg'), 60) || (even([...a, ...b].map((x) => x.color)) && apart(steps('bg'), 35));
}
