// custom (owner 2026-12-22): the chances the Rates page says are the server's own (Resource/ItemUpgrade.lua and the World's
// 10% cut from +4 up, ItemUpgrade.cpp GetGeneralEnchantProb). Skipped where the outer repository's Resource is not there.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SUIT_PIERCING, UPGRADE_CHANCES, WEAPON_PIERCING } from '../src/site/facts';
import { postIds } from '../src/site/chrome';

const lua = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Resource/ItemUpgrade.lua');

/** A Lua list's numbers out of 10,000. */
function table(name: string): number[] {
  const text = readFileSync(lua, 'latin1').replace(/--[^\n]*/g, '');
  const found = new RegExp(`^${name}\\s*=\\s*\\{([^}]*)\\}`, 'm').exec(text);
  if (found === null) throw new Error(`no ${name}`);
  return found[1]!.split(',').map((n) => Number(n.trim()));
}

describe.skipIf(!existsSync(lua))('the odds the site says', () => {
  it('are the upgrade table\'s for +1 to +10, 10% lower from +4 up', () => {
    expect(UPGRADE_CHANCES).toEqual(table('tGeneral').slice(0, 10).map((n, i) => Math.floor(i >= 3 ? n * 0.9 : n) / 100));
  });

  it('are the piercing tables\'', () => {
    expect(WEAPON_PIERCING).toEqual(table('tWeaponProb').map((n) => n / 100));
    expect(SUIT_PIERCING).toEqual(table('tSuitProb').map((n) => n / 100));
  });
});

it('gives each news post its own anchor', () => {
  expect(postIds([{ date: '2026-12-09' }, { date: '2026-12-09' }, { date: '2026-12-04' }])).toEqual(['2026-12-09', '2026-12-09-2', '2026-12-04']);
});
