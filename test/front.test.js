import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Front } from '../src/main/front.js';

const names = { 1: 'My Game', 2: 'Walkthrough - Browser', 3: 'Chat', 8: 'Frame rate', 9: 'Notes' };
const win = (id, name = names[id] ?? `Window ${id}`) => ({ id: `window:${id}:0`, name });
const open = (...ids) => ids.map((id) => win(id));
const playing = () => { const f = new Front(win(1)); assert.equal(f.where(open(1, 2, 3)), 'game'); return f; };
const text = (size, ...fg) => ({ size, color: { fg } });

test('the player looks something up in the browser and comes back', () => {
  const f = playing();
  assert.equal(f.where(open(2, 1, 3), '2'), 'elsewhere');
  assert.equal(f.where(open(3, 2, 1), '3'), 'elsewhere');
  assert.equal(f.where(open(1, 3, 2)), 'game'); // in front of all others: Windows need not be asked
  assert.equal(f.where(open(2, 1, 3), '1'), 'game'); // the browser is beside the game, not over it
});

test('without an answer from Windows nothing is held back', () => {
  const f = playing();
  for (const windows of [open(2, 1, 3), open(8, 1, 2, 3), open(2, 3), []]) assert.equal(f.where(windows), 'unsure');
  assert.equal(f.where(open(2, 1, 3), '555'), 'unsure'); // a window without a title, or one of our own: that says nothing
  assert.equal(f.where(null), 'unsure');
  assert.equal(new Front().where(open(2, 3)), 'unsure');
  assert.equal(new Front().where([]), 'unsure');
});

test('a game that is minimised is not in the list any more', () => {
  const f = playing();
  assert.equal(f.where(open(2, 3), '2'), 'elsewhere');
  assert.equal(f.where(open(8, 2, 3), '2'), 'elsewhere');
  assert.equal(f.where([win(78, 'My Game: Second Edition'), ...open(2, 3)], '78'), 'unsure'); // may be the game under another title
  assert.equal(f.where(open(1, 2, 3)), 'game');
});

test('a window that has just been opened over the game', () => {
  const f = playing();
  assert.equal(f.where(open(9, 1, 2, 3), '9'), 'elsewhere');
  assert.equal(f.where(open(9, 2, 3), '9'), 'elsewhere'); // and known from now on, also with the game minimised
  assert.equal(f.where(open(8, 1, 2, 3), '1'), 'game'); // a meter in a corner
});

test('a title that changes makes no difference', () => {
  const f = playing();
  assert.equal(f.where([win(1, 'My Game - The Castle'), ...open(2)]), 'game');
  assert.equal(f.where([...open(2), win(1, 'My Game - The Forest')], '2'), 'elsewhere');
});

test('the game is started again', () => {
  const f = playing(), again = win(77, 'My Game');
  assert.equal(f.where([again, ...open(2, 3)]), 'game');
  assert.equal(f.where([...open(2), again, ...open(3)], '2'), 'elsewhere');
  assert.equal(f.where([win(78, 'My Game: Second Edition'), ...open(2, 3)], '78'), 'unsure'); // under another title
});

test('after a restart of the program only the title is known', () => {
  const f = new Front({ name: 'My Game v1.2, 60 fps' }), game = win(1, 'My Game v1.3, 9 fps');
  assert.equal(f.where(open(2, 3), '2'), 'unsure'); // nothing to go by yet
  assert.equal(f.missing, true);
  assert.equal(f.where([game, ...open(2, 3)]), 'game'); // numbers in the title do not matter
  assert.equal(f.missing, false);
  assert.equal(f.where([...open(2), game, ...open(3)], '2'), 'elsewhere');
  const g = new Front({ name: 'My Game 2' });
  assert.equal(g.where([win(4, 'My Game 1'), win(5, 'My Game 2'), ...open(2)], '5'), 'game'); // the same title first
  assert.equal(g.id, 'window:5:0');
});

test('a notification was in front of the game when the frame was drawn', () => {
  const f = new Front(win(9, 'You have mail'));
  assert.equal(f.where([win(9, 'You have mail'), ...open(1, 2, 3)]), 'game');
  f.is(win(1));
  assert.equal(f.where(open(1, 2, 3)), 'game');
  assert.equal(f.where(open(2, 1, 3), '2'), 'elsewhere');
});

test('a long evening with many windows does not pile up', () => {
  const f = playing();
  for (let i = 100; i < 5000; i++) f.where(open(1, i));
  assert.ok(f.behind.size <= 1000);
  assert.equal(f.where(open(4999), '4999'), 'elsewhere');
});

test('the look of the text: size and colour', () => {
  const f = new Front(win(1));
  assert.equal(f.usual(text(30, 250, 250, 250)), false);
  f.learn(text(30, 250, 250, 250));
  assert.equal(f.usual(text(31.5, 240, 246, 255)), true); // measured a little differently
  assert.equal(f.usual(text(14, 250, 250, 250)), false);
  assert.equal(f.usual(text(30, 20, 20, 20)), false);
  f.learn(text(30, 255, 220, 90)); // somebody whose words are yellow
  assert.equal(f.usual(text(29, 250, 215, 100)), true);
  assert.equal(f.usual(text(30, 250, 250, 250)), true);
});

test('a text whose size or colour could not be measured is never taken as a pattern', () => {
  const f = new Front(win(1));
  f.learn({ size: 0, color: { fg: [1, 2, 3] } });
  f.learn({ size: 30 });
  assert.equal(f.usual(text(30, 1, 2, 3)), false);
  for (let i = 0; i < 100; i++) f.learn(text(10 + 3 * i, 255, 255, 255));
  assert.ok(f.looks.length <= 12);
});
