// @vitest-environment jsdom
// custom (owner 2026-12-07): Hide and Seek in the client: Openg's menu is "Found You!" (hud/moverMenu.ts), and his name
// shows only to a player within 10 m of him (render/nameTags.ts `selfRange`, render/NameTagLayer.ts).
import { describe, expect, it } from 'vitest';
import type { WebNpc } from '@flyffweb/formats';
import { MMI, npcMenuEntries, soleEntry } from '../src/world/hud/moverMenu';
import { nameTagOf, tagOpacity, tagOpacityFor } from '../src/world/render/nameTags';
import { OPENG_NPC, OPENG_TAG_RANGE } from '../src/world/hideSeek/hideSeekData';
import { addedNpc, gameDataOf, moverFrom } from './helpers/movers';

const text = (id: string, textId: number, value: string) => [id, { id, text: value, textId, color: 0xffffffff }] as const;
const TEXTS = new Map([text('TID_MMI_DIALOG', 7000, 'Dialog'), text('TID_MMI_TRADE', 7002, 'Trade')]);
const LUI: WebNpc = { key: 'MaFl_Lui', name: 'Lui', menus: [0, 2] };

describe("Openg's menu", () => {
  it('is Found You! alone (9202, enabled)', () => {
    expect(MMI.HIDE_SEEK_FOUND).toBe(9202);
    expect(npcMenuEntries(OPENG_NPC, TEXTS, false)).toEqual([{ id: 9202, label: 'Found You!', enabled: true }]);
    expect(npcMenuEntries({ ...OPENG_NPC, key: 'mafl_openg' }, TEXTS, false).map((e) => e.id)).toEqual([9202]);
  });

  it('opens as a menu: no sole entry (no Dialog at once)', () => {
    expect(soleEntry(OPENG_NPC, npcMenuEntries(OPENG_NPC, TEXTS, false))).toBeNull();
  });

  it("Lui's entries are unchanged", () => {
    expect(npcMenuEntries(LUI, TEXTS, false).map((e) => e.id)).toEqual([0, 2]);
    expect(npcMenuEntries(LUI, TEXTS, false).some((e) => e.id === MMI.HIDE_SEEK_FOUND)).toBe(false);
    expect(soleEntry({ key: 'x', name: 'X', menus: [] }, npcMenuEntries({ key: 'x', name: 'X', menus: [] }, TEXTS, false))).toBe(MMI.DIALOG);
  });
});

describe("Openg's name tag", () => {
  const colors = { general: 0xfff0f0f0, chaotic: 0xff010203, ready: 0xff040506 };
  const data = gameDataOf({ nameColors: colors });
  const tagOfNpc = (characterKey: string) => nameTagOf(moverFrom(addedNpc(2, 40, { characterKey }), data), undefined, colors, new Map());

  it("Openg's tag carries the 10 m range from the player; another NPC's has none", () => {
    expect(OPENG_TAG_RANGE).toBe(10);
    expect(tagOfNpc('MaFl_Openg')?.selfRange).toBe(10);
    expect(tagOfNpc('MaFl_Lui')).not.toHaveProperty('selfRange');
  });

  it('an Openg tag 9.9 m from the player shows; 10.5 m away, or no player, it does not', () => {
    const openg = { maxDistance: 100, selfRange: OPENG_TAG_RANGE };
    expect(tagOpacityFor(openg, 12, 9.9 * 9.9)).toBeGreaterThan(0);
    expect(tagOpacityFor(openg, 12, 9.9 * 9.9)).toBe(1);
    expect(tagOpacityFor(openg, 12, 10.5 * 10.5)).toBe(0);
    expect(tagOpacityFor(openg, 12, null)).toBe(0);
  });

  it('a normal NPC tag at 50 m is unchanged', () => {
    const lui = { maxDistance: 100 };
    expect(tagOpacityFor(lui, 50, null)).toBe(tagOpacity(50, 100));
    expect(tagOpacityFor(lui, 50, 50 * 50)).toBe(tagOpacity(50, 100));
    expect(tagOpacityFor({ maxDistance: 40 }, 35, 1)).toBe(0.5);
  });
});
