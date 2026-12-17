// @vitest-environment jsdom
// Pet Rebirth (owner 2026-12-16): each step byte holds both climbs (low 4 bits the first, high 4 the second); a pet is
// reborn when its D byte has a second step. The server's side: Source/_Common/PetRebirthRules.h.

import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import type { PetData } from '@flyffweb/protocol';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { itemTooltip } from '../src/world/items/itemTooltip';
import { miracleOf } from '../src/world/pets/petCare';
import { availDestParam, availDestParam2, itemIconOf, petBuffIcon, petBuffTooltip, stepValue } from '../src/world/pets/petStatus';
import { petModelIndex } from '../src/world/pets/raisedPet';
import { withRebirthIcons } from '../src/world/pets/rebirthIcons';
import { REBORN_COLOURS, climbStep, isReborn, petGradeLabel, stepsOf } from '../src/world/pets/rebirth';
import { II_TIGER, MI_TIGER_S, PETS, pet, petData, petItem } from './helpers/petData';

const STEPS = [2, 4, 8, 14, 22, 32, 44, 58, 74];
const pets = {
  ...PETS,
  kinds: PETS.kinds.map((k) => (k.kind === 0 ? { ...k, steps: STEPS, dst2: 77, steps2: [1, 1, 2, 3, 4, 6, 9, 11, 14] } : k)),
};
const perfect: PetData = pet({ level: 5, availLevels: [0x11, 0x33, 0x55, 0x77, 0x99, 0] });
const rebornD: PetData = pet({ level: 1, availLevels: [0x11, 3, 5, 7, 9, 0] });
const normal: PetData = pet({ level: 3, availLevels: [1, 3, 5, 0, 0, 0] });

describe('reborn pets (pets/rebirth.ts)', () => {
  it('reads the climb a pet is on and both climbs\' steps', () => {
    expect([isReborn(perfect), isReborn(rebornD), isReborn(normal)]).toEqual([true, true, false]);
    expect(climbStep(perfect, 3)).toBe(5);
    expect(climbStep(rebornD, 1)).toBe(1);
    expect(climbStep(normal, 2)).toBe(3);
    expect([climbStep(perfect, 0), climbStep(perfect, 6)]).toEqual([0, 0]);
    expect(stepsOf(rebornD, 1)).toEqual([1, 3, 5, 7, 9]);
    expect(stepsOf(rebornD, 2)).toEqual([1]);
    expect(stepsOf(normal, 1)).toEqual([1, 3, 5]);
    expect(stepsOf(normal, 2)).toEqual([]);
  });

  it('adds both climbs: a perfect reborn S has twice the stats, a reborn D keeps the old S\'s', () => {
    expect(availDestParam(perfect, pets).param).toBe(300);
    expect(availDestParam(rebornD, pets).param).toBe(152);
    expect(availDestParam2(perfect, pets).param).toBe(60);
    expect(availDestParam2(rebornD, pets).param).toBe(31);
    expect(availDestParam(normal, pets).param).toBe(2 + 8 + 22);
  });

  it('shows the climb it is on: the step values and the miracle window\'s two steps', () => {
    expect(stepValue(rebornD, 1, pets)).toBe(2);
    expect(miracleOf({ level: 3, availLevels: [0x11, 0x23, 0x45, 7, 9, 0] })?.steps).toEqual([2, 4]);
  });

  it('wears the S look at every rank', () => {
    expect(petModelIndex(rebornD, pets)).toBe(MI_TIGER_S);
  });

  it('keeps the awakening on a reborn pet below C, as the server does', () => {
    const base = petData();
    const data = { ...base, pets, texts: new Map([...base.texts, ['TID_GAME_AWAKENNIG_PET_00', { id: 'TID_GAME_AWAKENNIG_PET_00', text: 'UNAWAKENED', color: 0 }]]) };
    const shown = (p: PetData): boolean => JSON.stringify(itemTooltip(petItem(p), data.itemProps.get(II_TIGER)!, data,
      { flag: 'inventory', viewer: null })).includes('UNAWAKENED');
    expect(shown({ ...normal, level: 3 })).toBe(true); // B level
    expect(shown({ ...normal, level: 1 })).toBe(false);
    expect(shown(rebornD)).toBe(true);
  });

  it('names the grade "Lv. D (R)" in the rank\'s colour, with both climbs in the tooltips', () => {
    const data = { ...petData(), pets };
    const item = petItem({ ...rebornD, level: 2, availLevels: [0x11, 0x43, 5, 7, 9, 0] });
    expect(petGradeLabel(item.pet!, data.texts)).toBe('Lv. C (R)');
    expect(petGradeLabel(normal, data.texts)).toBe('B Level');
    expect(REBORN_COLOURS[2]).toEqual([58, 170, 255]);
    const lines = itemTooltip(item, data.itemProps.get(II_TIGER)!, data, { flag: 'inventory', viewer: null });
    const text = lines.map((line) => line.map((run) => run.text).join(''));
    expect(text).toContain('Level : Lv. C (R)');
    const old = text.indexOf('(Lv1/Lv3/Lv5/Lv7/Lv9)');
    expect(old).toBeGreaterThan(-1);
    expect(text[old + 1]).toBe('(Lv1/Lv4)');
    expect(lines[old]!.find((run) => run.text === 'Lv3')?.color).toBe(0x007fff);
    expect(lines[old + 1]!.find((run) => run.text === 'Lv4')?.color).toBe(0x3aaaff);
    expect(petBuffTooltip(item, data.itemProps.get(II_TIGER)!, data).slice(-2)).toEqual(['(Lv1/Lv3/Lv5/Lv7/Lv9)', '(Lv1/Lv4)']);
  });
});

