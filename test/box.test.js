import test from 'node:test';
import assert from 'node:assert/strict';
import { Translator } from '../src/main/translator.js';

/** Stands in for the model: answers from a table, letter by letter, and keeps what it was asked. */
function setup(answers, { target = 'zh', slow = 0 } = {}) {
  const asked = [], lines = [], broken = { times: 0 };
  const t = new Translator({
    async *stream(messages, { signal } = {}) {
      const last = messages.findLast((m) => m.role === 'user').content.split('\n').at(-1);
      asked.push(last);
      if (broken.times-- > 0) throw new Error('the engine has stopped');
      for (const letter of answers[last] ?? '？') {
        await new Promise((r) => setTimeout(r, slow));
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
        yield letter;
      }
    },
  }, { target });
  t.source = 'en';
  t.on('line', (e) => lines.push(e.original));
  return { t, asked, lines, broken };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const WORDS = { 'Come along, this way!': '来吧，这边走！', 'Can you hear me?': '你听得到我吗？', 'Well, tell you what.': '那么，听我说。', 'Here we are.': '我们到了。' };

test('a sentence that joins the others is translated alone', async () => {
  const { t, asked, lines } = setup(WORDS), seen = [];
  assert.equal((await t.box({ text: 'Come along, this way!' })).text, '来吧，这边走！');
  const out = await t.box({ text: 'Come along, this way! Can you hear me?', onText: (x) => seen.push(x) });
  assert.equal(out.text, '来吧，这边走！你听得到我吗？');
  assert.deepEqual(asked, ['Come along, this way!', 'Can you hear me?']);
  assert.equal(seen[0], '来吧，这边走！', 'what is known already stands there at once');
  assert.ok(seen.every((x) => x.startsWith('来吧，这边走！')));
  assert.deepEqual(lines, ['Come along, this way!', 'Can you hear me?'], 'each is listed once');
});

test('when the oldest sentence is pushed out, the others need no new translation', async () => {
  const { t, asked } = setup(WORDS), seen = [];
  await t.box({ text: 'Come along, this way!' });
  await t.box({ text: 'Come along, this way! Can you hear me?' });
  t.away();
  assert.equal((await t.box({ text: 'Can you hear me?', onText: (x) => seen.push(x) })).text, '你听得到我吗？');
  assert.deepEqual(seen, ['你听得到我吗？']);
  assert.equal((await t.box({ text: 'Can you hear me? Well, tell you what.' })).text, '你听得到我吗？那么，听我说。');
  assert.equal(asked.length, 3);
});

test('two sentences translated in one go can go one by one', async () => {
  const { t, asked } = setup({ 'Come along, this way! Can you hear me?': '来吧，这边走！你听得到我吗？', 'Here we are.': '我们到了。' });
  await t.box({ text: 'Come along, this way! Can you hear me?' });
  assert.equal((await t.box({ text: 'Can you hear me? Here we are.' })).text, '你听得到我吗？我们到了。');
  assert.equal(asked.length, 2);
});

test('where nothing tells which part of a translation belongs to which sentence, it stays whole', async () => {
  const { t, asked } = setup({ 'Come along, this way! Now, please.': '现在请跟我来这边！', 'Here we are.': '我们到了。' });
  await t.box({ text: 'Come along, this way! Now, please.' });
  assert.equal((await t.box({ text: 'Come along, this way! Now, please. Here we are.' })).text, '现在请跟我来这边！我们到了。');
  assert.equal((await t.box({ text: 'Now, please. Here we are.' })).text, '现在请跟我来这边！我们到了。', 'better a sentence too many than none');
  assert.equal(asked.length, 2);
});

test('if one of them has gone before that translation is finished, what is left is translated by itself', async () => {
  const { t, asked, lines } = setup({ 'Come along, this way! Now, please.': '现在请跟我来这边！', 'Now, please.': '现在，请吧。', 'Here we are.': '我们到了。' }, { slow: 5 });
  t.stacks = true;
  const first = t.box({ text: 'Come along, this way! Now, please.' });
  await wait(15); t.away();
  assert.equal((await t.box({ text: 'Now, please. Here we are.' })).text, '现在，请吧。我们到了。');
  assert.equal(await first, null);
  assert.deepEqual(asked, ['Come along, this way! Now, please.', 'Now, please.', 'Here we are.']);
  assert.deepEqual(lines, ['Come along, this way! Now, please.', 'Here we are.'], 'nothing is listed twice');
});

test('a translation under way is finished when its sentence still stands there', async () => {
  const { t, asked } = setup(WORDS, { slow: 5 }), seen = [];
  const first = t.box({ text: 'Come along, this way!' });
  await wait(15);
  const second = t.box({ text: 'Come along, this way! Can you hear me?', onText: (x) => seen.push(x) });
  assert.equal(await first, null);
  assert.equal((await second).text, '来吧，这边走！你听得到我吗？');
  assert.deepEqual(asked, ['Come along, this way!', 'Can you hear me?']);
  assert.ok(seen[0].length < 7 && seen[0].length > 0, 'as far as it had come');
});

test('another text does not wait for the translation of the one before', async () => {
  const { t, asked, lines } = setup(WORDS, { slow: 20 });
  const first = t.box({ text: 'Come along, this way!' });
  await wait(30);
  assert.equal((await t.box({ text: 'Here we are.' })).text, '我们到了。');
  assert.equal(await first, null);
  assert.deepEqual(lines, ['Here we are.']);
  assert.equal(asked.length, 2);
});

test('when a text goes away its translation ends, but not in a game that moves its sentences up', async () => {
  const { t, lines } = setup(WORDS, { slow: 3 });
  const first = t.box({ text: 'Come along, this way!' });
  await wait(5);
  t.away();
  assert.equal(await first, null);
  await t.box({ text: 'Come along, this way! Can you hear me?' });
  t.away();
  await t.box({ text: 'Can you hear me?' }); // so this is such a game
  const third = t.box({ text: 'Can you hear me? Here we are.' });
  await wait(5);
  t.away();
  await third;
  assert.equal(lines.at(-1), 'Here we are.');
});

test('a better reading: only the piece with the wrong letter is translated again', async () => {
  const { t, asked } = setup({ ...WORDS, 'Can yøu hear me?': '你能听见吗？' });
  await t.box({ text: 'Come along, this way!' });
  await t.box({ text: 'Come along, this way! Can yøu hear me?' });
  assert.equal((await t.box({ text: 'Come along, this way! Can you hear me?', corrects: true })).text, '来吧，这边走！你听得到我吗？');
  assert.deepEqual(asked, ['Come along, this way!', 'Can yøu hear me?', 'Can you hear me?']);
  assert.deepEqual(t.history.map((h) => h.text), ['Come along, this way!', 'Can you hear me?']);
});

test('the same words from somebody else are another line', async () => {
  const { t, asked } = setup({ 'Tom: Yes.': '汤姆：是的。', 'Ann: Yes. I do.': '安：是的。我愿意。' });
  await t.box({ text: 'Yes.', speaker: 'Tom' });
  assert.equal((await t.box({ text: 'Yes. I do.', speaker: 'Ann' })).text, '是的。我愿意。');
  assert.equal(asked.length, 2);
});

test('after a failure the sentence is tried again', async () => {
  const { t, broken } = setup(WORDS);
  await t.box({ text: 'Come along, this way!' });
  broken.times = 1;
  await assert.rejects(t.box({ text: 'Come along, this way! Can you hear me?' }), /stopped/);
  assert.equal((await t.box({ text: 'Come along, this way! Can you hear me?' })).text, '来吧，这边走！你听得到我吗？');
});

test('names corrected by hand: everything on display is translated afresh', async () => {
  const { t, asked } = setup(WORDS);
  await t.box({ text: 'Come along, this way!' });
  t.corrected();
  await t.box({ text: 'Come along, this way!', corrects: true });
  assert.equal(asked.length, 2);
});

test('the name of the game becomes known while its first line is being translated', async () => {
  const { t } = setup(WORDS, { slow: 3 }), first = t.box({ text: 'Come along, this way!' });
  await wait(5);
  t.reset({ game: 'My Game' });
  assert.equal((await first)?.text, '来吧，这边走！');
});

test('a text in the player\'s own language is left alone', async () => {
  const { t, lines } = setup(WORDS);
  const out = await t.box({ text: '来吧，这边走！' });
  assert.equal(out.same, true);
  assert.deepEqual(lines, []);
});

test('a line that begins with the same short word as the one before is a new line', async () => {
  const { t, asked, lines } = setup({ 'What? No!': '什么？不！', 'What? You do not know?': '什么？你不知道？' });
  await t.box({ text: 'What? No!' });
  t.away();
  await t.box({ text: 'What? You do not know?' });
  assert.deepEqual(asked, ['What? No!', 'What? You do not know?']);
  assert.deepEqual(lines, asked, 'the list shows it from its first word');
  assert.equal(t.stacks, false);
});

test('the same line once more does not make it a game that moves its sentences up', async () => {
  const { t } = setup(WORDS);
  for (let i = 0; i < 3; i++) { await t.box({ text: 'Come along, this way!' }); t.away(); }
  assert.equal(t.stacks, false);
  await t.box({ text: 'Come along, this way! Here we are.' });
  assert.equal(t.stacks, true);
});

test('a conversation that has been shortened does not make it one either', async () => {
  const { t, asked } = setup(WORDS);
  let text, before;
  do { before = t.history.length; text = `This is line number ${asked.length}.`; await t.box({ text }); } while (t.history.length > before);
  await t.box({ text: `${text} Here we are.` }); // joins it while it stands there, as when somebody goes on speaking
  assert.equal(asked.at(-1), 'Here we are.');
  assert.equal(t.stacks, false);
});

/** Three messages of a battle, each in a row of its own. */
const ROWS = ['The slime attacks', 'Ash takes 5 damage', 'Ash defends'], rows = (list) => list.map((text, i) => ({ letters: text.match(/[\p{L}\p{N}]/gu).length, begins: i > 0 }));

test('messages without full stops are sent below each other, and each keeps its own translation', async () => {
  const { t, asked } = setup({ 'Ash defends': '艾什在防守', 'Mira casts Heal': '米拉施放治疗' }), sent = [];
  const stream = t.engine.stream; t.engine.stream = (messages, o) => { sent.push(messages.at(-1).content.split('\n\n').at(-1)); return messages.at(-1).content.includes('slime') ? (async function* () { yield '史莱姆发起攻击\n艾什受到5点伤害\n艾什在防守'; })() : stream(messages, o); };
  assert.equal((await t.box({ text: ROWS.join(' '), rows: rows(ROWS) })).text, '史莱姆发起攻击\n艾什受到5点伤害\n艾什在防守');
  const next = [...ROWS.slice(1), 'Mira casts Heal'];
  assert.equal((await t.box({ text: next.join(' '), rows: rows(next) })).text, '艾什受到5点伤害\n艾什在防守\n米拉施放治疗');
  assert.deepEqual(sent, [ROWS.join('\n'), 'Mira casts Heal']);
  assert.deepEqual(asked, ['Mira casts Heal']);
});

test('if one of the messages is missing in the answer, they are translated one by one', async () => {
  const words = { 'The slime attacks': '史莱姆发起攻击', 'Ash takes 5 damage': '艾什受到5点伤害', 'Ash defends': '艾什在防守' }, { t, asked } = setup(words), stream = t.engine.stream;
  let first = true;
  t.engine.stream = (messages, o) => { if (!first) return stream(messages, o); first = false; return (async function* () { yield '史莱姆发起攻击\n艾什在防守'; })(); };
  assert.equal((await t.box({ text: ROWS.join(' '), rows: rows(ROWS) })).text, Object.values(words).join('\n'));
  assert.deepEqual(asked, ROWS);
  assert.deepEqual(t.history.map((h) => h.text), ROWS, 'the incomplete answer does not stay in the conversation');
});
