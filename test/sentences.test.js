import test from 'node:test';
import assert from 'node:assert/strict';
import { behind, carryOver, mayEnd, paired, sentences, stillThere, units } from '../src/shared/sentences.js';

test('a text is taken apart into its sentences', () => {
  for (const [text, ...list] of [
    ['Oh, wait! I\'ve got it! You know what would help?', 'Oh, wait!', 'I\'ve got it!', 'You know what would help?'],
    ['The looming uncertainty? Why don\'t we wait for a moment', 'The looming uncertainty?', 'Why don\'t we wait for a moment'],
    ['「行くぞ。」彼はそう言った。もう遅い！', '「行くぞ。」', '彼はそう言った。', 'もう遅い！'],
    ['你来了？我等了很久。', '你来了？', '我等了很久。'],
    ['¿Dónde está? ¡Allí!', '¿Dónde está?', '¡Allí!'],
    ['Он ушёл. «Когда?» Вчера.', 'Он ушёл.', '«Когда?»', 'Вчера.'],
    ['알았어. 가자!', '알았어.', '가자!'],
    ['Well... Now what?', 'Well...', 'Now what?'],
  ]) assert.deepEqual(sentences(text), list, text);
});

test('a full stop inside a sentence does not end it', () => {
  for (const text of ['I saw Mr. Smith at the gate.', 'J. R. Smith wrote it.', 'It weighs 3.5 pounds.', '"Stop!" she cried.', 'Well... maybe.', '私は……知りません。', '...Come here.', 'Nie wiem... może jutro.', '']) assert.deepEqual(sentences(text), text ? [text] : [], text);
});

test('each sentence gets its translation if there are as many of them', () => {
  assert.deepEqual(paired(['Do you know? It is red.'].flatMap(sentences), '你知道吗？它是红色的。'), ['你知道吗？', '它是红色的。']);
  assert.equal(paired(['Come here.', 'Now!'], '现在就过来！'), null); // two have become one
  assert.equal(paired(['Who is there?', 'Tom.'], '汤姆。那是谁？'), null); // turned round
});

const entry = (text, out, n = 1) => ({ text, out, n });
const shape = (list) => list.map((p) => p.out ?? `new: ${p.text}`);
test('what still stands there keeps its translation', () => {
  const before = [entry('Come along, this way!', 'a'), entry('Can you hear me?', 'b'), entry('Well, tell you what.', 'c')];
  const now = (text, exactly) => shape(carryOver(before, units(text), exactly));
  assert.deepEqual(now('Come along, this way! Can you hear me? Well, tell you what. Here we are.'), ['a', 'b', 'c', 'new: Here we are.'], 'one more');
  assert.deepEqual(now('Can you hear me? Well, tell you what.'), ['b', 'c'], 'the oldest one has gone');
  assert.deepEqual(now('Well, tell you what. Here we are. Look!'), ['c', 'new: Here we are.', 'new: Look!'], 'pushed out by new ones');
  assert.deepEqual(now('Come along, this way! Well, tell you what.'), ['a', 'c'], 'a short one between them has gone');
  assert.deepEqual(now('Come along, this way! Can you hear me? Well, tell yøu what.'), ['a', 'b', 'c'], 'a letter misread');
  assert.deepEqual(now('Come along, this way! Can you hear me? Well, tell yøu what.', true), ['a', 'b', 'new: Well, tell yøu what.'], 'a better reading');
  assert.deepEqual(now('Something else. Can you see me?'), ['new: Something else.', 'new: Can you see me?'], 'another line');
});

test('of the oldest entry only the end may be left', () => {
  const before = [entry('The looming uncertainty of it all drives me mad. Come along now.', 'ab', 2), entry('Look!', 'c')];
  const now = (text) => shape(carryOver(before, units(text)));
  assert.deepEqual(now('of it all drives me mad. Come along now. Look! There.'), ['ab', 'c', 'new: There.'], 'a row of it has gone');
  assert.deepEqual(now('Come along now. Look!'), ['ab', 'c'], 'a sentence of it has gone');
  assert.deepEqual(now('now. Look!'), ['new: now.', 'c'], 'one word may stand anywhere');
});

