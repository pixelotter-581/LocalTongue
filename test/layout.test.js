import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, joinText, mergeRows, readDialogue, withoutSigns, readScreen, similarity, splitSpeaker, worthTranslating } from '../src/shared/layout.js';

const row = (text, x, y, w, h = 30) => ({ text, x, y, w, h, conf: 0.99 });

test('joins words with a space, Chinese and Japanese without, and undoes hyphenation', () => {
  assert.equal(joinText('Move out.', 'Keep that lantern covered.'), 'Move out. Keep that lantern covered.');
  assert.equal(joinText('気をつけて、', 'この先は危険だ。'), '気をつけて、この先は危険だ。');
  assert.equal(joinText('the impos-', 'sible road'), 'the impossible road');
  assert.equal(joinText('다리가', '무너졌다'), '다리가 무너졌다');
});

test('puts words on the same row together but keeps columns apart', () => {
  assert.deepEqual(mergeRows([row('world', 110, 11, 80), row('Hello', 20, 10, 80)]).map((r) => r.text), ['Hello world']);
  assert.equal(mergeRows([row('Attack', 20, 10, 90), row('Items', 500, 10, 80)]).length, 2);
  // Entries of a menu that stand close together.
  const near = [row('Bahasa Melayu', 30, 10, 186), row('繁體中文', 252, 10, 108)], halves = [row('I know', 30, 10, 90), row('that you are here', 150, 10, 200)];
  assert.equal(mergeRows(near, 1.6, true).length, 2);
  assert.equal(mergeRows([row('Load Game', 30, 10, 130), row('Settings', 190, 10, 100)], 1.6, true).length, 2);
  assert.equal(mergeRows(halves, 1.6, true).length, 1);
});

test('finds the speaker in the usual places', () => {
  const box = readDialogue([row('Captain', 40, 0, 100, 26), row('All four of you, listen. Wren goes', 20, 50, 560), row('first, then the rest.', 20, 86, 330)]);
  assert.equal(box.speaker, 'Captain');
  assert.equal(box.text, 'All four of you, listen. Wren goes first, then the rest.');
  assert.equal(readDialogue([row('Ash: He still hasn’t paid.', 20, 10, 500)]).speaker, 'Ash');
  assert.equal(readDialogue([row('【リナ】', 20, 0, 90), row('もう行くの？', 20, 40, 200)]).speaker, 'リナ');
  assert.equal(readDialogue([row('???', 20, 0, 60, 24), row('Who goes there, at this hour of the night?', 20, 50, 560)]).speaker, '???');
});

test('a name in another colour counts as a speaker', () => {
  const gold = { fg: [255, 214, 107] }, white = { fg: [255, 255, 255] };
  const lines = [{ ...row('Reglok', 20, 0, 90), color: gold }, { ...row('No.', 20, 36, 60), color: white }];
  assert.equal(readDialogue(lines).speaker, 'Reglok');
  assert.equal(readDialogue(lines.map((l) => ({ ...l, color: white }))).speaker, '');
});

test('somebody who has spoken before is known again', () => {
  const rows = [row('あかね', 16, 13, 98, 37), row('ききたい？ききたいよね？', 57, 66, 420, 37)], known = new Set(['あかね']);
  assert.equal(readDialogue(rows).speaker, 'あかね'); // set back from the text by the height of a letter
  assert.deepEqual([readDialogue([rows[0]], known).speaker, readDialogue([rows[0]], known).text], ['あかね', '']); // the text is still to come
  assert.equal(readDialogue([rows[0]]).text, 'あかね');
  assert.equal(readDialogue([row('Wren', 20, 0, 60), row('Go!', 20, 36, 50)], new Set(['Wren'])).speaker, 'Wren');
  assert.equal(readDialogue([row('Wren!', 20, 0, 66)], new Set(['Wren'])).text, 'Wren!');
});

