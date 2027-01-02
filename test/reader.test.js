import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxReader, Fixtures, Places } from '../src/worker/reader.js';
import { textColors } from '../src/shared/image.js';
import { colorDistance } from '../src/shared/layout.js';

const WHITE = { fg: [248, 250, 250], bg: [60, 75, 72], contrast: 180, spread: 22 };
const row = (text, x, y, w, h = 37, conf = 0.999) => ({ text, x, y, w, h, conf, color: WHITE, size: Math.round(0.76 * h) });
/** A dark picture with n light strokes in it. */
function picture(strokes, width = 400, height = 100) {
  const data = new Uint8ClampedArray(width * height * 4).fill(60);
  for (let s = 0; s < strokes; s++) for (let y = 40; y < 70; y++) for (let x = 20 + s * 12; x < 26 + s * 12; x++) data.set([248, 250, 250, 255], (y * width + x) * 4);
  return { data, width, height };
}

test('a box that begins too far left is cut to where the text usually begins', () => {
  const places = new Places();
  for (const text of ['もしかして、ノベルゲーム', 'ききたい？ききたいよね？', 'そんな君に、耳寄りな']) places.learn([row('あかね', 16, 13, 98), row(text, 57, 66, 500)]);
  assert.deepEqual(places.within({ x: 57, y: 65, w: 420, h: 38 }), []);
  assert.deepEqual(places.within({ x: 400, y: 65, w: 300, h: 38 }), []); // something else on the same height
  const [cut, ...more] = places.within({ x: 1, y: 56, w: 427, h: 60 });
  assert.equal(more.length, 0);
  assert.ok(Math.abs(cut.x - 57) < 2 && Math.abs(cut.y - 66) < 2 && Math.abs(cut.h - 37) < 2 && Math.abs(cut.x + cut.w - 428) < 2, JSON.stringify(cut));
});

test('of two places at the same height only the usual one is tried', () => {
  const places = new Places();
  for (let i = 0; i < 5; i++) places.learn([row('ティラノスクリプト', 52, 67, 374, 34)]);
  for (let i = 0; i < 2; i++) places.learn([row('ラノスクリプト', 128, 67, 298, 35)]);
  assert.equal(places.within({ x: 0, y: 56, w: 430, h: 60 }).length, 1);
});

test('a row that begins where the other rows begin is not cut, even if the last one there began further right', () => {
  const places = new Places();
  // A list whose last dash was not read.
  for (let n = 0; n < 3; n++) places.learn([{ x: 34, y: 34, h: 54, conf: 0.99, text: 'Some missing tests' }, { x: 30, y: 102, h: 55, conf: 0.99, text: '- Add test cases' }, { x: 69, y: 239, h: 47, conf: 0.99, text: 'Make a better test' }]);
  assert.deepEqual(places.within({ x: 28, y: 238, w: 183, h: 57 }), []);
  assert.equal(places.within({ x: 5, y: 238, w: 206, h: 57 }).length, 1); // here something stands beside it
});

test('letters that the picture hides from the finder are looked for by their colour', async () => {
  const asked = [];
  const reader = new BoxReader({ async read(image, o) {
    asked.push(Boolean(o.findIn));
    if (image.strokes === 'plain' || o.findIn) return { lines: [row('ティラノスクリプト', 52, 67, 374)], recogniser: 'main' };
    return { lines: [{ ...row('A', 213, 0, 620, 208, 0.77), color: { fg: [10, 11, 12], bg: [63, 71, 69], contrast: 58, spread: 22 } }], recogniser: 'main' };
  } });
  assert.equal((await reader.read(Object.assign(picture(20), { strokes: 'plain' }))).text, 'ティラノスクリプト');
  assert.equal((await reader.read(picture(20))).text, 'ティラノスクリプト');
  assert.deepEqual(asked, [false, false, true]);
  assert.equal((await reader.read(picture(0))).text, ''); // no letters there: no second try
  assert.equal(asked.length, 4);
});

test('a short name that the finder has overlooked is looked for where names usually stand', async () => {
  const BLUE = { fg: [143, 208, 255], bg: [60, 75, 72], contrast: 150, spread: 10 }, name = (text) => ({ ...row(text, 52, 20, text.length * 20), color: BLUE });
  let now = [], strip = [], areas = 0;
  const reader = new BoxReader({ async read() { return { lines: now, recogniser: 'main' }; }, async readIn(image, area) { areas++; assert.ok(area.x >= 0 && area.y >= 0 && area.h < 100); return strip; } });
  const read = async (rows, inStrip = []) => { now = rows; strip = inStrip; const f = await reader.read(picture(20, 700, 160)); return `${f.speaker}: ${f.text}`; };
  // Nothing is known about names yet.
  assert.equal(await read([row('It was a dark night in the harbour.', 52, 66, 560)]), ': It was a dark night in the harbour.');
  assert.equal(areas, 0);
  assert.equal(await read([name('Hauptmann'), row('So you have come after all.', 52, 66, 460)]), 'Hauptmann: So you have come after all.');
  assert.equal(await read([name('Mara'), row('I said that I would come.', 52, 66, 440)]), 'Mara: I said that I would come.');
  assert.equal(await read([row('どこへ行くの？', 52, 66, 190)], [name('ミラ')]), 'ミラ: どこへ行くの？');
  assert.equal(areas, 1);
  // Nobody speaks here, and what is found in that strip lies elsewhere or is a single letter.
  assert.equal(await read([row('The door falls shut behind them.', 52, 66, 540)], [{ ...name('Inn'), x: 160 }]), ': The door falls shut behind them.');
  assert.equal(await read([row('Then it is quiet again.', 52, 66, 400)], [name('I')]), ': Then it is quiet again.');
});

