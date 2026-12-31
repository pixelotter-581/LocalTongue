import test from 'node:test';
import assert from 'node:assert/strict';
import { ink, sameLetters } from '../src/shared/image.js';
import { grown, sameLine } from '../src/shared/layout.js';
import { Watcher } from '../src/shared/watch.js';

const W = 480, H = 96, WHITE = { fg: [240, 240, 240], contrast: 200 };
/** A picture with one bar per letter; behind them a grey that may move. */
function picture(text, shift = 0) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 20 + 60 * ((((x + shift) >> 5) + (y >> 5)) % 2); data.set([v, v, v, 255], (y * W + x) * 4); }
  [...text].forEach((c, n) => { if (c !== ' ') for (let y = 20; y < 44; y++) for (let x = 10 + n * 9; x < 15 + n * 9; x++) if ((c.charCodeAt(0) + (y >> 2)) % 3) data.set([240, 240, 240, 255], (y * W + x) * 4); });
  return { width: W, height: H, data, text };
}
/** Plays pictures every 60 ms; a reading takes 60 ms. Returns the events with their times. */
async function play(frames, extra = {}) {
  let now = 0, reads = 0; const events = [], moving = [];
  const w = new Watcher({ clock: () => now, emit: (e) => { events.push([now, e.goesOn ? 'goes on' : e.type, e.text]); if (e.type === 'line') moving.push(e.moving); }, read: async (i) => { reads++; return { speaker: '', width: W, height: H, text: i.text, box: i.text ? { x: 10, y: 20, w: i.text.length * 9, h: 24 } : null, colours: i.text ? [WHITE] : [], lineHeight: 24, conf: 0.99 }; }, ...extra });
  for (const f of frames) { await w.tick(f); now += 60; }
  return { events, reads, moving };
}
const line = 'Take the lamp and go.';
const typed = (s, move) => Array.from({ length: s.length }, (_, i) => picture(s.slice(0, i + 1), move ? i * 7 : 0));
const still = (s, n, move) => Array.from({ length: n }, (_, i) => picture(s, move ? 500 + i * 7 : 0));

test('a typed-out line is reported once, soon after its last letter', async () => {
  for (const move of [false, true]) {
    const { events, reads, moving } = await play([...still('', 5, move), ...typed(line, move), ...still(line, 60, move)]);
    const lines = events.filter((e) => e[1] === 'line' && e[2] === line), end = (5 + line.length - 1) * 60;
    assert.equal(lines.length, 1, JSON.stringify(events));
    assert.ok(lines[0][0] - end <= 420, `after ${lines[0][0] - end} ms`);
    assert.ok(reads < 20, `${reads} readings`);
    assert.equal(moving[0], move, 'does the scene move?');
  }
});

test('the old translation goes away as soon as the letters change', async () => {
  const next = 'Who is there?';
  const { events } = await play([...still(line, 20, true), ...typed(next, true), ...still(next, 20, true)]);
  const gone = events.find((e) => e[1] === 'typing'), at = 20 * 60;
  assert.ok(gone && gone[0] - at <= 60, JSON.stringify(events));
  assert.deepEqual(events.filter((e) => e[1] === 'line').map((e) => e[2]), [line, next]);
});

test('what is translated may stay while more is typed after it, until its letters go away', async () => {
  const more = `${line} Quick!`, other = 'Who is there?', kinds = (events) => events.map((e) => (e[1] === 'line' ? e[2] : e[1]));
  const all = [...still(line, 20), ...typed(more).slice(line.length), ...still(more, 20)];
  assert.deepEqual(kinds((await play(all)).events), [line, 'goes on', more]);
  // It goes on, but then another text takes its place before the rest was complete.
  const cut = [...still(line, 20), ...typed(`${line} Quick`).slice(line.length), ...typed(other), ...still(other, 20)];
  const { events } = await play(cut);
  assert.deepEqual(kinds(events), [line, 'goes on', 'typing', other], JSON.stringify(events));
});

