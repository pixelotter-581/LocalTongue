// The decisions in main.js, with everything around it made up (see program/stand-in.js).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appears, call, choice, frames, says, shown, start, state, translated, until, vanishes, wait, world } from './program/stand-in.js';

const win = (id, name) => ({ id: `window:${id}:0`, name }), GAME = win(11, 'My Game'), BROWSER = win(12, 'Walkthrough - Browser'), FOLDER = win(13, 'Games'), NEWS = win(14, 'Neue Benachrichtigung');
const RED = [230, 80, 70], on = () => call('action', 'watch', true);
const stands = (text, ms) => until(() => shown() === (text === null ? null : world.translate(text)), ms);
/** The text appears, its translation comes, and the text goes away again. */
async function comes(text, look, ms) { appears(text, look); const came = await stands(text, ms); vanishes(); await stands(null); return came; }

test('a line, and a choice in which every answer has its own translation', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  assert.ok(await comes('Where have you been?'));
  choice('Do you want to save?', ['Of course', 'Not now'], 0);
  assert.ok(await until(() => shown()?.length === 3));
  assert.deepEqual(shown(), ['<Do> <you> <want> <to> <save>?', '<Of> <course>', '<Not> <now>']);
  const { length } = world.requests;
  choice('Do you want to save?', ['Of course', 'Not now'], 1); // only the selection has moved
  await wait(50);
  assert.deepEqual(shown(), ['<Do> <you> <want> <to> <save>?', '<Of> <course>', '<Not> <now>']);
  assert.equal(world.requests.length, length);
});

test('all answers stay on display while the name above them is corrected', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  choice('Do you want to save?', ['Of course', 'Not now'], 0, 'Tim');
  assert.ok(await until(() => shown()?.length === 4), JSON.stringify(shown()));
  const { length } = world.sent;
  choice('Do you want to save?', ['Of course', 'Not now'], 0, 'Old Man');
  assert.ok(await until(() => shown()?.[0].includes('Old')), JSON.stringify(shown()));
  assert.deepEqual(world.sent.slice(length).filter((m) => ['answers', 'dialogue'].includes(m.channel)).map((m) => m.data?.blocks?.length), [4], 'nothing goes away in between');
});

test('sentences that stay in the box while others come and go are translated once', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  const moves = () => call('text', { type: 'typing', goesOn: false }), grows = () => call('text', { type: 'typing', goesOn: true });
  appears('Come along, this way!');
  assert.ok(await stands('Come along, this way!'));
  await grows(); // the next one is typed below it
  assert.equal(shown(), world.translate('Come along, this way!'));
  appears('Come along, this way! Can you hear me?');
  assert.ok(await stands('Come along, this way! Can you hear me?'));
  await moves(); // the first one is pushed out
  assert.equal(shown(), null);
  appears('Can you hear me?');
  assert.ok(await stands('Can you hear me?'));
  await moves();
  assert.equal(shown(), world.translate('Can you hear me?'), 'now it is known that this game moves its sentences, so the display does not blink');
  const { length } = world.sent;
  appears('Can you hear me? Here we are. Look!');
  assert.ok(await stands('Can you hear me? Here we are. Look!'));
  assert.ok(world.sent.slice(length).filter((m) => m.channel === 'dialogue').every((m) => m.data?.still), 'nothing fades in');
  await moves();
  assert.ok(shown());
  assert.ok(await stands(null, 600), 'nothing has come back');
  appears('Can you hear me? Here we are. Look!');
  assert.ok(await stands('Can you hear me? Here we are. Look!'));
  await vanishes();
  assert.equal(shown(), null, 'the box is empty: at once');
  assert.deepEqual(world.requests, ['Come along, this way!', 'Can you hear me?', 'Here we are. Look!']);
  assert.deepEqual(translated(), world.requests, 'the list in the window has each of them once');
  assert.ok(world.sent.every((m) => m.channel !== 'dialogue' || !m.data || m.data.text), 'never an empty box');
});

test('a corrected term shows as well in a choice that is opened again', async () => {
  vanishes();
  choice('', ['Buy the lamp', 'Leave the shop'], 0);
  assert.ok(await until(() => shown()?.length === 2));
  vanishes();
  await stands(null);
  world.translate = (text) => text.replace('lamp', 'Laterne').toUpperCase();
  await call('set-terms', [['lamp', 'Laterne']]);
  choice('', ['Buy the lamp', 'Leave the shop'], 0);
  assert.ok(await until(() => shown()?.length === 2));
  assert.deepEqual(shown(), ['BUY THE LATERNE', 'LEAVE THE SHOP']);
});

