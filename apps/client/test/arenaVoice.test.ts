// custom (owner 2026-12-23): Arena 6v6's open mic: the sound's form (world/arena/voiceCodec.ts), the microphone's
// worklet (micWorklet.js) and who is heard (arenaVoice.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ArenaVoice } from '../src/world/arena/arenaVoice';
import type { VoiceDeps } from '../src/world/arena/arenaVoice';
import { VOICE_BYTES, VOICE_FRAME, VoiceEncoder, VoiceGate, decodeVoice } from '../src/world/arena/voiceCodec';

const tone = (at: number, volume = 0.3) => Float32Array.from({ length: VOICE_FRAME }, (_, i) => volume * Math.sin((2 * Math.PI * 440 * (at + i)) / 16_000));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);

describe('the sound', () => {
  it('60 ms are 483 bytes, inside the World\'s 512, and come back as they were spoken', () => {
    const encoder = new VoiceEncoder();
    let error = 0, power = 0;
    for (let frame = 0; frame < 5; frame++) {
      const spoken = tone(frame * VOICE_FRAME);
      const bytes = encoder.encode(spoken);
      expect(bytes.byteLength).toBe(483);
      const heard = decodeVoice(bytes)!;
      expect(heard.length).toBe(VOICE_FRAME);
      if (frame === 0) continue; // the first one finds the step size
      spoken.forEach((v, i) => { error += (v - heard[i]!) ** 2; power += v * v; });
    }
    expect(10 * Math.log10(power / error)).toBeGreaterThan(20);
  });

  it('too loud is cut, not wrapped round; bytes that are no sound are nothing', () => {
    const heard = decodeVoice(new VoiceEncoder().encode(new Float32Array(VOICE_FRAME).fill(4)))!;
    expect(Math.min(...heard)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...heard)).toBeLessThanOrEqual(1);
    expect(decodeVoice(new Uint8Array(10))).toBeNull();
    expect(decodeVoice(new Uint8Array(VOICE_BYTES).fill(255))).not.toBeNull(); // a step size out of range is held in it
  });

  it('silence is not sent: from just before the voice to half a second after it', () => {
    const gate = new VoiceGate();
    const quiet = () => new Float32Array(VOICE_FRAME).fill(0.001);
    expect(gate.push(quiet())).toEqual([]);
    const before = quiet();
    expect(gate.push(before)).toEqual([]);
    const word = tone(0);
    expect(gate.push(word)).toEqual([before, word]);
    let after = 0;
    while (gate.push(quiet()).length > 0) after++;
    expect(after * 60).toBeGreaterThanOrEqual(400);
    expect(after * 60).toBeLessThanOrEqual(600);
    expect(gate.open).toBe(false);
  });
});

describe('the microphone worklet', () => {
  const run = (rate: number) => {
    const sent: Float32Array[] = [];
    let Mic: (new () => { process(inputs: Float32Array[][]): boolean }) | undefined;
    class Base { port = { postMessage: (frame: Float32Array) => void sent.push(frame) }; }
    const code = readFileSync(fileURLToPath(new URL('../src/world/arena/micWorklet.js', import.meta.url)), 'utf8');
    new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', code)(Base, (_: string, c: typeof Mic) => { Mic = c; }, rate);
    const mic = new Mic!();
    for (let at = 0; at < rate; at += 128) {
      expect(mic.process([[Float32Array.from({ length: 128 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * (at + i)) / rate))]])).toBe(true);
    }
    expect(mic.process([[]])).toBe(true); // no input yet
    return sent;
  };
  it.each([48_000, 44_100, 16_000, 8_000])('%i Hz comes out as 16 kHz in 60 ms pieces', (rate) => {
    const sent = run(rate);
    expect(sent.length).toBe(16);
    expect(sent.every((frame) => frame.length === VOICE_FRAME)).toBe(true);
    expect(rms(sent[3]!)).toBeCloseTo(0.5 / Math.SQRT2, 1);
  });
});

