import test from 'node:test';
import assert from 'node:assert/strict';
import { Tongue } from '../src/shared/tongue.js';

const after = (lines, t = new Tongue()) => { for (const l of lines) t.heard(l); return t; };
const GERMAN = ['Du könntest ja noch nicht mal ein Modellflugzeug steuern.', 'Ich werde dich aus der Stadt vertreiben.', 'Kann ich hier etwas kaufen?'];

test('a tiny piece in another script than the lines before is a groan', () => {
  const t = new Tongue();
  assert.equal(t.stray('はい。'), false); // nothing is known yet
  for (const line of ['This blade has a dark past.', 'It has shed much innocent blood.', 'You are lucky.']) assert.equal(t.stray(line), false);
  assert.equal(t.stray('はい。'), true);
  assert.equal(t.stray('No!'), false);
  assert.equal(t.stray('気をつけて、この先は危険だ。'), false); // a whole sentence is really spoken
  const j = new Tongue();
  for (const line of ['この剣には暗い過去がある。', '気をつけて、この先は危険だ。', 'そうか、わかった。']) j.stray(line);
  assert.deepEqual(['了解。', 'うん。', '네.'].map((x) => j.stray(x)), [false, false, true]);
});

test('after three lines the language is known, and short pieces get a hint', () => {
  const t = after(GERMAN);
  assert.equal(t.language, 'de');
  assert.equal(t.hint(900), 'de'); // "Danke." had become なんか。
  assert.equal(t.hint(5000), ''); // a longer piece is left to the speech model
  assert.equal(after(GERMAN.slice(0, 2)).hint(900), '');
  assert.equal(new Tongue().hint(900), '');
});

test('tells the languages with Latin letters apart, and the others by their letters', () => {
  assert.equal(after(["You couldn't pilot your way out of a paper bag.", "I'm going to run you out of town.", 'What do you want?']).language, 'en');
  assert.equal(after(['Tu me cherches, King!', "J'ai d'autres choses à faire.", 'Je ne vois aucun prince ici. Où est-il ?']).language, 'fr');
  assert.equal(after(['Sei in cerca di guai, King.', 'Ti caccerò dalla città.', 'Ho altre cose da fare.']).language, 'it');
  assert.equal(after(['そうか、わかった。', '了解。', 'この先は危険だ。']).language, 'ja');
  assert.equal(after(['我知道了。', '前面很危险，小心。', '走吧。']).language, 'zh');
  assert.equal(after(['Kalitath!', 'Hekarwii!', 'King!']).language, ''); // names tell nothing
});

test('a hint does not confirm itself, and a change of language is noticed', () => {
  const t = after(GERMAN);
  for (let i = 0; i < 9; i++) t.heard('Danke, das ist alles.', 'de');
  assert.equal(t.lines.length, 3);
  for (const l of ['What do you want from me?', 'I have no time for this.', 'Get out of here, all of you!', 'And never come back to this town.', 'Did you hear what I just said to you?']) t.heard(l, t.hint(5000));
  assert.equal(t.language, 'en');
});

test('the language of a single line, by its words or by the lines before', () => {
  const t = after(GERMAN);
  assert.equal(t.of('Wir sind noch nicht fertig.'), 'de');
  assert.equal(t.of('Eisenstein!'), 'de');
  assert.equal(t.of('What do you want from me?'), 'en');
});