test('what was read just before the player pressed Stop or Pause is not shown any more', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  assert.ok(await comes('Where have you been?'));
  await call('action', 'watch', false);
  appears('This one comes too late.');
  assert.equal(await stands('This one comes too late.', 400), false);
  await on();
  assert.ok(await comes('But this one counts.'));
  await call('action', 'hide');
  appears('This one is too late as well.');
  await wait(300);
  assert.ok(!world.requests.includes('This one is too late as well.'));
});

test('text of another window that lies over the game is left alone', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  world.under = () => world.windows[0];
  appears('The first line of the game.');
  assert.ok(await stands('The first line of the game.'));
  await wait(1200); // its look is known now
  vanishes();
  world.windows = [BROWSER, GAME];
  assert.equal(await comes('How to beat the dragon in ten easy steps', { size: 15 }, 500), false);
  world.windows = [GAME, BROWSER];
  assert.ok(await comes('The dragon is asleep.'));
  assert.ok(await comes('WHO DARES TO WAKE ME?', { size: 40, fg: RED }), 'the game has more than one kind of letters');
  // A window without a title, or one of our own, says nothing.
  world.windows = [FOLDER, GAME];
  world.under = () => win(99, '');
  assert.ok(await comes('Who has put out the light?', { size: 40, fg: RED }));
});

test('without an answer from Windows no text of the game is held back', async () => {
  // A notification lay in front of the game while the frame was drawn, or a folder that covers nothing.
  for (const [name, before, after] of [['notification', [NEWS, GAME, BROWSER], [GAME, BROWSER]], ['folder', [FOLDER, GAME, BROWSER], [GAME, FOLDER, BROWSER]], ['browser beside the game', [GAME, BROWSER], [BROWSER, GAME]]]) {
    await start({ region: null }, before);
    await frames();
    world.windows = after;
    for (const text of ['The first line of the game.', 'And the second one.']) assert.ok(await comes(text), `${name}: ${text}`);
    for (const text of ['A demon speaks in red letters.', 'And once more.', 'And again.']) assert.ok(await comes(text, { fg: RED }), `${name}: ${text}`);
    assert.ok(world.questions < 4, `${name}: asked ${world.questions} times`); // nobody waits for an answer that never comes
  }
});

/** The first text of the browser stands where the game's text was, and the game's own text looks different from what it has said so far. */
const web = (text = 'How to beat the dragon in ten easy steps') => comes(text, { size: 15 }, 500), demon = (text) => comes(text, { fg: RED });

test('the game is busy while the frame is drawn, but Windows knows it', async () => {
  // It is not in the list of windows then, and something else is in front of all others there.
  await start({ region: null }, [BROWSER, FOLDER]);
  world.under = () => GAME;
  await frames();
  assert.ok(await until(() => state().game === 'My Game'), state().game);
  world.windows = [GAME, BROWSER, FOLDER];
  world.under = () => world.windows[0];
  assert.ok(await comes('The first line of the game.'));
  assert.ok(await demon('A demon speaks in red letters.'));
  world.windows = [BROWSER, GAME, FOLDER];
  assert.equal(await web(), false, 'and the browser over it is still left alone');
  world.windows = [GAME, BROWSER, FOLDER];
  assert.ok(await demon('And once more.'));
});

test('a clock or a notification in front of all others does not give its name to the game', async () => {
  const CLOCK = win(16, 'Clock');
  for (const first of [CLOCK, NEWS]) {
    await start({ region: null, games: { Clock: { names: { de: { Mara: { to: 'Maja', fixed: true } } } } } }, [first, GAME, BROWSER]);
    world.under = () => GAME;
    await frames();
    assert.ok(await until(() => state().game === 'My Game'));
    for (const text of ['The first line of the game.', 'And the second one.']) assert.ok(await comes(text), text);
    assert.ok(await demon('A demon speaks in red letters.'));
    if (first === NEWS) continue;
    // What has been learned for the other one is still there.
    world.windows = [CLOCK];
    world.under = () => CLOCK;
    await wait(700); // a key that is held down is pressed only once
    await frames();
    assert.ok(await until(() => state().game === 'Clock'));
    assert.equal((await call('names')).names.Mara?.to, 'Maja');
  }
});

