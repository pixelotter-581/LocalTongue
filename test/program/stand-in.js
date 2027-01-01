// The program without Electron, without Windows and without a model. Everything around main.js is made up here, so that its
// decisions can be tested anywhere: a text appears when the test says so, and the engine puts every word in brackets.
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { MODELS } from '../../src/main/models.js';

const MADE_UP = ['electron', './system.js', './models.js'], here = import.meta.url;
registerHooks({ resolve: (name, context, next) => (MADE_UP.includes(name) || (name === 'node:child_process' && context.parentURL?.endsWith('/llama.js')) ? { url: here, shortCircuit: true } : next(name, context)) });

const fresh = () => ({
  windows: [], listTime: 1, lists: 0, // the open windows, the one in front first; how long Windows takes to list them; how often it has done so
  under: () => null, questions: 0, answerTime: 1, // the window under the text, if Windows says so; how often it was asked, and how long it takes to answer
  translate: (text) => text.replace(/[\p{L}\p{N}]+/gu, '<$&>'), requests: [], // what the engine makes of a text, and which texts it was given
  spoken: [], told: [], // what is said in the next pieces of sound; which language the speech model was told each time
  sent: [], handlers: new Map(), keys: new Map(), worker: null, opened: [], // opened: every window, in the order in which they were made
});
export const world = fresh();
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Give the program time, but no longer than necessary. */
export async function until(condition, ms = 10_000) {
  for (const end = performance.now() + ms; performance.now() < end; await wait(5)) if (condition()) return true;
  return false;
}

// ---------------------------------------------------------------- Electron

