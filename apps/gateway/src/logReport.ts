// What a gateway log says about disconnects (2026-12-25, diagnostics): how the World connections ended, the moments
// many players dropped at once, the rate cuts, and how soon the dropped came back. Read by hand on 2026-12-10 and
// 2026-12-25; this is that reading as a program (`scripts/logReport.ts`), so a fresh log answers in a second.
//
// A World connection's end is told by the first close of its pair: the login connection (`loginPort`) of the same
// address closing within two seconds before it is the cause, and the World's own 4002 only its echo.

export interface LogEvent {
  at: number;
  kind: 'open' | 'close';
  address: string;
  port: number;
  code?: number;
  why?: string;
  /** The close line's other `name=value` pairs (`ms`, `page`, `dev`, `account`, `run`, `types`...). */
  fields: Readonly<Record<string, string>>;
}

const LINE = /^(\S+) (open|close) (\S+) \S+:(\d+)(.*)$/;

/** The open and close lines of a log; every other line is left out. */
export function parseGatewayLog(text: string): LogEvent[] {
  const events: LogEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = LINE.exec(line);
    if (match === null) continue;
    const at = Date.parse(match[1]!);
    if (!Number.isFinite(at)) continue;
    const fields: Record<string, string> = {};
    for (const pair of match[5]!.trim().split(' ')) {
      const eq = pair.indexOf('=');
      if (eq > 0) fields[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
    events.push({
      at, kind: match[2] as 'open' | 'close', address: match[3]!, port: Number(match[4]),
      ...(fields.code !== undefined ? { code: Number(fields.code) } : {}),
      ...(fields.why !== undefined ? { why: fields.why } : {}),
      fields,
    });
  }
  return events;
}

export type EndCause =
  | 'network break' | 'dead link (no pong)' | 'dead link (page reconnected)' | 'rate cut' | 'slow link'
  | 'page closed or reloaded' | 'client ended it' | 'server closed it' | 'other';

/** The causes that are drops: the player did not choose them. */
export const DROP_CAUSES: ReadonlySet<EndCause> = new Set<EndCause>([
  'network break', 'dead link (no pong)', 'dead link (page reconnected)', 'rate cut', 'slow link', 'server closed it', 'other',
]);

function causeOf(close: LogEvent): EndCause {
  switch (close.why) {
    case 'pong-timeout': return 'dead link (no pong)';
    case 'replaced': return 'dead link (page reconnected)';
    case 'rate': return 'rate cut';
    case 'slow-link': return 'slow link';
    case 'server-closed': return 'server closed it';
    default:
  }
  if (close.code === 1006) return 'network break';
  if (close.code === 1001) return 'page closed or reloaded';
  if (close.code === 1005 || close.code === 1000) return 'client ended it';
  if (close.code === 4002) return 'server closed it';
  return 'other';
}

export interface WorldEnd {
  at: number;
  address: string;
  cause: EndCause;
  /** How long it was open (ms), when its open line is in the log. */
  openMs?: number;
  device?: string;
  /** Ms until the same address opened a World connection again; undefined when it never did. */
  backMs?: number;
}

export interface MassDrop {
  at: number;
  /** Drops within `MASS_WINDOW_MS` of it. */
  dropped: number;
  /** World connections open just before it. */
  openBefore: number;
  /** The address ranges (first two numbers) of the dropped, and of those that stayed, most first. */
  droppedRanges: Array<[string, number]>;
  keptRanges: Array<[string, number]>;
  /** The middle of the times the dropped took to come back (ms); undefined when none did. */
  medianBackMs?: number;
}

export interface LogReport {
  from: number;
  to: number;
  addresses: number;
  ends: WorldEnd[];
  byCause: Array<[EndCause, number]>;
  byDevice: Array<[string, { ends: number; drops: number }]>;
  massDrops: MassDrop[];
  /** The rate cuts' close lines' own numbers (`run`, `runMs`, `pause`, `types`). */
  rateCuts: Array<{ at: number; address: string; fields: Readonly<Record<string, string>> }>;
  drops: number;
  backWithin: { s30: number; m2: number; m10: number };
}

const PAIR_MS = 2_000;
export const MASS_WINDOW_MS = 10_000;
/** This many drops within the window, and at least a fifth of those online, is a mass drop. */
export const MASS_MIN_DROPS = 10;
const MASS_MIN_SHARE = 0.2;

const rangeOf = (address: string): string => address.split('.').slice(0, 2).join('.');
const median = (values: number[]): number | undefined => {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};
const counted = <K>(keys: Iterable<K>): Array<[K, number]> => {
  const counts = new Map<K, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
};

/** The report of `events` (`parseGatewayLog`), for the World's route at `worldPort` and the login server's at `loginPort`. */
export function reportOf(events: readonly LogEvent[], worldPort = 5400, loginPort = 28000): LogReport {
  const byAddress = new Map<string, LogEvent[]>();
  for (const event of events) {
    const list = byAddress.get(event.address);
    if (list === undefined) byAddress.set(event.address, [event]);
    else list.push(event);
  }
  const ends: WorldEnd[] = [];
  /** Every World session as [address, from, to], for who was online at a moment. */
  const sessions: Array<[string, number, number]> = [];
  for (const [address, list] of byAddress) {
    const opened: number[] = [];
    for (const event of list) {
      if (event.port !== worldPort) continue;
      if (event.kind === 'open') {
        opened.push(event.at);
        continue;
      }
      const from = opened.shift();
      let first = event;
      for (const other of list) {
        if (other.kind === 'close' && other.port === loginPort && other.at <= event.at && event.at - other.at <= PAIR_MS && other.at <= first.at) first = other;
      }
      const next = list.find((other) => other.kind === 'open' && other.port === worldPort && other.at > event.at);
      const ms = event.fields.ms !== undefined ? Number(event.fields.ms) : from === undefined ? undefined : event.at - from;
      ends.push({
        at: event.at, address, cause: causeOf(first),
        ...(ms !== undefined ? { openMs: ms } : {}),
        ...(event.fields.dev !== undefined ? { device: event.fields.dev } : {}),
        ...(next !== undefined ? { backMs: next.at - event.at } : {}),
      });
      sessions.push([address, from ?? (ms === undefined ? event.at : event.at - ms), event.at]);
    }
    for (const from of opened) sessions.push([address, from, Infinity]);
  }
  ends.sort((a, b) => a.at - b.at);
  const dropsOnly = ends.filter((end) => DROP_CAUSES.has(end.cause));

  // mass drops: the densest window first, each drop in one window only
  const massDrops: MassDrop[] = [];
  let i = 0;
  while (i < dropsOnly.length) {
    let j = i;
    while (j < dropsOnly.length && dropsOnly[j]!.at - dropsOnly[i]!.at <= MASS_WINDOW_MS) j++;
    const group = dropsOnly.slice(i, j);
    const at = group[0]!.at;
    const online = sessions.filter(([, from, to]) => from < at && to >= at);
    if (group.length >= MASS_MIN_DROPS && group.length >= online.length * MASS_MIN_SHARE) {
      const gone = new Set(group.map((end) => end.address));
      const back = median(group.flatMap((end) => (end.backMs === undefined ? [] : [end.backMs])));
      massDrops.push({
        at, dropped: group.length, openBefore: online.length,
        droppedRanges: counted(group.map((end) => rangeOf(end.address))),
        keptRanges: counted(online.filter(([address, , to]) => !gone.has(address) && to - at > MASS_WINDOW_MS).map(([address]) => rangeOf(address))),
        ...(back !== undefined ? { medianBackMs: back } : {}),
      });
      i = j;
    } else {
      i++;
    }
  }

  const devices = new Map<string, { ends: number; drops: number }>();
  for (const end of ends) {
    if (end.device === undefined) continue;
    const entry = devices.get(end.device) ?? { ends: 0, drops: 0 };
    entry.ends++;
    if (DROP_CAUSES.has(end.cause)) entry.drops++;
    devices.set(end.device, entry);
  }
  const within = (ms: number): number => dropsOnly.filter((end) => end.backMs !== undefined && end.backMs <= ms).length;
  return {
    from: events[0]?.at ?? 0, to: events[events.length - 1]?.at ?? 0, addresses: byAddress.size, ends,
    byCause: counted(ends.map((end) => end.cause)),
    byDevice: [...devices].sort((a, b) => b[1].ends - a[1].ends),
    massDrops,
    rateCuts: events.filter((event) => event.kind === 'close' && event.why === 'rate')
      .map((event) => ({ at: event.at, address: event.address, fields: event.fields })),
    drops: dropsOnly.length,
    backWithin: { s30: within(30_000), m2: within(120_000), m10: within(600_000) },
  };
}

const time = (at: number): string => new Date(at).toISOString().replace('.000Z', 'Z');
const ranges = (list: Array<[string, number]>): string => list.slice(0, 8).map(([range, count]) => `${range}=${count}`).join(' ') || 'none';

/** The report as text, one finding a line. Addresses are shown by their range only (their first two numbers). */
export function reportText(report: LogReport): string {
  const total = report.ends.length;
  const share = (count: number): string => (total === 0 ? '0' : ((100 * count) / total).toFixed(1));
  const lines = [
    `Gateway log ${time(report.from)} to ${time(report.to)} (${((report.to - report.from) / 3_600_000).toFixed(1)} h), ${report.addresses} addresses`,
    '',
    `World connections ended: ${total}`,
    ...report.byCause.map(([cause, count]) => `  ${String(count).padStart(5)}  ${share(count).padStart(5)}%  ${cause}${DROP_CAUSES.has(cause) ? '' : '  (not a drop)'}`),
    '',
    `Drops: ${report.drops}. Back from the same address within 30 s: ${report.backWithin.s30}, 2 min: ${report.backWithin.m2}, 10 min: ${report.backWithin.m10}`,
    '  (a phone that changed network comes back from another address and is not counted as back)',
    '',
    `Mass drops (${MASS_MIN_DROPS}+ drops within ${MASS_WINDOW_MS / 1000} s, a fifth of those online or more): ${report.massDrops.length}`,
    ...report.massDrops.flatMap((mass) => [
      `  ${time(mass.at)}  ${mass.dropped} of ${mass.openBefore} online dropped` +
        (mass.medianBackMs === undefined ? ', none came back' : `, back after about ${Math.round(mass.medianBackMs / 1000)} s`),
      `      dropped ranges: ${ranges(mass.droppedRanges)}`,
      `      stayed ranges:  ${ranges(mass.keptRanges)}`,
    ]),
    '',
    `Rate cuts (4004): ${report.rateCuts.length}`,
    ...report.rateCuts.map((cut) => `  ${time(cut.at)}  ${rangeOf(cut.address)}.x.x  ` +
      ['run', 'runMs', 'pause', 'types', 'dev'].flatMap((name) => (cut.fields[name] === undefined ? [] : [`${name}=${cut.fields[name]}`])).join(' ')),
  ];
  if (report.byDevice.length > 0) {
    lines.push('', 'By device (World connections ended, of which drops):',
      ...report.byDevice.map(([device, n]) => `  ${device.padEnd(18)} ${String(n.ends).padStart(5)}  ${String(n.drops).padStart(5)}`));
  }
  return lines.join('\n');
}
