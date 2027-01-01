// The models the program needs and how they get here: from the publishers' own pages, whichever of the
// two mirrors is quicker, resumable, and checked against the publisher's checksum before use.
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, rmdir, stat } from 'node:fs/promises';
import path from 'node:path';

const mirrors = (scope, repo, file) => [
  `https://huggingface.co/${repo}/resolve/main/${file}`,
  `https://modelscope.cn/models/${scope}/resolve/master/${file}`,
];

export const MODELS = {
  translation: {
    label: 'Tencent Hy-MT3 1.8B', licence: 'Apache-2.0', page: 'https://huggingface.co/tencent/Hy-MT3-1.8B',
    // The model's own template closes the conversation with a sign of its own when no new answer is to be begun. llama.cpp then garbles an answer that begins with the speaker's name, and reads the line before once more every time. This one leaves that sign out.
    template: 'hy-mt3.jinja',
    files: [{
      name: 'Hy-MT3-1.8B-Q4_K_M.gguf', size: 1348432160, sha256: 'bae6e591103654ff43ef0de7d1492f6e6df1f955505f6bb2cc52e86fc399a942',
      urls: mirrors('Tencent-Hunyuan/Hy-MT3-1.8B-GGUF', 'tencent/Hy-MT3-1.8B-GGUF', 'Hy-MT3-1.8B-Q4_K_M.gguf'),
    }],
  },
  voices: {
    label: 'Cohere Transcribe 2 Nano', licence: 'Apache-2.0', page: 'https://huggingface.co/ggml-org/cohere-transcribe-2.0-nano-GGUF',
    files: [
      ['cohere-transcribe-2.0-nano-Q4_K_M.gguf', 54379904, '06cc8df4a3f2d942a55f90120b2091003933d8d79f5a5daa4e1b77edc3691161'],
      ['mmproj-cohere-transcribe-2.0-nano-Q8_0.gguf', 383457888, '8d63b09ac86cea21f190e35a3e7dabd0a1357499590fa9c7984c6e72c51ef90c'],
    ].map(([name, size, sha256]) => ({ name, size, sha256, urls: mirrors('ggml-org/cohere-transcribe-2.0-nano-GGUF', 'ggml-org/cohere-transcribe-2.0-nano-GGUF', name) })),
  },
};

export class ModelStore {
  /**
   * @param {string} dir
   * @param {(typeof fetch)[]} routes  ways to the internet: through the system's proxy, and directly
   * @param {number} trial  ms that each combination of mirror and route is measured for
   */
  constructor(dir, routes = [fetch], { trial = 4000 } = {}) { Object.assign(this, { dir, routes, trial }); }

  path(file) { return path.join(this.dir, file.name); }

  /** Complete files have their final name; unfinished ones end in .part. */
  async missing(id) {
    const out = [];
    for (const f of MODELS[id].files) {
      const s = await stat(this.path(f)).catch(() => null);
      if (s?.size !== f.size) out.push(f);
    }
    return out;
  }

  /** How many bytes each model takes up, unfinished downloads included. */
  async onDisk() {
    const size = async (file) => (await stat(file).catch(() => null))?.size ?? 0;
    const all = Object.entries(MODELS).map(async ([id, m]) => [id, (await Promise.all(m.files.flatMap((f) => [size(this.path(f)), size(`${this.path(f)}.part`)]))).reduce((a, b) => a + b)]);
    return Object.fromEntries(await Promise.all(all));
  }

