import test from 'node:test';
import assert from 'node:assert/strict';
import { aims, alone, answers, earlyRows, loneSign, otherLook, pointed, remember, wasPointer } from '../src/shared/answers.js';

const WHITE = [240, 240, 240], YELLOW = [255, 214, 60], DARK = [20, 20, 30], BLUE = [40, 70, 160];
const row = (text, i, { fg = WHITE, bg = DARK, x = 60, h = 32 } = {}) => ({ text, x, y: 20 + i * 40, w: Math.max(20, text.length * (/[\u3040-\u9fff]/.test(text) ? 24 : 13)), h, size: 0.75 * h, conf: 0.98, color: { fg, bg, contrast: 200, spread: 2 } });
const rows = (...list) => list.map((t, i) => (Array.isArray(t) ? row(t[0], i, t[1]) : row(t, i)));
const shown = (found) => found && found.list.map((b) => b.mark + b.text);

test('numbered answers below what was said', () => {
  const found = answers(rows('What do you want to know?', '1. Tell me about the village.', '2. Who are you?', '3. Goodbye.'));
  assert.deepEqual(found.list.map((b) => [b.mark, b.text]), [['', 'What do you want to know?'], ['1. ', 'Tell me about the village.'], ['2. ', 'Who are you?'], ['3. ', 'Goodbye.']]);
  assert.deepEqual(found.list.map((b) => b.said), found.list.map((_, i) => i < 1));
});

test('an answer that needs two rows stays in one piece', () => {
  const found = answers(rows('1) I have come a long way to ask you about the', 'lights in the old tower.', '2) Nothing. Farewell.'));
  assert.deepEqual(found.list.map((b) => b.text), ['I have come a long way to ask you about the lights in the old tower.', 'Nothing. Farewell.']);
});

test('one of them has another colour', () => {
  const found = answers(rows('Do you want to save?', ['Yes', { fg: YELLOW }], 'No'));
  assert.deepEqual(shown(found), ['Do you want to save?', 'Yes', 'No']);
  assert.deepEqual(found.list.map((b) => b.said), found.list.map((_, i) => i < 1));
  assert.deepEqual(shown(answers(rows(['Who are you?', { fg: YELLOW }], 'What is this place?', 'Goodbye.'))), ['Who are you?', 'What is this place?', 'Goodbye.']);
});

test('or a bar behind it', () => assert.deepEqual(shown(answers(rows('Buy', ['Sell', { bg: BLUE }], 'Leave'))), ['Buy', 'Sell', 'Leave']));

test('or an arrow in front of it, which stays', () => {
  const found = answers(rows(['▶Tell me more.', { x: 36 }], 'That is enough.'));
  assert.deepEqual(found.list.map((b) => [b.mark, b.text.trim()]), [['▶', 'Tell me more.'], ['', 'That is enough.']]);
});

test('"Yes" is not a person who says "No"', () => {
  for (const [yes, no] of [['Yes', 'No'], ['はい', 'いいえ'], ['Ja', 'Nein']]) {
    assert.deepEqual(shown(answers(rows([yes, { fg: YELLOW }], no))), [yes, no]);
    assert.deepEqual(shown(answers(rows(yes, [no, { fg: YELLOW }]))), [yes, no]);
    assert.equal(answers(rows([yes, { fg: YELLOW }], no)).speaker, '');
  }
  assert.deepEqual(shown(answers(rows(['Attack', { fg: YELLOW }], 'Defend', 'Run'))), ['Attack', 'Defend', 'Run']);
});

test('ordinary dialogue is left alone', () => {
  const none = (...list) => assert.equal(answers(rows(...list)), null, list.join(' / '));
  none(['Mara', { fg: YELLOW }], 'You were right.');
  none(['Mara', { fg: YELLOW }], 'Stop!', 'Who are you?');
  none(['ミラ', { fg: YELLOW }], 'おはよう', '今日は早いね');
  none('Stop!', 'Who are you?');
  none('It was a long way to the', 'village, and nobody spoke.');
  none('You have found the', ['Sword of the Lost King', { fg: YELLOW }], 'in an old chest.');
  none('> You feel tired and want to', 'go home.');
  none('> You found a key.', 'It is rusty.');
  none('这是一把动力装甲级别的沉重登船斧，折叠', ['成一个紧凑的模块。激活以展开。激活以展', { fg: YELLOW }], '开。');
  none(['Mara', { fg: YELLOW }], 'I need your help.', ['Find the crown.', { fg: [120, 230, 120] }]);
  none('Only one row.');
});

