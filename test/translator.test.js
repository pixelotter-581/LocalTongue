import test from 'node:test';
import assert from 'node:assert/strict';
import { alreadyIn, fromLocale, script } from '../src/shared/languages.js';
import { broken, dialogueMessages, readAnswer, signs, singlePrompt, tidy, unwrap } from '../src/shared/prompt.js';
import { Translator } from '../src/main/translator.js';

/** Stands in for the model: answers from a table and keeps what it was asked. */
function fakeEngine(answers) {
  const asked = [];
  return {
    asked,
    async *stream(messages, { signal } = {}) {
      asked.push(messages);
      const last = messages.findLast((m) => m.role === 'user').content.split('\n').at(-1);
      const answer = answers[last] ?? '？';
      for (let i = 0; i < answer.length; i += 3) {
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
        await new Promise((r) => setTimeout(r, 1));
        yield answer.slice(i, i + 3);
      }
    },
  };
}

test('guesses the player\'s language from the system', () => {
  assert.equal(fromLocale('zh-CN'), 'zh');
  assert.equal(fromLocale('zh-Hant-HK'), 'zh-TW');
  assert.equal(fromLocale('pt-BR'), 'pt');
  assert.equal(fromLocale('sw'), 'en');
});

test('tells writing systems apart', () => {
  assert.equal(script('その通りでしょう！'), 'japanese');
  assert.equal(script('Мы опоздали'), 'cyrillic');
  assert.equal(script('120 / 450'), 'none');
  assert.equal(alreadyIn('我们太晚了', 'zh'), true);
  assert.equal(alreadyIn('その通り', 'zh'), false);
  assert.equal(alreadyIn('We are too late', 'es'), false);
});

test('builds a running script and starts the answer with a known name', () => {
  const names = new Map([['Kalenz', { to: '卡伦兹' }], ['Asheviere', { to: '艾什维尔', gender: 'f' }]]);
  const { messages, prefix } = dialogueMessages({
    text: 'Done!', speaker: 'Kalenz', target: 'zh', names, people: [{ name: 'Asheviere', to: '艾什维尔', gender: 'f' }],
    history: [{ speaker: 'Asheviere', text: 'Go.', translation: '去吧。' }],
  });
  assert.equal(prefix, '卡伦兹：');
  assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant']);
  assert.match(messages[0].content, /Asheviere（艾什维尔）：女/);
  assert.ok(messages[0].content.endsWith('Asheviere: Go.'));
  assert.equal(messages[1].content, '艾什维尔：去吧。');
  assert.equal(messages[2].content, 'Kalenz: Done!');
});

test('separates name and line in the answer, also while it is still arriving', () => {
  assert.deepEqual(readAnswer('卡伦兹：完成了！', { speaker: 'Kalenz' }), { name: '卡伦兹', text: '完成了！' });
  assert.equal(readAnswer('卡伦', { speaker: 'Kalenz' }).pending, true);
  assert.deepEqual(readAnswer('卡伦兹：完成了！', { speaker: 'Kalenz', prefix: '卡伦兹：' }), { name: '', text: '完成了！' });
  assert.equal(readAnswer('完成了！', { speaker: 'Kalenz' }).text, '完成了！');
});

test('repairs punctuation and spots runaway answers', () => {
  assert.equal(tidy('我们太晚了,药效过去了!', 'zh'), '我们太晚了，药效过去了！');
  assert.equal(tidy('造成 1,200 点伤害', 'zh'), '造成 1,200 点伤害');
  assert.equal(tidy('“Готово!”', 'ru'), 'Готово!');
  assert.equal(broken('走走走走走走走走走走走走走走', 'Go'), true);
  assert.equal(broken('我们太晚了。', 'We are too late.'), false);
});

test('uses the official wording for single texts, with terms', () => {
  assert.equal(singlePrompt('New Game', 'zh'), '将以下文本翻译为简体中文，注意只需要输出翻译后的结果，不要额外解释：\n\nNew Game');
  assert.match(singlePrompt('Wren', 'de', [['Wren', 'Wren']]), /^Reference the following translations:\nWren translates to Wren\n\nTranslate the following text into German\./);
});

test('learns a name once, keeps context and reuses repeated lines', async () => {
  const engine = fakeEngine({ 'Kalenz: Done!': '卡伦兹：完成了！', 'Kalenz: Go!': '走！' });
  const t = new Translator(engine, { target: 'zh' });
  const shown = [];
  assert.deepEqual({ ...(await t.line({ text: 'Done!', speaker: 'Kalenz', onText: (x) => shown.push(x) })), ms: 0 }, { text: '完成了！', speaker: 'Kalenz', name: '卡伦兹', ms: 0 });
  assert.ok(shown.length > 0 && !shown.some((x) => x.includes('卡')), 'the name never appears as part of the line');
  assert.equal(t.names.get('Kalenz').to, '卡伦兹');
  assert.equal((await t.line({ text: 'Go!', speaker: 'Kalenz' })).text, '走！');
  assert.equal(engine.asked[1].at(-1).content, '卡伦兹：');
  assert.equal((await t.line({ text: 'Done!', speaker: 'Kalenz' })).cached, true);
  assert.equal(engine.asked.length, 2);
});

