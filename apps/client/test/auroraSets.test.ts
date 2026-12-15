import type { WebItemModel, WebItemProp } from '@flyffweb/formats';
import { describe, expect, it } from 'vitest';
import { AURORA_SETS, withAuroraSetParts, withAuroraSets } from '../src/world/items/auroraSets';

describe('the Aurora sets', () => {
  it('are eight jobs, 20650-20729, each from its own level 120 set', () => {
    expect(AURORA_SETS.map((p) => p.item)).toEqual([...Array(80).keys()].map((i) => 20650 + i));
    expect(AURORA_SETS[10]!.original).toBe(22426); // Blade's man's helmet
    expect(AURORA_SETS[10]!.name).toBe('Sylvexa Helmet');
    expect(AURORA_SETS[79]!.name).toBe('Cyrelith Set');
  });

  it('are ten ids a job from 20650, a man\'s four parts and box then a woman\'s, made from the level 120 set', () => {
    expect(AURORA_SETS.slice(0, 10).map((p) => p.item)).toEqual([...Array(10).keys()].map((i) => 20650 + i));
    expect(AURORA_SETS.slice(0, 4).map((p) => p.original)).toEqual([22418, 22419, 22420, 22421]);
    expect(AURORA_SETS.slice(5, 9).map((p) => p.original)).toEqual([22422, 22423, 22424, 22425]);
    expect(AURORA_SETS.slice(0, 10).map((p) => p.name)).toEqual([
      'Valkaris Helmet', 'Valkaris Suit', 'Valkaris Gauntlet', 'Valkaris Boots', 'Valkaris Set',
      'Valkenya Helmet', 'Valkenya Suit', 'Valkenya Gauntlet', 'Valkenya Boots', 'Valkenya Set']);
  });

  it('copy the original row under their own name and icon, with no price', () => {
    const suit = { id: 22419, name: 'Cruentus Suit (M)', cost: 1, icon: 'ui/item/itm_mkinset05upper.png' } as WebItemProp;
    const props = withAuroraSets(new Map([[22419, suit]]));
    expect(props.get(20651)).toMatchObject({ id: 20651, name: 'Valkaris Suit', icon: 'ui/item/itm_mkinarupper.png' });
    expect(props.get(20651)).not.toHaveProperty('cost');
  });

  it('wear their own part models', () => {
    const boots: WebItemModel = { id: 22425, part: 29, exclusive: -1, baseIgnore: -1,
      male: 'models/part_fkinset05foot.glb', female: 'models/part_fkinset05foot.glb' };
    expect(withAuroraSetParts(new Map([[22425, boots]])).get(20658)?.female).toBe('models/part_fkinarfoot.glb');
  });
});
