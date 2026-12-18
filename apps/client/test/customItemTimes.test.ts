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

  it('custom (owner 2026-12-19): FLY, FOR and FUN last 1 hour: +30 speed, +500 defense, +600 attack (Resource/propItem.txt)', () => {
    const buff = (id: number, adj: number) => withCustomItemTime({ id, skillTime: 3600000, adjParams: [adj, -1, -1], description: 'V15' } as unknown as WebItemProp);
    expect([buff(26666, 15), buff(26667, 150), buff(26668, 200)].map((p) => [p.skillTime, p.adjParams, p.description])).toEqual([
      [3600000, [30, -1, -1], 'Increases your movement speed by 30% for 1 hour.'],
      [3600000, [500, -1, -1], 'Increases your Defense Power by 500 for 1 hour.'],
      [3600000, [600, -1, -1], 'Increases your Attack Power by 600 for 1 hour.'],
    ]);
  });
});
