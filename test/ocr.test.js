import test from 'node:test';
import assert from 'node:assert/strict';
import { ctcDecode, mapToBoxes, repair } from '../src/worker/ocr.js';

test('repairs I and l only where one of them makes no word', () => {
  assert.equal(repair("You're the best l've got left, and l'm sure."), "You're the best I've got left, and I'm sure.");
  assert.equal(repair('l think he wiIl come.'), 'I think he will come.');
  assert.equal(repair('Wren is afraid ofºthe dark. .'), 'Wren is afraid of the dark.');
  assert.equal(repair('El n.º 1, 1º de mayo.'), 'El n.º 1, 1º de mayo.');
  assert.equal(repair('私には卜カゲ達の力、口シア、データが二つ、エルフ一人、スト一リー'), '私にはトカゲ達の力、ロシア、データが二つ、エルフ一人、ストーリー');
  assert.equal(repair('アッシユも、チヤンス、ミユキ、チヨ、イヤリング'), 'アッシュも、チャンス、ミユキ、チヨ、イヤリング');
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
