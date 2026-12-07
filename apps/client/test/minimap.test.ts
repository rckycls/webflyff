// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { Minimap, minimapMaskKey, navigatorBig, navigatorPoint } from '../src/world/hud/minimap';
import type { WorldManifest } from '@flyffweb/formats';
const manifest = { name: 'WdTest', size: [30, 30], mapSize: 128, mpu: 4 } as WorldManifest;
it('maps native positive-z north, player center, offset and negative positions', () => {
  expect(navigatorPoint([100, 0, 200], [100, 0, 200], 256, 512)).toEqual({ x: 66, y: 64 });
  expect(navigatorPoint([120, 0, 220], [100, 0, 200], 256, 512)).toEqual({ x: 76, y: 54 });
  expect(navigatorPoint([-10, 0, -20], [-30, 0, -40], 256, 512)).toEqual({ x: 76, y: 54 });
});
it('uses classic zoom bounds, clips markers and supports native category filters without moving the player', () => {
  const ui = new Minimap({ url: key => key, sheets: null }, manifest, 'wdtest', key => key);
  document.body.append(ui.frame.element); ui.open();
  const draw = () => ui.update([700, 0, 700], Math.PI / 2, [
    { id: 2, kind: 'npc', name: 'Pang', pos: [710, 0, 710] },
    { id: 3, kind: 'monster', name: 'Far away', pos: [5000, 0, 5000] },
  ]);
  draw();
  expect(ui.frame.element.querySelectorAll('[data-marker]')).toHaveLength(1);
  expect(ui.frame.element.querySelector<HTMLElement>('.navigator-player')!.style.transform).toContain('90deg');
  for (let i = 0; i < 20; i++) ui.frame.element.querySelector<HTMLButtonElement>('[data-nav=zoom-in]')!.click();
  expect(ui.zoom).toBe(352);
  for (let i = 0; i < 20; i++) ui.frame.element.querySelector<HTMLButtonElement>('[data-nav=zoom-out]')!.click();
  expect(ui.zoom).toBe(128);
  ui.frame.element.querySelector<HTMLButtonElement>('[data-nav=filter]')!.click();
  ui.frame.element.querySelector<HTMLButtonElement>('[data-filter=npc]')!.click(); draw();
  expect(ui.frame.element.querySelectorAll('[data-marker]')).toHaveLength(0);
  ui.dispose();
});
it('places the tiles, a marker and the arrow, and moves them as the player moves and turns', () => {
  const ui = new Minimap({ url: key => key, sheets: null }, manifest, 'wdtest', key => key);
  document.body.append(ui.frame.element); ui.open();
  const pang = { id: 2, kind: 'npc' as const, name: 'Pang', pos: [710, 0, 710] as [number, number, number] };
  const tile = () => ui.frame.element.querySelector<HTMLImageElement>('img[src="minimaps/wdtest/1_1.png"]')!.style;
  const dot = () => ui.frame.element.querySelector<HTMLElement>('[data-marker="2"]')!;
  const arrow = () => ui.frame.element.querySelector<HTMLElement>('.navigator-player')!.style.transform;
  ui.update([700, 0, 700], 0, [pang]);
  // the map is 132 x 128 px; a 512 m tile is 256 px at this zoom
  expect([tile().left, tile().top, tile().width]).toEqual(['-28px', '-98px', '256px']);
  expect([dot().style.left, dot().style.top, dot().title]).toEqual(['69px', '57px', 'Pang']);
  expect(arrow()).toContain('rotate(0deg)');
  // the same again changes nothing; then the player moves 64 m east and turns
  ui.update([700, 0, 700], 0, [pang]);
  expect([tile().left, dot().style.left]).toEqual(['-28px', '69px']);
  ui.update([764, 0, 700], Math.PI, [{ ...pang, name: 'Pang the elder' }]);
  expect([tile().left, tile().top]).toEqual(['-60px', '-98px']);
  expect([dot().style.left, dot().style.top, dot().title]).toEqual(['37px', '57px', 'Pang the elder']);
  expect(arrow()).toContain('rotate(180deg)');
  ui.dispose();
});

it('uses dungeon fog and suppresses outdoor markers indoors', () => {
  const ui = new Minimap({ url: key => key, sheets: null }, { ...manifest, indoor: true }, 'dungeon', () => null);
  document.body.append(ui.frame.element); ui.open();
  ui.update([100, 0, 100], 0, [{ id: 2, kind: 'npc', name: 'Pang', pos: [101, 0, 100] }]);
  expect(ui.frame.element.querySelectorAll('[data-marker]')).toHaveLength(0);
  expect(ui.frame.element.querySelector<HTMLButtonElement>('[data-nav=filter]')!.disabled).toBe(true);
  expect(ui.frame.element.querySelector('.navigator-player')!.hasAttribute('hidden')).toBe(false);
  ui.dispose();
});