test('a row that cannot be read makes the reader look for another script, but not for ever', async () => {
  const asked = [];
  let strange = true;
  const reader = new BoxReader({ async read(image, { recogniser }) { asked.push(recogniser); return { lines: [row('Huraldur', 34, 25, 120)], recogniser: 'main', strange }; } });
  for (let i = 0; i < 12; i++) await reader.read(picture(0));
  assert.deepEqual(asked.slice(0, 5), Array(5).fill('auto'));
  assert.deepEqual(asked.slice(5), ['main', 'main', 'main', 'main', 'main', 'main', 'auto', 'main']); // then only now and then
  strange = false;
  await reader.read(picture(0));
  strange = true;
  await reader.read(picture(0));
  await reader.read(picture(0));
  assert.equal(asked.at(-1), 'auto');
});

test('the first line in another script is read in the same picture', async () => {
  const lines = { main: ['Chapter One'], korean: ['어서 오세요, 우리 마을에.'] };
  let text = 'main';
  const reader = new BoxReader({ async read(image, { recogniser }) { const used = recogniser === 'auto' ? text : recogniser; return { lines: used === text ? lines[text].map((t) => row(t, 34, 25, 320)) : [], recogniser: used, strange: used !== text }; } });
  assert.equal((await reader.read(picture(0))).text, 'Chapter One');
  text = 'korean';
  assert.equal((await reader.read(picture(0))).text, '어서 오세요, 우리 마을에.');
  assert.equal(reader.settled, 'korean');
  text = 'main';
  assert.equal((await reader.read(picture(0))).text, 'Chapter One');
});

test('what stays while the lines change is not part of them, a line that is being typed out is', () => {
  const f = new Fixtures(), names = new Set(['Sylvie']), menu = row('Map Quests Party Notes', 445, 160, 320, 18), name = row('Sylvie', 238, 0, 100);
  const read = (...texts) => f.without([name, ...texts.map((t, i) => row(t, 265, 44 + i * 30, 500, 28)), menu], names).map((l) => l.text);
  for (const second of ['but', 'but today I', 'but today I just could not', 'but today I just could not concentrate on it.']) assert.equal(read("Professor Eileen's lectures are interesting,", second).length, 4);
  read('Hi there! How was class?'); // what stands below a question might be an answer
  read('It was fine, I think.');
  assert.deepEqual(read('Sure! Let us go home.'), ['Sylvie', 'Sure! Let us go home.']);
  assert.deepEqual(read("Professor Eileen's lectures are interesting,", 'but today was different.'), ['Sylvie', "Professor Eileen's lectures are interesting,", 'but today was different.']);
  // Found in two pieces this time.
  assert.deepEqual(f.without([name, row('Are you going home now?', 265, 44, 300), row('Map Quests', 445, 160, 120, 18), row('Party Notes', 590, 160, 175, 18)], names).map((l) => l.text), ['Sylvie', 'Are you going home now?']);
  // Somebody else speaks for the first time, in the place where the first name has stood all along.
  assert.deepEqual(f.without([row('Eileen', 245, 0, 80), row('Have you done your homework?', 265, 44, 300)], names).map((l) => l.text), ['Eileen', 'Have you done your homework?']);
});

test('a question above a selection that moves to and fro is no button', () => {
  const f = new Fixtures(), none = new Set(), D = (y) => row('D', 59, y, 23, 23), asked = row('Do you want to save?', 54, 96, 322), yes = row('Yes', 94, 140, 57), no = row('No', 95, 186, 53);
  for (let n = 0; n < 6; n++) for (const y of [143, 189]) {
    const left = f.without([asked, yes, no, D(y)].sort((a, b) => a.y - b.y), none).map((l) => l.text);
    assert.ok(left.includes('Do you want to save?') && left.includes('D'), `${n}: ${left}`);
  }
  // The next lines stand in the same place.
  assert.deepEqual(f.without([row('Captain', 53, 41, 194), row('Where shall we go?', 53, 95, 300), row('To the old harbour.', 53, 140, 280)], none).map((l) => l.text), ['Captain', 'Where shall we go?', 'To the old harbour.']);
});