test('the player goes on to the browser before Windows has answered', async () => {
  // The answer names the browser then. It must not become the game, whose lines would all be held back.
  // A clock that is always in front proves nothing: it is there before and after. Nor does a browser that was the first in the list because the game was too busy to be in it.
  const CLOCK = win(16, 'Clock'), changes = [[[GAME, BROWSER], [BROWSER, GAME]], [[NEWS, GAME, BROWSER], [BROWSER, GAME]], [[GAME, BROWSER], [BROWSER]],
    [[CLOCK, GAME, BROWSER], [CLOCK, BROWSER, GAME]], [[CLOCK, GAME], [CLOCK, BROWSER, GAME]], [[BROWSER, FOLDER], [BROWSER, GAME, FOLDER]]];
  for (const [windows, after] of changes) {
    await start({ region: null }, windows);
    Object.assign(world, { answerTime: 700, under: () => world.windows.find((w) => w !== CLOCK) });
    await frames();
    world.windows = after;
    await wait(900);
    await web();
    world.windows = [GAME, BROWSER];
    for (const text of ['The first line of the game.', 'And the second one.']) assert.ok(await comes(text), text);
    assert.ok(await demon('A demon speaks in red letters.'));
    if (windows.includes(GAME)) assert.notEqual(state().game, BROWSER.name);
  }
});

test('a late answer counts if nothing has changed in the meantime', async () => {
  await start({ region: null }, [NEWS, GAME, BROWSER]);
  Object.assign(world, { answerTime: 600, under: () => GAME });
  await frames();
  assert.ok(await until(() => state().game === 'My Game'));
  Object.assign(world, { answerTime: 1, windows: [BROWSER, GAME], under: () => BROWSER });
  assert.equal(await web(), false);
});

test('a wrong answer, given while the player changed windows, does not hold a line back for good', async () => {
  await start({ region: null }, [win(16, 'Clock'), GAME, BROWSER]);
  world.under = () => GAME;
  await frames();
  assert.ok(await comes('The first line of the game.'));
  let asked = 0;
  world.under = () => (asked++ ? GAME : BROWSER);
  assert.ok(await demon('A demon speaks in red letters.', 9000));
  assert.equal(asked, 2);
});

test('what stands on our own window is not taken for the game', async () => {
  const over = { visible: true, focused: true, bounds: { x: 100, y: 700, width: 1300, height: 380 } }, window = () => world.sent.findLast((m) => m.channel === 'state').window;
  // As a rule our window is not in the picture: the game's text is read below it, and its translation stands in the list.
  await start({}, [win(7, 'LocalTongue'), GAME, BROWSER]);
  Object.assign(window(), over);
  await on();
  assert.ok(await comes('The first line of the game.'));
  for (const focused of [true, false]) {
    // It is in the picture if the player wants it to be seen in recordings.
    await start({ visibleInRecordings: true }, [win(7, 'LocalTongue'), GAME, BROWSER]);
    const ui = window();
    Object.assign(ui, over, { focused });
    await on();
    appears('Auto: detect the language', { size: 15 });
    await wait(3500);
    assert.equal(shown(), null, `focused ${focused}`);
    assert.equal(world.requests.length, 0);
    assert.equal(world.sent.filter((m) => m.channel === 'subtitle' && m.data?.note).length, 0, 'and nobody has to be told');
    // The player goes on with the game, whether our window is still there behind it or not.
    Object.assign(ui, { focused: false });
    world.windows = [GAME, win(7, 'LocalTongue'), BROWSER];
    for (const text of ['The first line of the game.', 'And the second one.']) assert.ok(await comes(text), text);
    assert.ok(await demon('A demon speaks in red letters.'));
    // Beside our window the game goes on as well.
    Object.assign(ui, { focused: true, bounds: { x: 1400, y: 100, width: 400, height: 900 } });
    assert.ok(await comes('The third line of the game.'));
  }
});

test('a text on another window is explained once, in case the frame was drawn over the wrong one', async () => {
  await start({}, [BROWSER, GAME]);
  await on();
  world.under = () => BROWSER;
  const notes = () => world.sent.filter((m) => m.channel === 'subtitle' && m.data?.note).length;
  appears('How to beat the dragon in ten easy steps', { size: 15 });
  await wait(500);
  assert.equal(notes(), 0, 'not for a glance at the other window');
  assert.ok(await until(() => notes() === 1, 4000));
  await wait(3200);
  assert.equal(notes(), 1);
  assert.equal(shown(), null);
  vanishes();
});

