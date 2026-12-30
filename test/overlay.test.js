// The page that draws the subtitles, with just enough of a browser around it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

class Element {
  constructor() { Object.assign(this, { nodeType: 1, childNodes: [], style: {}, dataset: new Proxy({}, { set: (data, key, value) => Reflect.set(data, key, String(value)) }), className: '', classList: { add: (c) => { this.className += ` ${c}`; } } }); }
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
globalThis.document = { getElementById: (id) => (parts[id] ??= new Element()), createElement: () => new Element(), createTextNode: (text) => ({ nodeType: 3, textContent: text }), createRange: () => ({ selectNodeContents() {}, getClientRects: () => [] }) };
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