/** A message box: every row its own picture of letters, and the reader knows the rows. */
function box(...texts) {
  const image = picture(''), rows = texts.map((text, k) => {
    [...text].forEach((c, n) => { if (c !== ' ') for (let y = 6 + 30 * k; y < 26 + 30 * k; y++) for (let x = 10 + n * 9; x < 15 + n * 9; x++) if ((c.charCodeAt(0) + (y >> 2)) % 3) image.data.set([240, 240, 240, 255], (y * W + x) * 4); });
    return { x: 8, y: 4 + 30 * k, w: 9 * text.length, h: 24, letters: text.match(/\p{L}/gu)?.length ?? 0, begins: k > 0 };
  });
  return Object.assign(image, { rows, text: texts.join(' ') });
}
test('messages that move up are shown again while the next one is still being typed', async () => {
  const rows = (i) => ({ rows: i.rows, box: { x: 8, y: 4, w: Math.max(...i.rows.map((r) => r.w)), h: 30 * i.rows.length } });
  const old = ['The slime attacks.', 'Ash is hurt.', 'Ash defends.'], next = 'The slime runs away in fear.';
  const events = [], w = new Watcher({ clock: () => now, emit: (e) => events.push([now, e.goesOn ? 'goes on' : e.type, e.text, e.box?.h]), read: async (i) => ({ speaker: '', width: W, height: H, lineHeight: 24, text: i.text, conf: 1, colours: [WHITE], ...rows(i) }) });
  let now = 0;
  const show = async (...frames) => { for (const f of frames) { await w.tick(f); now += 60; } };
  await show(...Array.from({ length: 20 }, () => box(...old)));
  const moved = now;
  await show(...Array.from({ length: next.length }, (_, n) => box(...old.slice(1), next.slice(0, n + 1))), ...Array.from({ length: 20 }, () => box(...old.slice(1), next)));
  assert.deepEqual(events.map((e) => (e[1] === 'line' ? e[2] : e[1])), [old.join(' '), 'typing', 'Ash is hurt. Ash defends.', 'goes on', [...old.slice(1), next].join(' ')], JSON.stringify(events));
  assert.ok(events[2][0] - moved < 400, `after ${events[2][0] - moved} ms`);
  assert.equal(events[2][3], 54, 'without the row that is being typed');
});

test('they are also noticed when the rows that come up have their letters where the old ones were', async () => {
  const rows = (i) => ({ rows: i.rows, box: { x: 8, y: 4, w: Math.max(...i.rows.map((r) => r.w)), h: 30 * i.rows.length } });
  // Every cell that held a letter holds one again after the move, so nothing seems to have gone.
  const old = ['eieieieieieieieieieie.', 'uouououououououououou.', 'aeaeaeaeaeaeaeaeaeaea.'].map((t) => t[0].toUpperCase() + t.slice(1)), next = 'Oiuoiuoiuoiuoiuoiuoiu.';
  const events = [], w = new Watcher({ clock: () => now, emit: (e) => events.push([now, e.goesOn ? 'goes on' : e.type, e.text]), read: async (i) => ({ speaker: '', width: W, height: H, lineHeight: 24, text: i.text, conf: 1, colours: [WHITE], ...rows(i) }) });
  let now = 0;
  const show = async (...frames) => { for (const f of frames) { await w.tick(f); now += 60; } };
  await show(...Array.from({ length: 20 }, () => box(...old)));
  const moved = now;
  await show(...Array.from({ length: 20 }, () => box(...old.slice(1), next)));
  const kinds = events.map((e) => (e[1] === 'line' ? e[2] : e[1]));
  assert.ok(!kinds.includes('typing'), `nothing is taken away: ${JSON.stringify(events)}`);
  assert.deepEqual(kinds.filter((k) => k !== 'goes on'), [old.join(' '), old.slice(1).join(' '), [...old.slice(1), next].join(' ')]);
  assert.ok(events.at(-1)[0] - moved < 500, `complete after ${events.at(-1)[0] - moved} ms`);
});

test('a full stop that comes just after the text was read does not hold it up', async () => {
  const events = [], soon = [], text = 'The poison wears off', rows = (i) => ({ rows: i.rows, box: { x: 8, y: 4, w: i.rows[0].w, h: 24 } });
  let now = 0;
  const w = new Watcher({ clock: () => now, prepare: (found) => soon.push([now, found]), emit: (e) => events.push([now, e.type, e.text, e.image]), read: async (i) => ({ speaker: '', width: W, height: H, lineHeight: 24, text: i.text, conf: 1, colours: [WHITE], image: i, ...rows(i) }) });
  const before = box(text), after = box(text), end = after.rows[0].x + after.rows[0].w + 3;
  for (let y = 24; y < 27; y++) for (let x = end; x < end + 3; x++) after.data.set([...WHITE.fg, 255], (y * W + x) * 4);
  after.text = `${text}.`;
  for (const f of [before, ...Array.from({ length: 12 }, () => after)]) { await w.tick(f); now += 60; }
  assert.deepEqual(events.map((e) => [e[1], e[2]]), [['line', `${text}.`]]);
  assert.ok(events[0][0] < 420, `after ${events[0][0]} ms`);
  // What takes time is prepared while it is not yet certain that nothing more comes.
  assert.equal(soon.length, 1);
  assert.ok(soon[0][0] < events[0][0]);
  assert.equal(soon[0][1].image, events[0][3], 'the same picture');
});

