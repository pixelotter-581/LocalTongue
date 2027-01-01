// The same decisions as in program.test.js, with the translations in bubbles.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appears, call, choice, says, shown, start, state, translated, until, vanishes, wait, world } from './program/stand-in.js';

const GAME = { id: 'window:11:0', name: 'My Game' }, BROWSER = { id: 'window:12:0', name: 'Walkthrough - Browser' }, t = (text) => world.translate(text);
/** The bubbles as the page has them: the last message about each, in the order in which they came. */
const bubbles = () => { const from = world.sent.findLastIndex((m) => m.channel === 'bubble' && !m.data), all = new Map(); for (const m of world.sent.slice(from + 1)) if (m.channel === 'bubble') all.set(m.data.id, m.data); return [...all.values()]; };
const texts = () => bubbles().map((b) => b.text), done = (n) => until(() => bubbles().length === n && bubbles().every((b) => b.done));
const begin = async (more = {}) => { await start({ look: 'bubble', ...more }, [GAME, BROWSER]); await call('action', 'watch', true); };

test('every line keeps its bubble, however quickly the next one comes', async () => {
  await begin();
  const lines = ['Where have you been?', 'Nowhere special.', 'You are lying to me!'];
  for (const text of lines) { appears(text, { speaker: 'Mara', nameBox: { x: 20, y: 0, w: 60, h: 20 } }); await wait(3); vanishes(); }
  assert.ok(await done(3), JSON.stringify(bubbles()));
  assert.deepEqual(texts(), lines.map(t));
  assert.ok(bubbles().every((b) => b.name === 'Mara: ' || b.name === '<Mara>: '), bubbles()[0].name);
  assert.ok(bubbles().every((b) => !b.standing));
  assert.deepEqual(world.sent.filter((m) => m.channel === 'line').map((m) => m.data.original), lines);
  const { data, window: { bounds } } = world.sent.findLast((m) => m.channel === 'bubble');
  assert.ok(bounds.y + bounds.height <= 0.7 * 1080 && data.limit < 0.35 * 1080, `above the frame and not up to the top: ${data.limit} ${JSON.stringify(bounds)}`);
});

test('answers stand in one bubble in the order of the game, and the question is not repeated', async () => {
  await begin();
  appears('Do you want to save?');
  assert.ok(await done(1));
  await call('text', { type: 'typing', goesOn: true });
  choice('Do you want to save?', ['Of course', 'Not now'], 0);
  assert.ok(await until(() => texts().at(-1) === `${t('Of course')}\n${t('Not now')}` && bubbles().at(-1).done), JSON.stringify(texts()));
  assert.equal(bubbles().length, 2);
  const { length } = world.requests;
  choice('Do you want to save?', ['Of course', 'Not now'], 1); // only the selection has moved
  await wait(40);
  assert.deepEqual([world.requests.length, bubbles().length], [length, 2]);
  vanishes();
  assert.ok(await until(() => bubbles().every((b) => !b.standing)));
});

test('a text in another window gets no bubble, and hiding clears everything', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  await wait(1050); // by then the look of the game's own text is known
  vanishes();
  Object.assign(world, { windows: [BROWSER, GAME], under: () => BROWSER });
  appears('Chapter one: how to find the key', { fg: [10, 10, 10], size: 14 });
  await wait(60);
  assert.equal(bubbles().length, 1);
  await call('action', 'hide');
  assert.deepEqual(bubbles(), []);
  await call('action', 'hide');
});

test('what is said joins the bubbles beside the text, and stands where subtitles do when nothing is framed', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  vanishes();
  await call('action', 'voices', true);
  says('Somebody is following us.', 1500);
  assert.ok(await until(() => texts().includes(t('Somebody is following us.')) && bubbles().at(-1).done), JSON.stringify(texts()));
  const at = () => world.sent.findLast((m) => m.channel === 'bubble' && m.data).window.bounds;
  assert.ok(at().y + at().height <= 0.7 * 1080);
  await call('action', 'watch', false);
  says('Run, as fast as you can!', 1500);
  assert.ok(await until(() => texts().includes(t('Run, as fast as you can!'))));
  assert.ok(at().y + at().height > 0.95 * 1080);
  await call('action', 'voices', false);
});

