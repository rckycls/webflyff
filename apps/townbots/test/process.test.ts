import { describe, expect, it } from 'vitest';
import { processPart } from '../src/process';
import type { TownBotsSettings } from '../src/settings';

const settings = {
  listenPort: 8095, logFile: 'C:/logs/bots.log', stockFile: 'C:/bots/stock.json',
  regions: { a: {}, b: {}, c: {} },
  bots: [{ account: 'x1', home: 'a' }, { account: 'x2', home: 'b' }, { account: 'x3', home: 'c' }],
} as unknown as TownBotsSettings;

describe('processPart', () => {
  it('with no regions given, runs every bot with the settings\' own port and files', () => {
    const part = processPart(settings, {});
    expect(part.bots.map((b) => b.account)).toEqual(['x1', 'x2', 'x3']);
    expect(part).toMatchObject({ listenPort: 8095, logFile: 'C:/logs/bots.log', stockFile: 'C:/bots/stock.json' });
    expect(Object.keys(part.regions)).toEqual(['a', 'b', 'c']);
  });

  it('runs only the bots living in the regions given, with its own port, log and stock file', () => {
    const part = processPart(settings, { regions: 'b,c', port: '8096', log: 'C:/logs/bots-2.log', stock: 'C:/bots/stock-2.json' });
    expect(part.bots.map((b) => b.account)).toEqual(['x2', 'x3']);
    expect(Object.keys(part.regions)).toEqual(['b', 'c']);
    expect(part).toMatchObject({ listenPort: 8096, logFile: 'C:/logs/bots-2.log', stockFile: 'C:/bots/stock-2.json' });
  });

  it('refuses a region the settings do not have, and a port that is not one', () => {
    expect(() => processPart(settings, { regions: 'a,z' })).toThrow(/--regions: z/);
    expect(() => processPart(settings, { regions: 'a', port: 'x' })).toThrow(/--port/);
  });
});