/** The game goes on while a reading takes its time. show(now) gives the text, its colour, how far the scene has moved, a red text below it, how large a striped sign in the corner is, and what else the scene consists of: stripes or sparks. Returns what was reported, with the times. */
const painted = new Map(), settled = () => new Promise((r) => setImmediate(r)), RED = [200, 40, 40];
async function live(show, until, takes = 90) {
  let now = 0, reading = null;
  const lines = [], w = new Watcher({ clock: () => now, emit: (e) => { if (e.type === 'line') lines.push([now, e.text]); }, read: (image) => new Promise((resolve) => { lines.reads = (lines.reads ?? 0) + 1; reading = { image, resolve, at: now + takes }; }) });
  for (; now < until; now += 30) {
    if (reading && now >= reading.at) {
      const { image, resolve } = reading, { text, fg, below } = image;
      reading = null;
      resolve({ speaker: '', width: W, height: H, lineHeight: text ? 24 : 6, text: below ? `${text} ${below}` : text, box: text ? { x: 8, y: 18, w: 9 * text.length + 4, h: below ? 56 : 28 } : null, conf: 1, colours: text ? [{ fg, contrast: 150 }, ...(below ? [{ fg: RED, contrast: 150 }] : [])] : [], image });
      await settled();
    }
    const [text, fg = WHITE.fg, shift = 0, below = '', sign = 0, scene = ''] = show(now), key = [text, fg, shift, below, sign, scene].join('|');
    if (!painted.has(key)) {
      const p = picture('', shift);
      if (scene === 'stripes') for (let i = 0; i < W * H; i++) if ((((i % W) + shift) >> 2) % 3 === 0) p.data.fill(130, i * 4, i * 4 + 3);
      if (scene === 'sparks') for (let k = 0; k < 20; k++) for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) p.data.set([255, 230, 160], (((k * 29) % (H - 5) + y) * W + (k * 67 + shift * (1 + k % 3) + x) % W) * 4);
      for (const [t, colour, top] of [[text, fg, 20], [below, RED, 52]]) [...t].forEach((c, n) => { if (c !== ' ') for (let y = top; y < top + 24; y++) for (let x = 10 + n * 9; x < 15 + n * 9; x++) if ((c.charCodeAt(0) + (y >> 2)) % 3) p.data.set([...colour, 255], (y * W + x) * 4); });
      for (let y = 48; y < 48 + sign * 0.6; y++) for (let x = 396; x < 396 + sign; x++) if ((x >> 2) % 2) p.data.set([200, 200, 90, 255], (y * W + x) * 4);
      painted.set(key, Object.assign(p, { text, fg, below }));
    }
    w.tick(painted.get(key));
    await settled();
  }
  return lines;
}
const first = 'Take the lamp and go.', begin = 'Stop!', all = 'Stop! Who is there?';
/** A letter every 30 ms from `at` on, with a pause after the first sentence. */
const typedOut = (at, pause) => (now) => { const n = Math.floor((now - at) / 30) + 1; return all.slice(0, n <= begin.length ? Math.max(0, n) : Math.max(begin.length, n - Math.round(pause / 30) + 2)); };

test('a line is finished when no letter has come for a quarter of a second', async () => {
  for (const [pause, expected] of [[240, [first, all]], [360, [first, begin, all]]]) {
    const text = typedOut(900, pause), lines = await live((now) => [now < 900 ? first : text(now)], 2700);
    assert.deepEqual(lines.map((l) => l[1]), expected, `${pause} ms: ${JSON.stringify(lines)}`);
    const last = 900 + 30 * (all.length - 3) + pause;
    assert.ok(lines.at(-1)[0] - last <= 280, `${lines.at(-1)[0] - last} ms after the last letter`); // it does not matter when the reading began
  }
});

test('after a pause the next text may have any colour, and is noticed soon all the same', async () => {
  const late = async (gap, fg, moves) => { const lines = await live((now) => [now < 900 ? first : now < 900 + gap ? '' : all, fg && now >= 900 ? fg : WHITE.fg, moves ? (Math.floor(now / 60) * 7) % 64 : 0], 900 + gap + 900); return (lines.find((l) => l[1] === all)?.[0] ?? Infinity) - 900 - gap; };
  for (const moves of [false, true]) for (let gap = 210; gap < 1500; gap += 180) {
    assert.ok(await late(gap, RED, moves) <= 390, `red after ${gap} ms`);
    assert.ok(await late(gap, null, moves) <= (gap < 450 ? 270 : 240), `white after ${gap} ms`);
  }
});

test('a short line in another colour is not lost, even if a large frame takes long to read', async () => {
  for (let gap = 30; gap < 900; gap += 120) {
    const lines = await live((now) => [now < 900 ? first : now < 900 + gap || now >= 1600 + gap ? '' : begin, now < 900 ? WHITE.fg : RED], 2100 + gap, 240), said = lines.find((l) => l[1] === begin);
    assert.ok(said && said[0] - 900 - gap <= 540, `after ${gap} ms: ${JSON.stringify(lines)}`);
  }
});

