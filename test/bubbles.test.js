// Which words belong into which bubble, and in which order they are translated.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bubbles } from '../src/main/bubbles.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A program around it: the engine needs `slow` ms for a line and puts it in brackets; `shown` is the last state of every bubble. */
function stage({ slow = 5, translate } = {}) {
  const shown = new Map(), asked = [], log = [];
  let time = 0;
  const bubbles = new Bubbles({
    now: () => time, show: (b) => { shown.set(b.id, b); log.push(b); },
    translate: translate ?? (async ({ text, speaker, signal, onText }) => {
      asked.push(text);
      onText(`<${text.slice(0, 2)}`, speaker && `*${speaker}*`);
      await wait(slow);
      return signal.aborted ? null : { text: `<${text}>`, name: speaker && `*${speaker}*`, speaker, ms: slow };
    }),
  });
  return { bubbles, shown, asked, log, texts: () => [...shown.values()].map((b) => b.text), later: (ms) => { time += ms; } };
}

test('a line that has gone before its translation is there keeps its bubble, and all come in their order', async () => {
  const { bubbles, shown, asked, later } = stage({ slow: 20 });
  for (const text of ['Where have you been?', 'Nowhere special.', 'You are lying!']) { bubbles.line({ text, speaker: 'Mara' }); later(300); bubbles.gone(); }
  await bubbles.rest();
  assert.deepEqual([...shown.values()].map((b) => [b.name, b.text, b.done, b.standing]), [['*Mara*', '<Where have you been?>', true, false], ['*Mara*', '<Nowhere special.>', true, false], ['*Mara*', '<You are lying!>', true, false]]);
  assert.equal(asked.length, 3);
});

test('a better reading goes into the same bubble, and the old translation stays until the new one is complete', async () => {
  const { bubbles, shown, log, texts } = stage();
  bubbles.line({ text: 'The tovver is on fire!' });
  await bubbles.rest();
  const { length } = log;
  bubbles.line({ text: 'The tower is on fire!', corrects: true });
  await bubbles.rest();
  assert.deepEqual(texts(), ['<The tower is on fire!>']);
  assert.ok(log.slice(length).every((b) => b.text === '<The tovver is on fire!>' || b.text === '<The tower is on fire!>'), 'no half sentence in between');
  // The name was overlooked at first.
  bubbles.line({ text: 'The tower is on fire!', speaker: 'Tim', corrects: true });
  await bubbles.rest();
  assert.deepEqual([shown.size, shown.get(1).name], [1, '*Tim*']);
});

test('what is typed on goes into the same bubble, and so does a sentence that soon joins it', async () => {
  const { bubbles, texts, asked, later } = stage();
  bubbles.line({ text: '(oh...!' });
  later(400); bubbles.gone(); later(500);
  bubbles.line({ text: '(Oh... I totally forgot my nametag isn\'t ready yet.' });
  later(700);
  bubbles.line({ text: '(Oh... I totally forgot my nametag isn\'t ready yet. I should make one...)' });
  await bubbles.rest();
  assert.deepEqual(texts(), ['<(Oh... I totally forgot my nametag isn\'t ready yet.> <I should make one...)>']);
  assert.equal(asked.filter((t) => t.includes('forgot')).length, 1, 'the first sentence is translated once');
  // Much later another sentence joins the page. Everybody has read the first ones by then.
  later(6000);
  bubbles.line({ text: '(Oh... I totally forgot my nametag isn\'t ready yet. I should make one...) Somebody is coming.' });
  await bubbles.rest();
  assert.deepEqual(texts().slice(1), ['<Somebody is coming.>']);
});

test('where sentences move up in the box, only the new one gets a bubble', async () => {
  const { bubbles, texts, shown, later } = stage();
  const rows = (...list) => ({ text: list.join(' '), rows: list.map((t, i) => ({ letters: t.replace(/[^\p{L}\p{N}]/gu, '').length, begins: i > 0 })) });
  bubbles.line(rows('The slime attacks.', 'Ash is hurt.'));
  await bubbles.rest(); later(1200); bubbles.gone(); later(200);
  bubbles.line(rows('Ash is hurt.', 'Ash defends.'));
  await bubbles.rest(); later(1200); bubbles.gone(); later(200);
  bubbles.line(rows('Ash defends.', 'The slime runs away.'));
  await bubbles.rest();
  assert.equal(shown.size, 3);
  assert.deepEqual(texts().slice(1), ['<Ash defends.>', '<The slime runs away.>']);
  assert.deepEqual([...shown.values()].map((b) => b.standing), [false, true, true]);
});

