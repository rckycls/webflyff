import { describe, expect, it } from 'vitest';
import { parseGatewayLog, reportOf, reportText } from '../src/logReport';
import { countRunType, MAX_RUN_TYPES, runTypes } from '../src/relay';

const WORLD = '172.31.238.55:5400';
const LOGIN = '172.31.238.55:28000';
const at = (seconds: number): string => new Date(Date.UTC(2026, 11, 19, 7, 0, 0) + seconds * 1000).toISOString();

describe('gateway log report', () => {
  it('reads open and close lines with their fields, and nothing else', () => {
    const events = parseGatewayLog([
      'gateway listening on ws://127.0.0.1:8090',
      `${at(0)} open 1.2.3.4 ${WORLD} page=01234567 dev=android-chrome`,
      `${at(60)} close 1.2.3.4 ${WORLD} code=4004 up=10 down=20 why=rate run=900 runMs=5000 pause=700 types=ff00a1:800,14:100 ms=60000 page=01234567 dev=android-chrome`,
      `${at(61)} maintenance-refused 1.2.3.4 account=x`,
    ].join('\r\n'));
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ kind: 'close', port: 5400, code: 4004, why: 'rate' });
    expect(events[1]!.fields).toMatchObject({ types: 'ff00a1:800,14:100', ms: '60000', dev: 'android-chrome' });
  });

  it('tells a World end by the login connection that closed just before it', () => {
    const report = reportOf(parseGatewayLog([
      `${at(0)} open 1.2.3.4 ${LOGIN}`, `${at(1)} open 1.2.3.4 ${WORLD}`,
      `${at(100)} close 1.2.3.4 ${LOGIN} code=1006 up=1 down=1 why=browser`,
      `${at(100.1)} close 1.2.3.4 ${WORLD} code=4002 up=1 down=1 why=server-closed`,
      `${at(120)} open 1.2.3.4 ${WORLD}`,
      `${at(200)} close 1.2.3.4 ${WORLD} code=1005 up=1 down=1 why=browser`,
    ].join('\n')));
    expect(report.ends.map((end) => end.cause)).toEqual(['network break', 'client ended it']);
    expect(report.ends[0]!.backMs).toBeCloseTo(19_900, -2);
    expect(report.drops).toBe(1);
    expect(report.backWithin).toEqual({ s30: 1, m2: 1, m10: 1 });
  });

  it('finds a moment many dropped at once, by address range, and the ranges that stayed', () => {
    const lines: string[] = [];
    for (let n = 0; n < 12; n++) lines.push(`${at(n)} open 180.191.0.${n} ${WORLD}`);
    for (let n = 0; n < 10; n++) lines.push(`${at(20 + n)} open 136.158.0.${n} ${WORLD}`);
    for (let n = 0; n < 12; n++) lines.push(`${at(1000 + n / 10)} close 180.191.0.${n} ${WORLD} code=1006 up=1 down=1 why=browser`);
    for (let n = 0; n < 12; n++) lines.push(`${at(1150 + n)} open 180.191.0.${n} ${WORLD}`);
    lines.push(`${at(2000)} close 136.158.0.0 ${WORLD} code=1006 up=1 down=1 why=browser`);
    const report = reportOf(parseGatewayLog(lines.sort().join('\n')));
    expect(report.massDrops).toHaveLength(1);
    const mass = report.massDrops[0]!;
    expect(mass).toMatchObject({ dropped: 12, openBefore: 22 });
    expect(mass.droppedRanges).toEqual([['180.191', 12]]);
    expect(mass.keptRanges).toEqual([['136.158', 10]]);
    expect(Math.round(mass.medianBackMs! / 1000)).toBeGreaterThan(140);
    const text = reportText(report);
    expect(text).toContain('12 of 22 online dropped');
    expect(text).not.toContain('180.191.0.'); // a range, never a whole address
  });

  it('lists the rate cuts with what was sent, and the drops by device', () => {
    const report = reportOf(parseGatewayLog([
      `${at(0)} open 1.2.3.4 ${WORLD} dev=android-chrome`,
      `${at(60)} close 1.2.3.4 ${WORLD} code=4004 up=10 down=20 why=rate run=900 runMs=5000 pause=700 types=ff00a1:800 ms=60000 dev=android-chrome`,
    ].join('\n')));
    expect(report.byCause).toEqual([['rate cut', 1]]);
    expect(report.byDevice).toEqual([['android-chrome', { ends: 1, drops: 1 }]]);
    expect(reportText(report)).toContain('run=900 runMs=5000 pause=700 types=ff00a1:800');
  });
});

// 2026-12-25 (review): a client that never pauses and makes up a new type each packet cannot grow the gateway's memory
describe('a run\'s packet types', () => {
  it('keeps the first MAX_RUN_TYPES types and goes on counting those', () => {
    const counts = new Map<number, number>();
    for (let type = 0; type < 100_000; type++) countRunType(counts, type);
    for (let n = 0; n < 5; n++) countRunType(counts, 7);
    expect(counts.size).toBe(MAX_RUN_TYPES);
    expect(counts.get(7)).toBe(6);
    expect(counts.has(MAX_RUN_TYPES)).toBe(false);
    expect(runTypes(counts).startsWith('7:6,')).toBe(true);
  });
});
