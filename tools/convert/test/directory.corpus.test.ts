// custom (owner 2026-11-24): the item directory's catalog from the server's real Resource folder ($FLYFF_RESOURCE, else the
// outer repo's Resource beside FlyffWeb), checked against the examples worked by hand in docs/2026-11-24-item-directory.md.
// Skipped where there is no Resource folder.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { WebDirSource, WebItemDirectory } from '@flyffweb/formats';
import { buildItemDirectory, resourceFolder } from '../src/directory/directoryStage';

const FLYFFWEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const RESOURCE = process.env.FLYFF_RESOURCE ?? path.join(FLYFFWEB, '..', 'Resource');
const describeResource = existsSync(path.join(RESOURCE, 'propMoverEx.inc')) ? describe : describe.skip;

describeResource('the item directory on the real Resource folder', () => {
  let dir: WebItemDirectory;
  const warnings: string[] = [];
  const row = (item: number, monster: number, t: WebDirSource['t'] = 'drop') =>
    dir.items[String(item)]!.find((s) => s.t === t && 'm' in s && s.m === monster);

  beforeAll(() => {
    dir = buildItemDirectory(resourceFolder(RESOURCE), (s, m) => warnings.push(`${s}: ${m}`));
  });

  it('reads the live rate, and every chance is a probability or unknown', () => {
    expect(dir.itemRate.value).toBe(100); // 2026-11-27 rates x100 (was 10)
    for (const list of Object.values(dir.items)) {
      for (const source of list) {
        const ps = 'p' in source ? (Array.isArray(source.p) ? source.p : [source.p]) : [];
        for (const p of ps) if (p !== null) expect(p >= 0 && p <= 1).toBe(true);
        if ('m' in source) expect(dir.monsters[String(source.m)]).toBeDefined();
      }
    }
  });

  it('Small Aibatt and Aibatt: the Twinkle Stone (300,000,000 and 200,000,000 a roll)', () => {
    expect(row(2950, 20)).toMatchObject({ raw: 300000000, p: [0.139698, 1] });
    expect(row(2950, 21)).toMatchObject({ raw: 200000000, p: [0.0931323, 1] });
  });

  it('Mushmoot: Maxitem 25 is filled at the live rate before its Plus Shield rolls', () => {
    const shield = row(2015, 167);
    expect(shield).toMatchObject({ raw: 15000000 });
    expect(shield?.t === 'drop' && shield.p[0]).toBeCloseTo(0.00697, 4);
    expect(shield?.t === 'drop' && shield.p[1]).toBeLessThan(1e-6);
  });

  it('Rough Wheelem: its DropKind of shields picks the Plus Shield alone', () => {
    expect(row(2015, 52, 'kind')).toMatchObject({ pick: 1, p: [0.000732816, 0.0723694] });
  });

  it('the Craft Stone: a world-wide drop of 6,160 (61,600 before x100: the same chance) for every monster of levels 1-150', () => {
    expect(dir.events.filter((e) => e.item === 20280)).toEqual([{ item: 20280, raw: 6160, minLevel: 1, maxLevel: 150 }]);
    expect(Object.values(dir.monsters).filter((m) => m.killable === true && m.reach === undefined)).toEqual([]);
  });
});
