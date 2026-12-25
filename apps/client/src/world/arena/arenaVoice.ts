// custom (owner 2026-12-23): Arena 6v6's open mic. The own voice goes to the World as ARENA_VOICE, which passes it to the
// own team in the match and nobody else (no player learns another's address); a teammate's comes back the same way and is
// played here. The mic is off at each match's start and is let go when the match ends.

import { VOICE_RATE, VoiceEncoder, VoiceGate, decodeVoice } from './voiceCodec';
import type { Mic } from './micInput';

export type MicState = 'off' | 'asking' | 'on';

export interface VoiceDeps {
  /** The browser's microphone (micInput.ts `openMic`). */
  openMic(frame: (samples: Float32Array) => void, ended: () => void): Promise<Mic>;
  /** The page's sound output, null while there is none (no tap yet). */
  speaker(): AudioContext | null;
  send(sound: Uint8Array): void;
  /** A line for the player. */
  say(text: string): void;
}

/** A teammate's first piece waits this long, so that the next ones, which come in clumps, are there in time. */
const WAIT_SEC = 0.15;
/** More than this still to play (the network stalled, then gave all at once): the rest is dropped. */
const LATE_SEC = 0.6;

const REFUSED: Record<string, string> = {
  NotAllowedError: 'The microphone is blocked. Allow it for this site in your browser, then press Open mic again.',
  NotFoundError: 'No microphone was found.',
  NotSupportedError: 'This browser cannot open a microphone here.',
};

export class ArenaVoice {
  private state: MicState = 'off';
  private open: Mic | null = null;
  /** Counts the presses and stops: a microphone that opens after a later one is let go. */
  private turn = 0;
  private encoder = new VoiceEncoder();
  private gate = new VoiceGate();
  /** When each teammate's sound so far is over, on the output's clock. */
  private readonly until = new Map<number, number>();
  private readonly mutes = new Set<number>();
  /**
   * custom (owner 2026-12-25): this browser could not play a teammate's piece (Safari before 14.1 has no 16 kHz buffer and
   * no copyToChannel): no more are tried here, or each of the 17 a second would throw again.
   */
  private cannotPlay = false;

  constructor(private readonly deps: VoiceDeps) {}

  get mic(): MicState {
    return this.state;
  }

  /** The own voice goes out now. */
  get speaking(): boolean {
    return this.state === 'on' && this.gate.open;
  }

  async toggleMic(): Promise<void> {
    if (this.state !== 'off') {
      this.stop();
      return;
    }
    const turn = ++this.turn;
    this.state = 'asking';
    try {
      const mic = await this.deps.openMic(
        (samples) => { if (turn === this.turn) this.hearOwn(samples); },
        () => {
          if (turn !== this.turn) return;
          this.stop();
          this.deps.say('The microphone was disconnected.');
        });
      if (turn !== this.turn) {
        mic.stop();
        return;
      }
      this.open = mic;
      this.state = 'on';
    } catch (error) {
      if (turn !== this.turn) return;
      this.state = 'off';
      this.deps.say(REFUSED[(error as Error).name] ?? 'The microphone could not be opened.');
    }
  }

  /** The mic off (a press, the match's end). */
  stop(): void {
    this.turn++;
    this.state = 'off';
    this.open?.stop();
    this.open = null;
    this.encoder = new VoiceEncoder();
    this.gate = new VoiceGate();
  }

  /** A teammate's piece. */
  hear(playerId: number, sound: Uint8Array): void {
    if (this.cannotPlay || this.mutes.has(playerId)) return;
    const speaker = this.deps.speaker();
    const samples = speaker === null ? null : decodeVoice(sound);
    if (speaker === null || samples === null) return;
    const now = speaker.currentTime;
    const before = this.until.get(playerId) ?? 0;
    const at = before > now ? before : now + WAIT_SEC;
    if (at - now > LATE_SEC) return;
    // custom (owner 2026-12-25): a throw here would leave the World's packet handler and take the rest of its bundle with
    // it: the piece is dropped instead, and nobody is marked as talking for it (`until` is written last)
    try {
      const buffer = speaker.createBuffer(1, samples.length, VOICE_RATE);
      buffer.copyToChannel(samples, 0);
      const source = speaker.createBufferSource();
      source.buffer = buffer;
      source.connect(speaker.destination);
      source.start(at);
      this.until.set(playerId, at + buffer.duration);
    } catch {
      this.cannotPlay = true;
    }
  }

  talking(playerId: number): boolean {
    return !this.mutes.has(playerId) && (this.until.get(playerId) ?? 0) > (this.deps.speaker()?.currentTime ?? Infinity);
  }

  muted(playerId: number): boolean {
    return this.mutes.has(playerId);
  }

  setMuted(playerId: number, on: boolean): void {
    if (on) this.mutes.add(playerId);
    else this.mutes.delete(playerId);
  }

  private hearOwn(samples: Float32Array): void {
    for (const piece of this.gate.push(samples)) this.deps.send(this.encoder.encode(piece));
  }
}