test('a name above the choice', () => {
  const found = answers(rows(['Mara', { fg: YELLOW }], 'What shall we do?', '1. Wait.', '2. Go on.'));
  assert.equal(found.speaker, 'Mara');
  assert.deepEqual(found.list.map((b) => b.name), [true, false, false, false]);
  assert.deepEqual(found.list.map((b) => b.said), [true, true, false, false]);
});

test('two short texts beside each other', () => {
  const found = answers([row('Save your progress?', 0), row('Yes', 1), row('No', 1, { x: 320 })]);
  assert.deepEqual(shown(found), ['Save your progress?', 'Yes', 'No']);
});

test('when the look moves on to another row, it was a choice', () => {
  const at = (n) => rows(...['ねえ', 'まって', 'いいよ'].map((t, i) => (i === n ? [t, { fg: YELLOW }] : t)));
  assert.equal(answers(at(0)), null); // may be a name
  assert.ok(answers(at(1)));
  assert.ok(answers(at(0), { before: remember(at(1)) }));
  // Two rows alone may be a name and what that person says. Once the selection has moved from one to the other, they are not, and that is remembered.
  const two = (n) => rows(...['Recon Longbow', 'Barrel'].map((t, i) => (i === n ? [t, { fg: YELLOW }] : t)));
  assert.equal(answers(two(0)), null);
  const once = remember(two(0)), twice = remember(two(1), once);
  assert.deepEqual(answers(two(1), { before: once }).list.map((b) => [b.text, b.name]), [['Recon Longbow', false], ['Barrel', false]]);
  assert.ok(answers(two(1), { before: twice }), 'the next reading, while nothing has changed');
  // The whole text fades in: no choice
  const dim = rows('ねえ', 'まって').map((r) => ({ ...r, color: { ...r.color, fg: [120, 120, 120] } }));
  assert.equal(answers(rows('ねえ', 'まって'), { before: remember(dim) }), null);
});

test('a picture in front of one row', () => {
  const image = { width: 600, height: 160, data: new Uint8ClampedArray(600 * 160 * 4) };
  for (let i = 0; i < image.data.length; i += 4) image.data.set([20, 20, 30, 255], i);
  const list = rows('Stay here', 'Go home').map((r) => ({ ...r, x: 110 }));
  assert.equal(pointed(image, list), null);
  for (let y = 64; y < 86; y++) for (let x = 72; x < 96; x++) image.data.set([220, 40, 40, 255], (y * 600 + x) * 4);
  assert.equal(pointed(image, list), list[1]);
  assert.deepEqual(shown(answers(list, { image })), ['Stay here', 'Go home']);

  // The edge of the box runs in front of all rows, and the question above begins where the hand is.
  for (let y = 0; y < 160; y++) image.data.set([200, 210, 255, 255], (y * 600 + 12) * 4);
  const asked = [{ ...rows('What now?')[0], x: 66 }, ...rows('Stay here', 'Go home').map((r) => ({ ...r, x: 110, y: r.y + 40 }))];
  for (let y = 60; y < 90; y++) for (let x = 70; x < 98; x++) image.data.set([20, 20, 30, 255], (y * 600 + x) * 4);
  for (let y = asked[2].y + 6; y < asked[2].y + 26; y++) for (let x = 72; x < 96; x++) image.data.set([220, 40, 40, 255], (Math.round(y) * 600 + x) * 4);
  assert.equal(pointed(image, asked), asked[2]);
  assert.deepEqual(answers(asked, { image }).list.map((b) => [b.text, b.said]), [['What now?', true], ['Stay here', false], ['Go home', false]]);

  // The row with the hand seems to begin a little too early, because the hand is taken for a part of it. All answers get the same edge.
  const uneven = [asked[0], { ...asked[1], x: 112 }, { ...asked[2], x: 100, w: asked[2].w + 10 }];
  for (let y = asked[2].y; y < asked[2].y + 32; y++) for (let x = 90; x < 100; x++) image.data.set([20, 20, 30, 255], (Math.round(y) * 600 + x) * 4);
  assert.deepEqual(answers(uneven, { image }).list.map((b) => [b.x, b.x + b.w]), [[66, 66 + asked[0].w], [112, 112 + asked[1].w], [112, 110 + asked[2].w]]);

  // The hand was taken for a part of the row. An opening quotation mark that stands further out has the colour of the text and is none.
  const inside = [asked[0], { ...asked[1], x: 110 }, { ...asked[2], x: 71, w: asked[2].w + 39 }];
  assert.equal(pointed(image, inside), inside[2]);
  assert.deepEqual(answers(inside, { image }).list.map((b) => b.x), [66, 110, 110]); // the hand remains visible
  for (let y = asked[2].y + 6; y < asked[2].y + 26; y++) for (let x = 72; x < 96; x++) image.data.set([...WHITE, 255], (Math.round(y) * 600 + x) * 4);
  assert.equal(pointed(image, inside), null);

  // The edge of the box is no pointer, and the arrow in the corner no answer, even if it is read as a number.
  for (let i = 0; i < image.data.length; i += 4) image.data.set(i / 4 % 600 < 6 ? [220, 200, 120, 255] : [20, 20, 30, 255], i);
  const [text, sign] = rows('The survivors of the guard are kept as prisoners.', '7').map((r, i) => ({ ...r, x: i ? 560 : 28 }));
  assert.equal(pointed(image, [text, sign]), null);
  assert.equal(answers([text, sign], { image }), null);
});

