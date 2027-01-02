import { app, BrowserWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, MessageChannelMain, nativeTheme, net, screen, session, shell, utilityProcess } from 'electron';
import { appendFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alreadyIn, fromLocale, guessSource, LANGUAGES, script } from '../shared/languages.js';
import { withoutLetters } from '../shared/backdrop.js';
import { readScreen, sameLine, similarity } from '../shared/layout.js';
import { menuWord } from '../shared/menu.js';
import { areaAt, outside } from '../shared/place.js';
import { colon } from '../shared/prompt.js';
import { Bubbles } from './bubbles.js';
import { Conversation } from './conversation.js';
import { Front, numberOf } from './front.js';
import { normalSpeed, windowAt, windowFinder } from './system.js';
import { inventedSpeech, soundsOnly, speakingTime } from '../shared/segmenter.js';
import { Tongue } from '../shared/tongue.js';
import { translate as t, UI_LANGUAGES } from '../shared/i18n.js';
import { Transcript } from '../shared/transcript.js';
import { LlamaServer } from './llama.js';
import { MODELS, ModelStore } from './models.js';
import { Settings } from './settings.js';
import { PLACES, Translator } from './translator.js';
import { cover, createCaptureWindow, createMainWindow, displayById, ours, Overlay } from './windows.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
app.setName('LocalTongue');
const HOME = process.env.LOCALTONGUE_HOME ?? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'LocalTongue');
mkdirSync(HOME, { recursive: true });
app.setPath('userData', path.join(HOME, 'app'));
app.setAppUserModelId('LocalTongue');
if (!app.requestSingleInstanceLock()) app.exit(0);

const settings = new Settings(path.join(HOME, 'settings.json'));
settings.on('unsaved', (e) => problem('settings', e.message));
// Two ways to the download pages: through the proxy set in Windows, if there is one, and past it.
let direct;
const store = new ModelStore(process.env.LOCALTONGUE_MODELS ?? path.join(HOME, 'models'), [
  (url, o) => net.fetch(url, o),
  async (url, o) => { if (!direct) { direct = session.fromPartition('direct'); await direct.setProxy({ mode: 'direct' }); } return direct.fetch(url, o); },
]);
const engineExe = process.env.LOCALTONGUE_ENGINE ?? path.join(ROOT, 'engine', 'llama-server.exe');

let ui, capture, worker, mainEngine, voiceEngine;
const dialogueOverlay = new Overlay({ recordable: settings.get('visibleInRecordings') });
const voiceOverlay = new Overlay({ recordable: settings.get('visibleInRecordings') });
const screenOverlay = new Overlay({ recordable: settings.get('visibleInRecordings') });

const state = {
  ready: false, engine: 'stopped', error: '', models: { translation: false, voices: false }, download: null,
  watching: false, voices: false, speaking: false, hidden: false, screen: false, game: '', source: '', version: app.getVersion(),
};
const update = (changes) => { Object.assign(state, changes); if (ui && !ui.isDestroyed()) ui.webContents.send('lt:state', state); };
const uiLanguage = () => { const l = settings.get('uiLanguage') || fromLocale(app.getLocale()); return UI_LANGUAGES[l] ? l : 'en'; };
const target = () => settings.get('target') || fromLocale(app.getPreferredSystemLanguages()[0] ?? app.getLocale());
const say = (key, values) => t(uiLanguage(), key, values);
/** Unexpected errors go to a small log file that the player can attach to a report. */
const problem = (where, message) => { try { appendFileSync(path.join(HOME, 'problems.log'), `${new Date().toISOString()} ${where}: ${message}\n`); } catch { /* nothing else to do */ } };
/** Shown in the window, unless we have ended it ourselves. */
const failed = (e) => { if (!e.quiet) update({ error: String(e.message ?? e) }); };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timing = (name, data) => { if (process.env.LOCALTONGUE_TRACE) appendFileSync(process.env.LOCALTONGUE_TRACE, `${JSON.stringify({ at: Date.now(), name, ...data })}\n`); };

// ---------------------------------------------------------------- engines

/** Unless the player chooses: a third of the processor, between two and four threads. */
const threads = () => settings.get('threads') || Math.min(4, Math.max(2, Math.round(os.cpus().length / 3)));

const engine = {
  async *stream(messages, options) { yield* (await translationEngine()).stream(messages, options); },
};
const translator = new Translator(engine, { target: 'en' });

async function translationEngine() {
  if (!state.models.translation) throw Object.assign(new Error('no model'), { quiet: true });
  if (!mainEngine) {
    const n = String(threads());
    // -ctk f16 is 31 MB more than q8_0, and MOVE in translator.js needs it. -b 32: it reads in small pieces, so that a new line need not wait until something long has been read.
    // More threads for reading than for writing (-tb 4 beside -t 2) help a processor with four cores only as long as the game leaves it alone: beside a game that uses three of them a line took 17 seconds instead of 2.5.
    mainEngine = new LlamaServer({
      exe: engineExe, log: path.join(HOME, 'engine.log'), pidFile: path.join(HOME, 'engine.pid'),
      args: ['-m', store.path(MODELS.translation.files[0]), '--chat-template-file', path.join(ROOT, 'src', 'main', MODELS.translation.template), '-t', n, '-tb', n, '-c', '2048', '-np', String(Object.values(PLACES).flat().length), '--kv-unified', '-b', '32', '-ctk', 'f16', '-ctv', 'q8_0', '-fa', 'on', '-ub', '256', '--cache-ram', '0', '--load-mode', 'none', '--poll', '0'],
    });
    mainEngine.on('state', (s) => update({ engine: s, ...(s === 'ready' ? { error: '' } : {}) }));
    mainEngine.on('failed', (message) => update({ engine: 'failed', error: message }));
  }
  await mainEngine.start();
  return mainEngine;
}

async function speechEngine() {
  if (!voiceEngine) {
    const [model, sound] = MODELS.voices.files;
    const n = String(threads());
    voiceEngine = new LlamaServer({
      exe: engineExe, log: path.join(HOME, 'voices.log'), pidFile: path.join(HOME, 'voices.pid'),
      args: ['-m', store.path(model), '--mmproj', store.path(sound), '-t', n, '-tb', n, '-c', '1024', '-np', '1', '--cache-ram', '0', '--load-mode', 'none', '--poll', '0'],
    });
    voiceEngine.on('failed', (message) => { update({ error: message }); setVoices(false); });
  }
  await voiceEngine.start();
  return voiceEngine;
}

/** Load the model before the first line appears, and keep the first answer from being the slowest. */
async function warmUp() {
  if (!state.models.translation) return;
  try {
    await translationEngine();
    await translator.prepare();
  } catch (e) { if (!e.quiet) { problem('engine', e.message); update({ engine: 'failed', error: String(e.message ?? e) }); } }
}

// ---------------------------------------------------------------- text on screen

let current = null; // { id, stop, event } of the line being shown
let lineId = 0;

let leaving = null;
/**
 * @param {boolean} [away]  the text has gone from its place; some of it may come back in another one
 * @param {boolean} [empty]  nothing else has come there
 */
function clearDialogue(away = false, empty = false) {
  current?.stop.abort();
  if (away) translator.away(); else translator.leave();
  current = null;
  clearTimeout(leaving);
  if (bubbly()) { bubbles.clear(); dialogueOverlay.send('bubble', null); return; }
  // Where a game moves its sentences up, most of them are read again in a moment. Until then the display stays as it is, or it would blink every time.
  if (away && !empty && translator.stacks) leaving = setTimeout(() => { if (!current?.seen) dialogueOverlay.send('dialogue', null); }, 250);
  else dialogueOverlay.send('dialogue', null);
}

