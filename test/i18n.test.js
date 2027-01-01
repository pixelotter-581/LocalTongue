import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTS, translate, UI_LANGUAGES } from '../src/shared/i18n.js';

test('every language of the window has every text, with the same places to fill in', () => {
  assert.deepEqual(Object.keys(TEXTS), Object.keys(UI_LANGUAGES));
  const places = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [language, texts] of Object.entries(TEXTS)) {
    assert.deepEqual(Object.keys(texts), Object.keys(TEXTS.en), language);
    for (const [key, text] of Object.entries(texts)) assert.equal(places(text), places(TEXTS.en[key]), `${language} ${key}`);
  }
});

test('every text the program asks for exists', () => {
  const read = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const sources = ['main/main.js', 'ui/ui.js', 'ui/index.html', 'picker/picker.js', 'picker/picker.html', 'picker/placer.js', 'picker/placer.html'].map((f) => { try { return read(f); } catch { return ''; } }).join('\n');
  const asked = [...sources.matchAll(/(?:\bt|\bsay|\bfield|\btranslate)\([^'"]{0,40}?['"]([a-z]+(?:\.[\w]+)+)['"]|data-t="([^"]+)"/g)].map((m) => m[1] ?? m[2]);
  assert.ok(asked.length > 40, `${asked.length} found`);
  for (const key of asked) assert.ok(TEXTS.en[key], key);
  assert.equal(translate('xx', 'lang.found', { name: 'Čeština' }), 'Detected: Čeština');
});