test('the same text again after a flicker says nothing new, after a look at the menu it is shown once more', async () => {
  const { bubbles, shown, log, asked, later } = stage();
  bubbles.line({ text: 'I have been waiting for you.' });
  await bubbles.rest(); later(900); bubbles.gone(); later(300);
  bubbles.line({ text: 'I have been waiting for you.' });
  await bubbles.rest();
  assert.deepEqual([shown.size, shown.get(1).standing, log.some((b) => b.again)], [1, true, false]);
  bubbles.gone(); later(8000);
  bubbles.line({ text: 'I have been waiting for you.' });
  await bubbles.rest();
  assert.deepEqual([shown.size, log.at(-1).again, asked.length], [1, true, 1]);
  // The same word from somebody else is another line.
  later(4000); bubbles.gone(); later(300);
  bubbles.line({ text: 'I have been waiting for you.', speaker: 'Tim' });
  await bubbles.rest();
  assert.equal(shown.size, 2);
});

test('whoever leafs through the text is not followed line by line', async () => {
  const { bubbles, asked, later } = stage({ slow: 60 });
  for (let i = 0; i < 9; i++) { bubbles.line({ text: `This is line number ${i}.` }); later(200); bubbles.gone(); }
  await bubbles.rest();
  assert.ok(asked.length <= 5 && asked.at(-1) === 'This is line number 8.', asked.join(' | '));
});

test('after a failure the next line goes on, and nothing is left behind by another frame', async () => {
  let broken = true;
  const failures = [], { bubbles, shown } = stage({ translate: async ({ text }) => { if (broken) throw new Error('no engine'); return { text: `<${text}>`, name: '' }; } });
  bubbles.failed = (e) => failures.push(e.message);
  bubbles.line({ text: 'Is anybody there?' });
  await bubbles.rest();
  broken = false;
  bubbles.line({ text: 'Is anybody there?' });
  await bubbles.rest();
  assert.deepEqual([failures, [...shown.values()].map((b) => b.text)], [['no engine'], ['<Is anybody there?>']]);
  bubbles.translate = async ({ onText }) => { onText('<Is any'); throw new Error('gone'); };
  bubbles.gone(); bubbles.line({ text: 'Is anything wrong?' });
  await bubbles.rest();
  assert.deepEqual([shown.size, shown.get(3).text, shown.get(3).done], [2, '', true], 'no half sentence stays behind');
  bubbles.translate = async ({ text }) => ({ text: `<${text}>`, name: '' });
  shown.delete(3);
  bubbles.line({ text: 'Hello?' });
  bubbles.clear();
  await wait(20);
  assert.equal(shown.size, 1);
});

test('messages that come back as fewer rows are translated one by one, and the player\'s own language needs no bubble', async () => {
  const { bubbles, shown, asked } = stage({ translate: async ({ text }) => { asked.push(text); return text.includes('\n') ? { lost: true } : text === 'OK' ? { text, same: true } : { text: `<${text}>`, name: '' }; } });
  const list = ['You got a key', 'You got a lamp'];
  bubbles.line({ text: list.join(' '), rows: list.map((t, i) => ({ letters: t.replace(/ /g, '').length, begins: i > 0 })) });
  await bubbles.rest();
  assert.deepEqual([...shown.values()].map((b) => b.text), ['<You got a key>\n<You got a lamp>']);
  bubbles.gone();
  bubbles.line({ text: 'OK' });
  await bubbles.rest();
  assert.equal(shown.size, 1);
});

