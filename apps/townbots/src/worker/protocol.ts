// 2026-12-09 (bot service): what the manager (main thread) and its worker threads say to each other. Types only.

import type { HabitKind } from '../habits/book';

/** A worker's start: its index, the settings file, its regions and the bots' gateway. */
export interface WorkerInit { index: number; configPath: string; regions: string[]; gatewayPort: number; certifierAddress: string }

export type ToWorker = { type: 'login'; account: string } | { type: 'logout'; account: string } | { type: 'stop' }
  /** 2026-12-09 (part 2): the habit book's answer to a worker's ask `id`. */
  | { type: 'habitAnswer'; id: number; ok: boolean };

/** A bot as its worker sees it now (a renamed bot's new name, its job by name, the role it is at). */
export interface WorkerBotStatus { account: string; name: string; level: number; job: string; role: string; worldId: number | undefined }

export type FromWorker =
  | { type: 'ready' }
  | { type: 'entered'; account: string }
  | { type: 'enterFailed'; account: string; message: string }
  /** `asked`: the manager sent it out; `relog`: it went out to come straight back (a vendor's restock). */
  | { type: 'left'; account: string; message: string; asked: boolean; relog: boolean }
  | { type: 'event'; account: string; kind: 'died' | 'stuck'; detail: string }
  | { type: 'log'; line: string }
  // `at`: when the counts were taken (the refill trusts them only for sends handed over before it)
  | { type: 'stock'; at: number; bots: Record<string, Record<number, number>> }
  | { type: 'status'; busyPercent: number; bots: WorkerBotStatus[] }
  /** 2026-12-09 (part 2): a bot asks the manager's habit book; its habit is over. */
  | { type: 'habit'; id: number; account: string; habit: HabitKind; area: string; holdMs: number }
  | { type: 'habitDone'; account: string }
  | { type: 'stopped' };
