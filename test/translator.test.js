import test from 'node:test';
import assert from 'node:assert/strict';
import { alreadyIn, fromLocale, script } from '../src/shared/languages.js';
import { broken, calls, dialogueMessages, readAnswer, signs, singlePrompt, tidy, unwrap } from '../src/shared/prompt.js';
import { PLACES, mentions, Translator } from '../src/main/translator.js';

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
  assert.equal(tidy('史莱姆攻击!\n灰受伤', 'zh', true), '史莱姆攻击！\n灰受伤', 'rows that the game has as well stay');
  assert.equal(tidy('史莱姆攻击!\n灰受伤', 'zh'), '史莱姆攻击！灰受伤');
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

test('a line from memory does not show the name untranslated', async () => {
  const engine = fakeEngine({ 'Kalenz: Done!': '卡伦兹：完成了！' });
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'Done!', speaker: 'Kalenz' });
  t.setTarget('en');
  t.setTarget('zh'); // the names are gone, the lines are still there
  assert.equal((await t.line({ text: 'Done!', speaker: 'Kalenz' })).name, '卡伦兹');
});

test('after a correction by hand nothing old comes back from memory', async () => {
  const answers = { 'Kalenz: Done!': '卡伦兹：完成了！' }, engine = fakeEngine(answers);
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'Done!', speaker: 'Kalenz' });
  t.names.set('Kalenz', { to: '凯伦斯', fixed: true });
  t.corrected();
  answers['Kalenz: Done!'] = '搞定了！';
  const { text, name, cached } = await t.line({ text: 'Done!', speaker: 'Kalenz' });
  assert.deepEqual([text, name, cached], ['搞定了！', '凯伦斯', undefined]);
  assert.equal(engine.asked[1].at(-1).content, '凯伦斯：');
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

test('the engine need not read the list of people again when the conversation is shortened and nobody new has come', async () => {
  const ready = [], asked = [];
  const engine = { async *stream(messages, options) { (options.max_tokens === 1 ? ready : asked).push({ top: messages[0].content.split('\n\n下面是')[0], reuse: options.n_cache_reuse }); const [, who] = messages.findLast((m) => m.role === 'user').content.split('\n').at(-1).match(/^(\w+):/) ?? []; yield who ? `${{ Wren: '雷恩', Mira: '米拉', Tom: '汤姆' }[who]}：好。` : '好。'; } };
  const t = new Translator(engine, { target: 'zh' });
  t.names.set('Wren', { to: '雷恩' }).set('Mira', { to: '米拉' });
  const talk = async (from, to, who) => { for (let i = from; i < to; i++) { await t.line({ text: `Line number ${i}.`, speaker: who[i % who.length] }); while (t.preparing) await new Promise((r) => setTimeout(r, 1)); } };
  await talk(0, 40, ['Wren', 'Mira', 'Mira']);
  assert.ok(ready.length >= 2, 'it was shortened');
  assert.equal(new Set([...ready, ...asked].map((x) => x.top)).size, 1, 'whoever spoke last does not change the order');
  assert.ok([...ready, ...asked].every((x) => x.reuse > 0), 'a line that comes at once and breaks off the getting ready moves what is kept itself');
  await talk(40, 80, ['Tom', 'Mira']);
  assert.match(ready.at(-1).top, /Tom（汤姆）/, 'somebody new is added');
});

/** An engine with places of its own for several conversations. Reading something new takes as long as the test wants: see `read`. */
function slowEngine() {
  const asked = [], waiting = [];
  return {
    asked, lines: () => asked.filter((x) => x.kind === 'line'), read: () => { for (const go of waiting.splice(0)) go(); },
    async *stream(messages, { max_tokens, signal, slot = 0 }) {
      const text = messages.at(-1).role === 'assistant' ? messages.at(-2).content : messages.at(-1).content, [, who] = text.split('\n').at(-1).match(/^(\w+):/) ?? [];
      const ask = { kind: max_tokens > 1 ? 'line' : messages.length === 1 ? 'empty' : 'ready', slot, top: messages[0].content.split('\n\n下面是')[0], length: messages.length };
      asked.push(ask);
      if (ask.kind === 'ready') await new Promise((go) => { waiting.push(go); signal?.addEventListener('abort', () => { ask.stopped = true; go(); }); });
      yield who ? `${{ Wren: '雷恩', Mira: '米拉', Tom: '汤姆' }[who]}：好。` : '好。';
    },
  };
}
const moment = (ms = 90) => new Promise((r) => setTimeout(r, ms));

