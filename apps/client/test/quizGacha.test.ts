// custom (owner 2026-11-30): the Quiz Event's reward box in the game data (items/quizGacha.ts).
import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { QUIZ_GACHA_BOX, QUIZ_GACHA_PROP, withQuizGacha } from '../src/world/items/quizGacha';
import { usableFromBag } from '../src/world/items/travelItems';

describe('withQuizGacha', () => {
  it('adds the box as a usable scroll with the Gacha Gacha Box\'s picture', () => {
    const props = withQuizGacha(new Map<number, WebItemProp>());
    expect(props.get(QUIZ_GACHA_BOX)).toMatchObject({
      id: 20283, name: 'OSF Premium Gacha Box', icon: 'ui/item/itm_evebalpbox.png', kind1: 5, kind2: 19, kind3: 50, packMax: 9999,
    });
    expect(QUIZ_GACHA_PROP.description).toMatch(/1 of 25 items, each with the same chance \(4%\)/);
    // the bag sends its use (DOUSEITEM); the World opens it (propGiftbox.inc)
    expect(usableFromBag(QUIZ_GACHA_PROP)).toBe(true);
  });

  it('keeps a converted row when the catalog has one', () => {
    const converted = { ...QUIZ_GACHA_PROP, name: 'Converted' };
    expect(withQuizGacha(new Map([[QUIZ_GACHA_BOX, converted]])).get(QUIZ_GACHA_BOX)?.name).toBe('Converted');
  });
});