test('what joins a text in another colour is noticed soon as well', async () => {
  for (const moves of [false, true]) for (let gap = 900; gap < 2700; gap += 300) {
    const lines = await live((now) => [first, WHITE.fg, moves ? (Math.floor(now / 60) * 7) % 64 : 0, now < gap ? '' : all], gap + 1500);
    assert.deepEqual(lines.map((l) => l[1]), [first, `${first} ${all}`]);
    assert.ok(lines[1][0] - gap <= 600, `${lines[1][0] - gap} ms`);
  }
});

test('what is no text costs hardly any readings, even if it has as many edges', async () => {
  const cost = async (until, sign, scene, speed = 0) => { const lines = await live((now) => [now < until ? first : '', WHITE.fg, Math.floor((now * speed) / 30) % 960, '', now > 2000 && Math.floor(now / 480) % 2 ? sign : 0, scene], 15_000); assert.deepEqual(lines.map((l) => l[1]), [first]); return lines.reads; };
  // Whether the text still stands there or the box is empty by now: every three seconds one if anything moves at all.
  for (const until of [15_000, 900]) {
    const usual = 7;
    assert.ok(await cost(until, 0, 'stripes', 5) <= usual, 'a scene that moves');
    assert.ok(await cost(until, 0, 'sparks', 0.3) <= usual, 'sparks that drift about');
    assert.ok(await cost(until, 72) <= usual + 3, 'a large sign that blinks');
  }
});

test('nobody has seen letters of another colour come, so the last one may have come just now', async () => {
  for (let gap = 600; gap < 1050; gap += 30) {
    const text = typedOut(900 + gap, 150), lines = await live((now) => [now < 900 ? first : text(now), now < 900 ? WHITE.fg : RED, (Math.floor(now / 60) * 7) % 64], 900 + gap + 1500);
    assert.deepEqual(lines.map((l) => l[1]), [first, all], `after ${gap} ms: ${JSON.stringify(lines)}`);
  }
});

test('a line has grown when letters have come after those that were there', () => {
  for (const [a, b] of [['Stop', 'Stop! Who'], ['Take vitamin', 'Take vitamin C'], ['...', '...Yes'], ['Take the 1amp and go to', 'Take the lamp and go to the door'], ['Take thc', 'Take the lamp'], ['5 coins', '5 coins 20'], ['你好', '你好，世界'], ['Ещё эльф', 'Ещё эльфы! Опоздали!']]) assert.equal(grown(a, b), true, `${a} | ${b}`);
  // Another reading of the same letters, or other words.
  for (const [a, b] of [['Mehr Elfenkommen! Danke für unsereHilfe!', 'Mehr Elfen kommen! Danke für unsere Hilfe!'], ['We are free.We thank you all.', '- We are free. We thank you all...'], ['The modem is on.', 'The modern is on.'], ['Wait', 'Wait...'], ['The door is now.', 'The door is open now.'], ['Yes', 'No, never']]) assert.equal(grown(a, b), false, `${a} | ${b}`);
});

test('one reading in vain does not take the translation away', async () => {
  let now = 0, reads = 0; const events = [];
  const w = new Watcher({ clock: () => now, emit: (e) => events.push(e.type), read: async ({ text }) => (++reads === 2 ? { speaker: '', text: '', box: null, colours: [], conf: 0 } : { speaker: '', width: W, height: H, lineHeight: 24, text, box: { x: 10, y: 20, w: text.length * 9, h: 24 }, colours: [WHITE], conf: 1 }) });
  for (; now < 9000; now += 60) await w.tick(picture(line, (now / 60) * 7));
  assert.deepEqual(events, ['line']);
  assert.ok(reads >= 3, `${reads} readings`);
});

test('text that disappears is cleared', async () => {
  const { events } = await play([...still(line, 20), ...still('', 40, true)]);
  assert.equal(events.at(-1)[1], 'clear');
});

test('a changed number is a new line, a misread letter is not', () => {
  assert.equal(sameLine('You received 5 gold coins from him.', 'You received 6 gold coins from him.'), false);
  assert.equal(sameLine('You received 5 gold coins from him.', 'You receіved 5 gold coins from him.'), true);
  assert.equal(sameLine('Wren is afraid of the dark, too', '6 Wren is afraid of the dark, too. .'), true);
  assert.equal(sameLine('5 gold coins received from him.', '6 gold coins received from him.'), false);
  assert.equal(sameLine('…She said that?', '...She said that?'), true);
  assert.equal(sameLine('Then I drink slowly.', 'Then I drink slowly...'), true);
  assert.equal(sameLine('No.', 'So.'), false);
  assert.equal(sameLine('... And threw its last defenders into prison.', 'And threw its last defenders into prison.'), true);
  assert.equal(sameLine('...', 'Yes'), false);
});