test('when somebody new has come, the old conversation goes on until the engine has read the new beginning', async () => {
  const engine = slowEngine(), t = new Translator(engine, { target: 'zh' }), say = (i, speaker) => t.line({ text: `Line number ${i}.`, speaker });
  for (let i = 0; i < 15; i++) await say(i, i % 2 ? 'Wren' : 'Mira');
  await moment();
  const ready = engine.asked.at(-1);
  assert.deepEqual([ready.kind, ready.slot], ['ready', 4], 'it is read in another place');
  assert.match(ready.top, /Mira（米拉）/);
  assert.ok(ready.length < 10, 'only the last lines go with it');

  await say(15, 'Wren');
  assert.ok(ready.stopped, 'a line comes first');
  assert.deepEqual([engine.lines().at(-1).slot, /Mira（米拉）/.test(engine.lines().at(-1).top)], [0, false]);
  assert.ok(engine.lines().at(-1).length > 30, 'the old conversation is still whole');

  await moment();
  assert.equal(engine.asked.at(-1).kind, 'ready', 'and afterwards it is read on');
  engine.read(); await moment(20);
  assert.deepEqual([engine.asked.at(-1).kind, engine.asked.at(-1).slot], ['empty', 0], 'the old one gives back its place');
  await say(16, 'Mira');
  assert.deepEqual([engine.lines().at(-1).slot, /Mira（米拉）/.test(engine.lines().at(-1).top)], [4, true]);
  assert.equal(t.history.length, 6);

  for (let i = 17; i < 26; i++) await say(i, i % 3 ? 'Tom' : 'Mira');
  await moment();
  assert.match(engine.asked.at(-1).top, /Mira（米拉）[^]*Tom（汤姆）$/, 'who is new comes last, so that the rest need not be read again');
  assert.equal(engine.asked.at(-1).slot, 0);
});

test('in a scene without any pause the list is renewed all the same, and a conversation that has been forgotten does not come back', async () => {
  const engine = slowEngine(), t = new Translator(engine, { target: 'zh' }), say = (i, speaker) => t.line({ text: `Line number ${i}.`, speaker });
  for (let i = 0; i < 24; i++) await say(i, i % 2 ? 'Wren' : 'Mira');
  assert.ok(Math.max(...engine.lines().map((x) => x.length)) <= 2 * 20 + 2);
  assert.match(engine.lines().at(-1).top, /Mira（米拉）/);
  for (let i = 24; i < 32; i++) await say(i, 'Tom');
  await moment();
  assert.equal(engine.asked.at(-1).kind, 'ready', 'somebody new again');
  t.forget(); engine.read(); await moment(20);
  assert.equal(t.history.length, 0);
  await say(40, 'Tom');
  assert.equal(engine.lines().at(-1).length, 2, 'nothing but the line and the name in front of the answer');
});

test('translating the whole screen leaves both places of the conversation alone', async () => {
  assert.deepEqual(PLACES.texts.filter((slot) => PLACES.conversation.includes(slot)), []);
  const engine = slowEngine(), t = new Translator(engine, { target: 'zh' });
  for (let i = 0; i < 15; i++) await t.line({ text: `Line number ${i}.`, speaker: i % 2 ? 'Wren' : 'Mira' });
  await moment(); engine.read(); await moment(20);
  assert.equal(t.slot, 4);
  const before = engine.asked.length;
  await Promise.all(PLACES.texts.map((slot) => t.single(`Sign number ${slot}`, { slot })));
  await t.single('Another sign');
  assert.ok(engine.asked.slice(before).every((x) => x.slot !== t.slot && x.slot !== 0), 'otherwise the next line would have to wait until everything has been read again');
});

