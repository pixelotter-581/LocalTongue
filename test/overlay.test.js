// The page that draws the subtitles, with just enough of a browser around it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

class Style { own = {}; setProperty(name, value) { this.own[name] = value; } getPropertyValue(name) { return this.own[name] ?? ''; } }
class Element {
  constructor() { Object.assign(this, { nodeType: 1, childNodes: [], style: new Style(), dataset: new Proxy({}, { set: (data, key, value) => Reflect.set(data, key, String(value)) }), className: '', classList: { add: (c) => { this.className += ` ${c}`; }, toggle() {} } }); }
  get parentNode() { return this.parent; } get clientWidth() { return 1e4; } get scrollWidth() { return 0; } get scrollHeight() { return this.offsetHeight; } get offsetWidth() { return 0; }
  getContext() { return { putImageData: (image) => { this.image = image; } }; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] ?? null; }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.childNodes.push(n); } }
  prepend(n) { n.parent = this; this.childNodes.unshift(n); }
  remove() { this.parent.childNodes = this.parent.childNodes.filter((n) => n !== this); }
  replaceChildren(...nodes) { this.childNodes = []; this.append(...nodes); }
  set textContent(text) { this.replaceChildren(document.createTextNode(text)); }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  get offsetHeight() { return this.children.reduce((sum, e) => sum + (e.textContent.length > 60 ? 120 : 60), 0); } // one row or two
}
const parts = {}, page = {};
globalThis.document = { getElementById: (id) => (parts[id] ??= new Element()), createElement: () => new Element(), createTextNode: (text) => ({ nodeType: 3, textContent: text }), createRange: () => { let node; return { selectNodeContents(n) { node = n; }, getClientRects: () => (node.parent.parent?.parent === parts.stage && parts.stage ? [row(node)] : []) }; } };
/** Where a row of text ends up: every character is 10 wide. */
function row({ textContent, parent: e }) {
  const { left, width, padding = '0px 0px', textAlign } = e.parent.style, at = parseFloat(left), all = parseFloat(width), pad = parseFloat(padding.split(' ')[1]), w = textContent.length * 10, x = textAlign === 'center' ? at + all / 2 - w / 2 : at + pad;
  return { left: x, right: x + w, width: w };
}
globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
globalThis.window = { lt: { on: (name, action) => { page[name] = action; }, call() {} } };
Object.assign(globalThis, { Node: { TEXT_NODE: 3 }, getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0' }), innerHeight: 200 });
await import('../src/overlay/overlay.js');

const says = (id, text, final = true) => page.subtitle({ id, text, final, lang: 'en', size: 30, background: 0.6 }), subtitles = () => parts.subtitles.children.map((e) => e.textContent);

test('three short subtitles stand there at once, or two long ones', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [id, text] of [[1, 'Come here!'], [2, 'What is it?'], [3, 'Look, down there.'], [4, 'I see nothing.']]) says(id, text);
  assert.deepEqual(subtitles(), ['What is it?', 'Look, down there.', 'I see nothing.']);
  says(5, 'There was somebody with a lantern, right below the window, and now he is gone.');
  assert.equal(subtitles().length, 2);
  t.mock.timers.tick(10_000);
  assert.deepEqual(subtitles(), []);
});

test('a subtitle goes on growing in its place although a note has come below it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  says(6, 'We have to', false);
  says(undefined, 'Subtitle size');
  says(6, 'We have to leave this place', false);
  says(6, 'We have to leave this place now.');
  assert.deepEqual(subtitles(), ['We have to leave this place now.', 'Subtitle size']);
  t.mock.timers.tick(10_000);
  assert.deepEqual(subtitles(), [], 'nothing stays behind');
});

