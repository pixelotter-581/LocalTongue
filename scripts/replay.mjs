// Plays recorded pictures of a dialogue box to the watcher and the text reader, and compares what they report
// with what was really shown. Gives the same result every time, so changes can be compared.
//   electron test/game --style=paper --arrow=yes --log=FOLDER/log.jsonl --record=FOLDER
//   node scripts/replay.mjs FOLDER... [--verbose] [--reading=120]     how many ms a reading is taken to last; some faults only show with others
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import * as ort from 'onnxruntime-node';
import { Ocr } from '../src/worker/ocr.js';
import { BoxReader } from '../src/worker/reader.js';
import { sameLine, similarity } from '../src/shared/layout.js';
import { Watcher } from '../src/shared/watch.js';

const READING = Number(process.argv.find((a) => a.startsWith('--reading='))?.slice(10) ?? 120);
const folders = process.argv.slice(2).filter((a) => !a.startsWith('--')), verbose = process.argv.includes('--verbose');
const ocr = new Ocr(ort, new URL('../models/ocr', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), { threads: 2 });
const settled = () => new Promise((r) => setImmediate(r));

async function replay(dir) {
  const names = (await readdir(dir)).filter((f) => f.endsWith('.z')).sort();
  const all = (await readFile(path.join(dir, 'log.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l)), log = all.filter((e) => e.name === 'line'), selected = all.filter((e) => e.name === 'select');
  let now = 0, waiting = null, reads = 0, again = 0, looks = 0;
  const reader = new BoxReader(ocr);
  const events = [];
  const watcher = new Watcher({
    clock: () => now,
    emit: (e) => events.push({ at: now, ...e }),
    read: (image, afresh) => new Promise((resolve) => { waiting = { image, afresh, at: now + READING, resolve }; }),
  });
  for (const name of names) {
    const [, at, w, h] = name.match(/_(\d+)_(\d+)x(\d+)/).map(Number);
    now = at;
    if (waiting && now >= waiting.at) {
      const { image, afresh, resolve } = waiting;
      if (afresh) again++;
      waiting = null; reads++;
      const found = await reader.read(image, { afresh });
      if (process.argv.includes('--rows')) console.log(`${(now / 1000).toFixed(2)} ${reader.before.lines.map((l) => `[${[l.x, l.y, l.w, l.h].map(Math.round)}|${l.conf.toFixed(2)}] ${l.text}`).join('  ')}`);
      if (process.argv.includes('--all')) events.push({ at: now, type: afresh ? 'look' : 'read', conf: found.conf, speaker: found.speaker, text: found.text, colours: found.colours.map((c) => c.fg.join()).join(' ') });
      resolve(found);
      await settled();
    }
    looks++;
    const data = new Uint8ClampedArray(inflateRawSync(await readFile(path.join(dir, name))));
    watcher.tick({ width: w, height: h, data });
    await settled();
  }
  const said = events.filter((e) => e.type === 'line');
  let good = 0, early = 0, corrected = 0; const late = 280; const delays = [], wrong = [];
  log.forEach((line, n) => {
    // A line is on the screen from its first letter (45 letters a second are typed) until the first letter of the next;
    // what is reported a moment after that still belongs to it.
    const start = (l) => l.began ?? l.at - (l.text.length / 45) * 1000;
    const mine = said.filter((e) => e.at > start(line) + late && e.at < (log[n + 1] ? start(log[n + 1]) + late : Infinity));
    // Something may have been shown in between that is not in the log, such as the question above a choice.
    const last = mine.findLast((e) => similarity(e.text, line.text) >= 0.5) ?? mine.at(-1);
    const letters = (s) => s.replace(/[^\p{L}\p{N}]/gu, ''), right = mine.find((e) => sameLine(e.text, line.text) && e.speaker === line.speaker);
    if (right) delays.push(right.at - line.at);
    const exact = (e) => (!letters(line.text) ? !e : e && letters(e.text) === letters(line.text) && e.speaker === line.speaker); // of a mere "……" nothing should be reported
    if (exact(last)) { good++; if (last?.corrects) corrected++; }
    if (!exact(last) || mine.length > 1) wrong.push({ shown: `${line.speaker}: ${line.text}`, reported: mine.map((e) => `${((e.at - line.at) / 1000).toFixed(2)} ${e.corrects ? '(corrected) ' : ''}${e.speaker}: ${e.text}`) });
    early += mine.filter((e, i) => i && !e.corrects).length;
  });
  delays.sort((a, b) => a - b);
  console.log(`${path.basename(dir)}: ${good} of ${log.length} lines right to the letter in the end (${corrected} thanks to the second look, ${again} looks), ${early} reported again, after ${delays[delays.length >> 1]} ms (median), ${delays.at(-1)} ms (longest), ${reads} readings, ${looks} of ${names.length} pictures looked at`);
  if (process.argv.includes('--all')) for (const e of [...events, ...log.map((l) => ({ ...l, type: 'SHOWN' }))].sort((x, y) => x.at - y.at)) console.log(`   ${((e.at - log[0].at) / 1000).toFixed(2).padStart(6)} ${e.type.padEnd(6)} ${e.speaker ?? ''}: ${e.text ?? ''} ${e.conf?.toFixed(4) ?? ''} ${e.colours && typeof e.colours === 'string' ? e.colours : ''}`);
  // Another answer has been selected: how soon does the translation follow?
  const follow = selected.map((s, i) => said.find((e) => e.answers && e.at > s.at && e.at < (selected[i + 1]?.at ?? Infinity) && e.at < s.at + 1400)).map((e, i) => (e ? e.at - selected[i].at : Infinity)).sort((a, b) => a - b);
  // While the player chooses, the translation should not go away and come back.
  const flashes = log.flatMap((l, i) => {
    if (!l.answers) return [];
    const from = said.find((e) => e.answers && e.at > l.at - 300)?.at ?? Infinity, to = Math.max(0, ...selected.filter((s) => s.at > l.at && s.at < (log[i + 1]?.began ?? log[i + 1]?.at ?? Infinity)).map((s) => s.at)) + 1200;
    return events.filter((e) => ((e.type === 'typing' && !e.goesOn) || e.type === 'clear') && e.at > from && e.at < to).map((e) => ({ at: e.at, line: l, next: said.find((f) => f.at > e.at) }));
  });
  if (selected.length) console.log(`   ${flashes.length} times the translation went away during a choice`);
  if (verbose) for (const f of flashes) console.log(`      ${((f.at - log[0].at) / 1000).toFixed(2)} s, back after ${f.next ? f.next.at - f.at : '-'} ms: ${f.next?.text.replaceAll('\n', ' | ')}`);
  if (follow.length) console.log(`   ${follow.filter(Number.isFinite).length} of ${follow.length} changes of the selection followed, after ${follow[follow.length >> 1]} ms (median); ${log.filter((l) => l.answers && said.some((e) => e.answers && e.text === l.text)).length} of ${log.filter((l) => l.answers).length} choices told apart exactly`);
  const choices = said.filter((e) => e.answers);
  if (choices.length) console.log(`   ${choices.length} times answers to choose from: ${[...new Set(choices.map((e) => e.text.replaceAll('\n', ' | ')))].slice(0, 12).join('  ///  ')}`);
  if (verbose) for (const w of wrong) console.log('  ', w.shown, '\n     ', w.reported.join('\n      '));
}
for (const dir of folders) await replay(dir);
