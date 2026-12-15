// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import type { GroundItem } from '@flyffweb/protocol';
import { GroundItems } from '../src/world/items/groundItems';
import { ownGameData } from './helpers/ownState';

it('makes ground icons smaller with perspective distance, keeping a usable touch target', () => {
  const ui = new GroundItems(ownGameData(), { url: () => '', sheets: null }, () => {});
  const camera = new PerspectiveCamera(50, 1, .1, 100);
  const items = new Map([[1, { index: 21, scale: 1, pos: [0, 0, 0] as [number, number, number], angle: 0, item: { objectId: 0, itemId: 21, count: 1 } }]]);
  camera.position.set(0, 1, 4); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  ui.update(items, camera);
  const button = ui.element.querySelector('button')!;
  const near = parseFloat(button.style.getPropertyValue('--drop-icon-size'));
  camera.position.set(0, 1, 20); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  ui.update(items, camera);
  const far = parseFloat(button.style.getPropertyValue('--drop-icon-size'));
  expect(near).toBeLessThanOrEqual(28); expect(far).toBeLessThan(near);
  expect(far).toBeGreaterThanOrEqual(8);
  ui.dispose();
});

it("2026-12-11 (CUSTOM): a common drop's pick-up button shows only near the own character", () => {
  const ui = new GroundItems(ownGameData(), { url: () => '', sheets: null }, () => {});
  const camera = new PerspectiveCamera(50, 1, .1, 100);
  camera.position.set(0, 1, 4); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  // item 21 is the Wooden Sword, a white weapon
  const items = new Map([[1, { index: 21, scale: 1, pos: [0, 0, 0] as [number, number, number], angle: 0, item: { objectId: 0, itemId: 21, count: 1 } }]]);
  ui.update(items, camera, 0, [0, 0, 3]);
  const button = ui.element.querySelector('button')!;
  expect(button.hidden).toBe(false);
  ui.update(items, camera, 0, [0, 0, 30]);
  expect(button.hidden).toBe(true);
  ui.dispose();
});

// custom (owner 2026-12-15): Frozen Kebaras. The Aurora Chest drops a raised pet, whose icon goes by its level
it('a raised pet on the ground has the icon of its level (_02: S), as in the bag', () => {
  const data = ownGameData();
  data.itemProps.set(21039, { ...data.itemProps.get(21)!, id: 21039, name: 'White Tiger Cage', kind3: 120, icon: 'ui/item/itm_petwhitetiger01.png' });
  const asked: string[] = [];
  const ui = new GroundItems(data, { url: (key) => { asked.push(key); return key; }, sheets: null }, () => {});
  const pet = { kind: 0, level: 5, exp: 0, energy: 2000, life: 99, availLevels: [0, 1, 3, 5, 7, 9], name: '' };
  const item: GroundItem = { index: 21039, pos: [0, 0, 0], angle: 0, scale: 1, item: { objectId: 0, itemId: 21039, count: 1, pet } };
  ui.update(new Map([[90, item]]), new PerspectiveCamera(50, 1, .1, 100));
  expect(asked).toEqual(['ui/item/itm_petwhitetiger01_02.png']);
  expect(ui.element.querySelector('button')!.getAttribute('aria-label')).toBe('Pick up White Tiger Cage ×1');
  ui.dispose();
});
