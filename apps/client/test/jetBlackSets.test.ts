// The jet black sets and wing capes (2026-12-19, custom).
import { describe, expect, it } from 'vitest';
import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { withBlackFashion } from '../src/world/items/blackFashion';
import { JET_BLACK, withJetBlackParts, withJetBlackSets } from '../src/world/items/jetBlackSets';
import { wingFit } from '../src/world/render/wingCapes';
import { SERVER_ONLY_ITEMS } from '../../web/src/admin/itemCatalog';

const prop = (id: number, name: string, icon: string, more: Partial<WebItemProp> = {}): WebItemProp =>
  ({ id, name, icon, cost: 9, destParams: [-1, -1, -1], adjParams: [-1, -1, -1], ...more }) as WebItemProp;

describe('the jet black sets', () => {
  it('are 18 sets of four parts and a box each, then the three wing capes, from 20899', () => {
    expect(JET_BLACK.map((p) => p.item)).toEqual([...Array(93).keys()].map((i) => 20899 + i));
    expect(JET_BLACK.filter((p) => p.kind === 'box')).toHaveLength(18);
    expect(JET_BLACK.filter((p) => p.kind === 'cape').map((p) => p.original)).toEqual([20250, 20252, 20253]);
    expect(JET_BLACK.find((p) => p.item === 20899)).toMatchObject({ original: 17045, name: 'Jet Black Kai Hat (M)' });
    expect(JET_BLACK.find((p) => p.item === 20908)).toMatchObject({ original: 17054, name: 'Jet Black Kai Set (F)' });
    expect(JET_BLACK.find((p) => p.item === 20988)).toMatchObject({ original: 16994, name: 'Jet Black Warlord Set (F)' });
  });

  it('give each part +5 all stats and +3% speed under its own name and icon; a cape keeps its stats, a box has none', () => {
    const props = withJetBlackSets(new Map([
      [17045, prop(17045, 'Kai Hat (M)', 'ui/item/itm_mclomartialart01cap.png')],
      [17049, prop(17049, 'Kai Set (M)', 'ui/item/itm_syssysscrbxluck.png')],
      [16678, prop(16678, 'German Gloves (M)', 'ui/item/itm_mclogerman01hand.png')],
      [20252, prop(20252, 'Angelic Wings Cape', 'ui/item/itm_ridridwinangel01.png',
        { model: 'models/item_ridridwinangel01.glb', destParams: [10003, 11, -1], adjParams: [10, 10, -1] })],
    ]));
    expect(props.get(20899)).toMatchObject({ name: 'Jet Black Kai Hat (M)', icon: 'ui/item/itm_mclomartialartbkcap.png',
      destParams: [10003, 11, -1], adjParams: [5, 3, -1] });
    expect(props.get(20899)).not.toHaveProperty('cost');
    expect(props.get(20903)).toMatchObject({ icon: 'ui/item/itm_syssysscrbxluck.png', destParams: [-1, -1, -1] });
    expect(props.get(20921)).toMatchObject({ icon: 'ui/item/itm_mclogerman01hand.png', adjParams: [5, 3, -1] });
    expect(props.get(20990)).toMatchObject({ name: 'Jet Black Angelic Wings Cape', model: 'models/item_ridridwinangelbk.glb',
      icon: 'ui/item/itm_ridridwinangelbk.png', adjParams: [10, 10, -1] });
  });

  it('wear their own models; gloves that are only the hands wear the original', () => {
    const part = (id: number, male: string): WebItemModel => ({ id, part: 27, exclusive: -1, baseIgnore: -1, male, female: null });
    const items = withJetBlackParts(new Map([
      [17046, part(17046, 'models/part_mclomartialart01upper.glb')],
      [16678, part(16678, 'models/part_mclogerman01hand.glb')],
      [16985, part(16985, 'models/part_mclowarlordcap.glb')],
    ]));
    expect(items.get(20900)?.male).toBe('models/part_mclomartialartbkupper.glb');
    expect(items.get(20921)?.male).toBe('models/part_mclogerman01hand.glb');
    expect(items.get(20979)?.male).toBe('models/part_mclowarlblkcap.glb');
  });

  it('the jet black capes sit on the back as their originals', () => {
    for (const name of ['feather', 'angel', 'prophet']) {
      expect(wingFit(`models/item_ridridwin${name}bk.glb`, 'male')).toEqual(wingFit(`models/item_ridridwin${name}01.glb`, 'male'));
      expect(wingFit(`models/item_ridridwin${name}bk.glb`, 'male').back).toBeGreaterThan(0);
    }
  });

  it('the admin panel can send each under the game\'s name', () => {
    const sent = new Map(SERVER_ONLY_ITEMS.map((item) => [item.id, item.name]));
    for (const piece of JET_BLACK) expect(sent.get(piece.item)).toBe(piece.name);
  });

  it('the earlier jet black hairs and mask give the same bonus', () => {
    const props = withBlackFashion(new Map([
      [26354, prop(26354, 'Cactus Hair', 'ui/item/a.png')], [20101, prop(20101, 'Neko Soul Mask', 'ui/item/b.png')],
      [15206, prop(15206, 'Dark Vader Hat (M)', 'ui/item/c.png')],
    ]));
    for (const id of [20896, 20898]) expect(props.get(id)).toMatchObject({ destParams: [10003, 11, -1], adjParams: [5, 3, -1] });
    expect(props.get(20885)).toMatchObject({ destParams: [-1, -1, -1] });
  });
});
