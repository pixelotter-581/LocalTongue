import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { MODELS, ModelStore } from '../src/main/models.js';
import { DEFAULTS, Settings } from '../src/main/settings.js';

const data = Buffer.alloc(3_000_000, 0).map((_, i) => (i * 31) % 251);
const sum = createHash('sha256').update(data).digest('hex');

async function withServer(handler, run) {
  const s = createServer(handler);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lt-'));
  try { await run(`http://127.0.0.1:${s.address().port}`, dir); } finally { s.closeAllConnections(); s.close(); await rm(dir, { recursive: true, force: true }); delete MODELS.test; }
}

const serve = (req, res, { cutAt = Infinity, body = data } = {}) => {
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
  const from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(body.length, Number(m[2]) + 1) : body.length;
  res.writeHead(m ? 206 : 200, { 'content-length': to - from });
  if (to - from > cutAt) { res.write(body.subarray(from, from + cutAt)); setTimeout(() => res.destroy(), 20); } else res.end(body.subarray(from, to));
};

test('the template of the conversation ends where the answer begins', async () => {
  const text = await readFile(new URL(`../src/main/${MODELS.translation.template}`, import.meta.url), 'utf8');
  // Without an else: llama.cpp finds out how an answer begins by comparing the text with and without this last part.
  assert.ok(text.endsWith('{% if add_generation_prompt %}<｜hy_Assistant｜>{% endif %}'));
  assert.ok(text.includes("{% elif message['role'] == 'assistant' %}<｜hy_Assistant｜>{{ message['content'] }}<｜hy_place▁holder▁no▁2｜>"));
});

test('resumes after broken connections and checks the sum', async () => {
  let requests = 0;
  await withServer((q, r) => { requests++; serve(q, r, { cutAt: 1_300_000 }); }, async (url, dir) => {
    MODELS.test = { files: [{ name: 'm.gguf', size: data.length, sha256: sum, urls: [`${url}/a`] }] };
    const store = new ModelStore(dir);
    assert.equal((await store.missing('test')).length, 1);
    await store.download('test');
    assert.equal((await store.missing('test')).length, 0);
    assert.ok(data.equals(await readFile(path.join(dir, 'm.gguf'))));
    assert.ok(requests >= 4, 'one probe and at least three partial downloads');
  });
});

test('goes to the other mirror when one refuses', async () => {
  await withServer((q, r) => { if (q.url === '/bad') { r.writeHead(403); r.end(); } else serve(q, r); }, async (url, dir) => {
    MODELS.test = { files: [{ name: 'm.gguf', size: data.length, sha256: sum, urls: [`${url}/bad`, `${url}/good`] }] };
    await new ModelStore(dir).download('test');
    assert.equal((await stat(path.join(dir, 'm.gguf'))).size, data.length);
  });
});

test('takes the fast way when another one crawls', async () => {
  const seen = { slow: 0, fast: 0 };
  await withServer((q, r) => {
    if (q.url !== '/slow') { seen.fast++; serve(q, r); return; }
    seen.slow++;
    r.writeHead(206, { 'content-length': data.length });
    let at = 0; const drip = setInterval(() => { if (r.destroyed || at >= data.length) { clearInterval(drip); return; } r.write(data.subarray(at, at += 2000)); }, 20);
  }, async (url, dir) => {
    MODELS.test = { files: [{ name: 'm.gguf', size: data.length, sha256: sum, urls: [`${url}/file`] }] };
    const crawl = (u, o) => fetch(u.replace('/file', '/slow'), o), t = performance.now();
    await new ModelStore(dir, [crawl, fetch], { trial: 600 }).download('test');
    assert.ok(performance.now() - t < 5500, 'did not wait for the slow one');
    assert.equal(seen.slow, 1);
  });
});

test('never keeps a damaged file', async () => {
  const wrong = Buffer.from(data); wrong[5] ^= 1;
  await withServer((q, r) => serve(q, r, { body: wrong }), async (url, dir) => {
    MODELS.test = { files: [{ name: 'm.gguf', size: data.length, sha256: sum, urls: [url] }] };
    await assert.rejects(new ModelStore(dir).download('test'), /damaged/);
    await assert.rejects(stat(path.join(dir, 'm.gguf')));
    await assert.rejects(stat(path.join(dir, 'm.gguf.part')));
  });
});

test('tells how much space a model takes and gives it back, unfinished downloads included', async () => {
  await withServer(serve, async (url, dir) => {
    const inside = path.join(dir, 'models'), store = new ModelStore(inside);
    MODELS.test = { files: ['a', 'b'].map((name) => ({ name, size: 5, sha256: '', urls: [] })) };
    assert.equal((await store.onDisk()).test, 0);
    await mkdir(inside);
    await writeFile(path.join(inside, 'a'), '12345');
    await writeFile(path.join(inside, 'b.part'), '123');
    await writeFile(path.join(inside, 'other'), 'stays');
    assert.equal((await store.onDisk()).test, 8);
    await store.remove('test');
    assert.deepEqual(await readdir(inside), ['other']);
    await rm(path.join(inside, 'other'));
    await store.remove('test'); // nothing left: the folder goes as well
    await assert.rejects(stat(inside));
  });
});

test('every model has two mirrors and a checksum', () => {
  for (const m of Object.values(MODELS)) for (const f of m.files) {
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
    assert.equal(f.urls.length, 2);
    assert.ok(f.size > 1e6);
  }
});

test('settings survive damage and refuse nonsense', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'lt-'));
  const file = path.join(dir, 'settings.json');
  const s = new Settings(file);
  s.set({ target: 'zh', textSize: 99, style: 'plate', nonsense: 1, hotkeys: { frame: 'F9' } });
  const again = new Settings(file);
  assert.equal(again.get('target'), 'zh');
  assert.equal(again.get('textSize'), DEFAULTS.textSize);
  assert.equal(again.get('hotkeys').frame, 'F9');
  assert.equal(again.get('hotkeys').hide, DEFAULTS.hotkeys.hide);
  await writeFile(file, '{ broken');
  assert.equal(new Settings(file).get('target'), '');
  await rm(dir, { recursive: true });
});
