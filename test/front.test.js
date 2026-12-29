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
  assert.equal(f.where(open(2, 1, 3)), 'elsewhere');
  assert.equal(f.where(open(3, 2, 1)), 'elsewhere');
  assert.equal(f.where(open(1, 3, 2)), 'game');
});

test('a game that is minimised is not in the list any more', () => {
  const f = playing();
  assert.equal(f.where(open(2, 3)), 'elsewhere');
  assert.equal(f.where([]), 'elsewhere'); // everything minimised: the desktop
  assert.equal(f.where(open(1, 2, 3)), 'game');
});

test('a window that always stays on top does not stop the translation', () => {
  const f = playing();
  assert.equal(f.where(open(8, 1, 2, 3)), 'unsure'); // started later
  assert.equal(f.where(open(8, 1, 2, 3)), 'game');
  assert.equal(f.where(open(8, 2, 1, 3)), 'elsewhere'); // but the browser below it does
  assert.equal(f.where(open(8, 2, 3)), 'elsewhere'); // also with the game minimised
  assert.equal(f.where(open(8, 1, 2, 3)), 'game');
  const g = new Front(win(8)); // it was on top already when the frame was drawn, and is taken for the game
  assert.equal(g.where(open(8, 1, 2)), 'game');
  assert.equal(g.where(open(8, 2, 1)), 'game'); // then everything is translated, as without this check
});

test('a window that has just been opened gets the benefit of the doubt', () => {
  const f = playing();
  assert.equal(f.where(open(9, 1, 2, 3)), 'unsure');
  assert.equal(f.where(open(1, 9, 2, 3)), 'game');
  assert.equal(f.where(open(9, 1, 2, 3)), 'elsewhere');
});

test('Windows says on which window the text stands', () => {
  const f = playing();
  assert.equal(f.where(open(2, 1, 3), '1'), 'game'); // the browser is beside the game, not over it
  assert.equal(f.where(open(9, 1, 2, 3), '9'), 'elsewhere'); // just opened, and over the game
  assert.equal(f.where(open(9, 1, 2, 3)), 'elsewhere'); // and known from now on
  assert.equal(f.where(open(8, 1, 2, 3), '1'), 'game');
  assert.equal(f.where(open(8, 1, 2, 3)), 'game');
  assert.equal(f.where(open(8, 1, 2, 3), '555'), 'game'); // a window without a title, or one of our own: that says nothing
  assert.equal(f.where(open(2, 1, 3), '555'), 'elsewhere');
});

test('the game is minimised, and there is a window that was never seen before', () => {
  const f = playing();
  assert.equal(f.where(open(8, 2, 3)), 'unsure');
  assert.equal(f.where(open(8, 2, 3), '2'), 'elsewhere');
  assert.equal(f.where([win(78, 'My Game: Second Edition'), ...open(2, 3)], '78'), 'unsure'); // may be the game under another title
});

test('a title that changes makes no difference', () => {
  const f = playing();
  assert.equal(f.where([win(1, 'My Game - Chapter 2'), ...open(2)]), 'game');
  assert.equal(f.where([...open(2), win(1, 'My Game - Chapter 3')]), 'elsewhere');
});

test('the game is started again', () => {
  const f = playing(), again = win(77, 'My Game');
  assert.equal(f.where([again, ...open(2, 3)]), 'game');
  assert.equal(f.where([...open(2), again, ...open(3)]), 'elsewhere');
  assert.equal(f.where([win(78, 'My Game: Second Edition'), ...open(2, 3)]), 'unsure'); // under another title
});

test('after a restart of the program only the title is known', () => {
  const f = new Front({ name: 'My Game' });
  assert.equal(f.where(open(2, 3)), 'unsure'); // nothing to go by yet
  assert.equal(f.where(open(1, 2, 3)), 'game');
  assert.equal(f.where(open(2, 1, 3)), 'elsewhere');
  assert.equal(new Front({ name: 'My Game' }).where(open(2, 1, 3)), 'unsure'); // the browser has never been seen behind the game
});

test('without a list, or without a game, nothing is held back', () => {
  assert.equal(playing().where(null), 'unsure');
  assert.equal(new Front().where(open(2, 3)), 'unsure');
  assert.equal(new Front().where([]), 'unsure');
});

test('a notification was in front of the game when the frame was drawn', () => {
  const f = new Front(win(9, 'You have mail'));
  assert.equal(f.where([win(9, 'You have mail'), ...open(1, 2, 3)]), 'game');
  f.is(win(1));
  assert.equal(f.where(open(1, 2, 3)), 'game');
  assert.equal(f.where(open(2, 1, 3)), 'elsewhere');
});

test('a long evening with many windows does not pile up', () => {
  const f = playing();
  for (let i = 100; i < 5000; i++) f.where(open(1, i));
  assert.ok(f.behind.size <= 1000);
  assert.equal(f.where(open(4999, 1)), 'elsewhere');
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
