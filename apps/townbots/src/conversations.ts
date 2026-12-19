import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance } from './roles/types';
import type { Lang, Script } from './settings';

/** Scripted conversations between 2-3 bots of one language (design 6.7). */

const GROUP_M = 15;
const PLAYER_M = 30;
const AVOID_LAST = 20;
/** A bot waits this long after a talk before it starts another (s), when the settings give none (`scriptWaitSeconds`). */
const WAIT_SECONDS: readonly [number, number] = [600, 1200];
/** The chance that a ready group starts on one tick (the program ticks every 2 s or so). */
const START_CHANCE = 0.3;
const GAP_MIN_MS = 2000;
const GAP_LENGTH_MS = 4000;
const GAP_JITTER_MS = 2000;
const GAP_FULL_LENGTH = 60;

/** One bot as the book sees it. `busy` is fighting or upgrading, dead, or not in the game (a vendor at its open shop chats). */
export interface Talker {
  name: string;
  lang?: Lang;
  worldId: number;
  pos: Vec3 | undefined;
  busy: boolean;
  realPlayerWithin(m: number): boolean;
  say(line: string): void;
}

interface Running { speakers: Talker[]; world: number; script: Script; next: number; nextAt: number; key: string }

/** What a group of speakers last played (the last 20 scripts); the wait after a talk (10-20 min unless set) is per bot (`readyAt`). */
interface Group { recent: Script[] }

export class ConversationBook {
  private readonly running: Running[] = [];
  private readonly groups = new Map<string, Group>();
  /** When a bot may start a script again (ms), by name: a changed group does not shorten its wait. */
  private readonly readyAt = new Map<string, number>();

  constructor(
    private readonly scripts: Readonly<Partial<Record<Lang, Script[]>>>,
    private readonly random: () => number,
    private readonly now: () => number,
    private readonly startChance: number = START_CHANCE,
    /** 2026-12-02 (owner: more talk between the bots close by): the wait after a talk, from and to (s). */
    private readonly waitSeconds: readonly [number, number] = WAIT_SECONDS,
    /** 2026-12-20 (owner: reduce the bot scripts by 90%): the share of the talks that are played (`talkShare`). */
    private readonly talkShare: number = 1,
  ) {}

  /** How many scripts are running. */
  active(): number { return this.running.length; }

  tick(bots: readonly Talker[]): void {
    const now = this.now();
    const byName = new Map(bots.map((b) => [b.name, b]));
    for (let i = this.running.length - 1; i >= 0; i--) {
      const run = this.running[i]!;
      if (!this.stillOn(run, byName)) { this.running.splice(i, 1); continue; }
      if (now < run.nextAt) continue;
      const line = run.script.lines[run.next]!;
      this.sayLine(run, line);
      run.next++;
      if (run.next >= run.script.lines.length) this.running.splice(i, 1);
      else run.nextAt = now + this.gap(run.script.lines[run.next]!.text);
    }
    const inScript = new Set(this.running.flatMap((r) => r.speakers.map((s) => s.name)));
    const free = bots.filter((b) => !b.busy && b.lang !== undefined && b.pos !== undefined && !inScript.has(b.name));
    for (const seed of free) {
      if (inScript.has(seed.name)) continue;
      const scripts = this.scripts[seed.lang!];
      if (scripts === undefined || scripts.length === 0) continue;
      const cluster = this.cluster(seed, free, inScript).filter((b) => now >= (this.readyAt.get(b.name) ?? 0));
      if (cluster.length < 2 || !cluster.some((b) => b.realPlayerWithin(PLAYER_M))) continue;
      const started = this.start(cluster, scripts, now);
      if (started) for (const s of started.speakers) inScript.add(s.name);
    }
  }

  private stillOn(run: Running, byName: Map<string, Talker>): boolean {
    return run.speakers.every((s) => {
      const now = byName.get(s.name);
      return now !== undefined && !now.busy && now.worldId === run.world && now.pos !== undefined;
    });
  }

  private sayLine(run: Running, line: { who: 0 | 1 | 2; text: string }): void {
    run.speakers[line.who]?.say(line.text);
  }

  /** The seed and up to two same-language bots in its world within 15 m of it and of each other. */
  private cluster(seed: Talker, free: readonly Talker[], inScript: Set<string>): Talker[] {
    const group = [seed];
    for (const b of free) {
      if (b === seed || b.lang !== seed.lang || b.worldId !== seed.worldId || inScript.has(b.name)) continue;
      if (group.every((g) => groundDistance(g.pos as Vec3, b.pos as Vec3) <= GROUP_M)) group.push(b);
      if (group.length === 3) break;
    }
    return group;
  }

  private start(cluster: Talker[], scripts: Script[], now: number): Running | undefined {
    // 3 bots may play a 2-speaker script (the first two); a 2-bot group never plays a 3-speaker one
    const pool = scripts.filter((s) => s.speakers <= cluster.length && s.lines.length > 0);
    if (pool.length === 0) return undefined;
    const three = pool.filter((s) => s.speakers === cluster.length);
    const eligible = three.length > 0 ? three : pool;
    const size = eligible[0]!.speakers;
    const speakers = cluster.slice(0, size);
    const key = speakers.map((s) => s.name).sort().join('\n');
    const group = this.groups.get(key) ?? { recent: [] };
    if (this.random() >= this.startChance) return undefined;
    const sized = eligible.filter((s) => s.speakers === size);
    const n = Math.min(AVOID_LAST, sized.length - 1);
    const avoid = n > 0 ? group.recent.slice(-n) : [];
    const fresh = avoid.length === 0 ? sized : sized.filter((s) => !avoid.includes(s));
    const script = fresh[Math.min(fresh.length - 1, Math.floor(this.random() * fresh.length))]!;
    group.recent.push(script);
    if (group.recent.length > AVOID_LAST) group.recent.shift();
    const [waitMin, waitMax] = this.waitSeconds;
    const readyAt = now + (waitMin + this.random() * (waitMax - waitMin)) * 1000;
    for (const s of speakers) this.readyAt.set(s.name, readyAt);
    this.groups.set(key, group);
    // a talk left out of the share is not played: its bots wait as after one
    if (this.talkShare < 1 && this.random() >= this.talkShare) return undefined;
    const run: Running = { speakers, world: speakers[0]!.worldId, script, next: 1, nextAt: 0, key };
    this.sayLine(run, script.lines[0]!);
    if (script.lines.length > 1) {
      run.nextAt = now + this.gap(script.lines[1]!.text);
      this.running.push(run);
    }
    return run;
  }

  /** 2-8 s, longer for a longer line (as if typed). */
  private gap(text: string): number {
    return GAP_MIN_MS + (Math.min(text.length, GAP_FULL_LENGTH) / GAP_FULL_LENGTH) * GAP_LENGTH_MS + this.random() * GAP_JITTER_MS;
  }
}
