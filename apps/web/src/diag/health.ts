// The admin panel's Health tab (2026-12-25, diagnostics): the game clients' reports (clientReports.ts) of the last hours,
// added up: who played on what, how the last run of each page ended, why players dropped and how fast they came back,
// the frame rate by graphics step, and the errors. Only reads; every number is a count of reports, not a guess.
//
// The fields read here are the ones the client sends (apps/client/src/diag/clientDiag.ts):
//   start  gpu, cores, mem, step, touch, last ('first' | 'clean' | 'shown' | 'hidden'), lastSec, lastWorld, discarded
//   drop   text, hidden, online, sec, fps, early (the world never came on screen: an entry that failed, not a drop)
//   back   ms
//   fps    sec, frames, hist (frames by time: <=17, 22, 34, 50, 100, 250, 1000, more ms), freezes, step, first
//   error  text

import type { ReportValue, StoredReport } from './clientReports';

/** The frame-time buckets of an `fps` report's `hist`, by their upper edge in ms; the last has none. */
export const FRAME_EDGES_MS = [17, 22, 34, 50, 100, 250, 1000] as const;
/** The first bucket of `hist` that counts as a slow frame: over 50 ms (under 20 frames a second). */
const SLOW_FROM = 4;
/**
 * What one report can hold at most (2026-12-25 review): the game sends windows of 60 and 300 seconds. A report outside
 * these was not made by the game and is left out, so a made-up one cannot bend the sums.
 */
const MAX_WINDOW_S = 900;
const MAX_FPS = 500;
/** The graphics steps' names, as the game's Video page shows them (gameOptions.ts `STEPS`). */
export const STEP_NAMES = ['Fastest', 'Fast', 'Balanced', 'Good', 'Best Looking'] as const;

export interface HealthDevice { dev: string; pages: number; drops: number; badEnds: number }
export interface HealthGpu { gpu: string; pages: number; badEnds: number; drops: number; fps: number | null; minutes: number }
export interface HealthFps {
  step: string;
  /** 'phone' (a touch screen) or 'pc'. */
  kind: string;
  pages: number;
  minutes: number;
  /** Frames drawn a second, over all the minutes. */
  fps: number;
  /** Of every 100 frames, how many took over 50 ms. */
  slowPercent: number;
  /** Stops of a second or more, per hour played. */
  freezesPerHour: number;
}

export interface Health {
  hours: number;
  reports: number;
  /** Game pages opened (a reload is a new one), and the accounts seen on them. */
  pages: number;
  accounts: number;
  /** Hours in the world, from the fps reports. */
  playHours: number;
  devices: HealthDevice[];
  /**
   * How the run before each page ended, as its next start found it: `clean` the page was closed or left, `shown` it
   * ended while on screen with no goodbye (a crash, a freeze the player killed, a browser out of memory), `hidden` it
   * ended in the background (the phone took the memory back, or the player swiped it away), `first` nothing before.
   */
  lastRuns: { first: number; clean: number; shown: number; hidden: number; discarded: number };
  gpus: HealthGpu[];
  drops: Array<{ text: string; count: number; hidden: number; offline: number }>;
  /** Worlds that never came on screen, by the message shown: entries that failed. Not counted as drops. */
  failedEntries: Array<{ text: string; count: number }>;
  dropsPerPlayHour: number | null;
  /** The drops that came back by themselves, and the middle of the times it took. */
  back: { count: number; medianSeconds: number | null };
  fps: HealthFps[];
  errors: Array<{ text: string; count: number; pages: number }>;
}

const num = (value: ReportValue | undefined): number | undefined => (typeof value === 'number' ? value : undefined);
const str = (value: ReportValue | undefined): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
const round = (value: number, places = 1): number => Math.round(value * 10 ** places) / 10 ** places;