test('somebody speaks English in a Japanese game, and then the others go on', async () => {
  await start({ target: 'zh' }, [GAME]);
  await on();
  for (const text of ['今日は早く起きた。', 'Welcome to our little town.', 'We are very happy to see you.', 'Please follow me to the inn.', 'You must be tired.']) assert.ok(await comes(text), text);
  // Without the lines before, this could be Chinese as well, and then there would be nothing to translate.
  assert.ok(await comes('了解。'));
  assert.equal(state().source, 'ja');
});

test('the title of the game has changed since the last time: its lines do not have to wait', async () => {
  await start({}, [win(11, 'My Game - The Second Chapter'), BROWSER]);
  await on();
  assert.ok(await comes('The first line of the game.'));
  world.listTime = 1500;
  const { lists } = world;
  assert.ok(await comes('And the second one.'));
  assert.equal(world.lists, lists);
});

test('a number in the title of the game does not matter', async () => {
  await start({ region: { displayId: 1, x: 0.1, y: 0.7, w: 0.8, h: 0.25, game: 'My Game 60 FPS', sure: true } }, [BROWSER, win(11, 'My Game 58 FPS')]);
  await on();
  world.under = () => BROWSER;
  assert.equal(await comes('How to beat the dragon in ten easy steps', { size: 15 }, 500), false);
});

test('short lines of another language get a subtitle, even if a word of them exists in the language of the player', async () => {
  for (const [target, lines, short] of [
    ['fr', ['We have to leave this place before the guards come back.', 'I think they know what you did to him.', 'You should have told me about it earlier.'], ['Come on!', 'Hold on!', 'On my way.']],
    ['pl', ['We have to leave this place before the guards come back.', 'I think they know what you did to him.', 'You should have told me about it earlier.'], ["Let's go!", 'Go home.']],
    ['en', ['Tenemos que salir de aquí antes de que vuelvan los guardias.', 'Creo que ellos saben lo que le hiciste.', '¿Qué vas a hacer ahora con el dinero?'], ['He vuelto.', 'Lo he perdido.']],
  ]) {
    await start({ target }, [GAME]);
    await call('action', 'voices', true);
    for (const [ms, list] of [[4500, lines], [900, short]]) for (const text of list) {
      says(text, ms);
      assert.ok(await until(() => translated().join(' ').includes(text), 5000), `${target}: ${text}`);
    }
  }
});

test('what is said aloud is not taken for something that the main character says', async () => {
  await start({ target: 'ru', games: { 'My Game': { names: { ru: { '': { gender: 'f', fixed: true }, シルヴィ: { to: 'Сильви', gender: 'f' } } }, terms: {} } } }, [GAME]);
  await on();
  await call('action', 'voices', true);
  assert.ok(await until(() => { appears('今日は早く起きた。'); return shown(); }));
  assert.ok(await until(() => translated().length === 1));
  assert.equal(world.requests.at(-1), 'the narrator (a woman): 今日は早く起きた。');
  vanishes();
  await stands(null);
  says('俺はもう疲れた。先に行ってくれ。', 3000);
  assert.ok(await until(() => translated().length === 2));
  assert.equal(world.requests.at(-1), '俺はもう疲れた。先に行ってくれ。');
});

test('the language of the game is found again after something else has stood in its place', async () => {
  await start({}, [GAME]);
  await on();
  assert.ok(await comes('自动保存已经打开。'));
  assert.equal(state().source, 'zh');
  for (const text of ['Where have you been all this time?', 'I was looking for you.', 'Let us go home now.']) assert.ok(await comes(text));
  assert.equal(state().source, '');
  // A Japanese game in which somebody says something in English.
  for (const [text, source] of [['おはよう、よく眠れた？', 'ja'], ['Good morning, everybody!', 'ja'], ['Are you ready to go?', 'ja'], ['はい、行きましょう。', 'ja'], ['OK, let us go.', 'ja']]) { assert.ok(await comes(text)); assert.equal(state().source, source, text); }
});

