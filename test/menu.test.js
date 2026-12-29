import test from 'node:test';
import assert from 'node:assert/strict';
import { menuTable, menuWord, speakerTable, speakerWord } from '../src/shared/menu.js';
import { alreadyIn, guessSource, LANGUAGES } from '../src/shared/languages.js';

test('every meaning has a word in every language', () => {
  for (const row of [...menuTable.ROWS, ...speakerTable.ROWS]) {
    assert.equal(row.length, menuTable.ORDER.length, row[0][0]);
    for (const spellings of row) for (const s of spellings) assert.ok(s && s === s.trim(), `${row[0][0]}: "${s}"`);
  }
  for (const l of menuTable.ORDER) assert.ok(LANGUAGES[l], l);
});

test('menu words are looked up, whatever their capitals, spaces and signs', () => {
  assert.equal(menuWord('はじめから', 'en'), 'New Game');
  assert.equal(menuWord('Inventory', 'zh'), '物品栏');
  assert.equal(menuWord('NEW GAME', 'de'), 'NEUES SPIEL');
  assert.equal(menuWord('Newgame', 'ru'), 'Новая игра');
  assert.equal(menuWord('Attack:', 'zh'), '攻击:');
  assert.equal(menuWord('설정', 'ja'), '設定');
  assert.equal(menuWord('Press any key...', 'fr'), 'Appuyez sur une touche...');
});

test('what is not in the table, or could mean something else, is left to the model', () => {
  assert.equal(menuWord('The Lantern Road', 'zh'), '');
  assert.equal(menuWord('Settings', 'nl'), '');
  assert.equal(menuWord('Son', 'zh'), '');
  assert.equal(menuWord('Son', 'zh', 'en'), '');
  assert.equal(menuWord('Son', 'zh', 'fr'), '声音');
  assert.equal(menuWord('Pular', 'en', 'pt'), '', 'jump or skip');
  assert.equal(menuWord('NEW GAME', 'zh', 'ja'), '新游戏', 'English words in a Japanese game');
});

test('a speaker who is only called "me"', () => {
  assert.equal(speakerWord('Me', 'ru'), 'Я');
  assert.equal(speakerWord('僕', 'en', 'ja'), 'Me');
  assert.equal(speakerWord('나', 'zh', 'ko'), '我');
  assert.equal(speakerWord('Ich', 'en', 'de'), 'Me');
  assert.equal(speakerWord('Io', 'zh', 'en'), '', 'a name');
  assert.equal(speakerWord('Io', 'zh', 'it'), '我');
  assert.equal(speakerWord('Sylvie', 'ru'), '');
  assert.equal(speakerWord('Me', 'nl'), '', 'not in the table');
});

test('words in Chinese characters belong to the language of the rest of the game', () => {
  assert.equal(guessSource(['設定', '装備', 'つづきから', '終了']), 'ja');
  assert.equal(guessSource(['设置', '装备', '继续']), 'zh');
  assert.equal(guessSource(['了解'], 'ja'), 'ja');
  assert.equal(guessSource(['Settings', 'Load']), '');
  assert.equal(alreadyIn('終了', 'zh'), true);
  assert.equal(alreadyIn('終了', 'zh', 'ja'), false);
  assert.equal(alreadyIn('120', 'zh', 'ja'), true);
});

test('knows the languages in a list of languages', () => {
  assert.equal(menuWord('Dansk', 'ru'), 'Датский');
  assert.equal(menuWord('Français', 'zh'), '法语');
  assert.equal(menuWord('简体中文', 'zh-TW'), '簡體中文');
  assert.equal(menuWord('Português do Brasil', 'de'), 'Portugiesisch (Brasilien)');
  assert.equal(menuWord('Bahasa Melayu', 'tr'), 'Malayca', 'also into languages that the table does not have');
  assert.equal(menuWord('ENGLISH', 'de'), 'ENGLISCH');
  assert.equal(menuWord('Danish pastry', 'ru'), '');
});