test('a name in larger type counts as a speaker, however short the text is', () => {
  const rows = (name, text) => [{ ...row(name, 239, 0, 56, 35), size: 30 }, { ...row(text, 263, 41, 72, 27), size: 22 }];
  assert.deepEqual([readDialogue(rows('Me', 'Good...')).speaker, readDialogue(rows('Me', 'Good...')).text], ['Me', 'Good...']);
  assert.equal(readDialogue(rows('Fine.', 'Good...')).speaker, '');
  const green = { fg: [200, 255, 200] }, white = { fg: [253, 255, 253] };
  assert.equal(readDialogue([{ ...row('シルビー', 241, 0, 126, 41), size: 31, color: green }, { ...row('こんにちは、授業は？', 264, 41, 223, 34), size: 23, color: white }]).speaker, 'シルビー');
  assert.equal(readDialogue([{ ...row('We did', 20, 0, 90), size: 22, color: white }, { ...row('not go there.', 20, 33, 160), size: 23, color: { fg: [250, 250, 250] } }]).speaker, '');
});

test('small print below the text is left out', () => {
  const rows = [{ ...row('More than just talking, more than just', 265, 44, 691, 28), size: 22 }, { ...row('when our classes end.', 265, 73, 245, 23), size: 22 }, { ...row('Back History Skip Auto Save', 445, 160, 320, 18), size: 14 }];
  assert.equal(readDialogue(rows).text, 'More than just talking, more than just when our classes end.');
  assert.equal(readDialogue(rows.slice(1)).text, 'when our classes end.');
});

test('people who are called by what they do, and names that end like a word before a noun', () => {
  const white = { fg: [250, 250, 250] }, color = { fg: [250, 220, 90] }, box = (name, text) => readDialogue([{ ...row(name, 20, 0, name.length * 28), color }, { ...row(text, 20, 40, text.length * 26), color: white }]).speaker;
  for (const [name, text] of [['掌柜的', '客官，里面请！'], ['看门的', '没有令牌，谁也不许进去。'], ['算命的', '施主，你最近要小心。']]) assert.equal(box(name, text), name);
  for (const [name, text] of [['我的', '钥匙在哪里？'], ['他们的', '船已经走了。'], ['君の', '名前は？']]) assert.equal(box(name, text), '', name);
  // The first row of a sentence, in a colour of its own or centred. Only what stands by itself is a name.
  const sentences = [['北の', '洞窟には竜がいるらしい'], ['最後の', '戦いが始まろうとしている'], ['あの', '山の向こうに村がある'], ['国王的', '宝剑昨天夜里不见了'], ['看见的', '人都不敢说话'], ['所有的', '人都在广场上等着你']];
  for (const [first, text] of sentences) {
    assert.equal(box(first, text), '', first);
    assert.equal(readDialogue([row(first, 450 - first.length * 14, 0, first.length * 28), row(text, 450 - text.length * 14, 40, text.length * 28)]).speaker, '', `${first}, centred`);
  }
  assert.equal(readDialogue([{ ...row('志の', 20, 0, 56), color }, { ...row('お帰りなさいませ。', 20, 62, 230), color: white }]).speaker, '志の');
  // The second row is just being typed, and it begins with a coloured word.
  for (const [first, text] of [['Long ago there lived', 'a dragon'], ['Nobody has ever seen', 'the Black Rider'], ['Ich suche schon lange', 'die Silberkrone']]) assert.equal(readDialogue([{ ...row(first, 20, 0, first.length * 13), color: white }, { ...row(text, 20, 40, text.length * 13), color }]).speaker, '', first);
  for (const name of ['Old man', 'Voice from the well', 'Guard at the gate', 'Captain von Stahl']) assert.equal(readDialogue([{ ...row(name, 20, 0, name.length * 13), color }, { ...row('Nobody goes in there after dark.', 20, 40, 420), color: white }]).speaker, name);
});

test('does not mistake ordinary text for a speaker', () => {
  // A coloured row in the middle of a sentence: the row above it is no name, whatever the colours say.
  const gold = { fg: [255, 214, 60] }, white = { fg: [240, 240, 240] }, amid = (...texts) => readDialogue(texts.map((t, i) => ({ ...row(t, 20, i * 46, t.length * 14), color: i === 1 ? gold : white })));
  for (const [a, b, c] of [['You will need the', 'silver key', 'to open this door.'], ['Please bring me some', 'red mushrooms', 'from the forest.'], ['Only the brave', 'Captain Harkon', 'can help you now.'], ['You have to go to the', 'Northern Gate', 'and wait there.']]) {
    const box = amid(a, b, c);
    assert.deepEqual([box.speaker, box.text], ['', `${a} ${b} ${c}`]);
  }
  assert.equal(amid('Mara', 'Give me the key!', 'Now, please.').speaker, 'Mara'); // here a name may have the colour of the last row
  assert.equal(splitSpeaker([row('Fine.', 20, 0, 80), row('I will put it on your tab, as always.', 20, 36, 500)]).speaker, '');
  assert.equal(readDialogue([row('We did. She says', 20, 0, 260), row('you weren’t there.', 20, 36, 280)]).text, 'We did. She says you weren’t there.');
  assert.equal(readDialogue([row('Time left: 30', 20, 0, 260)]).speaker, '');
});

