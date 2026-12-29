import assert from 'node:assert/strict';
import test from 'node:test';
import { Transcript } from '../src/shared/transcript.js';

const line = (original, more) => ({ kind: 'text', original, text: `<${original}>`, ...more });

test('the first line may be one without a speaker, on screen or spoken', () => {
  assert.equal(new Transcript().add(line('It was a dark night.')).id, 1);
  assert.equal(new Transcript().add(line('Run!', { kind: 'voice' })).id, 1);
  assert.equal(new Transcript().add(line('Run!'), true).id, 1);
});

test('lines are numbered one after the other', () => {
  const t = new Transcript();
  assert.deepEqual(['a', 'b', 'c'].map((x) => t.add(line(x)).id), [1, 2, 3]);
  t.clear();
  assert.equal(t.add(line('d')).id, 1);
});

test('the rest of a line that paused halfway takes its place', () => {
  const t = new Transcript();
  t.add(line('I never said', { speaker: 'Ash' }));
  assert.equal(t.add(line('I never said that he was dead.', { speaker: 'Ash' })).id, 1);
  assert.deepEqual(t.latest(9).map((e) => e.original), ['I never said that he was dead.']);
  // The same words from somebody else are another line.
  assert.equal(t.add(line('I never said that he was dead. Never.', { speaker: 'Mira' })).id, 2);
});

test('a line that comes back after a look at a menu is listed once', () => {
  const t = new Transcript();
  t.add(line('Wait here.', { speaker: 'Ash' }));
  assert.equal(t.add(line('Wait here.', { speaker: 'Ash' })).id, 1);
  assert.equal(t.add(line('Wait here.', { speaker: 'Mira' })).id, 2);
  assert.equal(t.add(line('Wait here.', { speaker: 'Ash' })).id, 3);
  assert.equal(t.latest(9).length, 3);
});

test('a better reading replaces the line before, a different line does not', () => {
  const t = new Transcript();
  t.add(line('The brldge is out.'));
  assert.equal(t.add(line('The bridge is out.'), true).id, 1);
  assert.equal(t.add(line('We take the ford.'), true).id, 2);
});

test('spoken words are always a line of their own', () => {
  const t = new Transcript();
  const said = ['Go', 'Go', 'Go on!'].map((x) => t.add(line(x, { kind: 'voice' })).id);
  assert.deepEqual(said, [1, 2, 3]);
});

test('what is spoken never replaces what is written', () => {
  const t = new Transcript();
  t.add(line('Follow me'));
  assert.equal(t.add(line('Follow me to the bridge.', { kind: 'voice' })).id, 2);
});

test('the oldest lines are dropped', () => {
  const t = new Transcript(3);
  for (const x of 'abcde') t.add(line(x));
  assert.deepEqual(t.latest(9).map((e) => e.original), ['c', 'd', 'e']);
  assert.deepEqual(t.latest(2).map((e) => e.id), [4, 5]);
});