test('a cancelled line gives null and leaves no trace', async () => {
  const engine = fakeEngine({ 'We are too late.': '我们来得太晚了，一切都已经结束了。' });
  const t = new Translator(engine, { target: 'zh' });
  const stop = new AbortController();
  const p = t.line({ text: 'We are too late.', signal: stop.signal });
  stop.abort();
  assert.equal(await p, null);
  assert.equal(t.history.length, 0);
});

test('starts over with a few lines when the conversation gets long', async () => {
  const answers = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Line number ${i}.`, `第${i}句。`]));
  const engine = fakeEngine(answers);
  const t = new Translator(engine, { target: 'zh' });
  for (let i = 0; i < 40; i++) await t.line({ text: `Line number ${i}.` });
  assert.ok(Math.max(...engine.asked.map((m) => m.length)) <= 2 * 14 + 1);
  assert.ok(t.history.length >= 4);
});

test('lists the people at the top when the script starts over, and leaves the list alone in between', async () => {
  const engine = fakeEngine({ 'Wren: Hello.': '雷恩：你好。', ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`Mira: Line number ${i}.`, `米拉：第${i}句。`])) });
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'Hello.', speaker: 'Wren' });
  for (let i = 0; i < 30; i++) await t.line({ text: `Line number ${i}.`, speaker: 'Mira' });
  const tops = engine.asked.map((m) => m[0].content.split('\n\n下面是')[0]);
  assert.ok(!tops[5].includes('米拉'), 'nothing is added in the middle of a conversation');
  assert.match(tops.at(-1), /Mira（米拉）/);
  assert.match(tops.at(-1), /Wren（雷恩）/);
  assert.ok(new Set(tops).size <= 4, 'the top changes only when the script starts over');
});

test('another language brings its own names', async () => {
  const engine = fakeEngine({ 'Wren: Hello.': '雷恩：你好。' });
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'Hello.', speaker: 'Wren' });
  t.setTarget('de');
  assert.equal(t.names.size, 0);
  assert.equal(t.history.length, 0);
});

test('a misread name label takes the spelling known from the dialogue', async () => {
  const t = new Translator(fakeEngine({}), { target: 'en' });
  await t.line({ text: 'アッシュ、いつものを二つ。', speaker: '店主' });
  await t.line({ text: 'まだ払ってないよ。', speaker: 'アツシュ' });
  await t.line({ text: 'まだだ。', speaker: 'アンナ' });
  assert.deepEqual(t.history.map((h) => h.speaker), ['店主', 'アッシュ', 'アンナ']);
});

test('takes enclosing signs off and puts them back the way the language writes them', async () => {
  const around = (s, target) => { const u = unwrap(s); return [u.text, ...signs(u, target)]; };
  assert.deepEqual(around('(Am I nervous?)', 'zh'), ['Am I nervous?', '（', '）']);
  assert.deepEqual(around('(*Slap*)', 'en'), ['Slap', '(*', '*)']);
  assert.deepEqual(around('「行こう」', 'en'), ['行こう', '“', '”']);
  assert.deepEqual(around('"Go!"', 'ru'), ['Go!', '«', '»']);
  assert.deepEqual(around('(It goes on in the next box', 'zh'), ['It goes on in the next box', '（', '']);
  assert.deepEqual(around('(One) and (two)', 'zh'), ['(One) and (two)', '', '']);
  assert.deepEqual(around('Well... (sigh)', 'zh'), ['Well... (sigh)', '', '']);
  const engine = fakeEngine({ 'Am I nervous?': '我紧张吗？' }), t = new Translator(engine, { target: 'zh' }), shown = [];
  const out = await t.line({ text: '(Am I nervous?)', onText: (x) => shown.push(x) });
  assert.equal(out.text, '（我紧张吗？）');
  assert.ok(shown.every((x) => x.startsWith('（')));
  assert.equal((await t.line({ text: '(Am I nervous?)' })).text, '（我紧张吗？）');
  assert.equal(await t.single('(Am I nervous?)'), '（我紧张吗？）');
});

test('an answer that repeats the line before is asked for again, without context', async () => {
  const engine = fakeEngine({ 'Is this first day on the job jitters?': '这是上班第一天的紧张吗？', "Working here can't be so bad!": '这就是上班第一天的紧张吧？' });
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'Is this first day on the job jitters?' });
  await t.line({ text: "Working here can't be so bad!" });
  assert.equal(engine.asked.length, 3);
  assert.equal(engine.asked[2].length, 1); // the text alone
  await t.line({ text: 'Is this first day on the job jitters?!' }); // nearly the same line may have nearly the same translation
  assert.equal(engine.asked.length, 4);
});

test('a better reading of the same line takes the place of the first one', async () => {
  const t = new Translator(fakeEngine({ 'The ship sànk.': '船沉。', 'The ship sank.': '船沉了。', 'When?': '何时？' }), { target: 'zh' });
  await t.line({ text: 'The ship sànk.' });
  const out = await t.line({ text: 'The ship sank.', corrects: true });
  assert.equal(out.text, '船沉了。');
  assert.deepEqual(t.history.map((h) => h.text), ['The ship sank.']);
  await t.line({ text: 'When?', corrects: true }); // nothing alike before it: nothing is taken back
  assert.equal(t.history.length, 2);
});