  /** Gives the space back. A program that has just ended may still hold the file for a moment, so it is tried a few times. */
  async remove(id) {
    for (const f of MODELS[id].files) for (const file of [this.path(f), `${this.path(f)}.part`]) await rm(file, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
    await rmdir(this.dir).catch(() => { /* another model is still in there */ });
  }

  /** Fetch what is missing. onProgress({ done, total, speed, file }) about four times a second. */
  async download(id, { signal, onProgress } = {}) {
    await mkdir(this.dir, { recursive: true });
    const files = await this.missing(id);
    const total = files.reduce((n, f) => n + f.size, 0);
    let before = 0;
    for (const f of files) {
      await this.#file(f, { signal, onProgress: (done, speed) => onProgress?.({ done: before + done, total, speed, file: f.name }) });
      before += f.size;
    }
  }

  /**
   * Which way is the fastest? Every mirror is tried over every route at the same time, for a few seconds:
   * a proxy that is needed for one site can be a hundred times slower for the other.
   */
  async #rank(urls, signal) {
    const all = urls.flatMap((url) => this.routes.map((fetch) => ({ url, fetch, speed: 0 })));
    const end = new AbortController();
    const clear = () => { const [a] = [...all].sort((p, q) => q.speed - p.speed); if (a.speed > 6e6) end.abort(); };
    await Promise.all(all.map(async (way) => {
      const t = performance.now(), stop = AbortSignal.any([end.signal, AbortSignal.timeout(this.trial + 4000), ...(signal ? [signal] : [])]);
      try {
        const r = await way.fetch(way.url, { headers: { range: 'bytes=0-33554431' }, signal: stop });
        if (!r.ok) return;
        let n = 0;
        for await (const chunk of r.body) {
          n += chunk.length;
          const s = (performance.now() - t) / 1000;
          way.speed = n / Math.max(0.05, s);
          if (n > 3e6 || s * 1000 > this.trial) clear();
          if (s * 1000 > this.trial) break;
        }
      } catch { /* this way is closed, or another one has already won */ }
    }));
    signal?.throwIfAborted();
    return all.sort((a, b) => b.speed - a.speed);
  }

  async #file(file, { signal, onProgress }) {
    const target = this.path(file), part = `${target}.part`;
    let ways = await this.#rank(file.urls, signal), ranked = performance.now();
    let have = (await stat(part).catch(() => null))?.size ?? 0;
    if (have > file.size) { await rm(part); have = 0; }
    let failures = 0;
    while (have < file.size) {
      signal?.throwIfAborted();
      const way = ways[failures % ways.length];
      const stall = new AbortController();
      let timer = setTimeout(() => stall.abort(), 20_000);
      const start = have;
      let again = false;
      try {
        const r = await way.fetch(way.url, { headers: have ? { range: `bytes=${have}-` } : {}, signal: AbortSignal.any([stall.signal, ...(signal ? [signal] : [])]) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        if (have && r.status !== 206) have = 0; // this mirror cannot resume: start again
        const out = createWriteStream(part, { flags: have ? 'a' : 'w' });
        let shown = 0, speed = 0, t0 = performance.now(), n0 = have;
        try {
          for await (const chunk of r.body) {
            clearTimeout(timer);
            timer = setTimeout(() => stall.abort(), 20_000);
            if (!out.write(chunk)) await once(out, 'drain');
            have += chunk.length;
            const now = performance.now();
            if (now - shown > 250) {
              if (now - t0 > 1000) { speed = speed * 0.5 + ((have - n0) * 500) / (now - t0); t0 = now; n0 = have; }
              // Much slower than when it was measured? Then look for a better way once a minute.
              if (now - ranked > 60_000 && speed < 1.5e6 && file.size - have > 2e7) { again = true; stall.abort(); }
              onProgress(have, speed);
              shown = now;
            }
          }
        } finally { await new Promise((ok) => out.end(ok)); }
      } catch (e) {
        if (signal?.aborted) throw e;
        if (e?.code === 'ENOSPC') throw new Error('The disk is full.');
      } finally { clearTimeout(timer); }
      if (again) { ways = await this.#rank(file.urls, signal); ranked = performance.now(); failures = 0; continue; }
      if (have < file.size) {
        if (have === start && ++failures >= 8) throw new Error('No connection to the download pages. The download continues where it stopped when you try again.');
        await new Promise((r) => setTimeout(r, 700));
      }
    }
    onProgress(file.size, 0);
    if (await sha256(part) !== file.sha256) { await rm(part); throw new Error(`${file.name} arrived damaged and was deleted. Please try again.`); }
    await rename(part, target);
  }
}

export function sha256(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file, { highWaterMark: 1 << 22 }).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

