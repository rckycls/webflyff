// custom (owner 2026-12-23): Arena 6v6's open mic: the form its sound travels in. 16 kHz, one channel, 4 bits a sample (IMA
// ADPCM) in pieces of 60 ms: every browser can make and read it in script, a voice is 8 KB a second, and each piece stands
// alone (i16 the first value, u8 the step size's index, then two samples a byte), so a dropped one spoils nothing after it.

export const VOICE_RATE = 16_000;
/** The samples of a piece (60 ms). */
export const VOICE_FRAME = 960;
export const VOICE_BYTES = 3 + VOICE_FRAME / 2;

const STEPS = Int16Array.of(
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190,
  209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499,
  2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350,
  22385, 24623, 27086, 29794, 32767,
);
const NEXT = [-1, -1, -1, -1, 2, 4, 6, 8];
const hold = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** One nibble: the value and the step index it leads to. */
function step(code: number, value: number, index: number): [number, number] {
  const size = STEPS[index]!;
  let change = size >> 3;
  if (code & 4) change += size;
  if (code & 2) change += size >> 1;
  if (code & 1) change += size >> 2;
  return [hold(code & 8 ? value - change : value + change, -32768, 32767), hold(index + NEXT[code & 7]!, 0, 88)];
}

/** Keeps the step size from piece to piece, so that each starts where the last one's loudness was. */
export class VoiceEncoder {
  private index = 0;

  /** `samples`: VOICE_FRAME of them, -1..1 (louder is cut). */
  encode(samples: Float32Array): Uint8Array {
    const out = new Uint8Array(VOICE_BYTES);
    const at = (i: number): number => Math.round(hold(samples[i] ?? 0, -1, 1) * 32767);
    let value = at(0);
    new DataView(out.buffer).setInt16(0, value, true);
    out[2] = this.index;
    for (let i = 0; i < VOICE_FRAME; i++) {
      const size = STEPS[this.index]!;
      let rest = at(i) - value, code = 0;
      if (rest < 0) { code = 8; rest = -rest; }
      if (rest >= size) { code |= 4; rest -= size; }
      if (rest >= size >> 1) { code |= 2; rest -= size >> 1; }
      if (rest >= size >> 2) code |= 1;
      [value, this.index] = step(code, value, this.index);
      out[3 + (i >> 1)]! |= i & 1 ? code << 4 : code;
    }
    return out;
  }
}

/** The piece's samples, or null for bytes that are none. */
export function decodeVoice(bytes: Uint8Array): Float32Array<ArrayBuffer> | null {
  if (bytes.byteLength !== VOICE_BYTES) return null;
  let value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getInt16(0, true);
  let index = Math.min(bytes[2]!, 88);
  const out = new Float32Array(VOICE_FRAME);
  for (let i = 0; i < VOICE_FRAME; i++) {
    const byte = bytes[3 + (i >> 1)]!;
    [value, index] = step(i & 1 ? byte >> 4 : byte & 15, value, index);
    out[i] = value / 32768;
  }
  return out;
}

/** Louder than this is a voice (the browser's noise suppression has quietened the room before). */
const LOUD = 0.01;
/** Pieces still sent after the last loud one (480 ms): the pauses between words. */
const TAIL = 8;

/** An open mic sends while somebody talks: the piece before the first loud one (a word's soft start), and a tail. */
export class VoiceGate {
  private left = 0;
  private before: Float32Array | null = null;

  get open(): boolean {
    return this.left > 0;
  }

  /** The pieces to send now, for the next `samples` heard. */
  push(samples: Float32Array): Float32Array[] {
    let power = 0;
    for (const v of samples) power += v * v;
    const loud = Math.sqrt(power / samples.length) >= LOUD;
    if (!loud && this.left === 0) {
      this.before = samples;
      return [];
    }
    const out = this.before === null ? [samples] : [this.before, samples];
    this.before = null;
    this.left = loud ? TAIL : this.left - 1;
    return out;
  }
}
