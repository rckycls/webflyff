// custom (owner 2026-12-22): the chances the Rates page says are the server's own (Resource/ItemUpgrade.lua and the World's
// 10% cut from +4 up, ItemUpgrade.cpp GetGeneralEnchantProb). Skipped where the outer repository's Resource is not there.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { VIP_CORAL_ISLE_RUNS, VIP_DAILY_DUNGEON_RUNS, VIP_WEEKLY_DUNGEON_RUNS } from '@flyffweb/protocol';
import { FEATURES, SUIT_PIERCING, UPGRADE_CHANCES, WEAPON_PIERCING } from '../src/site/facts';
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

// custom (owner 2026-12-28, Coral Isle opens): the site's dungeons and runs are the server's (Resource/RunDungeon.lua)
const dungeonLua = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Resource/RunDungeon.lua');

describe.skipIf(!existsSync(dungeonLua))('the dungeons the site says', () => {
  const blocks = existsSync(dungeonLua)
    ? readFileSync(dungeonLua, 'latin1').replace(/--(?![{}])[^\n]*/g, '').split(/^(?=AddRunDungeon\()/m).filter((block) => block.startsWith('AddRunDungeon('))
    : [];
  const name = (block: string): string => /SetName\(\s*"([^"]+)"/.exec(block)![1]!;
  const clears = (dungeon: string): number[] =>
    /SetVipClears\(([^)]*)\)/.exec(blocks.find((block) => name(block) === dungeon)!)![1]!.split(',').map((n) => Number(n.trim()));

  it('are all those players can enter', () => {
    const open = blocks.filter((block) => !/SetClosed\(\s*true/.test(block)).map(name);
    expect(open).toContain('Coral Isle');
    const points = FEATURES[0]!.points.join(' | ');
    for (const dungeon of open) expect(points).toContain(dungeon);
  });

  it('have the runs the VIP page gives each level', () => {
    expect(clears('Dark Ivillis')).toEqual([...VIP_DAILY_DUNGEON_RUNS]);
    expect(clears('Coral Isle')).toEqual([...VIP_CORAL_ISLE_RUNS]);
    expect(clears('Frozen Kebaras')).toEqual([...VIP_WEEKLY_DUNGEON_RUNS]);
    expect(clears('Saint Morning Circus')).toEqual([...VIP_WEEKLY_DUNGEON_RUNS]);
  });
});

it('gives each news post its own anchor', () => {
  expect(postIds([{ date: '2026-12-09' }, { date: '2026-12-09' }, { date: '2026-12-04' }])).toEqual(['2026-12-09', '2026-12-09-2', '2026-12-04']);
});

// custom (owner 2026-12-29): the Combine Stone drops where the Transfer Stones do; the Rates page says so on the Coral Isle card
it('names both stones a Coral Isle Hard Platinum reward can hold', () => {
  const rates = readFileSync(fileURLToPath(new URL('../src/site/rates.ts', import.meta.url)), 'utf8');
  expect(rates).toContain('an Iced Vampire weapon or a raised pet and, on Hard, a Transfer Stone or a Combine Stone.');
});
