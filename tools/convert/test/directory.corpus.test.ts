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

  it('2026-12-02: the monsters only a GM or an event brings are left out, and what only they give is hidden', () => {
    // Mushmoot (its party quest needs WORMON), GM Lysis, GM Cromiell, Mocomochi, Criminal Wagsaac
    for (const gm of [167, 917, 920, 1100, 670]) expect(dir.monsters[String(gm)]).toBeUndefined();
    // the Shamutra Helmet, the Dretra Sword, the Guardian Box
    expect(dir.hidden).toEqual(expect.arrayContaining([10000, 10200, 26651]));
    for (const id of dir.hidden ?? []) expect(dir.items[String(id)]).toBeUndefined();
    expect(dir.monsters['966']).toMatchObject({ roams: true }); // Rangda
    expect(dir.monsters['963']).toMatchObject({ spawns: [], summonedBy: [964] }); // Nyx, by Captain Nyx
    expect(warnings.filter((w) => w.includes('.rgn was not read'))).toEqual([]);
  });

  it('Mushmoot: Maxitem 25 is filled at the live rate before its Plus Shield rolls (with WORMON on: its party quest is its door)', () => {
    const res = resourceFolder(RESOURCE);
    const wormon = buildItemDirectory({ ...res, worldIni: () => `${res.worldIni() ?? ''}\r\nWORMON\r\n` }, () => {});
    const shield = wormon.items['2015']!.find((s) => s.t === 'drop' && s.m === 167);
    expect(shield).toMatchObject({ raw: 15000000 });
    expect(shield?.t === 'drop' && shield.p[0]).toBeCloseTo(0.00697, 4);
    expect(shield?.t === 'drop' && shield.p[1]).toBeLessThan(1e-6);
  });

  it('Rough Wheelem: its DropKind of shields picks the Plus Shield alone', () => {
    expect(row(2015, 52, 'kind')).toMatchObject({ pick: 1, p: [0.000732816, 0.0723694] });
  });

  it('the Craft Stone: a world-wide drop of 214,800 (2026-12-09 craft-drops: about 1 in 100 at x100) for levels 1-150', () => {
    expect(dir.events.filter((e) => e.item === 20280)).toEqual([{ item: 20280, raw: 214800, minLevel: 1, maxLevel: 150 }]);
    expect(Object.values(dir.monsters).filter((m) => m.killable === true && m.reach === undefined)).toEqual([]);
    // 2026-12-09: an item drops once a kill, so the world-wide lines of an item a monster's own list also has (the
    // craft-drop bosses and giants) are written out for it; no other world-wide line is
    const eventItems = new Set(dir.events.map((e) => e.item));
    let written = 0;
    for (const [item, list] of Object.entries(dir.items)) {
      for (const source of list) {
        if (source.t !== 'drop' || source.event !== true) continue;
        written++;
        expect(eventItems.has(Number(item))).toBe(true);
        expect(list.some((own) => own.t === 'drop' && own.event !== true && own.m === source.m), `${item} ${source.m}`).toBe(true);
      }
    }
    expect(written).toBeGreaterThan(0);
    // Beast Overlord Khan (Wilds, 2026-12-09): each jewelry piece 30 %, each LuzaM 10 %, the Diamond sure, one row each
    expect(dir.monsters['1144']).toMatchObject({ maxItems: 30, noLevelCut: true });
    expect(row(20211, 1144)).toMatchObject({ raw: 6442451, p: [0.003, 0.3] });
    expect(row(20158, 1144)).toMatchObject({ raw: 2147484, p: [0.001, 0.1] });
    expect(dir.items['2033']!.filter((x) => x.t === 'drop' && x.m === 1144 && x.event !== true)).toHaveLength(1);
  });
});
