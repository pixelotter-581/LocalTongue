import test from 'node:test';
import assert from 'node:assert/strict';
import { ink, sameLetters } from '../src/shared/image.js';
import { sameLine } from '../src/shared/layout.js';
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
});

test('letters are compared without the background', () => {
  const box = { x: 8, y: 18, w: 200, h: 28 };
  assert.equal(sameLetters(picture(line), picture(line, 40), box, WHITE), true);
  assert.equal(sameLetters(picture(line), picture(line.replace('lamp', 'rope'), 40), box, WHITE), false);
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

test('the question stays while the answers appear, even if the name above it is not read that time', async () => {
  let now = 0, turn = 0;
  const all = ['Where to go?', 'Up or home'], shown = (n) => { const p = choice(1, 'colour', 0, all.slice(0, n)); if (n === 1) { delete p.found.answers; } return p; };
  const seen = [], w = new Watcher({ clock: () => now, emit: (e) => seen.push([now, e.goesOn ? 'goes on' : e.type, e.text]), read: async (i) => ({ speaker: i.found.answers && !turn++ ? '' : 'Mira', width: W, height: H, lineHeight: 24, conf: 0.99, ...i.found }) });
  for (; now < 1500; now += 60) await w.tick(shown(1));
  for (; now < 4000; now += 60) await w.tick(shown(2));
  assert.deepEqual(seen.map((e) => e[1]), ['line', 'goes on', 'line'], JSON.stringify(seen));
  assert.equal(seen.at(-1)[2], all.join('\n'));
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