test('where other lines come and go, nothing is taken for a button', () => {
  const f = new Fixtures(), none = new Set(), read = (...texts) => f.without(texts.map((t, i) => row(t, 54, 50 + i * 45, t.length * 16)), none).map((l) => l.text);
  read('So you have come after all.', 'I had given up hope.');
  read('Well then, let us see', 'what I can offer you today.');
  for (const goods of [['Rope', 'Lantern', 'Bread'], ['Iron sword', 'Leather armour', 'Round shield'], ['Healing herbs', 'Antidote', 'Book of spells'], ['Old map', 'Compass', 'Spyglass']]) assert.deepEqual(read('What would you like to buy?', ...goods), ['What would you like to buy?', ...goods]);
  assert.deepEqual(read('Thank you, come again!', 'And take care on the road.'), ['Thank you, come again!', 'And take care on the road.']);
});

test('the same answers below several questions are no buttons, for they go away in between and come back together', () => {
  const none = new Set(), rows = (texts) => texts.map((t, i) => row(t, i && /^(?:Trade|Refuse|Yes|No|Auto|Skip|Tell me more|W.*\?|Is it dangerous\?)$/.test(t) ? 94 : 54, 50 + i * 45, t.length * 16, /^(?:Auto|Skip)$/.test(t) ? 20 : 28));
  const f = new Fixtures(), read = (...texts) => f.without(rows(texts), none).map((l) => l.text);
  const typed = (text, ...more) => { for (let n = 6; n < text.length; n += 6) read(text.slice(0, n)); return read(text, ...more); };
  typed('Welcome to my shop.', 'What can I do for you?');
  for (const [question, answer] of [['That sword costs 300 gold. Buy it?', 'Thank you very much!'], ['Would you like to equip it right now?', 'It suits you well.'], ['Do you need anything else today?', 'Then farewell, traveller.'], ['Save your progress before leaving?', 'Saved.']]) {
    assert.deepEqual(typed(question, 'Trade', 'Refuse'), [question, 'Trade', 'Refuse']);
    assert.deepEqual(typed(answer), [answer]);
  }
  // One question after the other, and nothing in between. The second answer is found a little later.
  for (const question of ['Shall we trade with this village?', 'And what about the people beyond the river?', 'Will you have the old horse as well?', 'Is there anything else that you want?', 'And the ring that nobody wants to wear?']) {
    typed(question, 'Trade');
    assert.deepEqual(read(question, 'Trade', 'Refuse'), [question, 'Trade', 'Refuse']);
  }
  // One of them is always the same, the others are not.
  for (const [question, more] of [['The miller would like to have your horse.', 'Tell me more'], ['Here is a ring that nobody wants to wear.', 'What is it worth?'], ['There is one last thing, an old book.', 'Who asks for it?'], ['I would not go there after dark.', 'Is it dangerous?'], ['The ferry leaves in an hour.', 'Where to?']]) assert.deepEqual(typed(question, more, 'Refuse'), [question, more, 'Refuse']);
  // "Yes" and "No" stay, even if nobody has ever seen them go.
  const h = new Fixtures();
  for (const question of ['Are you ready for this?', 'Do you like to travel by night?', 'Would you rather stay at home?', 'Have you ever told a lie?', 'Is that your last word?']) assert.deepEqual(h.without(rows([question, 'Yes', 'No']), none).map((l) => l.text), [question, 'Yes', 'No']);
  // Two buttons that are always there, though now and then one is not found.
  const g = new Fixtures(), see = (...texts) => g.without(rows(texts), none).map((l) => l.text);
  for (const text of ['Where have you been all this time?', 'I was looking for you everywhere.', 'Let us go home now, it is late.', 'Nobody has seen her since then.']) { see(text.slice(0, 8), 'Auto', 'Skip'); see(text.slice(0, 20), 'Auto'); see(text, 'Auto', 'Skip'); }
  assert.deepEqual(see('Are you sure about that?', 'Auto', 'Skip'), ['Are you sure about that?']);
  // Later the game shows a map with other names, and afterwards the buttons are back.
  for (const place of ['Old harbour', 'Lighthouse', 'Market place', 'Smugglers cave']) see(place, 'Press A to travel');
  assert.deepEqual(see('What a long way that was.', 'Auto', 'Skip'), ['What a long way that was.']);
});

