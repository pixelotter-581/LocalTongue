import test from 'node:test';
import assert from 'node:assert/strict';
import { Translator } from '../src/main/translator.js';

test('a line that pauses halfway leaves only its full version in the conversation', async () => {
  const asked = [];
  const engine = { async *stream(messages) { asked.push(messages); yield '等等。'; } };
  const t = new Translator(engine, { target: 'zh' });
  await t.line({ text: 'Wait.' });
  await t.line({ text: 'Wait. What was that?' });
  assert.deepEqual(t.history.map((h) => h.text), ['Wait. What was that?']);
});

test('after a long talk the conversation is cut and read again before the next line', async () => {
  const asked = [];
  const engine = { async *stream(messages, options) { asked.push({ n: messages.length, max: options.max_tokens }); yield '好。'; } };
  const t = new Translator(engine, { target: 'zh' });
  for (let i = 0; i < 16; i++) await t.line({ text: `This is line number ${i} of the talk.` });
  await new Promise((r) => setTimeout(r, 10));
  const reread = asked.filter((a) => a.max === 1);
  assert.equal(reread.length, 1);
  assert.equal(reread[0].n, 2 * 4 + 1);
});
