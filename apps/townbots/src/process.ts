// One bot program's share of the bots (2026-11-24: 120 bots need about a whole core in one Node process, so they run
// as two, by region): the bots living in the regions given (`--regions a,b`), with the program's own gateway port, log
// and stock file; with no regions given, every bot with the settings' own.
import type { BotSpec, Region, TownBotsSettings } from './settings';

export interface ProcessArgs { regions?: string; port?: string; log?: string; stock?: string }

export interface ProcessPart {
  bots: BotSpec[];
  /** The regions this program runs (their bots only). */
  regions: Record<string, Region>;
  listenPort: number;
  logFile: string;
  stockFile?: string;
}

export function processPart(settings: TownBotsSettings, args: ProcessArgs): ProcessPart {
  const names = args.regions === undefined ? Object.keys(settings.regions) : args.regions.split(',').map((n) => n.trim()).filter((n) => n !== '');
  const missing = names.filter((n) => !Object.hasOwn(settings.regions, n));
  if (missing.length > 0) throw new Error(`--regions: ${missing.join(', ')} not in the settings' regions`);
  let listenPort = settings.listenPort;
  if (args.port !== undefined) {
    listenPort = Number(args.port);
    if (!Number.isInteger(listenPort) || listenPort < 1 || listenPort > 65535) throw new Error(`--port: ${args.port} is not a port`);
  }
  const stockFile = args.stock ?? settings.stockFile;
  return {
    bots: settings.bots.filter((b) => names.includes(b.home)),
    regions: Object.fromEntries(names.map((n) => [n, settings.regions[n]!])),
    listenPort,
    logFile: args.log ?? settings.logFile,
    ...(stockFile === undefined ? {} : { stockFile }),
  };
}
