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
  for (const r of list) for (let k = 0; k * 13 < r.w - 12; k++) if (r.text[k] !== ' ') fill(110 + k * 13, r.y + 6, 115 + k * 13, r.y + 26, r.color.fg);
  const signs = {
    triangle: (x, y, c) => { for (let k = 0; k < 16; k++) fill(x + k, y - 9 + k * 0.56, x + k + 1, y + 9 - k * 0.56, c); },
    disc: (x, y, c) => { for (let k = 0; k < 16; k++) { const r = Math.sqrt(64 - (k - 7.5) ** 2); fill(x + k, y - r, x + k + 1, y + r, c); } },
    quote: (x, y, c) => fill(x + 4, y - 12, x + 12, y - 5, c),
    dot: (x, y, c) => fill(x + 5, y - 2, x + 9, y + 2, c),
  };
  /** The text finder takes a sign close to the text for a part of the row, so the box begins there. */
  const sign = (kind, i, { x = 88, c = WHITE, part = true } = {}) => { signs[kind](x, list[i].y + 16, c); if (part) list[i] = { ...list[i], x: x - 2, w: list[i].x + list[i].w - x + 2 }; };
  return { image, list, sign, fill };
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
  // A row that opens with a bracket seems to begin further to the right, so the others are not looked at for a pointer.
  const quoted = board(['「知ってるか？', '北の森に', '魔女が出るらしいぞ」']);
  quoted.sign('triangle', 1);
  assert.equal(earlyRows(quoted.image, quoted.list).length, 1);
  for (const r of [quoted.list[1], quoted.list[2]]) r.x -= 15;
  assert.deepEqual(earlyRows(quoted.image, [quoted.list[0], { ...quoted.list[1], x: quoted.list[2].x }, quoted.list[2]]), []);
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

test('what the frame takes in from around the box is no pointer', () => {
  const image = { width: 600, height: 160, data: new Uint8ClampedArray(600 * 160 * 4) }, list = rows('Ash takes 5 damage.', 'Ash defends.', 'Mira casts Heal.').map((r) => ({ ...r, x: 80 }));
  const paint = (x0, x1, y0, y1, c) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) image.data.set([...c, 255], (y * 600 + x) * 4); };
  paint(0, 600, 0, 160, DARK);
  // Left of the border there is a light thing of the scene, at the height of the second row only.
  paint(14, 17, 0, 160, [200, 210, 255]); paint(0, 14, list[1].y + 4, list[1].y + 28, [230, 190, 120]);
  assert.equal(pointed(image, list), null);
  assert.equal(answers(list, { image }), null);
  // A hand inside the box still counts, and what is outside does not hide it.
  paint(42, 66, list[2].y + 6, list[2].y + 26, [220, 40, 40]);
  assert.equal(pointed(image, list), list[2]);
  // The same scene around a box without a border
  paint(14, 17, 0, 160, DARK); paint(42, 66, list[2].y, list[2].y + 32, DARK);
  assert.equal(pointed(image, list), null);
  // A small line in front of each answer is not the border: the hand stands left of it.
  paint(0, 14, 0, 160, DARK); for (const r of list) paint(62, 65, r.y, r.y + r.h, [200, 210, 255]);
  paint(30, 54, list[1].y + 6, list[1].y + 26, [220, 40, 40]);
  assert.equal(pointed(image, list), list[1]);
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
  const kept = remember(list, null, 600, answers(list, { image }));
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

test('the longest answer does not swallow the one below it, wherever the selection stands', () => {
  const question = 'Has anybody been here?', list = ['(Lie) I have never seen that man before in my life', '(Truth) He came here two nights ago', 'Who wants to know that?'];
  const picture = { data: new Uint8ClampedArray(900 * 220 * 4), width: 900, height: 220 };
  for (const [n] of list.entries()) for (const reach of [0, 420]) {
    const lines = rows(question, ...list.map((t, i) => (i === n ? [t, { fg: YELLOW }] : t)));
    assert.deepEqual(shown(answers(lines, { image: picture, reach })), [question, ...list], `answer ${n + 1}, the dialogue has reached ${reach}`);
  }
  // Where the dialogue has come as far, there was no room left for the next word, so this answer has two rows.
  const long = ['What do you want here?', 'I have come a long way to ask you about the old', 'Tower in the north.', 'Nothing. Farewell.'], lines = rows(long[0], [long[1], { fg: YELLOW }], [long[2], { fg: YELLOW }], long[3]);
  assert.deepEqual(shown(answers(lines, { image: picture, reach: lines[1].x + lines[1].w + 6 })), [long[0], `${long[1]} ${long[2]}`, long[3]]);
  // What goes on with a small letter goes on in any case.
  const small = [long[0], long[1].replace(' old', ''), 'old tower in the north.', long[3]], other = rows(small[0], [small[1], { fg: YELLOW }], [small[2], { fg: YELLOW }], small[3]);
  assert.deepEqual(shown(answers(other, { image: picture })), [small[0], `${small[1]} ${small[2]}`, small[3]]);
});