async function onText(event) {
  if (!state.watching || state.hidden) return; // read just before the player pressed the key
  if (bubbly() && event.type === 'line' && fillsPage(event)) inPlace();
  if (bubbly()) { await bubbleFor(event); return; }
  if (event.type !== 'line') {
    // The game goes on typing after it: this translation stays in its place, or is finished, until more than that is ready.
    if (event.goesOn && current) { current.goesOn = true; timing('goes on'); return; }
    timing('away'); clearDialogue(true, event.type === 'clear'); return;
  }
  timing('settled', { text: event.text, ocr: Math.round(event.ms) });
  if (event.answers && !event.corrects && current?.event.answers && !current.failed && sameChoice(current.event.answers, event.answers)) {
    // Only the selection has moved. The translations stay, now in the new colours, and what is still missing goes on.
    Object.assign(current, { event, turn: (current.turn ?? 0) + 1, goesOn: false });
    timing('selected');
    if (current.seen) await drawAnswers(current);
    return;
  }
  // A second look at the same line, or only the name above the answers was wrong: what is shown stays until the better translation is complete.
  const renamed = event.answers && current?.event.answers && sameChoice(...[current.event, event].map((e) => e.answers.filter((a) => !a.name)));
  const before = current?.seen && (current.goesOn || renamed || (event.corrects && current.done)) ? { text: current.text, out: current.out } : null;
  current?.stop.abort();
  const me = { id: ++lineId, stop: new AbortController(), event, at: performance.now(), before };
  current = me;
  const from = await origin(event);
  if (foreign(from)) { if (current === me) dialogueOverlay.send('dialogue', null); if (!await afterAll(me, from)) return; }
  if (current !== me) return;
  noteGame(me, from);
  const show = (text, name) => { if (current !== me) return; if (!me.seen) { me.seen = true; timing('first'); } me.text = text; drawDialogue(me, text, name); };
  try {
    if (event.answers) { translator.leave(); await showAnswers(me); return; }
    const out = await translator.box({ text: event.text, rows: event.rows, speaker: event.speaker, corrects: event.corrects, onText: !before ? show : event.corrects ? undefined : (text, name) => { if (text.length > (before.text?.length ?? 0)) show(text, name); } });
    if (!out || current !== me) return;
    me.done = true;
    timing('translated', { text: out.text, ms: Math.round(out.ms) });
    if (out.same) { dialogueOverlay.send('dialogue', null); return; }
    show(out.text, out.name);
    translator.learnMentioned();
  } catch (e) { me.failed = true; failed(e); }
}

const foreign = (from) => from === 'elsewhere' || from === 'ours';
/** A text that seems to stand in another window. Should that be a mistake, it is put right: the game is in front, and this text still stands there a second later. */
async function afterAll(me, from) {
  timing(from, { text: me.event.text });
  while (current === me && foreign(from)) {
    await pause(3000);
    if (current !== me) return false;
    from = await origin(me.event, true);
    if (!foreign(from)) await pause(1000);
    else if (current === me && from === 'elsewhere' && !front.told) { front.told = true; note(say('pick.other')); } // once: the frame may have been drawn over the wrong window, and nothing else would tell
  }
  return current === me;
}

/** What a line tells about the game itself. */
function noteGame(me, from) {
  // Whoever has just come back to the game may have left the text of the browser here. By then it is gone.
  if (from === 'game') setTimeout(() => { if (current === me) front.learn(me.event); }, 1000);
  noteSource(me.event.text);
}

// ---------------------------------------------------------------- bubbles

/**
 * How the framed text is shown. Some novels fill the whole page. There is no room for bubbles beside it then, and no hurry either, because the text stays:
 * the translation takes its place, for as long as this frame is used.
 */
const look = () => { const chosen = settings.get('look'); return chosen === 'bubble' && settings.get('region')?.page ? 'blend' : chosen; };
const bubbly = () => look() === 'bubble';

function fillsPage(event) {
  const { r, k } = frame(event);
  return !event.answers && event.box.h * k > Math.max(0.35 * displayById(settings.get('region').displayId).bounds.height, 0.55 * r.height);
}

function inPlace() {
  const { speaker } = bubbles, known = bubbles.known();
  clearDialogue();
  translator.stands(speaker, known);
  settings.set({ region: { ...settings.get('region'), page: true } });
  berth = null;
  applyCapture();
}

const bubbles = new Bubbles({
  target: () => target(), failed, idle: () => translator.learnMentioned(),
  translate: (line) => translator.line(line),
  show: (bubble) => drawBubble(bubble),
  said({ original, text, name, speaker, ms, corrects }) { timing('translated', { text, ms: Math.round(ms) }); addToTranscript({ kind: 'text', speaker, name, original, text, ms }, corrects); },
});

let inTurn = Promise.resolve();
/** Each line gets a bubble of its own. Whether the game is in front may take a moment to find out, so they are dealt with in the order in which they came. */
function bubbleFor(event) { return inTurn = inTurn.then(() => nextBubble(event)).catch(failed); }

async function nextBubble(event) {
  if (!state.watching || state.hidden || !bubbly()) return;
  if (event.type !== 'line') {
    if (event.goesOn) { timing('goes on'); return; } // the game goes on typing after it
    timing('away');
    bubbles.gone();
    retire(current);
    current?.stop.abort();
    current = null;
    return;
  }
  timing('settled', { text: event.text, ocr: Math.round(event.ms) });
  if (event.answers && !event.corrects && current?.event.answers && !current.failed && sameChoice(current.event.answers, event.answers)) { Object.assign(current, { event }); return; } // only the selection has moved
  const before = current;
  before?.stop.abort();
  const me = current = { id: ++lineId, stop: new AbortController(), event, at: performance.now() }, from = await origin(event);
  const put = () => {
    noteGame(me, from);
    berth = berthFor(event);
    const mistaken = event.corrects && Boolean(before) && Boolean(before.event.answers) !== Boolean(event.answers); // a line has turned out to be answers, or the other way round
    if (!event.answers) { retire(before, mistaken); bubbles.line(mistaken ? { ...event, corrects: false } : event); return; }
    if (event.corrects && before?.chosen) me.instead = before.chosen.id; else retire(before);
    if (!event.answers.some((a) => a.said && bubbles.says(a.text))) { if (mistaken) bubbles.takeBack(); else bubbles.gone(); }
    bubbles.rest({ hurry: true }).then(() => (current === me ? showAnswers(me) : null)).catch((e) => { me.failed = true; failed(e); });
  };
  if (foreign(from)) { bubbles.gone(); retire(before); afterAll(me, from).then((yes) => yes && put()); } else put();
}

/** Answers are no longer there to choose from. What has been translated of them may still be read. */
function retire(me, mistaken = false) { if (me?.chosen) drawBubble({ ...me.chosen, standing: false, done: true, ...(mistaken && { text: '' }) }); }

let berth = null, heads = []; // where the bubbles stand; how high the last texts reached
/** The place the player has given them, or null: then it follows from the text. What recordings show is read as well, so then they must not reach into the frame r. */
function ownBerth(d, r) {
  const place = settings.get('bubblePlace'), keepOut = r && settings.get('visibleInRecordings');
  const bounds = place && (keepOut ? outside(areaAt(place, d), place.edge, r, 0.12 * d.height) : areaAt(place, d));
  return bounds && { bounds, below: place.edge === 'top', centred: place.side === 'centre', right: place.side === 'right' };
}
/**
 * Just above the framed text, or below it where there is no room above. They only float up a little, so a third of the screen is enough for them. Only a
 * single one that is very long may become higher.
 * A frame that is much larger than the text does not count: then they stand beside the text itself.
 */
