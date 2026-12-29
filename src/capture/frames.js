// Runs inside the audio thread: hands over the sound in frames of 512 samples (32 ms at 16 kHz), first the average
// of the channels, then half the difference between left and right.
class Frames extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(1024); this.n = 0; }

  process([input]) {
    const channels = input.length;
    if (!channels) return true;
    for (let i = 0; i < input[0].length; i++) {
      let s = 0;
      for (let c = 0; c < channels; c++) s += input[c][i];
      this.buffer[512 + this.n] = channels > 1 ? (input[0][i] - input[1][i]) / 2 : 0;
      this.buffer[this.n++] = s / channels;
      if (this.n === 512) { this.port.postMessage(this.buffer.buffer, [this.buffer.buffer]); this.buffer = new Float32Array(1024); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('frames', Frames);