test('keeps menu entries apart and paragraphs together', () => {
  const menu = readScreen([row('New Game', 100, 100, 150), row('Continue', 100, 140, 140), row('Settings', 100, 180, 135), row('Quit', 100, 220, 60)]);
  assert.deepEqual(menu.map((b) => b.text), ['New Game', 'Continue', 'Settings', 'Quit']);
  const para = readScreen([row('Bring the smith three pieces of iron from the', 100, 100, 640), row('mine north of the village, then come back to', 100, 136, 620), row('collect your reward.', 100, 172, 280)]);
  assert.equal(para.length, 1);
  assert.equal(para[0].lines, 3);
});

/** Rows below each other, all from the same place on the left; the width follows from the letters. */
const column = (texts, { pitch = 24, letter = 10, x = 100, y = 100, centred = false } = {}) => texts.map((t, i) => { const w = letter * [...t].length; return { ...row(t, centred ? 600 - w / 2 : x, y + i * pitch, w, 26), size: 14 }; });
const read = (texts, o) => readScreen(column(texts, o)).map((b) => b.text);

test('a list whose entries begin with small letters or are equally long', () => {
  const items = ['makeshift machete', 'makeshift glaive', 'makeshift knife', 'pointy stick', 'cudgel', 'sling', 'nail bat'];
  assert.deepEqual(read(items), items);
  assert.deepEqual(read(items, { centred: true }), items);
  const rings = ['Adventurer Fire Ring', 'Adventurer Void Ring', 'Adventurer Silk Vest', 'Adventurer Long Bow'];
  assert.deepEqual(read(rings), rings);
  const keys = ['Moving', 'forward', 'backpedal', 'strafe left', 'jump / swim', 'off-hand hook / jet pack', 'Attacking', 'primary fire', 'Change key...'];
  assert.deepEqual(read(keys), keys);
});

test('an entry of a list may have a second row', () => {
  assert.deepEqual(read(['Speak to the captain at the harbour', 'about the ship', 'Find three herbs', 'Return to Mira', 'Bring the letter to the mill']), ['Speak to the captain at the harbour about the ship', 'Find three herbs', 'Return to Mira', 'Bring the letter to the mill']);
});

test('values and numbered entries stand alone', () => {
  const values = ['Size: 160 x 160 fields', 'World: Greenland', 'Players: 4'];
  assert.deepEqual(read(values), values);
  const answers = ['1. What happened to the old bridge here?', '2. Where is the captain?', '3. Goodbye.'];
  assert.deepEqual(read(answers), answers);
  assert.deepEqual(read(['1. What happened to the bridge that', 'was here when I was young?', '2. Goodbye.']), ['1. What happened to the bridge that was here when I was young?', '2. Goodbye.']);
  const cjk = ['1. 一条暗色九棘日鲈。与鲈鱼和', '蓝鳃太阳鱼是近亲。', '2. 我可以试试。'];
  assert.deepEqual(read(cjk, { letter: 20 }), ['1. 一条暗色九棘日鲈。与鲈鱼和蓝鳃太阳鱼是近亲。', '2. 我可以试试。']);
});

test('answers to choose from stay apart, also when the first is the longest', () => {
  const answers = ['I will bring the letter to your brother.', 'Not today.', 'Who are you?'];
  assert.deepEqual(read(answers), answers);
  assert.deepEqual(read(['I will bring it to your brother.', 'I have no time for your letters.']).length, 2);
});