function make(open: VoiceDeps['openMic'] | null = null) {
  const sent: Uint8Array[] = [], said: string[] = [], starts: number[] = [];
  let frame: (samples: Float32Array) => void = () => {}, ended = () => {}, stops = 0;
  const context = {
    currentTime: 10, destination: {},
    createBuffer: (_: number, length: number) => ({ length, duration: length / 16_000, copyToChannel: () => {} }),
    createBufferSource: () => ({ buffer: null, connect: () => {}, start: (at: number) => void starts.push(at) }),
  };
  const voice = new ArenaVoice({
    openMic: open ?? ((onFrame, onEnded) => { frame = onFrame; ended = onEnded; return Promise.resolve({ stop: () => void stops++ }); }),
    speaker: () => context as unknown as AudioContext,
    send: (sound) => void sent.push(sound), say: (text) => void said.push(text),
  });
  return { voice, sent, said, starts, context, speak: (s: Float32Array) => frame(s), unplug: () => ended(), stops: () => stops };
}

describe('the open mic', () => {
  it('is off until pressed; open, the voice goes out; pressed again, the microphone is let go', async () => {
    const m = make();
    expect(m.voice.mic).toBe('off');
    const opening = m.voice.toggleMic();
    expect(m.voice.mic).toBe('asking');
    await opening;
    expect(m.voice.mic).toBe('on');
    m.speak(tone(0));
    expect(m.sent.length).toBe(1);
    expect(m.sent[0]!.byteLength).toBe(VOICE_BYTES);
    expect(m.voice.speaking).toBe(true);
    await m.voice.toggleMic();
    expect([m.voice.mic, m.voice.speaking, m.stops()]).toEqual(['off', false, 1]);
    m.speak(tone(0));
    expect(m.sent.length).toBe(1);
  });

  it('the match ends while the browser still asks: the microphone is let go as soon as it opens', async () => {
    let give!: (mic: { stop(): void }) => void, stops = 0;
    const m = make(() => new Promise((resolve) => { give = resolve; }));
    const opening = m.voice.toggleMic();
    m.voice.stop();
    give({ stop: () => void stops++ });
    await opening;
    expect([m.voice.mic, stops]).toEqual(['off', 1]);
  });

  it('a refusal, no microphone and one pulled out each say so', async () => {
    const refuse = (name: string) => make(() => Promise.reject(Object.assign(new Error('x'), { name })));
    const blocked = refuse('NotAllowedError');
    await blocked.voice.toggleMic();
    expect(blocked.voice.mic).toBe('off');
    expect(blocked.said).toEqual(['The microphone is blocked. Allow it for this site in your browser, then press Open mic again.']);
    const none = refuse('NotFoundError');
    await none.voice.toggleMic();
    expect(none.said).toEqual(['No microphone was found.']);
    const pulled = make();
    await pulled.voice.toggleMic();
    pulled.unplug();
    expect([pulled.voice.mic, pulled.said]).toEqual(['off', ['The microphone was disconnected.']]);
  });

  it('a teammate is played piece after piece; a late pile is dropped; a muted one is not heard', () => {
    const m = make();
    const sound = new VoiceEncoder().encode(tone(0));
    m.voice.hear(7, sound);
    m.voice.hear(7, sound);
    expect(m.starts[0]!).toBeGreaterThan(10);
    expect(m.starts[1]! - m.starts[0]!).toBeCloseTo(0.06, 5);
    expect([m.voice.talking(7), m.voice.talking(8)]).toEqual([true, false]);
    for (let i = 0; i < 50; i++) m.voice.hear(7, sound);
    expect(m.starts.at(-1)! - 10).toBeLessThan(0.7);
    m.context.currentTime = 20;
    expect(m.voice.talking(7)).toBe(false);
    const played = m.starts.length;
    m.voice.setMuted(7, true);
    m.voice.hear(7, sound);
    expect([m.starts.length, m.voice.muted(7), m.voice.talking(7)]).toEqual([played, true, false]);
    m.voice.setMuted(7, false);
    m.voice.hear(7, sound);
    expect(m.starts.length).toBe(played + 1);
  });

  it('owner 2026-12-25: a browser that cannot play a piece (Safari before 14.1) drops it without a throw, and tries no more', () => {
    const m = make();
    const sound = new VoiceEncoder().encode(tone(0));
    let tries = 0;
    m.context.createBuffer = () => {
      tries++;
      throw new Error('NotSupportedError');
    };
    expect(() => m.voice.hear(7, sound)).not.toThrow();
    m.voice.hear(7, sound);
    m.voice.hear(8, sound);
    expect([tries, m.starts.length, m.voice.talking(7), m.voice.talking(8)]).toEqual([1, 0, false, false]);
  });
});