test('an arrow shows where an answer begins, even if the one above it reaches the edge', () => {
  const list = ['この村のことをもっと教えてくれ', '何か食べ物を売ってくれないか', '宿屋はどこにありますか'];
  for (const [kind, seen] of [['triangle', true], ['disc', false]]) {
    const { image, list: lines, sign } = board(list); sign(kind, 1, { part: false });
    const found = answers(lines, { image }); assert.equal(Boolean(found), seen, kind);
    if (seen) assert.equal(shown(found)[0], list[0]);
  }
  // The edge of a table that shines through the dark box is much fainter than the letters.
  const { image: room, list: said, sign: edge } = board(['ずっと待っていたのに、どうして', '来てくれなかったの']); edge('triangle', 1, { part: false, c: [80, 25, 30] });
  assert.equal(answers(said, { image: room }), null);
  // A row that goes on with a small letter begins no answer, whatever stands in front of it: a piece of another window, for example.
  const { image, list: lines, sign } = board(['It was only when I heard them leave', 'that I looked up from my book.']); sign('triangle', 1, { part: false });
  assert.equal(answers(lines, { image }), null);
});

test('entries that all begin with a small letter are no sentence that goes on', () => {
  const list = ['wandering shock ring', 'wandering affluent ring', 'goblin warrens']; for (const n of [0, 1, 2]) assert.deepEqual(shown(answers(rows(...list.map((t, i) => (i === n ? [t, { fg: YELLOW }] : t))))), list, `${n}`);
  assert.equal(answers(rows('You have to bring me the', ['golden crown of Arkon', { fg: YELLOW }], 'before the sun goes down')), null);
});

test('Japanese and Chinese answers of nearly the same length stay apart', () => {
  const chosen = (list, n) => { const { image, list: lines, fill } = board(list.map((t, i) => (i === n ? [t, { fg: YELLOW }] : t))); return { image, lines, fill }; };
  // Two characters shorter than the longest one: a sentence would have gone on there.
  for (const list of [['何の用だ？', 'この村のことを教えてください', '何か買いたいのですが', '宿屋はどこにありますか'], ['你想做什么？', '我想打听一下这个村子的所有事情', '我想买点东西带在路上用', '请问附近有没有便宜的旅店']])
    for (const way of [[1, 2, 3, 1], [3, 2, 3]]) { // at first two of them may look like one answer in two rows, but not any more once one of the two has been selected
      let before = null;
      for (const [k, n] of way.entries()) { const { image, lines } = chosen(list, n), found = answers(lines, { image, before }); if (k) assert.deepEqual(shown(found), list, `${list[0]} ${way}, ${n}`); before = remember(lines, before, image.width, found); }
    }
  // An answer in two rows that are coloured one after the other remains one answer.
  const two = ['何の用だ？', '昔この村に住んでいたという老人のことを', 'くわしく教えてください', 'さようなら'], step = (colours, before) => { const { image, list: lines } = board(two.map((t, i) => (colours.includes(i) ? [t, { fg: YELLOW }] : t))), found = answers(lines, { image, before }); return [found, remember(lines, before, image.width, found)]; };
  const [, first] = step([1], null), [found, second] = step([1, 2], first), [last] = step([3], second);
  for (const f of [found, last]) assert.deepEqual(shown(f), [two[0], two[1] + two[2], two[3]]);
  // Equally long, but one of them has another colour from the first letter to the last, and the question above it has ended.
  const same = ['どうする？', '宿屋はどこにありますか', '何か食べ物を売ってくれ']; const { image, lines } = chosen(same, 1); assert.deepEqual(shown(answers(lines, { image })), same);
  // In the middle of a sentence only some words of a row are coloured.
  const told = chosen(['彼が探しているというのは遠い昔', '伝説の黄金の冠と宝石だったらしい', 'と村のみんなは今でも話している'], 1), r = told.lines[1];
  told.fill(108, r.y, 108 + 5 * 13, r.y + 32, DARK); for (let k = 0; k < 5; k++) told.fill(110 + k * 13, r.y + 6, 115 + k * 13, r.y + 26, WHITE);
  assert.equal(answers(told.lines, { image: told.image }), null);
});