describe('a reborn pet\'s icon (owner 2026-12-17)', () => {
  const tiger = petData().itemProps.get(II_TIGER)!;

  it('is its S picture in the rank\'s shade, in the bag and in the buff bar', () => {
    const ranks = [1, 2, 3, 4, 5].map((level) => pet({ level, availLevels: [0x11, 3, 5, 7, 9, 0] }));
    const own = [1, 2, 3, 4, 5].map((level) => `ui/ownitem/itm_petwhitetiger01_r${level}.png`);
    expect(ranks.map((p) => itemIconOf(petItem(p), tiger))).toEqual(own);
    expect(ranks.map((p) => petBuffIcon(tiger, p))).toEqual(own);
  });

  it('is the game\'s own by level for a pet not reborn', () => {
    expect(itemIconOf(petItem(normal), tiger)).toBe('ui/item/itm_petwhitetiger01_01.png');
    expect(petBuffIcon(tiger, normal)).toBe('ui/item/itm_petwhitetiger01_01.png');
  });

  it('is a picture the client has, for all seven pets and five ranks', () => {
    // Resource/propItem.txt, the IK3_EGG items after the egg
    for (const icon of ['whitetiger01', 'barbarylion01', 'rabbit02', 'ninefox01', 'dragon01', 'eagle01', 'unicorn01']) {
      for (let level = 1; level <= 5; level++) {
        const key = itemIconOf(petItem(pet({ level, availLevels: [0x11, 3, 5, 7, 9, 0] })), { ...tiger, icon: `ui/item/itm_pet${icon}.png` });
        expect(OWN_ICONS.has(key!), key!).toBe(true);
      }
    }
  });
});

describe('the scrolls\' own icons (owner 2026-12-17)', () => {
  const row = (id: number, icon: string): [number, WebItemProp] => [id, { id, name: `Item ${id}`, icon } as WebItemProp];

  it('take the place of the Egg Hatcher\'s and the normal Pet Tamer scrolls\', which keep theirs', () => {
    const props = withRebirthIcons(new Map([
      row(21036, 'ui/item/itm_syssysscrpethatch.png'), row(21030, 'ui/item/itm_syssysscrpetmistake.png'),
      row(20780, 'ui/item/itm_syssysscrpethatch.png'), row(20781, 'ui/item/itm_syssysscrpetmistake.png'),
      row(20782, 'ui/item/itm_syssysscrpetmiracle.png'),
    ]));
    expect([20780, 20781, 20782].map((id) => props.get(id)?.icon)).toEqual([
      'ui/ownitem/rebirth_scroll.png', 'ui/ownitem/rebirth_blessing.png', 'ui/ownitem/rebirth_chance.png',
    ]);
    expect(props.get(20780)?.name).toBe('Item 20780');
    expect(props.get(21036)?.icon).toBe('ui/item/itm_syssysscrpethatch.png');
    expect(props.get(21030)?.icon).toBe('ui/item/itm_syssysscrpetmistake.png');
  });

  it('are pictures the client has, and a catalog without the scrolls stays as it is', () => {
    for (const name of ['scroll', 'blessing', 'chance']) {
      expect(OWN_ICONS.get(`ui/ownitem/rebirth_${name}.png`)).toMatch(/items\/rebirth_[a-z]+\.png$/);
    }
    expect(withRebirthIcons(new Map()).size).toBe(0);
  });
});
