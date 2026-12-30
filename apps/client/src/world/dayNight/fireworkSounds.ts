// custom (owner 2026-12-30, "sound is effect is bad", then "Make sound effects animated or cartoonized"): the New
// Year's fireworks' own sounds. Neuz's firework item sound (`ItemFireshower.wav`), which they had first, was not good
// enough for a sky full of them, and realistic booms and crackles were not wanted either, so the client has six
// cartoon sounds of its own: a pop, a pop with glitter falling after it, a double pop, the glitter alone, a slide
// whistle that ends in a pop, and a fizzing fuse that ends in a big one. They are made by
// tools/fireworks-sound/make.mjs from arithmetic alone (nobody's recording), and they are the client's files, not
// the game package's: they come with the page.
//
// Every bang is one of the six, picked at random, at its own volume (most of them far off, so quiet), a little
// higher or lower, and a little to the left or right, so no two in a row sound the same. `GameAudio.playOwn` says
// whether a sound may play at all (the Sound Effect volume, the first tap, a hidden tab) and how loud.
//
// The files are fetched and decoded when the fireworks start, three minutes before they are first heard. A bang whose
// file is not in yet is dropped, never played late.

/** The id `GameAudio.played.sounds` gets for a bang: no sound of Neuz's has it. */
export const NEW_YEAR_BANG = 900_001;

export const BANG_FILES: readonly string[] = [
  new URL('./sounds/pop.mp3', import.meta.url).href,
  new URL('./sounds/pop-sparkle.mp3', import.meta.url).href,
  new URL('./sounds/double-pop.mp3', import.meta.url).href,
  new URL('./sounds/sparkle.mp3', import.meta.url).href,
  new URL('./sounds/whistle-pop.mp3', import.meta.url).href,
  new URL('./sounds/fizz-pop.mp3', import.meta.url).href,
];

/** Every bang's volume times this: several ring at once, and together they must not drown the game. */
export const BANG_MASTER = 0.6;

export interface Bang {
  /** Which of the files. */
  file: number;
  /** 0.3 (far off) to 1 (near). */
  volume: number;
  /** The speed it plays at, which is its pitch too: 0.88 to 1.12. */
  rate: number;
  /** -0.7 (left) to 0.7 (right). */
  pan: number;
}

/** The next bang, from a `random` that gives 0 to under 1. Most are far off: the volume goes with the pick's square. */
export function nextBang(random: () => number, files = BANG_FILES.length): Bang {
  const far = random();
  return {
    file: Math.min(Math.floor(random() * files), files - 1),
    volume: 0.3 + 0.7 * far * far,
    rate: 0.88 + 0.24 * random(),
    pan: -0.7 + 1.4 * random(),
  };
}

export interface FireworkSoundsDeps {
  files?: readonly string[];
  fetch?(url: string): Promise<ArrayBuffer>;
  report?(error: Error): void;
}

export class FireworkSounds {
  private readonly files: readonly string[];
  private readonly fetch: (url: string) => Promise<ArrayBuffer>;
  private readonly report: (error: Error) => void;
  private readonly buffers: Array<AudioBuffer | null>;
  private readonly ringing = new Set<AudioBufferSourceNode>();
  private asked = false;

  constructor(deps: FireworkSoundsDeps = {}) {
    this.files = deps.files ?? BANG_FILES;
    this.fetch = deps.fetch ?? (async (url) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    this.report = deps.report ?? (() => undefined);
    this.buffers = this.files.map(() => null);
  }

  /** Fetches and decodes the files, once. A file that fails is said once and stays silent. */
  prepare(context: AudioContext): void {
    if (this.asked) return;
    this.asked = true;
    this.files.forEach((url, i) => {
      void this.fetch(url)
        .then((bytes) => context.decodeAudioData(bytes))
        .then((buffer) => { this.buffers[i] = buffer; })
        .catch((error: unknown) => {
          const name = url.slice(url.lastIndexOf('/') + 1);
          this.report(new Error(`fireworks sound ${name}: ${error instanceof Error ? error.message : String(error)}`));
        });
    });
  }

  /** Plays `bang` now at `gain` (the Sound Effect volume) times its own; nothing when its file is not in. */
  play(context: AudioContext, gain: number, bang: Bang): void {
    this.prepare(context);
    const buffer = this.buffers[bang.file] ?? null;
    if (buffer === null) return;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = bang.rate;
    const level = context.createGain();
    level.gain.value = gain * bang.volume * BANG_MASTER;
    source.connect(level);
    // older browsers have no stereo panner: in the middle there
    if (typeof context.createStereoPanner === 'function') {
      const side = context.createStereoPanner();
      side.pan.value = bang.pan;
      level.connect(side);
      side.connect(context.destination);
    } else {
      level.connect(context.destination);
    }
    this.ringing.add(source);
    source.onended = () => {
      this.ringing.delete(source);
      source.disconnect();
    };
    source.start();
  }

  /** Ends the bangs that still ring (leaving the world). */
  stop(): void {
    for (const source of [...this.ringing]) {
      try {
        source.stop();
      } catch {
        // already ended
      }
    }
    this.ringing.clear();
  }
}