test('letters are compared without the background', () => {
  const box = { x: 8, y: 18, w: 200, h: 28 };
  assert.equal(sameLetters(picture(line), picture(line, 40), box, WHITE), true);
  assert.equal(sameLetters(picture(line), picture(line.replace('lamp', 'rope'), 40), box, WHITE), false);
  // A full stop of 3 by 3 pixels has joined: too small to count as another letter, but the row has to be read again.
  const dot = (shift) => { const p = picture(line, shift); for (let y = 41; y < 44; y++) for (let x = 0; x < 3; x++) p.data.set([240, 240, 240, 255], (y * W + 10 + line.length * 9 + x) * 4); return p; };
  assert.equal(sameLetters(picture(line), dot(40), box, WHITE), false);
  assert.equal(sameLetters(dot(0), dot(40), box, WHITE), true);
  assert.equal(ink(picture(''), [WHITE], 48, 10).some((v) => v), false);
});

test('an arrow that blinks after the line costs a few readings, not endless ones', async () => {
  const arrow = (p) => { for (let y = 70; y < 82; y++) for (let x = 455; x < 467; x++) p.data.set([240, 240, 240, 255], (y * W + x) * 4); return p; };
  const frames = [...typed(line, true), ...Array.from({ length: 200 }, (_, i) => { const p = picture(line, 500 + i * 7); return Math.floor(i / 8) % 2 ? arrow(p) : p; })];
  const next = 'Who is there?';
  const { events, reads } = await play([...frames, ...typed(next, true), ...still(next, 20, true)]);
  assert.deepEqual(events.filter((e) => e[1] === 'line').map((e) => e[2]), [line, next]);
  assert.ok(reads < 30, `${reads} readings in ${frames.length * 0.06} seconds`);
});

test('in front of a moving picture the line is read a second time from several pictures', async () => {
  const misread = line.replace('lamp', 'lårnp');
  const read = async (i, afresh) => ({ speaker: '', width: W, height: H, text: afresh ? line : i.text && misread, box: i.text || afresh ? { x: 10, y: 20, w: line.length * 9, h: 24 } : null, colours: [{ ...WHITE, bg: [40, 40, 40] }], lineHeight: 24, conf: 0.95 });
  const said = async (move) => (await play([...still('', 5, move), ...still(line, 40, move)], { read })).events.filter((e) => e[1] === 'line').map((e) => e[2]);
  assert.deepEqual(await said(true), [misread, line]);
  assert.deepEqual(await said(false), [misread]); // a still picture would look the same the second time
});

test('a sign that blinks right behind the last letter does not hold the line up', async () => {
  const blinking = (n) => Array.from({ length: n }, (_, i) => picture(i % 6 < 3 ? `${line}#` : line, 500 + i * 7));
  // The reader does not take the sign for a letter.
  const read = async (i) => { const text = i.text.replace('#', ''); return { speaker: '', width: W, height: H, text, box: text ? { x: 10, y: 20, w: text.length * 9, h: 24 } : null, colours: text ? [WHITE] : [], lineHeight: 24, conf: 0.99 }; };
  const { events } = await play([...still('', 5, true), ...typed(line, true), ...blinking(80)], { read });
  const lines = events.filter((e) => e[1] === 'line'), end = (5 + line.length - 1) * 60;
  assert.deepEqual(lines.map((e) => e[2]), [line], JSON.stringify(events));
  assert.ok(lines[0][0] - end <= 480, `after ${lines[0][0] - end} ms`);
});

/** Two answers below each other. look: how the selected one stands out; shift: how far the scene behind has moved. */
function choice(n, look, shift = 0, texts = ['Go to the tower', 'Stay here']) {
  const p = picture('', shift), YELLOW = [255, 214, 60], mine = look === 'colour' ? YELLOW : WHITE.fg;
  const put = (x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) p.data.set([...c, 255], (y * W + x) * 4); };
  if (!shift) put(0, 0, W, H, [20, 20, 30]);
  if (look === 'bar') put(24, 6 + n * 40, 220, 28, [50, 80, 160]);
  if (look === 'arrow') put(10, 14 + n * 40, 10, 12, WHITE.fg);
  texts.forEach((t, row) => [...t].forEach((c, k) => { if (c !== ' ') for (let y = 8; y < 32; y++) if ((c.charCodeAt(0) + (y >> 2)) % 3) put(30 + k * 9, y + row * 40, 2, 1, row === n ? mine : WHITE.fg); }));
  const looks = texts.map((t, k) => ({ x: 28, y: 8 + k * 40, w: t.length * 9, h: 24, color: { fg: k === n ? mine : WHITE.fg, bg: k === n && look === 'bar' ? [50, 80, 160] : [20, 20, 30], spread: shift ? 30 : 0 } }));
  return { ...p, found: { text: texts.join('\n'), box: { x: 28, y: 8, w: 135, h: 64 }, colours: look === 'colour' ? [WHITE, { fg: YELLOW, contrast: 200 }] : [WHITE], looks, answers: texts.map((text, k) => ({ text, mark: look === 'arrow' && k === n ? '▶' : '', color: looks[k].color })) } };
}