test('if the engine has no room for both conversations, the new one takes over at once', async () => {
  const engine = slowEngine(), t = new Translator(engine, { target: 'zh' });
  t.reset({ terms: Array.from({ length: 60 }, (_, i) => [`Crystal of the ${i}th tower`, `第${i}座塔的水晶`]) });
  for (let i = 0; i < 15; i++) await t.line({ text: `Line number ${i}.`, speaker: i % 2 ? 'Wren' : 'Mira' });
  assert.deepEqual([t.slot, t.history.length, t.next], [4, 4, null]);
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

test('"Me" is put in front of the answer, but is nobody\'s name elsewhere', async () => {
  const engine = fakeEngine({ 'Me: Good...': 'Хорошо...', 'Menu of the day': 'Меню дня', 'Ashes to Ash': 'Пепел Эшу' });
  const t = new Translator(engine, { target: 'ru' });
  assert.equal((await t.line({ text: 'Good...', speaker: 'Me' })).name, 'Я');
  assert.equal(engine.asked[0].at(-1).content, 'Я:');
  t.names.set('Ash', { to: 'Эш' });
  await t.single('Menu of the day');
  assert.ok(!engine.asked[1][0].content.includes('Reference'));
  await t.single('Ashes to Ash');
  assert.match(engine.asked[2][0].content, /Ash translates to Эш/);
});

test('names are looked for as whole words', () => {
  assert.equal(mentions('Ashes to ashes', 'Ash'), false);
  assert.equal(mentions('Ashes for Ash!', 'Ash'), true);
  assert.equal(mentions('アッシュの家', 'アッシュ'), true);
  assert.equal(mentions('', 'Ash'), false);
});

test('says who is spoken to where the language makes a difference', async () => {
  const lines = { 'Tom: Hey.': 'Том: Привет.', 'Mara (to Tom): Hey, Tom.': 'Мара (Тому): Привет, Том.', 'Tom (to Mara): You were right.': 'Ты была права.', 'Ash (to Tom): Evening.': 'Эш: Добрый вечер.', 'Mara (to Tom): Tom, are you ready?': 'Том, ты готов?', 'Tom (to Mara): You were right. Again.': 'Ты была права. Опять.' };
  const engine = fakeEngine(lines), t = new Translator(engine, { target: 'ru' });
  await t.line({ text: 'Hey.', speaker: 'Tom' });
  assert.equal((await t.line({ text: 'Hey, Tom.', speaker: 'Mara' })).text, 'Привет, Том.');
  assert.equal(t.names.get('Mara').to, 'Мара', 'the listener is no part of the name');
  assert.equal((await t.line({ text: 'You were right.', speaker: 'Tom' })).text, 'Ты была права.');
  await t.line({ text: 'Evening.', speaker: 'Ash' });
  assert.equal((await t.line({ text: 'Tom, are you ready?', speaker: 'Mara' })).text, 'Том, ты готов?', 'called by name');
  assert.ok(engine.asked.at(-1).some((m) => m.content === 'Tom (to Mara): You were right.'), 'earlier lines stay as they were');
  const zh = fakeEngine({ 'Tom: Hey.': '汤姆：嘿。', 'Mara: Hey.': '玛拉：嘿。', 'Tom: You were right.': '你说得对。' }), u = new Translator(zh, { target: 'zh' });
  for (const [speaker, text] of [['Tom', 'Hey.'], ['Mara', 'Hey.'], ['Tom', 'You were right.']]) await u.line({ speaker, text });
  assert.ok(!JSON.stringify(zh.asked).includes('(to'));
});

test('notices when somebody is called by name', () => {
  assert.ok(calls('Ash, two of the usual.', 'Ash'));
  assert.ok(calls('Good night, Ash!', 'Ash'));
  assert.ok(calls('Wait. Gerrick, no!', 'Sir Gerrick'));
  assert.ok(calls('アッシュさん、いつものを二つ。', 'アッシュ'));
  assert.ok(!calls('Ash saw it herself.', 'Ash'));
  assert.ok(!calls('Ashes, everywhere.', 'Ash'));
});

test('translates the names of people who are only talked about', async () => {
  const engine = fakeEngine({ "Ash: Give it to Wren's Captain.": '阿什：把它交给Wren的船长。', 'Wren: Hello.': '雷恩：你好。', 'Ash: Where is Wren?': '雷恩在哪儿？', 'Ash: On Steam.': '在Steam上。', 'Steam: Hello.': 'Steam：你好。', 'Ash: Wren again!': '又是雷恩！', 'Ash: Give it to Wren.': 'Ash: Gib es Wren.' });
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: "Give it to Wren's Captain.", speaker: 'Ash' });
  assert.equal(t.names.has('Wren'), false, 'not while somebody may be waiting');
  await t.learnMentioned();
  assert.equal(t.names.get('Wren').to, '雷恩');
  assert.equal(t.names.has('Captain'), false, 'has been translated');
  await t.line({ text: 'Where is Wren?', speaker: 'Ash' });
  const asked = engine.asked.at(-1).map((m) => m.content);
  assert.match(asked.join('\n'), /把它交给雷恩的船长/, 'earlier lines, too');
  assert.equal(asked[0], engine.asked[0][0].content, 'the beginning stays as the engine has read it, or the next line would have to wait');
  await t.line({ text: 'On Steam.', speaker: 'Ash' });
  await t.learnMentioned();
  assert.equal(t.names.has('Steam'), false, 'written like that in Chinese as well');
  assert.equal(t.untranslated.size, 0, 'and not asked again');
  t.forget();
  await t.line({ text: 'Wren again!', speaker: 'Ash' });
  assert.match(engine.asked.at(-1)[0].content, /Wren（雷恩）/, 'in the list once the conversation starts over');
  const de = new Translator(engine, { target: 'de' });
  await de.line({ text: 'Give it to Wren.', speaker: 'Ash' });
  await de.learnMentioned();
  assert.equal(de.names.has('Wren'), false, 'the same letters: nothing to do');
});