test('a change of the text size shows at once, also when no line stands there', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  const last = () => world.sent.findLast((m) => m.channel === 'bubble' && m.data), was = last().data.size, high = last().window.bounds.y, times = (n) => () => Math.abs(last().data.size / was - n) < 0.01;
  await call('settings', { textSize: 1.5 });
  assert.ok(await until(() => bubbles().length === 2 && bubbles().every((b) => Math.abs(b.size / was - 1.5) < 0.01)), `the line on display and a sample: ${JSON.stringify(bubbles())}`);
  assert.deepEqual(texts().sort(), [t('Hello there, traveller!'), 'Text size']);
  // Whoever changes it has often another window in front of the game. The text in there is none of the game's, and the sample stands where the next line will be.
  await wait(1050); // by then the look of the game's own text is known
  vanishes();
  Object.assign(world, { windows: [BROWSER, GAME], under: () => BROWSER });
  appears('Winter sale until 4 January', { fg: [10, 10, 10], size: 14 });
  await wait(60);
  await call('settings', { textSize: 2 });
  assert.ok(await until(() => bubbles().length === 3), JSON.stringify(texts()));
  assert.ok(times(2)() && last().data.done && last().data.text === 'Text size', JSON.stringify(last().data));
  assert.ok(Math.abs(last().window.bounds.y - high) < 1);
  // Nothing is framed at all: it stands where subtitles do.
  await call('action', 'watch', false);
  await call('settings', { textSize: 1 });
  assert.ok(await until(() => bubbles().length === 1 && texts()[0] === 'Text size'), JSON.stringify(texts()));
  const { bounds } = last().window, small = last().data.size;
  assert.ok(bounds.y + bounds.height > 0.95 * 1080 && small > 0.02 * 1080 && small < 0.037 * 1080, `${small} ${JSON.stringify(bounds)}`);
  await call('settings', { textSize: 2 });
  assert.ok(await until(() => Math.abs(last().data.size / small - 2) < 0.01));
  // Another look shows it on the line itself, or not at all.
  await call('settings', { look: 'blend' });
  const { length } = bubbles();
  await call('settings', { textSize: 1 });
  await wait(30);
  assert.equal(bubbles().length, length);
});

test('another look takes the bubbles away and shows the line in its place', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  await call('settings', { look: 'blend' });
  assert.ok(await until(() => world.sent.findLast((m) => m.channel === 'dialogue')?.data?.text === t('Hello there, traveller!')));
  assert.deepEqual(bubbles(), []);
  await call('settings', { look: 'bubble' });
  assert.ok(await done(1));
  assert.equal(world.sent.findLast((m) => m.channel === 'dialogue').data, null);
  assert.equal(state().error, '');
});

test('a frame at the top of the screen gets its bubbles below, and one over the whole screen beside the text', async () => {
  await begin({ region: { displayId: 1, x: 0.1, y: 0.02, w: 0.8, h: 0.1, game: 'My Game', sure: true } });
  appears('The gate is open.');
  assert.ok(await done(1));
  let m = world.sent.findLast((x) => x.channel === 'bubble');
  assert.ok(m.data.below && m.window.bounds.y >= 0.12 * 1080, JSON.stringify(m.window.bounds));
  await begin({ region: { displayId: 1, x: 0, y: 0, w: 1, h: 1, game: 'My Game', sure: true } });
  appears('The gate is open.', { box: { x: 300, y: 900, w: 500, h: 40 }, width: 1920, height: 1080 });
  assert.ok(await done(1));
  m = world.sent.findLast((x) => x.channel === 'bubble');
  const { y, height } = m.window.bounds;
  assert.ok(!m.data.below && y + height < 900 && y + height > 860, JSON.stringify(m.window.bounds));
});