test('title, description without a full stop, values', () => {
  const card = ['Old map', 'Shows the way to the hidden valley in', 'the north, where the dwarves are said', 'to have buried their king', 'Weight: 1', 'Price: 20'];
  assert.deepEqual(read(card), ['Old map', 'Shows the way to the hidden valley in the north, where the dwarves are said to have buried their king', 'Weight: 1', 'Price: 20']);
  const title = column(['The hidden valley of the', 'Dwarves from the mountains dug here']);
  assert.equal(readScreen(title).length, 1);
  title[0].color = { fg: [255, 210, 80] }; title[1].color = { fg: [240, 240, 240] };
  assert.equal(readScreen([{ ...title[0], text: 'The hidden valley now' }, title[1]]).length, 2);
});

test('running text without capitals or full stops is not a list', () => {
  const drinks = ['7 vodka or 7 rums or 7 whiskey or 7 single', 'malt whiskey or 7 tequilas or 7 gins or 7', 'moonshines or 7 brandy or 7 ethanol or 7', 'denatured alcohol or 1 tallow'];
  assert.deepEqual(read(drinks), [drinks.join(' ')]);
  const korean = ['이 튼튼한 전투용 칼은 사용자의', '손가락 관절을 보호하는 강철', '가드를 갖추고 있습니다'];
  assert.deepEqual(read(korean, { letter: 18 }), [korean.join(' ')]);
  const japanese = ['野生のベリーが', '生えている茂みや果樹園を', '探そう']; // broken by hand, behind a particle
  assert.deepEqual(read(japanese, { letter: 20 }), [japanese.join('')]);
  const german = ['Eine Scheibe Toast mit', 'Erdnussbutter gibt mehr', 'Herzhaftigkeit und', 'Kalorien'];
  assert.deepEqual(read(german), [german.join(' ')]);
});

test('skips numbers and symbols', () => {
  assert.equal(worthTranslating('120 / 450'), false);
  assert.equal(worthTranslating('LV'), true);
  assert.equal(worthTranslating('X'), false);
  assert.equal(worthTranslating('剣'), true);
});

test('similarity', () => {
  assert.equal(similarity('abc', 'abc'), 1);
  assert.ok(similarity('The bridge is out.', 'The bridge is out') > 0.94);
  assert.ok(similarity('The bridge is out.', 'Where is Wren?') < 0.5);
});

test('leaves out arrows and stray dots, but not a line made of dots', () => {
  const box = [row('•.', 138, 20, 14, 12), row('Then carry her. It\'s not that deep.', 140, 60, 420), row('V', 1100, 120, 16, 16)];
  assert.equal(readDialogue(box).text, 'Then carry her. It\'s not that deep.');
  assert.equal(readDialogue(box).speaker, '');
  assert.equal(readDialogue([row('Who goes there? ▼', 140, 60, 420)]).text, 'Who goes there?');
  assert.equal(readDialogue([row('…!?', 140, 60, 60)]).text, '…!?');
  assert.equal(readDialogue([row('Wren goes first, then the rest.', 140, 60, 420), row('1', 1132, 110, 14, 14)]).text, 'Wren goes first, then the rest.');
  assert.equal(readDialogue([row('How many are left of them, then?', 140, 60, 420), row('5', 140, 100, 14)]).text, 'How many are left of them, then? 5');
  assert.equal(readDialogue([row('How many are left of them, then?', 140, 60, 420), row('No', 332, 100, 36)]).text, 'How many are left of them, then? No');
  assert.deepEqual(withoutSigns([row('待って', 140, 20, 90), row('……', 140, 60, 60)]).map((l) => l.text), ['待って', '……']);
});

test('rows of a table stay apart, two columns of running text do not break up', () => {
  const table = [row('Rusty key', 420, 110, 90, 24), row('Opens something in the old mill.', 630, 110, 270, 24), row('Healing potion', 420, 148, 130, 24), row('Restores 50 health over ten seconds.', 630, 148, 305, 25), row('Wolf pelt', 420, 186, 80, 26), row('The tanner pays well for these.', 630, 186, 290, 24)];
  const read = readScreen(table);
  assert.equal(read.length, 6);
  assert.equal(new Set(read.map((b) => b.lineHeight)).size, 1);
  const columns = [row('I waited for you at the old bridge', 100, 100, 300), row('The captain says that the road to', 500, 100, 300), row('until the lamps went out.', 100, 136, 220), row('the north has been closed.', 500, 136, 230)];
  assert.deepEqual(readScreen(columns).map((b) => b.text), ['I waited for you at the old bridge until the lamps went out.', 'The captain says that the road to the north has been closed.']);
});