test('notes are in the language of the interface, translations in that of the player', async () => {
  await start({ target: 'ar', uiLanguage: 'en' }, [GAME]);
  await call('action', 'voices', true);
  await call('settings', { subtitleSize: 1.25 });
  assert.ok(await until(() => world.sent.filter((m) => m.channel === 'subtitle' && m.data).length === 2));
  says('We have to leave this place before the guards come back.', 4500);
  assert.ok(await until(() => translated().length === 1));
  const { length } = world.sent.filter((m) => m.channel === 'subtitle' && m.data);
  assert.deepEqual(world.sent.filter((m) => m.channel === 'subtitle' && m.data).map((m) => m.data.lang), ['en', 'en', ...Array(length - 2).fill('ar')]);
});

test('another game may speak another language', async () => {
  await start({}, [GAME]);
  await call('action', 'voices', true);
  for (const text of ['ここから早く逃げないと、みんな捕まってしまう。', 'あの人が何をしたのか、もう知っているはずだ。', 'どうして何も言ってくれなかったの？', '明日の朝までに帰らなければならない。']) { const { length } = world.told; says(text, 4500); assert.ok(await until(() => world.told.length > length)); await wait(20); }
  says('はい。', 700);
  assert.ok(await until(() => world.told.length === 5));
  assert.equal(world.told[4], 'ja');
  world.windows = [win(21, 'Another Game')];
  world.keys.get('Alt+1')();
  assert.ok(await until(() => world.keys.has('Escape')));
  await call('picked', { x: 0.1, y: 0.7, w: 0.8, h: 0.25 });
  assert.ok(await until(() => state().game === 'Another Game'));
  says('Get down!', 700);
  assert.ok(await until(() => world.told.length === 6));
  assert.equal(world.told[5], '');
});

test('the picture behind a text goes on with the scene, also while the translation is still to come', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  const patch = (shade) => ({ x: 10, y: 10, w: 300, h: 50, width: 2, height: 1, data: [shade, shade, shade, 255, shade, shade, shade, 255] }), sent = (channel) => world.sent.filter((m) => m.channel === channel).map((m) => m.data);
  appears('Somebody was here before us.', { serial: 5, patch: patch(10), moving: true });
  call('ground', { serial: 5, patches: [patch(20)] });
  assert.deepEqual(sent('ground'), [], 'nothing is on display yet');
  assert.ok(await stands('Somebody was here before us.'));
  const first = sent('dialogue').find((d) => d?.patch);
  assert.deepEqual([first.patch.data[0], first.moving], [20, true], 'the newest one comes with the translation');
  call('ground', { serial: 4, patches: [patch(99)] }); // of the line before
  call('ground', { serial: 5, patches: [patch(30)] });
  assert.deepEqual(sent('ground').map((d) => [d.id === first.id, d.patches[0].data[0]]), [[true, 30]]);
  assert.ok(sent('ground')[0].patches[0].x > 100, 'in the measures of the window over the game');
  vanishes();
  await stands(null);
  call('ground', { serial: 5, patches: [patch(40)] });
  assert.equal(sent('ground').length, 1);
});

test('answers get a picture each, and only those that have a translation', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  const patch = (shade) => ({ x: 10, y: 10, w: 300, h: 50, width: 1, height: 1, data: [shade, shade, shade, 255] });
  choice('Do you want to save?', ['Of course', 'Not now'], 0);
  world.sent.length = 0;
  assert.ok(await until(() => shown()?.length === 3));
  call('ground', { patches: [patch(1), null, patch(3)] });
  assert.deepEqual(world.sent.findLast((m) => m.channel === 'ground').data.patches.map((p) => p?.data[0] ?? null), [1, null, 3]);
  assert.equal(world.sent.findLast((m) => m.channel === 'ground').data.id, world.sent.findLast((m) => m.channel === 'answers').data.id);
});

test('a name in front of the text stands in front of its translation too, a name of its own keeps its place', async () => {
  await start({}, [GAME, BROWSER]);
  await on();
  const before = () => world.sent.findLast((m) => m.channel === 'dialogue')?.data;
  appears('Wait here.', { speaker: 'Mara' });
  assert.ok(await until(() => before()?.text.endsWith('<here>.')));
  assert.equal(before().text, `${before().name}: <Wait> <here>.`);
  vanishes();
  await stands(null);
  appears('Come with me.', { speaker: 'Mara', nameBox: { x: 20, y: 0, w: 60, h: 18 } });
  assert.ok(await until(() => before()?.text.endsWith('<me>.')));
  assert.equal(before().text, '<Come> <with> <me>.');
});
