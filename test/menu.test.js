import test from 'node:test';
import assert from 'node:assert/strict';
import { isButtonBar, isButtons, isYesOrNo, menuTable, menuWord, speakerTable, speakerWord } from '../src/shared/menu.js';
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

test('the row of buttons below the text of a visual novel', () => {
  // The words of Ren'Py in the languages it comes with; one of another engine, and one with letters that were misread.
  for (const bar of ['Back History Skip Auto Save Q.Save Q.Load Prefs', '回退 历史 快进 自动 保存 快存 快读 设置', '返回 歷史 略過 自動 儲存 Q.儲存 Q.讀取 設定', 'ロールバック ヒストリー スキップ オート セーブ Q.セーブ Q.ロード 設定', '되감기 대사록 넘기기 자동진행 저장하기 Q.저장하기 Q.불러오기 설정',
    'Zurück Dialogverlauf Vorspulen Auto Speichern S.Speichern S.Laden Optionen', 'Retour Historique Avance rapide Auto Sauvegarde Sauvegarde R. Chargement R. Préf.', 'Atrás Historial Saltar Auto Guardar Guardar R. Cargar R. Ajustes', 'Indietro Cronologia Salta Auto Salva Salva R. Carica R. Opzioni',
    'Powrót Historia Pomiń Auto Zapis S.Zapis S.Wczytaj Opcje', 'Назад История Пропуск Авто Сохранить Б.Сохр Б.Загр Опции', 'Back Skip Auto Menu', 'SAVE LOAD Q.SAVE Q.LOAD AUTO SKIP LOG CONFIG', 'kip Auto Save Q.SaveQ.Load PrefsBack History']) assert.ok(isButtonBar(bar), bar);
  for (const text of ['Back to the auto save menu', 'Go back to the menu, save, and load it again.', 'Skip the menu, load the car, and come back!', '自动保存已经打开，请返回菜单。', 'セーブしますか？ロードしますか？', 'Auto Save', 'Yes No', '']) assert.ok(!isButtonBar(text), text);
});

test('single buttons, and the two answers that never are any', () => {
  for (const text of ['Skip', 'Auto Skip', 'Q.Save Q.Load', '快进', 'スキップ']) assert.ok(isButtons(text), text);
  for (const text of ['Next', 'Go to the harbour', 'Nobody', 'Save the village!', '']) assert.ok(!isButtons(text), text);
  for (const text of ['Yes', 'No.', 'NO', 'はい', 'いいえ', '是', '否', '예', 'Да', 'Nein!', 'Sí', 'True', 'Falsch', '对', '错', 'Верно']) assert.ok(isYesOrNo(text), text);
  for (const text of ['Nobody', 'No way', 'Next', 'Si vous voulez', '']) assert.ok(!isYesOrNo(text), text);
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
  // One の among Chinese characters is only for its looks, and after one Japanese line a Chinese game is still Chinese.
  assert.equal(guessSource(['这家店叫鲜の茶，味道很不错。']), 'zh');
  assert.equal(guessSource(['他在说什么？'], 'ja'), 'zh');
  assert.equal(guessSource(['你好！', 'つづきから', '設定', '終了']), 'ja');
  assert.equal(guessSource(['王都の動乱'], 'zh'), 'ja');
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