/** A dark picture with rows of letters (bars) at x = 110, and a function that draws a sign in front of row i. */
function board(texts) {
  const image = { width: 600, height: 60 + texts.length * 40, data: null };
  image.data = new Uint8ClampedArray(image.width * image.height * 4);
  const fill = (x0, y0, x1, y1, c) => { for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) image.data.set([...c, 255], (y * image.width + x) * 4); };
  fill(0, 0, image.width, image.height, DARK);
  const list = rows(...texts).map((r) => ({ ...r, x: 108 }));
  for (const r of list) for (let k = 0; k * 13 < r.w - 12; k++) if (r.text[k] !== ' ') fill(110 + k * 13, r.y + 6, 118 + k * 13, r.y + 26, WHITE);
  const signs = {
    triangle: (x, y, c) => { for (let k = 0; k < 16; k++) fill(x + k, y - 9 + k * 0.56, x + k + 1, y + 9 - k * 0.56, c); },
    disc: (x, y, c) => { for (let k = 0; k < 16; k++) { const r = Math.sqrt(64 - (k - 7.5) ** 2); fill(x + k, y - r, x + k + 1, y + r, c); } },
    quote: (x, y, c) => fill(x + 4, y - 12, x + 12, y - 5, c),
    dot: (x, y, c) => fill(x + 5, y - 2, x + 9, y + 2, c),
  };
  /** The text finder takes a sign close to the text for a part of the row, so the box begins there. */
  const sign = (kind, i, { x = 88, c = WHITE, part = true } = {}) => { signs[kind](x, list[i].y + 16, c); if (part) list[i] = { ...list[i], x: x - 2, w: list[i].x + list[i].w - x + 2 }; };
  return { image, list, sign };
}

test('an arrow that was read as a letter stands in front of one row only', () => {
  const [asked, yes, no] = rows('Do you want to save?', 'Yes', 'No').map((r, i) => ({ ...r, x: i ? 95 : 54 })), sign = { ...yes, text: 'D', x: 59, y: yes.y + 4, w: 23, h: 23 };
  assert.deepEqual(loneSign([asked, yes, sign, no]), { sign, row: yes });
  assert.equal(loneSign([asked, { ...yes, x: 54 }, no]), null);
  // "I" at the beginning of a sentence: the next row begins below it.
  assert.equal(loneSign(rows(['I', { x: 54 }], 'cannot see it.').map((r, i) => (i ? { ...r, x: 54 } : { ...r, w: 6 })).concat({ ...yes, text: 'think', x: 70, y: 20 })), null);
});

