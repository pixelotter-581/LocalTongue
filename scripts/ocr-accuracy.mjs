// Reads the drawn test pictures and reports the share of wrong characters per language.
// node scripts/ocr-accuracy.mjs FOLDER   (FOLDER holds cases.json and raw/NNN.rgba, 1280 x 300)
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { Ocr } from '../src/worker/ocr.js';
import { readDialogue } from '../src/shared/layout.js';
import { textColors } from '../src/shared/image.js';

const dir = process.argv[2];
const cases = JSON.parse(await readFile(path.join(dir, 'cases.json'), 'utf8'));
const ocr = new Ocr(ort, new URL('../models/ocr', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), { threads: Number(process.env.THREADS ?? 2) });
const distance = (a, b) => {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};
const plain = (s) => [...s.normalize('NFKC').replace(/[’‘`´]/g, "'").replace(/[“”„«»]/g, '"').replace(/[—–―]/g, '-').replace(/…|\.\.\./g, '...').replace(/\s+/g, '')];
const sum = {};
const times = [];
for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  const img = { data: new Uint8ClampedArray(await readFile(path.join(dir, 'raw', `${String(i).padStart(3, '0')}.rgba`))), width: 1280, height: 300 };
  const rec = c.lang === 'ko' ? 'korean' : c.lang === 'ru' ? 'cyrillic' : 'main';
  const t = performance.now();
  const { lines } = await ocr.read(img, { recogniser: rec });
  times.push(performance.now() - t);
  const d = readDialogue(lines);
  const e = distance(plain(d.text), plain(c.text));
  const s = (sum[c.lang] ??= { wrong: 0, chars: 0, exact: 0, n: 0, names: 0, named: 0 });
  s.wrong += e; s.chars += plain(c.text).length; s.n++; s.exact += e === 0 ? 1 : 0;
  if (c.name) { s.named++; if (d.speaker === c.name) s.names++; } else if (d.speaker) s.falseNames = (s.falseNames ?? 0) + 1;
  if (e > 0 && process.env.SHOW) console.log(`${i} ${c.lang} ${c.style} ${c.size}px ${c.font}\n   want ${c.text}\n   got  [${d.speaker}] ${d.text}`);
}
for (const [l, s] of Object.entries(sum)) console.log(`${l}: ${(100 * s.wrong / s.chars).toFixed(2)}% wrong characters, ${s.exact}/${s.n} perfect, speaker ${s.names}/${s.named}${s.falseNames ? `, ${s.falseNames} false names` : ''}`);
times.sort((a, b) => a - b);
console.log(`time per picture: median ${times[times.length >> 1].toFixed(0)} ms, worst ${times.at(-1).toFixed(0)} ms`);
