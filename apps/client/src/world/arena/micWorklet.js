// custom (owner 2026-12-23): Arena 6v6's open mic, on the browser's audio thread (micInput.ts loads this file as it is, so
// it is plain script): what the microphone hears, brought to 16 kHz (each sample the mean of the ones it stands for) and
// handed over in pieces of 960 (60 ms).
const RATE = 16000;
const FRAME = 960;

class ArenaMic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / RATE; // samples heard for one sent
    this.left = this.ratio;
    this.sum = 0;
    this.frame = new Float32Array(FRAME);
    this.at = 0;
  }

  process(inputs) {
    const heard = inputs[0] && inputs[0][0];
    if (!heard) return true;
    for (let i = 0; i < heard.length; i++) {
      let rest = 1; // of this sample, not yet given to one sent
      while (rest > 1e-9) {
        const part = Math.min(rest, this.left);
        this.sum += heard[i] * part;
        this.left -= part;
        rest -= part;
        if (this.left > 1e-9) continue;
        this.frame[this.at++] = this.sum / this.ratio;
        this.left = this.ratio;
        this.sum = 0;
        if (this.at < FRAME) continue;
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(FRAME);
        this.at = 0;
      }
    }
    return true;
  }
}

registerProcessor('arena-mic', ArenaMic);