/** A GPU's name without the driver's wrapping: `ANGLE (ARM, Mali-G78, OpenGL ES 3.2)` is `Mali-G78`. */
export function gpuName(raw: string | undefined): string {
  if (raw === undefined) return 'not told';
  const angle = /^ANGLE \((?:[^,]*, )?([^,]+?)(?: Direct3D.*| \(0x[0-9A-Fa-f]+\).*)?(?:,.*)?\)$/.exec(raw);
  return (angle?.[1] ?? raw).trim().slice(0, 60) || 'not told';
}

interface FpsSum { pages: Set<string>; seconds: number; frames: number; slow: number; freezes: number }
const newSum = (): FpsSum => ({ pages: new Set(), seconds: 0, frames: 0, slow: 0, freezes: 0 });

/** The reports `from` on, added up; `hours` is only said back. */
export function healthOf(reports: readonly StoredReport[], hours: number): Health {
  const pages = new Map<string, { dev: string; gpu: string; touch: boolean }>();
  const accounts = new Set<string>();
  const devices = new Map<string, HealthDevice>();
  const gpus = new Map<string, HealthGpu & { sum: FpsSum }>();
  const lastRuns = { first: 0, clean: 0, shown: 0, hidden: 0, discarded: 0 };
  const drops = new Map<string, { text: string; count: number; hidden: number; offline: number }>();
  const failed = new Map<string, number>();
  const backMs: number[] = [];
  const fps = new Map<string, FpsSum & { step: string; kind: string }>();
  const errors = new Map<string, { text: string; count: number; pages: Set<string> }>();
  let playSeconds = 0;
  let dropCount = 0;

  const deviceOf = (dev: string): HealthDevice => {
    let entry = devices.get(dev);
    if (entry === undefined) devices.set(dev, entry = { dev, pages: 0, drops: 0, badEnds: 0 });
    return entry;
  };
  const gpuOf = (gpu: string): HealthGpu & { sum: FpsSum } => {
    let entry = gpus.get(gpu);
    if (entry === undefined) gpus.set(gpu, entry = { gpu, pages: 0, badEnds: 0, drops: 0, fps: null, minutes: 0, sum: newSum() });
    return entry;
  };
  /** The page a report is from; one whose start was not kept (older than the hours read) is known by its device only. */
  const pageOf = (report: StoredReport): { dev: string; gpu: string; touch: boolean } => {
    let page = pages.get(report.p);
    if (page === undefined) {
      pages.set(report.p, page = { dev: report.dev, gpu: 'not told', touch: /^(android|ios)-/.test(report.dev) });
      deviceOf(page.dev).pages++;
    }
    return page;
  };

  for (const report of reports) {
    if (report.a !== undefined) accounts.add(report.a.toLowerCase());
    const d = report.d;
    switch (report.k) {
      case 'start': {
        const known = pages.has(report.p);
        const page = pageOf(report);
        page.gpu = gpuName(str(d.gpu));
        if (typeof d.touch === 'boolean') page.touch = d.touch;
        if (known) break; // a second start of one page: counted once
        const gpu = gpuOf(page.gpu);
        gpu.pages++;
        const last = str(d.last);
        if (last === 'first' || last === 'clean' || last === 'shown' || last === 'hidden') lastRuns[last]++;
        if (d.discarded === true) lastRuns.discarded++;
        // only a run that had entered the world: a login page left open and killed is no crash of the game
        if ((last === 'shown' || d.discarded === true) && d.lastWorld === true) {
          gpu.badEnds++;
          deviceOf(page.dev).badEnds++;
        }
        break;
      }
      case 'drop': {
        const page = pageOf(report);
        const text = str(d.text) ?? 'no reason given';
        if (d.early === true) {
          failed.set(text, (failed.get(text) ?? 0) + 1);
          break;
        }
        dropCount++;
        // the play since the last fps report counts as play too: without it, who drops often looks worse than they are
        const part = num(d.part) ?? 0;
        if (part > 0 && part <= MAX_WINDOW_S) playSeconds += part;
        deviceOf(page.dev).drops++;
        gpuOf(page.gpu).drops++;
        let entry = drops.get(text);
        if (entry === undefined) drops.set(text, entry = { text, count: 0, hidden: 0, offline: 0 });
        entry.count++;
        if (d.hidden === true) entry.hidden++;
        if (d.online === false) entry.offline++;
        break;
      }
      case 'back': {
        const ms = num(d.ms);
        if (ms !== undefined && ms >= 0) backMs.push(ms);
        break;
      }
      case 'fps': {
        const page = pageOf(report);
        const seconds = num(d.sec) ?? 0;
        const frames = num(d.frames) ?? 0;
        if (seconds <= 0 || seconds > MAX_WINDOW_S || frames <= 0 || frames > seconds * MAX_FPS) break;
        playSeconds += seconds;
        if (d.first === true) break; // the minutes the world loaded in are not the game's frame rate
        const hist = Array.isArray(d.hist) ? d.hist : [];
        const slow = Math.min(frames, hist.slice(SLOW_FROM).reduce((sum, count) => sum + Math.max(0, count), 0));
        const freezes = Math.min(frames, Math.max(0, num(d.freezes) ?? 0));
        const sentStep = num(d.step);
        const stepIndex = sentStep !== undefined && Number.isInteger(sentStep) && sentStep >= 0 && sentStep < STEP_NAMES.length ? sentStep : undefined;
        const step = STEP_NAMES[stepIndex ?? -1] ?? 'own settings';
        const kind = page.touch ? 'phone' : 'pc';
        const key = `${stepIndex ?? 9}|${kind}`;
        let sum = fps.get(key);
        if (sum === undefined) fps.set(key, sum = { ...newSum(), step, kind });
        for (const into of [sum, gpuOf(page.gpu).sum]) {
          into.pages.add(report.p);
          into.seconds += seconds;
          into.frames += frames;
          into.slow += slow;
          into.freezes += freezes;
        }
        break;
      }
      case 'error': {
        const text = str(d.text) ?? 'no message';
        let entry = errors.get(text);
        if (entry === undefined) errors.set(text, entry = { text, count: 0, pages: new Set() });
        entry.count++;
        entry.pages.add(report.p);
        break;
      }
    }
  }

  backMs.sort((a, b) => a - b);
  const playHours = playSeconds / 3600;
  for (const gpu of gpus.values()) {
    gpu.minutes = Math.round(gpu.sum.seconds / 60);
    gpu.fps = gpu.sum.seconds > 0 ? round(gpu.sum.frames / gpu.sum.seconds) : null;
  }
  return {
    hours,
    reports: reports.length,
    pages: pages.size,
    accounts: accounts.size,
    playHours: round(playHours),
    devices: [...devices.values()].sort((a, b) => b.pages - a.pages),
    lastRuns,
    gpus: [...gpus.values()].map(({ sum: _sum, ...gpu }) => gpu)
      .sort((a, b) => b.badEnds - a.badEnds || b.pages - a.pages).slice(0, 40),
    drops: [...drops.values()].sort((a, b) => b.count - a.count).slice(0, 20),
    failedEntries: [...failed].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 20),
    dropsPerPlayHour: playHours >= 0.1 ? round(dropCount / playHours, 2) : null,
    back: { count: backMs.length, medianSeconds: backMs.length === 0 ? null : round(backMs[backMs.length >> 1]! / 1000) },
    fps: [...fps.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, sum]) => ({
      step: sum.step, kind: sum.kind, pages: sum.pages.size, minutes: Math.round(sum.seconds / 60),
      fps: round(sum.frames / sum.seconds),
      slowPercent: round((100 * sum.slow) / sum.frames, 2),
      freezesPerHour: round(sum.freezes / (sum.seconds / 3600), 2),
    })),
    errors: [...errors.values()].map((entry) => ({ text: entry.text, count: entry.count, pages: entry.pages.size }))
      .sort((a, b) => b.pages - a.pages || b.count - a.count).slice(0, 30),
  };
}