test('while there are answers to choose from, the translation follows the selection', async () => {
  for (const look of ['colour', 'bar', 'arrow']) for (const moves of [false, true]) {
    if (moves && look === 'bar') continue; // the bar is the ground there
    let now = 0, reads = 0, scene = 0;
    const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.answers?.findIndex((a) => a.mark || a.color.fg[2] === 60 || a.color.bg[2] === 160)]), read: async (i) => { reads++; return { speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }; } });
    const show = async (n, ms) => { for (const end = now + ms; now < end; now += 60) await w.tick(choice(n, look, moves ? ++scene * 7 : 0)); };
    await show(0, 3000); await show(1, 3000); await show(0, 3000);
    const what = `${look}${moves ? ', the scene moves' : ''}: ${JSON.stringify(seen)}`, lines = seen.filter((e) => e[1] === 'line');
    assert.deepEqual(lines.map((e) => e[2]), [0, 1, 0], what);
    assert.ok(lines[1][0] - 3000 <= 420 && lines[2][0] - 6000 <= 420, what);
    if (look !== 'arrow') assert.equal(seen.length, 3, `nothing may vanish in between; ${what}`);
    assert.ok(reads <= (moves ? 16 : 10), `${reads} readings; ${what}`);
  }
});

test('answers are reported as soon as they stand still, although there is no full stop', async () => {
  let now = 0;
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.answers?.length]), read: async (i) => ({ speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }) });
  for (; now < 1500; now += 60) await w.tick(choice(0, 'colour'));
  assert.deepEqual(seen.map((e) => e.slice(1)), [['line', 2]], JSON.stringify(seen));
  assert.ok(seen[0][0] <= 240, `after ${seen[0][0]} ms`);
});

test('a light that is read as a letter once does not take the answers away', async () => {
  for (const look of ['colour', 'arrow']) {
    let now = 0, reads = 0, scene = 0, slip = 0;
    const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.text, e.answers?.findIndex((a) => a.mark || a.color.fg[2] === 60)]), read: async (i) => {
      reads++;
      const f = { speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }, wrong = (t) => t.replace('Stay', '· Stay');
      return slip-- > 0 ? { ...f, text: wrong(f.text), answers: f.answers.map((a) => ({ ...a, text: wrong(a.text) })) } : f;
    } });
    const show = async (n, ms, texts) => { for (const end = now + ms; now < end; now += 60) await w.tick(choice(n, look, ++scene * 7, texts)); };
    await show(0, 3000); slip = 1; await show(1, 3000);
    assert.deepEqual(seen.map((e) => [e[1], e[3]]), [['line', 0], ['line', 1]], `${look}: ${JSON.stringify(seen)}`);
    assert.ok(seen[1][0] - 3000 <= 700, `${look}: ${JSON.stringify(seen)}`);
    // Other answers that resemble these are noticed all the same, and an end of the choice as well.
    seen.length = 0; await show(1, 2000, ['Go to the tower', 'Stay there now']);
    assert.deepEqual(seen.filter((e) => e[1] === 'line').map((e) => e[2]), ['Go to the tower\nStay there now'], `${look}: ${JSON.stringify(seen)}`);
    seen.length = 0; const from = now;
    for (; now < from + 1000; now += 60) await w.tick({ ...picture('', ++scene * 7), found: { text: '' } });
    assert.ok(seen.length && seen[0][0] - from <= 420, `${look}: ${JSON.stringify(seen)}`);
    assert.ok(reads < 40, `${look}: ${reads} readings`);
  }
});

test('stray signs that come one after the other do not make other answers of them', async () => {
  let now = 0, scene = 0, turn = 0;
  const signs = [['', ''], ["'", ''], ["'", "'"], ['', '.']], seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.text]), read: async (i) => {
    const [a, b] = signs[Math.min(turn++, 3)], f = i.found, wrong = (t) => t.replace('Go', `${a}Go`).replace('here', `here${b}`);
    return { speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...f, text: wrong(f.text), answers: f.answers.map((x) => ({ ...x, text: wrong(x.text) })) };
  } });
  const show = async (n, ms) => { for (const end = now + ms; now < end; now += 60) await w.tick(choice(n, 'colour', ++scene * 7)); };
  await show(0, 2000); await show(1, 1000); await show(0, 1000); await show(1, 1000);
  assert.deepEqual(seen.map((e) => e[1]), ['line', 'line', 'line', 'line'], JSON.stringify(seen));
});