test('the main character has no name on the screen, but may be a woman', async () => {
  const engine = fakeEngine({ 'I was so tired.': 'Я так устала.', 'Sylvie (to the narrator): You look tired.': 'Сильви: Ты выглядишь уставшей.', 'I was alone.': 'Я была одна.' });
  const t = new Translator(engine, { target: 'ru' });
  t.names.set('', { gender: 'f', fixed: true });
  await t.line({ text: 'I was so tired.' });
  assert.match(engine.asked.at(-1)[0].content, /I \(the narrator\): female/);
  assert.equal((await t.line({ text: 'You look tired.', speaker: 'Sylvie' })).text, 'Ты выглядишь уставшей.');
  await t.line({ text: 'I was alone.' });
  assert.ok(!JSON.stringify(engine.asked.at(-1)).includes('()'), 'the empty name appears nowhere');

  const me = fakeEngine({ 'Me: I was so tired.': 'Я: Я так устала.', 'Sylvie (to Me): You look tired.': 'Сильви: Ты выглядишь уставшей.' }), u = new Translator(me, { target: 'ru' });
  u.names.set('', { gender: 'f', fixed: true });
  await u.line({ text: 'I was so tired.', speaker: 'Me' });
  assert.match(me.asked.at(-1)[0].content, /Me \(Я\): female/);
  assert.equal((await u.line({ text: 'You look tired.', speaker: 'Sylvie' })).text, 'Ты выглядишь уставшей.');

  const zh = fakeEngine({ 'I was so tired.': '我好累。' }), v = new Translator(zh, { target: 'zh' });
  v.names.set('', { gender: 'f' });
  await v.line({ text: 'I was so tired.' });
  assert.ok(!zh.asked.at(-1)[0].content.includes('narrator'), 'makes no difference in Chinese');
});