test('answers beside each other, at the right edge, or of which the selected one is moved are no buttons either', () => {
  const none = new Set(), asked = [['That sword costs 300 gold. Buy it?', 'Thank you very much!'], ['Would you like to equip it right now?', 'It suits you well.'], ['Do you need anything else today?', 'Then farewell, traveller.'], ['Shall I repair your old shield?', 'That was hard work.'], ['Will you come to the feast tonight?', 'We shall see.']];
  const places = { 'beside each other': () => [row('Accept', 100, 140, 90), row('Decline', 330, 140, 100)], 'at the right edge': () => [row('Accept the offer', 755, 95, 208), row('Leave', 886, 140, 77)], moved: (n) => [row('Trade', n ? 100 : 145, 95, 70), row('Refuse', n ? 145 : 100, 140, 90)] };
  for (const [name, list] of Object.entries(places)) {
    const f = new Fixtures(), read = (text, ...more) => f.without([row(text, 54, 50, text.length * 13), ...more], none).map((l) => l.text), typed = (text) => { for (let n = 6; n < text.length + 6; n += 6) read(text.slice(0, n)); };
    for (const [question, reply] of asked) { typed(question); for (const n of [0, 1]) assert.deepEqual(read(question, ...list(n)), [question, ...list(n).map((l) => l.text)], `${name}: ${question}`); typed(reply); }
  }
  // "True" and "False" are there all the time, while one question takes the place of the other.
  const f = new Fixtures();
  for (const text of ['The moon is made of cheese.', 'Water boils at 100 degrees.', 'The sun turns around us.', 'Whales are fish.', 'Iron is heavier than gold.']) assert.deepEqual(f.without([row(text, 54, 50, text.length * 13), row('True', 100, 95, 60), row('False', 100, 140, 70)], none).map((l) => l.text), [text, 'True', 'False']);
});

test('answers that stay while the next question appears at once are no buttons', () => {
  const none = new Set(), list = ['Buy', 'Sell', 'Leave'], f = new Fixtures(), read = (g, text, ...more) => g.without([row(text, 54, 50, text.length * 13), ...more.map((t, i) => row(t, 100, 95 + 45 * i, t.length * 15))], none).map((l) => l.text);
  for (const question of ['Are you ready for this?', 'Is there anything else?', 'Shall I repair your old shield?', 'Do you like to travel by night?', 'Have you ever told a lie?', 'Would you rather stay at home?']) assert.deepEqual(read(f, question, ...list), [question, ...list]);
  // Whole sentences beside each other, and an answer that stands alone.
  for (const list of [['I agree.', 'I refuse.'], ['Of course!', 'Never!'], ['Go on']]) {
    const g = new Fixtures(), see = (text, ...more) => g.without([row(text, 54, 50, text.length * 13), ...more.map((t, i) => row(t, 100 + 320 * i, 125, t.length * 15))], none).map((l) => l.text);
    for (const [question, reply] of [['Are you ready for this?', 'Then let us go.'], ['Shall I repair your old shield?', 'That was hard work.'], ['Do you like to travel by night?', 'I thought so.'], ['Have you ever told a lie?', 'We shall see.'], ['Would you rather stay at home?', 'As you like.']]) { see(question.slice(0, 9)); assert.deepEqual(see(question, ...list), [question, ...list]); see(reply); }
  }
  // What stands below all other texts as well is one if it is smaller than the text. As large as the text, it is what the player can ask about.
  const talk = ['Where have you been?', 'I was looking for you.', 'Is it raining outside?', 'Let us go home now.', 'Nobody has seen her.', 'Who told you that?'];
  for (const [size, left] of [[20, []], [28, ['Wares', 'Rumours']]]) for (const beside of [false, true]) {
    const g = new Fixtures(), see = (text) => g.without([row(text, 54, 50, text.length * 13, 28), row('Wares', 100, 125, 75, size), row('Rumours', beside ? 300 : 100, beside ? 125 : 170, 105, size)], none).map((l) => l.text);
    for (const text of talk) see(text);
    assert.deepEqual(see('Do you know the way?'), ['Do you know the way?', ...left], `${size} ${beside}`);
  }
  // Nobody is asked anything by a speaker who is called "???".
  const h = new Fixtures(), says = (text) => h.without([row('???', 54, 10, 40), row(text, 54, 50, text.length * 13), row('Next', 60, 95, 60)], new Set(['???'])).map((l) => l.text);
  for (const text of ['Come closer, stranger.', 'I have something for you.', 'It is old, but it works.']) says(text);
  assert.deepEqual(says('Take good care of it.'), ['???', 'Take good care of it.']);
});

test('a small label apart from the answers is soon known, even if nothing but questions is asked', () => {
  const none = new Set(), asked = [['Do you know the way?', 'Fight', 'Run away'], ['Is there anything else?', 'Buy', 'Sell', 'Leave'], ['Shall we go together?', 'Accept', 'Decline'], ['Are you ready for this?', 'Buy', 'Sell', 'Leave'], ['Do you like to travel by night?', 'Accept', 'Decline']];
  const last = (small, lists = asked) => {
    const f = new Fixtures(); let left;
    for (const [text, ...answers] of lists) left = f.without([row(text, 60, 24, text.length * 13), ...answers.map((t, i) => row(t, 90, 70 + 42 * i, t.length * 13)), small], none).map((l) => l.text);
    return left.includes(small.text);
  };
  assert.equal(last(row('Old Harbour', 600, 230, 95, 24)), false);
  // Below the others, as large as they are, or beside a single one, it may well be an answer.
  assert.equal(last(row('Never mind', 100, 200, 90, 24)), true);
  assert.equal(last(row('Never mind', 600, 230, 130)), true);
  assert.equal(last(row('Never mind', 600, 230, 90, 24), asked.map(([text, first]) => [text, first])), true);
});

