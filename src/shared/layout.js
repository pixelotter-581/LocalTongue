// From recognised lines to things worth translating: rows, paragraphs, and who is speaking.

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
const ENDS = /[.!?…。！？♪~～"”’」』)\]]$/;

export const isCjk = (ch) => CJK.test(ch);

/** Join two pieces of text the way the script wants it: no space between Chinese or Japanese. */
export function joinText(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (/[\p{L}]-$/u.test(a) && /^\p{Ll}/u.test(b)) return a.slice(0, -1) + b;
  return isCjk(a.at(-1)) && isCjk(b[0]) ? a + b : `${a} ${b}`;
}

export const union = (a, b) => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/**
 * Two entries of a menu beside each other, not two pieces of one sentence: in different scripts ("Bahasa Melayu", "繁體中文"),
 * or both short and beginning with a capital ("Load Game", "Settings").
 */
const entries = (a, b, gap) => gap > 0.6 && (isCjk(a.at(-1)) !== isCjk(b[0]) || (/^\p{Lu}/u.test(a) && /^\p{Lu}/u.test(b) && !ENDS.test(a) && a.split(' ').length <= 3));

/** Put boxes that sit side by side on the same row together, if the gap is an ordinary word gap. */
export function mergeRows(lines, maxGap = 1.6, menu = false) {
  const rows = [];
  for (const l of [...lines].sort((a, b) => a.x - b.x)) {
    const row = rows.find((r) => {
      const over = Math.min(r.y + r.h, l.y + l.h) - Math.max(r.y, l.y);
      const gap = l.x - (r.x + r.w);
      return over > 0.6 * Math.min(r.h, l.h) && gap < maxGap * Math.min(r.h, l.h) && gap > -0.5 * l.h
        && Math.max(r.h, l.h) < 1.7 * Math.min(r.h, l.h) && !(menu && entries(r.text, l.text, gap / Math.min(r.h, l.h)));
    });
    if (row) Object.assign(row, { size: l.w > row.w ? l.size : row.size }, union(row, l), { text: joinText(row.text, l.text), conf: Math.min(row.conf, l.conf) });
    else rows.push({ ...l });
  }
  return rows.sort((a, b) => a.y - b.y || a.x - b.x);
}

const middleOf = (list) => [...list].sort((p, q) => p - q)[list.length >> 1] ?? 0;
/** Size of the type in these rows. Where the letters could not be measured, the height of the box has to do. */
const typeOf = (rows) => middleOf(rows.map((r) => r.size).filter(Boolean)) || 0.76 * middleOf(rows.map((r) => r.h));

/** Largest difference in one channel between two colours, 0..255; 0 if one is unknown. */
export function colorDistance(a, b) {
  return a && b ? Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) : 0;
}

/** Text that is only digits, symbols or a lone letter needs no translation. */
export function worthTranslating(text) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return letters >= 2 || (letters === 1 && isCjk(text.match(/\p{L}/u)[0]));
}

/**
 * Take the speaker's name off the top of a dialogue box. Games write it as a short first line
 * of its own, as "Name: text", or as 【Name】.
 */
