import { LANGUAGES } from '../shared/languages.js';
import { translate, UI_LANGUAGES } from '../shared/i18n.js';
import { GENDERED } from '../shared/prompt.js';

const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter((c) => c != null)); return e; };
let { state, settings, models, transcript, folder } = await window.lt.call('init');
const t = (key, values) => translate(settings.uiLanguage, key, values);
const act = (name, value) => window.lt.call('action', name, value);
const save = async (values) => { settings = await window.lt.call('settings', values); renderAll(); };

const size = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 2)} GB` : `${Math.round(n / 1e6)} MB`);
const time = (s) => { if (!Number.isFinite(s)) return '…'; const m = Math.round(s / 60); return m < 1 ? new Intl.NumberFormat(settings.uiLanguage, { style: 'unit', unit: 'second' }).format(Math.max(1, Math.round(s))) : new Intl.NumberFormat(settings.uiLanguage, { style: 'unit', unit: 'minute' }).format(m); };
const keyName = (k) => (k || '').split('+').join(' + ');

// ------------------------------------------------------------ fixed texts and languages

function renderTexts() {
  document.documentElement.lang = settings.uiLanguage;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  for (const e of document.querySelectorAll('[data-key]')) { e.textContent = keyName(settings.hotkeys[e.dataset.key]); e.hidden = !settings.hotkeys[e.dataset.key]; }
  const source = $('source'), target = $('target');
  const readable = Object.entries(LANGUAGES).filter(([, l]) => l.ocr || l.voice);
  source.replaceChildren(make('option', { value: 'auto', textContent: t('lang.auto') }), ...readable.map(([k, l]) => make('option', { value: k, textContent: l.own })));
  source.value = settings.source;
  target.replaceChildren(...Object.entries(LANGUAGES).map(([k, l]) => make('option', { value: k, textContent: l.own })));
  target.value = settings.target;
}
$('source').onchange = (e) => save({ source: e.target.value });
$('target').onchange = (e) => save({ target: e.target.value });

// ------------------------------------------------------------ live state

function renderState() {
  const needModel = !state.models.translation;
  const status = $('status');
  const [text, kind] = needModel ? [t('status.setup'), ''] : state.engine === 'failed' ? [t('status.failed'), 'bad'] : state.hidden ? [[t('status.hidden'), keyName(settings.hotkeys.hide)].filter(Boolean).join(' · '), ''] : state.engine !== 'ready' || !state.ready ? [t('status.loading'), 'busy'] : [t('status.ready'), 'good'];
  if (status.textContent !== text) status.textContent = text;
  status.className = kind;

  $('error').hidden = !state.error;
  $('error').firstElementChild.textContent = state.error;
  $('retry').hidden = state.engine !== 'failed';

  $('setup').hidden = !needModel;
  for (const id of ['card-text', 'card-voices', 'card-screen']) $(id).classList.toggle('waiting', needModel);
  const total = models.translation.size, d = state.download;
  $('setup-about').textContent = t('setup.about', { size: size(total) });
  $('setup-where').textContent = t('setup.where', { folder });
  const loading = d?.id === 'translation';
  $('setup-progress').hidden = !loading;
  $('setup-go').textContent = loading ? t('setup.cancel') : t('setup.go', { size: size(total) });
  $('setup-go').className = loading ? '' : 'main';
  if (loading) {
    $('setup-progress').firstElementChild.value = d.done / d.total;
    $('setup-left').textContent = !d.done ? t('setup.starting') : d.done >= d.total ? t('setup.checking') : t('setup.left', { done: size(d.done), total: size(d.total), speed: size(d.speed), time: time((d.total - d.done) / d.speed) });
  }

  const framed = Boolean(settings.region) || state.watching;
  $('frame').textContent = t(framed ? 'text.again' : 'text.frame');
  $('frame').className = framed ? '' : 'main';
  $('frame').disabled = needModel;
  $('watch').hidden = !framed;
  const watching = state.watching && !state.hidden;
  $('watch').textContent = t(watching ? 'text.stop' : 'text.start');
  $('watch').disabled = needModel;
  $('text-state').textContent = framed ? t(watching ? 'text.on' : 'text.off') : '';
  $('text-state').className = `state${watching ? ' on' : ''}`;

  const v = $('voices'), fetching = d?.id === 'voices';
  v.setAttribute('aria-checked', String(state.voices || fetching));
  v.setAttribute('aria-label', t('voices.title'));
  v.disabled = needModel;
  const unknown = settings.source !== 'auto' && !LANGUAGES[settings.source].voice;
  $('voices-state').textContent = fetching ? t('setup.left', { done: size(d.done), total: size(d.total), speed: size(d.speed), time: time((d.total - d.done) / d.speed) })
    : unknown ? t('voices.unsupported', { name: LANGUAGES[settings.source].own })
    : state.voices ? t(state.speaking ? 'voices.hearing' : 'voices.on')
    : state.models.voices ? t('voices.off') : t('voices.get', { size: size(models.voices.size) });
  $('voices-state').className = `state${state.voices ? ' on' : ''}`;
  $('voices-progress').hidden = !fetching;
  if (fetching) $('voices-progress').firstElementChild.value = d.done / d.total;

  $('screen').disabled = needModel;
  const auto = $('source').firstElementChild;
  if (auto) auto.textContent = state.source && settings.source === 'auto' ? t('lang.found', { name: LANGUAGES[state.source]?.own ?? '' }) : t('lang.auto');
}

$('setup-go').onclick = () => (state.download ? window.lt.call('cancel-download') : window.lt.call('download', 'translation'));
$('frame').onclick = () => act('pick');
$('watch').onclick = () => act('watch', !state.watching || state.hidden);
$('voices').onclick = () => (state.download?.id === 'voices' ? window.lt.call('cancel-download') : act('voices'));
$('screen').onclick = () => act('pick-screen');
$('error').lastElementChild.onclick = () => window.lt.call('dismiss-error');
$('retry').onclick = () => window.lt.call('retry');

// ------------------------------------------------------------ transcript

const list = document.querySelector('#lines ol');
function addLine(e) {
  const box = $('lines'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  const who = e.kind === 'voice' ? t('lines.voice') : e.name || e.speaker;
  const copy = make('button', { className: 'quiet', textContent: t('lines.copy'), onclick: () => window.lt.call('copy', `${e.original}\n${e.text}`) });
  list.append(make('li', {}, who ? make('div', { className: 'who', textContent: who }) : null, make('div', { className: 'to', textContent: e.text, lang: settings.target }), make('div', { className: 'from', textContent: e.original }), copy));
  while (list.children.length > 300) list.firstElementChild.remove();
  document.querySelector('#lines .empty').hidden = true;
  if (atEnd) box.scrollTop = box.scrollHeight;
}
window.lt.on('line', (e) => {
  // The same number again: a line that paused halfway is now complete.
  if (transcript.at(-1)?.id === e.id) { transcript.pop(); list.lastElementChild?.remove(); }
  transcript.push(e);
  addLine(e);
});
$('clear').onclick = () => { window.lt.call('clear-transcript'); transcript = []; list.replaceChildren(); document.querySelector('#lines .empty').hidden = false; };

function tab(name) {
  for (const n of ['lines', 'names']) { $(`tab-${n}`).setAttribute('aria-selected', String(n === name)); $(n).hidden = n !== name; }
  $('clear').hidden = name !== 'lines';
  if (name === 'names') window.lt.call('names').then(renderNames);
}
$('tab-lines').onclick = () => tab('lines');
$('tab-names').onclick = () => tab('names');
document.querySelector('nav').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const next = $('lines').hidden ? 'lines' : 'names';
  tab(next); $(`tab-${next}`).focus();
});

// ------------------------------------------------------------ names and terms

function renderNames({ game, names, terms }) {
  const box = $('names');
  if (box.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return; // do not disturb typing
  if (!game && !Object.keys(names).length) { box.replaceChildren(make('p', { className: 'empty', textContent: t('names.none') })); return; }
  const sexes = (name, v) => { const e = make('select', { ariaLabel: name }, ...[['', 'names.unknown'], ['f', 'names.f'], ['m', 'names.m']].map(([value, key]) => make('option', { value, textContent: t(key) }))); e.value = v?.gender ?? ''; return e; };
  // The player's own character often has no name on the screen. It is kept under the empty name.
  const you = sexes(t('names.you'), names['']);
  you.onchange = () => { window.lt.call('set-name', '', { gender: you.value }); you.blur(); };
  const row = (name, v) => {
    const to = make('input', { type: 'text', value: v.to ?? '', ariaLabel: `${t('names.as')}: ${name}` });
    const gender = sexes(name, v);
    const store = () => window.lt.call('set-name', name, { to: to.value.trim(), gender: gender.value });
    to.onchange = store; gender.onchange = () => { store(); gender.blur(); };
    return make('tr', {}, make('td', { textContent: name }), make('td', {}, to), make('td', {}, gender), make('td', {}, make('button', { className: 'quiet', textContent: '✕', type: 'button', onclick: async (e) => { await window.lt.call('set-name', name, null); e.target.closest('tr').remove(); } })));
  };
  const entries = Object.entries(names).filter(([n]) => n);
  const a = make('input', { type: 'text', placeholder: t('names.term') }), b = make('input', { type: 'text', placeholder: t('names.as') });
  const add = async () => { if (!a.value.trim() || !b.value.trim()) return; terms = [...terms, [a.value.trim(), b.value.trim()]]; await window.lt.call('set-terms', terms); a.blur(); b.blur(); renderNames({ game, names, terms }); };
  box.replaceChildren(
    make('div', {}, make('h2', { textContent: game || t('names.title') }), make('p', { className: 'small', textContent: t('names.about') })),
    GENDERED.has(settings.target) ? make('table', {}, make('tr', {}, make('td', { textContent: t('names.you') }), make('td', {}, you))) : '',
    entries.length ? make('table', {}, ...entries.map(([n, v]) => row(n, v))) : make('p', { className: 'small', textContent: t('names.empty') }),
    make('h2', { textContent: t('names.terms') }),
    make('table', {}, ...terms.map(([x, y], i) => make('tr', {}, make('td', { textContent: x }), make('td', { textContent: y }), make('td', {}), make('td', {}, make('button', { className: 'quiet', textContent: '✕', onclick: async () => { terms = terms.filter((_, j) => j !== i); await window.lt.call('set-terms', terms); renderNames({ game, names, terms }); } })))),
      make('tr', {}, make('td', {}, a), make('td', {}, b), make('td', {}, make('button', { textContent: t('names.add'), onclick: add })), make('td', {}))),
  );
}
window.lt.on('names', (n) => { if (!$('names').hidden) renderNames(n); });

// ------------------------------------------------------------ settings

const field = (key, control, note) => make('div', { className: 'field' }, make('span', { textContent: t(key) }), control, note ? make('span', { className: 'small', textContent: note }) : null);
const slider = (key, min, max, step, show) => { const out = make('output', { className: 'small', textContent: show(settings[key]) }); const i = make('input', { type: 'range', min, max, step, value: settings[key] }); i.oninput = () => { out.textContent = show(Number(i.value)); }; i.onchange = () => save({ [key]: Number(i.value) }); return make('div', { className: 'row' }, i, out); };
const toggle = (key) => { const b = make('button', { type: 'button', className: 'switch' }, make('i')); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(settings[key])); b.onclick = () => save({ [key]: !settings[key] }); return b; };
const choose = (value, options, onchange) => { const s = make('select', {}, ...options.map(([v, text]) => make('option', { value: v, textContent: text }))); s.value = value; s.onchange = () => onchange(s.value); return s; };
const percent = (v) => `${Math.round(v * 100)}%`;

const KEY_NAMES = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', '+': 'Plus' };
function keyButton(action) {
  const b = make('button', { type: 'button', className: 'keybutton', textContent: keyName(settings.hotkeys[action]) || t('set.key.none') });
  b.onclick = () => {
    b.classList.add('listening'); b.textContent = t('set.key.press');
    const done = (value) => { removeEventListener('keydown', listen, true); if (value === undefined) renderSettings(); else save({ hotkeys: { ...settings.hotkeys, [action]: value } }); };
    const listen = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return done();
      if (e.key === 'Backspace' || e.key === 'Delete') return done('');
      if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return undefined;
      const base = e.code.startsWith('Digit') ? e.code.slice(5) : e.code.startsWith('Key') ? e.code.slice(3) : e.code === 'Backquote' ? '`' : KEY_NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
      // A bare letter would swallow that key in the game and everywhere else.
      if (!mods.length && !/^F\d+$/.test(base)) return undefined;
      return done([...mods, base].join('+'));
    };
    addEventListener('keydown', listen, true);
  };
  return b;
}