function berthFor(event) {
  const d = displayById(settings.get('region').displayId).bounds, { r, k } = frame(event), line = event.lineHeight * k;
  const [text, name] = [event.box, event.nameBox].map((b) => b && { x: r.x + b.x * k, y: r.y + b.y * k, w: b.w * k, h: b.h * k });
  // Translations that recordings show would be read as well, so then they have to stay outside the frame.
  const generous = settings.get('visibleInRecordings') ? Infinity : 0.1 * d.height, head = Math.min(text.y, name?.y ?? Infinity), foot = text.y + text.h;
  heads = [...heads, head].slice(-5);
  const top = head - r.y > generous ? Math.min(...heads) - 0.4 * line : r.y, bottom = r.y + r.height - foot > generous ? foot + 0.4 * line : r.y + r.height;
  const above = top - d.y, under = d.y + d.height - bottom, below = above < 0.2 * d.height && under > above;
  const height = Math.max(0.12 * d.height, Math.min(0.7 * d.height, (below ? under : above) - 8)), middle = text.x + text.w / 2, half = Math.min(0.36 * d.width, middle - d.x, d.x + d.width - middle);
  const x = event.centred ? middle - half : text.x, width = event.centred ? 2 * half : Math.min(d.x + d.width - 8, Math.max(r.x + r.width, text.x + 0.5 * d.width)) - text.x;
  // A little smaller than the game's own writing, for it must not become the main thing on the screen.
  const scale = settings.get('textSize'), size = Math.max(0.021 * d.height, Math.min(0.036 * d.height, 0.8 * usualSize(event.size) * k)) * scale;
  const y = Math.max(d.y, Math.min(d.y + d.height - height, below ? bottom + 6 : top - 6 - height));
  const next = { ...(ownBerth(d, r) ?? { bounds: { x, y, width, height }, below, centred: Boolean(event.centred), right: false }), limit: 0.34 * d.height, size, scale, event };
  // Each line is measured a little differently. What stands there does not jump because of that.
  const near = berth && ['below', 'centred', 'right', 'scale'].every((key) => berth[key] === next[key]) && Math.abs(size / berth.size - 1) < 0.08 && ['x', 'y', 'width', 'height'].every((key) => Math.abs(berth.bounds[key] - next.bounds[key]) < 0.7 * line);
  return near ? berth : next;
}

/** Without a text: take it away again. */
async function drawBubble({ id, name = '', text, done, standing = false, again = false, keeps = false, lang = target() }, place = berth, overlay = dialogueOverlay) {
  if (!place) return;
  const { bounds, event, ...look } = place;
  if (!timed.has(id)) { timed.add(id); timing('first', { bubble: id }); }
  await overlay.place(bounds);
  overlay.send('bubble', { id, name: name && `${name}${colon(lang)}`, text, done, standing, again, keeps, lang, ...look, background: settings.get('bubbleBackground'), pace: settings.get('bubblePace') });
}
const timed = new Set();

const letters = (text) => text.replace(/[^\p{L}\p{N}]/gu, '');
const sameChoice = (a, b) => a.length === b.length && a.every((x, i) => x.name === b[i].name && x.said === b[i].said && ((letters(x.text) && letters(x.text) === letters(b[i].text)) || sameLine(x.text, b[i].text)));
let choice = null; // the last answers: when the game draws them afresh, their translations are still here

/** Answers to choose from. Each stays in its own place, so that the game's arrow or colour still shows which one is selected. */
async function showAnswers(me) {
  const { event } = me, { signal } = me.stop, title = event.answers.findIndex((a) => a.name), lang = target();
  const again = !event.corrects && choice?.lang === lang && sameChoice(choice.answers, event.answers);
  if (!again) choice = { answers: event.answers, lang, out: [], listed: event.corrects };
  const { out } = Object.assign(me, { out: choice.out, turn: again ? 1 : 0 }), mine = choice, shown = !me.before ? 0 : me.before.out?.filter(Boolean).length ?? 1;
  for (const [i, a] of event.answers.entries()) {
    if (i === title || out[i] !== undefined) continue;
    if (me.turn && out.length) await drawAnswers(me);
    const said = a.said ? await translator.line({ text: a.text, speaker: event.speaker, said: !event.corrects, signal }) : { text: await translator.answer(a.text, { signal }) };
    if (!said?.text || current !== me) return;
    if (title >= 0 && !out[title]) out[title] = said.name || await translator.single(event.answers[title].text, { signal }) || event.answers[title].text;
    if (current !== me) return;
    out[i] = said.text === a.text ? '' : said.text; // in the player's language already
    if (out.filter(Boolean).length <= shown) continue; // the question alone is on display already
    if (!me.seen) { me.seen = true; timing('first'); }
    await drawAnswers(me);
  }
  if (current !== me) return;
  if (!me.seen) { me.seen = true; timing('first'); }
  await drawAnswers(me);
  me.done = true;
  const text = event.answers.map((a, i) => out[i] || a.text).join(' / ');
  timing('translated', { text, answers: event.answers.length });
  if (!mine.listed) addToTranscript({ kind: 'text', speaker: '', name: '', original: event.answers.map((a) => a.text).join(' / '), text, ms: performance.now() - me.at });
  mine.listed = true;
}

/** The line on display once more, so that the player sees at once what a change does. */
function showAgain(line = current) { if (line) onText({ ...line.event, corrects: true, afresh: true }); }

/** Rows are measured a little differently each time. The middle of the last few keeps the type the same size from line to line. */
function steadied() {
  let last = [];
  return (s) => {
    if (last.length > 2 && last.slice(-2).every((o) => Math.abs(o - s) < 0.1 * s)) last = last.slice(-2); // really another size
    last = [...last, s].slice(-7);
    return [...last].sort((a, b) => a - b)[last.length >> 1];
  };
}
/** The scene behind the text has moved on. The new picture goes under the translation on display, or waits for the one that is still to come. */
function onGround({ serial, patches }) {
  const me = current;
  if (me?.event.serial !== serial) return;
  const { event } = me, { answers } = event;
  if (answers) answers.forEach((a, i) => { a.patch = patches[i] ?? a.patch; }); else event.patch = patches[0] ?? event.patch;
  if (!me.drawn || look() !== 'blend' || settings.get('visibleInRecordings')) return;
  const { place } = frame(event);
  dialogueOverlay.refresh('ground', { id: answers ? `${me.id}.${me.turn}` : me.id, patches: (answers ? patches.filter((_, i) => me.out[i]) : patches).map((p) => p && { ...p, ...place(p) }) });
}
let usualSize = steadied(), usualName = steadied(); // begin afresh with every frame

/** Where the framed area r and the window o around it are on the display, and how to get there from the picture: scale k, function place. */
function frame({ width }) {
  const region = settings.get('region');
  const d = displayById(region.displayId).bounds;
  const r = { x: d.x + region.x * d.width, y: d.y + region.y * d.height, width: region.w * d.width, height: region.h * d.height };
  const margin = Math.round(d.height * 0.13);
  const x = Math.max(d.x, r.x - margin), y = Math.max(d.y, r.y - margin);
  const o = { x, y, width: Math.min(d.x + d.width, r.x + r.width + margin) - x, height: Math.min(d.y + d.height, r.y + r.height + margin) - y };
  const k = r.width / width;
  return { r, o, k, place: (b) => b && { x: r.x - Math.round(o.x) + b.x * k, y: r.y - Math.round(o.y) + b.y * k, w: b.w * k, h: b.h * k } };
}