// 2026-11-15 (Guild Siege, B5): WI_WORLD_GUILDWAR's mask (WdGuildWar_Mask.dds) over each landscape tile, as big, at alpha
// 200 (CWndNavigator, WndField.cpp:9214-9246, :9903); none elsewhere, none when the converter has not written it.
it('draws the siege mask over every tile in world 202 at 200/255, and nothing when the picture is missing', () => {
  expect(minimapMaskKey(202)).toBe('minimaps/wdguildwar/mask.png');
  expect(minimapMaskKey(1)).toBeNull();
  const siege = { name: 'WdGuildWar', size: [5, 5], mapSize: 128, mpu: 4 } as WorldManifest;
  const ui = new Minimap({ url: key => key, sheets: null }, siege, 'wdguildwar', key => key, document, minimapMaskKey(202));
  document.body.append(ui.frame.element); ui.open();
  ui.update([1291, 0, 1279], 0, []);
  const tile = ui.frame.element.querySelector<HTMLImageElement>('img[src="minimaps/wdguildwar/2_2.png"]')!;
  const masks = ui.frame.element.querySelectorAll<HTMLImageElement>('img[src="minimaps/wdguildwar/mask.png"]');
  expect(masks).toHaveLength(ui.frame.element.querySelectorAll('img:not(.navigator-mask)').length);
  const mask = [...masks].find((m) => m.style.left === tile.style.left && m.style.top === tile.style.top)!;
  expect(mask).toBeDefined();
  expect(mask.style.width).toBe(tile.style.width);
  expect(Number(mask.style.opacity)).toBeCloseTo(200 / 255, 5);
  ui.update([1300, 0, 1279], 0, []);
  expect(mask.style.left).toBe(tile.style.left);
  ui.dispose();
  // the picture not converted (its key not in the index): no mask, no error
  const bare = new Minimap({ url: key => key, sheets: null }, siege, 'wdguildwar', key => (key.endsWith('mask.png') ? null : key), document, minimapMaskKey(202));
  document.body.append(bare.frame.element); bare.open();
  bare.update([1291, 0, 1279], 0, []);
  expect(bare.frame.element.querySelectorAll('.navigator-mask')).toHaveLength(0);
  expect(bare.frame.element.querySelector('img[src="minimaps/wdguildwar/2_2.png"]')).not.toBeNull();
  bare.dispose();
});

// custom (owner 2026-12-08, "Add giant indicator on navigation"): by the mover prop's dwClass, RANK_BOSS 4 is a giant and
// RANK_MIDBOSS 5 and RANK_SUPER 7 bosses (Resource/defineAttribute.h:159-166); every other rank, or none, no mark.
it('tells a giant and a boss by the mover prop\'s rank, and nothing else', () => {
  expect(navigatorBig(4)).toBe('giant');
  expect(navigatorBig(5)).toBe('boss');
  expect(navigatorBig(7)).toBe('boss');
  for (const rank of [-1, 0, 1, 2, 3, 6, 8, undefined]) expect(navigatorBig(rank)).toBeUndefined();
});

it('marks a giant and a boss monster on the Navigator, where a plain monster keeps its dot', () => {
  const ui = new Minimap({ url: key => key, sheets: null }, manifest, 'wdtest', key => key);
  document.body.append(ui.frame.element); ui.open();
  const at = (x: number): [number, number, number] => [700 + x, 0, 700];
  const markers = [
    { id: 2, kind: 'monster' as const, name: 'Aibatt', pos: at(4) },
    { id: 3, kind: 'monster' as const, name: 'Giant Aibatt', pos: at(8), big: 'giant' as const },
    { id: 4, kind: 'monster' as const, name: 'Clockworks', pos: at(12), big: 'boss' as const },
    // only a monster is marked
    { id: 5, kind: 'npc' as const, name: 'Pang', pos: at(16), big: 'giant' as const },
  ];
  const dot = (id: number) => ui.frame.element.querySelector<HTMLElement>(`[data-marker="${id}"]`)!;
  ui.update([700, 0, 700], 0, markers);
  expect(dot(2).dataset.big).toBeUndefined();
  expect(dot(3).dataset.big).toBe('giant');
  expect(dot(4).dataset.big).toBe('boss');
  expect(dot(5).dataset.big).toBeUndefined();
  // placed as every dot is, the giant still a monster (its filter hides it too)
  expect([dot(3).dataset.kind, dot(3).style.left, dot(3).style.top]).toEqual(['monster', '68px', '62px']);
  // the mark follows the marker: gone when it no longer says so, back when it does
  ui.update([700, 0, 700], 0, markers.map(m => (m.id === 3 ? { ...m, big: undefined } : m)));
  expect(dot(3).hasAttribute('data-big')).toBe(false);
  ui.update([700, 0, 700], 0, markers);
  expect(dot(3).dataset.big).toBe('giant');
  ui.frame.element.querySelector<HTMLButtonElement>('[data-nav=filter]')!.click();
  ui.frame.element.querySelector<HTMLButtonElement>('[data-filter=monster]')!.click();
  ui.update([700, 0, 700], 0, markers);
  expect(ui.frame.element.querySelectorAll('[data-big]')).toHaveLength(0);
  ui.dispose();
});
