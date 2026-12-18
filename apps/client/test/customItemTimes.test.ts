import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { withCustomItemTime } from '../src/world/items/customItemTimes';

const velocity = { id: 10432, name: 'Scroll of Velocity', circleTime: 180 } as unknown as WebItemProp;
const other = { id: 10431, name: 'Other scroll', circleTime: 180 } as unknown as WebItemProp;

describe('custom item times', () => {
  it('gives the Scroll of Velocity the server\'s 30 minutes (Resource dwCircleTime 1800)', () => {
    expect(withCustomItemTime(velocity).circleTime).toBe(1800);
  });

  it('leaves every other item as converted', () => {
    expect(withCustomItemTime(other)).toBe(other);
  });
});
