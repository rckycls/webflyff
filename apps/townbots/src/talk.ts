// What the bots say besides their whispered replies (2026-11-24): a shout every 3-5 minutes from one shouter (the
// programs share it: each shouts as often as its share of the shouters allows), never a line said among the last 20,
// and the Vietnamese speakers' small talk in nearby chat every 8-20 minutes when a player is near. The lines are the
// settings' (`talk`), private.
import type { WorldMessage } from '@flyffweb/protocol';

const MIN = 60_000;
/** Lines said lately that are not said again. */
const AVOID_LAST = 20;

/**
 * When one program's next shout is due: every 3-5 minutes (2026-11-24, owner: busier: the settings' `everySeconds`),
 * stretched by 1 / `share` (its part of all shouters).
 */
export class ShoutClock {
  private next: number;

  constructor(private readonly random: () => number, private readonly now: () => number, private readonly share: number,
    private readonly everySeconds: readonly [number, number] = [180, 300]) {
    this.next = this.share > 0 ? now() + this.gap() : Infinity;
  }

  /** Whether a shout is due now (then the next one is planned). */
  due(): boolean {
    const now = this.now();
    if (now < this.next) return false;
    this.next = now + this.gap();
    return true;
  }

  private gap(): number {
    const [min, max] = this.everySeconds;
    return ((min + (max - min) * this.random()) * 1000) / this.share;
  }
}

/** A random line, never one said among its last 20 (with fewer lines, never the last few). */
export class LinePicker {
  private readonly recent: string[] = [];

  constructor(private readonly random: () => number) {}

  pick(lines: readonly string[]): string | undefined {
    if (lines.length === 0) return undefined;
    const avoid = this.recent.slice(-Math.min(AVOID_LAST, lines.length - 1));
    const fresh = avoid.length === 0 ? lines : lines.filter((line) => !avoid.includes(line));
    const line = fresh[Math.min(fresh.length - 1, Math.floor(this.random() * fresh.length))]!;
    this.recent.push(line);
    if (this.recent.length > AVOID_LAST) this.recent.shift();
    return line;
  }
}

/** A Vietnamese speaker's small talk: every 8-20 minutes, when a player is near (else it asks again). */
export class TalkTimer {
  private next: number;

  constructor(private readonly random: () => number, private readonly now: () => number) {
    this.next = now() + this.gap();
  }

  /** Whether its time has come (then `due` asks whether a player is near). */
  ready(): boolean { return this.now() >= this.next; }

  due(playerNear: boolean): boolean {
    const now = this.now();
    if (now < this.next || !playerNear) return false;
    this.next = now + this.gap();
    return true;
  }

  private gap(): number {
    return (8 + 12 * this.random()) * MIN;
  }
}

/** SM_SHOUT15, SM_SHOUT30, SM_SHOUT001 (Source/_Network/CmnHdr.h): a Full Shout's mode. */
const SHOUT_MODES: ReadonlySet<number> = new Set([4, 5, 24]);

/** Whether the bot's Full Shout is on: an SM mode (not a buff), as the server's SMMODE messages give it. */
export class ShoutFullWatch {
  private until = 0;

  constructor(private readonly now: () => number) {}

  onMessage(message: WorldMessage): void {
    if (message.type === 'smMode') {
      if (SHOUT_MODES.has(message.smType)) this.until = this.now() + message.seconds * 1000;
    } else if (message.type === 'smModeAll') {
      // every mode on at once (the login's): a Full Shout not in it is off
      this.until = 0;
      for (const mode of message.modes) if (SHOUT_MODES.has(mode.type)) this.until = Math.max(this.until, this.now() + mode.seconds * 1000);
    }
  }

  on(): boolean { return this.now() < this.until; }
}