async function drawAnswers(me) {
  const { r, o, k, place } = frame(me.event), lang = target(), style = look(), { turn } = me;
  const list = me.event.answers.flatMap((a, i) => (me.out[i] ? [{ ...a, text: a.mark + me.out[i] }] : []));
  if (bubbly()) {
    // In the order of the game, each in a row of its own. The question may have a bubble already, and then no name belongs here: the answers are the player's.
    const here = list.filter((a) => !a.name && !(a.said && bubbles.says(me.event.answers.find((b) => b.said && b.y === a.y)?.text))), name = here.some((a) => a.said) ? list.find((a) => a.name)?.text : '';
    const text = here.map((a) => a.text).join('\n');
    me.chosen = { id: me.instead ?? `choice ${me.id}`, name, text, done: me.event.answers.every((_, i) => me.out[i] !== undefined), standing: true, keeps: true };
    if (text) await drawBubble(me.chosen);
    return;
  }
  if (!list.length || list.every((a) => a.name)) { dialogueOverlay.send('dialogue', null); return; }
  // Beside or below the original they stand in rows like one text.
  if (settings.get('visibleInRecordings') || style === 'below') { me.drawn = true; await drawDialogue(me, list.filter((a) => !a.name).map((a) => a.text).join('\n'), list.find((a) => a.name)?.text); return; }
  await dialogueOverlay.place(o);
  if (current !== me || turn !== me.turn) return;
  me.drawn = true;
  dialogueOverlay.send('answers', {
    id: `${me.id}.${turn}`, still: turn > 0 || Boolean(me.before), width: r.x - o.x + r.width, moving: me.event.moving, style, size: settings.get('textSize'), lang,
    blocks: list.map(({ patch, ...a }) => ({ ...a, ...place(a), patch: patch && { ...patch, ...place(patch) }, lineHeight: a.lineHeight * k, type: a.size * k, indent: (a.indent ?? 0) * k, roomLeft: a.roomLeft === null ? null : a.roomLeft * k, roomRight: a.roomRight === null ? null : a.roomRight * k })),
  });
}

async function drawDialogue(me, text, name) {
  const { event } = me;
  me.type ??= usualSize(event.size);
  me.nameType ??= event.nameSize ? usualName(event.nameSize / event.size) : 1;
  const { r, o, k, place } = frame(event);
  await dialogueOverlay.place(o);
  if (current !== me) return;
  const lang = target();
  // The picture behind the text goes along once; the words that arrive after that need only the text.
  const patch = !me.drawn && event.patch ? { ...event.patch, ...place(event.patch) } : null;
  me.drawn = true;
  // "Mara: Wait." has the name in the row itself, and so does the translation.
  if (name && !event.nameBox && !event.answers) text = `${name}${colon(lang)}${text}`;
  dialogueOverlay.send('dialogue', {
    id: me.id, still: Boolean(me.before) || dialogueOverlay.filled, text, name, centred: event.centred, moving: event.moving, box: place(event.box), nameBox: place(event.nameBox), lineHeight: event.lineHeight * k, type: me.type * k, nameType: me.nameType, window: { width: o.width, height: o.height },
    limit: { x: r.x - o.x, y: r.y - o.y, r: r.x - o.x + r.width, b: r.y - o.y + r.height },
    patch, color: event.color, nameColor: event.nameColor, style: settings.get('visibleInRecordings') ? 'beside' : look(), size: settings.get('textSize'), lang,
  });
}

/** The language of the game: as set by the player, or as far as its letters tell. */
const sourceOf = (texts) => (settings.get('source') !== 'auto' ? settings.get('source') : guessSource(texts, told) || state.source);
let told = ''; // what other letters have said last
let latin = 0; // sentences in Latin letters in a row
function noteSource(text) {
  const auto = settings.get('source') === 'auto', kind = script(text);
  latin = kind === 'latin' ? latin + (/\S\s+\S/.test(text) ? 1 : 0) : kind === 'none' ? latin : 0;
  // Latin letters do not tell which language it is, but three sentences of them in a row tell that the one found before was wrong:
  // until the game opened, another window may have stood there. Or somebody speaks English in a Japanese game: when other letters come back, it is remembered.
  told = guessSource([text], told) || told;
  translator.source = auto && latin > 2 ? '' : sourceOf([text]);
  if (auto && translator.source !== state.source) update({ source: translator.source });
}

function recogniser() {
  const s = settings.get('source');
  return s === 'auto' ? 'auto' : LANGUAGES[s]?.ocr ?? 'main';
}

let picking = null;
async function frameText() {
  if (picking) return;
  picking = {};
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()), before = current;
  clearDialogue();
  if (state.screen) closeScreen();
  // On which window the frame lies has to be known the moment it is drawn, before the player goes on to another one. So what can tell is made ready now.
  const finder = windowFinder(), windows = await openWindows() ?? [], w = cover(display, 'picker');
  const area = await new Promise((resolve) => {
    globalShortcut.register('Escape', () => resolve(null));
    picking.resolve = resolve;
    w.once('closed', () => resolve(null));
  });
  globalShortcut.unregister('Escape');
  picking = null;
  if (!w.isDestroyed()) w.destroy();
  if (!area) { finder.stop(); if (!current && state.watching) showAgain(before); return; } // as it was
  const d = display.bounds, asked = performance.now(), answer = finder.at(screen.dipToScreenPoint({ x: Math.round(d.x + (area.x + area.w / 2) * d.width), y: Math.round(d.y + (area.y + area.h / 2) * d.height) }));
  // Until then the window in front of all others gives its name to the game. It may be a clock or a notification.
  const guess = new Front(windows[0]);
  front = guess;
  settings.set({ region: { displayId: display.id, ...area, game: front.name } });
  usualSize = steadied();
  usualName = steadied();
  heads = [];
  berth = null;
  openGame(front.name);
  setWatching(true);
  silent = 0;
  standing = { key: null };
  const game = titled(await answer), late = performance.now() - asked > 400;
  finder.stop();
  // Nobody changes windows in less time than that. A later answer counts only if no window has come, gone or changed its place.
  const order = (list) => list?.map((w) => w.id).join();
  const certain = game && (!late || (windows.some((w) => numberOf(w) === numberOf(game)) && order(await openWindows()) === order(windows)));
  timing('framed', { certain: Boolean(certain), ms: Math.round(performance.now() - asked) });
  if (!certain || front !== guess) return;
  front = new Front(game, true);
  settings.set({ region: { ...settings.get('region'), game: game.name, sure: true } });
  openGame(game.name);
}

/** Where the bubbles stand now, in the form in which a place of their own is kept. */
function placeNow(d) {
  const own = settings.get('bubblePlace'), region = settings.get('region');
  if (own) return own;
  if (berth) { const { bounds: b, below, centred } = berth; return { x: (centred ? b.x + b.width / 2 - d.x : b.x - d.x) / d.width, y: (below ? b.y - d.y : b.y + b.height - d.y) / d.height, side: centred ? 'centre' : 'left', edge: below ? 'top' : 'bottom' }; }
  if (!region) return { x: 0.5, y: 0.97, side: 'centre', edge: 'bottom' };
  return region.y < 0.2 ? { x: region.x, y: region.y + region.h, side: 'left', edge: 'top' } : { x: region.x, y: region.y, side: 'left', edge: 'bottom' };
}

