// Builds the folder and the zip that players download.
//   node scripts/pack.mjs [--electron=FOLDER] [--llama=FOLDER] [--out=dist] [--zip=no]
// Without folders it takes what `npm install` and `npm run setup` have fetched.
//
// electron.exe and llama-server.exe go in exactly as their projects published them; only the file name of
// electron.exe changes. That is deliberate: Windows' Smart App Control lets unsigned programs run when it
// knows the file, and patching even the icon would turn a well-known file into an unknown one.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const opt = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)));
opt.electron ??= path.dirname((await import('electron')).default); // downloads the program file if it is not here yet
opt.llama ??= path.join(ROOT, 'engine');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const name = `LocalTongue-${pkg.version}-win-x64`;
const out = path.resolve(opt.out ?? path.join(ROOT, 'dist'));
const dir = path.join(out, name), app = path.join(dir, 'resources', 'app');

rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

// 1. The official Electron build, without the languages of its own that the program never shows.
cpSync(opt.electron, dir, { recursive: true });
renameSync(path.join(dir, 'electron.exe'), path.join(dir, 'LocalTongue.exe'));
rmSync(path.join(dir, 'resources', 'default_app.asar'), { force: true });
const keep = new Set(['en-US.pak', 'zh-CN.pak', 'zh-TW.pak']);
for (const f of readdirSync(path.join(dir, 'locales'))) if (!keep.has(f)) rmSync(path.join(dir, 'locales', f));
renameSync(path.join(dir, 'LICENSE'), path.join(dir, 'LICENSE.electron.txt'));
for (const f of ['dxcompiler.dll', 'dxil.dll']) rmSync(path.join(dir, f), { force: true }); // only for WebGPU, which the program does not use

// 2. The program itself: plain, readable JavaScript.
for (const f of ['package.json', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'licenses', 'src', 'assets', 'models']) if (existsSync(path.join(ROOT, f))) cpSync(path.join(ROOT, f), path.join(app, f), { recursive: true });
for (const m of ['onnxruntime-common', 'onnxruntime-node']) {
  const from = path.join(ROOT, 'node_modules', m), to = path.join(app, 'node_modules', m);
  mkdirSync(to, { recursive: true });
  for (const f of ['package.json', 'dist']) cpSync(path.join(from, f), path.join(to, f), { recursive: true, filter: (p) => !/\.(map|d\.ts)$/.test(p) });
}
const native = 'node_modules/onnxruntime-node/bin/napi-v6/win32/x64';
// Processor only: the graphics libraries (DirectML, dxcompiler) are not needed.
for (const f of ['onnxruntime.dll', 'onnxruntime_binding.node']) cpSync(path.join(ROOT, native, f), path.join(app, native, f), { recursive: true });

// 3. llama.cpp: the server, its libraries and one computing library per processor generation.
mkdirSync(path.join(app, 'engine'), { recursive: true });
const wanted = /^(llama-server\.exe|llama-server-impl\.dll|llama-common\.dll|llama\.dll|mtmd\.dll|ggml\.dll|ggml-base\.dll|ggml-cpu-.*\.dll|libomp\.dll|LICENSE.*)$/i;
for (const f of readdirSync(opt.llama)) if (wanted.test(f)) cpSync(path.join(opt.llama, f), path.join(app, 'engine', f));

for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'licenses', 'README.md', 'README.zh-CN.md', 'docs']) if (existsSync(path.join(ROOT, f))) cpSync(path.join(ROOT, f), path.join(dir, f === 'LICENSE' ? 'LICENSE.txt' : f), { recursive: true });

const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const same = (a, b) => { if (sha(a) !== sha(b)) throw new Error(`${b} is not the original file`); };
same(path.join(opt.electron, 'electron.exe'), path.join(dir, 'LocalTongue.exe'));
same(path.join(opt.llama, 'llama-server.exe'), path.join(app, 'engine', 'llama-server.exe'));

const size = (p) => (statSync(p).isDirectory() ? readdirSync(p).reduce((n, f) => n + size(path.join(p, f)), 0) : statSync(p).size);
console.log(`${name}: ${(size(dir) / 1e6).toFixed(0)} MB unpacked`);
if (opt.zip !== 'no') {
  const zip = path.join(out, `${name}.zip`);
  rmSync(zip, { force: true });
  if (process.platform === 'win32') execFileSync('tar.exe', ['-a', '-cf', zip, '-C', out, name], { stdio: 'inherit' });
  else execFileSync('python3', ['-I', '-c', 'import shutil,sys; shutil.make_archive(sys.argv[1][:-4],"zip",sys.argv[2],sys.argv[3])', zip, out, name], { stdio: 'inherit' });
  writeFileSync(`${zip}.sha256`, `${sha(zip)}  ${name}.zip\n`);
  console.log(`${path.basename(zip)}: ${(statSync(zip).size / 1e6).toFixed(0)} MB, SHA-256 ${sha(zip)}`);
}