test('what has turned out to be something else is taken away again', async () => {
  const { bubbles, shown, later } = stage();
  bubbles.line({ text: 'Where do you want to go?' });
  await bubbles.rest(); later(2000); bubbles.gone(); later(100);
  bubbles.line({ text: 'To the castle To the harbour' });
  await bubbles.rest();
  bubbles.takeBack();
  assert.deepEqual([...shown.values()].map((b) => b.text), ['<Where do you want to go?>', '']);
  bubbles.line({ text: 'Good choice.' });
  await bubbles.rest();
  assert.deepEqual([...shown.values()].map((b) => [b.text, b.standing]), [['<Where do you want to go?>', false], ['', true], ['<Good choice.>', true]]);
});

test('a row that was overlooked once while the others moved up is not said twice, but a real repetition is', async () => {
  const { bubbles, shown, later } = stage();
  const say = async (...list) => { bubbles.line({ text: list.join(' '), rows: list.map((t, i) => ({ letters: t.replace(/[^\p{L}\p{N}]/gu, '').length, begins: i > 0 })) }); await bubbles.rest(); later(900); bubbles.gone(); later(200); };
  await say('The slime attacks.', 'Ash is hurt.', 'Ash defends.');
  await say('The slime attacks.', 'Ash is hurt.');
  await say('Ash is hurt.', 'Ash defends.', 'Nothing happens.');
  assert.deepEqual([...shown.values()].map((b) => b.text), ['<The slime attacks. Ash is hurt. Ash defends.>', '<Nothing happens.>']);
  await say('Ash defends.', 'Nothing happens.', 'The slime attacks.');
  assert.equal([...shown.values()].at(-1).text, '<The slime attacks.>');
  assert.equal(shown.size, 3);
});

test('what has long gone is left out if something newer waits, but a slow translation alone loses nothing', async () => {
  let free; const { bubbles, asked, later } = stage();
  const { translate } = bubbles;
  bubbles.translate = async (line) => { await new Promise((resolve) => { free = resolve; }); return translate(line); };
  const next = async () => { free(); await wait(15); };
  for (const text of ['The first one is very long.', 'The second one waits.', 'The third one waits.']) { bubbles.line({ text }); later(2500); bubbles.gone(); }
  later(2000); // by now the second one has been gone for 4.5 s, and the third for 2
  await next(); later(1000); await next(); await next();
  assert.deepEqual(asked, ['The first one is very long.', 'The second one waits.', 'The third one waits.']);
  asked.length = 0;
  for (const text of ['A is very long.', 'B waits.', 'C waits.']) { bubbles.line({ text }); later(1000); bubbles.gone(); }
  later(4500);
  await next(); await next(); await next();
  await bubbles.rest();
  assert.deepEqual(asked, ['A is very long.', 'C waits.']);
});

test('a bubble does not wait for a sentence that was left out', async () => {
  let free; const { bubbles, shown, later } = stage({ translate: async ({ text }) => { await new Promise((resolve) => { free = resolve; }); return { text: `<${text}>`, name: '' }; } });
  bubbles.line({ text: 'The first sentence is here.' });
  later(800);
  bubbles.line({ text: 'The first sentence is here. And a second one joins it.' });
  for (const text of ['Come on.', 'We have to go.', 'Right now.', 'Are you coming?']) { later(300); bubbles.gone(); later(300); bubbles.line({ text }); }
  for (let i = 0; i < 6; i++) { free(); await wait(5); }
  const first = [...shown.values()][0];
  assert.deepEqual([first.text, first.done], ['<The first sentence is here.>', true]);
  assert.ok([...shown.values()].every((b) => b.done), 'nothing stays behind unfinished');
});

test('a sentence that goes on after a pause is completed in its bubble, and a new one after a pause gets its own', async () => {
  const { bubbles, texts, later } = stage();
  for (const text of ['I was thinking', 'I was thinking that we should go.', 'I was thinking that we should go. Or not?']) { bubbles.line({ text }); await bubbles.rest(); later(6000); }
  assert.deepEqual(texts(), ['<I was thinking that we should go.>', '<Or not?>']);
});