export function splitSpeaker(rows, known = new Set()) {
  if (!rows.length) return { speaker: '', rows };
  const first = rows[0].text.trim();
  const tagged = first.match(/^[【\[](.{1,20}?)[】\]]\s*(.*)$/u);
  if (tagged) {
    const rest = tagged[2] ? [{ ...rows[0], text: tagged[2] }, ...rows.slice(1)] : rows.slice(1);
    return { speaker: tagged[1].trim(), rows: rest, nameRow: rows[0] };
  }
  const inline = first.match(/^(\p{Lu}[\p{L}\p{M}'’.\- ]{0,23}|[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}\p{Script=Hangul}ー・]{1,10})\s?[:：]\s*(\S.*)$/u);
  if (inline && inline[1].trim().split(/\s+/).length <= 3 && worthTranslating(inline[2])) {
    return { speaker: inline[1].trim(), rows: [{ ...rows[0], text: inline[2] }, ...rows.slice(1)], nameRow: null };
  }
  const name = first.replace(/[:：]$/, '').replace(/^[\s<>«»‹›|]+|[\s<>«»‹›|]+$/gu, '').replace(/^[^\p{L}\p{N}?？]{1,2}(?=\p{L}{2})/u, '').trim(); // a speck in front is not part of it
  // Somebody who has spoken before. The name may already stand there while the box is still empty.
  if (known.has(name)) return { speaker: name, rows: rows.slice(1), nameRow: rows[0] };
  if (rows.length < 2) return { speaker: '', rows };
  const [a, b] = rows;
  const short = [...name].length <= (isCjk(name[0] ?? '') ? 10 : 24) && name.split(/\s+/).length <= 4;
  const looksLikeName = /^[\p{Lu}\p{Lo}\d?？]/u.test(name) && (!ENDS.test(name) || /^[?？]+$/.test(name) || /\b(Mr|Mrs|Ms|Dr|St)\.$/.test(name)) && !/[,;，、]/.test(name);
  const called = CALLED.test(name) && !WHOSE.test(name);
  if (!short || !looksLikeName || (goesOn(name) && !called)) return { speaker: '', rows };
  const gap = b.y - (a.y + a.h);
  const next = rows[2] ? rows[2].y - (b.y + b.h) : 0;
  const apart = gap > 0.45 * b.h || (rows[2] && gap > next + 0.25 * b.h);
  const differs = Math.abs(a.h - b.h) > 0.18 * Math.max(a.h, b.h);
  const shifted = Math.abs(a.x - b.x) > 0.6 * Math.min(a.h, b.h);
  const muchShorter = a.w < 0.45 * Math.max(...rows.slice(1).map((r) => r.w));
  // "Please bring me some / red mushrooms / from the forest." There the second row has a colour of its own, not the first.
  const like = (r) => colorDistance(a.color?.fg, r.color?.fg) < 25, amid = rows.length > 2 && !like(b) && like(rows[2]) && (/^\P{L}*\p{Ll}/u.test(b.text) || (isCjk(name[0]) ? [...name].length > 6 : name.split(/\s+/).length > 2));
  const hue = amid ? 0 : colorDistance(a.color?.fg, b.color?.fg), resized = a.size > 0 && b.size > 0 && Math.max(a.size, b.size) > 1.18 * Math.min(a.size, b.size);
  // One sign alone may be chance, two together are not. A clearly different colour is enough.
  const signs = [muchShorter, apart, differs, shifted, resized, hue > 25].filter(Boolean).length;
  // "北の / 洞窟には竜がいるらしい" is a sentence, even if its first row is centred or coloured. Such a name has to stand by itself.
  // Nor is "Long ago there lived" anybody, though "Voice from the well" may be.
  const said = name.split(/\s+/).slice(1).filter((w) => LOWER.test(w) && !BEFORE_MORE.has(w) && !/^(?:at|in|on|by)$/.test(w)).length > 1;
  if (((called && !TRADE.test(name)) || said) && !apart && !resized && !/[:：]$/.test(first)) return { speaker: '', rows };
  if (/[:：]$/.test(first) || hue > 55 || (signs > 1 && (muchShorter || resized || hue > 25))) {
    return { speaker: name, rows: rows.slice(1), nameRow: a };
  }
  return { speaker: '', rows };
}

/** Arrows and other signs that ask for the next page, as the recogniser sees them. */
const SIGN = /^[VvYyTtAΔ∇▼▽▾▿▲△▶▷►▸◀◆◇●○■□•·∙»>v⌄∨˅*+_|\-–—=~.,:;'"`°]{1,2}$/u;

const count = (s) => s.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
/**
 * Leave out what is not part of the line: rows without a single letter or digit, lone signs that stand apart
 * at the end, and arrows or lights that were taken for letters: one or two uncertain characters next to well-read text.
 * A line that consists of nothing else, such as "…!?", stays.
 * On a whole screen short texts stand anywhere, and in Japanese or Chinese most of a menu is words of two characters.
 */
export function withoutSigns(lines, { screen = false } = {}) {
  const long = lines.filter((l) => count(l.text) >= 6 && l.conf > 0.9);
  // A pattern in the picture that looks like letters: hard to read and in another colour than everything that is read well.
  const pattern = (l) => !screen && long.length > 0 && l.conf < 0.85 && long.every((o) => colorDistance(o.color?.fg, l.color?.fg) > 60);
  const speck = (l) => pattern(l) || long.length > 0 && count(l.text) <= 2 && (l.conf < 0.8 || (!screen && l.conf < 0.93 && long.every((o) => colorDistance(o.color?.fg, l.color?.fg) > 60)));
  // The arrow for the next page stands by itself, in the corner or below the text: not beside it, not flush with it, not centred.
  // What stands above the text may be a short name on a plate of its own.
  const text = lines.filter((l) => count(l.text) >= 4), H = text.map((l) => l.h).sort((a, b) => a - b)[text.length >> 1];
  const left = Math.min(...text.map((l) => l.x)), middle = (Math.min(...text.map((l) => l.x)) + Math.max(...text.map((l) => l.x + l.w))) / 2;
  const top = Math.min(...text.map((l) => l.y));
  const apart = (l) => !screen && text.length > 0 && count(l.text) <= 2 && l.y + l.h / 2 > top && Math.abs(l.x - left) > 1.5 * H && Math.abs(l.x + l.w / 2 - middle) > 1.5 * H
    && !text.some((o) => Math.min(o.y + o.h, l.y + l.h) - Math.max(o.y, l.y) > 0.5 * Math.min(o.h, l.h) && Math.max(l.x - o.x - o.w, o.x - l.x - l.w) < 2 * H);
  const words = lines.filter((l) => count(l.text) && !SIGN.test(l.text.trim()) && !speck(l) && !apart(l));
  if (!words.length) return lines;
  const end = Math.max(...words.map((l) => l.y + l.h)), tall = Math.max(...words.map((l) => l.h));
  return lines.filter((l) => {
    if (words.includes(l)) return true;
    // "…" may be the last row of a line, or one of several answers; a lone arrow or dot never is.
    return /^[.…!?！？。・]{2,}$/.test(l.text.trim()) && l.y < end + 2 * (screen ? tall : l.h);
  });
}

/** A framed dialogue box: one speaker, one paragraph. */
export function readDialogue(lines, known) {
  let { speaker, rows, nameRow } = splitSpeaker(mergeRows(withoutSigns(lines), 3), known);
  // Small print below the text, such as the buttons "Save" and "Skip", is not part of it.
  const end = rows.findIndex((r, i) => i > 0 && r.size > 0 && r.size < 0.8 * rows[0].size && r.y - rows[i - 1].y - rows[i - 1].h > 0.5 * r.h);
  if (end > 0) rows = rows.slice(0, end);
  const text = rows.reduce((s, r) => joinText(s, r.text.trim()), '').replace(/^[,.;:·•]\s+(?=\p{L})/u, '').replace(/\s*[▼▽▾▿▶▷►▸◆◇●■□⌄∨˅•»]+$/u, '').replace(/(?<=[^\d][.!?…。！？])\s?[º°˚ª·∙]+$/u, ''); // a light behind the last letter; but "1.º"
  const box = rows.length ? rows.reduce(union) : null;
  const lineHeight = middleOf(rows.map((r) => r.h));
  const color = rows.filter((r) => r.color?.contrast > 25).sort((a, b) => b.w - a.w)[0]?.color; // not that of the name, which may be longer than "Wait."
  return { speaker, text, box, nameBox: nameRow ? { x: nameRow.x, y: nameRow.y, w: nameRow.w, h: nameRow.h } : null, lineHeight, size: typeOf(rows), nameSize: nameRow?.size, color, rows: rows.map(({ x, y, w, h, text: own }) => ({ x, y, w, h, text: own })) };
}

/** Everything the watcher and the display need to know about a dialogue box that has just been read. known: who has spoken before. */
export function describe(lines, known) {
  const colours = [];
  // The colour of the text first, then those of other rows, such as the speaker's name.
  for (const l of [...lines].sort((a, b) => b.w - a.w)) if (l.color.contrast > 25 && colours.length < 3 && !colours.some((c) => colorDistance(c.fg, l.color.fg) < 30)) colours.push(l.color);
  const found = readDialogue(lines, known);
  // "…", a number, a light in the picture, a lone "A" that is the sign for the next page: nothing to translate
  if (!/\p{L}/u.test(found.text) || /^[\p{Script=Latin}\p{Script=Cyrillic}]$/u.test(found.text)) found.text = '';
  return { ...found, colours: found.text ? colours : [], color: found.color ?? colours[0], nameColor: lines[0]?.color, conf: lines.reduce((s, l) => s + l.conf, 0) / Math.max(1, lines.length) };
}

/** The end of a sentence, "1." or "(2)" or a dash in front of an entry, "Weight: 3" */
export const SENTENCE = /[.!?…。！？♪~～]["'”’»」』)\]]*$/, MARK = /^(?:[-–—•·▪►▶>*○●]|\(?\d{1,2}[.):]|（\d{1,2}）)\s*(?=\S)/, LABEL = /^[\p{L}\p{N}][^.!?。！？:：]{0,28}(?::(?=\s|$)|：)/u, VALUE = /^[^.!?。！？:：]{1,28}(?::\s+|：\s*)[+\-−–×]?\d/u;
const LOWER = /^\p{Ll}/u;
/** Words that a sentence does not end with, and no name either. Not "in" or "on": "Log in" is an entry. */
const BEFORE_MORE = new Set(('the a an of to and or with for from your der die das den dem des ein eine einen einem einer eines und oder mit von vom zum zur zu für auf im aus bei ' +
  'le les la une du de et ou à au aux pour avec dans sur el los las una y con para por en del al il lo gli uno di da per che que qui os um uma dos das em com ' +
  'и в на с от из для к по за не i w z na od dla że').split(' '));
/** With these a short answer may end all the same: "Someone to talk to", "Komm mit", "Let him die". */
const MAY_END = new Set('to of with for from an die du das ein da um uma mit von auf aus zu für bei uno una une avec pour за'.split(' '));
export const PARTICLE = /[を를는]$|[\p{Script=Han}\p{Script=Katakana}ー][にはがでとのもへや]$|[^目]的$|[^마가노]을$/u;
/** The sentence goes on in the next row: behind a comma, a small word, or a particle ("村の中央に", "마법을"). answer: a whole answer may stand here as well, such as "是的", "北へ" or "Komm mit". */
export function goesOn(text, answer = false) {
  const last = text.includes(' ') ? text.split(/[\s'’(]/).at(-1) : '';
  return /[,;，、与與把从從]$|^(?:[こそあど]の|[こそあど]んな|ほんの)$/u.test(text) || (!answer && PARTICLE.test(text)) || (BEFORE_MORE.has(last) && !(answer && MAY_END.has(last)));
}
/** People who are called by what they do or whom they belong to: 掌柜的, 看门的, 志の. But not 我的 or 君の. TRADE: a verb with its object, so hardly the beginning of a sentence; but not 看见的 or 说过的 */
const CALLED = /^(?:[\p{Script=Han}]{2,3}的|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{1,2}の)$/u, WHOSE = /[我你您他她它们們谁誰这這那家己私俺僕君彼女]/u, TRADE = /^[掌看算当跑做打开赶说要卖送管守教唱种养][^过见到了着完出起来去]的$/u;
const middleX = (r) => r.x + r.w / 2;
/** Room that the first word of this row needs, with the space in front of it. */
export const firstWord = (r) => (isCjk(r.text[0]) ? 2 : r.text.split(' ')[0].length + 1) * (r.w / Math.max(1, [...r.text].length));

/**
 * Running text or a list? One row does not tell, so all rows are looked at that stand below each other, up to the end of a
 * sentence or a row like "Weight: 3". In running text a row ends where the next word no longer fits, the first one begins with a capital and the last
 * one ends with a full stop. In a list rows end anywhere, and all begin alike.
 * Returns for each row its part: { rows, width, list, text, lower }. Both list and text are false where it cannot be told;
 * lower: the entries of the list begin with small letters.
 */
function parts(rows) {
  const columns = [], found = new Map();
  for (const r of rows) {
    let best = null;
    for (const c of columns) {
      const last = c.rows.at(-1), first = c.rows[0], h = Math.min(last.h, r.h), gap = r.y - last.y - last.h;
      if (gap < -0.5 * h || gap > 2.2 * h || Math.max(last.h, r.h) > 1.35 * h || best?.c.rows.at(-1).y > last.y) continue;
      const left = c.left && Math.abs(r.x - first.x) < 0.7 * h, centred = c.centred && Math.abs(middleX(r) - middleX(first)) < 0.7 * h;
      if (left || centred) best = { c, left, centred };
    }
    if (best) { best.c.rows.push(r); Object.assign(best.c, { left: best.left, centred: best.centred }); } else columns.push({ rows: [r], left: true, centred: true });
  }
  // One row that is much longer than all others, such as a heading, does not count.
  const widest = (list) => { const w = list.map((r) => r.w).sort((p, q) => q - p); return w[w.length > 3 && w[0] > 1.9 * w[1] ? 1 : 0]; };
  for (const { rows: column } of columns) {
    for (let i = 0, j; i < column.length; i = j) {
      for (j = i + 1; j < column.length && !SENTENCE.test(column[j - 1].text) && !LABEL.test(column[j].text) && !MARK.test(column[j].text); j++);
      const own = column.slice(i, j), width = widest(own), room = own.length < 4 ? Math.max(width, widest(column)) : width;
      const pairs = own.length - 1, last = own.at(-1).text, open = !SENTENCE.test(last) || /(?:\.\.\.|…)$/.test(last), all = (start) => own.every((r) => start.test(r.text));
      // A break where the next word would have fitted counts once, one where there was plenty of room twice.
      const early = own.slice(1).map((r, k) => { const free = goesOn(own[k].text) ? 0 : room - own[k].w, need = firstWord(r); return (free > 1.2 * need + 0.3 * r.h) + (free > 2 * need + r.h); });
      const count = early.slice(1).reduce((n, x) => n + x, 0); // the first row may be a title
      const flows = own.slice(0, -1).filter((r) => goesOn(r.text)).length > 0.2 * pairs, letters = Math.max(...own.map((r) => [...r.text].length * (isCjk(r.text[0]) ? 1.5 : 1)));
      const alike = pairs > 1 && !(letters >= 30 && !early.some(Boolean)) && (all(/^\P{L}*\p{Ll}/u) || (!flows && all(/^\P{L}*\p{Lu}|^\d/u) && own.some((r) => /\p{Ll}/u.test(r.text))));
      const list = open ? alike || (count > 1 && count >= 0.25 * (pairs - 1)) : count > 2 && count >= 0.75 * (pairs - 1);
      const part = { rows: own, width, list, text: !list && pairs > 1 && (flows || letters >= (open ? 24 : 14)), lower: own.filter((r) => LOWER.test(r.text)).length > 0.5 * own.length };
      for (const r of own) found.set(r, part);
    }
  }
  return found;
}

/**
 * A whole screen: group rows into paragraphs, but keep menu entries apart.
 * @param {number} [height]  of the display; with it, lettering of a size that only logos have is left out
 */
export function readScreen(lines, height = 0, width = 0) {
  const rows = mergeRows(withoutSigns(lines, { screen: true }), 1.6, true), part = parts(rows);
  const blocks = [];
  const middle = (r) => r.y + r.h / 2;
  // Something else stands at exactly the same height: probably a row of a table, such as item, description, number.
  const inTable = new Set(rows.filter((r) => rows.some((o) => o !== r && Math.abs(middle(o) - middle(r)) < 0.2 * Math.min(o.h, r.h) && (o.x > r.x + r.w || o.x + o.w < r.x))));
  for (const r of rows) {
    const b = blocks.findLast((c) => {
      const last = c.rows.at(-1);
      const gap = r.y - (last.y + last.h);
      const h = Math.min(last.h, r.h);
      if (gap > 0.85 * h || gap < -0.5 * h || Math.max(last.h, r.h) > 1.45 * h) return false;
      if (inTable.has(last) && inTable.has(r) && !LOWER.test(r.text) && (ENDS.test(last.text) || !isCjk(r.text[0]))) return false;
      const ended = SENTENCE.test(last.text), open = goesOn(last.text), runsOn = open || (!ended && LOWER.test(r.text));
      const left = Math.abs(last.x - r.x) < 1.2 * h;
      const centred = Math.abs(middleX(last) - middleX(r)) < 1.2 * h;
      const right = runsOn && Math.abs(last.x + last.w - r.x - r.w) < 0.5 * h;
      if (!left && !centred && !right && !(c.rows.length === 1 && Math.abs(last.x - r.x) < 3.5 * h)) return false;
      // "Weight: 3" below "Price: 20", "2. No." below "1. Yes."
      if (VALUE.test(r.text) || LABEL.test(r.text) && (ended || LABEL.test(last.text) || (/^\p{Lu}/u.test(r.text) && !goesOn(last.text))) || MARK.test(r.text) && MARK.test(c.rows[0].text)) return false;
      // A title in another colour or size than the text below it
      if (!runsOn && c.rows.length === 1 && (colorDistance(last.color?.fg, r.color?.fg) > 60 || (last.size > 0 && r.size > 0 && Math.max(last.size, r.size) > 1.25 * Math.min(last.size, r.size)))) return false;
      const p = part.get(last), q = part.get(r), wide = Math.max(p.width, q.width);
      if (p === q && p.list) return !p.lower && LOWER.test(r.text) && last.w > 0.8 * p.width; // an entry with a second row
      // Would the next word have fitted on the line above? Then the break was meant.
      const fits = wide - last.w > 1.6 * firstWord(r) + 0.4 * h;
      if (open && (!fits || isCjk(last.text.at(-1))) || runsOn && (!fits || last.text.length > 12)) return true;
      if (fits) return false;
      // A whole sentence in a row of its own may as well stand alone. That keeps answers apart from which the player has to choose.
      if (ended) return c.rows.length > 1;
      if (p === q && p.text && (last !== p.rows[0] || !/^\P{L}*\p{Lu}/u.test(r.text))) return true; // the first row may be a title
      // Short rows that each start afresh and end without punctuation are entries of a list.
      const words = last.text.replace(/^\P{L}+/u, '');
      return !(isCjk(words[0] ?? '') ? [...words].length <= 8 : words.length < 24 && words.split(' ').length <= 3);
    });
    if (b) { Object.assign(b, union(b, r)); b.rows.push(r); } else blocks.push({ x: r.x, y: r.y, w: r.w, h: r.h, rows: [r] });
  }
  return present(blocks.map((b) => b.rows), height, width);
}

/** Texts made of these rows, with everything that is needed to put a translation in their place. */
export function present(groups, height = 0, width = 0) {
  const blocks = groups.map((rows) => { const { x, y, w, h } = rows.reduce(union); return { x, y, w, h, rows }; });
  // Rows of the same type size are measured slightly differently each time; give those that stand in line with each other the middle value.
  const heights = blocks.map((b) => middleOf(b.rows.map((r) => r.h))), sizes = blocks.map((b) => typeOf(b.rows));
  const usual = (values, n, most) => {
    const b = blocks[n], line = (o) => Math.min(Math.abs(o.x - b.x), Math.abs(o.x + o.w / 2 - b.x - b.w / 2)) < 0.5 * heights[n];
    const group = values.filter((_, i) => line(blocks[i]));
    let v = values[n];
    for (let i = 0; i < 5; i++) v = middleOf(group.filter((o) => o > v / most && o < v * most)) || v;
    return v;
  };
  const typical = middleOf(heights);
  // One or two texts in letters that large are the name of the game. If there are more, it is a menu with small texts beside it.
  const large = (h) => height > 0 && blocks.length > 3 && h > 0.06 * height && h > 2.4 * typical, logo = heights.filter(large).length < 3 ? large : () => false;
  return blocks
    .map((b, n) => {
      const { rows: rs, ...box } = b;
      return {
        ...box,
        text: rs.reduce((s, r) => joinText(s, r.text.trim()), ''),
        lineHeight: usual(heights, n, 1.3),
        size: usual(sizes, n, 1.15),
        lines: rs.length,
        color: rs.reduce((a, r) => (r.w > a.w ? r : a)).color,
        ...alignment(b, blocks, width),
      };
    })
    .filter((b) => worthTranslating(b.text) && !logo(b.lineHeight));
}

/** What stands below each other without a large gap: the entries of a menu, a heading with its list. */
function column(b, blocks) {
  const group = [b];
  for (const g of group) for (const o of blocks) {
    const [p, q] = [g.rows[0].h, o.rows[0].h], gap = Math.max(g.y, o.y) - Math.min(g.y + g.h, o.y + o.h), shared = Math.min(g.x + g.w, o.x + o.w) - Math.max(g.x, o.x);
    if (!group.includes(o) && gap < 3.5 * Math.min(p, q) && Math.max(p, q) < 1.5 * Math.min(p, q) && shared > 0.3 * Math.min(g.w, o.w)) group.push(o);
  }
  return group;
}

/**
 * Is the text set from the left or around its middle, as on a button? In a column set from the left all rows begin at
 * the same place, in a centred one their middles agree. Also: where should the text stand, if its own box is a little
 * off, and how much room is there on both sides before the next text? A translation is often longer than the original.
 */
function alignment(b, blocks, width) {
  const h = b.rows[0].h, group = b.rows.length > 1 ? b.rows : column(b, blocks), middle = (o) => o.x + o.w / 2;
  const spread = (f) => { const v = group.map(f), m = middleOf(v); return v.reduce((s, x) => s + Math.min(h, Math.abs(x - m)), 0) / v.length; };
  const left = spread((o) => o.x), around = spread(middle);
  let centred = around < 0.7 * left;
  // Nothing to go by, because it stands alone or all entries are equally long. On a button it is centred, at the left of the screen it starts flush.
  if (group.length === 1) centred = Boolean(b.rows[0].color?.tight) || !(middle(b) < 0.25 * width);
  else if (b.rows.length === 1 && Math.max(left, around) < 0.12 * h) centred = Math.abs(middle(b) - width / 2) < 0.08 * width;
  // The box of a single entry may reach a little too far; the others show where it belongs.
  const place = centred ? middle : (o) => o.x, usual = middleOf(group.map(place)), off = usual - place(b);
  const agreed = b.rows.length === 1 && Math.abs(off) < 0.5 * h && group.filter((o) => o !== b && Math.abs(place(o) - usual) < 0.2 * h).length > 1;
  const box = !agreed ? {} : centred ? { x: b.x + off } : { x: usual, w: b.w - off };
  const beside = blocks.filter((o) => o !== b && Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y) > 0.2 * Math.min(o.h, b.h));
  const roomRight = Math.min(...beside.filter((o) => o.x >= b.x + b.w).map((o) => o.x - b.x - b.w));
  const roomLeft = Math.min(...beside.filter((o) => o.x + o.w <= b.x).map((o) => b.x - o.x - o.w));
  return { ...box, centred, roomLeft: Number.isFinite(roomLeft) ? roomLeft : null, roomRight: Number.isFinite(roomRight) ? roomRight : null };
}

/** Edit-distance similarity, 0..1, on short strings. Used to ignore flicker in recognition. */
export function similarity(a, b) {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  if (Math.abs(m - n) > 0.6 * Math.max(m, n)) return Math.min(m, n) / Math.max(m, n) / 2;
  // One row of the table is enough. A page of twenty rows is compared with itself many times over.
  const row = Uint32Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const c = a.charCodeAt(i - 1);
    let corner = i - 1, left = i;
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const up = row[j];
      let v = b.charCodeAt(j - 1) === c ? corner : corner + 1;
      if (up + 1 < v) v = up + 1;
      if (left + 1 < v) v = left + 1;
      corner = up;
      row[j] = left = v;
    }
  }
  return 1 - row[n] / Math.max(m, n);
}

const letters = (s) => s.replace(/[^\p{L}\p{N}]/gu, '');
/**
 * Is b the line a, only further typed out? Only letters after those of a count: another reading may well find a space or a dash more.
 * The last letter of a may have been drawn only halfway.
 */
export function grown(a, b) {
  if (b.length <= a.length + 1) return false;
  const p = letters(a), q = letters(b), m = Math.max(0, p.length - 1), most = Math.floor(0.06 * m);
  // How much does p differ from what q begins with, for each length of that? As in similarity, but no more than `most` counts: a narrow band of the table is enough.
  const row = Uint32Array.from({ length: q.length + 1 }, (_, j) => (j <= most ? j : 1e9));
  for (let i = 1; i <= m; i++) {
    const from = Math.max(1, i - most), to = Math.min(q.length, i + most), c = p.charCodeAt(i - 1);
    let corner = row[from - 1], left = from === 1 ? i : 1e9;
    row[from - 1] = left;
    for (let j = from; j <= to; j++) {
      const up = row[j];
      let v = q.charCodeAt(j - 1) === c ? corner : corner + 1;
      if (up + 1 < v) v = up + 1;
      if (left + 1 < v) v = left + 1;
      corner = up;
      row[j] = left = v;
    }
  }
  let end = 0;
  for (let j = 1; j <= Math.min(q.length, m + most); j++) if (row[j] <= row[end]) end = j;
  return row[end] <= most && q.length > end + (p.length - m);
}

const numbers = (s) => s.match(/\d+/g) ?? [];
/** A speck in the picture is easily read as a lone digit or sign at either end. */
const core = (s) => s.replace(/^\s*[^\p{L}]{1,2}\s+(?=\p{L})|\s+[^\p{L}]{1,2}\s*$/gu, '');
/** One, two or three dots: that changes from one reading to the next. In front of the first word they are sometimes overlooked altogether. */
const evenDots = (s) => s.replace(/[.…・。]+/gu, '.').replace(/^[\s.]+(?=[\p{L}\p{N}])/u, '');
/** The same text with only a lone sign or digit more at one end. */
export const onlySpeck = (a, b) => core(b) === a || core(b) === core(a);
/** Two readings of one and the same line may differ in a letter, but not in a number. */
export function sameLine(a, b) {
  if (a === b) return true;
  [a, b] = [a, b].map(evenDots);
  if (a === b) return true;
  const same = (p, q) => p.length > 6 && q.length > 6 && similarity(p, q) >= 0.94 && numbers(p).join() === numbers(q).join();
  // Only one of the two may have the speck: "5 coins" and "6 coins" are different lines.
  return same(a, b) || (a.length > 16 && b.length > 16 && (same(core(a), b) || same(a, core(b))));
}
