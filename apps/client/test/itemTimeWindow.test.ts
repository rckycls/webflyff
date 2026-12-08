// @vitest-environment jsdom
// 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): the Item Time window,
// `CWndCommItem` (APP_COMM_ITEM, J): what it lists and in what order (`CWndCommItemCtrl::DrawSM`, `DrawSkill`,
// WndCommItem.cpp:393-720), the times under the names and the tooltips' lines (`OnMouseWndSurface`, :144-359).

import { afterEach, describe, expect, it } from 'vitest';
import type { BuffShown } from '../src/world/buffs';
import type { UiArt } from '../src/world/hud/art';
import { ItemTimeWindow, itemTimeRows } from '../src/world/hud/itemTimeWindow';
import type { ItemTimeItems, ItemTimeState } from '../src/world/hud/itemTimeWindow';

const TEXTS: Readonly<Record<string, string>> = {
  TID_TOOLTIP_ITEMTIME: 'Time Left',
  TID_GAME_COND_USE: 'Takes effect when player dies.',
  TID_GAME_DEMOL_USE: 'Effective after refining',
  TID_TOOLTIP_RETURN_USE: 'Return to your former position.',
  TID_GAME_TIP_ANGEL_PLAIN: 'Heavenly Angel',
  TID_GAME_TOOLTIP_PERMANENTTIME_1: 'No Time Limit',
  TID_TOOLTIP_PERIOD: 'Period',
  TID_TOOLTIP_USE: 'Use : %s',
};
const text = (tid: string): string => TEXTS[tid] ?? '';

type Item = ItemTimeItems extends ReadonlyMap<number, infer I> ? I : never;
const item = (name: string, over: Partial<Item> = {}): Item => ({
  name, icon: `item/${name.toLowerCase().replace(/ /g, '')}.png`, description: `${name} use`, kind1: 0, kind2: 0, kind3: 0,
  circleTime: -1, skillTime: -1, abilityMin: -1, charged: 1, ...over,
});

const ITEMS: ItemTimeItems = new Map<number, Item>([
  [10212, item('Scroll of Haste', { circleTime: 1800 })], // SM mode 4
  [10430, item('Scroll of Blessing')], // SM mode 20 (SM_REVIVAL)
  [10464, item('Scroll of Protection')], // SMELPROT
  [10469, item('Scroll of Return')],
  [20001, item('Fried Fish', { charged: undefined })], // not a cash shop item
  [21000, item('Pet Egg', { kind3: 120 })], // IK3_EGG
  [21001, item('Table', { kind1: 7 })], // IK1_HOUSING
  [21002, item('Ghost', { icon: null })], // no icon
  [26000, item('Angel', { kind3: 95 })], // IK3_ANGEL_BUFF
  [26001, item('Forever Charm', { skillTime: 999_999_999 })],
  [26205, item('ES Scroll A', { skillTime: 7_200_000 })],
  [26206, item('ES Scroll A2')],
  [30000, item('Lucky Box Buff', { kind2: 33 })], // IK2_BUFF2
  [21035, item('Feed Pocket')], // II_SYS_SYS_SCR_PET_FEED_POCKET
  [21100, item('Ticket', { kind3: 122 })], // IK3_TICKET
]);

const buff = (buffType: number, id: number, leftMs: number, totalMs = leftMs): BuffShown => ({ buffType, id, level: 1, leftMs, totalMs });

const STATE: ItemTimeState = {
  sm: [{ type: 20, seconds: 100 }, { type: 4, seconds: 1199 }, { type: 6, seconds: 0 }],
  buffs: [
    buff(3, 30000, 90_000), // BUFF_ITEM2
    buff(0, 26206, 3_723_000, 7_200_000),
    buff(1, 4, 60_000), // a skill's: left out
    buff(4, 10469, 60_000), // BUFF_EQUIP: left out
    buff(0, 26205, 59_000, 7_200_000),
    buff(0, 10469, 5_000),
    buff(0, 10464, 0, 0),
    buff(0, 20001, 10_000),
    buff(0, 21000, 10_000),
    buff(0, 21001, 10_000),
    buff(0, 21002, 10_000),
    buff(0, 26000, 0, 0),
    buff(0, 26001, 0, 0),
  ],
  ticketLeft: null,
  pocketLeft: null,
};

