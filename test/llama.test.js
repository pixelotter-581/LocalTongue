import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LlamaServer } from '../src/main/llama.js';

const inFolder = async (run) => { const dir = await mkdtemp(path.join(os.tmpdir(), 'lt-')); try { await run(dir); } finally { await rm(dir, { recursive: true, force: true }); } };

test('says at once when Windows refuses to start the engine', async () => {
  await inFolder(async (dir) => {
    const e = new LlamaServer({ exe: path.join(dir, 'missing.exe'), args: [], log: path.join(dir, 'log') });
    const t = performance.now();
    await assert.rejects(e.start(), /did not start .*missing\.exe \(ENOENT\)/);
    assert.ok(performance.now() - t < 3000);
    assert.equal(e.state, 'stopped');
  });
});

test('tries once more when the engine dies while loading, then reports its last words', { skip: process.platform === 'win32' }, async () => {
  await inFolder(async (dir) => {
    const exe = path.join(dir, 'engine');
    await writeFile(exe, `#!/bin/sh\necho x >> ${dir}/starts\necho "error: no such model" >&2\nexit 1\n`);
    await chmod(exe, 0o755);
    const e = new LlamaServer({ exe, args: [], log: path.join(dir, 'log') });
    await assert.rejects(e.start(), /no such model/);
    assert.equal((await readFile(path.join(dir, 'starts'), 'utf8')).trim().split('\n').length, 2);
  });
});

test('stopping while it loads is not an error worth showing', { skip: process.platform === 'win32' }, async () => {
  await inFolder(async (dir) => {
    const exe = path.join(dir, 'engine');
    await writeFile(exe, '#!/bin/sh\nexec sleep 20\n');
    await chmod(exe, 0o755);
    const e = new LlamaServer({ exe, args: [], log: path.join(dir, 'log') });
    setTimeout(() => e.stop(), 300);
    await assert.rejects(e.start(), (x) => x.quiet === true);
  });
});

/** A stand-in that answers like the engine: loaded at once, and every request takes a while. */
async function standIn(dir) {
  await writeFile(path.join(dir, 'engine.mjs'), `import { createServer } from 'node:http'; import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(path.join(dir, 'starts'))}, 'x');
createServer((q, a) => { if (q.url === '/health') a.end('{}'); else setTimeout(() => a.end('{"text":" Hello. "}'), 700); }).listen(Number(process.argv[process.argv.indexOf('--port') + 1]), '127.0.0.1');`);
  const exe = path.join(dir, 'engine');
  await writeFile(exe, `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'engine.mjs')}" "$@"\n`);
  await chmod(exe, 0o755);
  return { engine: new LlamaServer({ exe, args: [], log: path.join(dir, 'log') }), starts: () => readFile(path.join(dir, 'starts'), 'utf8').then((s) => s.length, () => 0) };
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('on and off again at once leaves nothing running', { skip: process.platform === 'win32' }, async () => {
  await inFolder(async (dir) => {
    const { engine, starts } = await standIn(dir);
    const start = engine.start();
    engine.stop();
    await assert.rejects(start, (x) => x.quiet === true);
    await pause(400);
    assert.equal(await starts(), 0);
    assert.equal(engine.state, 'stopped');
  });
});

test('off and on again at once ends with one engine that works', { skip: process.platform === 'win32' }, async () => {
  await inFolder(async (dir) => {
    const { engine, starts } = await standIn(dir);
    const first = engine.start();
    while (!engine.child) await pause(5); // it is loading
    engine.stop();
    const second = engine.start();
    await assert.rejects(first, (x) => x.quiet === true);
    await second;
    assert.equal(engine.state, 'ready');
    assert.equal(await engine.transcribe(new Uint8Array(4)), 'Hello.');
    const pid = engine.child.pid;
    await engine.start();
    assert.equal(engine.child.pid, pid);
    assert.ok(await starts() <= 2);
    engine.stop();
  });
});

test('a sentence that is cut off by switching off is no fault, a crash is one', { skip: process.platform === 'win32' }, async () => {
  await inFolder(async (dir) => {
    const { engine, starts } = await standIn(dir);
    await engine.start();
    let asked = engine.transcribe(new Uint8Array(4));
    setTimeout(() => engine.stop(), 200);
    await assert.rejects(asked, (x) => x.quiet === true);
    await engine.start();
    asked = (async () => { for await (const _ of engine.stream([])) { /* nothing comes */ } })();
    setTimeout(() => engine.child.kill(), 200);
    await assert.rejects(asked, /stopped in the middle/);
    // After a crash it starts again by itself, but not once it has been switched off.
    const before = await starts();
    engine.stop();
    await pause(900);
    assert.equal(await starts(), before);
  });
});
