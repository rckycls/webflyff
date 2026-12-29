import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { JOB_CARDS, JOB_GEAR_SET_PARTS, withJobCardIcons, withJobGearSetParts } from '../src/world/items/jobGear';

const model = (id: number, name: string): WebItemModel => ({
  id, part: 6, exclusive: -1, baseIgnore: -1, male: `models/part_m${name}.glb`, female: `models/part_f${name}.glb`,
});

describe('the job gear variations (custom, owner 2026-12-29)', () => {
  it('are 40 set parts, five jobs, each worn as its Aurora original', () => {
    expect(JOB_GEAR_SET_PARTS.size).toBe(40);
    // Knight, Ranger, Jester, Psykeeper, Elementor: a man's helmet, suit, gauntlet, boots, then a woman's
    expect([21520, 21523, 21525, 21528].map((id) => JOB_GEAR_SET_PARTS.get(id))).toEqual([20650, 20653, 20655, 20658]);
    expect([21530, 21540, 21550, 21560].map((id) => JOB_GEAR_SET_PARTS.get(id))).toEqual([20680, 20670, 20710, 20720]);
    expect(JOB_GEAR_SET_PARTS.get(21568)).toBe(20728); // the Elementor woman's boots
    // the fifth id of each half (the Aurora set's box) has no variation
    expect([21524, 21529, 21569].map((id) => JOB_GEAR_SET_PARTS.has(id))).toEqual([false, false, false]);
  });

  it("each part takes its original's worn models under its own id", () => {
    const items = withJobGearSetParts(new Map([[20650, model(20650, 'kinarcap')], [20728, model(20728, 'elearfoot')]]));
    expect(items.get(21520)).toEqual({ ...model(20650, 'kinarcap'), id: 21520 });
    expect(items.get(21568)).toEqual({ ...model(20728, 'elearfoot'), id: 21568 });
    expect(items.has(21521)).toBe(false); // an original the data lacks adds nothing
    expect(items.size).toBe(4);
  });

  it('the 16 job cards wear their own icons, and the pictures are there', () => {
    expect(JOB_CARDS.map((c) => [c.id, c.icon])).toEqual([
      [21570, 'ui/ownitem/jobcard_juggernaut.png'], [21571, 'ui/ownitem/jobcard_falcon.png'],
      [21572, 'ui/ownitem/jobcard_viper.png'], [21573, 'ui/ownitem/jobcard_glyph.png'],
      [21574, 'ui/ownitem/jobcard_vanguard.png'], [21575, 'ui/ownitem/jobcard_huntsman.png'],
      [21576, 'ui/ownitem/jobcard_harlequin.png'], [21577, 'ui/ownitem/jobcard_archmage.png'],
      // the weapon cards' B and A grades (owner 2026-12-29): one picture for both, as the original B and A cards have; no gold S
      [21620, 'ui/ownitem/jobcard_juggernaut_plain.png'], [21621, 'ui/ownitem/jobcard_falcon_plain.png'],
      [21622, 'ui/ownitem/jobcard_viper_plain.png'], [21623, 'ui/ownitem/jobcard_glyph_plain.png'],
      [21624, 'ui/ownitem/jobcard_juggernaut_plain.png'], [21625, 'ui/ownitem/jobcard_falcon_plain.png'],
      [21626, 'ui/ownitem/jobcard_viper_plain.png'], [21627, 'ui/ownitem/jobcard_glyph_plain.png'],
    ]);
    expect(JOB_CARDS.filter((c) => !OWN_ICONS.has(c.icon)).map((c) => c.icon)).toEqual([]);
    const card = { id: 21570, name: 'Juggernaut Card (S)', icon: 'ui/item/itm_genmatelecandle.png' } as WebItemProp;
    const other = { id: 3218, name: 'Volcano Card', icon: 'ui/item/itm_genmatelegenerator.png' } as WebItemProp;
    const props = withJobCardIcons(new Map([[21570, card], [3218, other]]));
    expect(props.get(21570)).toEqual({ ...card, icon: 'ui/ownitem/jobcard_juggernaut.png' });
    expect(props.get(3218)).toBe(other);
    expect(props.has(21571)).toBe(false); // a card the catalog lacks is not added
  });
});