test('a coloured row in the middle of a sentence is no answer, even if there was room left beside it', () => {
  /** The rows in a wide box, every letter a block in the colour of its row. */
  const seen = (list) => { const all = rows(...list), { image, fill } = board(all.map((r) => r.text)); fill(0, 0, image.width, image.height, DARK); for (const r of all) for (let x = r.x; x < r.x + r.w - 4; x += 13) fill(x, r.y + 6, x + 7, r.y + 26, r.color.fg); return answers(all, { image, reach: 560 }); };
  for (const list of [
    ['Take this road to the', ['northern gate', { fg: YELLOW }], 'and wait there for me.'], ['Only the brave', ['Captain Harkon', { fg: YELLOW }], 'can help you now.'],
    ['Please bring me some', ['red mushrooms', { fg: YELLOW }], 'from the forest behind the mill.'], ['Press and hold', ['the left button', { fg: YELLOW }], 'to draw your bow.'],
    ['Bring mir bitte den', ['silbernen Schlüssel', { fg: YELLOW }], 'aus der alten Mühle.'], ['Отнеси это письмо', ['старому рыбаку', { fg: YELLOW }], 'у северных ворот.'],
  ]) assert.equal(seen(list), null, list[0]);
  // Answers have a colour of their own as well, but none of them needs the next one.
  assert.deepEqual(shown(seen(['Take the road', ['Open the northern gate', { fg: YELLOW }], 'Wait here']))?.length, 3);
  assert.deepEqual(shown(seen(['What now?', 'Take the road.', ['Open the northern gate.', { fg: YELLOW }], 'Wait here.']))?.length, 4);
});

test('a whole answer may end like a sentence that goes on', () => {
  const lists = [['你要和我一起去吗？', '是的', '不是'], ['可以帮我一个忙吗？', '好的', '没空', '再说吧'], ['どこへ行きますか？', '北へ', '南へ'], ['Was willst du tun?', 'Komm mit', 'Bleib hier'], ['What is it that you want from me?', 'Someone to talk to', 'Something to eat'], ['Will you help me?', 'Of course', '...no.'], ['What will you do?', 'Tell him the truth', '(say nothing.)']];
  for (const [question, ...list] of lists) for (const look of [{ fg: YELLOW }, { bg: BLUE }]) for (const chosen of list.keys()) assert.deepEqual(shown(answers(rows(question, ...list.map((t, i) => (i === chosen ? [t, look] : t))), { reach: 700 })), [question, ...list], `${question} ${list[chosen]}`);
  // But these are sentences, though there was room left beside the first row.
  for (const [a, b, c] of [['You will find the', 'Golden Crown', 'in the old mill.'], ['Nobody but', 'Mara', 'knows the way.'], ['Bring mir', 'drei Heilkräuter', 'aus dem Wald.'], ['村の中央に', '古い井戸', 'があります。']]) assert.equal(answers(rows(a, [b, { fg: YELLOW }], c), { reach: 700 }), null, `${a} ${b} ${c}`);
});

test('a sentence below a question or a label is not cut into answers because one of its rows is coloured', () => {
  const lists = [[['知ってるか？', '北の森に', '魔女が出るらしいぞ'], 1], [['え？', '竜の鱗を', '集めているの？'], 1], [['你听说了吗？', '村长的', '女儿不见了'], 1], [['그거 알아?', '북쪽 숲을', '조심해야 해'], 1], [['Where is it?', 'You have to speak with', 'Elder Rowan'], 2], [['Really?', 'You want to fight with', 'Captain Harkon?'], 2]];
  for (const [texts, coloured] of lists) assert.equal(answers(rows(...texts.map((t, i) => (i === coloured ? [t, { fg: YELLOW }] : t))), { reach: 700 }), null, texts.join(' / '));
});

test('an answer of two rows stays in one piece, whatever its first row ends with', () => {
  const lists = [['どうする？', ['昔この村に住んでいた老人に', 'ついてくわしく聞く'], ['村長の家へ行く'], ['何もしない']], ['你想怎么做？', ['我想和你一起去找村长的', '女儿'], ['我还有别的事情']], ['어떻게 하시겠습니까?', ['숲 속에 사는 마녀를', '찾아가 본다'], ['마을에 남는다']], ['What will you do?', ['Tell me more about the war with', 'Arkon'], ['Say nothing']], ['Was willst du tun?', ['Ich gehe lieber mit', 'Kapitän Harkon'], ['Nichts']]];
  for (const [question, ...list] of lists) for (const chosen of list.keys()) {
    const seen = shown(answers(rows(question, ...list.flatMap((a, k) => a.map((t) => (k === chosen ? [t, { fg: YELLOW }] : t)))), { reach: 900 }));
    assert.deepEqual(seen?.map((t) => t.replaceAll(' ', '')), [question, ...list.map((a) => a.join(''))].map((t) => t.replaceAll(' ', '')), `${question} ${list[chosen].join(' / ')}`);
  }
});