/** An engine that goes on only when it is told to: words.at(-2)(done) brings the first letters, words.at(-1)() the whole translation. */
function byHand() {
  const words = [], asked = [], set = stage({ translate: ({ text, signal, onText }) => new Promise((resolve) => {
    asked.push(text);
    signal.addEventListener('abort', () => resolve(null));
    words.push((done = 9) => onText(`<${text.slice(0, done)}`, ''), () => resolve({ text: `<${text}>`, name: '' }));
  }) });
  return { ...set, words, asked };
}

test('a very long text that has gone does not hold up the others for ever', async () => {
  const { bubbles, shown, later, asked, words } = byHand(), pages = ['A letter', 'The chronicle', 'His last will', 'Her diary'].map((what) => `${what}, ${`${what.split(' ').at(-1)} after page that nobody wants to read, `.repeat(7)}and so on.`);
  bubbles.line({ text: pages[0] });
  later(1000); bubbles.gone();
  words[0]();
  bubbles.line({ text: 'Come on!' });
  later(4800); words[0](); await wait(5);
  assert.equal(asked.length, 1, 'it is given some time');
  later(400); words[0](); await wait(5);
  assert.deepEqual([asked.at(-1), [...shown.values()][0].text], ['Come on!', ''], 'no half sentence stays behind');
  words.at(-1)();
  // But as long as it stands there, or nothing else waits, it is translated to the end.
  for (const gone of [false, true]) {
    await bubbles.rest();
    bubbles.line({ text: pages[1 + gone] });
    if (gone) bubbles.gone();
    later(60_000); words.at(-2)(); await wait(5);
    words.at(-1)(); await wait(5);
    assert.equal([...shown.values()].at(-1).text, `<${pages[1 + gone]}>`);
  }
  // Nor is it given up shortly before the end.
  await bubbles.rest();
  bubbles.line({ text: pages[3] }); bubbles.gone();
  bubbles.line({ text: 'What now?' });
  later(60_000); words.at(-2)(pages[3].length - 100); await wait(5);
  assert.equal(asked.at(-1), pages[3]);
  words.at(-1)(); await wait(5);
  assert.equal(asked.at(-1), 'What now?');
  words.at(-1)();
  await bubbles.rest();
});

test('an ordinary line that has been begun is finished, however slow the computer is', async () => {
  const { bubbles, shown, later, asked, words } = byHand(), lines = ['We must put aside our differences and ally against the orcs.', 'Do as you like.', 'I will not.'];
  for (const text of lines) { bubbles.line({ text }); later(1000); bubbles.gone(); }
  words.at(-2)(); later(20_000); words.at(-2)(); await wait(5);
  assert.deepEqual(asked, [lines[0]], 'or it would begin every line and finish none');
  words.at(-1)(); await wait(5);
  assert.deepEqual(asked, [lines[0], lines[2]], 'what has not been begun is left out instead');
  words.at(-1)();
  await bubbles.rest();
  assert.deepEqual([...shown.values()].map((b) => b.text), [`<${lines[0]}>`, `<${lines[2]}>`]);
});

test('a menu does not wait for what has long gone', async () => {
  const { bubbles, shown, later, asked, words } = byHand();
  let free = false;
  const menu = () => { free = false; bubbles.rest({ hurry: true }).then(() => { free = true; }); };
  bubbles.line({ text: 'A letter that nobody wants to read, page after page after page.' });
  later(1000); bubbles.gone(); menu();
  later(4800); words[0](); await wait(5);
  assert.equal(free, false, 'it is given some time');
  later(400); words[0](); await wait(5);
  assert.deepEqual([free, [...shown.values()][0].text], [true, ''], 'no half sentence stays behind');
  // The same with a line that has not even been begun.
  bubbles.line({ text: 'Who goes there?' }); later(100); bubbles.gone();
  bubbles.line({ text: 'Nobody.' }); later(100); bubbles.gone(); menu();
  later(5500); words.at(-1)(); await wait(5);
  assert.deepEqual([free, asked.slice(1)], [true, ['Who goes there?']]);
  // Without a menu nothing is in a hurry any more.
  bubbles.line({ text: 'Another letter that nobody wants to read.' }); bubbles.gone();
  later(60_000); words.at(-2)(); words.at(-1)(); await wait(5);
  assert.equal([...shown.values()].at(-1).text, '<Another letter that nobody wants to read.>');
});
