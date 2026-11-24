// What the bots say besides their whispered replies (2026-11-24): a shout every 3-5 minutes from one shouter (the
// programs share it: each shouts as often as its share of the shouters allows), never a line said among the last 20,
// and the Vietnamese speakers' small talk in nearby chat every 8-20 minutes when a player is near. The lines are the
// settings' (`talk`), private.
import type { WorldMessage } from '@flyffweb/protocol';
import type { Lang, LangTalk, TalkPlan } from './settings';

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
    const n = Math.min(AVOID_LAST, lines.length - 1); // slice(-0) would be everything: a one-line list repeats
    const avoid = n > 0 ? this.recent.slice(-n) : [];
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

/** One of a language's lists (2026-11-25); empty for a bot with no language, Vietnamese (its lists are the plan's own) or none given. */
export function langLines(talk: TalkPlan | undefined, lang: Lang | undefined, list: Exclude<keyof LangTalk, 'scripts'>): readonly string[] {
  if (lang === undefined || lang === 'vi') return [];
  return talk?.langs?.[lang]?.[list] ?? [];
}

/** A shout for a bot of `lang`: its language's, else (Vietnamese: its own) today's default, never silent while any list has lines. */
export function shoutLine(talk: TalkPlan, lang: Lang | undefined, shared: LinePicker, vi: LinePicker, own: LinePicker): string | undefined {
  if (lang === 'vi' && talk.viShouts.length > 0) return vi.pick(talk.viShouts);
  const mine = langLines(talk, lang, 'shouts');
  if (mine.length > 0) return own.pick(mine);
  return shared.pick(talk.shouts);
}

/** The whisper replies of a bot of `lang`: its language's, else the default list. */
export function repliesFor(defaults: readonly string[], talk: TalkPlan | undefined, lang: Lang | undefined): readonly string[] {
  const mine = langLines(talk, lang, 'replies');
  return mine.length > 0 ? mine : defaults;
}

/** `RANK_CAPTAIN` 3, `RANK_BOSS` 4, `RANK_MIDBOSS` 5, `RANK_SUPER` 7 (Resource/defineAttribute.h): a kill worth a line. */
export function isBigRank(rank: number): boolean {
  return rank === 3 || rank === 4 || rank === 5 || rank === 7;
}

/** A line in nearby chat on the bot's own death or a captain/boss kill, from its language's lists; one a minute at most. */
export class Reactor {
  private next = 0;
  private readonly picker: LinePicker;

  constructor(random: () => number, private readonly now: () => number, private readonly say: (line: string) => void) {
    this.picker = new LinePicker(random);
  }

  react(kind: 'death' | 'kill', talk: TalkPlan | undefined, lang: Lang | undefined): void {
    const lines = langLines(talk, lang, kind === 'death' ? 'deaths' : 'kills');
    const now = this.now();
    if (lines.length === 0 || now < this.next) return;
    const line = this.picker.pick(lines);
    if (line === undefined) return;
    this.next = now + MIN;
    this.say(line);
  }
}