test('the question stays while the answers appear, even if the name above it is read differently or not at all', async () => {
  for (const [first, once] of [['Mira', ''], ['', 'Mira'], ['Haúptmann', 'Hauptmann'], ['iu', 'ミラ']]) {
    let now = 0, turn = 0;
    const all = ['Where to go?', 'Up or home'], shown = (n) => { const p = choice(1, 'colour', 0, all.slice(0, n)); if (n === 1) { delete p.found.answers; } return p; };
    const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.goesOn ? 'goes on' : e.type, e.text]), read: async (i) => ({ speaker: i.found.answers && (first.length !== 4 || !turn++) ? once : first, width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }) });
    for (; now < 1500; now += 60) await w.tick(shown(1));
    for (; now < 4000; now += 60) await w.tick(shown(2));
    assert.deepEqual(seen.map((e) => e[1]), ['line', 'goes on', 'line'], `${first} > ${once}: ${JSON.stringify(seen)}`);
    assert.equal(seen.at(-1)[2], all.join('\n'));
  }
});

test('a light in front of the name does not take the translation away', async () => {
  for (const kind of ['answers', 'line']) {
    let now = 0, scene = 0, light = false;
    const shown = (n) => { const p = choice(n, 'colour', ++scene * 7); if (kind === 'line') { delete p.found.answers; p.found.text = 'Go to the tower. Back to the village.'; } return p; };
    const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.goesOn ? 'goes on' : e.type, e.speaker]), read: async (i) => {
      const f = { width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }, wrong = (t) => (light && kind === 'answers' ? t.replace('o', 'ö') : t);
      return { ...f, speaker: light ? 'Hauptann' : 'Hauptmann', text: wrong(f.text), answers: f.answers?.map((a, k) => (k ? a : { ...a, text: wrong(a.text) })) };
    } });
    const show = async (n, ms) => { for (const end = now + ms; now < end; now += 60) await w.tick(shown(n)); };
    await show(0, 2000); light = true; await show(1, 1500); light = false; await show(0, 1500);
    assert.ok(seen.every((e) => e[1] === 'line'), `${kind}: ${JSON.stringify(seen)}`);
    assert.equal(seen.at(-1)[2], 'Hauptmann', `${kind}: ${JSON.stringify(seen)}`);
  }
});

test('a name that appears after the text is added to it, without the translation going away', async () => {
  let now = 0, name = '';
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.speaker, Boolean(e.corrects)]), read: async (i) => ({ speaker: name, width: W, height: H, lineHeight: 24, conf: 0.99, colours: [WHITE], text: line, box: { x: 10, y: 20, w: line.length * 9, h: 24 } }) });
  /** The name stands at the right end, so that it does not cover the text in these pictures of one row. */
  const shown = () => picture(line + ' '.repeat(8) + name);
  for (; now < 1500; now += 60) await w.tick(shown());
  name = 'Mira';
  for (; now < 4000; now += 60) await w.tick(shown());
  assert.deepEqual(seen.map((e) => e.slice(1)), [['line', '', false], ['line', 'Mira', true]], JSON.stringify(seen)); // still the same line, which stands in the list once
  assert.ok(seen[1][0] - 1500 <= 660, JSON.stringify(seen));
});

test('somebody else who says the same is somebody else', async () => {
  let now = 0, who = 'Mara';
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.speaker]), read: async (i) => ({ speaker: who, width: W, height: H, lineHeight: 24, conf: 0.99, colours: [WHITE], text: i.text, box: { x: 10, y: 20, w: i.text.length * 9, h: 24 } }) });
  for (; now < 1500; now += 60) await w.tick(picture('Yes, sir!'));
  who = 'Tom';
  for (; now < 1800; now += 60) await w.tick(picture('Yes, sir'));
  for (; now < 4000; now += 60) await w.tick(picture('Yes, sir!'));
  assert.deepEqual(seen.filter((e) => e[1] === 'line').map((e) => e[2]), ['Mara', 'Tom'], JSON.stringify(seen));
  assert.ok(seen.at(-1)[0] - 1500 <= 660, JSON.stringify(seen));
});

test('the translation stays while only the name changes, whoever it is', async () => {
  let now = 0, who = 'ミラ';
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.goesOn ? 'goes on' : e.type, e.speaker]), read: async (i) => ({ speaker: who, width: W, height: H, lineHeight: 24, conf: 0.99, colours: [WHITE], text: line, box: { x: 10, y: 20, w: line.length * 9, h: 24 }, mark: i.text }) });
  const shown = () => picture(line + ' '.repeat(8) + who);
  for (; now < 1500; now += 60) await w.tick(shown());
  who = '老人';
  for (; now < 4000; now += 60) await w.tick(shown());
  assert.deepEqual(seen.map((e) => e.slice(1)), [['line', 'ミラ'], ['goes on', undefined], ['line', '老人']], JSON.stringify(seen));
});

