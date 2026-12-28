// custom (owner 2026-12-28): the Scroll of Max Skills (items/maxSkillsScroll.ts).

import { describe, expect, it } from 'vitest';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { MAX_SKILLS, MAX_SKILLS_PROP, withMaxSkillsScroll } from '../src/world/items/maxSkillsScroll';
import { bagConfirm, useConfirm, useOf } from '../src/world/items/premiumItems';

describe('the Scroll of Max Skills', () => {
  it('is item 20786, 100,000,000 penya, and stacks to 9999', () => {
    const prop = withMaxSkillsScroll(new Map()).get(20786)!;
    expect([MAX_SKILLS, prop.name, prop.cost, prop.packMax]).toEqual([20786, 'Scroll of Max Skills', 100000000, 9999]);
  });

  it('is used by a double-click, with no window, target or question', () => {
    expect(useOf(MAX_SKILLS_PROP)).toBe('use');
    expect(useConfirm(MAX_SKILLS_PROP)).toBeNull();
    expect(bagConfirm(MAX_SKILLS_PROP, { revival: false, skillPointsSpent: false, charged: false })).toBeNull();
  });

  it('keeps the row the data sync made from Resource, with its own icon', () => {
    const synced = { ...MAX_SKILLS_PROP, name: 'From Resource', cost: 5, icon: 'ui/item/itm_syssysscrreccur.png' };
    expect(withMaxSkillsScroll(new Map([[MAX_SKILLS, synced]])).get(MAX_SKILLS))
      .toEqual({ ...synced, icon: 'ui/ownitem/maxskills.png' });
  });

  it('has a picture the client has', () => {
    expect(OWN_ICONS.get(MAX_SKILLS_PROP.icon!)).toMatch(/items\/maxskills\.png$/);
  });
});
