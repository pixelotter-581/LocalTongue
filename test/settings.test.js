import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULTS, Settings } from '../src/main/settings.js';

const place = () => path.join(mkdtempSync(path.join(os.tmpdir(), 'lt-')), 'settings.json');

test('settings are kept, and only what has changed is announced', () => {
  const file = place(), s = new Settings(file), seen = [];
  s.on('change', (keys) => seen.push(...keys));
  s.set({ target: 'ja', textSize: 1.25 });
  assert.deepEqual(seen, ['target', 'textSize']);
  assert.equal(new Settings(file).get('target'), 'ja');
  assert.equal(new Settings(file).get('style'), DEFAULTS.style);
});

test('a damaged file or impossible values fall back to the defaults', () => {
  const file = place();
  writeFileSync(file, '{ "target": "ja", ');
  assert.equal(new Settings(file).get('target'), '');
  writeFileSync(file, JSON.stringify({ target: 'xx', textSize: 40, region: { x: 2, y: 0, w: 1, h: 1 }, hotkeys: { hide: '' }, other: 1 }));
  const s = new Settings(file);
  assert.deepEqual([s.get('target'), s.get('textSize'), s.get('region'), s.get('other')], ['', 1, null, undefined]);
  assert.deepEqual(s.get('hotkeys'), { ...DEFAULTS.hotkeys, hide: '' });
});

test('a file that cannot be written for a moment stops nothing', async () => {
  const file = place(), s = new Settings(file);
  mkdirSync(path.join(file, 'held'), { recursive: true }); // a folder in its place: the file cannot be put there
  s.set({ textSize: 1.5 });
  assert.equal(s.get('textSize'), 1.5);
  rmSync(file, { recursive: true });
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).textSize, 1.5);
});

test('a file that can never be written is reported once', async () => {
  const file = place(), s = new Settings(file), seen = [];
  mkdirSync(path.join(file, 'held'), { recursive: true });
  s.on('unsaved', (e) => seen.push(e));
  s.set({ textSize: 1.5 });
  await new Promise((r) => setTimeout(r, 2200));
  assert.equal(seen.length, 1);
});