test('a light taken for a letter is left out, a short word in the colour of the text is not', () => {
  const white = { fg: [255, 255, 255] }, dim = { fg: [136, 126, 105] };
  const line = { ...row('Where were you when the mill burned down?', 140, 60, 520), color: white };
  assert.equal(readDialogue([line, { ...row('6', 900, 60, 16), color: dim, conf: 0.7 }]).text, line.text);
  assert.equal(readDialogue([line, { ...row('No', 140, 100, 40), color: white }]).text, `${line.text} No`);
  assert.equal(readDialogue([{ ...row('6', 900, 60, 16), color: dim }]).text, '6');
});

test('sees which labels are centred, how much room they have, and leaves a logo out', () => {
  const buttons = readScreen([row('NEW GAME', 700, 400, 220), row('CONTINUE', 710, 480, 200), row('LOAD', 760, 560, 100)]);
  assert.deepEqual(buttons.map((b) => b.centred), [true, true, true]);
  const list = readScreen([row('Music Volume', 100, 100, 200), row('Resolution', 100, 160, 150), row('1920x1080 60 Hz High', 420, 160, 260), row('Fullscreen Mode', 100, 220, 230)]);
  assert.deepEqual(list.map((b) => b.centred), [false, false, true, false]);
  assert.equal(list[1].roomRight, 170);
  assert.equal(list[2].roomLeft, 170);
  assert.equal(list[0].roomRight, null);
  const para = readScreen([row('Bring the smith three pieces of iron from the', 100, 100, 640), row('mine north of the village, then come back to', 100, 136, 620), row('collect your reward.', 100, 172, 280)]);
  assert.equal(para[0].centred, false);
  const title = [row('THE MURDER', 1000, 100, 600, 120), row('NEW GAME', 700, 400, 220), row('CONTINUE', 710, 480, 200), row('OPTIONS', 700, 560, 180), row('EXIT GAME', 1000, 560, 200)];
  assert.deepEqual(readScreen(title, 1080).map((b) => b.text), ['NEW GAME', 'CONTINUE', 'OPTIONS', 'EXIT GAME']);
  assert.equal(readScreen([row('CHAPTER ONE', 600, 400, 700, 120), row('The long way home', 700, 560, 500, 40)], 1080).length, 2);
  // Small texts beside it, such as a version number or a notification, do not turn a menu in large letters into logos.
  const large = [row('THE TOWER', 60, 170, 630, 130), row('Begin the game', 60, 820, 400, 105), row('Options', 60, 925, 220, 110), row('Quit', 60, 1030, 130, 98)], small = ['Press Tab to open the overlay', 'Version 1.2.4', 'A friend is online', 'Would you like to play?', 'View message', 'Close'].map((t, i) => row(t, 1500, 40 + 50 * i, 260, 20));
  assert.deepEqual(readScreen([...small, ...large], 1200, 1920).map((b) => b.text).filter((t) => large.some((r) => r.text === t)), large.map((r) => r.text));
});

test('a light right behind the last letter is not read along', () => {
  assert.equal(readDialogue([row("It's not that deep.º", 20, 0, 300)]).text, "It's not that deep.");
  assert.equal(readDialogue([row('Llegaste el 1.º', 20, 0, 300)]).text, 'Llegaste el 1.º');
});

test('takes arrows beside a name off', () => {
  const rows = [row('CONDUCTOR>>>>', 20, 0, 220, 26), row('Thank you, my wife is very excited about it.', 20, 50, 640), row('She has the tickets.', 20, 86, 300)];
  assert.equal(readDialogue(rows).speaker, 'CONDUCTOR');
  assert.equal(readDialogue([row('>CONDUCTOR>', 20, 0, 220, 26), ...rows.slice(1)]).speaker, 'CONDUCTOR');
});

