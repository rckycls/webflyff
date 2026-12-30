// custom (owner 2026-12-30, "sound is effect is bad"): the New Year's fireworks' own sounds (world/dayNight/fireworkSounds.ts).
import { describe, expect, it } from 'vitest';
import { BANG_FILES, BANG_MASTER, FireworkSounds, nextBang } from '../src/world/dayNight/fireworkSounds';

class Param { value = 1; }
class Node {
  connected: unknown[] = [];
  connect(to: unknown) { this.connected.push(to); return to; }
  disconnect() { this.connected = []; }
}
class Source extends Node {
  buffer: unknown = null;
  playbackRate = new Param();
  onended: (() => void) | null = null;
  started = false;
  stopped = false;
  start() { this.started = true; }
  stop() { this.stopped = true; this.onended?.(); }
}
class FakeContext {
  destination = new Node();
  sources: Source[] = [];
  gains: Array<Node & { gain: Param }> = [];
  pans: Array<Node & { pan: Param }> = [];
  decoded = 0;
  createBufferSource() { const s = new Source(); this.sources.push(s); return s; }
  createGain() { const g = Object.assign(new Node(), { gain: new Param() }); this.gains.push(g); return g; }
  createStereoPanner() { const p = Object.assign(new Node(), { pan: new Param() }); this.pans.push(p); return p; }
  async decodeAudioData(bytes: ArrayBuffer) { this.decoded++; return { bytes }; }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const FILES = ['a.mp3', 'b.mp3', 'c.mp3'];

function setup(fail: string | null = null) {
  const context = new FakeContext();
  const fetched: string[] = [];
  const errors: string[] = [];
  const sounds = new FireworkSounds({
    files: FILES,
    fetch: async (url) => {
      fetched.push(url);
      if (url === fail) throw new Error('HTTP 404');
      return new ArrayBuffer(8);
    },
    report: (error) => errors.push(error.message),
  });
  return { context, audio: context as unknown as AudioContext, fetched, errors, sounds };
}

describe('the fireworks\' sound files', () => {
  // owner 2026-12-30: "Make sound effects animated or cartoonized"
  it('six of the client\'s own, cartoon ones: pops, sparkles, a slide whistle and a fizz', () => {
    expect(BANG_FILES).toHaveLength(6);
    for (const name of ['pop', 'pop-sparkle', 'double-pop', 'sparkle', 'whistle-pop', 'fizz-pop']) {
      expect(BANG_FILES.some((url) => url.endsWith(`/${name}.mp3`)), name).toBe(true);
    }
    expect(BANG_FILES.some((url) => url.includes('boom'))).toBe(false); // the realistic booms are gone
  });
});

describe('nextBang', () => {
  it('any of the files, a volume, a pitch and a side, each within its range', () => {
    const low = nextBang(() => 0), high = nextBang(() => 0.999999);
    expect(low).toEqual({ file: 0, volume: 0.3, rate: 0.88, pan: -0.7 });
    expect(high.file).toBe(BANG_FILES.length - 1);
    expect(high.volume).toBeCloseTo(1, 4);
    expect(high.rate).toBeCloseTo(1.12, 4);
    expect(high.pan).toBeCloseTo(0.7, 4);
  });

  it('most of them are far off: half of them under half volume', () => {
    expect(nextBang(() => 0.5).volume).toBeLessThan(0.5);
  });
});

describe('FireworkSounds', () => {
  it('prepare fetches and decodes every file once', async () => {
    const { audio, context, fetched, sounds } = setup();

    sounds.prepare(audio);
    sounds.prepare(audio);
    await settle();

    expect(fetched).toEqual(FILES);
    expect(context.decoded).toBe(3);
  });

  it('a bang plays its file at its volume, pitch and side', async () => {
    const { audio, context, sounds } = setup();
    sounds.prepare(audio);
    await settle();

    sounds.play(audio, 0.5, { file: 1, volume: 0.8, rate: 1.1, pan: -0.4 });

    expect(context.sources).toHaveLength(1);
    const source = context.sources[0]!;
    expect(source.started).toBe(true);
    expect(source.buffer).not.toBeNull();
    expect(source.playbackRate.value).toBe(1.1);
    expect(context.gains[0]!.gain.value).toBeCloseTo(0.5 * 0.8 * BANG_MASTER, 6);
    expect(context.pans[0]!.pan.value).toBe(-0.4);
    // the source through the volume and the side to the speakers
    expect(source.connected).toEqual([context.gains[0]]);
    expect(context.gains[0]!.connected).toEqual([context.pans[0]]);
    expect(context.pans[0]!.connected).toEqual([context.destination]);
  });

  it('a bang before its file is in is dropped, never played late; the files are asked for then', async () => {
    const { audio, context, fetched, sounds } = setup();

    sounds.play(audio, 1, { file: 0, volume: 1, rate: 1, pan: 0 });
    expect(context.sources).toHaveLength(0);
    expect(fetched).toEqual(FILES);
    await settle();
    expect(context.sources).toHaveLength(0);

    sounds.play(audio, 1, { file: 0, volume: 1, rate: 1, pan: 0 });
    expect(context.sources).toHaveLength(1);
  });

  it('a file that fails is said once, and the others still play', async () => {
    const { audio, context, errors, sounds } = setup('b.mp3');
    sounds.prepare(audio);
    await settle();

    sounds.play(audio, 1, { file: 1, volume: 1, rate: 1, pan: 0 });
    sounds.play(audio, 1, { file: 1, volume: 1, rate: 1, pan: 0 });
    sounds.play(audio, 1, { file: 2, volume: 1, rate: 1, pan: 0 });

    expect(errors).toEqual(['fireworks sound b.mp3: HTTP 404']);
    expect(context.sources).toHaveLength(1);
  });

  it('a browser without a stereo panner plays it in the middle', async () => {
    const { audio, context, sounds } = setup();
    (context as unknown as { createStereoPanner: undefined }).createStereoPanner = undefined;
    sounds.prepare(audio);
    await settle();

    sounds.play(audio, 1, { file: 0, volume: 1, rate: 1, pan: 0.6 });

    expect(context.sources[0]!.started).toBe(true);
    expect(context.gains[0]!.connected).toEqual([context.destination]);
  });

  it('stop ends the ones that still ring', async () => {
    const { audio, context, sounds } = setup();
    sounds.prepare(audio);
    await settle();
    sounds.play(audio, 1, { file: 0, volume: 1, rate: 1, pan: 0 });
    sounds.play(audio, 1, { file: 2, volume: 1, rate: 1, pan: 0 });

    sounds.stop();

    expect(context.sources.map((s) => s.stopped)).toEqual([true, true]);
  });
});