/** Where the newest message puts the bubbles. */
const berth = () => { const { data, window } = world.sent.findLast((m) => m.channel === 'bubble' && m.data), { x, y, width, height } = window.bounds; return { ...data, window, left: x, edge: x + width, top: y, foot: y + height }; };
const near = (a, b) => Math.abs(a - b) < 2;
const whereabouts = () => { const { window, ...rest } = berth(); return JSON.stringify(rest); };

test('the bubbles stand where the player has put them, those of voices as well', async () => {
  await begin({ bubblePlace: { x: 0.98, y: 0.5, side: 'right', edge: 'bottom' } });
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  const there = () => near(berth().edge, 0.98 * 1920) && near(berth().foot, 0.5 * 1080) && berth().right;
  assert.ok(there() && !berth().below && !berth().centred, whereabouts());
  const { window } = berth();
  vanishes();
  await call('action', 'voices', true);
  says('Somebody is following us.', 1500);
  assert.ok(await until(() => texts().includes(t('Somebody is following us.'))) && there());
  await call('action', 'watch', false); // nothing is framed any more
  says('Run, as fast as you can!', 1500);
  assert.ok(await until(() => texts().includes(t('Run, as fast as you can!'))) && there());
  assert.equal(berth().window, window, 'in one window, so that they push each other up');
  await call('action', 'voices', false);
  assert.deepEqual(bubbles(), []);
});

test('the bubbles are moved from the settings only, and go back above the text if the player wants it', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  const ui = world.sent.findLast((m) => m.channel === 'state').window, overlay = berth().window, saved = async () => (await call('init')).settings.bubblePlace, keys = [...world.keys.keys()];
  /** The button in the settings: the page is open when Escape is listened to. */
  const open = async () => { const end = call('place-bubbles'); assert.ok(await until(() => world.keys.has('Escape'))); return { end, page: world.opened.at(-1) }; };
  let { end, page } = await open();
  const { place, frame, size } = await call('placer');
  assert.ok(near(place.x * 1920, berth().left) && near(place.y * 1080, berth().foot) && place.side === 'left' && place.edge === 'bottom', `it begins where they stand now: ${JSON.stringify(place)}`);
  assert.deepEqual([frame.x, frame.y, size, overlay.visible, ui.small], [0.1, 0.7, berth().size, false, true]);
  await call('picked', { x: 0, y: 0, w: 1, h: 1 }); // this belongs to another page
  const middle = { x: 0.5, y: 0.45, side: 'centre', edge: 'bottom' }, corner = { x: 0.01, y: 0.02, side: 'left', edge: 'top' };
  await call('placed', middle, false);
  assert.equal(await saved(), null, 'not before the player has finished');
  await call('placed', null, true);
  assert.deepEqual((await end).bubblePlace, middle);
  assert.ok(page.dead && !ui.small && !world.keys.has('Escape'));
  assert.ok(await until(() => overlay.visible && bubbles().length === 1 && bubbles()[0].done && near(berth().foot, 0.45 * 1080)), 'the line on display shows it at once');
  assert.ok(berth().centred && near((berth().left + berth().edge) / 2, 960));
  // Escape leaves it as it was, and so does a place that makes no sense.
  ({ end } = await open());
  await call('placed', corner, false);
  world.keys.get('Escape')();
  assert.deepEqual((await end).bubblePlace, middle);
  ({ end } = await open());
  await call('placed', { x: 7, y: 0.5, side: 'left', edge: 'top' }, true);
  assert.deepEqual((await end).bubblePlace, middle);
  // Another window comes to the front, such as the game: that ends it, and the last place counts. But not in the first moment, when windows still change places.
  ({ end, page } = await open());
  assert.ok(await until(() => page.visible));
  page.emit('blur');
  await call('placed', corner, false);
  await wait(1050);
  assert.ok(!page.dead);
  page.emit('blur');
  assert.deepEqual((await end).bubblePlace, corner);
  assert.ok(page.dead && ui.small, 'our own window stays away then');
  assert.ok(await until(() => bubbles().length === 1 && berth().below && near(berth().top, 0.02 * 1080)));
  // During a game: no key for it, every click goes through, and the page has nothing to say any more.
  await call('placed', middle, true);
  assert.deepEqual([await saved(), [...world.keys.keys()], overlay.through], [corner, keys, true]);
  await call('settings', { bubblePlace: null });
  assert.ok(await until(() => bubbles().length === 1 && !berth().below && near(berth().foot, 0.7 * 1080 - 6)), whereabouts());
});

