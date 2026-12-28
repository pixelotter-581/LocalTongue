// Runs llama.cpp's own, unchanged llama-server as a background process and talks to it on this
// computer only. One instance translates, a second one (started on demand) listens to voices.
import { spawn, execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { EventEmitter } from 'node:events';
import os from 'node:os';

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer().once('error', reject).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

export class LlamaServer extends EventEmitter {
  /**
   * @param {object} o
   * @param {string} o.exe      path of llama-server.exe
   * @param {string[]} o.args   model and size options
   * @param {string} o.log      file that receives the engine's messages
   * @param {string} o.pidFile  remembers the process, so that a crash leaves nothing behind
   */
  constructor({ exe, args, log, pidFile }) {
    super();
    Object.assign(this, { exe, args, log, pidFile });
    this.key = randomBytes(18).toString('hex');
    this.state = 'stopped';
    this.crashes = [];
  }

  /** Start if necessary; resolves when the model is loaded. One failure is forgiven, a second one is reported. */
  start() {
    this.starting ??= this.#start().catch((e) => { if (e.final) throw e; return this.#start(); }).finally(() => { this.starting = null; });
    return this.starting;
  }

  async #start() {
    if (this.state === 'ready') return;
    await this.#removeLeftover();
    this.port = await freePort();
    this.#set('starting');
    const args = [...this.args, '--host', '127.0.0.1', '--port', String(this.port), '--offline', '--no-ui'];
    // The key goes through the environment, so it does not show in the process list.
    const child = spawn(this.exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LLAMA_API_KEY: this.key } });
    this.child = child;
    const log = createWriteStream(this.log);
    let tail = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { log.write(d); tail = (tail + d).slice(-1500); });
    let refused = null;
    // Not found, or not allowed to run: Windows and virus scanners sometimes refuse unknown programs.
    child.on('error', (e) => { refused = e; log.end(); });
    child.on('exit', (code) => {
      log.end();
      if (this.child !== child) return;
      const worked = this.state === 'ready';
      this.child = null;
      this.#set('stopped');
      if (worked) this.#crashed(code, tail);
    });
    if (child.pid) {
      // The game comes first: the engine takes only processor time that nothing else wants.
      try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not essential */ }
      if (this.pidFile) await writeFile(this.pidFile, String(child.pid)).catch(() => {});
    }
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      if (this.stopped === child) throw Object.assign(new Error('stopped on purpose'), { final: true, quiet: true });
      if (refused) { this.child = null; this.#set('stopped'); throw Object.assign(new Error(`Windows did not start ${this.exe} (${refused.code ?? refused.message}). A virus scanner or Smart App Control may have blocked it.`), { final: true }); }
      if (this.child !== child) throw new Error(`The engine stopped while loading.\n${tail.trim().split('\n').slice(-4).join('\n')}`);
      try {
        const r = await fetch(`http://127.0.0.1:${this.port}/health`, { signal: AbortSignal.timeout(1500) });
        if (r.ok) { this.#set('ready'); return; }
      } catch { /* not listening yet */ }
      await new Promise((r) => setTimeout(r, 120));
    }
    this.stop();
    throw Object.assign(new Error('The engine did not finish loading within three minutes.'), { final: true });
  }

  #set(state) { this.state = state; this.emit('state', state); }

  #crashed(code, tail) {
    const now = Date.now();
    this.crashes = [...this.crashes.filter((t) => now - t < 120_000), now];
    if (this.crashes.length <= 2) setTimeout(() => this.start().catch((e) => { if (!e.quiet) this.emit('failed', e.message); }), 500);
    else this.emit('failed', `The engine stopped several times (code ${code}).\n${tail.trim().split('\n').slice(-3).join('\n')}`);
  }

  /** A previous run that crashed may have left its engine running. Only ever ends our own. */
  async #removeLeftover() {
    if (!this.pidFile || process.platform !== 'win32') return;
    const pid = Number(await readFile(this.pidFile, 'utf8').catch(() => ''));
    if (!pid) return;
    await new Promise((done) => {
      execFile('tasklist', ['/FI', `PID eq ${pid}`, '/FI', 'IMAGENAME eq llama-server.exe', '/NH', '/FO', 'CSV'], { windowsHide: true }, (e, out) => {
        if (!e && out.includes(`"${pid}"`)) { try { process.kill(pid); } catch { /* gone */ } }
        done();
      });
    });
  }

  stop() {
    this.stopped = this.child;
    this.child?.kill();
    this.child = null;
    this.#set('stopped');
  }

  async #post(path, body, { signal, headers } = {}) {
    await this.start();
    const r = await fetch(`http://127.0.0.1:${this.port}${path}`, { method: 'POST', body, signal, headers: { authorization: `Bearer ${this.key}`, ...headers } });
    if (!r.ok) throw new Error(`The engine answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
    return r;
  }

  /**
   * Stream an answer piece by piece. Aborting the signal also stops the calculation.
   * Each slot remembers its own conversation: 0 for dialogue, 1 for single texts.
   */
  async *stream(messages, { signal, slot = 0, ...options } = {}) {
    const body = JSON.stringify({ messages, stream: true, cache_prompt: true, id_slot: slot, ...options });
    const r = await this.#post('/v1/chat/completions', body, { signal, headers: { 'content-type': 'application/json' } });
    const decoder = new TextDecoder();
    let rest = '';
    for await (const chunk of r.body) {
      rest += decoder.decode(chunk, { stream: true });
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        const event = JSON.parse(data);
        if (event.error) throw new Error(event.error.message ?? 'The engine reported an error.');
        const piece = event.choices?.[0]?.delta?.content;
        if (piece) yield piece;
      }
    }
  }

  /** Write down what is said in a WAV recording. */
  async transcribe(wav, { language = '', signal } = {}) {
    const form = new FormData();
    form.append('file', new Blob([wav], { type: 'audio/wav' }), 'line.wav');
    form.append('model', 'local');
    form.append('temperature', '0');
    form.append('response_format', 'json');
    if (language) form.append('language', language);
    const r = await this.#post('/v1/audio/transcriptions', form, { signal });
    return ((await r.json()).text ?? '').trim();
  }
}