/**
 * The player moves the bubbles to another place. That is possible from the settings only, and there is no key for it on purpose: during a game nothing about
 * them may take the mouse. So it also ends by itself, with the last place, as soon as another window comes to the front.
 */
async function placeBubbles() {
  if (picking) return;
  picking = { moving: true };
  ui.minimize(); // the player wants to see the game's picture, not this window
  await pause(350);
  const overlays = [dialogueOverlay, voiceOverlay], w = cover(displayById(settings.get('region')?.displayId), 'placer');
  for (const o of overlays) o.setHidden(true);
  let back = true;
  const place = await new Promise((resolve) => {
    globalShortcut.register('Escape', () => resolve(null));
    picking.resolve = resolve;
    w.once('closed', () => resolve(null));
    // A game may come to the front once more when our window makes way for this one. Only after that does it mean that the player has gone on.
    w.once('focus', () => { const began = performance.now(); w.on('blur', () => { if (performance.now() - began < 1000) w.focus(); else { back = false; resolve(picking.place); } }); });
  });
  globalShortcut.unregister('Escape');
  picking = null;
  if (!w.isDestroyed()) w.destroy();
  for (const o of overlays) o.setHidden(state.hidden);
  if (place) settings.set({ bubblePlace: place });
  if (back) { ui.restore(); ui.show(); ui.focus(); }
}

function setWatching(on) {
  if (on && !settings.get('region')) { frameText(); return; }
  if (on) { wake(); dialogueOverlay.prepare(); } else clearDialogue();
  update({ watching: on });
  protectWindow();
  applyCapture();
}

/** While the program looks at the screen, its own window must not be part of what it sees. */
function protectWindow() {
  if (ui && !ui.isDestroyed()) ui.setContentProtection((state.watching || state.screen) && !settings.get('visibleInRecordings'));
}

// ---------------------------------------------------------------- games: names and terms

// Our own windows, the desktop, notifications, and the see-through windows that programs like NVIDIA's keep in front of everything.
const NO_GAME = /^LocalTongue|^Program Manager$|^New notification$|^新通知$|^新しい通知$|\boverlay\b/i;

/** The open windows with their titles, the one in front first; null if Windows does not say. Used only to keep the games apart, and from other programs. */
async function openWindows() {
  const began = performance.now();
  const all = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }).catch(() => null);
  timing('windows', { n: all?.length, ms: Math.round(performance.now() - began) });
  const mine = ui && !ui.isDestroyed() ? numberOf({ id: ui.getMediaSourceId() }) : null, at = all?.findIndex((w) => numberOf(w) === mine) ?? -1;
  foremost = at >= 0 && !all.slice(0, at).some(titled);
  return all?.map(titled).filter(Boolean);
}
let foremost = false; // whether our own window came before all others in the last list
/** A window under the title it goes by here; null if it has none or cannot be a game. */
function titled(window) {
  const name = window?.name.replace(/\s+/g, ' ').trim().slice(0, 80);
  return name && !NO_GAME.test(name) ? { id: window.id, name } : null;
}

let front = new Front(), lookedAt = 0, standing = { key: null }, silent = 0;

/** The window at this place, null if Windows does not say. silent: how often in a row it has not. Where PowerShell is forbidden it never does, and nobody has to wait for it. */
async function windowUnder({ x, y }) {
  const began = performance.now(), under = await windowAt(screen.dipToScreenPoint({ x: Math.round(x), y: Math.round(y) }));
  silent = under ? 0 : silent + 1;
  timing('under', { under: under?.id, ms: Math.round(performance.now() - began) });
  return titled(under);
}

function middleOf(event) { const { o, place } = frame(event), b = place(event.box); return { x: o.x + b.x + b.w / 2, y: o.y + b.y + b.h / 2 }; }
/** Does this text stand on our own window, provided that it is in front? As a rule it is left out of the picture (protectWindow), but not if the player wants it to be seen in recordings. */
function onOurs(event) {
  if (!settings.get('visibleInRecordings') || !ui || ui.isDestroyed() || !ui.isVisible() || ui.isMinimized()) return false;
  const { x, y } = middleOf(event), b = ui.getBounds();
  return x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
}

/**
 * The window on which this text stands. The answer holds for a while if the same windows are in front of the game.
 * again: the text is held back because of the last answer. As the player may have changed windows just then, that one has to be given twice.
 */
function windowOf(event, windows, again) {
  const at = windows.findIndex((w) => w.id === front.id), key = windows.slice(0, at < 0 ? 3 : at).map((w) => w.id).join();
  const other = key !== standing.key;
  if (other || (again ? !standing.twice : performance.now() - standing.at > 10_000)) standing = { key, at: performance.now(), twice: again && !other, answer: windowUnder(middleOf(event)) };
  return standing.answer;
}

/** The open windows. If the game is missing, Windows is asked again: windows that do not answer within 50 ms are left out, and so may a game be while it loads. */
async function windowsAndGame() {
  for (let tries = 1; ; tries++) {
    const windows = await openWindows();
    if (tries === 3 || !windows || front.id === null || windows.some((w) => w.id === front.id || w.name === front.name)) return windows;
    await pause(200);
  }
}

/** Does this text belong to the game, or to another window that lies over it, perhaps to ours? Windows is asked only if it looks different from the game's. */
async function origin(event, again = false) {
  if (onOurs(event) && ui.isFocused()) return 'ours';
  if (!front.sure) return 'unsure'; // which window is the game is not known, and nobody has to wait for that
  const since = performance.now() - lookedAt;
  if (front.usual(event)) {
    // Now and then all the same, to know which windows are behind the game.
    if (since > 30_000) lookAround();
    return 'game';
  }
  // The game goes by another title than the last time, or Windows does not answer. Then no line has to wait for what cannot be known.
  if (silent > 1 || (front.id === null && front.missing)) {
    if (since > 10_000) lookAround();
    return 'unsure';
  }
  lookedAt = performance.now();
  const windows = await windowsAndGame(), where = front.where(windows);
  if (foremost && onOurs(event)) return 'ours';
  return where === 'game' || !windows || front.id === null ? where : front.where(windows, await windowOf(event, windows, again));
}

async function lookAround() {
  lookedAt = performance.now();
  const windows = await windowsAndGame();
  if (windows) front.where(windows);
}

function openGame(name) {
  if (name === state.game && name) return;
  update({ game: name, source: '' });
  latin = 0;
  told = '';
  tongue = new Tongue(); // it may speak another language
  loadNames();
}

function loadNames() {
  const known = settings.get('games')[state.game] ?? {}, names = { ...known.names?.[target()] };
  // Who is a woman stays true when the player changes the language.
  for (const other of Object.values(known.names ?? {})) for (const [n, { gender }] of Object.entries(other)) if (gender && !names[n]?.fixed) names[n] = { ...names[n], gender: names[n]?.gender ?? gender };
  translator.reset({ names: new Map(Object.entries(names)), terms: known.terms?.[target()] ?? [] });
  sendNames();
}

function saveGame() {
  if (!state.game) return;
  const games = { ...settings.get('games') }, g = games[state.game] ?? {};
  games[state.game] = { names: { ...g.names, [target()]: Object.fromEntries(translator.names) }, terms: { ...g.terms, [target()]: translator.terms } };
  settings.set({ games });
}
translator.on('name', () => { saveGame(); sendNames(); });
translator.on('line', ({ original, speaker, name, text, ms, corrects }) => addToTranscript({ kind: 'text', speaker, name, original, text, ms }, corrects));

