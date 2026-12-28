// Fetches what is too big for the source repository: the text recognition models and llama.cpp.
// Everything comes from the original publishers and is checked against a fixed SHA-256.
//   node scripts/setup.mjs [--only=models|engine]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const sha = (b) => createHash('sha256').update(b).digest('hex');

const OCR = {
  det: ['PP-OCRv6_small_det_onnx', 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e'],
  main: ['PP-OCRv6_small_rec_onnx', '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634', 'ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1'],
  korean: ['korean_PP-OCRv5_mobile_rec_onnx', '92f0b7785e64fc9090106a241cf4c1eb97472824558272751b88a2a4476d3a08', 'f757fa1c40e99edcf27e9cce879b93eb2a51fa46f5ef39095689b8c37dd75998'],
  cyrillic: ['cyrillic_PP-OCRv5_mobile_rec_onnx', '5371ee1ddaa7983cc62d0818d99e982b6804638c85e4f960d59a574094e172e5', '5c76cc91fa98410178a09f498db10050d0ec1634a660053d3005ab7be581f501'],
};
const ENGINE = {
  url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13368/llama-b13368-bin-win-cpu-x64.zip',
  sha256: '6ddc1b22f4d41c191097cb1474e6ccc64d76f006c2b178cb04c61e64cddc103f',
};

async function get(urls, sum) {
  let problem;
  for (const url of urls) {
    try {
      process.stdout.write(`  ${url} … `);
      const r = await fetch(url, { signal: AbortSignal.timeout(600_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = Buffer.from(await r.arrayBuffer());
      if (sha(data) !== sum) throw new Error('wrong checksum');
      console.log(`${(data.length / 1e6).toFixed(1)} MB, checksum right`);
      return data;
    } catch (e) { console.log(e.message); problem = e; }
  }
  throw problem;
}

/** The list of characters in PaddleOCR's inference.yml, in order; the space comes last. */
export function characters(yml) {
  const lines = yml.split('\n'), out = [];
  for (let i = lines.findIndex((l) => l.trim() === 'character_dict:') + 1; i < lines.length && /^\s*- /.test(lines[i]); i++) {
    const v = lines[i].replace(/^\s*- /, '');
    out.push(v.startsWith("'") ? v.slice(1, -1).replaceAll("''", "'") : v.startsWith('"') ? JSON.parse(v.replace(/\\U([0-9A-F]{8})/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\x([0-9A-F]{2})/gi, '\\u00$1').replace(/\\([ _])/g, (_, c) => (c === '_' ? '\u00a0' : ' '))) : v);
  }
  return [...out, ' '];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (only !== 'engine') {
    for (const [name, [repo, model, list]] of Object.entries(OCR)) {
      const dir = path.join(ROOT, 'models', 'ocr', name), file = path.join(dir, 'inference.onnx');
      const urls = (f) => [`https://huggingface.co/PaddlePaddle/${repo}/resolve/main/${f}`, `https://modelscope.cn/models/PaddlePaddle/${repo}/resolve/master/${f}`];
      if (existsSync(file) && sha(readFileSync(file)) === model && (!list || existsSync(path.join(dir, 'chars.json')))) { console.log(`text recognition, ${name}: already here`); continue; }
      console.log(`text recognition, ${name}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, await get(urls('inference.onnx'), model));
      if (list) writeFileSync(path.join(dir, 'chars.json'), JSON.stringify(characters((await get(urls('inference.yml'), list)).toString('utf8'))));
    }
  }
  if (only !== 'models') {
    const dir = path.join(ROOT, 'engine');
    if (existsSync(path.join(dir, 'llama-server.exe'))) console.log('llama.cpp: already here');
    else if (process.platform !== 'win32' && only !== 'engine') console.log('llama.cpp: left out, this build is for Windows (--only=engine fetches it all the same)');
    else {
      console.log('llama.cpp');
      mkdirSync(dir, { recursive: true });
      const zip = path.join(dir, 'llama.zip');
      writeFileSync(zip, await get([ENGINE.url], ENGINE.sha256));
      execFileSync(process.platform === 'win32' ? 'tar.exe' : 'unzip', process.platform === 'win32' ? ['-xf', zip, '-C', dir] : ['-oq', zip, '-d', dir]);
      rmSync(zip);
    }
  }
}
