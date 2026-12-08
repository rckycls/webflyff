// 2026-12-09 (bot service): the admin's commands to the manager, checked against the settings before the manager sees
// them: which bots (some accounts, a region, or the hunters), a pause, a resume, or the day's targets.
import type { TownBotsSettings } from '../settings';

/** hunters: the bots whose role is hunter or giants. */
export type Selector = { accounts: string[] } | { region: string } | { hunters: true };

export type BotsCommand =
  | ({ action: 'login' | 'logout' | 'restart' } & Selector)
  | { action: 'pause'; vendorsToo: boolean }
  | { action: 'resume' }
  | { action: 'targets'; peak: number; night: number };

const MAX_TARGET = 10_000;

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function selector(o: Record<string, unknown>, settings: TownBotsSettings): Selector | { reason: string } {
  const given = (['accounts', 'region', 'hunters'] as const).filter((k) => o[k] !== undefined);
  if (given.length !== 1) return { reason: 'give exactly one of accounts, region or hunters' };
  if (o.accounts !== undefined) {
    const list = o.accounts;
    if (!Array.isArray(list) || list.length === 0 || !list.every((a) => typeof a === 'string')) {
      return { reason: 'accounts is a list of one or more account names' };
    }
    const known = new Set(settings.bots.map((b) => b.account));
    const unknown = (list as string[]).filter((a) => !known.has(a));
    if (unknown.length > 0) return { reason: `not in the roster: ${unknown.join(', ')}` };
    return { accounts: [...new Set(list as string[])] };
  }
  if (o.region !== undefined) {
    if (typeof o.region !== 'string' || !Object.prototype.hasOwnProperty.call(settings.regions, o.region)) {
      return { reason: `no region ${String(o.region)} in the settings` };
    }
    return { region: o.region };
  }
  if (o.hunters !== true) return { reason: 'hunters is true' };
  return { hunters: true };
}

function whole(x: unknown, name: string): number | { reason: string } {
  if (typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > MAX_TARGET) {
    return { reason: `${name} is a whole number from 0 to ${MAX_TARGET}` };
  }
  return x;
}

export function parseCommand(json: unknown, settings: TownBotsSettings): BotsCommand | { reason: string } {
  if (!isObject(json)) return { reason: 'a command is a JSON object' };
  switch (json.action) {
    case 'login':
    case 'logout':
    case 'restart': {
      const s = selector(json, settings);
      return 'reason' in s ? s : { action: json.action, ...s };
    }
    case 'pause':
      if (json.vendorsToo !== undefined && typeof json.vendorsToo !== 'boolean') return { reason: 'vendorsToo is true or false' };
      return { action: 'pause', vendorsToo: json.vendorsToo === true };
    case 'resume':
      return { action: 'resume' };
    case 'targets': {
      const peak = whole(json.peak, 'peak');
      if (typeof peak !== 'number') return peak;
      const night = whole(json.night, 'night');
      if (typeof night !== 'number') return night;
      if (night > peak) return { reason: `the night target ${night} is above the peak ${peak}` };
      if (peak > settings.bots.length) return { reason: `the peak ${peak} is more than the ${settings.bots.length} bots in the roster` };
      return { action: 'targets', peak, night };
    }
    default:
      return { reason: `unknown action ${JSON.stringify(json.action ?? null)}` };
  }
}
