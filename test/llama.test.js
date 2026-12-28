import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
    const { readFile } = await import('node:fs/promises');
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
