// 2026-12-14: the board mounts (world/mount/boardMounts.ts): each one mounts as the Grey Wolf Mount does, by its own
// item's buff, and has its item in the catalog.

import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { BOARD_MOUNTS, GOLDEN_MOUNT_SPEED, boardMountOf } from '../src/world/mount/boardMounts';
import { GROUND_MOUNT_ITEM, isGroundMounted, mountItemOf, mountedSpeed, withGroundMount } from '../src/world/mount/groundMount';
import { useRefusal } from '../src/world/items/travelItems';
import { MoverBuffs } from '../src/world/buffs';
import { ObjSta } from '../src/world/sim/constants';

const riding = (item: number) => {
  const buffs = new MoverBuffs();
  buffs.add(0, item, 1, 999_999_999, 0);
  return { buffs, hp: 100, act: { state: ObjSta.STAND as number, stateFlag: 0 } };
};

describe('board mounts', () => {
  it('are 14 and their golden copies, one item each from 20330 to 20357, model 3074 first', () => {
    expect(BOARD_MOUNTS.map((m) => m.item)).toEqual(Array.from({ length: 28 }, (_, i) => 20330 + i));
    for (let i = 0; i < 14; i++) {
      const [plain, golden] = [BOARD_MOUNTS[i]!, BOARD_MOUNTS[i + 14]!];
      expect(plain.model).toBe(`${3074 + i}`);
      expect(golden).toMatchObject({ name: `Golden ${plain.name}`, model: `${plain.model}_gold`, lift: plain.lift });
    }
  });

  it('golden run 15% faster than the others, by their buff', () => {
    const [plain, golden] = [BOARD_MOUNTS[0]!, BOARD_MOUNTS[14]!];
    expect(mountedSpeed(0.1, golden.item) / mountedSpeed(0.1, plain.item)).toBeCloseTo(1.15, 5);
    expect(mountedSpeed(0.1, golden.item)).toBeCloseTo(0.207, 5);
    expect(withGroundMount(new Map<number, WebItemProp>()).get(golden.item)!.adjParams[0]).toBe(GOLDEN_MOUNT_SPEED);
  });

  it('mount by their buff, the wolf still does, and a plain buff does not', () => {
    for (const m of BOARD_MOUNTS) {
      expect(mountItemOf(riding(m.item).buffs)).toBe(m.item);
      expect(isGroundMounted(riding(m.item))).toBe(true);
      expect(boardMountOf(m.item)).toBe(m);
    }
    expect(mountItemOf(riding(GROUND_MOUNT_ITEM).buffs)).toBe(GROUND_MOUNT_ITEM);
    expect(boardMountOf(GROUND_MOUNT_ITEM)).toBeUndefined();
    expect(mountItemOf(riding(20329).buffs)).toBeNull();
  });

  it('are in the catalog with their names and icons, and get off at once', () => {
    const props = withGroundMount(new Map<number, WebItemProp>());
    for (const m of BOARD_MOUNTS) {
      const prop = props.get(m.item)!;
      expect(prop).toMatchObject({ name: m.name, icon: `ui/item/cf_item_${m.model}.png`, permanence: 1, castMs: 1000 });
      expect(useRefusal({ prop, mounted: true } as Parameters<typeof useRefusal>[0])).toBeNull();
    }
  });
});