test('bubbles that recordings show keep out of the frame, wherever the player has put them', async () => {
  const region = { displayId: 1, x: 0.1, y: 0.4, w: 0.8, h: 0.2, game: 'My Game', sure: true };
  for (const [place, test] of [
    [{ x: 0.2, y: 0.9, side: 'left', edge: 'bottom' }, () => near(berth().top, 0.6 * 1080) && near(berth().foot, 0.9 * 1080)], // below it
    [{ x: 0.2, y: 0.1, side: 'left', edge: 'top' }, () => near(berth().top, 0.1 * 1080) && near(berth().foot, 0.4 * 1080)], // above it
    [{ x: 0.5, y: 0.55, side: 'centre', edge: 'bottom' }, () => near(berth().foot, 0.4 * 1080 - 6)], // in the middle of it: then above the text
  ]) {
    await begin({ region, visibleInRecordings: true, bubblePlace: place });
    appears('Hello there, traveller!');
    assert.ok(await done(1));
    assert.ok(test(), `${JSON.stringify(place)} ${whereabouts()}`);
  }
});

test('answers that the player has picked at once go again, and so does the half translated list', async () => {
  await begin();
  choice('Do you want to save?', ['Of course', 'Not now'], 0);
  assert.ok(await until(() => bubbles().at(-1)?.text.includes(t('Of course'))), JSON.stringify(texts()));
  assert.equal(bubbles().at(-1).keeps, true, 'they do not become fainter while the player is choosing');
  appears('Then it is settled.'); // right after it, without an empty box in between
  assert.ok(await until(() => texts().at(-1) === t('Then it is settled.') && bubbles().at(-1).done), JSON.stringify(texts()));
  assert.deepEqual(bubbles().map((b) => [b.done, b.standing]), [[true, false], [true, true]], JSON.stringify(bubbles()));
});

test('a line that turns out to be answers is replaced, and the other way round', async () => {
  await begin();
  appears('Of course Not now');
  assert.ok(await done(1));
  const at = world.requests.length;
  await call('text', { type: 'typing', goesOn: true });
  choice('', ['Of course', 'Not now'], 0, '', { corrects: true });
  assert.ok(await until(() => texts().at(-1) === `${t('Of course')}\n${t('Not now')}` && bubbles().at(-1).done), JSON.stringify(texts()));
  assert.ok(world.requests.length > at);
  assert.deepEqual(texts().filter(Boolean).length, 1, JSON.stringify(texts()));
  appears('Of course, not now!', { corrects: true });
  assert.ok(await until(() => texts().at(-1) === t('Of course, not now!')), JSON.stringify(texts()));
  assert.deepEqual(texts().filter(Boolean), [t('Of course, not now!')]);
});

test('no half sentence of a voice stays behind when the voices are switched off', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  vanishes();
  await call('action', 'voices', true);
  says('Somebody is following us through the whole forest and will not stop.', 4500);
  const voice = () => world.sent.findLast((m) => m.channel === 'bubble' && String(m.data?.id).startsWith('voice'))?.data;
  assert.ok(await until(() => voice()?.text && !voice().done));
  await call('action', 'voices', false);
  assert.ok(await until(() => voice().done), JSON.stringify(voice()));
  assert.ok(['', t('Somebody is following us through the whole forest and will not stop.')].includes(voice().text), voice().text);
});

