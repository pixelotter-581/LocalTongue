// How bubbles stand, push each other up and go: the page that draws them, with a simple column layout and a clock of its own around it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const HEIGHT = 660, ROW = 40, PAD = 20, GAP = 10, PER_ROW = 24; // a bubble of one row is 60 high
let clock = 1000, timers = [];
performance.now = () => clock;
globalThis.setTimeout = (run, ms) => { const timer = { run, at: clock + ms }; timers.push(timer); return timer; };
globalThis.clearTimeout = (timer) => { timers = timers.filter((x) => x !== timer); };
/** Lets time go by: whatever is due in it happens, each at its moment. */
function pass(ms) {
  const end = clock + ms;
  for (let next; (next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]);) { clearTimeout(next); clock = next.at; next.run(); }
  clock = end;
}

class Element {
  constructor(tag = 'div') {
    const set = new Set(), e = this;
    Object.assign(this, { tag, childNodes: [], dataset: {}, text: '', style: { setProperty(name, value) { this[name] = value; } } });
    this.classList = { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c), toggle: (c, on) => (on ? set.add(c) : set.delete(c)) };
    Object.defineProperty(this, 'className', { set: (names) => { set.clear(); for (const c of names.split(' ').filter(Boolean)) set.add(c); }, get: () => [...set].join(' ') });
    Object.defineProperty(this.dataset, 'id', { set: (v) => { e.id = String(v); }, get: () => e.id });
  }
  get children() { return this.childNodes; }
  get parentNode() { return this.parent?.childNodes.includes(this) ? this.parent : null; }
  append(...nodes) { for (const n of nodes) { if (n.parentNode) n.remove(); n.parent = this; this.childNodes.push(n); } }
  replaceChildren() { this.childNodes = []; }
  remove() { this.parent.childNodes = this.parent.childNodes.filter((n) => n !== this); }
  get textContent() { return this.text + this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(text) { this.text = text; }
  get clientHeight() { return HEIGHT; }
  get offsetLeft() { return 0; } get offsetWidth() { return 400; }
  get offsetHeight() { const size = parseFloat(this.style.fontSize || 1); return Math.ceil((this.textContent.length * size) / PER_ROW) * ROW * size + PAD; }
  get offsetTop() {
    if (this.style.position === 'absolute') return parseFloat(this.style.top);
    const all = this.parent.children.filter((e) => e.style.position !== 'absolute'), at = all.indexOf(this), sum = (list) => list.reduce((n, e) => n + e.offsetHeight, 0);
    return this.parent.classList.contains('below') ? sum(all.slice(0, at)) + GAP * at : HEIGHT - sum(all.slice(at)) - GAP * (all.length - 1 - at);
  }
  getBoundingClientRect() { return { top: this.offsetTop }; }
  animate(frames, { duration }) {
    const a = { frames, duration, cancel() { clearTimeout(a.timer); } };
    a.timer = setTimeout(() => a.onfinish?.(), duration);
    (this.moves ??= []).push(a);
    return a;
  }
}
const stack = new Element();
Object.assign(globalThis, { document: { getElementById: () => stack, createElement: (tag) => new Element(tag) }, getComputedStyle: (e) => ({ opacity: e.classList.contains('read') ? '0.5' : '1' }) });
const { bubble } = await import('../src/overlay/bubbles.js');

/** A new scene: say() shows or changes a bubble. */
function scene(more = {}) {
  let emptied = 0;
  bubble(null, () => {}, () => {});
  timers = [];
  return {
    say: (id, text, now = {}) => bubble({ id, name: '', text, done: true, standing: true, size: 30, limit: 220, background: 0.62, pace: 1, below: false, centred: false, lang: 'en', ...more, ...now }, () => {}, () => { emptied++; }),
    emptied: () => emptied,
  };
}
const there = () => stack.children.filter((e) => !e.leaving).map((e) => e.textContent), of = (text) => stack.children.find((e) => e.textContent.includes(text)), faint = (text) => of(text).classList.contains('read');
const SHORT = 'Come here, quickly!', LONG = 'Somebody was here before us, and left the lantern burning. I do not like that at all, and neither should you.';

test('a new bubble pushes the others up, and they glide there instead of jumping', () => {
  const { say } = scene();
  say(1, SHORT, { name: 'Mo: ' });
  assert.equal(of(SHORT).offsetTop, HEIGHT - 60, 'right above the text');
  assert.deepEqual(of(SHORT).children.map((e) => [e.tag, e.textContent]), [['b', 'Mo: '], ['span', SHORT]]);
  say(2, 'I am coming.');
  assert.equal(of(SHORT).offsetTop, HEIGHT - 60 - GAP - 60);
  assert.equal(of(SHORT).moves.at(-1).frames.transform[0], 'translateY(70px)', 'it starts where it stood');
  assert.deepEqual([SHORT, 'I am coming.'].map((x) => of(x).classList.contains('older')), [true, false]);
});

