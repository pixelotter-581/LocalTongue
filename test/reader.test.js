import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxReader, Fixtures, Places } from '../src/worker/reader.js';

const WHITE = { fg: [248, 250, 250], bg: [60, 75, 72], contrast: 180, spread: 22 };
const row = (text, x, y, w, h = 37, conf = 0.999) => ({ text, x, y, w, h, conf, color: WHITE, size: 28 });
/** A dark picture with n light strokes in it. */
function picture(strokes, width = 400, height = 100) {
  const data = new Uint8ClampedArray(width * height * 4).fill(60);
  for (let s = 0; s < strokes; s++) for (let y = 40; y < 70; y++) for (let x = 20 + s * 12; x < 26 + s * 12; x++) data.set([248, 250, 250, 255], (y * width + x) * 4);
  return { data, width, height };
}

test('a box that begins too far left is cut to where the text usually begins', () => {
  const places = new Places();
  for (const text of ['もしかして、ノベルゲーム', 'ききたい？ききたいよね？', 'そんな君に、耳寄りな']) places.learn([row('あかね', 16, 13, 98), row(text, 57, 66, 500)]);
  assert.deepEqual(places.within({ x: 57, y: 65, w: 420, h: 38 }), []);
  assert.deepEqual(places.within({ x: 400, y: 65, w: 300, h: 38 }), []); // something else on the same height
  const [cut, ...more] = places.within({ x: 1, y: 56, w: 427, h: 60 });
  assert.equal(more.length, 0);
  assert.ok(Math.abs(cut.x - 57) < 2 && Math.abs(cut.y - 66) < 2 && Math.abs(cut.h - 37) < 2 && Math.abs(cut.x + cut.w - 428) < 2, JSON.stringify(cut));
});

test('of two places at the same height only the usual one is tried', () => {
  const places = new Places();
  for (let i = 0; i < 5; i++) places.learn([row('ティラノスクリプト', 52, 67, 374, 34)]);
  for (let i = 0; i < 2; i++) places.learn([row('ラノスクリプト', 128, 67, 298, 35)]);
  assert.equal(places.within({ x: 0, y: 56, w: 430, h: 60 }).length, 1);
});

test('a row that begins where the other rows begin is not cut, even if the last one there began further right', () => {
  const places = new Places();
  // A list whose last dash was not read.
  for (let n = 0; n < 3; n++) places.learn([{ x: 34, y: 34, h: 54, conf: 0.99, text: 'Some missing tests' }, { x: 30, y: 102, h: 55, conf: 0.99, text: '- Add test cases' }, { x: 69, y: 239, h: 47, conf: 0.99, text: 'Make a better test' }]);
  assert.deepEqual(places.within({ x: 28, y: 238, w: 183, h: 57 }), []);
  assert.equal(places.within({ x: 5, y: 238, w: 206, h: 57 }).length, 1); // here something stands beside it
});

test('letters that the picture hides from the finder are looked for by their colour', async () => {
  const asked = [];
  const reader = new BoxReader({ async read(image, o) {
    asked.push(Boolean(o.findIn));
    if (image.strokes === 'plain' || o.findIn) return { lines: [row('ティラノスクリプト', 52, 67, 374)], recogniser: 'main' };
    return { lines: [{ ...row('A', 213, 0, 620, 208, 0.77), color: { fg: [10, 11, 12], bg: [63, 71, 69], contrast: 58, spread: 22 } }], recogniser: 'main' };
  } });
  assert.equal((await reader.read(Object.assign(picture(20), { strokes: 'plain' }))).text, 'ティラノスクリプト');
  assert.equal((await reader.read(picture(20))).text, 'ティラノスクリプト');
  assert.deepEqual(asked, [false, false, true]);
  assert.equal((await reader.read(picture(0))).text, ''); // no letters there: no second try
  assert.equal(asked.length, 4);
});

test('a short name that the finder has overlooked is looked for where names usually stand', async () => {
  const BLUE = { fg: [143, 208, 255], bg: [60, 75, 72], contrast: 150, spread: 10 }, name = (text) => ({ ...row(text, 52, 20, text.length * 20), color: BLUE });
  let now = [], strip = [], areas = 0;
  const reader = new BoxReader({ async read() { return { lines: now, recogniser: 'main' }; }, async readIn(image, area) { areas++; assert.ok(area.x >= 0 && area.y >= 0 && area.h < 100); return strip; } });
  const read = async (rows, inStrip = []) => { now = rows; strip = inStrip; const f = await reader.read(picture(20, 700, 160)); return `${f.speaker}: ${f.text}`; };
  // Nothing is known about names yet.
  assert.equal(await read([row('It was a dark night in the harbour.', 52, 66, 560)]), ': It was a dark night in the harbour.');
  assert.equal(areas, 0);
  assert.equal(await read([name('Hauptmann'), row('So you have come after all.', 52, 66, 460)]), 'Hauptmann: So you have come after all.');
  assert.equal(await read([name('Mara'), row('I said that I would come.', 52, 66, 440)]), 'Mara: I said that I would come.');
  assert.equal(await read([row('どこへ行くの？', 52, 66, 190)], [name('ミラ')]), 'ミラ: どこへ行くの？');
  assert.equal(areas, 1);
  // Nobody speaks here, and what is found in that strip lies elsewhere or is a single letter.
  assert.equal(await read([row('The door falls shut behind them.', 52, 66, 540)], [{ ...name('Inn'), x: 160 }]), ': The door falls shut behind them.');
  assert.equal(await read([row('Then it is quiet again.', 52, 66, 400)], [name('I')]), ': Then it is quiet again.');
});

