// Draws translations. The window lets all clicks through and does not appear in screen captures,
// so the program keeps reading the original text underneath.
import { bubble } from './bubbles.js';
import { colours, edge, fitSize, readingTime } from './fit.js';
import { LANGUAGES } from '../shared/languages.js';

const stage = document.getElementById('stage'), backs = document.getElementById('backs'), subs = document.getElementById('subtitles');
const css = ([r, g, b], a = 1) => `rgba(${r},${g},${b},${a})`;
const el = (cls, text) => { const e = document.createElement('div'); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
/** Full stops, names in Latin letters and numbers only stand where they belong if the direction of the writing is known. */
const inLanguage = (e, lang) => { e.lang = lang ?? ''; e.dir = LANGUAGES[lang]?.rtl ? 'rtl' : 'ltr'; };
let patch = null, grounds = []; // the pictures behind the texts, in the same order as these; null where there is none
const clear = () => { stage.replaceChildren(); backs.replaceChildren(); grounds = []; };
/** The game's picture without its letters, for text i. A newer one takes the place of the old one. */
function lay(i, { x, y, w, h, width, height, data }) {
  const c = grounds[i] ??= document.createElement('canvas');
  if (c.width !== width || c.height !== height) Object.assign(c, { width, height });
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  Object.assign(c.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  if (!c.parentNode) backs.append(c);
}
let received = 0; // number of the newest message, so that the program knows what this window has seen
const emptied = () => { if (!subs.children.length && !document.getElementById('bubbles').children.length) window.lt.call('overlay-empty', received); };

/** The scene behind the text on display has moved on. */
window.lt.on('ground', ({ id, patches }) => {
  if (patch?.id !== id) return; // for a text that is gone, or not here yet
  patches.forEach((p, i) => {
    const e = stage.children[i];
    if (!p || !e) return;
    lay(i, p);
    // What stood on one even colour until now needs an edge from here on, and no plate.
    if (e.style.textShadow || !e.fg) return;
    e.style.textShadow = edge({ fg: e.fg });
    e.style.setProperty('--plate', 'transparent');
  });
});

/** Where the letters are, from the left edge of the window to the right end of the longest row. */
function rows(e) {
  const range = document.createRange(), list = [];
  for (const n of [e, ...e.children].flatMap((p) => [...p.childNodes])) if (n.nodeType === Node.TEXT_NODE) { range.selectNodeContents(n); list.push(...range.getClientRects()); }
  const found = list.filter((r) => r.width);
  return found.length ? { left: Math.min(...found.map((r) => r.left)), right: Math.max(...found.map((r) => r.right)) } : null;
}

/** One dialogue box. All measures arrive in this window's own pixels. */
window.lt.on('dialogue', (d, count) => {
  received = count;
  if (!d) { clear(); patch = null; return; }
  const { box, nameBox, limit, lineHeight, type, style, size, lang } = d;
  // Just after a move this window still reports its old size, so the program sends the new one.
  const { width: innerWidth, height: innerHeight } = d.window;
  if (!patch || patch.id !== d.id) {
    clear();
    stage.classList.toggle('still', d.still); // takes the place of an earlier translation, so nothing fades in
    const bare = Boolean(d.patch) && style === 'blend';
    if (bare) lay(0, d.patch);
    const root = el('patch');
    const name = el('name'), text = el('text');
    root.append(name, text);
    stage.append(root);
    patch = { id: d.id, root, name, text, font: 0, bare };
  }
  const { root, name, text } = patch;
  const c = colours(d.color, style, patch.bare, d.moving);
  inLanguage(root, lang);
  root.fg = c.fg;
  root.style.setProperty('--plate', css(c.bg, c.alpha)); // see overlay.css
  root.style.color = css(c.fg);
  root.style.textShadow = c.edge ?? '';
  text.textContent = d.text;
  const showName = Boolean(d.name && nameBox);
  name.style.display = showName ? '' : 'none';
  // Many games set the name in larger or smaller type, or in a colour of its own. Where they do neither, it is bold.
  const scale = !showName || Math.abs(d.nameType - 1) < 0.13 ? 1 : Math.min(1.5, Math.max(0.8, d.nameType));
  if (showName) { name.textContent = d.name; name.style.fontSize = `${scale}em`; name.style.fontWeight = scale > 1 ? 500 : ''; name.style.color = css(c.plate ? [255, 214, 120] : colours(d.nameColor, style, patch.bare, d.moving).fg); }

  const covers = showName ? { x: Math.min(box.x, nameBox.x), y: nameBox.y, r: Math.max(box.x + box.w, nameBox.x + nameBox.w), b: box.y + box.h } : { x: box.x, y: box.y, r: box.x + box.w, b: box.y + box.h };
  // Centred like the original. If only the text is and the name stands at its left, that place counts.
  const middle = box.x + box.w / 2, centred = Boolean(d.centred) && (!showName || Math.abs(nameBox.x + nameBox.w / 2 - middle) < lineHeight);
  root.style.textAlign = centred ? 'center' : '';
  text.style.textWrap = centred ? 'balance' : '';
  // The text stands as far in from the name as in the game. Less than about half a letter is no indentation, only the empty
  // space some letters begin with: 「 or ア start further in than 店 on the same edge.
  const shift = showName && !centred ? box.x - nameBox.x : 0, indent = Math.abs(shift) > 0.6 * type && Math.abs(shift) < 3 * lineHeight ? shift : 0;
  text.style.marginInlineStart = `${Math.max(0, indent)}px`;
  name.style.marginInlineStart = `${Math.max(0, -indent)}px`;

  const padX = Math.max(6, lineHeight * 0.3), padY = Math.max(3, lineHeight * 0.14);
  const inset = lineHeight * 0.2; // the boxes found reach this far beyond the letters
  // Use the room the game leaves on the right, as wide a margin as on the left; on both sides if the text is centred.
  const half = Math.max(middle - covers.x, covers.r - middle, Math.min(middle - limit.x, limit.r - middle)) + padX;
  const left = Math.max(0, centred ? middle - half : covers.x - padX);
  const right = Math.min(innerWidth, centred ? middle + half : Math.max(covers.r + padX, limit.r - Math.max(0, covers.x - limit.x) + padX));
  // 'beside' keeps clear of the whole framed area: the program would otherwise read its own translation.
  const above = style === 'beside' && innerHeight - limit.b < limit.y;
  const below = style === 'below' || style === 'beside';
  const top = style === 'beside' ? (above ? 2 : limit.b + 2) : below ? Math.min(innerHeight - lineHeight * 1.6, covers.b + padY) : Math.max(0, covers.y - padY);
  const bottom = above ? limit.y - 2 : below ? innerHeight : Math.max(covers.b + padY, limit.b - padY);
  Object.assign(root.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, minHeight: below ? '' : `${covers.b + padY - top}px`, padding: `${padY}px ${padX + inset}px` });

  const base = Math.max(13, type) * size;
  const measure = (s) => { root.style.fontSize = `${s}px`; root.style.lineHeight = '1.32'; return root.scrollHeight; };
  // While the answer is still arriving, keep the size steady; only ever make it smaller.
  const start = patch.font ? Math.min(patch.font, base) : base;
  root.style.minHeight = '0';
  // As much space between name and text as in the game, unless the text needs it.
  const apart = showName ? box.y + lineHeight / 2 - nameBox.y - nameBox.h / 2 - 0.66 * (1 + scale) * start : 0;
  name.style.marginBottom = `${Math.max(0, Math.min(0.6 * start, apart))}px`;
  if (measure(start) > bottom - top) name.style.marginBottom = '0';
  patch.font = fitSize(start, Math.min(11, start), bottom - top, measure);
  const height = measure(patch.font);
  if (above) root.style.top = `${Math.max(2, bottom - height)}px`;
  if (!below) root.style.minHeight = `${covers.b + padY - top}px`;
  // A plate reaches only as far as the letters do, those of the game that lie below it included.
  const own = rows(root), around = padX + inset, from = Math.min(own ? own.left - around : right, below ? Infinity : covers.x - padX), to = Math.max(own ? own.right + around : left, below ? 0 : covers.r + padX);
  root.style.setProperty('--sides', `0 ${Math.max(0, right - to)}px 0 ${Math.max(0, from - left)}px`);
});

/** A whole screen at once. The list grows while the translations come in; what is already there stays untouched. */
window.lt.on('screen', (d, count) => {
  received = count;
  if (!d || d.blocks.length < stage.children.length) clear();
  if (d) items(d);
});

/** Answers to choose from inside the dialogue. still: only the selection has changed, so nothing fades in. */
window.lt.on('answers', (d, count) => {
  received = count;
  if (patch?.id !== d.id) { clear(); patch = { id: d.id }; }
  stage.classList.toggle('still', d.still);
  items(d);
});

/** Texts that each keep to their own place. */
function items(d) {
  for (const b of d.blocks.slice(stage.children.length)) {
    const bare = Boolean(b.patch) && d.style === 'blend', c = colours(b.color, d.style, bare, d.moving);
    if (bare) lay(stage.children.length, b.patch);
    const root = el(`patch item${b.lines > 1 ? ' wraps' : ''}`, b.text);
    inLanguage(root, d.lang);
    const pad = b.color?.tight ? 0 : Math.max(3, b.lineHeight * 0.16);
    // How much wider than the original may the translation be without running into the next text?
    const free = (room, edge) => Math.max(0, Math.min(edge, room === null ? edge : room - 0.5 * b.lineHeight));
    const right = free(b.roomRight, d.width - b.x - b.w), more = b.centred ? 2 * Math.min(free(b.roomLeft, b.x), right) : right;
    const width = b.w + 2 * pad + Math.min(more, b.lines > 1 ? b.lineHeight : 0.7 * b.w + 60);
    Object.assign(root.style, { left: `${Math.max(0, b.x - pad)}px`, top: `${Math.max(0, b.y - pad)}px`, minWidth: `${b.w + 2 * pad}px`, minHeight: `${b.h + 2 * pad}px`, padding: `0 ${pad}px 0 ${pad + (b.indent ?? 0)}px`, boxSizing: 'border-box', color: css(c.fg), textShadow: c.edge ?? '', lineHeight: '1.25', textAlign: b.centred ? 'center' : '', justifyContent: b.centred ? 'center' : '' });
    if (d.style === 'blend') root.fg = c.fg;
    root.style.setProperty('--plate', css(c.bg, c.alpha)); // see overlay.css
    root.style.setProperty('--trim', b.color?.tight ? '9%' : '0%'); // leaves the border of a button free
    stage.append(root);
    if (b.lines > 1) root.style.width = `${width}px`;
    else root.style.maxWidth = `${width}px`;
    const size = b.type * d.size;
    const fits = (s) => { root.style.fontSize = `${s}px`; return b.lines > 1 ? root.scrollHeight : (root.scrollWidth > root.clientWidth + 1 ? 1e9 : 0); };
    fits(fitSize(size, Math.max(9, size * 0.55), b.lines > 1 ? b.h + 2 * pad + 2 : 1, fits));
    if (b.centred) root.style.left = `${Math.max(0, b.x + b.w / 2 - root.offsetWidth / 2)}px`;
    // A paragraph begins where the original began, even if the translation needs fewer rows. Everything else stands in the middle.
    else if (b.lines > 1) Object.assign(root.style, { alignItems: 'flex-start', paddingTop: `${Math.max(0, pad + b.lineHeight / 2 - 0.625 * parseFloat(root.style.fontSize))}px` });
  }
}

/** A line of dialogue in a bubble of its own. */
window.lt.on('bubble', (d, count) => {
  received = count;
  bubble(d, inLanguage, emptied);
});

let timers = [];
/** A spoken line. { text, original, size (px), background, note } */
window.lt.on('subtitle', (d, count) => {
  received = count;
  if (!d) { subs.replaceChildren(); timers.forEach(clearTimeout); timers = []; return; }
  // A note may have come below it in the meantime.
  const growing = d.id && [...subs.children].find((e) => e.dataset.id === String(d.id));
  if (growing) return fill(growing, d);
  for (const old of subs.children) old.classList.add('older');
  while (subs.children.length > 2) subs.firstElementChild.remove();
  const e = el(`subtitle${d.note ? ' note' : ''}`);
  e.dataset.id = d.id ?? '';
  subs.append(e);
  return fill(e, d);
});

/** Balanced lines leave room at the sides; draw the plate only as wide as the lines really are. */
function hug(e) {
  e.style.width = '';
  const own = rows(e), { paddingLeft, paddingRight } = getComputedStyle(e);
  if (own) e.style.width = `${Math.ceil(own.right - own.left + parseFloat(paddingLeft) + parseFloat(paddingRight)) + 1}px`;
}

function fill(e, d) {
  e.replaceChildren(document.createTextNode(d.text));
  if (d.original) { const o = el('original', d.original); o.dir = 'auto'; e.prepend(o); }
  inLanguage(e, d.lang);
  e.style.fontSize = `${d.size}px`;
  e.style.background = `rgba(10,11,16,${d.background})`;
  hug(e);
  // When people answer each other quickly, three subtitles stand there at once, so that nobody has to hurry. Two if they are long.
  if (subs.children.length > 2 && subs.offsetHeight > innerHeight) subs.firstElementChild.remove();
  clearTimeout(e.timer);
  if (d.final) {
    e.timer = setTimeout(() => { e.remove(); emptied(); }, readingTime(d.text));
    timers.push(e.timer);
  }
}