test('a box without a single letter counts as empty', () => {
  const c = { fg: [255, 255, 255], bg: [0, 0, 0], contrast: 200 };
  assert.equal(describe([{ ...row('0', 300, 40, 20), color: c }]).text, '');
  assert.equal(describe([{ ...row('……', 300, 40, 60), color: c }]).text, '');
  assert.equal(describe([{ ...row('3 coins!', 300, 40, 120), color: c }]).text, '3 coins!');
});

test('rows of one list get one type size, whatever else is on the screen', () => {
  const list = [row('Rusty key', 420, 200, 120, 31), row('Healing potion', 421, 250, 160, 27), row('Wolf pelt', 420, 300, 110, 30), row('Broken lantern', 422, 350, 165, 25)];
  const icons = Array.from({ length: 8 }, (_, i) => row(`Shortcut ${'abcdefgh'[i]}`, 10 + 7 * i, 100 + 90 * i, 70 + 3 * i, 21));
  const sizes = readScreen([...list, ...icons]).filter((b) => b.x > 400).map((b) => b.lineHeight);
  assert.equal(new Set(sizes).size, 1);
});


test('a menu of two-character words is read completely', () => {
  const at = (text, x, y, w = 60, h = 35) => ({ text, x, y, w, h, conf: 0.999, size: 26 });
  const lines = [at('帰り道の物語を読みますか', 664, 249, 300, 32), at('設定', 710, 541), at('地図', 1200, 700), at('装備', 90, 420), at('はじめから', 674, 340, 130)];
  assert.deepEqual(readScreen(lines, 1080).map((b) => b.text).sort(), lines.map((l) => l.text).sort());
});

test('a short name on a plate of its own above the text is not taken for an arrow', () => {
  const at = (text, x, y, w, h = 34, conf = 0.99) => ({ text, x, y, w, h, conf, size: 26 });
  const text = [at('橋の上で待っているから、', 40, 70, 420), at('灯りが消える前に来て。', 40, 112, 400)];
  assert.equal(readDialogue([at('ミラ', 150, 14, 60), ...text]).speaker, 'ミラ');
  assert.equal(withoutSigns([...text, at('マ', 980, 150, 24, 24, 0.97)]).length, 2, 'the arrow in the corner still goes');
});

test('two sizes of type that happen to start at the same place are kept apart', () => {
  const at = (text, x, y, w, h, size) => ({ text, x, y, w, h, size, conf: 1 });
  const lines = [at('New game', 675, 341, 131, 33, 25.8), at('Continue the journey', 615, 408, 251, 34, 25), at('Settings', 689, 545, 102, 35, 26.9), at('Credits', 628, 617, 67, 22, 19.4), at('Press any key to begin', 120, 745, 162, 21, 15.4)];
  const read = readScreen(lines, 1080, 1920), of = (text) => read.find((b) => b.text === text);
  assert.equal(of('Credits').size, 19.4);
  assert.equal(of('Settings').centred, true);
  assert.equal(of('Press any key to begin').centred, false, 'at the left edge texts start flush');
});

test('a list set from the left stays that way, even if a box or two are a little off', () => {
  // The languages on the settings page of a Ren'Py game, as they were measured
  const at = (text, x, y, w, h = 33) => ({ text, x, y, w, h, size: 26.4, conf: 1 });
  const list = [at('Language', 1005, 300, 149, 36), at('English', 1026, 334, 98, 36), at('Česky', 1027, 369, 82, 37), at('Dansk', 1028, 408, 81, 30), at('Français', 1028, 444, 104), at('Italiano', 1015, 480, 111, 31), at('Bahasa Melayu', 1030, 517, 186, 30)];
  const read = readScreen(list, 1080, 1920), of = (text) => read.find((b) => b.text === text);
  assert.ok(read.every((b) => !b.centred));
  assert.deepEqual([of('Italiano').x, of('Italiano').w], [1027, 99], 'begins where the others do');
  assert.equal(of('Language').x, 1005, 'a heading may stand out');
  const menu = readScreen([at('开始', 900, 400, 60), at('载入', 901, 460, 60), at('设置', 900, 520, 60)], 1080, 1920);
  assert.ok(menu.every((b) => b.centred), 'equally long, in the middle of the screen');
  assert.ok(readScreen([at('开始', 300, 400, 60), at('载入', 301, 460, 60), at('设置', 300, 520, 60)], 1080, 1920).every((b) => !b.centred));
});