describe('itemTimeRows (DrawSM, DrawSkill)', () => {
  it('lists the SM modes with time by their type, then the item buffs by type and id, one row per ES kind', () => {
    const rows = itemTimeRows(STATE, ITEMS, text);
    expect(rows.map((r) => [r.key, r.name, r.time])).toEqual([
      ['sm:4:10212', 'Scroll of Haste', '19m59s'],
      ['sm:20:10430', 'Scroll of Blessing', 'Takes effect when player dies.'],
      ['buff:0:10464', 'Scroll of Protection', 'Effective after refining'],
      ['buff:0:10469', 'Scroll of Return', 'Return to your former position.'],
      ['buff:0:26000', 'Angel', 'Heavenly Angel'],
      ['buff:0:26001', 'Forever Charm', 'No Time Limit'],
      // the kind's clocks in the map's order (`"%.1d:%.2d:%.2d "` joined by "/ ", :605-611)
      ['es:26205', 'ES Scroll A', '0:00:59 / 1:02:03 '],
      ['buff:3:30000', 'Lucky Box Buff', 'Time Left : 1m30s'],
    ]);
    expect(rows[0]!.icon).toBe('item/scrollofhaste.png');
  });

  it('keeps every item buff the other rules keep for a catalog with no bCharged (converted before 2026-12-08)', () => {
    const rows = itemTimeRows(STATE, ITEMS, text, false);
    expect(rows.map((r) => r.key)).toContain('buff:0:20001');
    expect(rows.map((r) => r.key)).not.toContain('buff:0:21000'); // the egg, still
    expect(rows.map((r) => r.key)).not.toContain('buff:0:21001'); // the housing item, still
    expect(rows.map((r) => r.key)).not.toContain('buff:0:21002'); // no icon, still
  });

  it('gives each row the tooltip lines: the name, its time, its use', () => {
    const rows = new Map(itemTimeRows(STATE, ITEMS, text).map((r) => [r.key, r.tip]));
    // an SM scroll's whole time (dwCircleTime), not what it has left (:300-353)
    expect(rows.get('sm:4:10212')).toEqual(['Scroll of Haste', 'Time Left : 30m', 'Use : Scroll of Haste use']);
    expect(rows.get('sm:20:10430')![1]).toBe('Takes effect when player dies.');
    expect(rows.get('buff:0:10464')![1]).toBe('Effective after refining');
    expect(rows.get('buff:0:26000')![1]).toBe('Heavenly Angel');
    expect(rows.get('buff:0:26001')![1]).toBe('Time Left : No Time Limit');
    expect(rows.get('es:26205')![1]).toBe('Time Left : 2h'); // dwSkillTime / 1000
    expect(rows.get('buff:3:30000')![1]).toBe('Time Left : 1m30s');
  });

  it("shows a ticket's time and Period, the feed pocket's time, nothing for either without one", () => {
    const state: ItemTimeState = { sm: [], buffs: [buff(0, 21035, 0, 0), buff(0, 21100, 0, 0)], ticketLeft: 3600, pocketLeft: 600 };
    expect(itemTimeRows(state, ITEMS, text).map((r) => [r.name, r.time, r.tip[1]])).toEqual([
      ['Feed Pocket', '10m', 'Time Left : 10m'],
      ['Ticket', '1h Period', '1h Period'],
    ]);
    const none = itemTimeRows({ ...state, ticketLeft: null, pocketLeft: null }, ITEMS, text);
    expect(none.map((r) => [r.time, r.tip[1]])).toEqual([['', ''], ['', '']]);
  });

  it('is empty with nothing active', () => {
    expect(itemTimeRows({ sm: [], buffs: [], ticketLeft: null, pocketLeft: null }, ITEMS, text)).toEqual([]);
  });
});

describe('ItemTimeWindow', () => {
  const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
  afterEach(() => document.body.replaceChildren());

  const open = () => {
    const window = new ItemTimeWindow(art, { text: (tid) => (tid === 'TID_TOOLTIP_USE' ? '' : text(tid)), items: ITEMS }, document);
    document.body.append(window.frame.element);
    window.toggle();
    return window;
  };

  it('is the 352 x 256 "Item Duration" window (owner 2026-12-08: wider than V15) with one tab, Time Left, toggled open and closed', () => {
    const window = open();
    expect(window.isOpen).toBe(true);
    expect(window.frame.element.textContent).toContain('Item Duration');
    expect(window.frame.element.querySelector('.hud-item-time-tabs')!.textContent).toBe('Time Left');
    window.toggle();
    expect(window.isOpen).toBe(false);
  });

  it('draws a row per line, icon, blue name and time, and writes only the times again while the list stays', () => {
    const window = open();
    window.update(STATE);
    const rows = [...window.frame.element.querySelectorAll<HTMLElement>('.hud-item-time-row')];
    expect(rows.map((r) => r.querySelector('.hud-item-time-name')!.textContent)).toEqual([
      'Scroll of Haste', 'Scroll of Blessing', 'Scroll of Protection', 'Scroll of Return', 'Angel', 'Forever Charm',
      'ES Scroll A', 'Lucky Box Buff',
    ]);
    expect(rows[0]!.querySelector<HTMLImageElement>('.hud-item-time-icon')!.getAttribute('src')).toBe('/assets/item/scrollofhaste.png');
    window.update({ ...STATE, sm: [{ type: 20, seconds: 99 }, { type: 4, seconds: 1198 }] });
    const again = [...window.frame.element.querySelectorAll<HTMLElement>('.hud-item-time-row')];
    expect(again[0]).toBe(rows[0]);
    expect(again[0]!.querySelector('.hud-item-time-left')!.textContent).toBe('19m58s');
    // the use line falls back to V15's English when the catalog lacks TID_TOOLTIP_USE
    expect(window.rows[0]!.tip[2]).toBe('Use : Scroll of Haste use');
    window.update({ sm: [], buffs: [], ticketLeft: null, pocketLeft: null });
    expect(window.frame.element.querySelectorAll('.hud-item-time-row')).toHaveLength(0);
  });

  it("shows a row's tooltip under the mouse, and a finger's tap shows it and the next hides it", () => {
    const window = open();
    window.update(STATE);
    const row = window.frame.element.querySelector<HTMLElement>('.hud-item-time-row')!;
    const send = (type: string, pointerType: string, target: EventTarget = row) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      target.dispatchEvent(event);
    };
    send('pointerenter', 'mouse');
    const tip = document.querySelector('.hud-item-time-tooltip')!;
    expect(tip.textContent).toContain('Scroll of Haste');
    expect(tip.textContent).toContain('Time Left : 30m');
    send('pointerleave', 'mouse');
    expect(document.querySelector('.hud-item-time-tooltip')).toBeNull();
    send('pointerup', 'touch');
    expect(document.querySelector('.hud-item-time-tooltip')).not.toBeNull();
    send('pointerup', 'touch');
    expect(document.querySelector('.hud-item-time-tooltip')).toBeNull();
  });
});