const COLOUR = { fg: [255, 255, 255], bg: [30, 40, 50], contrast: 200, spread: 12, tight: false }, ground = (shade) => ({ x: 90, y: 90, w: 420, h: 60, width: 2, height: 1, data: [shade, shade, shade, 255, shade, shade, shade, 255] });
/** A line of dialogue in a frame from 0 to 1000; its translation is as wide as the page makes it. */
const line = (id, text, box, more = {}) => {
  page.dialogue({ id, still: true, text, name: '', box, nameBox: null, lineHeight: 40, type: 30, nameType: 1, window: { width: 1000, height: 300 }, limit: { x: 0, y: 60, r: 1000, b: 260 }, patch: ground(50), color: COLOUR, style: 'blend', size: 1, lang: 'en', ...more }, 1);
  return parts.stage.children[0];
};
const backs = () => parts.backs.children.map((c) => c.image.data[0]);

test('the scene goes on behind the line on display, and only behind that one', () => {
  const e = line(1, 'Somebody was here before us.', { x: 300, y: 100, w: 400, h: 40 });
  assert.deepEqual(backs(), [50]);
  page.ground({ id: 1, patches: [ground(90)] });
  assert.deepEqual(backs(), [90], 'the new picture takes the place of the old one');
  page.ground({ id: 0, patches: [ground(200)] });
  assert.deepEqual(backs(), [90], 'one for a line that is gone comes too late');
  assert.match(e.style.textShadow, /rgba\(0,0,0,/);
  page.dialogue(null, 2);
  page.ground({ id: 1, patches: [ground(90)] });
  assert.deepEqual(backs(), []);
});

test('an answer on an even ground gets its picture when something moves there, and then an edge instead of a plate', () => {
  const block = (text, y) => ({ text, x: 100, y, w: 200, h: 30, lineHeight: 30, type: 24, lines: 1, centred: false, roomLeft: null, roomRight: null, color: { ...COLOUR, spread: 0 }, patch: null });
  page.answers({ id: '7.0', still: false, moving: false, width: 1000, style: 'blend', size: 1, lang: 'en', blocks: [block('Yes', 100), block('No', 140)] }, 3);
  const [yes, no] = parts.stage.children, plate = (e) => e.style.getPropertyValue('--plate');
  assert.equal(plate(yes), 'rgba(30,40,50,1)');
  page.ground({ id: '7.0', patches: [null, ground(120)] });
  assert.equal(plate(yes), 'rgba(30,40,50,1)');
  assert.deepEqual([plate(no), Boolean(no.style.textShadow), backs()], ['transparent', true, [120]]);
  page.ground({ id: '7.0', patches: [ground(80), ground(130)] });
  assert.deepEqual(backs().sort(), [130, 80], 'each has its own');
  page.dialogue(null, 4);
});

test('the translation of a centred line is centred, and a plate reaches only as far as the text', () => {
  const box = { x: 300, y: 100, w: 400, h: 40 }, sides = (e) => e.style.getPropertyValue('--sides').split(' ').map(parseFloat), plate = (e) => { const [, right, , left] = sides(e), at = parseFloat(e.style.left); return [at + left, at + parseFloat(e.style.width) - right].map(Math.round); };
  const short = line(11, 'Wait.', box, { centred: true, style: 'plate' });
  assert.equal(short.style.textAlign, 'center');
  assert.deepEqual(plate(short), [288, 712], 'over the whole original');
  const long = line(12, 'A translation that is a good deal longer than what the game says.', box, { centred: true, style: 'plate' });
  const [from, to] = plate(long);
  assert.ok(from < 170 && from > 100 && to > 830 && to < 900 && Math.abs(from + to - 1000) < 3, `${from} to ${to}`);
  const left = line(13, 'Wait.', { ...box, x: 60 }, { centred: false, style: 'plate' });
  assert.equal(left.style.textAlign, '');
  assert.deepEqual(plate(left), [48, 472], 'and not up to the right end of the frame');
  // A name at the left above centred text: that place counts.
  assert.equal(line(14, 'Wait.', box, { centred: true, name: 'Mara', nameBox: { x: 60, y: 60, w: 90, h: 40 } }).style.textAlign, '');
  page.dialogue(null, 5);
});
