// custom (owner 2026-12-14): the Teleport window places with no free Blinkwing of the game's own (`items/starterBlinkwings.ts`)
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { withStarterBlinkwings } from '../src/world/items/starterBlinkwings';
import { isTravelItem } from '../src/world/items/travelItems';

/** II_SYS_BLI_BLI_DARKON3 as the converted catalog has it, the fields that matter here. */
const darkon3 = {
  id: 4808, name: 'Blinkwing of Darkon 3', description: 'Teleport to Darkon 3', kind2: 22, kind3: 45, packMax: 9999,
  icon: 'ui/item/itm_sysblibliblinkw.png',
} as WebItemProp;

describe('the starter Blinkwings', () => {
  it('adds the seven wings the client packs lack, each usable as the game\'s own', () => {
    const props = withStarterBlinkwings(new Map([[4808, darkon3]]));
    const names = [20510, 20511, 20512, 20513, 20514, 20515, 20516].map((id) => props.get(id)?.name);
    expect(names).toEqual(['Blinkwing of Rhisis Garden', 'Blinkwing of Ivillis', 'Blinkwing of Dead Wilderness',
      'Blinkwing of Volcane Entrance', 'Blinkwing of Aminus', 'Blinkwing of Aminus Hero', 'Blinkwing of Shaduwar']);
    const volcane = props.get(20513)!;
    expect(volcane).toMatchObject({ id: 20513, kind2: 22, packMax: 9999, icon: darkon3.icon,
      description: 'Teleport to the entrance of Volcane' });
    expect(isTravelItem(volcane)).toBe(true);
    expect(props.get(4808)).toBe(darkon3);
  });

  it('keeps a converted row, and adds nothing to a catalog with no Blinkwing to copy', () => {
    const own = { ...darkon3, id: 20510, name: 'from the data' } as WebItemProp;
    expect(withStarterBlinkwings(new Map([[4808, darkon3], [20510, own]])).get(20510)).toBe(own);
    expect(withStarterBlinkwings(new Map()).size).toBe(0);
  });
});