/** Names or terms have been changed by hand. */
function corrected() {
  translator.corrected();
  choice = null;
  saveGame();
  showAgain();
}
const sendNames = () => ui && !ui.isDestroyed() && ui.webContents.send('lt:names', { game: state.game, names: Object.fromEntries(translator.names), terms: translator.terms });

// ---------------------------------------------------------------- voices

let voiceId = 0, tongue = new Tongue();
const conversation = new Conversation({ write, translate: subtitle });

async function setVoices(on) {
  if (on && !state.models.voices) { update({ voices: false }); await startDownload('voices'); if (!state.models.voices) return; }
  if (on) wake();
  settings.set({ voices: on });
  update({ voices: on, speaking: false });
  applyCapture();
  conversation.clear();
  if (on) {
    tongue = new Tongue();
    speechEngine().catch(failed);
    if (settings.get('bubblePlace')) dialogueOverlay.prepare(); // what is said stands there then
    note(say('voices.on'));
  } else {
    for (const channel of ['subtitle', 'bubble']) voiceOverlay.send(channel, null);
    if (!state.watching) dialogueOverlay.send('bubble', null); // at a place of their own they stand there
    voiceEngine?.stop();
  }
}

function onSpeech({ wav, ms, prob, began, ended }) {
  if (!state.voices) return;
  // In games with voices the framed text says the same. What is spoken long after it appeared is something else.
  const line = state.watching ? current : null;
  if (line && performance.now() - line.at < speakingTime(line.event.text)) return;
  const now = performance.now();
  conversation.add({ wav, ms, prob, line, at: now, begin: now - began, end: now - ended });
}

/** What is said in this piece of sound, '' if it needs no subtitle. */
async function write({ wav, ms, prob, line, at }) {
  try {
    const e = await speechEngine();
    const source = settings.get('source'), auto = source === 'auto';
    const language = !auto && LANGUAGES[source]?.voice ? source.slice(0, 2) : tongue.hint(ms);
    const text = await e.transcribe(wav, { language, signal: AbortSignal.timeout(60_000) });
    timing('heard', { text, ms: Math.round(performance.now() - at), length: Math.round(ms), prob, language });
    if (inventedSpeech(text, ms) || soundsOnly(text) || (auto && tongue.stray(text))) return '';
    if (auto) tongue.heard(text, language);
    // The player's own language needs no subtitle. What the framed text says already does not need one either.
    if (alreadyIn(text, target()) || (auto && tongue.of(text) === target().slice(0, 2)) || (line && similarity(text, line.event.text) > 0.5)) return '';
    return text;
  } catch (e) { if (state.voices) failed(e); return ''; }
}

async function subtitle(text, { at, end }) {
  if (!state.voices) return;
  const id = ++voiceId, beside = Boolean(state.watching && berth);
  let started = false;
  const show = (translation, final) => {
    if (!state.voices) return;
    if (!started) { started = true; timing('subtitle starts', { text: translation, ms: Math.round(performance.now() - at), since: Math.round(performance.now() - end) }); }
    return drawSubtitle({ id, beside, text: translation, original: settings.get('showOriginal') ? text : '', final });
  };
  /** No half sentence stays behind. */
  const takeBack = () => { if (!started) return; if (settings.get('look') === 'bubble') drawSubtitle({ id, beside, text: '', final: true }); else voiceOverlay.send('subtitle', null); };
  try {
    const out = await translator.line({ text, heard: true, onText: (x) => show(x, false) });
    if (!out || !state.voices) { takeBack(); return; }
    timing('subtitle', { original: text, text: out.text, ms: Math.round(performance.now() - at), since: Math.round(performance.now() - end) });
    show(out.text, true);
    addToTranscript({ kind: 'voice', original: text, text: out.text, ms: performance.now() - at });
  } catch (e) { takeBack(); if (state.voices) failed(e); }
}

async function drawSubtitle(data) {
  const region = settings.get('region');
  const d = displayById(region?.displayId).bounds;
  if (settings.get('look') === 'bubble' && !data.note) {
    const spoken = { ...data, id: `voice ${data.id ?? `sample ${++voiceId}`}`, text: data.original ? `${data.text}\n${data.original}` : data.text, done: data.final };
    // While a text is framed, what is said joins the bubbles there. Otherwise it stands where subtitles usually do.
    const own = ownBerth(d); // there they share one window with those of a text, or they would cover each other
    if (data.beside ?? (state.watching && berth)) await drawBubble(spoken);
    else await drawBubble(spoken, { ...(own ?? { bounds: { x: d.x + d.width * 0.12, y: d.y + d.height * 0.64, width: d.width * 0.76, height: d.height * 0.33 }, centred: true, below: false }), limit: d.height * 0.33, size: data.framed ? 0.027 * d.height * settings.get('textSize') : (d.height / 27) * 0.9 * settings.get('subtitleSize') }, own ? dialogueOverlay : voiceOverlay);
    return;
  }
  await voiceOverlay.place({ x: d.x + d.width * 0.12, y: d.y + d.height * 0.7, width: d.width * 0.76, height: d.height * 0.27 });
  // 1/27 of the height is 40 pixels on a 1080p screen, a usual size for games.
  voiceOverlay.send('subtitle', { size: (d.height / 27) * settings.get('subtitleSize'), background: settings.get('subtitleBackground'), lang: target(), ...data });
}
// Both are in the language of the interface. A sample looks like a subtitle, to show what has been set. framed: as large as the bubble of a framed text usually is.
const sample = (text, more) => drawSubtitle({ text, final: true, lang: uiLanguage(), ...more }), note = (text) => sample(text, { note: true });

// ---------------------------------------------------------------- whole screen, once

let reading = null;
function closeScreen() {
  reading?.abort();
  reading = null;
  screenOverlay.send('screen', null);
  update({ screen: false });
  protectWindow();
}

async function readWholeScreen() {
  if (reading || state.screen) { closeScreen(); return; }
  if (!state.models.translation) return;
  wake();
  const stop = new AbortController();
  reading = stop;
  update({ screen: true });
  timing('screen-start');
  protectWindow();
  // The game is where the dialogue was framed; the pointer may rest on another display.
  const display = state.watching ? displayById(settings.get('region')?.displayId) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const size = { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) };
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
    const image = (sources.find((s) => s.display_id === String(display.id)) ?? sources[0]).thumbnail;
    const { width, height } = image.getSize();
    const data = image.toBitmap(); // blue, green, red, alpha
    for (let i = 0; i < data.length; i += 4) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b; }
    timing('screen-picture', { width, height });
    const lines = await askWorker({ type: 'read-screen', data, width, height, recogniser: recogniser() });
    if (stop.signal.aborted) return;
    const k = display.bounds.width / width;
    const texts = readScreen(lines, height, width), source = sourceOf(texts.map((b) => b.text));
    const blocks = texts.filter((b) => !alreadyIn(b.text, target(), source));
    // One word from the table may be anything, such as a window in a room. Two of them make a menu.
    const menu = texts.filter((b) => menuWord(b.text, target(), source)).length > 1;
    timing('screen', { blocks: blocks.length });
    if (!blocks.length) { closeScreen(); note(say('screen.nothing')); return; }
    await screenOverlay.place(display.bounds);
    const done = [];
    // Largest and topmost first: that is where the eye goes. Three short texts at a time cost little more than one.
    const todo = blocks.sort((p, q) => (q.lineHeight > 1.5 * p.lineHeight) - (p.lineHeight > 1.5 * q.lineHeight) || p.y - q.y).slice(0, 80);
    const next = async (slot) => {
      for (let b = todo.shift(); b && !stop.signal.aborted; b = todo.shift()) {
        const text = await translator.single(b.text, { signal: stop.signal, slot, menu: menu || /\S\s\S/.test(b.text), source });
        if (text === null) return;
        if (text === b.text) continue;
        const p = b.color.tight || b.color.spread < 3 ? null : withoutLetters({ data, width, height }, [b], b.lineHeight);
        done.push({ patch: p && { ...p, x: p.x * k, y: p.y * k, w: p.w * k, h: p.h * k }, x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k, lineHeight: b.lineHeight * k, type: b.size * k, lines: b.lines, text, color: b.color, centred: b.centred, roomLeft: b.roomLeft === null ? null : b.roomLeft * k, roomRight: b.roomRight === null ? null : b.roomRight * k });
        screenOverlay.send('screen', { blocks: done, width: display.bounds.width, style: settings.get('look') === 'bubble' ? 'blend' : settings.get('look'), size: settings.get('textSize'), lang: target() });
      }
    };
    await Promise.all(PLACES.texts.map(next));
    if (stop.signal.aborted) return;
    timing('screen-done', { blocks: done.length });
  } catch (e) {
    if (!stop.signal.aborted) { closeScreen(); failed(e); }
  } finally { if (reading === stop) reading = null; }
}

