// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { NearbyItems } from '../src/world/items/nearbyItems';
import { ownGameData } from './helpers/ownState';
import type { GroundItem } from '@flyffweb/protocol';

it('lists known drops inside five metres and keeps buttons stable until they leave', () => {
  const pick = vi.fn(), data = ownGameData();
  const ui = new NearbyItems(data, { url: () => '', sheets: null }, pick);
  const item: GroundItem = { index: 21, pos: [3, 0, 0], angle: 0, scale: 1, item: { objectId: 0, itemId: 21, count: 2 } };
  const items = new Map([[90, item], [91, { ...item, pos: [6, 0, 0] as [number, number, number] }]]);
  ui.update(items, [0, 0, 0]);
  expect(ui.element.hidden).toBe(false);
  const row = ui.element.querySelector<HTMLButtonElement>('button')!;
  expect(row.textContent).toContain('Wooden Sword'); expect(row.textContent).toContain('×2');
  ui.update(items, [0.1, 0, 0]);
  expect(ui.element.querySelector('button')).toBe(row);
  row.click(); expect(pick).toHaveBeenCalledWith(90);
  items.delete(90); ui.update(items, [0, 0, 0]);
  expect(ui.element.hidden).toBe(true);
  ui.dispose();
});

// custom (owner 2026-12-15): Frozen Kebaras. The Aurora Chest drops a raised pet, whose icon goes by its level
it('a raised pet on the ground has the icon of its level (_02: S), as in the bag', () => {
  const data = ownGameData();
  data.itemProps.set(21039, { ...data.itemProps.get(21)!, id: 21039, name: 'White Tiger Cage', kind3: 120, icon: 'ui/item/itm_petwhitetiger01.png' });
  const asked: string[] = [];
  const ui = new NearbyItems(data, { url: (key) => { asked.push(key); return key; }, sheets: null }, () => {});
  const pet = { kind: 0, level: 5, exp: 0, energy: 2000, life: 99, availLevels: [0, 1, 3, 5, 7, 9], name: '' };
  const item: GroundItem = { index: 21039, pos: [0, 0, 0], angle: 0, scale: 1, item: { objectId: 0, itemId: 21039, count: 1, pet } };
  ui.update(new Map([[90, item]]), [0, 0, 0]);
  expect(new Set(asked)).toEqual(new Set(['ui/item/itm_petwhitetiger01_02.png']));
  expect(ui.element.textContent).toContain('White Tiger Cage');
  ui.dispose();
});
