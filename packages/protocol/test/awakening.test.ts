import { expect, it } from 'vitest';
import { awakeningOption, awakeningTexts, dstTid, isDstRate } from '../src/index';

// 2026-12-10: the awakening's wording, shared by the game's tooltip and the website's #gm-trades posts. The examples are
// the client tooltip tests' (apps/client/test/itemTooltip.test.ts), from randomoption.cpp's GetParam.
const TEXTS: Record<string, string> = {
  TID_TOOLTIP_STR: 'STR', TID_TOOLTIP_INT: 'INT', TID_TOOLTIP_ATKSPEED: 'Attack Speed', TID_TOOLTIP_MAXHP: 'Max. HP',
};
const tidText = (tid: string): string => TEXTS[tid] ?? '';
/** SetRandomOption's bits for up to three options: 7 bits of DST, a sign bit, 9 bits of value, from bit 8. */
const raw = (...options: Array<[dst: number, adj: number]>): bigint =>
  options.reduce((bits, [dst, adj], i) => bits | (BigInt((dst << 10) | (adj < 0 ? 0x200 : 0) | Math.abs(adj)) << BigInt(8 + 18 * i)), 0n);

it('awakeningTexts: one line per option, as the tooltip words them; none without options', () => {
  expect(awakeningTexts(0x08cfa184b0041400n, tidText)).toEqual(['STR +20', 'Attack Speed +15%', 'Max. HP +250']);
  expect(awakeningTexts(0n, tidText)).toEqual([]);
  expect(awakeningTexts(0x12n, tidText)).toEqual([]); // a random scroll's low byte is no awakening
});

it('awakeningTexts: a minus, and a raw that came as a signed number (the log keeps bigints signed)', () => {
  expect(awakeningTexts(raw([3, -7]), tidText)).toEqual(['INT -7']);
  const safeAndDown = raw([1, 20]) | (1n << 63n) | (1n << 61n); // -10 levels and the Awakening Protection flag on top
  expect(awakeningTexts(BigInt.asIntN(64, safeAndDown), tidText)).toEqual(['STR +20']);
});

it('awakeningOption, isDstRate and dstTid, as the client had them', () => {
  expect(awakeningOption(0x08cfa184b0041400n, 0)).toEqual({ dst: 1, adj: 20 });
  expect(awakeningOption(0n, 0)).toBeNull();
  expect([isDstRate(24), isDstRate(1)]).toEqual([true, false]);
  expect([dstTid(1), dstTid(9999)]).toEqual(['TID_TOOLTIP_STR', undefined]);
});