test('dialogue that stands where a menu was is not taken for its buttons', () => {
  const f = new Fixtures(), none = new Set(), read = (...rows) => f.without(rows.map((r) => (Array.isArray(r) ? r : [r, 54])).map(([t, x], i) => row(t, x, 24 + 46 * i, t.length * 14)), none).map((l) => l.text), menu = [['Buy something', 54], ['Sell something', 54], ['Leave the shop', 54]];
  read('Welcome to my shop.', 'What can I do for you?');
  // A shop: below texts that change, the same entries stand all the time.
  for (const text of ['A healing potion, 30 gold.', 'Strong ether, 80 gold.', 'An iron sword, 300 gold.', 'A lantern with oil, 25 gold.', 'Old map of the coast, 60 gold.']) read(text, ...menu);
  for (const [a, b] of [['I hope you will like', 'that sword.'], ['Come back whenever you need', 'something new.'], ['Now I have to look after', 'my horses.'], ['They say that somebody broke into', 'the old mill.']]) { read(a); assert.deepEqual(read(a, b), [a, b]); }
  // The save screen has its tabs where the text stands otherwise. They are known by their words, and other words are none of them.
  const g = new Fixtures(), see = (...rows) => g.without(rows, none).map((l) => l.text), tabs = [['Save', 60], ['Load', 170], ['Settings', 280], ['Menu', 440]].map(([t, x]) => row(t, x, 24, t.length * 14));
  see(...tabs);
  for (const text of ['Come in.', 'Who is there?', 'It is only me.', 'Good night.']) assert.deepEqual(see(row(text, 60, 24, text.length * 14)), [text]);
});

test('a sign that comes and goes alone at the end of every line is a button', () => {
  const none = new Set(), lines = [['It has been such a long time since you', 'left this town without a word.'], ['The harbour is empty now, and most of the', 'people I knew have gone away.'], ['Only the old lighthouse keeper still comes', 'down to the market on Fridays.'], ['He told me that a ship was seen last night', 'close to the northern rocks.'], ['Nobody believes him, of course, for he has', 'said the same thing every winter.'], ['But this time I found a wet footprint on', 'the stairs of the chapel.'], ['Come with me and I will show you where it', 'is before the rain washes it off.']];
  for (const x of [820, 60]) {
    const f = new Fixtures(), next = row('Next', x, 160, 60), at = (texts) => texts.map((t, i) => row(t, 60, 24 + 46 * i, t.length * 14)), read = (texts, ...more) => f.without([...at(texts), ...more], none).map((l) => l.text);
    // At every third line the player clicks before it is complete, so the sign is not there.
    const last = lines.map(([a, b], n) => { read([a.slice(0, 20)]); read([a, b.slice(0, 15)]); return n % 3 === 2 ? null : read([a, b], next); });
    assert.deepEqual(last.at(-1), lines.at(-1), `at ${x}`);
  }
  // Text that is there within a moment: the second row has come together with the sign. That does not make an answer of it.
  const g = new Fixtures(), read = (texts, ...more) => g.without([...texts.map((t, i) => row(t, 60, 24 + 46 * i, t.length * 14)), ...more], none).map((l) => l.text), next = row('Next', 60, 160, 60);
  for (const [n, [a, b]] of [...lines, ...lines.map(([a, b]) => [b, a])].entries()) { read(n % 2 ? [a] : [a, b.slice(0, 12)]); read([a, b], next); }
  assert.deepEqual(read(['Nobody has seen him since that day in May.'], next), ['Nobody has seen him since that day in May.']);
});

test('small grey buttons that are only overlooked have not gone away', () => {
  // Two grey patches where the buttons are, one below the other; everything else is dark.
  const image = { width: 600, height: 200, data: new Uint8ClampedArray(600 * 200 * 4).fill(20) }, GREY = { ...WHITE, fg: [150, 150, 150], bg: [20, 20, 20] };
  const paint = (x, y, w, h, v) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i += 3) image.data.fill(v, (j * 600 + i) * 4, (j * 600 + i) * 4 + 3); };
  const button = (text, y) => ({ ...row(text, 100, y, 60, 20), color: GREY }), wares = button('Wares', 120), rumours = button('Rumours', 160), none = new Set();
  const see = (f, text, ...more) => f.without([row(text, 40, 40, text.length * 12), ...more], none, image).map((l) => l.text);
  const texts = ['Where have you been all this time?', 'I was looking for you everywhere.', 'Let us go home now, it is late.', 'Nobody has seen her since then.', 'Perhaps the captain knows more?', 'Never mind, forget what I said!', 'Quick, somebody is coming here.'];
  // Below every other text neither of them is found.
  const all = (gone, other = []) => { const f = new Fixtures(); let left; for (const [i, t] of texts.entries()) { for (const y of [120, 160]) paint(100, y, 60, 20, i % 2 && gone ? 20 : 150); left = i % 2 ? see(f, t, ...other) : see(f, t, wares, rumours); } return left; };
  assert.deepEqual(all(false), [texts[6]], 'the picture shows them all the time');
  assert.deepEqual(all(true), [texts[6], 'Wares', 'Rumours'], 'they had really gone');
  // The next text stands where they were, and its letters have the same colour.
  const over = [120, 160].map((y, i) => row(['that is what everybody says who comes', 'from the other side of the river'][i], 40, y, 520, 24));
  assert.deepEqual(all(false, over), [texts[6], 'Wares', 'Rumours'], 'other text has taken their place');
});