test('bubbles do not jump because a line was measured a little differently, but they follow the text', async () => {
  await begin({ region: { displayId: 1, x: 0, y: 0, w: 1, h: 1, game: 'My Game', sure: true } });
  const at = [];
  for (const [text, x, y] of [['The gate is open.', 300, 900], ['Who has opened it?', 304, 897], ['Nobody knows, my friend.', 297, 903], ['Look over there!', 900, 400]]) {
    appears(text, { box: { x, y, w: 500, h: 40 }, width: 1920, height: 1080 });
    assert.ok(await until(() => texts().at(-1) === t(text)));
    at.push(world.sent.findLast((m) => m.channel === 'bubble').window.bounds);
  }
  assert.deepEqual([at[1], at[2]], [at[0], at[0]]);
  assert.ok(at[3].x > 800, JSON.stringify(at[3]));
});

test('a novel that fills the page is translated in its place, until another frame is drawn or bubbles are asked for again', async () => {
  const page = { displayId: 1, x: 0.1, y: 0.1, w: 0.8, h: 0.8, game: 'My Game', sure: true }, box = (h) => ({ box: { x: 20, y: 20, w: 1400, h }, width: 1536, height: 864 });
  await begin({ region: page });
  appears('It was a dark night.', box(40));
  assert.ok(await done(1));
  appears('It was a dark night. Nobody was on the road.', box(600));
  assert.ok(await until(() => shown() === t('It was a dark night. Nobody was on the road.')), JSON.stringify(shown()));
  assert.deepEqual(translated(), ['It was a dark night.', 'Nobody was on the road.'], 'what the bubbles have said is not translated again');
  assert.deepEqual(bubbles(), []);
  assert.equal(state().error, '');
  vanishes();
  appears('The next page.', box(40)); // the next page begins with a short text again
  assert.ok(await until(() => shown() === t('The next page.')));
  await call('settings', { look: 'plate' });
  await call('settings', { look: 'bubble' });
  assert.ok(await until(() => texts().at(-1) === t('The next page.')), JSON.stringify(texts()));
  // Answers below each other may be as high as they like.
  await begin({ region: page });
  choice('', ['North', 'South', 'East', 'West'], 0, '', box(700));
  assert.ok(await until(() => bubbles().length === 1 && bubbles()[0].done), JSON.stringify(texts()));
});

test('the bubbles of the game count as gone when a text of another window stands in the frame', async () => {
  await begin();
  appears('Hello there, traveller!');
  assert.ok(await done(1));
  await wait(1050);
  Object.assign(world, { windows: [BROWSER, GAME], under: () => BROWSER });
  appears('Chapter one: how to find the key', { fg: [10, 10, 10], size: 14 });
  assert.ok(await until(() => bubbles().every((b) => !b.standing)), JSON.stringify(bubbles()));
  assert.equal(bubbles().length, 1);
  vanishes();
});

test('the name stands before the question, but not before the answers of the player', async () => {
  await begin();
  appears('Do you want to save?', { speaker: 'Mara' });
  assert.ok(await done(1));
  choice('Do you want to save?', ['Of course', 'Not now'], 0, 'Mara');
  assert.ok(await until(() => texts().at(-1) === `${t('Of course')}\n${t('Not now')}` && bubbles().at(-1).done), JSON.stringify(texts()));
  assert.deepEqual(bubbles().map((b) => b.name), ['<Mara>: ', ''], JSON.stringify(bubbles()));
  vanishes();
  choice('Shall we go?', ['Of course', 'Not now'], 0, 'Mara'); // here the question has no bubble of its own
  assert.ok(await until(() => texts().at(-1) === [t('Shall we go?'), t('Of course'), t('Not now')].join('\n') && bubbles().at(-1).done), JSON.stringify(texts()));
  assert.equal(bubbles().at(-1).name, '<Mara>: ');
});
