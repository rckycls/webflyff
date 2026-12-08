// custom (owner 2026-12-08): `randomoption.inc` read as the World reads it (inc/randomOption.ts): the blocks' line weights,
// each DST with its weight and its values, negative values, comments, words outside the blocks, a block written twice.

import { describe, expect, it } from 'vitest';
import { FormatError, readRandomOption } from '../src/index';

const DEFINES = new Map<string, number>([['DST_STR', 1], ['DST_ATTACKSPEED', 24], ['DST_HP_MAX', 35]]);

const TABLE = `// a comment the C++ skips
Awakening 35 35 30
{
\tDST_STR\t10
\t{
\t\t5\t600000000\t// five
\t\t20\t400000000
\t}
\tDST_ATTACKSPEED 5
\t{
\t\t500 796474516
\t\t511 203525484
\t}
}

Blessing 50 30 20
{
\tDST_HP_MAX 100
\t{
\t\t-250 250000000
\t\t250 750000000
\t}
}`;

describe('readRandomOption', () => {
  it('reads the line weights, each stat with its weight and its values', () => {
    const table = readRandomOption(TABLE, DEFINES);
    expect(table.version).toBe(1);
    expect(table.awakening).toEqual({
      lines: [35, 35, 30],
      stats: [
        { dst: 1, weight: 10, values: [[5, 600000000], [20, 400000000]] },
        { dst: 24, weight: 5, values: [[500, 796474516], [511, 203525484]] },
      ],
    });
    expect(table.blessing).toEqual({ lines: [50, 30, 20], stats: [{ dst: 35, weight: 100, values: [[-250, 250000000], [250, 750000000]] }] });
    expect(table.systemPet).toBeNull();
    expect(table.eatPet).toBeNull();
  });

  it('skips words outside the blocks, and adds a block written twice to the first (its lines the last ones)', () => {
    const text = `Unknown 1 2 3\nAwakening 1 1 1 { DST_STR 1 { 5 1000000000 } }\nAwakening 2 2 2 { DST_HP_MAX 3 { 250 1000000000 } }`;
    const table = readRandomOption(text, DEFINES);
    expect(table.awakening?.lines).toEqual([2, 2, 2]);
    expect(table.awakening?.stats.map((stat) => stat.dst)).toEqual([1, 35]);
  });

  it('reads an empty block and a stat without values', () => {
    expect(readRandomOption('EatPet 1 0 0 { }', DEFINES).eatPet).toEqual({ lines: [1, 0, 0], stats: [] });
    expect(readRandomOption('SystemPet 1 0 0 { DST_STR 4 { } }', DEFINES).systemPet?.stats).toEqual([{ dst: 1, weight: 4, values: [] }]);
  });

  it('fails on a block without its brace, naming the file', () => {
    expect(() => readRandomOption('Awakening 35 35 30 DST_STR', DEFINES, 'randomoption.inc')).toThrow(FormatError);
    expect(() => readRandomOption('Awakening 35 35 30 { DST_STR 10 5 }', DEFINES)).toThrow(/expected '\{' after DST 1's weight/);
  });
});
