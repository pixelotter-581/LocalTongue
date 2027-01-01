// Creates the program's windows and keeps the overlays where they belong.
import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const PRELOAD = path.join(SRC, 'main', 'preload.cjs');
const page = (...p) => path.join(SRC, ...p);
export const ours = (url) => url.startsWith(pathToFileURL(SRC).href);

const secure = { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };

export function createMainWindow(icon) {
  const w = new BrowserWindow({
    width: 1000, height: 690, minWidth: 720, minHeight: 540, show: false, title: 'LocalTongue', icon,
    backgroundColor: '#00000000', backgroundMaterial: 'mica', autoHideMenuBar: true,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#808080', height: 40 },
    webPreferences: { ...secure, backgroundThrottling: false },
  });
  w.loadFile(page('ui', 'index.html'));
  return w;
}

export function createCaptureWindow() {
  const w = new BrowserWindow({ show: false, width: 200, height: 100, webPreferences: { ...secure, backgroundThrottling: false } });
  w.loadFile(page('capture', 'capture.html'));
  return w;
}

/** A see-through window above the game that never takes a click or the keyboard. */
export class Overlay {
  constructor({ recordable }) { Object.assign(this, { recordable, filled: false, hidden: false, count: 0 }); }

  /** Resolves when the page is there, for everybody in the order they asked. */
  #window() {
    if (this.window && !this.window.isDestroyed()) return this.loading;
    const w = new BrowserWindow({
      show: false, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
      hasShadow: false, fullscreenable: false, thickFrame: false, alwaysOnTop: true, title: 'LocalTongue translation',
      webPreferences: { ...secure, backgroundThrottling: false },
    });
    w.setIgnoreMouseEvents(true);
    w.setAlwaysOnTop(true, 'screen-saver');
    // Left out of captures, so the program reads the original and not its own translation.
    w.setContentProtection(!this.recordable);
    w.webContents.on('render-process-gone', () => { if (this.window === w) this.destroy(); }); // the next text gets a new one
    this.window = w;
    this.loading = w.loadFile(page('overlay', 'overlay.html')).then(() => w);
    return this.loading;
  }

  /** Create the window ahead of time, so that the first text does not have to wait for it. */
  prepare() { return this.#window(); }

  /** @param {{x,y,width,height}} bounds in the desktop's own units */
  async place(bounds) {
    const w = await this.#window();
    const b = { x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) };
    const now = w.getBounds();
    if (now.x !== b.x || now.y !== b.y || now.width !== b.width || now.height !== b.height) w.setBounds(b);
  }

  async send(channel, data) {
    if (!data && !this.window) return;
    const w = await this.#window();
    w.webContents.send(`lt:${channel}`, data, ++this.count);
    this.filled = Boolean(data);
    this.#show();
  }

  /** Something new for what is on display. If nothing is, it is not wanted any more. */
  refresh(channel, data) { if (this.filled && this.window && !this.window.isDestroyed()) this.window.webContents.send(`lt:${channel}`, data); }

  /** An empty window on top of a game can cost it speed, so it is shown only while there is something in it. */
  #show() {
    const w = this.window, wanted = this.filled && !this.hidden;
    if (!w || w.isDestroyed() || w.isVisible() === wanted) return;
    if (wanted) { w.showInactive(); w.moveTop(); } else w.hide();
  }

  setHidden(hidden) { this.hidden = hidden; this.#show(); }

  /** The page reports that its last subtitle has gone, and up to which message it has counted. */
  emptied(contents, count) {
    if (!this.window || this.window.isDestroyed() || this.window.webContents !== contents || count !== this.count) return;
    this.filled = false;
    this.#show();
  }

  destroy() { if (this.window && !this.window.isDestroyed()) this.window.destroy(); this.window = null; this.filled = false; }
}

/**
 * Covers one screen with a page on which the player uses the mouse: 'picker' to draw the frame, 'placer' to move the bubbles. Unlike the overlays it becomes
 * the active window: a game that turns the view with the mouse only lets go of it when another window does. When it closes, Windows makes the game the active one again.
 */
export function cover(display, name) {
  const w = new BrowserWindow({
    ...display.bounds, show: false, frame: false, transparent: true, resizable: false, movable: false, skipTaskbar: true,
    hasShadow: false, thickFrame: false, alwaysOnTop: true, title: 'LocalTongue', enableLargerThanScreen: true, webPreferences: secure,
  });
  w.setAlwaysOnTop(true, 'screen-saver');
  w.setContentProtection(true);
  w.loadFile(page('picker', `${name}.html`)).then(() => { w.setBounds(display.bounds); w.show(); w.focus(); });
  return w;
}

export const displayById = (id) => screen.getAllDisplays().find((d) => d.id === id) ?? screen.getPrimaryDisplay();