test('a pointer close to the text is found as a part of its row', () => {
  const { image, list, sign } = board(['Stay here', 'Go home', 'Wait']);
  assert.deepEqual(earlyRows(image, list), []);
  sign('triangle', 1);
  const [found, ...more] = earlyRows(image, list);
  assert.equal(more.length, 0);
  assert.equal(found.row, list[1]);
  assert.ok(Math.abs(found.x - 109) <= 2, `the text begins at ${found.x}`);
  const rest = { ...list[1], x: found.x, w: list[1].x + list[1].w - found.x }, all = [list[0], rest, list[2]];
  assert.ok(alone(image, rest, all));
  assert.deepEqual(shown(answers(all, { image, pointer: rest })), ['Stay here', 'Go home', 'Wait']);
  // An opening quotation mark that hangs out to the left stands high in the row.
  const speech = board(['I have never been there.', 'It is too far.']);
  speech.sign('quote', 0);
  assert.deepEqual(earlyRows(speech.image, speech.list), []);
});

test('the first reading tells a pointer from letters and quotation marks', () => {
  for (const [whole, rest] of [['Leave.', 'Leave.'], ['• A magic academy.', 'A magic academy.'], ['•You there', 'You there'], ['– Un jour peut être...', 'Un jour peut être...'], ['・ 塔へ行く', '塔へ行く']]) assert.equal(wasPointer(whole, rest), true, whole);
  for (const [whole, rest] of [['> Leave.', 'Leave.'], ['▶塔へ行く', '塔へ行く'], ['» Partir', 'Partir']]) assert.equal(wasPointer(whole, rest), 'aimed', whole);
  for (const [whole, rest] of [['What now?', 'hat now?'], ['老人', '人'], ['「待て。', '待て。'], ['«Non.', 'Non.'], ['* Hello.', 'Hello.'], ['Mara', ''], ['Leave.', 'eovo']]) assert.equal(wasPointer(whole, rest), false, whole);
  // A small triangle is taken for a quotation mark now and then. Its shape tells.
  for (const points of [true, false]) assert.equal(wasPointer('" Parle-moi de la tour.', 'Parle-moi de la tour.', points), points && 'aimed');
  assert.equal(wasPointer('« Non.', 'Non.', true), false);
});

test('arrows and hands point, bullets and hearts do not', () => {
  for (const [kind, points] of [['triangle', true], ['disc', false], ['dot', false]]) {
    const { image, list, sign } = board(['Stay here', 'Go home']);
    sign(kind, 0, { part: false });
    assert.equal(aims(image, list[0]), points, kind);
  }
});

test('a sign in front of the first of several sentences may be a bullet or an ornament', () => {
  const chosen = (texts, kind, i, before) => { const { image, list, sign } = board(texts); sign(kind, i, { part: false }); return shown(answers(list, { image, before })); };
  const sentences = ['You found a key.', 'It is very old.', 'Better keep it.'];
  assert.equal(chosen(sentences, 'disc', 0), null);
  assert.deepEqual(chosen(sentences, 'triangle', 0), sentences);
  assert.deepEqual(chosen(sentences, 'disc', 1), sentences);
  assert.deepEqual(chosen(['Fight', 'Item', 'Run'], 'disc', 0), ['Fight', 'Item', 'Run']);
  // It was a choice a moment ago, and the heart has only come back to the first answer.
  const { image, list, sign } = board(sentences); sign('disc', 1, { part: false });
  const kept = remember(list, null, 600, answers(list, { image }).texts);
  assert.deepEqual(chosen(sentences, 'disc', 0, kept), sentences);
  // "▶ Mara" above her words, and bullets in front of several rows.
  assert.equal(chosen(['Mara', 'I have waited for you.', 'Where have you been?'], 'triangle', 0), null);
  const two = board(sentences); two.sign('disc', 0, { part: false }); two.sign('disc', 1, { part: false, x: 84, c: YELLOW });
  assert.equal(pointed(two.image, two.list), null);
  assert.equal(answers(two.list, { image: two.image }), null);
});

test('how far the text reaches tells whether an answer goes on in the next row', () => {
  const list = rows(['▶Une orbe luisante', { x: 36 }], 'Traducteurs').map((r) => ({ ...r, w: r.w * 1.6 })), image = { width: 900, height: 0, data: [] };
  assert.deepEqual(answers(list, { image, reach: 800 }).list.map((b) => b.text), ['Une orbe luisante', 'Traducteurs']);
});

test('another answer is selected', () => {
  const a = answers(rows('Buy', ['Sell', { fg: YELLOW }], 'Leave')).list, b = answers(rows('Buy', 'Sell', ['Leave', { fg: YELLOW }])).list;
  assert.equal(otherLook(a, a), false);
  assert.equal(otherLook(a, b), true);
});