test('where a game leaves out "I", the line itself says who speaks', async () => {
  const engine = fakeEngine({ 'the narrator (a woman): すごく疲れてた。': 'Я так устала.', 'シルヴィ (to the narrator): 寝てないの？': 'Сильви: Ты не спала?', 'the narrator (a woman): 眠れなかった。': 'Я: Не могла уснуть.' });
  const t = new Translator(engine, { target: 'ru' });
  t.names.set('', { gender: 'f', fixed: true }).set('シルヴィ', { gender: 'f', fixed: true });
  t.source = 'ja';
  assert.equal((await t.line({ text: 'すごく疲れてた。' })).text, 'Я так устала.');
  assert.deepEqual(engine.asked.at(-1).at(-1), { role: 'assistant', content: 'Я:' });
  assert.equal((await t.line({ text: '寝てないの？', speaker: 'シルヴィ' })).text, 'Ты не спала?');
  const said = await t.line({ text: '眠れなかった。' });
  assert.deepEqual([said.speaker, said.name, said.text], ['', '', 'Не могла уснуть.'], 'the player sees nothing of the label');
  assert.deepEqual(engine.asked.at(-1).map((m) => m.content.split('\n').at(-1)), ['the narrator (a woman): すごく疲れてた。', 'Я: Я так устала.', 'シルヴィ (to the narrator): 寝てないの？', 'Сильви: Ты не спала?', 'the narrator (a woman): 眠れなかった。', 'Я:']);

  // A game that shows no names at all: anybody may have said it. The same where the player has not said who the main character is, and in English, which says "I".
  for (const [source, text, names] of [['ja', 'すごく疲れてた。', [['', { gender: 'f' }]]], ['ja', 'すごく疲れてた。', [['シルヴィ', { gender: 'f' }]]], ['en', 'I was so tired.', [['', { gender: 'f' }], ['Mara', { gender: 'f' }]]]]) {
    const plain = fakeEngine({ [text]: 'Я так устала.' }), u = new Translator(plain, { target: 'ru' });
    for (const [name, v] of names) u.names.set(name, { ...v, fixed: true });
    u.source = source;
    assert.equal((await u.line({ text })).text, 'Я так устала.');
    assert.ok(!plain.asked.at(-1).at(-1).content.includes('Я:'));
  }
});

test('what is heard may have been said by anybody, so it is not given to the main character', async () => {
  const engine = fakeEngine({ 'the narrator (a woman): 早く起きた。': 'Я: Проснулась ни свет ни заря.', '俺はもう疲れた。': 'Я уже устал.', 'シルヴィ (to the narrator): おはよう。': 'Сильви: Доброе утро.', 'the narrator (a woman): 俺はもう疲れた。': 'Я: Я уже устала.', 'Good morning, everybody!': 'Доброе утро всем!' });
  const t = new Translator(engine, { target: 'ru' }), last = () => engine.asked.at(-1).map((m) => m.content.split('\n').at(-1));
  t.names.set('', { gender: 'f', fixed: true }).set('シルヴィ', { gender: 'f', fixed: true });
  t.source = 'ja';
  await t.line({ text: '早く起きた。' });
  assert.equal((await t.line({ text: '俺はもう疲れた。', heard: true })).text, 'Я уже устал.');
  assert.deepEqual(last(), ['the narrator (a woman): 早く起きた。', 'Я: Проснулась ни свет ни заря.', '俺はもう疲れた。']);
  assert.equal((await t.line({ text: 'おはよう。', speaker: 'シルヴィ' })).text, 'Доброе утро.');
  assert.deepEqual(last().slice(2, 5), ['俺はもう疲れた。', 'Я уже устал.', 'シルヴィ (to the narrator): おはよう。'], 'nor later on');
  // The same words in the text of the game are hers.
  assert.equal((await t.line({ text: '俺はもう疲れた。' })).text, 'Я уже устала.');
  // Something in English, for example in the menu of the game.
  assert.equal((await t.line({ text: 'Good morning, everybody!' })).text, 'Доброе утро всем!');
});

test('an answer to choose from knows the conversation, but does not become part of it', async () => {
  const engine = fakeEngine({ 'Mara: What do you want?': '米拉: 你想要什么？', 'I am looking for a boat.': '我在找一艘船。', 'Tom: This way.': '汤姆: 这边走。' });
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'What do you want?', speaker: 'Mara' });
  assert.equal(await t.answer('I am looking for a boat.'), '我在找一艘船。');
  assert.match(JSON.stringify(engine.asked.at(-1)), /What do you want/);
  assert.equal(await t.answer('No'), '否');
  assert.equal(engine.asked.length, 2, 'the usual words need no model');
  await t.line({ text: 'This way.', speaker: 'Tom' });
  assert.doesNotMatch(JSON.stringify(engine.asked.at(-1)), /boat/);
});
