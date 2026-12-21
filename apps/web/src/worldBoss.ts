// custom (owner 2026-12-21): the World Boss's badges for the game client: `GET /api/badges` answers
//   { slayers: [{ playerId, name }], hunters: [{ playerId, name }], prefs: [{ playerId, choice, hidden }] }
// from two files the World server writes next to its logs (WorldBossRules.h MarksText / PrefsText):
//   WorldBossMarks.txt   M1<TAB>kind<TAB>since<TAB>idPlayer<TAB>account<TAB>name     kind 2 = Slayer, 1 = Hunter
//   BadgePrefs.txt       B1<TAB>idPlayer<TAB>choice|-<TAB>hidden                    a later line for a player wins
// A missing file is an empty list, a bad line is skipped, and the file is read at most once every 10 s.
import { readFileSync, statSync } from 'node:fs';

export const BADGES_TTL_MS = 10_000;
export const DEFAULT_MARKS_FILE = 'C:\\FlyFF\\WorldBossMarks.txt';
export const DEFAULT_PREFS_FILE = 'C:\\FlyFF\\BadgePrefs.txt';

export interface BadgePlayer { playerId: number; name: string }
export interface BadgePref { playerId: number; choice: string; hidden: boolean }
export interface BadgeAnswer { slayers: BadgePlayer[]; hunters: BadgePlayer[]; prefs: BadgePref[] }

const CHOICES = new Set(['slayer', 'hunter', 'champion', 'mvp']);

function cleanName(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 32);
}

function whole(text: string | undefined): number | null {
  return text !== undefined && /^\d{1,10}$/.test(text) ? Number(text) : null;
}

/** The marks file's text -> the two lists (one entry for a player; a Slayer is not also listed a Hunter). */
export function parseMarks(text: string): Pick<BadgeAnswer, 'slayers' | 'hunters'> {
  const slayers: BadgePlayer[] = [], hunters: BadgePlayer[] = [];
  const seen = new Set<number>();
  const rows: Array<{ kind: number; playerId: number; name: string }> = [];
  for (const line of text.split('\n')) {
    const f = line.replace(/\r$/, '').split('\t');
    if (f.length !== 6 || f[0] !== 'M1') continue;
    const kind = whole(f[1]), playerId = whole(f[3]);
    const name = cleanName(f[5]!);
    if ((kind !== 1 && kind !== 2) || playerId === null || playerId === 0 || name === '') continue;
    rows.push({ kind, playerId, name });
  }
  for (const row of rows.filter((r) => r.kind === 2)) if (!seen.has(row.playerId)) { seen.add(row.playerId); slayers.push({ playerId: row.playerId, name: row.name }); }
  for (const row of rows.filter((r) => r.kind === 1)) if (!seen.has(row.playerId)) { seen.add(row.playerId); hunters.push({ playerId: row.playerId, name: row.name }); }
  return { slayers, hunters };
}

/** The preferences file's text -> one entry for each player (a later line wins). "-" is "auto" (no choice). */
export function parsePrefs(text: string): BadgePref[] {
  const byPlayer = new Map<number, BadgePref>();
  for (const line of text.split('\n')) {
    const f = line.replace(/\r$/, '').split('\t');
    if (f.length !== 4 || f[0] !== 'B1') continue;
    const playerId = whole(f[1]), hidden = f[3];
    if (playerId === null || playerId === 0 || (hidden !== '0' && hidden !== '1')) continue;
    if (f[2] !== '-' && !CHOICES.has(f[2]!)) continue;
    byPlayer.set(playerId, { playerId, choice: f[2] === '-' ? '' : f[2]!, hidden: hidden === '1' });
  }
  return [...byPlayer.values()];
}

function readText(file: string): string {
  try {
    if (!statSync(file).isFile()) return '';
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** The answer of `GET /api/badges`, read from the two files at most once every `ttlMs`. */
export class BadgeFiles {
  private kept: { answer: BadgeAnswer; at: number } | undefined;

  constructor(
    private readonly now: () => number,
    private readonly marksFile: string = DEFAULT_MARKS_FILE,
    private readonly prefsFile: string = DEFAULT_PREFS_FILE,
    private readonly ttlMs: number = BADGES_TTL_MS,
    private readonly read: (file: string) => string = readText,
  ) {}

  get(): BadgeAnswer {
    if (this.kept !== undefined && this.now() - this.kept.at <= this.ttlMs) return this.kept.answer;
    const answer: BadgeAnswer = { ...parseMarks(this.read(this.marksFile)), prefs: parsePrefs(this.read(this.prefsFile)) };
    this.kept = { answer, at: this.now() };
    return answer;
  }
}