test('answers beside each other keep their order, though one reaches further down than the other', () => {
  const at = (text, x, y, h) => ({ ...row(text, 0, { x, h }), y });
  for (const list of [['Accept', 'Decline'], ['OK', 'Cancel'], ['Buy', 'Sell', 'Leave']]) for (const by of [-4, 4]) assert.deepEqual(shown(answers([at('What will you do now?', 60, 20, 34), ...list.map((t, i) => at(t, 100 + 230 * i, 110 + (i ? 0 : by), 32))])), ['What will you do now?', ...list]);
});

test('a light in the scene that is read as a letter is no answer', () => {
  const WHITE = { fg: [240, 240, 240], bg: [20, 20, 30], spread: 40 }, YELLOW = { fg: [255, 226, 139], bg: [20, 20, 30], spread: 40 };
  const said = [{ text: 'Captain', conf: 1, x: 28, y: 23, w: 108, h: 37, color: YELLOW }, { text: "Then carry her. It's not that deep:", conf: 0.98, x: 29, y: 67, w: 406, h: 35, color: WHITE }];
  const light = { text: '6', conf: 0.91, x: 893, y: 86, w: 7, h: 6, color: YELLOW };
  assert.equal(answers([...said, light]), null);
  assert.equal(answers([said[1], light]), null);
  // A pattern in the picture that is taken for a huge letter does not make short answers look like lights.
  const huge = { text: 'A', conf: 0.77, x: 213, y: 0, w: 620, h: 208, color: { fg: [10, 11, 12], bg: [63, 71, 69], spread: 22 } };
  const short = [{ text: 'Do you agree?', conf: 1, x: 28, y: 23, w: 190, h: 35, color: WHITE }, { text: 'Yes', conf: 1, x: 60, y: 67, w: 42, h: 35, color: YELLOW }, { text: 'No', conf: 1, x: 60, y: 111, w: 34, h: 35, color: WHITE }];
  assert.deepEqual(answers([...short, huge])?.list.map((b) => b.text), ['Do you agree?', 'Yes', 'No']);
  // "……" is a usual answer, though its letters are low. It needs no translation and is left standing in the picture.
  const dots = [{ text: 'Did you do it?', conf: 1, x: 28, y: 23, w: 190, h: 35, color: WHITE }, { text: 'Yes.', conf: 1, x: 60, y: 67, w: 60, h: 35, color: YELLOW }, { text: '……', conf: 0.95, x: 60, y: 125, w: 62, h: 8, color: WHITE }];
  assert.deepEqual(answers(dots)?.list.map((b) => b.text), ['Did you do it?', 'Yes.']);
  assert.deepEqual(answers([{ ...dots[1], text: '▶ Yes.', x: 30, w: 90 }, dots[2]])?.list.map((b) => b.mark + b.text), ['▶ Yes.']);
});

test('something bright beside a page of a novel does not make it a choice', () => {
  const width = 1000, height = 420, image = { width, height, data: new Uint8ClampedArray(width * height * 4) }, page = ['Wait. Did you hear that?', 'I hear nothing. You have been awake for two days.', 'There it is again!', 'All right. Stay behind me.', 'How many? Three. One of them is limping.', 'The box. It has to be.', 'You would be surprised. Give me the rope.'];
  for (let i = 0; i < width * height; i++) image.data.set([...DARK, 255], i * 4);
  const light = (i) => { for (let y = 26 + i * 40; y < 46 + i * 40; y++) for (let x = 20; x < 40; x++) image.data.set([255, 170, 60, 255], (y * width + x) * 4); };
  light(4);
  assert.equal(answers(rows(...page), { image }), null);
  assert.ok(answers(rows('What now?', ...page.slice(3, 6)), { image: { ...image, data: (() => { image.data.fill(20); light(2); return image.data; })() } }), 'three answers of two sentences each still are one');
  assert.ok(answers(rows(...page.map((t, i) => [t, { fg: i === 2 ? YELLOW : WHITE }])), {}), 'one of them has another colour');
});
