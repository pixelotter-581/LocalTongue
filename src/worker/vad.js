// Silero VAD (MIT): how likely is it that somebody is speaking in these 32 ms?
import { FRAME, RATE } from '../shared/segmenter.js';

const CONTEXT = 64;

export class Vad {
  constructor(ort, session) {
    this.ort = ort;
    this.session = session;
    this.sr = new ort.Tensor('int64', BigInt64Array.from([BigInt(RATE)]), []);
    this.reset();
  }

  static async create(ort, file) {
    return new Vad(ort, await ort.InferenceSession.create(file, { intraOpNumThreads: 1, interOpNumThreads: 1, logSeverityLevel: 3 }));
  }

  /** A second listener with a memory of its own. */
  twin() { return new Vad(this.ort, this.session); }

  reset() {
    this.state = new this.ort.Tensor('float32', new Float32Array(2 * 128), [2, 1, 128]);
    this.context = new Float32Array(CONTEXT);
  }

  async probability(frame) {
    const input = new Float32Array(CONTEXT + FRAME);
    input.set(this.context);
    input.set(frame, CONTEXT);
    this.context = input.slice(-CONTEXT);
    const out = await this.session.run({ input: new this.ort.Tensor('float32', input, [1, CONTEXT + FRAME]), state: this.state, sr: this.sr });
    this.state = out.stateN;
    return out.output.data[0];
  }
}
