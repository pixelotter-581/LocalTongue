// Settings in one readable JSON file. Unknown or damaged entries fall back to the defaults.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { LANGUAGES } from '../shared/languages.js';

export const DEFAULTS = {
  target: '',            // the player's language; empty: ask the system
  source: 'auto',        // the game's language
  uiLanguage: '',        // empty: ask the system
  voices: false,
  style: 'blend',        // blend: over the original in its colours; plate: dark plate; below: under the box
  textSize: 1,           // 0.75 .. 2
  subtitleSize: 1,       // 0.75 .. 2
  subtitleBackground: 0.72, // 0 .. 1
  showOriginal: false,   // in voice subtitles
  threads: 0,            // 0: choose
  visibleInRecordings: false,
  hotkeys: { frame: 'Alt+1', screen: 'Alt+2', voices: 'Alt+3', hide: 'Alt+`' },
  region: null,          // { displayId, x, y, w, h, game, sure }: shares of the screen, the game it was drawn for, and whether Windows has said so
  games: {},             // per game: { names: { Name: { to, gender, fixed } }, terms: [[a, b]] }
  seenWelcome: false,
};

const RULES = {
  target: (v) => v === '' || Object.hasOwn(LANGUAGES, v), source: (v) => v === 'auto' || Object.hasOwn(LANGUAGES, v), uiLanguage: (v) => typeof v === 'string',
  voices: (v) => typeof v === 'boolean', style: (v) => ['blend', 'plate', 'below'].includes(v),
  textSize: (v) => v >= 0.5 && v <= 3, subtitleSize: (v) => v >= 0.5 && v <= 3, subtitleBackground: (v) => v >= 0 && v <= 1,
  showOriginal: (v) => typeof v === 'boolean', threads: (v) => Number.isInteger(v) && v >= 0 && v <= 64,
  visibleInRecordings: (v) => typeof v === 'boolean', hotkeys: (v) => v && typeof v === 'object',
  region: (v) => v === null || (typeof v === 'object' && [v.x, v.y, v.w, v.h].every((n) => n >= 0 && n <= 1)),
  games: (v) => v && typeof v === 'object', seenWelcome: (v) => typeof v === 'boolean',
};

export class Settings extends EventEmitter {
  constructor(file) {
    super();
    this.file = file;
    this.values = structuredClone(DEFAULTS);
    try { this.#merge(JSON.parse(readFileSync(file, 'utf8'))); } catch { /* first start, or a damaged file */ }
  }

  #merge(values) {
    const changed = [];
    for (const [k, v] of Object.entries(values ?? {})) {
      if (!(k in DEFAULTS) || !RULES[k](v)) continue;
      this.values[k] = k === 'hotkeys' ? { ...DEFAULTS.hotkeys, ...v } : v;
      changed.push(k);
    }
    return changed;
  }

  get(key) { return this.values[key]; }

  set(values) {
    const changed = this.#merge(values);
    if (changed.length) { this.save(); this.emit('change', changed); }
  }

  /** A virus scanner may hold the file for a moment. Nothing that is running should stop because of that: try again a little later. */
  save(tries = 4) {
    clearTimeout(this.later);
    try {
      mkdirSync(path.dirname(this.file), { recursive: true });
      // Write beside the old file first: a power cut then never leaves half a file.
      writeFileSync(`${this.file}.new`, JSON.stringify(this.values, null, 2));
      renameSync(`${this.file}.new`, this.file);
    } catch (e) {
      if (tries > 1) this.later = setTimeout(() => this.save(tries - 1), 500);
      else this.emit('unsaved', e);
    }
  }
}