// ---------------------------------------------------------------- worker and capture

const asked = new Map();
let askId = 0;
const askWorker = (message) => new Promise((resolve, reject) => {
  const id = ++askId;
  asked.set(id, { resolve, reject });
  worker.postMessage({ ...message, id });
});

/** More than three times within a minute: it will not get better by itself. */
const tooOften = (times) => { const now = Date.now(); times.push(now); while (now - times[0] > 60_000) times.shift(); return times.length > 3; };

const failures = { worker: [], capture: [], window: [] };
/** The process behind a window can end, for example when the graphics driver is renewed. Then the page is loaded again. */
function revive(window, name) {
  window.webContents.on('render-process-gone', (_e, { reason }) => {
    if (quitting) return;
    problem(name, `stopped: ${reason}`);
    if (!tooOften(failures[name])) setTimeout(() => { if (!window.isDestroyed()) window.webContents.reload(); }, 400);
  });
}

function startWorker() {
  worker = utilityProcess.fork(path.join(ROOT, 'src', 'worker', 'worker.js'), [], { serviceName: 'LocalTongue reader', stdio: 'inherit' });
  worker.once('spawn', () => normalSpeed(worker.pid).then((ok) => timing('speed', { ok })));
  worker.on('message', (m) => {
    if (m.type === 'ready') update({ ready: true });
    else if (m.type === 'speaking') { conversation.speaking(m.speaking); update({ speaking: m.speaking }); }
    else if (m.type === 'speech') onSpeech(m);
    else if (m.type === 'screen-lines') { const a = asked.get(m.id); asked.delete(m.id); if (m.error) a?.reject(new Error(m.error)); else a?.resolve(m.lines); }
    else if (m.type === 'error') problem('worker', m.message);
  });
  worker.on('exit', (code) => {
    if (quitting) return;
    problem('worker', `stopped with code ${code}`);
    for (const a of asked.values()) a.reject(new Error(say('error.reader')));
    asked.clear();
    if (tooOften(failures.worker)) { update({ ready: false, error: say('error.reader') }); return; }
    setTimeout(() => { startWorker(); connect(); applyCapture(); }, 400 * failures.worker.length);
  });
}

function connect() {
  const { port1, port2 } = new MessageChannelMain();
  worker.postMessage({ type: 'start', models: path.join(ROOT, 'models'), threads: threads(), auto: recogniser() === 'auto' }, [port1]);
  capture.webContents.postMessage('lt-port', null, [port2]);
}

function applyCapture() {
  const region = settings.get('region');
  capture?.webContents.send('lt:capture', {
    displayId: displayById(region?.displayId).id,
    voices: state.voices && !state.hidden,
    watch: state.watching && !state.hidden && region ? { region: { x: region.x, y: region.y, w: region.w, h: region.h }, recogniser: recogniser() } : null,
    blend: look() === 'blend' && !settings.get('visibleInRecordings'),
  });
}

// ---------------------------------------------------------------- downloads

let downloading = null;
async function startDownload(id) {
  if (downloading) return;
  downloading = new AbortController();
  update({ error: '', download: { id, done: 0, total: MODELS[id].files.reduce((n, f) => n + f.size, 0), speed: 0 } });
  try {
    await store.download(id, { signal: downloading.signal, onProgress: (p) => update({ download: { id, ...p } }) });
    update({ download: null, models: { ...state.models, [id]: true } });
    if (id === 'translation') warmUp();
  } catch (e) {
    update({ download: null, error: downloading.signal.aborted ? '' : String(e.message ?? e) });
  } finally { downloading = null; }
}

/** What works with the model ends first. */
async function deleteModel(id) {
  if (!MODELS[id] || state.download?.id === id) return;
  if (state.voices) setVoices(false); // spoken words are translated as well
  if (id === 'translation') {
    if (state.watching) setWatching(false);
    if (state.screen) closeScreen();
    mainEngine?.stop();
    mainEngine = null;
  }
  update({ models: { ...state.models, [id]: false } });
  try { await store.remove(id); } catch (e) { failed(e); }
}

// ---------------------------------------------------------------- transcript, hotkeys, settings

const transcript = new Transcript();
function addToTranscript(entry, corrects) {
  const added = transcript.add(entry, corrects);
  if (ui && !ui.isDestroyed()) ui.webContents.send('lt:line', added);
}

/** Hidden also means paused: nothing is read or listened to until the translations are wanted again. */
function setHidden(hidden) {
  if (hidden) clearDialogue();
  update({ hidden });
  applyCapture();
  for (const o of [dialogueOverlay, voiceOverlay, screenOverlay]) o.setHidden(hidden);
}
/** Whoever asks for a translation wants to see it: that ends a pause. */
function wake() { if (state.hidden) setHidden(false); }

/** Before the first download there is nothing to translate with. Then a key shows the window with the button for it. */
const withModel = (action) => () => { if (state.models.translation) return action(); ui.restore(); ui.show(); ui.focus(); };
const ACTIONS = {
  frame: withModel(() => frameText()),
  screen: withModel(() => readWholeScreen()),
  voices: withModel(() => setVoices(state.hidden || !state.voices)),
  hide: () => setHidden(!state.hidden),
};
// Windows repeats a key that is held down. Only the first press counts.
const pressed = {};
function press(action) {
  const now = performance.now(), held = now - (pressed[action] ?? -1e4) < 600;
  pressed[action] = now;
  if (!held) ACTIONS[action]();
}
let taken = [];
function registerHotkeys() {
  globalShortcut.unregisterAll();
  taken = [];
  for (const [action, key] of Object.entries(settings.get('hotkeys'))) {
    if (!key) continue;
    try { if (!globalShortcut.register(key, () => press(action))) taken.push(action); } catch { taken.push(action); }
  }
  return taken;
}