test('when the choice closes and the question stays, the answers go away', async () => {
  for (const [question, moves] of [['Buy it?', false], ['That sword costs 300 gold. Buy it?', false], ['That sword costs 300 gold. Buy it?', true]]) {
    let now = 0, scene = 0;
    const shown = (...texts) => { const p = choice(1, 'colour', moves ? ++scene * 7 : 0, texts); if (texts.length < 2) delete p.found.answers; return p; };
    const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.text]), read: async (i) => ({ speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }) });
    for (; now < 2000; now += 60) await w.tick(shown(question, 'Yes'));
    const from = now;
    for (; now < 5000; now += 60) await w.tick(shown(question));
    const what = `${question} ${moves}: ${JSON.stringify(seen)}`;
    assert.equal(seen[0][2], `${question}\nYes`, what);
    assert.equal(seen.at(-1)[2], question, what);
    assert.ok(seen.find((e, i) => i && e[0] > from - 60)[0] - from <= 900, what);
  }
});

test('as long as the words stay the same, a name does not vanish and answers remain answers', async () => {
  let now = 0, turn = 0, scene = 0, how = () => 'all';
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.goesOn ? 'goes on' : e.type, e.speaker, e.answers?.length]), read: async (i) => {
    const f = { width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }, name = { text: 'Mira', name: true, mark: '', color: f.looks[1].color }, kind = how(turn++);
    if (kind === 'no name') return { ...f, speaker: '' };
    if (kind === 'one sentence') return { ...f, speaker: 'Mira', text: f.text.replace('\n', ' '), answers: undefined };
    return { ...f, speaker: 'Mira', answers: [name, ...f.answers] };
  } });
  const show = async (n, ms) => { for (const end = now + ms; now < end; now += 60) await w.tick(choice(n, 'colour', ++scene * 7)); };
  await show(0, 2000); assert.deepEqual(seen.map((e) => e.slice(1)), [['line', 'Mira', 3]], JSON.stringify(seen));
  // The selection is still followed, with the name, although it has been overlooked.
  how = () => 'no name'; await show(1, 2000); assert.deepEqual(seen.map((e) => e.slice(1)), [['line', 'Mira', 3], ['line', 'Mira', 3]], JSON.stringify(seen));
  how = () => 'one sentence'; await show(0, 2000); assert.equal(seen.length, 2, JSON.stringify(seen));
  how = () => 'all'; await show(1, 1500); await show(0, 1500); assert.equal(seen.at(-1)[1], 'line'); assert.ok(seen.every((e) => e[1] === 'line'), JSON.stringify(seen));
});

test('what was taken for one sentence at first may turn out to be answers, without going away in between', async () => {
  let now = 0, scene = 0, moved = false;
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type, e.text, e.answers?.length]), read: async (i) => {
    const f = { speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }; return moved ? f : { ...f, text: f.text.replace('\n', ' '), answers: undefined };
  } });
  const show = async (n, ms) => { for (const end = now + ms; now < end; now += 60) await w.tick(choice(n, 'colour')); };
  await show(0, 2000); moved = true; await show(1, 2000);
  assert.deepEqual(seen.map((e) => e.slice(1)), [['line', 'Go to the tower Stay here', undefined], ['line', 'Go to the tower\nStay here', 2]], JSON.stringify(seen));
  assert.ok(seen[1][0] - 2000 <= 1100, JSON.stringify(seen));
});

test('a window in the scene that has the colour of the letters may flicker', async () => {
  const put = (p, bright) => { for (let y = 4; y < 90; y++) for (let x = 380; x < 470; x++) if (y < 40 || y > 50) p.data.set(bright ? [240, 240, 240, 255] : [90, 90, 90, 255], (y * W + x) * 4); return p; };
  const { events } = await play([...Array.from({ length: 30 }, () => put(picture(line), true)), ...Array.from({ length: 30 }, (_, i) => put(picture(line), i % 14 > 6)), ...still('', 10)], { width: W, height: H });
  assert.deepEqual(events.filter((e) => e[0] < 60 * 60).map((e) => e[1]), ['line'], JSON.stringify(events));
  assert.ok(events.some((e) => e[1] !== 'line' && e[0] <= 60 * 60 + 120), 'the text itself has gone');
});

test('a scene that shines through slowly behind the answers does not cause endless readings', async () => {
  let now = 0, reads = 0;
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.type]), read: async (i) => { reads++; return { speaker: '', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }; } });
  for (let n = 0; now < 30_000; n++, now += 60) {
    const p = choice(0, 'colour'), ground = [20, 20, 30].map((c) => c + Math.round(60 + 60 * Math.sin(n / 25)));
    for (let i = 0; i < p.data.length; i += 4) if (p.data[i] === 20) p.data.set(ground, i);
    for (const a of [...p.found.looks, ...p.found.answers]) a.color = { ...a.color, bg: ground };
    await w.tick(p);
  }
  assert.equal(seen.filter((e) => e[1] === 'line').length, 1, JSON.stringify(seen));
  assert.ok(reads < 30, `${reads} readings in 30 seconds`);
});
