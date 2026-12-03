/**
 * custom (owner 2026-12-03, two-accounts-sync: "dual account feeling like its not very much synced ... the main account
 * is advance and the other is delayed"): the game keeps its pace while its page is hidden (a tab behind another, a
 * minimised window, a window covered whole), as a second Neuz keeps its pace behind the first one.
 *
 * A hidden page's rules steps already run from a worker (`SimulationClock`), and its packets are read as they come. But
 * Chrome lowers the priority of a hidden page, and while the computer is busy (the other account's page drawing, the
 * servers' VM) that page waits for the processor. Measured on the owner's laptop (Ryzen 7 5700U), a hidden tab behind a
 * busy one: at half the processor's load its packets came 0.05 s late on average and up to 0.8 s; at full load 2 to 26 s
 * late, its steps stalling up to 26 s (past a second the rest is dropped, `MAX_STEPS_PER_FRAME`, so its character falls
 * behind the server's copy). A visible window beside the busy one at full load: 1 to 7 ms on average, at most 0.2 s. A
 * page playing sound keeps its priority and its timers: the same hidden tab with this tone at full load got its packets
 * 2 to 8 ms late on average, at most 0.09 s, its steps at most 0.16 s apart.
 *
 * So while the page is hidden this plays a tone that the browser counts as sound and a player cannot hear: 30 Hz at
 * 0.002 of full scale (about -57 dBFS; Chrome counts a page audible from about -72 dBFS, and an ear needs some 60 dB SPL
 * at 30 Hz). It has its own audio context, so it plays whatever the game's sound settings (the second account is often
 * muted); the game's own sound still stops while hidden (`GameAudio`). It stops (its context suspended) as soon as the
 * page is seen again. The tab shows the browser's speaker mark while hidden. Computers only (not where the pointer is a
 * finger): a phone's browser stops a hidden page whatever plays, and its battery matters more.
 *
 * A browser that refuses (no Web Audio, no gesture yet: the context stays suspended) changes nothing.
 */

/** The tone: 30 Hz at 0.002 of full scale. */
export const AWAKE_HZ = 30;
export const AWAKE_GAIN = 0.002;

interface AudioParamLike { value: number }
interface AudioNodeLike { connect(next: AudioNodeLike): unknown }
interface OscillatorLike extends AudioNodeLike { frequency: AudioParamLike; start(): void }
interface GainLike extends AudioNodeLike { gain: AudioParamLike }

/** What this needs of an `AudioContext`. */
export interface AwakeContext {
  readonly state: string;
  readonly destination: AudioNodeLike;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

type DocLike = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

export class BackgroundAwake {
  private context: AwakeContext | null = null;
  /** The context could not be made (no Web Audio): nothing is tried again. */
  private broken = false;
  private disposed = false;
  private readonly onVisibility = (): void => this.sync();

  constructor(private readonly doc: DocLike, private readonly makeContext: () => AwakeContext) {
    doc.addEventListener('visibilitychange', this.onVisibility);
    this.sync();
  }

  /** The page's own: none where the pointer is a finger (`(pointer: coarse)`), or in a browser without Web Audio. */
  static forPage(doc: Document): BackgroundAwake | null {
    const view = doc.defaultView;
    if (view === null || view.matchMedia?.('(pointer: coarse)').matches === true) return null;
    const Context = (view as unknown as { AudioContext?: new () => AwakeContext }).AudioContext;
    if (Context === undefined) return null;
    return new BackgroundAwake(doc, () => new Context());
  }

  /** What the tone does now, for the test hooks: never made, playing, or stopped. */
  get state(): 'off' | 'running' | 'suspended' {
    if (this.context === null) return 'off';
    return this.context.state === 'running' ? 'running' : 'suspended';
  }

  /** Stops the tone for good and lets its context go (the screen ends). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.doc.removeEventListener('visibilitychange', this.onVisibility);
    const context = this.context;
    this.context = null;
    context?.close().catch(() => {});
  }

  private sync(): void {
    if (this.disposed) return;
    if (this.doc.visibilityState === 'hidden') this.play();
    else this.context?.suspend().catch(() => {});
  }

  private play(): void {
    if (this.broken) return;
    if (this.context === null) {
      try {
        const context = this.makeContext();
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.frequency.value = AWAKE_HZ;
        gain.gain.value = AWAKE_GAIN;
        tone.connect(gain);
        gain.connect(context.destination);
        tone.start();
        this.context = context;
      } catch {
        this.broken = true;
        return;
      }
    }
    this.context.resume().catch(() => {});
  }
}