let disk = {}; // bytes of every downloaded model
async function weigh() { disk = await window.lt.call('models-on-disk'); if ($('settings').open) renderSettings(); }

/** It takes two clicks, because fetching a model again takes a while. */
function deleteButton(id) {
  const b = make('button', { type: 'button', textContent: t('set.delete', { size: size(disk[id]) }), disabled: state.download?.id === id });
  b.onclick = async () => {
    if (!b.classList.contains('warn')) { b.classList.add('warn'); b.textContent = t('set.delete.sure'); return; }
    b.disabled = true;
    await window.lt.call('delete-model', id);
    weigh();
  };
  b.onblur = () => { b.classList.remove('warn'); b.textContent = t('set.delete', { size: size(disk[id]) }); };
  return b;
}

/** Moving the bubbles starts here and nowhere else: during a game they must not take the mouse. */
const placeRow = () => make('div', { className: 'row' },
  make('button', { type: 'button', textContent: t('set.place.move'), onclick: async () => { settings = await window.lt.call('place-bubbles'); renderAll(); } }),
  settings.bubblePlace ? make('button', { type: 'button', textContent: t('set.place.auto'), onclick: () => save({ bubblePlace: null }) }) : make('span', { className: 'small', textContent: t('set.place.auto') }));

function renderSettings() {
  const auto = t('set.threads.auto', { n: settings.threadsChosen });
  $('settings-body').replaceChildren(
    make('fieldset', {}, make('legend', { textContent: t('set.looks') }),
      field('set.look', choose(settings.look, [['bubble', t('set.bubble')], ['blend', t('set.blend')], ['plate', t('set.plate')], ['below', t('set.below')]], (v) => save({ look: v }))),
      field('set.textSize', slider('textSize', 0.75, 2, 0.05, percent)),
      ...(settings.look === 'bubble' ? [field('set.place', placeRow()), field('set.bubbleBack', slider('bubbleBackground', 0, 1, 0.05, percent)), field('set.bubblePace', slider('bubblePace', 0.5, 3, 0.1, percent))] : []),
      field('set.subSize', slider('subtitleSize', 0.75, 2, 0.05, percent)),
      ...(settings.look === 'bubble' ? [] : [field('set.subBack', slider('subtitleBackground', 0, 1, 0.05, percent))]),
      field('set.showOriginal', toggle('showOriginal'))),
    make('fieldset', {}, make('legend', { textContent: t('set.keys') }),
      ...['frame', 'screen', 'voices', 'hide'].map((k) => { const f = field(`set.key.${k}`, keyButton(k), settings.taken.includes(k) ? t('set.key.taken') : ''); f.querySelector('.small')?.classList.add('warn'); return f; })),
    make('fieldset', {}, make('legend', { textContent: t('set.engine') }),
      field('set.threads', choose(String(settings.threads), [['0', auto], ...Array.from({ length: Math.min(16, settings.processors) }, (_, i) => [String(i + 1), String(i + 1)])], (v) => save({ threads: Number(v) }))),
      field('set.recordings', toggle('visibleInRecordings'), settings.visibleInRecordings ? t('set.recordings.note') : '')),
    Object.values(disk).some(Boolean) ? make('fieldset', {}, make('legend', { textContent: t('set.models') }), ...Object.keys(models).filter((id) => disk[id]).map((id) => make('div', { className: 'field' }, make('span', { textContent: models[id].label }), deleteButton(id)))) : '',
    make('fieldset', {}, make('legend', { textContent: t('set.about') }),
      field('set.ui', choose(settings.uiLanguage, Object.entries(UI_LANGUAGES), (v) => save({ uiLanguage: v }))),
      make('p', { className: 'small', textContent: t('set.about.text', { version: state.version }) }),
      make('p', { className: 'small' }, ...Object.values(models).flatMap((m, i) => [i ? ' · ' : '', `${m.label} (${m.licence})`])),
      make('div', { className: 'row' }, make('button', { type: 'button', textContent: t('set.folder'), onclick: () => window.lt.call('open-folder') }))),
  );
}
$('open-settings').onclick = () => { renderSettings(); $('settings').showModal(); weigh(); };

function renderAll() {
  renderTexts();
  renderState();
  list.replaceChildren();
  document.querySelector('#lines .empty').hidden = transcript.length > 0;
  transcript.slice(-300).forEach(addLine);
  if ($('settings').open) renderSettings();
  if (!$('names').hidden) window.lt.call('names').then(renderNames);
}
window.lt.on('state', (s) => { state = s; if (s.watching && !settings.region) settings.region = {}; renderState(); });
renderAll();