settings.on('change', (changed) => {
  if (changed.includes('hotkeys')) registerHotkeys();
  if (changed.includes('target')) { translator.setTarget(target()); loadNames(); if (state.screen) closeScreen(); }
  if (changed.includes('source')) { update({ source: '' }); applyCapture(); }
  if (changed.includes('threads')) { mainEngine?.stop(); mainEngine = null; voiceEngine?.stop(); voiceEngine = null; warmUp(); }
  if (changed.includes('visibleInRecordings')) for (const o of [dialogueOverlay, voiceOverlay, screenOverlay]) { o.recordable = settings.get('visibleInRecordings'); o.destroy(); }
  if (changed.includes('visibleInRecordings')) protectWindow();
  if (changed.includes('look') && settings.get('region')?.page) { const { page, ...region } = settings.get('region'); settings.set({ region }); } // whoever asks for bubbles gets them
  if (['look', 'visibleInRecordings'].some((key) => changed.includes(key))) applyCapture();
  if (changed.includes('textSize') && berth) { const scale = settings.get('textSize'); berth = { ...berth, size: berth.size / berth.scale * scale, scale }; } // for whatever comes before the next line
  if (changed.includes('bubblePlace') && berth) { const { event } = berth; berth = null; berth = berthFor(event); }
  if (changed.includes('look') || (changed.includes('bubblePlace') && bubbly())) { const before = current; current?.stop.abort(); current = null; translator.leave(); bubbles.clear(); for (const channel of ['bubble', 'dialogue']) dialogueOverlay.send(channel, null); voiceOverlay.send('bubble', null); if (before) showAgain(before); }
  else if (['target', 'textSize', 'visibleInRecordings'].some((key) => changed.includes(key))) showAgain();
  if (changed.includes('subtitleSize')) sample(say('set.subSize'));
  else if (changed.includes('subtitleBackground')) sample(say('set.subBack'));
  else if (changed.includes('bubbleBackground')) sample(say('set.bubbleBack'));
  else if (changed.includes('bubblePace')) sample(say('set.bubblePace'));
  else if (changed.includes('textSize') && bubbly()) sample(say('set.textSize'), { framed: true });
});

const publicSettings = () => ({ ...settings.values, target: target(), uiLanguage: uiLanguage(), taken, threadsChosen: threads(), processors: os.cpus().length });

// ---------------------------------------------------------------- calls from the windows

const CALLS = {
  init: () => ({ state, settings: publicSettings(), folder: store.dir, transcript: transcript.latest(200), models: Object.fromEntries(Object.entries(MODELS).map(([k, m]) => [k, { label: m.label, licence: m.licence, page: m.page, size: m.files.reduce((n, f) => n + f.size, 0) }])) }),
  settings: (values) => { settings.set(values); return publicSettings(); },
  action: (name, value) => {
    if (name === 'watch') return setWatching(value ?? !state.watching);
    if (name === 'voices') return setVoices(value ?? !state.voices);
    if (name === 'pick') { ui.minimize(); return setTimeout(frameText, 350); }
    if (name === 'pick-screen') { ui.minimize(); return setTimeout(readWholeScreen, 500); }
    return ACTIONS[name]?.();
  },
  download: (id) => { if (MODELS[id]) startDownload(id); },
  'cancel-download': () => downloading?.abort(),
  'models-on-disk': () => store.onDisk(),
  'delete-model': (id) => deleteModel(id),
  names: () => ({ game: state.game, names: Object.fromEntries(translator.names), terms: translator.terms }),
  'set-name': (name, value) => {
    if (value === null) translator.names.delete(name);
    else translator.names.set(name, { to: String(value.to ?? '').slice(0, 40), gender: ['m', 'f'].includes(value.gender) ? value.gender : undefined, fixed: true });
    corrected();
  },
  'set-terms': (terms) => { translator.terms = terms.filter((x) => Array.isArray(x) && x[0] && x[1]).slice(0, 200).map(([a, b]) => [String(a).slice(0, 60), String(b).slice(0, 60)]); corrected(); },
  copy: (text) => clipboard.writeText(String(text)),
  'clear-transcript': () => transcript.clear(),
  'dismiss-error': () => update({ error: '' }),
  'open-folder': () => shell.openPath(HOME),
  retry: () => { mainEngine?.stop(); mainEngine = null; update({ error: '' }); warmUp(); },
  'picker-text': () => ({ title: say('pick.title'), note: say('pick.note') }),
  'place-bubbles': async () => { await placeBubbles(); return publicSettings(); },
  placer: () => {
    const d = displayById(settings.get('region')?.displayId).bounds;
    return {
      title: say('place.title'), note: say('place.note'), done: say('place.done'), older: say('place.older'), newest: say('place.newest'), lang: uiLanguage(),
      frame: settings.get('region'), place: placeNow(d), size: berth?.size ?? 0.027 * d.height * settings.get('textSize'), background: settings.get('bubbleBackground'),
    };
  },
  placed: (place, finished) => { if (!picking?.moving) return; picking.place = place ?? picking.place; if (finished) picking.resolve?.(picking.place); },
  picked: (area) => { if (picking?.moving) return; picking?.resolve(area && [area.x, area.y, area.w, area.h].every((n) => n >= 0 && n <= 1) ? area : null); },
  text: (event) => onText(event),
  ground: (event) => onGround(event),
  'overlay-empty'(count) { for (const o of [dialogueOverlay, voiceOverlay, screenOverlay]) o.emptied(this.sender, count); },
  /** Without a message: it works again. */
  'capture-failed': (message) => update({ error: message ? say('error.capture', { message }) : '' }),
};
for (const [name, fn] of Object.entries(CALLS)) {
  ipcMain.handle(`lt:${name}`, (event, ...args) => {
    if (!ours(event.senderFrame?.url ?? '')) throw new Error('not allowed');
    return fn.call(event, ...args);
  });
}

// ---------------------------------------------------------------- start and end

let quitting = false;
process.on('uncaughtException', (e) => problem('program', e?.stack ?? e));
process.on('unhandledRejection', (e) => problem('program', e?.stack ?? e));
app.on('second-instance', () => { ui?.restore(); ui?.focus(); });
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); mainEngine?.stop(); voiceEngine?.stop(); });
app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e) => e.preventDefault());
});

app.whenReady().then(async () => {
  // Screen and sound are handed to our own capture window only, never to anything else.
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    if (!capture || request.frame !== capture.webContents.mainFrame) return callback(null);
    const id = String(displayById(settings.get('region')?.displayId).id);
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    return callback({ video: sources.find((s) => s.display_id === id) ?? sources[0], ...(request.audioRequested ? { audio: 'loopback' } : {}) });
  });
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(contents === capture?.webContents && ['media', 'display-capture'].includes(permission)));

  translator.setTarget(target());
  front = new Front({ name: settings.get('region')?.game }, Boolean(settings.get('region')?.sure));
  openGame(front.name); // the frame of the last time is still there, and so are the names
  for (const id of Object.keys(MODELS)) state.models[id] = (await store.missing(id)).length === 0;

  ui = createMainWindow(path.join(ROOT, 'assets', 'icon.ico'));
  ui.once('ready-to-show', () => ui.show());
  ui.on('closed', () => app.quit());

  capture = createCaptureWindow();
  startWorker();
  capture.webContents.on('did-finish-load', () => { connect(); applyCapture(); });
  capture.webContents.once('did-finish-load', () => { if (settings.get('voices') && state.models.voices) setVoices(true); });
  revive(capture, 'capture');
  revive(ui, 'window');
  registerHotkeys();
  update({});
  warmUp();
  nativeTheme.on('updated', () => update({}));
}).catch((e) => { dialog.showErrorBox('LocalTongue', String(e.stack ?? e)); app.exit(1); });
