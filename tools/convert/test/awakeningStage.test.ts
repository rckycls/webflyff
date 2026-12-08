// custom (owner 2026-12-08): the `awakening` stage's table from a small Resource folder written here: the defines from its
// define*.h, the table as the World reads it, and a warning for a stat whose values do not add up to 1,000,000,000.

import { describe, expect, it } from 'vitest';
import { buildRandomOptions } from '../src/awakening/awakeningStage';

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

function folder(files: Record<string, string>) {
  return {
    file: (name: string): Uint8Array | null => (files[name] === undefined ? null : enc(files[name]!)),
    names: (): string[] => Object.keys(files),
  };
}

const DEFINE = '#define DST_STR 1\r\n#define DST_SPEED 11\r\n';

describe('buildRandomOptions', () => {
  it('reads randomoption.inc with the define headers and warns of a stat whose values miss 1,000,000,000', () => {
    const warned: string[] = [];
    const table = buildRandomOptions(folder({
      'defineAttribute.h': DEFINE,
      'randomoption.inc': 'Awakening 35 35 30\r\n{\r\n\tDST_STR 10\r\n\t{\r\n\t\t5 1000000000\r\n\t}\r\n\tDST_SPEED 7\r\n\t{\r\n\t\t5 400000000\r\n\t}\r\n}\r\n',
    }), (source, message) => void warned.push(`${source}: ${message}`));
    expect(table.awakening?.lines).toEqual([35, 35, 30]);
    expect(table.awakening?.stats.map((stat) => [stat.dst, stat.weight])).toEqual([[1, 10], [11, 7]]);
    expect(warned).toEqual(["Resource/randomoption.inc: awakening: DST 11's values add up to 400000000, not 1000000000"]);
  });

  it('throws without the file', () => {
    expect(() => buildRandomOptions(folder({ 'defineAttribute.h': DEFINE }), () => {})).toThrow(/randomoption\.inc not found/);
  });
});
