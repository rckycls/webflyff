// custom (owner 2026-12-17): the World's announcement of a dungeon clear with the grade S, SS or SSS. It goes the way of
// /system's notice (the Core's OnSystem, to every player), its text "!GRD|grade|names|dungeon|difficulty|seconds". The
// chat draws it in its own design (a gold line, `data-tone` the grade) and a box in the middle of the screen shows it
// (clearBanner.ts) with the names, the dungeon and the grade highlighted.

/** The start of the notice's text; no GM types it into /system by chance ("!" and "|" are not in a notice's words). */
export const CLEAR_NOTICE_PREFIX = '!GRD|';

export type ClearGrade = 's' | 'ss' | 'sss';

export interface ClearNotice {
  grade: ClearGrade;
  names: string[];
  dungeon: string;
  difficulty: string;
  seconds: number;
}

/** The notice a text is, or null for any other system notice. */
export function parseClearNotice(text: string): ClearNotice | null {
  if (!text.startsWith(CLEAR_NOTICE_PREFIX)) return null;
  const parts = text.slice(CLEAR_NOTICE_PREFIX.length).split('|');
  if (parts.length !== 5) return null;
  const grade = parts[0]!.toLowerCase();
  if (grade !== 's' && grade !== 'ss' && grade !== 'sss') return null;
  const names = parts[1]!.split(',').map((name) => name.trim()).filter((name) => name !== '');
  const seconds = Number(parts[4]);
  if (names.length === 0 || parts[2]! === '' || !Number.isFinite(seconds) || seconds < 0) return null;
  return { grade, names, dungeon: parts[2]!, difficulty: parts[3]!, seconds: Math.floor(seconds) };
}

export function clock(seconds: number): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 60)}:${two(seconds % 60)}`;
}

/** "Ann, Bo and Cy" */
export function nameList(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "Dark Ivillis (Hard)" */
export function placeName(notice: ClearNotice): string {
  return notice.difficulty === '' ? notice.dungeon : `${notice.dungeon} (${notice.difficulty})`;
}

/** The chat's line: "★ SSS ★ Ann and Bo cleared Dark Ivillis (Hard) in 12:34" */
export function clearNoticeText(notice: ClearNotice): string {
  return `\u2605 ${notice.grade.toUpperCase()} \u2605 ${nameList(notice.names)} cleared ${placeName(notice)} in ${clock(notice.seconds)}`;
}

// custom (owner 2026-12-17): a Platinum chest of a dungeon, told to every player in the chat only:
// "!PLT|player|dungeon|item id|count|upgrade" (the web client has the item's name)
export const PLATINUM_NOTICE_PREFIX = '!PLT|';

export interface PlatinumNotice {
  player: string;
  dungeon: string;
  itemId: number;
  count: number;
  upgrade: number;
}

/** The notice a text is, or null for any other system notice. */
export function parsePlatinumNotice(text: string): PlatinumNotice | null {
  if (!text.startsWith(PLATINUM_NOTICE_PREFIX)) return null;
  const parts = text.slice(PLATINUM_NOTICE_PREFIX.length).split('|');
  if (parts.length !== 5) return null;
  const [itemId, count, upgrade] = [Number(parts[2]), Number(parts[3]), Number(parts[4])];
  if (parts[0]! === '' || parts[1]! === '' || ![itemId, count, upgrade].every((n) => Number.isInteger(n) && n >= 0)) return null;
  return { player: parts[0]!, dungeon: parts[1]!, itemId, count, upgrade };
}

/** "◆ PLATINUM ◆ Ann got Iced Vampire Sword +7 from Frozen Kebaras" (a count above 1: "x5") */
export function platinumNoticeText(notice: PlatinumNotice, itemName: string): string {
  const what = `${itemName}${notice.upgrade > 0 ? ` +${notice.upgrade}` : ''}${notice.count > 1 ? ` x${notice.count}` : ''}`;
  return `\u25C6 PLATINUM \u25C6 ${notice.player} got ${what} from ${notice.dungeon}`;
}