test('a word that nobody knows belongs to the button bar if it stands there in the same way', () => {
  const none = new Set(), at = (words, x = 200, step = 85) => words.map((t, i) => row(t, x + i * step, 215, t.length * 10, 18));
  for (const words of [['Save', 'Load', 'Auto', 'Skip', 'Log', 'Config', 'Hide'], ['Close', 'Save', 'Load', 'Auto', 'Skip', 'Log']]) assert.deepEqual(new Fixtures().without([row('Mara', 60, 14, 75, 30), row('Hi there! How was class?', 60, 62, 330, 34), ...at(words)], none).map((l) => l.text), ['Mara', 'Hi there! How was class?'], words.join());
  // One of them stands alone on the other side.
  assert.deepEqual(new Fixtures().without([row('Hi there! How was class?', 60, 62, 330, 34), row('Menu', 60, 215, 49, 18), ...at(['Save', 'Load', 'Auto', 'Skip'], 700)], none).map((l) => l.text), ['Hi there! How was class?']);
  // A name beside it is no button, though it is written as small.
  for (const [x, color] of [[60, WHITE], [130, { ...WHITE, fg: [250, 220, 90] }]]) assert.deepEqual(new Fixtures().without([{ ...row('Mara', x, 14, 48, 19), color }, ...at(['Save', 'Load', 'Auto', 'Skip'], 200).map((l) => ({ ...l, y: 14 })), row('Hi there! How was class?', 60, 62, 330, 34)], none).map((l) => l.text), ['Mara', 'Hi there! How was class?']);
  // The last row of the text, in its own type, does not belong to it.
  assert.deepEqual(new Fixtures().without([row('Then go, but promise me that you', 60, 62, 430, 34), row('come back', 60, 208, 120, 34), ...at(['Save', 'Load', 'Auto', 'Skip'], 700)], none).map((l) => l.text), ['Then go, but promise me that you', 'come back']);
});

test('the button bar of a visual novel is left out from the first line on', () => {
  const f = new Fixtures(), none = new Set(), bar = [['Back History', 400, 110], ['Skip', 530, 38], ['Auto', 584, 38], ['Save Q.Save', 637, 110], ['Q.Load Prefs', 761, 110]].map(([t, x, w]) => row(t, x, 162, w, 16));
  assert.deepEqual(f.without([row('Hi there! How was class?', 265, 44, 276, 26), ...bar], none).map((l) => l.text), ['Hi there! How was class?']);
  assert.deepEqual(f.without([row('Good.', 265, 44, 60, 26), bar[2], row('Q.LoadPrefs', 760, 161, 112, 18)], none).map((l) => l.text), ['Good.'], 'and also if only some of the buttons are found later on');
  // Beside the name, or beside the last row of the text.
  const g = new Fixtures(), at = (y) => bar.map((b) => ({ ...b, y })), see = (rows, y) => g.without([...rows, ...at(y)], none).map((l) => l.text);
  for (const [name, line] of [['Mara', 'Hi there! How was class?'], ['Jonas', 'Wait for me, both of you!'], ['Mara', 'We are waiting for you.']]) assert.deepEqual(see([row(name, 60, 14, 80, 24), row(line, 60, 60, 400, 28)], 18), [name, line]);
  const h = new Fixtures(), low = (...rows) => h.without([...rows.map((t, i) => row(t, 60, 20 + 46 * i, t.length * 13, 28)), ...at(116)], none).map((l) => l.text);
  for (const rows of [['I have been looking for you', 'since the first lesson, but', 'nobody knew where you were.'], ['Then go, but promise me', 'that you will wait there until I', 'come'], ['Stay where you are until I', 'have found the others and', 'back.'.replace('b', 'B')], ['So what is it this time?', 'Another one of those', 'books?']]) assert.deepEqual(low(...rows), rows);
  // They do not take the place of what has to be remembered: the question above has been there all the time, the answers have not.
  const q = 'What do you want to know?', k = new Fixtures(), page = (...rows) => k.without([...rows.map((t, i) => row(t, 60, 20 + 42 * i, t.length * 12, 26)), ...bar.map((b) => ({ ...b, y: 266 }))], none).map((l) => l.text);
  for (const line of ['It has been raining for three days now.', 'Nobody has crossed it since last night.']) for (let n = 8; n < line.length + 4; n += 4) page(line.slice(0, n));
  for (const topics of [['Who built this tower?', 'Where is your brother?'], ['How old is the bridge?', 'What do you sell here?'], ['Have you seen a grey cat?', 'Is there an inn nearby?'], ['Why is the gate closed?', 'Can I borrow your boat?']]) for (let n = 0; n < 4; n++) assert.deepEqual(page(q, ...topics), [q, ...topics]);
});