test('a row that cannot be read makes the reader look for another script, but not for ever', async () => {
  const asked = [];
  let strange = true;
  const reader = new BoxReader({ async read(image, { recogniser }) { asked.push(recogniser); return { lines: [row('Huraldur', 34, 25, 120)], recogniser: 'main', strange }; } });
  for (let i = 0; i < 12; i++) await reader.read(picture(0));
  assert.deepEqual(asked.slice(0, 5), Array(5).fill('auto'));
  assert.deepEqual(asked.slice(5), Array(7).fill('main'));
  strange = false;
  await reader.read(picture(0));
  strange = true;
  await reader.read(picture(0));
  await reader.read(picture(0));
  assert.equal(asked.at(-1), 'auto');
});

test('what stays while the lines change is not part of them, a line that is being typed out is', () => {
  const f = new Fixtures(), names = new Set(['Sylvie']), menu = row('Back History Skip Auto', 445, 160, 320, 18), name = row('Sylvie', 238, 0, 100);
  const read = (...texts) => f.without([name, ...texts.map((t, i) => row(t, 265, 44 + i * 30, 500, 28)), menu], names).map((l) => l.text);
  for (const second of ['but', 'but today I', 'but today I just could not', 'but today I just could not concentrate on it.']) assert.equal(read("Professor Eileen's lectures are interesting,", second).length, 4);
  read('Hi there! How was class?');
  assert.deepEqual(read('Sure! Let us go home.'), ['Sylvie', 'Sure! Let us go home.']);
  assert.deepEqual(read("Professor Eileen's lectures are interesting,", 'but today was different.'), ['Sylvie', "Professor Eileen's lectures are interesting,", 'but today was different.']);
  // Found in two pieces this time.
  assert.deepEqual(f.without([name, row('Are you going home now?', 265, 44, 300), row('Back History', 445, 160, 120, 18), row('Skip Auto', 590, 160, 175, 18)], names).map((l) => l.text), ['Sylvie', 'Are you going home now?']);
  // Somebody else speaks for the first time, in the place where the first name has stood all along.
  assert.deepEqual(f.without([row('Eileen', 245, 0, 80), row('Have you done your homework?', 265, 44, 300)], names).map((l) => l.text), ['Eileen', 'Have you done your homework?']);
});

test('a question above a selection that moves to and fro is no button', () => {
  const f = new Fixtures(), none = new Set(), D = (y) => row('D', 59, y, 23, 23), asked = row('Do you want to save?', 54, 96, 322), yes = row('Yes', 94, 140, 57), no = row('No', 95, 186, 53);
  for (let n = 0; n < 6; n++) for (const y of [143, 189]) {
    const left = f.without([asked, yes, no, D(y)].sort((a, b) => a.y - b.y), none).map((l) => l.text);
    assert.ok(left.includes('Do you want to save?') && left.includes('D'), `${n}: ${left}`);
  }
  // The next lines stand in the same place.
  assert.deepEqual(f.without([row('Captain', 53, 41, 194), row('Where shall we go?', 53, 95, 300), row('To the old harbour.', 53, 140, 280)], none).map((l) => l.text), ['Captain', 'Where shall we go?', 'To the old harbour.']);
});

test('where other lines come and go, nothing is taken for a button', () => {
  const f = new Fixtures(), none = new Set(), read = (...texts) => f.without(texts.map((t, i) => row(t, 54, 50 + i * 45, t.length * 16)), none).map((l) => l.text);
  read('So you have come after all.', 'I had given up hope.');
  read('Well then, let us see', 'what I can offer you today.');
  for (const goods of [['Rope', 'Lantern', 'Bread'], ['Iron sword', 'Leather armour', 'Round shield'], ['Healing herbs', 'Antidote', 'Book of spells'], ['Old map', 'Compass', 'Spyglass']]) assert.deepEqual(read('What would you like to buy?', ...goods), ['What would you like to buy?', ...goods]);
  assert.deepEqual(read('Thank you, come again!', 'And take care on the road.'), ['Thank you, come again!', 'And take care on the road.']);
});

test('buttons are noticed as well below lines that are typed out behind a name', () => {
  const f = new Fixtures(), names = new Set(['Sylvie']), name = row('Sylvie', 238, 0, 100), menu = row('Save Load Auto', 445, 160, 320, 18), place = (t) => row(t, 20, 0, t.length * 14, 24);
  const type = (text, where = 'Old harbour') => { let left; for (let n = 0; n <= text.length; n += 4) left = f.without([name, ...(n ? [row(text.slice(0, n), 265, 44, n * 14)] : []), menu, place(where)], names).map((l) => l.text); return left; };
  type('I have not seen him for days, have you?'); type('Then we must go and look for him now.'); type('Perhaps he is still in the library.');
  assert.deepEqual(type('Come on, before it gets dark again!!'), ['Sylvie', 'Come on, before it gets dark again!!']);
  // The sign with the name of the place changes. Nothing but signs has ever stood there.
  assert.deepEqual(type('Here we are, and nobody is there, or?', 'Library'), ['Sylvie', 'Here we are, and nobody is there, or']);
});
