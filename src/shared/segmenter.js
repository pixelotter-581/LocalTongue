// Cuts the sound of a game into spoken lines. Input: one speech probability per frame of 32 ms.
export const RATE = 16000;
export const FRAME = 512;
const MS = (FRAME * 1000) / RATE;

export class Segmenter {
  constructor({ on = 0.5, off = 0.35, before = 260, after = 160, minSpeech = 220, maxLength = 12_000 } = {}) {
    Object.assign(this, { on, off, minSpeech });
    this.before = Math.round(before / MS); // frames kept from before the first sound
    this.after = Math.round(after / MS);
    this.maxFrames = Math.round(maxLength / MS);
    this.reset();
  }

  reset() { this.frames = []; this.probs = []; this.talking = false; this.quiet = 0; this.voiced = 0; }

  /** The longer somebody has been talking, the shorter the pause that ends the line. */
  pause(length) {
    const s = (length * MS) / 1000;
    return Math.round((s < 2 ? 560 : s > 8 ? 190 : 560 - ((s - 2) / 6) * 370) / MS);
  }

  /** Feed one frame. Returns { samples, ms, prob } when a line is complete, otherwise null. */
  push(samples, prob) {
    this.frames.push(samples);
    this.probs.push(prob);
    if (!this.talking) {
      if (prob >= this.on) { this.talking = true; this.quiet = 0; this.voiced = 1; }
      else if (this.frames.length > this.before) { this.frames.shift(); this.probs.shift(); }
      return null;
    }
    if (prob >= this.off) { this.quiet = 0; if (prob >= this.on) this.voiced++; } else this.quiet++;
    if (this.quiet >= this.pause(this.frames.length)) return this.#cut(this.frames.length - this.quiet + this.after);
    if (this.frames.length >= this.maxFrames) {
      // Nobody has paused for breath: cut at the weakest moment of the last three seconds.
      const from = this.frames.length - Math.round(3000 / MS);
      let at = from;
      for (let i = from; i < this.frames.length - 4; i++) if (this.probs[i] <= this.probs[at]) at = i;
      return this.#cut(at + 1, true);
    }
    return null;
  }

  #cut(end, goOn = false) {
    const n = Math.min(end, this.frames.length);
    const used = this.frames.slice(0, n), probs = this.probs.slice(0, n);
    const voiced = this.voiced;
    if (goOn) {
      this.frames = this.frames.slice(n); this.probs = this.probs.slice(n);
      this.voiced = this.probs.filter((p) => p >= this.on).length; this.quiet = 0;
    } else {
      this.frames = this.frames.slice(-this.before); this.probs = this.probs.slice(-this.before);
      this.talking = false; this.voiced = 0; this.quiet = 0;
    }
    if (voiced * MS < this.minSpeech) return null;
    const samples = new Float32Array(used.length * FRAME);
    used.forEach((f, i) => samples.set(f, i * FRAME));
    const speech = probs.filter((p) => p >= this.on);
    return { samples, ms: used.length * MS, prob: speech.reduce((a, b) => a + b, 0) / Math.max(1, speech.length) };
  }
}

/** Players turn a game down; the speech detector wants an ordinary level. Follows the loudest recent sound. */
export class Leveller {
  constructor() { this.level = 0.2; }

  raise(frame) {
    let peak = 0;
    for (const v of frame) { const a = Math.abs(v); if (a > peak) peak = a; }
    this.level = Math.max(peak, this.level * 0.995, 0.02); // halves in about four seconds
    const gain = 0.4 / this.level;
    return gain > 1.1 ? frame.map((v) => v * gain) : frame;
  }
}

/** 16-bit mono WAV file. Quiet lines are raised to an ordinary level. */
export function toWav(samples) {
  let peak = 0;
  for (const s of samples) { const a = Math.abs(s); if (a > peak) peak = a; }
  const gain = peak > 0.001 ? Math.min(12, 0.85 / peak) : 1;
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  text(36, 'data'); out.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i] * gain)) * 32767, true);
  return new Uint8Array(out.buffer);
}

/** Speech models invent text when they hear music or noise. These are the signs of it. */
export function inventedSpeech(text, ms) {
  const t = text.trim();
  if (!t || !/\p{L}/u.test(t)) return true;
  if (/(.{1,12}?)\1{4,}/su.test(t.replace(/\s+/g, ' '))) return true;
  const perSecond = [...t].length / Math.max(0.3, ms / 1000);
  if (perSecond > 38) return true;
  return /^[\[(（♪*].*[\])）♪*]$/u.test(t); // [music], (applause)
}

// Sighs, gasps, laughter, humming. What may also mean "yes" is missing here: うん, ええ, ああ, 嗯, 응.
const LETTERS = ['a+h*', 'o+h+', 'u+h+', 'e+h+', 'u+m+', 'h+u*m+', 'm+(?:-?hm+)?', 'hu+h', 'u+h[ -]?hu+h', 'u+gh+', 'a+r*gh+', 'ha+h*', '(?:h[aeiou]h?[ ,-]*){2,}', 'sh+', 'phew', 'a+w+', 'w?h?oa+h*'].join('|');
const SIGNS = ['[はハひヒふフへヘほホ][はハひヒふフへヘほホぁあァアぅうゥウっッー]*', '[あアうウえエおオくクぐグぬヌ][っッー]+', '[んンっッ]+', 'お[おっー]*', 'え(?!え)', 'うーん+', 'う?わ[ぁあー]*っ?', 'きゃ[ぁあー]*っ?',
  '[啊哦噢喔呃唉哎哈呵嘿嘻嘘唔]+', '[아오으윽헉흑음흠]+', '[하허후호히헤]{2,}', '하아+'].join('|');
const SOUNDS = new RegExp(`^(?:(?:${LETTERS})(?:[\\s\\p{P}]+(?:${LETTERS}))*|(?:(?:${SIGNS})[\\s\\p{P}~〜～]*)+)[\\s\\p{P}]*$`, 'iu');

/** Everybody understands a sigh or a laugh. It gets no subtitle. */
export const soundsOnly = (text) => SOUNDS.test(text.trim().replace(/^[\p{P}\s]+/u, ''));

const SCRIPTS = ['Hiragana', 'Katakana', 'Han', 'Hangul', 'Arabic', 'Greek', 'Latin'].map((n) => [n.replace(/^(?:Hira|Kata)gana$/, 'Kana'), new RegExp(`\\p{Script=${n}}`, 'u')]);

/** Out of a groan the speech model likes to make a word in some other language: はい in an English scene. Remembers what was spoken last. */
export class Tongue {
  constructor() { this.last = []; }

  stray(text) {
    const script = SCRIPTS.find(([, r]) => r.test(text))?.[0], short = (text.match(/\p{L}/gu)?.length ?? 0) <= 4;
    // 了解 in a Japanese scene has no kana and still belongs there.
    if (short && this.last.length > 2 && !this.last.some((l) => l === script || (script === 'Han' && l === 'Kana'))) return true;
    if (!short) this.last = [...this.last, script].slice(-6);
    return false;
  }
}

/** How long somebody may take to say a line, in milliseconds, with pauses. */
export function speakingTime(text) {
  const wide = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  return 3000 + wide * 220 + ([...text].length - wide) * 90;
}