test('buttons are noticed as well below lines that are typed out behind a name', () => {
  const f = new Fixtures(), names = new Set(['Sylvie']), name = row('Sylvie', 238, 0, 100), menu = row('Save Load Auto', 445, 160, 320, 18), place = (t) => row(t, 20, 0, t.length * 14, 24);
  const type = (text, where = 'Old harbour') => { let left; for (let n = 0; n <= text.length; n += 4) left = f.without([name, ...(n ? [row(text.slice(0, n), 265, 44, n * 14)] : []), menu, place(where)], names).map((l) => l.text); return left; };
  type('I have not seen him for days, have you?'); type('Then we must go and look for him now.'); type('Perhaps he is still in the library.');
  assert.deepEqual(type('Come on, before it gets dark again!!'), ['Sylvie', 'Come on, before it gets dark again!!']);
  // The sign with the name of the place changes. Nothing but signs has ever stood there.
  assert.deepEqual(type('Here we are, and nobody is there, or?', 'Library'), ['Sylvie', 'Here we are, and nobody is there, or']);
});

test('what shows how far text reaches here is other text, not the one that stands there now', async () => {
  let now = [];
  const reader = new BoxReader({ async read() { return { lines: now, recogniser: 'main' }; }, async readIn() { return []; } }), YELLOW = { ...WHITE, fg: [250, 220, 60] };
  const read = async (...rows) => { now = rows.map(([text, color = WHITE], i) => ({ ...row(text, 40, 20 + 45 * i, text.length * 13), color, size: 27 })); const f = await reader.read(picture(20, 1000, 260)); return f.answers?.map((a) => a.text) ?? f.text; };
  const lie = '(Lie) I have never seen that man before in my life', truth = '(Truth) He came here two nights ago', nothing = '(Say nothing)', question = 'How do you answer?';
  // Nobody has noticed that this is a choice, because the selected answer has faded in without its colour.
  assert.equal(typeof await read([question], [lie], [truth], [nothing]), 'string');
  assert.equal(typeof await read([question], [lie.slice(0, 30)]), 'string');
  for (const n of [0, 1, 2]) assert.deepEqual(await read([question], ...[lie, truth, nothing].map((t, i) => [t, i === n ? YELLOW : WHITE])), [question, lie, truth, nothing], `answer ${n + 1}`);
  // Other text has come as far: now there was no room left behind the long row.
  await read(['Nobody in this town would ever tell you what they have'], ['seen that night.']);
  assert.deepEqual(await read([question], [lie, YELLOW], ['Honestly not.', YELLOW], [truth], [nothing]), [question, `${lie} Honestly not.`, truth, nothing]);
});

test('a page that lay here before the game does not show how far the text of the game reaches', async () => {
  let now = [];
  const reader = new BoxReader({ async read() { return { lines: now, recogniser: 'main' }; }, async readIn() { return []; } }), LIGHT = { fg: [248, 250, 250], bg: [20, 20, 20], contrast: 220, spread: 2, calm: true };
  const image = () => ({ width: 1000, height: 200, data: new Uint8ClampedArray(1000 * 200 * 4).fill(20) });
  const read = async (rows, patch) => { now = rows.map(([text, x, w], i) => ({ ...row(text, x, 30 + 40 * i, w, 30), color: LIGHT, size: 24 })); const i = image(); if (patch) for (let y = patch; y < patch + 18; y++) i.data.fill(200, (y * 1000 + 205) * 4, (y * 1000 + 220) * 4); const f = await reader.read(i); return f.answers ? f.answers.map((a) => a.text) : f.text; };
  // Rows of a page, cut off by the frame or beginning somewhere else.
  await read([['the quick brown fox jumps over the lazy dog while nobody is looking at', 0, 1000], ['another row of that page that reaches quite far to the right', 90, 860], ['and one that ends in the frame', 400, 560]]);
  // The edge of a table shines through the box, in front of the second row.
  assert.equal(await read([["It's only when I hear the sounds of supplies being", 240, 500], ["put away that I realize that it's over.", 240, 330]], 76), "It's only when I hear the sounds of supplies being put away that I realize that it's over.");
});

