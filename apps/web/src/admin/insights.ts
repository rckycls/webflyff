// 2026-12-25 (owner: "Web and SQL group"): what the Economy and Reports tabs and an account's history read, and the
// pure parts: counting an item in the game's saved item texts, and the backups folder's list.

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export interface RichRow { idPlayer: string; name: string; account: string; level: number; authority: string; gold: number; bank: number }
export interface GainRow { idPlayer: string; name: string; account: string; level: number; authority: string; now: number; before: number }
export interface Economy {
  bagGold: number; bankGold: number; guildGold: number; characters: number;
  /** `yyyymmdd`: the day the gains compare with; null before the first day's rows exist. */
  comparedDay: string | null;
  richest: RichRow[];
  gains: GainRow[];
}

export type HolderPlace = 'bag' | 'bank' | 'pocket' | 'guild bank' | 'mail';
/** One saved item text that names the item (`items`), or a mail that carries `num` of it. */
export interface ItemHolderRaw { place: HolderPlace; owner: string; name: string; account: string | null; items: string | null; num: number }
export interface ItemHolder { place: HolderPlace; owner: string; name: string; account: string | null; count: number; stacks: number }

export interface LoginHistory {
  /** Times as the game wrote them, the server's clock: `yyyymmddhhmmss`. */
  sessions: { startTime: string; endTime: string; ip: string; idPlayer: string; level: number; seconds: number }[];
  addresses: { ip: string; times: number; last: string }[];
  sameAddress: { account: string; ip: string; times: number; last: string }[];
}
export interface LoginStats { days: { day: string; accounts: number }[]; hours: { hour: number; sessions: number }[] }
export interface DayCount { day: string; made: number }

/**
 * How many of an item one saved item text holds: records end with '/', the text with '$'; a record's comma fields are
 * 0 its place, 1 the item id, 5 how many (deploy\DiorItems-Strings.ps1). A record that cannot be read counts nothing.
 */
export function countItem(items: string, itemId: number): { count: number; stacks: number } {
  let count = 0, stacks = 0;
  const id = String(itemId);
  for (const record of items.trim().replace(/\$$/, '').split('/')) {
    const fields = record.split(',');
    if (fields.length < 6 || fields[1]!.trim() !== id) continue;
    const num = Number(fields[5]);
    if (!Number.isInteger(num) || num <= 0) continue;
    count += num;
    stacks += 1;
  }
  return { count, stacks };
}

/** The holders of an item, most first: one row per owner and place. */
/** usp_AdminItemHolders gives this many rows a place at most. */
export const HOLDERS_PER_PLACE = 300;

/** True when a place gave its full page: there may be more holders, so a total is too low. */
export function holdersCutShort(raw: ItemHolderRaw[]): boolean {
  const perPlace = new Map<string, number>();
  for (const r of raw) perPlace.set(r.place, (perPlace.get(r.place) ?? 0) + 1);
  return [...perPlace.values()].some((n) => n >= HOLDERS_PER_PLACE);
}

export function itemHolders(raw: ItemHolderRaw[], itemId: number): ItemHolder[] {
  const byKey = new Map<string, ItemHolder>();
  for (const r of raw) {
    const found = r.items === null ? { count: r.num, stacks: 1 } : countItem(r.items, itemId);
    if (found.count <= 0) continue;
    const key = `${r.place}|${r.owner}`;
    const kept = byKey.get(key);
    if (kept === undefined) byKey.set(key, { place: r.place, owner: r.owner.trim(), name: r.name, account: r.account, ...found });
    else { kept.count += found.count; kept.stacks += found.stacks; }
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export interface BackupRow { name: string; at: string; bytes: number; files: number }

/** The backups Backup-Databases.ps1 made (folders named `yyyymmdd-hhmm...`), newest first, 30 at most. */
export async function readBackups(dir: string): Promise<BackupRow[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => /^\d{8}-\d{4}/.test(n)).sort().reverse().slice(0, 30);
  } catch {
    return [];
  }
  const rows: BackupRow[] = [];
  for (const name of names) {
    try {
      const folder = path.join(dir, name);
      const info = await stat(folder);
      if (!info.isDirectory()) continue;
      let bytes = 0, files = 0, newest = info.mtimeMs;
      for (const file of await readdir(folder)) {
        const f = await stat(path.join(folder, file));
        if (!f.isFile()) continue;
        bytes += f.size; files += 1; newest = Math.max(newest, f.mtimeMs);
      }
      rows.push({ name, at: new Date(newest).toISOString(), bytes, files });
    } catch {
      // being written or removed right now
    }
  }
  return rows;
}