test('a bubble fades once there was time to read it, but only becomes fainter while its line still stands in the game', () => {
  const { say, emptied } = scene();
  say(1, SHORT);
  pass(2400);
  assert.equal(faint(SHORT), false);
  pass(400); // 19 letters: 1 s and 19 twelfths of a second
  assert.equal(faint(SHORT), true);
  pass(60_000);
  assert.deepEqual([there(), emptied()], [[SHORT], 0]);
  say(1, SHORT, { standing: false });
  pass(1400);
  assert.deepEqual(there(), [SHORT], 'not at the very moment its line goes');
  pass(200);
  assert.deepEqual([there(), stack.children.length], [[], 1], 'it is fading');
  pass(800);
  assert.deepEqual([stack.children.length, emptied()], [0, 1]);
});

test('nobody reads two at once: the time of the second begins when the first has been read', () => {
  const { say } = scene();
  say(1, LONG, { standing: false });
  say(2, SHORT, { standing: false }); // 10.1 s for the long one, 2.6 s for this one, but no more than 12 s from now
  pass(9900);
  assert.deepEqual(there(), [LONG, SHORT]);
  pass(400);
  assert.deepEqual(there(), [SHORT]);
  pass(1500);
  assert.deepEqual(there(), [SHORT]);
  pass(400);
  assert.deepEqual(there(), []);
});

test('an unfinished translation does not go, whatever it takes', () => {
  const { say } = scene();
  say(1, 'Somebody was', { done: false, standing: false });
  pass(20_000);
  assert.deepEqual(there(), ['Somebody was']);
  say(1, 'Somebody was here.', { standing: false });
  pass(2000);
  assert.deepEqual(there(), ['Somebody was here.']);
  pass(1500);
  assert.deepEqual(there(), []);
});

test('one that waited for a second sentence goes in its time if that is left out', () => {
  const { say } = scene();
  say(1, SHORT);
  pass(500);
  say(1, SHORT, { done: false, standing: false });
  pass(20_000);
  assert.deepEqual(there(), [SHORT]);
  say(1, SHORT, { standing: false });
  pass(1400);
  assert.deepEqual(there(), [SHORT]);
  pass(200);
  assert.deepEqual(there(), []);
});

test('at most four stand there, and the one that gives way does not hold up the others', () => {
  const { say } = scene({ limit: 600 });
  for (let i = 1; i <= 5; i++) say(i, `Line number ${i}.`);
  assert.deepEqual(there(), [2, 3, 4, 5].map((i) => `Line number ${i}.`));
  assert.equal(of('number 1.').style.position, 'absolute');
  assert.equal(of('number 2.').offsetTop, HEIGHT - 4 * 60 - 3 * GAP);
  pass(250);
  assert.equal(stack.children.length, 4);
});

test('one that has been read makes room for the next, one that has not may push higher', () => {
  const { say } = scene(); // five rows and two rows: 220 + 10 + 100, and the limit is 220
  say(1, LONG);
  say(2, 'It was burning when I came in, I swear.');
  assert.deepEqual(there().length, 2, 'half as much again is allowed for what has not been read');
  say(3, LONG.toUpperCase());
  assert.deepEqual(there().length, 2, 'but not any height');
  pass(30_000);
  say(4, 'What now?');
  assert.deepEqual(there(), ['What now?']);
});

test('a single text that is too tall gets smaller writing', () => {
  const { say } = scene();
  say(1, LONG.repeat(5));
  const e = stack.children[0];
  assert.ok(e.offsetHeight <= HEIGHT && parseFloat(e.style.fontSize) < 0.9, `${e.offsetHeight} at ${e.style.fontSize}`);
  say(1, SHORT);
  assert.equal(e.style.fontSize, '', 'and the usual one again when it is short');
});

test('one that has gone does not come back with a late message, unless the player returns to its line', () => {
  const { say } = scene();
  say(1, SHORT, { standing: false });
  pass(5000);
  say(1, SHORT, { standing: false });
  assert.deepEqual(there(), []);
  say(1, SHORT, { again: true });
  assert.deepEqual(there(), [SHORT]);
  say(1, '');
  pass(800);
  assert.equal(stack.children.length, 0, 'and without a text it goes');
});

test('whoever comes back to several lines finds them in the order of the game, even if some bubbles had gone already', () => {
  const { say } = scene();
  for (const i of [1, 2, 3]) say(i, `Row ${i}.`, { standing: false });
  pass(5000); // 2.2 s for each, one after the other
  assert.deepEqual(there(), ['Row 3.']);
  for (const i of [1, 2, 3]) say(i, `Row ${i}.`, { again: true });
  assert.deepEqual(there(), ['Row 1.', 'Row 2.', 'Row 3.']);
});

test('a better translation in the same bubble gets time of its own', () => {
  const { say } = scene();
  say(1, SHORT);
  pass(3000);
  assert.equal(faint(SHORT), true);
  say(1, 'Come over here, quickly!');
  assert.deepEqual([stack.children.length, faint('over here')], [1, false]);
  pass(1000);
  assert.equal(faint('over here'), false);
  pass(3000);
  assert.equal(faint('over here'), true);
});

test('answers to choose from stay as they are until the player has picked one', () => {
  const { say } = scene();
  say(1, 'Yes\nNo', { keeps: true });
  pass(60_000);
  assert.deepEqual([there(), faint('Yes')], [['Yes\nNo'], false]);
  say(1, 'Yes\nNo', { standing: false });
  pass(1600);
  assert.deepEqual(there(), []);
});