test('an answer behind an arrow takes on its new colour, although its letters are not read again', async () => {
  const width = 400, height = 160, WHITE = [240, 240, 240], YELLOW = [255, 210, 60];
  // Two rows of strokes, and in front of the first one a triangle that is read as a part of the row.
  const draw = (first) => {
    const data = new Uint8ClampedArray(width * height * 4).fill(30), dot = (x, y, c) => data.set([...c, 255], (y * width + x) * 4);
    for (const [top, colour] of [[30, first], [80, WHITE]]) for (let s = 0; s < 18; s++) for (let y = top; y < top + 28; y++) for (let x = 60 + s * 12; x < 66 + s * 12; x++) dot(x, y, colour);
    for (let x = 34; x < 50; x++) for (let y = 32 + Math.floor((x - 34) / 1.4); y < 56 - Math.floor((x - 34) / 1.4); y++) dot(x, y, first);
    return { data, width, height };
  };
  const line = (text, x, y, w, image) => { const box = { x, y, w, h: 32 }; return { text, conf: 0.99, ...box, color: textColors(image, box), size: 24 }; };
  let lines = null, again = 0;
  const reader = new BoxReader({
    async read(image) { lines ??= [line('Open the door', 34, 28, 242, image), line('Go back home', 60, 78, 216, image)]; return { lines, recogniser: 'main' }; },
    async from(image, row, x) { again++; return { ...row, x, w: row.x + row.w - x, text: 'Open the door' }; },
    async readIn() { return []; },
  });
  const fg = async (colour) => (await reader.read(draw(colour))).answers?.find((b) => b.text === 'Open the door')?.color.fg;
  assert.ok(colorDistance(await fg(WHITE), WHITE) < 30);
  assert.ok(colorDistance(await fg(YELLOW), YELLOW) < 30, 'the new colour');
  assert.equal(again, 1);
});

test('whether a game centres its text shows by rows of different length, or by the lines before', async () => {
  let lines = [];
  const reader = new BoxReader({ async read() { return { lines, recogniser: 'main' }; } }), reads = async (...rows) => { lines = rows; return (await reader.read(picture(20, 1200, 190))).centred; };
  assert.equal(await reads(row('The box.', 530, 80, 140)), true, 'short and in the middle');
  assert.equal(await reads(row('It has to be. Nobody drags a dead', 320, 60, 560), row('man up a mountain in this weather.', 300, 104, 600)), true);
  assert.equal(await reads(row('Look at the snow. Someone was here before us, and not long ago.', 90, 80, 1020)), true, 'as those before it');
  // Another game, or another scene: from the left.
  assert.equal(await reads(row('Then at least keep your voice down. If they', 60, 60, 800), row('find us here, all was for nothing.', 60, 104, 600)), false);
  assert.equal(await reads(row('How many?', 60, 60, 200)), false);
  assert.equal(await reads(row('I have not stayed behind anyone since I was twelve, not even once.', 60, 60, 1080)), false, 'as wide as the frame, but it begins where the others begin');
});

test('the reader tells which rows begin anew on purpose', async () => {
  let lines = [];
  const reader = new BoxReader({ async read() { return { lines, recogniser: 'main' }; }, async readIn() { return []; } });
  const begins = async (...texts) => { lines = texts.map((t, i) => row(t, 60, 20 + 40 * i, t.length * 15, 30)); return (await reader.read(picture(20, 1200, 200))).rows?.map((r) => r.begins); };
  assert.deepEqual(await begins('The slime attacks', 'Ash takes 5 damage', 'Ash defends'), [false, true, true], 'all of them short');
  assert.deepEqual(await begins('Then at least keep your voice down. If they find us here, the', 'whole plan was for nothing.', 'Who is there?'), [false, false, true], 'a full row, then an early end');
  assert.deepEqual(await begins('He gave the lamp to', 'Tom'), [false, false], 'a sentence does not end with "to"');
  assert.deepEqual(await begins('The slime attacks', 'the old lamp'), [false, false], 'a small letter goes on');
});

test('the reader learns from whole lines that a game is in English', async () => {
  let text = ''; const told = [], ocr = { english: false, read: async () => { told.push(ocr.english); return { lines: text ? [row(text, 40, 40, 300, 34)] : [], recogniser: 'main', strange: false }; } };
  const play = async (lines) => { const reader = new BoxReader(ocr); told.length = 0; for (const l of lines) for (const n of [0.4, 0.7, 1]) { text = l.slice(0, Math.round(n * l.length)); await reader.read(picture(0)); } return told.filter((_, i) => i % 3 === 2); };
  assert.deepEqual(await play(['All four of you, listen.', 'I will go with you.', 'What is it that you want from me?', "She can't swim, sir.", 'Then carry her.']), [false, false, false, true, true]);
  assert.deepEqual(await play(['Écoutez-moi tous.', 'Je vais avec vous.', "Qu'est-ce que vous voulez de moi ?", 'Elle ne sait pas nager.', 'Alors portez-la.']), [false, false, false, false, false]);
  assert.equal((await play(['That is all there is to it.', 'I know what you want.', 'We have to go now.', 'You are not my friend.'])).at(-1), true);
  assert.equal((await play(['Das ist alles.'])).at(-1), false, 'another frame, perhaps another game: nothing is known yet');
});