test('sentences of a translation stand behind each other as the language wants it', () => {
  assert.equal(behind('你好。', '走吧。', 'zh'), '你好。走吧。');
  assert.equal(behind('史莱姆攻击', '英雄受伤', 'zh'), '史莱姆攻击 英雄受伤');
  assert.equal(behind('Hallo.', 'Komm.', 'de'), 'Hallo. Komm.');
  assert.equal(behind('', 'Komm.', 'de'), 'Komm.');
});

const row = (text, begins = false, y = 0) => ({ x: 20, y, w: 10 * text.length, h: 30, letters: text.match(/[\p{L}\p{N}]/gu).length, begins });
test('a row that begins anew on purpose begins a sentence, even without full stops', () => {
  const cut = (...rows) => units(rows.map(([t]) => t).join(' '), rows.map(([t, b]) => row(t, b))).map((u) => `${u.row ? '/' : ''}${u.text}`);
  assert.deepEqual(cut(['The slime attacks']), ['The slime attacks']);
  assert.deepEqual(cut(['The slime attacks'], ['Ash takes 5 damage', true], ['Ash defends', true]), ['The slime attacks', '/Ash takes 5 damage', '/Ash defends']);
  assert.deepEqual(cut(['Wait. Who is it?'], ['“Me.” Tom?', true]), ['Wait.', 'Who is it?', '/“Me.”', 'Tom?']);
  assert.deepEqual(cut(['He never thought that'], ['Tom would come.', false]), ['He never thought that Tom would come.'], 'the row was full');
  assert.deepEqual(units('「行くぞ」「おう」', [row('「行くぞ」'), row('「おう」', true)]).map((u) => u.text), ['「行くぞ」', '「おう」']);
});

test('of what has just been read, the sentences known already are shown again at once', () => {
  const rows = [row('Can you hear me? Well,', false, 10), row('tell you what.', false, 50), row('Here we', true, 90)], found = { text: 'Can you hear me? Well, tell you what. Here we', rows, box: { x: 20, y: 10, w: 240, h: 110 } };
  const known = (...texts) => stillThere(texts.map((text) => ({ text })), found);
  const again = known('Come along!', 'Can you hear me?', 'Well, tell you what.');
  assert.equal(again.text, 'Can you hear me? Well, tell you what.');
  assert.deepEqual(again.box, { x: 20, y: 10, w: 220, h: 70 }, 'without the row that is being typed');
  assert.deepEqual(known('Can you hear me?').box, { x: 20, y: 10, w: 220, h: 30 });
  assert.equal(known('Come along!'), null);
  assert.equal(known('Well, tell you what.'), null, 'something new stands above it');
  assert.equal(stillThere([{ text: 'Can you hear me?' }], { text: 'Can you hear me?' }).text, 'Can you hear me?');
});

test('messages without full stops are paired by their rows', () => {
  assert.deepEqual(paired(['The slime attacks', 'Ash takes 5 damage'], '史莱姆发起攻击\n阿什受到5点伤害'), ['史莱姆发起攻击', '阿什受到5点伤害']);
});

test('where a message without a full stop may end', () => {
  for (const [row, next] of [['The slime attacks', 'Ash takes 5 damage'], ['スライムのこうげき', 'アッシュは5のダメージをうけた'], ['さびたカギをてにいれた', 'とびらにはカギがかかっている'], ['会心の一撃', 'スライムを倒した'], ['史莱姆发起攻击', '灰受到5点伤害'], ['슬라임의 공격이다', '애쉬는 피했다'], ['HP 12', 'MP 8']]) assert.equal(mayEnd(row, next), true, `${row} | ${next}`);
  for (const [row, next] of [['He gave the lamp to', 'Tom'], ['The slime attacks', 'the old lamp'], ['ここで見', 'つかったら計画が全部無駄になる'], ['さびたカギを', 'てにいれた'], ['扉を開けて', '中に入った'], ['宝箱から', '銀の指輪が出てきた'], ['银色的', '戒指'], ['애쉬는', '피했다'], ['마을에', '도착했다']]) assert.equal(mayEnd(row, next), false, `${row} | ${next}`);
});
