import test from 'node:test';
import assert from 'node:assert/strict';
import { ctcDecode, joinOverlaps, mapToBoxes, Ocr, repair } from '../src/worker/ocr.js';

test('repairs I and l only where one of them makes no word', () => {
  assert.equal(repair("You're the best l've got left, and l'm sure."), "You're the best I've got left, and I'm sure.");
  assert.equal(repair('l think he wiIl come.'), 'I think he will come.');
  assert.equal(repair("I'Il ask her. They'lI see. Dieu dit qu'Il vient, dall'Illinois."), "I'll ask her. They'll see. Dieu dit qu'Il vient, dall'Illinois.");
  assert.equal(repair('Wren is afraid ofºthe dark. .'), 'Wren is afraid of the dark.');
  assert.equal(repair('El n.º 1, 1º de mayo.'), 'El n.º 1, 1º de mayo.');
  assert.equal(repair('私には卜カゲ達の力、口シア、データが二つ、エルフ一人、スト一リー'), '私にはトカゲ達の力、ロシア、データが二つ、エルフ一人、ストーリー');
  assert.equal(repair('アッシユも、チヤンス、ミユキ、チヨ、イヤリング'), 'アッシュも、チャンス、ミユキ、チヨ、イヤリング');
  assert.equal(repair('すベて、遊ベるよ！ 学校ヘ行く。食ベ、レべル、ページ、のベッド、ヘルプ'), 'すべて、遊べるよ！ 学校へ行く。食べ、レベル、ページ、のベッド、ヘルプ');
  assert.equal(repair('タブレツト、ベツド、スポーツトレーニング、ドイツトップ'), 'タブレット、ベッド、スポーツトレーニング、ドイツトップ');
  assert.equal(repair('ニ人は入ロで協カした。エ場、タ方、3カ国、ロシア人、友人ハルカ、ビール二本、カニ'), '二人は入口で協力した。工場、夕方、3カ国、ロシア人、友人ハルカ、ビール二本、カニ');
  assert.equal(repair('おお一。わ一い、もう一度、その一'), 'おおー。わ一い、もう一度、その一');
  assert.equal(repair('塔へ行<'), '塔へ行く');
  assert.equal(repair('東へ行＜！ <次へ> 金<100'), '東へ行く！ <次へ> 金<100');
  assert.equal(repair('온다!너흰 늦었어,벌써'), '온다! 너흰 늦었어, 벌써');
  assert.equal(repair('Du wirst es genieBen, groBer Held! Es ist heiB.'), 'Du wirst es genießen, großer Held! Es ist heiß.');
  assert.equal(repair('Sold on eBay.'), 'Sold on eBay.');
  assert.equal(repair('Well.. not really.… (sigh)….'), 'Well... not really... (sigh)...');
  assert.equal(repair('行こう……'), '行こう……');
  assert.equal(repair('でした....トカゲ達が…'), 'でした……トカゲ達が…');
  assert.equal(repair('Hm…… no.'), 'Hm... no.');
  assert.equal(repair('Owņer: Zażółć gęślą jaźń, Đường phố, İstanbul, señor, cœur'), 'Owner: Zażółć gęślą jaźń, Đường phố, İstanbul, señor, cœur');
  assert.equal(repair("L'ami de l'école, l'dée"), "L'ami de l'école, l'dée");
  assert.equal(repair('XI. Kapitel, WILL, Illinois'), 'XI. Kapitel, WILL, Illinois');
});

test('finds one box per connected area', () => {
  const w = 40, h = 20, p = new Float32Array(w * h);
  for (let y = 4; y < 9; y++) for (let x = 3; x < 20; x++) p[y * w + x] = 0.9;
  for (let y = 12; y < 17; y++) for (let x = 25; x < 38; x++) p[y * w + x] = 0.9;
  assert.equal(mapToBoxes(p, w, h).length, 2);
});

test('drops repeats and blanks when decoding', () => {
  const steps = [[0, 1, 0], [0, 1, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].flat();
  assert.equal(ctcDecode(Float32Array.from(steps), 5, 3, ['a', 'b']).text, 'aab');
});

test('the script is chosen by the text, not by a name in Latin letters or an arrow beside it', async () => {
  const ocr = new Ocr(null, ''), name = { w: 120, h: 35 }, arrow = { w: 13, h: 11 }, text = { w: 307, h: 30 };
  const reader = (own, mine) => async (img, b, by) => {
    if (b === name) return { text: 'Huraldur', conf: 0.99 };
    if (b === arrow) return by === 'main' ? { text: 'V', conf: 0.85 } : { text: '우', conf: 0.9 };
    return by === own ? { text: mine, conf: 0.98 } : { text: own === 'main' ? 'We are leaving.' : '. !', conf: 0.86 };
  };
  ocr.recognise = reader('cyrillic', 'Мы идём.');
  assert.equal(await ocr.choose(null, [name, text, arrow]), 'cyrillic');
  ocr.recognise = reader('korean', '수비'); // the text has only just begun and is smaller than the name
  assert.equal(await ocr.choose(null, [name, { w: 59, h: 38 }]), 'korean');
  ocr.recognise = reader('main', 'We are leaving.');
  assert.equal(await ocr.choose(null, [name, text, arrow]), 'main');
});

test('two boxes that share a letter become one, neighbours stay apart', () => {
  const joined = joinOverlaps([{ x: 93, y: 66, w: 148, h: 35, score: 0.9 }, { x: 56, y: 74, w: 54, h: 26, score: 0.8 }, { x: 260, y: 66, w: 90, h: 35, score: 0.9 }, { x: 60, y: 110, w: 200, h: 34, score: 0.9 }]);
  assert.deepEqual(joined.map((b) => [b.x, b.y, b.w, b.h]), [[56, 66, 185, 35], [260, 66, 90, 35], [60, 110, 200, 34]]);
  const dots = joinOverlaps([{ x: 267, y: 46, w: 466, h: 23, score: 0.9 }, { x: 741, y: 52, w: 28, h: 11, score: 0.9 }, { x: 790, y: 50, w: 12, h: 11, score: 0.9 }]);
  assert.deepEqual(dots.map((b) => [b.x, b.w]), [[267, 502], [790, 12]]); // the sign for the next page is not wide
});
