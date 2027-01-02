import test from 'node:test';
import assert from 'node:assert/strict';
import { ctcDecode, joinOverlaps, mapToBoxes, Ocr, repair, withoutAccents } from '../src/worker/ocr.js';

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
  assert.equal(repair('You are tøø anxious. Ønly møre places!'), 'You are too anxious. Only more places!', 'a word in italics');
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

test('in an English text a speck of light above a letter does not count as an accent, but a name keeps its own', () => {
  const chars = ['m', 'e', 'è', 'Z', 'o', 'ë', 'が', 'か', 'ł', 'l', 'É', 'E', ' '], plain = withoutAccents(chars), at = (row) => Float32Array.from([0, ...chars].map((c) => row[c] ?? 0));
  assert.deepEqual([...plain], [0, 0, 0, 2, 0, 0, 2, 0, 0, 10, 0, 12, 0, 0]);
  const read = (rows, english) => ctcDecode(Float32Array.from(rows.flatMap((r) => [...at(r)])), rows.length, chars.length + 1, chars, english && plain).text;
  const speck = [{ m: 1 }, { è: 0.56, e: 0.41 }], beside = [{ m: 1 }, { è: 0.99 }, { è: 0.6, e: 0.3 }], sure = [{ m: 1 }, { ë: 0.997, e: 0.002 }];
  const name = [{ Z: 1 }, { o: 1 }, { ë: 0.7, e: 0.25 }], first = [{ É: 0.6, E: 0.3 }, { l: 1 }];
  assert.deepEqual([speck, beside, sure].map((r) => read(r, true)), ['me', 'me', 'më']);
  assert.deepEqual([name, first, [...name, { ' ': 1 }, ...speck]].map((r) => read(r, true)), ['Zoë', 'Él', 'Zoë me'], 'an accent in a name can be just as uncertain');
  assert.deepEqual([speck, beside, sure, name].map((r) => read(r, false)), ['mè', 'mè', 'më', 'Zoë'], 'in other languages the letter may be right all the same');
});

test('that the game is in English says nothing about what else is on the screen', async () => {
  const chars = ['m', 'e', 'è'], ocr = new Ocr({ Tensor: class { constructor(type, data, dims) { Object.assign(this, { data, dims }); } } }, '');
  const session = { inputNames: ['in'], outputNames: ['out'], run: async () => ({ out: { dims: [1, 2, 4], data: Float32Array.of(0, 1, 0, 0, 0, 0, 0.4, 0.6) } }) };
  ocr.recogniser = async () => ({ session, chars, plain: withoutAccents(chars) });
  ocr.english = true;
  const read = async (width, height) => (await ocr.recognise({ width, height, data: new Uint8ClampedArray(width * height * 4) }, { x: 0, y: 0, w: 96, h: 48 })).text;
  assert.deepEqual([await read(1076, 178), await read(1920, 1080)], ['me', 'mè']);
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
  // A hand in front of two rows, or a name that is written downwards.
  assert.equal(joinOverlaps([{ x: 54, y: 54, w: 40, h: 84, score: 0.9 }, { x: 110, y: 58, w: 200, h: 34, score: 0.9 }, { x: 110, y: 102, w: 180, h: 34, score: 0.9 }]).length, 3);
});

/** Letters made of blocks on a dark ground. "是" and "否" have a gap in the middle as well, but a smaller one than there is between two of them. */
function stack(n, { width = 400, step = 44, columns = 1 } = {}) {
  const height = 60 + n * step, data = new Uint8ClampedArray(width * height * 4), fill = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([v, v, v, 255], (y * width + x) * 4); };
  fill(0, 0, width, height, 20);
  for (let i = 0; i < 9; i++) fill(20 + i * 20, 12, 34 + i * 20, 38, 240);
  for (let c = 0; c < columns; c++) for (let k = 0; k < n; k++) { fill(60 + 60 * c, 60 + k * step, 88 + 60 * c, 70 + k * step, 240); fill(60 + 60 * c, 73 + k * step, 88 + 60 * c, 88 + k * step, 240); }
  return { image: { data, width, height }, fill, boxes: [{ x: 14, y: 6, w: 190, h: 38, score: 0.9 }, ...Array.from({ length: columns }, (_, c) => ({ x: 54 + 60 * c, y: 54, w: 40, h: n * step - 16 + 12, score: 0.9 }))] };
}
const reader = (boxes, texts) => Object.assign(new Ocr(null, ''), { detect: async () => boxes, recognise: async (img, b) => (b.w > 100 ? { text: '要保存进度吗？', conf: 0.98 } : { text: b.h > 60 ? '是否' : texts[Math.round((b.y - 54) / 44)] ?? '', conf: 0.95 }) });

test('"是" above "否" are two answers, although they are found in one box', async () => {
  for (const texts of [['是', '否'], ['买', '卖', '走'], ['一', '二', '三', '四']]) {
    const { image, boxes } = stack(texts.length), ocr = reader(boxes, texts), first = await ocr.read(image);
    assert.deepEqual(first.lines.map((l) => l.text), ['要保存进度吗？', ...texts]);
    for (const [k, l] of first.lines.slice(1).entries()) assert.ok(Math.abs(l.y + l.h / 2 - 74 - 44 * k) < 5, `${l.text} at ${l.y}`);
    // What has not changed is not read again.
    ocr.recognise = async () => { throw new Error('read again'); };
    assert.deepEqual((await ocr.read(image, { before: { image, lines: first.lines } })).lines, first.lines);
  }
  // Beside a row of text, or if they are no single characters, they are left as they are.
  const { image, boxes } = stack(2);
  assert.deepEqual((await reader([boxes[0], boxes[1], { x: 110, y: 58, w: 200, h: 34, score: 0.9 }], ['是', '否']).read(image)).lines.filter((l) => l.x < 100 && l.y > 50).map((l) => l.text), ['是否']);
  assert.deepEqual((await reader(boxes, ['Ye', 'No']).read(image)).lines.map((l) => l.text), ['要保存进度吗？', '是否']);
  // Two columns beside each other are a text that is written downwards.
  const columns = stack(5, { columns: 2 });
  assert.equal((await reader(columns.boxes, ['今', '日', 'は', '早', 'く']).read(columns.image)).lines.some((l) => l.text === '今'), false);
  // Short ones below a row of text are answers in two columns.
  const pairs = stack(2, { columns: 2 });
  assert.deepEqual((await reader(pairs.boxes, ['右', '左']).read(pairs.image)).lines.slice(1).map((l) => l.text), ['右', '右', '左', '左']);
  assert.equal((await reader(pairs.boxes.slice(1), ['右', '左']).read(pairs.image)).lines.some((l) => l.text === '右'), false, 'without a row above them');
  // A scroll bar or the border of the box beside them is no text.
  const bar = stack(2);
  bar.fill(300, 50, 306, 145, 180);
  assert.deepEqual((await reader([...bar.boxes, { x: 296, y: 46, w: 14, h: 102, score: 0.7 }], ['是', '否']).read(bar.image)).lines.filter((l) => l.x < 100).map((l) => l.text), ['要保存进度吗？', '是', '否']);
  // A whole screen: there a text may also be written downwards.
  const wide = stack(2, { width: 12000 });
  assert.deepEqual((await reader(wide.boxes, ['出', '口']).read(wide.image)).lines.map((l) => l.text), ['要保存进度吗？', '是否']);
  assert.deepEqual((await reader(wide.boxes, ['是', '否']).read(wide.image)).lines.map((l) => l.text), ['要保存进度吗？', '是', '否']);
});
