import test from 'node:test';
import assert from 'node:assert/strict';
import { Conversation, finished, join } from '../src/main/conversation.js';

/**
 * A clock that only moves when nothing is left to do, so that a busy computer makes no difference.
 * pieces: [text, begins, ends, milliseconds until it is written down]
 */
async function talk(t, pieces, { translation = 50, until = 4000, clearAt, ...options } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let time = 0;
  const out = [], wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const c = new Conversation({ now: () => time, ...options, write: async (p) => { await wait(p.writing); return p.said; }, translate: async (text) => { out.push([text, time]); await wait(translation); } });
  for (const [said, begins, ends, writing = 50] of pieces) { setTimeout(() => c.speaking(true), begins); setTimeout(() => { c.speaking(false); c.add({ said, writing, begin: begins, end: ends }); }, ends + 50); }
  if (clearAt) setTimeout(() => c.clear(), clearAt);
  for (; time < until; time += 10) { t.mock.timers.tick(10); await new Promise((resolve) => setImmediate(resolve)); }
  t.mock.timers.reset();
  return { out, lines: out.map(([text]) => text) };
}

test('what is finished ends with a full stop, a question mark or an exclamation mark', () => {
  for (const t of ['I know.', 'Who are you?', '了解。', 'He said "no."', 'Los!', 'Πού είναι;', 'أين هو؟']) assert.ok(finished(t), t);
  for (const t of ['If you are that heir,', 'Falls man eine eilige Flucht', 'one of my great...', 'Je suis en fait…', 'この剣は、', 'wait;', 'I thought—']) assert.ok(!finished(t), t);
});

test('joins the two halves of a sentence', () => {
  assert.equal(join('Yes, it is very...', 'unique.'), 'Yes, it is very... unique.');
  assert.equal(join('If you are that heir,', 'the throne is yours.'), 'If you are that heir, the throne is yours.');
  assert.equal(join('この剣は、', '誰のものだ？'), 'この剣は、誰のものだ？');
  assert.equal(join('I know.', 'So do I.'), 'I know. So do I.');
});

test('a finished line does not wait, not even while the answer is being spoken', async (t) => {
  const { out } = await talk(t, [['Where is he?', 0, 500], ['I have not seen him for days.', 800, 2500]]);
  assert.deepEqual(out.map(([text]) => text), ['Where is he?', 'I have not seen him for days.']);
  assert.ok(out[0][1] < 700, `${out[0][1]}`);
});

test('an unfinished one waits for the rest', async (t) => {
  assert.deepEqual((await talk(t, [['If you are that heir,', 0, 500], ['the throne is yours.', 900, 1800]])).lines, ['If you are that heir, the throne is yours.']);
});

test('but not forever', async (t) => {
  const alone = await talk(t, [['If I were you...', 0, 500]]);
  assert.deepEqual(alone.lines, ['If I were you...']);
  assert.ok(alone.out[0][1] >= 1350 && alone.out[0][1] < 1600, `${alone.out[0][1]}`);
});

test('what follows after a longer silence is something else', async (t) => {
  assert.deepEqual((await talk(t, [['If I were you...', 0, 500], ['Hey, wait for me!', 2600, 3300]], { until: 5000 })).lines, ['If I were you...', 'Hey, wait for me!']);
});

test('the next one talks on and on', async (t) => {
  const { out } = await talk(t, [['If I were you...', 0, 500], ['A long, long story.', 900, 7000]], { until: 8000 });
  assert.equal(out[0][0], 'If I were you...');
  assert.ok(out[0][1] >= 4900 && out[0][1] < 5300, `${out[0][1]}`);
});

test('a long piece does not wait: one subtitle is full with it', async (t) => {
  const { out } = await talk(t, [['When I came back to the village after all those years, nobody remembered me, and the house in which my mother had lived was gone, and', 0, 500], ['so I left.', 900, 1300]]);
  assert.equal(out.length, 2);
  assert.ok(out[0][1] < 700, `${out[0][1]}`);
});

test('the next line is written down while the last one is being translated', async (t) => {
  const { out } = await talk(t, [['One two three.', 0, 200, 300], ['Four five six.', 300, 600, 600]], { translation: 1000 });
  assert.ok(out[1][1] - out[0][1] < 1100, `${out[1][1] - out[0][1]}`); // 1300 if one had to wait for the other
});

test('when too much waits, lines share a subtitle, and none is lost', async (t) => {
  const lines = ['One is here.', 'Two is here.', 'Three is here.', 'Four is here.', 'Five is here.'];
  const { lines: shown } = await talk(t, lines.map((l, i) => [l, i * 200, i * 200 + 150, 20]), { translation: 900, until: 7000 });
  assert.equal(shown.join(' '), lines.join(' '));
  assert.ok(shown.length < 5, `${shown.length}`);
});

test('nothing comes after the voices are switched off', async (t) => {
  assert.equal((await talk(t, [['One is here.', 0, 200, 400]], { clearAt: 400 })).out.length, 0);
});