class Contents extends EventEmitter {
  constructor(window) { super(); this.window = window; this.mainFrame = {}; }
  send(channel, data) { world.sent.push({ channel: channel.slice(3), data: structuredClone(data), window: this.window }); }
  postMessage() {} reload() {} setWindowOpenHandler() {}
}
export class BrowserWindow extends EventEmitter {
  constructor({ x = 0, y = 0, width = 0, height = 0 }) { super(); Object.assign(this, { bounds: { x, y, width, height }, visible: false, dead: false, webContents: new Contents(this) }); world.opened.push(this); }
  async loadFile() { await wait(1); this.webContents.emit('did-finish-load'); this.emit('ready-to-show'); }
  getBounds() { return this.bounds; } setBounds(bounds) { this.bounds = bounds; }
  isVisible() { return this.visible; } show() { this.visible = true; } showInactive() { this.visible = true; } hide() { this.visible = false; }
  isDestroyed() { return this.dead; } destroy() { this.dead = true; this.visible = false; this.emit('closed'); }
  isFocused() { return Boolean(this.focused); } isMinimized() { return Boolean(this.small); } getMediaSourceId() { return 'window:7:0'; }
  moveTop() {} focus() { this.emit('focus'); } restore() { this.small = false; } minimize() { this.small = true; } setIgnoreMouseEvents(through) { this.through = through; } setAlwaysOnTop() {} setContentProtection() {}
}
const display = { id: 1, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
export const screen = { getAllDisplays: () => [display], getPrimaryDisplay: () => display, getDisplayNearestPoint: () => display, getCursorScreenPoint: () => ({ x: 1, y: 1 }), dipToScreenPoint: (point) => point };
export const app = Object.assign(new EventEmitter(), {
  setName() {}, setPath() {}, setAppUserModelId() {}, requestSingleInstanceLock: () => true, whenReady: async () => {}, quit() {}, exit(code) { throw new Error(`the program ended with ${code}`); },
  getVersion: () => '0.0.0', getLocale: () => 'en', getPreferredSystemLanguages: () => ['en'],
}).setMaxListeners(0);
export const desktopCapturer = { async getSources() { const { windows } = world; await wait(world.listTime); world.lists++; return windows.map((w) => ({ ...w })); } };
export const globalShortcut = { register(key, action) { world.keys.set(key, action); return true; }, unregister(key) { world.keys.delete(key); }, unregisterAll() { world.keys.clear(); } };
export const ipcMain = { handle(name, action) { world.handlers.set(name, action); } };
export const utilityProcess = { fork() { const worker = Object.assign(new EventEmitter(), { postMessage() {} }); world.worker = worker; setTimeout(() => worker.emit('message', { type: 'ready' }), 1); return worker; } };
export class MessageChannelMain { port1 = {}; port2 = {}; }
export const nativeTheme = new EventEmitter().setMaxListeners(0);
export const session = { defaultSession: { setDisplayMediaRequestHandler() {}, setPermissionRequestHandler() {} } };
export const dialog = { showErrorBox(title, text) { throw new Error(text); } };
export const net = {}, shell = {}, clipboard = {};

// ---------------------------------------------------------------- Windows, the models, the engine

export const normalSpeed = async () => true;
export async function windowAt(point) { world.questions++; await wait(world.answerTime); return world.under(point); }
export const windowFinder = () => ({ at: windowAt, stop() {} });

export { MODELS };
export class ModelStore { async missing() { return []; } path(file) { return file.name ?? String(file); } }

export const spawn = () => Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
export const execFile = (file, args, options, done) => done(null, '');

globalThis.fetch = async (url, { body } = {}) => {
  const { pathname } = new URL(url);
  if (pathname === '/health') return { ok: true };
  if (pathname === '/v1/audio/transcriptions') { world.told.push(body.get('language') ?? ''); const text = world.spoken.shift() ?? ''; return { ok: true, json: async () => ({ text }) }; }
  const { messages, max_tokens } = JSON.parse(body), begun = messages.at(-1).role === 'assistant' ? `${messages.at(-1).content} ` : '';
  const text = messages.findLast((m) => m.role === 'user').content.split('\n\n').at(-1), answer = world.translate(begun ? text.replace(/^[^:]*: /, '') : text);
  if (max_tokens > 1) world.requests.push(text);
  return { ok: true, body: (async function* () { for (const piece of [begun, ...answer.split(/(?<= )/)]) { await wait(1); yield new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`); } })() };
};

// ---------------------------------------------------------------- what a test does

const homes = [];
process.on('exit', () => { for (const home of homes) try { rmSync(home, { recursive: true, force: true }); } catch { /* Windows still holds a file */ } });

/** Start the program. It may be started several times, one after the other; only the last one counts. */
export async function start(settings = {}, windows = []) {
  Object.assign(world, fresh(), { windows });
  const home = mkdtempSync(path.join(os.tmpdir(), 'localtongue-test-'));
  homes.push(home);
  writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ target: 'de', look: 'blend', region: { displayId: 1, x: 0.1, y: 0.7, w: 0.8, h: 0.25, game: 'My Game', sure: true }, ...settings }));
  process.env.LOCALTONGUE_HOME = home;
  await import(`../../src/main/main.js?${homes.length}`);
  if (!await until(() => state()?.engine === 'ready' && state().ready)) throw new Error('the program did not start');
}

const page = new URL('../../src/ui/index.html', here).href;
/** One of the program's own pages asks for something. */
export const call = (name, ...values) => world.handlers.get(`lt:${name}`)({ sender: {}, senderFrame: { url: page } }, ...values);
export const state = () => world.sent.findLast((m) => m.channel === 'state')?.data;

const colour = (fg) => ({ fg, bg: [20, 20, 30], contrast: 200, spread: 2, tight: false }), WHITE = [240, 240, 240], YELLOW = [255, 214, 60];
/** A text has been read in the frame. */
export const appears = (text, { fg = WHITE, size = 24, ...more } = {}) => call('text', {
  type: 'line', speaker: '', text, box: { x: 20, y: 20, w: text.length * 12, h: 30 }, nameBox: null, lineHeight: 30, size,
  colours: [colour(fg)], color: colour(fg), nameColor: colour(fg), conf: 0.99, width: 1536, height: 270, ms: 50, moving: false, ...more,
});
/** A question, if wished, and answers below it, one of which is selected; above them the name of whoever asks. */
export const choice = (question, answers, selected, speaker = '', more = {}) => {
  const list = [...(question ? [question] : []), ...answers], from = list.length - answers.length, name = { x: 20, y: 0, w: 60, h: 20, text: speaker, lineHeight: 20, size: 16, lines: 1, color: colour(WHITE), centred: false, roomLeft: null, roomRight: null, mark: '', name: true, said: false };
  return appears(list.join('\n'), { looks: [], speaker, answers: [...(speaker ? [name] : []), ...list.map((text, i) => ({ x: 20, y: 20 + i * 40, w: text.length * 12, h: 30, text, lineHeight: 30, size: 24, lines: 1, color: colour(i === from + selected ? YELLOW : WHITE), centred: false, roomLeft: null, roomRight: null, mark: '', name: false, said: i < from }))], ...more });
};
/** The player presses Alt+1 and draws the frame. */
export async function frames() {
  world.keys.get('Alt+1')();
  if (!await until(() => world.keys.has('Escape'))) throw new Error('nothing to draw on');
  await call('picked', { x: 0.1, y: 0.7, w: 0.8, h: 0.25 });
  if (!await until(() => state().watching)) throw new Error('the frame is not watched');
}
export const vanishes = () => call('text', { type: 'clear' });
/** What stands in the frame now: the translation, the list of translated answers, or null. */
export function shown() {
  const { channel, data, window } = world.sent.findLast((m) => m.channel === 'dialogue' || m.channel === 'answers') ?? {};
  return !data || !window.visible ? null : channel === 'answers' ? data.blocks.map((b) => b.text) : data.text;
}
/** Somebody says something that takes so many milliseconds. */
export const says = (text, ms) => { world.spoken.push(text); world.worker.emit('message', { type: 'speech', wav: new Uint8Array(8), ms, prob: 0.9, began: ms + 300, ended: 300 }); };
/** The originals of everything that has been translated so far. */
export const translated = () => world.sent.filter((m) => m.channel === 'line').map((m) => m.data.original);
