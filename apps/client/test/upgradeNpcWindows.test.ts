// @vitest-environment jsdom
// The Upgrade Specialist's Piercing and Safe Upgrade windows (2026-11-05, items/upgradeNpcWindows.ts): their slots and
// rows, the packets, and the safe upgrade's run (a row each ENCHANT_TIME, 2 s in Neuz; custom 2026-12-08: 1 s for VIP 1-2,
// 0.67 s for VIP 3-4, and a VIP's 15 to 50 tries, ten a page) and its answers.

import { afterEach, describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { ENCHANT_TIME, PiercingWindow, SmeltSafetyWindow, enchantTime, isPierceAble, smeltSafetyLayout } from '../src/world/items/upgradeNpcWindows';
import type { UpgradeNpcHost } from '../src/world/items/upgradeNpcWindows';
import { PIERCING } from '../src/world/items/itemWindowLayouts';
import { itemProp, newVagrant } from './helpers/ownState';
import { GREATER_SMELT, GREATER_SMELT_PROP } from '../src/world/items/newScrolls';

const NULL_ID = 0xffffffff;
const PROPS = new Map<number, WebItemProp>([
  [600, itemProp({ id: 600, kind2: 7, kind3: 18, part: 2, name: 'Suit', icon: 'items/suit.png' })],
  [500, itemProp({ id: 500, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Sword', icon: 'items/sword.png' })],
  [2035, itemProp({ id: 2035, kind2: 19, kind3: 0, part: -1, name: 'Sunstone', icon: 'items/sun.png' })],
  [2036, itemProp({ id: 2036, kind2: 19, kind3: 0, part: -1, name: 'Moonstone', icon: 'items/moon.png' })],
  [10464, itemProp({ id: 10464, kind2: 19, kind3: 0, part: -1, name: 'Scroll of SProtect', icon: 'items/sprot.png' })],
  [10465, itemProp({ id: 10465, kind2: 19, kind3: 0, part: -1, name: 'Scroll of GProtect', icon: 'items/gprot.png' })],
  [10468, itemProp({ id: 10468, kind2: 19, kind3: 0, part: -1, name: 'Scroll of Smelting', icon: 'items/smelt.png' })],
  [2800, itemProp({ id: 2800, kind2: 14, kind3: 0, part: -1, name: 'Potion' })],
  [GREATER_SMELT, GREATER_SMELT_PROP],
]);

afterEach(() => document.body.replaceChildren());

function rig(vip = 0) {
  const own = newVagrant();
  own.gold = 1_000_000;
  [[3, 600, 1], [4, 500, 1], [5, 2035, 5], [6, 2036, 3], [7, 10464, 2], [8, 10465, 2], [9, 10468, 1], [10, 2800, 3]]
    .forEach(([objectId, itemId, count]) => own.inventory!.set(objectId!, { objectId: objectId!, itemId: itemId!, count: count! }));
  const reserved = new Map<number, number>();
  const said: string[] = [];
  const sent: unknown[][] = [];
  const asked: Array<{ tid: string; ok: () => void }> = [];
  let now = 1000, die = false, effect = false;
  const layer = document.createElement('div');
  document.body.append(layer);
  const host: UpgradeNpcHost = {
    own: () => own, props: PROPS, text: (tid) => tid, say: (tid) => void said.push(tid),
    ask: (tid, ok) => void asked.push({ tid, ok }),
    reserve: (id, on) => {
      const n = (reserved.get(id) ?? 0) + (on ? 1 : -1);
      if (n > 0) reserved.set(id, n); else reserved.delete(id);
    },
    reserved: (id) => reserved.get(id) ?? 0,
    dieFlag: (on) => { die = on; }, openBag: () => {}, effect: (on) => { effect = on; },
    sendPiercingSize: (...args) => void sent.push(['piercingSize', ...args]),
    sendSmeltSafety: (...args) => void sent.push(['smeltSafety', ...args]),
    sendExArmor: (...args) => void sent.push(['exArmor', ...args]),
    sayText: (text) => void said.push(text), inSet: (itemId) => itemId !== 703,
    now: () => now,
    vipLevel: () => vip,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  };
  return {
    own, host, reserved, said, sent, asked, layer, die: () => die, effect: () => effect,
    advance: (ms: number) => { now += ms; },
  };
}

describe('isPierceAble (Item.cpp:694-741)', () => {
  it('a suit to 4 sockets, a weapon or a shield to 10, nothing else', () => {
    expect(isPierceAble(PROPS.get(600)!, 3, true)).toBe(true);
    expect(isPierceAble(PROPS.get(600)!, 4, true)).toBe(false);
    expect(isPierceAble(PROPS.get(500)!, 9, true)).toBe(true);
    expect(isPierceAble(PROPS.get(2800)!, 0, true)).toBe(false);
  });
});

describe('PiercingWindow (CWndPiercing)', () => {
  it('the item, a Moonstone and a GProtect in their slots, the cost; OK asks, then PIERCING_SIZE, and it closes', () => {
    const r = rig();
    const piercing = new PiercingWindow(r.host);
    piercing.open();
    expect(r.effect()).toBe(true);
    const window = r.layer.querySelector<HTMLElement>('.hud-piercing')!;
    expect(window.querySelector('.hud-window-title')!.textContent).toBe('Piercing');
    piercing.take(6); // a Moonstone before the item: nothing
    expect(r.reserved.size).toBe(0);
    piercing.take(10); // a potion cannot be pierced
    expect(r.said).toEqual(['TID_PIERCING_POSSIBLE']);
    piercing.take(3);
    piercing.take(6);
    expect([...r.reserved.keys()]).toEqual([3, 6]);
    expect(window.querySelector('[data-control="WIDC_STATIC9"]')!.textContent).toBe('100,000');
    expect([...window.querySelectorAll<HTMLImageElement>('.hud-res-slot img')].map((img) => img.alt)).toEqual(['Suit', 'Moonstone']);
    window.querySelector<HTMLElement>('[data-control="WIDC_OK"]')!.click();
    expect(r.asked.map((a) => a.tid)).toEqual(['TID_PIERCING_ERROR_NOTICE']);
    r.asked[0]!.ok();
    expect(r.sent).toEqual([['piercingSize', 3, 6, NULL_ID, NULL_ID]]);
    expect(piercing.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
    expect(r.effect()).toBe(false);
  });

  it('a worn item is refused; a drop on the Moonstone slot takes only a Moonstone', () => {
    const r = rig();
    r.own.equipmentObjectIds[2] = 3;
    const piercing = new PiercingWindow(r.host);
    piercing.open();
    piercing.take(3);
    expect(r.said).toEqual(['TID_GAME_EQUIPPUT']);
    piercing.take(4);
    piercing.takeAt(1, 7);
    expect(r.said).toEqual(['TID_GAME_EQUIPPUT', 'TID_SBEVE_NOTUSEITEM']);
    piercing.takeAt(2, 8);
    piercing.takeAt(1, 6);
    r.layer.querySelector<HTMLElement>('.hud-piercing [data-control="WIDC_OK"]')!.click();
    r.asked[0]!.ok();
    expect(r.sent).toEqual([['piercingSize', 4, 6, 8, NULL_ID]]);
  });
});

describe('SmeltSafetyWindow (CWndSmeltSafety)', () => {
  it('2026-12-08 (VIP speed): a row each 2 s without VIP, 1 s for VIP 1-2, 0.67 s for VIP 3-4', () => {
    expect(ENCHANT_TIME).toBe(2000);
    expect([0, 1, 2, 3, 4].map((vip) => enchantTime(vip))).toEqual([2000, 1000, 1000, 667, 667]);
    // a VIP 3's run: its first row 667 ms after START
    const r = rig(3);
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    safety.take(4);
    safety.take(5);
    safety.take(7);
    r.layer.querySelector<HTMLElement>('.hud-smelt-safety [data-control="WIDC_BUTTON_START"]')!.click();
    r.advance(667);
    safety.step();
    expect(r.sent).toEqual([]);
    r.advance(1);
    safety.step();
    expect(r.sent).toEqual([['smeltSafety', 4, 5, 7, NULL_ID, NULL_ID]]);
  });

  it('2026-12-08 (VIP tries): no VIP keeps the ten rows and no page line; VIP 1-4 take 15 / 20 / 30 / 50', () => {
    const r = rig();
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('accessory');
    expect(safety.tryCount).toBe(10);
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    expect(window.style.height).toBe('544px');
    expect(window.querySelector('[data-control="WIDC_PAGE"]')).toBeNull();
    for (const [vip, tries] of [[1, 15], [2, 20], [3, 30], [4, 50]] as const) {
      const v = rig(vip);
      const vipSafety = new SmeltSafetyWindow(v.host);
      vipSafety.open('piercing');
      expect(vipSafety.tryCount).toBe(tries);
      const vipWindow = v.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
      expect(vipWindow.style.height).toBe('572px'); // 28 px more for the page line
      expect(vipWindow.querySelector('[data-control="WIDC_PAGE"]')!.textContent).toBe(`Tries 1-10 of ${tries}`);
    }
  });

  it('2026-12-08 (VIP tries): a VIP1 fills 15 rows, ten a page; the page follows the rows filled and run', () => {
    const r = rig(1);
    r.own.inventory!.set(5, { objectId: 5, itemId: 2035, count: 20 });
    r.own.inventory!.set(7, { objectId: 7, itemId: 10464, count: 20 });
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    const box = (id: string) => window.querySelector<HTMLElement>(`[data-control="${id}"]`)!;
    const page = () => box('WIDC_PAGE').textContent;
    const left = box('WIDC_PAGE_LEFT') as HTMLButtonElement, right = box('WIDC_PAGE_RIGHT') as HTMLButtonElement;
    safety.take(4);
    expect(page()).toBe('Tries 1-10 of 15');
    expect([left.disabled, right.disabled]).toEqual([true, false]);
    safety.take(5, true); // Shift: 15 Sunstones, five stay in the bag
    expect(r.reserved.get(5)).toBe(15);
    expect(page()).toBe('Tries 11-15 of 15'); // the last one filled
    expect([left.disabled, right.disabled]).toEqual([false, true]);
    expect([box('MATERIAL4').dataset.try, box('MATERIAL4').dataset.filled, box('MATERIAL4').style.visibility]).toEqual(['15', 'true', '']);
    expect([box('MATERIAL5').style.visibility, box('RESULT5').style.visibility]).toEqual(['hidden', 'hidden']);
    left.click();
    expect(page()).toBe('Tries 1-10 of 15');
    expect(box('MATERIAL5').style.visibility).toBe('');
    safety.take(7, true); // 15 SProtects
    expect(r.reserved.get(7)).toBe(15);
    expect(page()).toBe('Tries 11-15 of 15');
    box('WIDC_BUTTON_START').click(); // the page goes to the run's row
    expect(page()).toBe('Tries 1-10 of 15');
    r.advance(999);
    safety.step();
    expect(r.sent).toEqual([]); // a VIP1's row each 1000 ms
    for (let k = 0; k < 10; k++) {
      r.advance(1001);
      safety.step();
      safety.onResult(2); // failures: the item stays +0, the goal +10 is not met
    }
    expect(r.sent).toHaveLength(10);
    expect(page()).toBe('Tries 11-15 of 15');
    expect(box('RESULT0').dataset.result).toBe(''); // page two's first row: the 11th, not yet answered
    left.click();
    expect(box('RESULT0').dataset.result).toBe('failure');
    expect(box('RESULT9').dataset.result).toBe('failure');
    for (let k = 0; k < 5; k++) {
      r.advance(1001);
      safety.step();
      safety.onResult(2);
    }
    expect(r.sent).toHaveLength(15);
    expect(page()).toBe('Tries 11-15 of 15');
    r.advance(1001);
    safety.step(); // every row used: the run stops itself
    expect(r.sent).toHaveLength(15);
    box('WIDC_BUTTON_START').click();
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR15');
  });

  it("2026-12-08: a late answer reaching the goal as the next row's time is up sends nothing more", () => {
    const r = rig();
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    safety.take(4);
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    const input = window.querySelector<HTMLInputElement>('input')!;
    input.value = '1'; // the goal: +1
    input.dispatchEvent(new Event('input'));
    safety.take(5, true);
    safety.take(7, true); // five Sunstones, two SProtects: two rows
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    r.advance(ENCHANT_TIME - 1);
    safety.step();
    expect(r.sent).toEqual([]);
    r.advance(2);
    safety.step();
    expect(r.sent).toEqual([['smeltSafety', 4, 5, 7, NULL_ID, NULL_ID]]);
    // no answer yet when the next row's time is up: that row was sent, so nothing goes and the clock starts again
    r.advance(ENCHANT_TIME + 1);
    safety.step();
    expect(r.sent).toHaveLength(1);
    // the answer (+1, the goal) in the frame the next row's time is up: the run stops, the second row unsent
    r.advance(ENCHANT_TIME + 1);
    r.own.inventory!.set(4, { ...r.own.inventory!.get(4)!, abilityOption: 1 });
    safety.onResult(1);
    safety.step();
    expect(r.sent).toHaveLength(1);
    expect([r.reserved.get(5), r.reserved.get(7)]).toEqual([4, 1]);
    r.advance(ENCHANT_TIME + 1);
    safety.step();
    expect(r.sent).toHaveLength(1);
  });

  it('Safe Upgrade: the target, the rows filled a piece at a time, START sends a row ENCHANT_TIME on; the answer moves the row on', () => {
    const r = rig();
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    expect(r.die()).toBe(true);
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    expect(window.querySelector('.hud-window-title')!.textContent).toBe('TID_GAME_SMELTSAFETY_NORMAL');
    expect(window.style.width).toBe('372px'); // NORMAL is 32 px wider, for the smelting column; 36 more for the Greater Smelting
    safety.take(5); // a Sunstone is not a target
    expect(r.said).toEqual(['TID_GAME_SMELT_SAFETY_ERROR01']);
    safety.take(4);
    expect(window.querySelector('[data-control="WIDC_NOW_GRADE"]')!.textContent).toBe('0');
    expect(window.querySelector<HTMLInputElement>('input')!.value).toBe('10');
    safety.take(7); // SProtect before a Sunstone: "Missing reagent: Sunstone."
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR03');
    safety.take(5);
    safety.take(5);
    safety.take(7);
    safety.take(9);
    expect(r.reserved.get(5)).toBe(2);
    expect([r.reserved.get(7), r.reserved.get(9)]).toEqual([1, 1]);
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    safety.step();
    expect(r.sent).toEqual([]);
    r.advance(ENCHANT_TIME + 1);
    safety.step();
    expect(r.sent).toEqual([['smeltSafety', 4, 5, 7, 9, NULL_ID]]);
    expect(r.reserved.get(5)).toBe(1);
    expect(r.reserved.has(7)).toBe(false);
    r.own.inventory!.set(4, { ...r.own.inventory!.get(4)!, abilityOption: 1 });
    safety.onResult(1);
    expect(window.querySelector<HTMLElement>('[data-control="RESULT0"]')!.dataset.result).toBe('success');
    expect(window.querySelector('[data-control="WIDC_NOW_GRADE"]')!.textContent).toBe('1');
    // no SProtect for the second row: the run stops itself
    r.advance(ENCHANT_TIME + 1);
    safety.step();
    expect(r.sent).toHaveLength(1);
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR08');
    safety.close();
    expect(r.reserved.size).toBe(0);
    expect(r.die()).toBe(false);
  });

  it('Shift fills a column from the stack (the materials to 10, the scrolls to the materials) and empties the unused (2026-11-05)', () => {
    const r = rig();
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    safety.take(4);
    safety.take(5, true); // five Sunstones: five rows
    expect(r.reserved.get(5)).toBe(5);
    safety.take(7, true); // two SProtects for five rows: two
    expect(r.reserved.get(7)).toBe(2);
    safety.take(5, true); // no Sunstone left: nothing
    expect(r.reserved.get(5)).toBe(5);
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    const dblclick = (control: string, shiftKey: boolean): void => {
      window.querySelector(`[data-control="${control}"]`)!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, shiftKey }));
    };
    dblclick('MATERIAL3', false); // one out: four rows
    expect(r.reserved.get(5)).toBe(4);
    dblclick('MATERIAL0', true); // every unused material out, the scrolls trimmed with them
    expect(r.reserved.has(5)).toBe(false);
    expect(r.reserved.has(7)).toBe(false);
  });

  it('Safe Piercing: Moonstone and GProtect, no smelting column; START with too little gold is refused', () => {
    const r = rig();
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('piercing');
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    expect(window.style.width).toBe('340px'); // 36 px for the Greater Smelting column
    expect(window.querySelector('[data-control="SCROLL2_0"]')).toBeNull();
    // its placeholder icons show before a target, at alpha 75
    expect(window.querySelector<HTMLElement>('[data-control="MATERIAL0"]')!.querySelector<HTMLElement>('.hud-res-slot')!.style.opacity)
      .toBe(String(75 / 255));
    safety.take(4); // the sword: up to 10 sockets
    expect(window.querySelector<HTMLInputElement>('input')!.value).toBe('10');
    safety.take(6);
    safety.take(8);
    r.own.gold = 50_000;
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    expect(r.said).toEqual(['TID_GAME_LACKMONEY']);
    r.own.gold = 500_000;
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    r.advance(ENCHANT_TIME + 1);
    safety.step();
    expect(r.sent).toEqual([['smeltSafety', 4, 6, 8, NULL_ID, NULL_ID]]);
    // a refusal (0) changes nothing: the run waits for STOP
    safety.onResult(0);
    expect(window.querySelector<HTMLElement>('[data-control="RESULT0"]')!.dataset.result).toBe('');
  });
});

describe('Safe Element Upgrade (2026-11-11, CWndSmeltSafety WND_ELEMENT)', () => {
  it('a suit or weapon; the first card chooses the element; SProtect; Smelting (Elements) under 10; max 20', () => {
    const r = rig();
    PROPS.set(3206, itemProp({ id: 3206, kind2: 17, kind3: 37, part: -1, name: 'Flame Card', icon: 'items/flame.png' }));
    PROPS.set(3211, itemProp({ id: 3211, kind2: 17, kind3: 37, part: -1, name: 'River Card', icon: 'items/river.png' }));
    PROPS.set(10489, itemProp({ id: 10489, kind2: 19, kind3: 50, part: -1, name: 'Scroll of Smelting (Elements)', icon: 'items/s2.png' }));
    r.own.inventory!.set(11, { objectId: 11, itemId: 3206, count: 3 });
    r.own.inventory!.set(12, { objectId: 12, itemId: 3211, count: 1 });
    r.own.inventory!.set(13, { objectId: 13, itemId: 10489, count: 2 });
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('element');
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    expect(window.querySelector('.hud-window-title')!.textContent).toBe('TID_GAME_SMELTSAFETY_ELEMENT');
    expect(window.style.width).toBe('372px'); // NORMAL's wide layout
    // SProtect's ghost shows even with no target (DrawListItem :24879-24891)
    expect(window.querySelector('[data-control="SCROLL1_0"] img')).not.toBeNull();
    safety.take(10); // a potion is not a suit or weapon
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR01');
    safety.take(4);
    expect(window.querySelector<HTMLInputElement>('input')!.value).toBe('20');
    safety.take(7); // SProtect before a card
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR17');
    safety.take(11); // the Flame Card chooses fire
    expect(safety.elementCard).toBe(3206);
    safety.take(12); // a River Card now: another element
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR19');
    safety.take(7);
    safety.take(13);
    safety.take(9); // the plain Smelting scroll is not this mode's
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR06');
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    r.advance(ENCHANT_TIME + 1);
    safety.step();
    expect(r.sent).toEqual([['smeltSafety', 4, 11, 7, 13, NULL_ID]]);
    // the answer: fire +1; a River Card is now refused as the item has an element
    r.own.inventory!.set(4, { ...r.own.inventory!.get(4)!, resist: 1, resistOption: 1 });
    safety.onResult(1);
    expect(window.querySelector('[data-control="WIDC_NOW_GRADE"]')!.textContent).toBe('1');
    safety.take(12); // while the run is on nothing goes in
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR12');
    window.querySelector<HTMLElement>('[data-control="WIDC_BUTTON_STOP"]')!.click();
    safety.take(12);
    expect(r.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR18');
    safety.close();
    expect(r.reserved.size).toBe(0);
  });
});

describe('the Scroll of Greater Smelting column (2026-12-07, CUSTOM)', () => {
  const GREATER = 14;
  const MODES = ['normal', 'accessory', 'piercing', 'element'] as const;
  // a ring, an Ultimate sword and its Shining Oricalkum, an XProtect and an AProtect, a Flame Card
  const extra = (r: ReturnType<typeof rig>, greaters = 3): void => {
    PROPS.set(800, itemProp({ id: 800, kind2: 13, kind3: 0, part: -1, name: 'Ring', icon: 'items/ring.png' }));
    PROPS.set(700, itemProp({ id: 700, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Ultimate Sword', icon: 'items/usword.png', referStat1: 2 }));
    PROPS.set(2034, itemProp({ id: 2034, kind2: 19, kind3: 0, part: -1, name: 'Shining Oricalkum', icon: 'items/ori2.png' }));
    PROPS.set(10488, itemProp({ id: 10488, kind2: 19, kind3: 0, part: -1, name: 'Scroll of XProtect', icon: 'items/xprot.png' }));
    PROPS.set(26473, itemProp({ id: 26473, kind2: 19, kind3: 0, part: -1, name: 'Scroll of AProtect', icon: 'items/aprot.png' }));
    PROPS.set(3206, itemProp({ id: 3206, kind2: 17, kind3: 37, part: -1, name: 'Flame Card', icon: 'items/flame.png' }));
    [[GREATER, GREATER_SMELT, greaters], [15, 800, 1], [16, 700, 1], [17, 2034, 3], [18, 10488, 3], [19, 26473, 3], [20, 3206, 3]]
      .forEach(([objectId, itemId, count]) => r.own.inventory!.set(objectId!, { objectId: objectId!, itemId: itemId!, count: count! }));
  };
  const cell = (r: ReturnType<typeof rig>, control: string): HTMLElement =>
    r.layer.querySelector<HTMLElement>(`.hud-smelt-safety [data-control="${control}"]`)!;
  const runRow = (r: ReturnType<typeof rig>, safety: SmeltSafetyWindow): void => {
    r.advance(ENCHANT_TIME + 1);
    safety.step();
  };

  it('the Greater Smelting column exists in every mode', () => {
    const r = rig();
    const safety = new SmeltSafetyWindow(r.host);
    for (const mode of MODES) {
      safety.open(mode);
      for (let i = 0; i < 10; i++) expect(cell(r, `SCROLL3_${i}`), `${mode} SCROLL3_${i}`).not.toBeNull();
      // the column before the result bar
      expect(parseFloat(cell(r, 'RESULT0').style.left)).toBeGreaterThan(parseFloat(cell(r, 'SCROLL3_0').style.left));
      safety.close();
    }
  });

  it('a Greater Smelting is taken at +9 normal, on an ultimate, in accessory, piercing and element mode', () => {
    const cases: Array<[mode: typeof MODES[number], target: number, material: number, level: number]> = [
      ['normal', 4, 5, 9], ['normal', 16, 17, 0], ['accessory', 15, 6, 0], ['piercing', 4, 6, 0], ['element', 4, 20, 0],
    ];
    for (const [mode, target, material, level] of cases) {
      const r = rig();
      extra(r);
      r.own.inventory!.set(target, { ...r.own.inventory!.get(target)!, abilityOption: level });
      const safety = new SmeltSafetyWindow(r.host);
      safety.open(mode);
      safety.take(target);
      safety.take(material);
      safety.take(GREATER);
      expect(r.reserved.get(GREATER), `${mode} ${target}`).toBe(1);
      expect(cell(r, 'SCROLL3_0').dataset.filled).toBe('true');
    }
  });

  it('a 2-stack of Greater Smelting fills only 2 rows', () => {
    const r = rig();
    extra(r, 2);
    r.own.inventory!.set(7, { objectId: 7, itemId: 10464, count: 3 });
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    safety.take(4);
    safety.take(5);
    safety.take(5);
    safety.take(5);
    safety.take(7, true);
    safety.take(GREATER, true);
    expect(r.reserved.get(GREATER)).toBe(2);
    expect([0, 1, 2].map((i) => cell(r, `SCROLL3_${i}`).dataset.filled)).toEqual(['true', 'true', 'false']);
    safety.take(GREATER); // the stack is spent
    expect(r.reserved.get(GREATER)).toBe(2);
    cell(r, 'WIDC_BUTTON_START').click();
    runRow(r, safety);
    safety.onResult(2);
    runRow(r, safety);
    safety.onResult(2);
    runRow(r, safety);
    expect(r.sent).toEqual([
      ['smeltSafety', 4, 5, 7, NULL_ID, GREATER],
      ['smeltSafety', 4, 5, 7, NULL_ID, GREATER],
      ['smeltSafety', 4, 5, 7, NULL_ID, NULL_ID],
    ]);
  });

  it('a double-click takes the last Greater Smelting back', () => {
    const r = rig();
    extra(r);
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('accessory');
    safety.take(15);
    safety.take(6);
    safety.take(19);
    safety.take(GREATER);
    expect(r.reserved.get(GREATER)).toBe(1);
    cell(r, 'SCROLL3_0').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(r.reserved.has(GREATER)).toBe(false);
    expect(cell(r, 'SCROLL3_0').dataset.filled).toBe('false');
    cell(r, 'WIDC_BUTTON_START').click();
    runRow(r, safety);
    expect(r.sent).toEqual([['smeltSafety', 15, 6, 19, NULL_ID, NULL_ID]]);
  });

  it('a Scroll of Smelting never goes in the Greater Smelting column, nor a Greater Smelting in SCROLL2', () => {
    const r = rig();
    extra(r);
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    safety.take(4);
    safety.take(5);
    safety.take(7);
    safety.take(GREATER); // SCROLL2 is empty: it still goes in its own column
    expect(cell(r, 'SCROLL2_0').dataset.filled).toBe('false');
    expect(cell(r, 'SCROLL3_0').dataset.filled).toBe('true');
    safety.take(9);
    expect(cell(r, 'SCROLL2_0').dataset.filled).toBe('true');
    cell(r, 'WIDC_BUTTON_START').click();
    runRow(r, safety);
    expect(r.sent).toEqual([['smeltSafety', 4, 5, 7, 9, GREATER]]);
    // Safe Piercing: the Smelting scroll is refused, not taken in the Greater Smelting column
    const p = rig();
    extra(p);
    const piercing = new SmeltSafetyWindow(p.host);
    piercing.open('piercing');
    piercing.take(4);
    piercing.take(6);
    piercing.take(9);
    expect(p.said.at(-1)).toBe('TID_GAME_SMELT_SAFETY_ERROR06');
    expect(p.reserved.has(9)).toBe(false);
    expect(cell(p, 'SCROLL3_0').dataset.filled).toBe('false');
  });

  it('the placeholder is Greater Smelting at every level', () => {
    for (const [mode, target, level] of [['normal', 4, 0], ['normal', 4, 9], ['normal', 16, 0], ['accessory', 15, 0], ['piercing', 4, 0], ['element', 4, 10]] as const) {
      const r = rig();
      extra(r);
      r.own.inventory!.set(target, { ...r.own.inventory!.get(target)!, abilityOption: level, resistOption: level });
      const safety = new SmeltSafetyWindow(r.host);
      safety.open(mode);
      expect(cell(r, 'SCROLL3_0').querySelector('img'), `${mode} before a target`).toBeNull();
      safety.take(target);
      const icon = cell(r, 'SCROLL3_0').querySelector<HTMLImageElement>('img');
      expect(icon?.alt, `${mode} ${target} +${level}`).toBe('Scroll of Greater Smelting');
      expect(cell(r, 'SCROLL3_0').querySelector<HTMLElement>('.hud-res-slot')!.style.opacity).toBe(String(75 / 255));
      expect(cell(r, 'SCROLL3_0').title).toBe('Scroll of Greater Smelting');
    }
  });
});

describe('PiercingWindow: the Scroll of Greater Smelting slot (2026-12-07, CUSTOM)', () => {
  const GREATER = 14;
  const piercingRig = () => {
    const r = rig();
    r.own.inventory!.set(GREATER, { objectId: GREATER, itemId: GREATER_SMELT, count: 2 });
    const piercing = new PiercingWindow(r.host);
    piercing.open();
    const window = r.layer.querySelector<HTMLElement>('.hud-piercing')!;
    const box = (control: string): HTMLElement => window.querySelector<HTMLElement>(`[data-control="${control}"]`)!;
    const ok = (): void => {
      box('WIDC_OK').click();
      r.asked.at(-1)!.ok();
    };
    return { ...r, piercing, window, box, ok };
  };

  it('a Greater Smelting goes in its own slot, and OK sends it last', () => {
    const r = piercingRig();
    r.piercing.take(3);
    r.piercing.take(6);
    r.piercing.take(8);
    r.piercing.take(GREATER);
    expect(r.reserved.get(GREATER)).toBe(1);
    expect(r.box('WIDC_STATIC10').hasAttribute('data-filled')).toBe(true);
    expect(r.box('WIDC_STATIC10').querySelector('img')!.alt).toBe('Scroll of Greater Smelting');
    r.ok();
    expect(r.sent).toEqual([['piercingSize', 3, 6, 8, GREATER]]);
    expect(r.reserved.size).toBe(0);
  });

  it('a right click on WIDC_STATIC10 empties it, and OK then sends NULL_ID for it', () => {
    const r = piercingRig();
    r.piercing.take(3);
    r.piercing.take(6);
    r.piercing.take(GREATER);
    r.box('WIDC_STATIC10').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(r.reserved.has(GREATER)).toBe(false);
    expect(r.box('WIDC_STATIC10').title).toBe('Scroll of Greater Smelting'); // the empty slot names its scroll
    r.ok();
    expect(r.sent).toEqual([['piercingSize', 3, 6, NULL_ID, NULL_ID]]);
  });

  it('a right click on the item empties all four slots', () => {
    const r = piercingRig();
    r.piercing.take(3);
    r.piercing.take(6);
    r.piercing.take(8);
    r.piercing.take(GREATER);
    expect(r.reserved.get(GREATER)).toBe(1);
    r.box('WIDC_STATIC5').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(r.reserved.size).toBe(0);
  });

  it('a Scroll of Smelting is not taken, nor a Greater Smelting in the GProtect slot', () => {
    const r = piercingRig();
    r.piercing.take(3);
    r.piercing.takeAt(3, 9);
    expect(r.said.at(-1)).toBe('TID_SBEVE_NOTUSEITEM');
    r.piercing.take(9); // a Smelting scroll is no item to pierce either
    expect(r.said.at(-1)).toBe('TID_PIERCING_POSSIBLE');
    r.piercing.takeAt(2, GREATER);
    expect(r.said.at(-1)).toBe('TID_SBEVE_NOTUSEITEM');
    expect([...r.reserved.keys()]).toEqual([3]);
  });

  it('the layout has WIDC_STATIC10 and its label inside the window, over nothing else', () => {
    const rects = new Map(PIERCING.controls.map((control) => [control.id, control.rect]));
    const overlap = (a: readonly number[], b: readonly number[]): boolean => a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;
    const label = PIERCING.controls.find((control) => control.id === 'WIDC_STATIC11');
    expect(label !== undefined && 'text' in label ? label.text : undefined).toBe('Greater Smelting');
    for (const id of ['WIDC_STATIC10', 'WIDC_STATIC11']) {
      const rect = rects.get(id)!;
      expect(rect[0]).toBeGreaterThanOrEqual(0);
      expect(rect[2]).toBeLessThanOrEqual(PIERCING.width);
      expect(rect[3]).toBeLessThanOrEqual(PIERCING.height);
      for (const [other, its] of rects) if (other !== id) expect(overlap(rect, its), `${id} over ${other}`).toBe(false);
    }
    expect(rects.get('WIDC_OK')![1]).toBeGreaterThan(rects.get('WIDC_STATIC10')![3]);
  });
});

describe('custom (owner 2026-12-20): Create Extreme Armor, many tries from one Start (the safe upgrade\'s window)', () => {
  const piece = (id: number, limitLevel: number, name: string): void => {
    PROPS.set(id, itemProp({ id, kind1: 2, kind2: 7, kind3: 18, part: 2, limitLevel, name, icon: `items/${id}.png` }));
  };
  const setUp = () => {
    piece(700, 120, 'Nox Suit');
    piece(701, 129, 'Sylvexa Suit');
    piece(702, 105, 'Old Suit');
    piece(703, 120, 'Loose Suit'); // in no set
    for (const [id, name] of [[2034, 'Shining Oricalkum'], [2029, 'Diamond'], [26970, 'Obsidian Stone'], [10488, 'Scroll of XProtect']] as const) {
      PROPS.set(id, itemProp({ id, kind1: 4, name, icon: `items/${id}.png` }));
    }
    const r = rig();
    const give = (objectId: number, itemId: number, count = 1, abilityOption = 0, ultimate: number[] = []): void => {
      r.own.inventory!.set(objectId, { objectId, itemId, count, abilityOption, ultimate });
    };
    give(20, 700, 1, 10); give(21, 701, 1, 10); give(22, 700, 1, 9); give(23, 702, 1, 10); give(24, 703, 1, 10); give(25, 700, 1, 10, [0]);
    give(30, 2034, 20); give(31, 2029, 20); give(32, 26970, 20); give(33, 10488, 20);
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('extreme');
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    const press = (id: string) => window.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!.click();
    const next = () => { r.advance(ENCHANT_TIME + 1); safety.step(); };
    return { r, safety, window, press, next, sends: () => r.sent.filter((s) => s[0] === 'exArmor') };
  };

  it('takes one +10 set piece of level 120 up, and says why it refuses the rest', () => {
    const { r, safety } = setUp();
    for (const objectId of [22, 23, 24]) safety.take(objectId);
    expect(r.said).toEqual(Array(3).fill('Only +10 set armor of level 120 or higher.'));
    safety.take(25);
    expect(r.said.at(-1)).toBe('That armor is already Extreme.');
    expect(r.reserved.size).toBe(0);
    safety.take(20);
    safety.take(21); // one piece at a time: a second one is not a material
    expect(r.reserved.get(20)).toBe(1);
    expect(r.reserved.has(21)).toBe(false);
  });

  it('has the safe upgrade\'s own Start, Stop and Reset pictures, ten rows of three materials, no goal to set', () => {
    const { window } = setUp();
    const layout = smeltSafetyLayout('extreme').controls;
    const picture = (id: string) => (layout.find((c) => c.id === id) as { picture?: string }).picture;
    expect(['WIDC_BUTTON_START', 'WIDC_BUTTON_STOP', 'WIDC_BUTTON_RESET'].map(picture)).toEqual(['ButtStart.bmp', 'Buttstop.bmp', 'ButtReset.bmp']);
    expect(layout.filter((c) => /^(MATERIAL|SCROLL1_|SCROLL2_|SCROLL3_)\d$/.test(c.id))).toHaveLength(30);
    expect(window.querySelector<HTMLInputElement>('[data-control="WIDC_EDIT_MAX_GRADE"] input, input[data-control="WIDC_EDIT_MAX_GRADE"]')!.disabled).toBe(true);
    // the owner (2026-12-20): no chance shown
    expect(window.textContent).not.toContain('2%');
    expect(window.textContent).not.toContain('Chance');
  });

  it('one Start tries the piece row after row until it is Extreme', () => {
    const { r, safety, press, next, sends } = setUp();
    safety.take(31); // a gem before the piece: nothing to put it in
    safety.take(20);
    safety.take(31); // a gem before an Oricalkum
    expect(r.said.at(-1)).toBe('Put the Shining Oricalkum in first.');
    safety.take(30, true);
    safety.take(32); // the wrong gem for a level 120 piece
    expect(r.said.at(-1)).toBe('This armor takes a Diamond.');
    safety.take(31, true);
    safety.take(33, true);
    expect([30, 31, 33].map((id) => r.reserved.get(id))).toEqual([10, 10, 10]);
    press('WIDC_BUTTON_START');
    next();
    expect(sends()).toEqual([['exArmor', 20, 30, 31, 33]]);
    safety.onExResult(1); // failed
    next();
    expect(sends()).toHaveLength(2);
    r.own.inventory!.get(20)!.ultimate = [0];
    safety.onExResult(0); // made
    expect(r.said.at(-1)).toBe('Nox Suit is now Extreme Armor!');
    next();
    next();
    expect(sends()).toHaveLength(2); // nothing more once it is Extreme
    safety.onResult(1); // the safe upgrade's own answer is not this window's
    expect(sends()).toHaveLength(2);
  });

  it('a level 129 piece takes Obsidian; without a full row Start says what is missing', () => {
    const { r, safety, press, next, sends } = setUp();
    safety.take(21);
    safety.take(30);
    safety.take(32);
    press('WIDC_BUTTON_START'); // no scroll yet
    expect(r.said.at(-1)).toBe('Each try needs a Shining Oricalkum, its gem and a Scroll of XProtect.');
    safety.take(33);
    press('WIDC_BUTTON_START');
    next();
    expect(sends()).toEqual([['exArmor', 21, 30, 32, 33]]);
  });

  it('a refusal stops the run, and closing lets everything go', () => {
    const { r, safety, press, next, sends } = setUp();
    safety.take(20);
    safety.take(30, true);
    safety.take(31, true);
    safety.take(33, true);
    press('WIDC_BUTTON_START');
    next();
    safety.onExResult(2);
    expect(r.said.at(-1)).toBe('The server refused. Stopped.');
    next();
    expect(sends()).toHaveLength(1);
    safety.close();
    expect(r.reserved.size).toBe(0);
  });
});

describe('custom (owner 2026-12-21): Extreme armor goes on to +15, every other piece stops at +10', () => {
  const setUp = () => {
    PROPS.set(700, itemProp({ id: 700, kind1: 2, kind2: 7, kind3: 18, part: 2, limitLevel: 120, name: 'Nox Suit', icon: 'items/700.png' }));
    const r = rig();
    r.own.inventory!.set(40, { objectId: 40, itemId: 700, count: 1, abilityOption: 11, ultimate: [2029] }); // an EX piece at +11
    r.own.inventory!.set(41, { objectId: 41, itemId: 700, count: 1, abilityOption: 10 }); // a plain +10 piece
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    const goal = () => r.layer.querySelector<HTMLInputElement>('.hud-smelt-safety input')!.value;
    return { r, safety, goal };
  };

  it('the goal of an Extreme armor is +15', () => {
    const { safety, goal } = setUp();
    safety.take(40);
    expect(goal()).toBe('15');
  });

  it('the goal of any other piece stays +10', () => {
    const { safety, goal } = setUp();
    safety.take(41);
    expect(goal()).toBe('10');
  });
});

describe('custom (owner 2026-12-23): Safe Upgrade of an Extreme armor takes Shining Oricalkum and the EX Protection Scroll', () => {
  const setUp = (abilityOption = 10) => {
    PROPS.set(700, itemProp({ id: 700, kind1: 2, kind2: 7, kind3: 18, part: 2, limitLevel: 120, name: 'Nox Suit', icon: 'items/700.png' }));
    for (const id of [2034, 10488, 20289, 26971]) PROPS.set(id, itemProp({ id, kind1: 4, icon: `items/${id}.png` }));
    const r = rig();
    const give = (objectId: number, itemId: number, count: number): void => void r.own.inventory!.set(objectId, { objectId, itemId, count });
    r.own.inventory!.set(40, { objectId: 40, itemId: 700, count: 1, abilityOption, ultimate: [0] });
    r.own.inventory!.set(41, { objectId: 41, itemId: 700, count: 1, abilityOption: 5 }); // a plain piece
    give(30, 2034, 5); give(31, 26971, 5); give(32, 20289, 5); give(33, 10488, 5);
    const safety = new SmeltSafetyWindow(r.host);
    safety.open('normal');
    const window = r.layer.querySelector<HTMLElement>('.hud-smelt-safety')!;
    const start = (): void => window.querySelector<HTMLButtonElement>('[data-control="WIDC_BUTTON_START"]')!.click();
    const go = (): unknown[][] => { start(); r.advance(ENCHANT_TIME + 1); safety.step(); return r.sent.filter((s) => s[0] === 'smeltSafety'); };
    return { r, safety, start, go };
  };
  const NEEDS = 'Extreme Armor is upgraded in Safe Upgrade, with Shining Oricalkum and an EX Protection Scroll.';

  it('sends the armor, the Shining Oricalkum and the EX Protection Scroll, with no Greater Smelting', () => {
    const { r, safety, go } = setUp();
    for (const objectId of [40, 30, 31]) safety.take(objectId);
    expect(go()).toEqual([['smeltSafety', 40, 30, 31, NULL_ID, NULL_ID]]);
    expect(r.said).toEqual([]);
  });

  it('and with one, when it is put in', () => {
    const { safety, go } = setUp(14);
    for (const objectId of [40, 30, 31, 32]) safety.take(objectId);
    expect(go()).toEqual([['smeltSafety', 40, 30, 31, NULL_ID, 32]]);
  });

  it('refuses the Sunstone, SProtect and XProtect, says what is missing and what goes first', () => {
    const { r, safety, start } = setUp();
    safety.take(40);
    for (const objectId of [5, 7, 33]) safety.take(objectId);
    expect(r.said.splice(0)).toEqual([NEEDS, NEEDS, NEEDS]);
    safety.take(31);
    safety.take(32);
    expect(r.said.splice(0)).toEqual(Array(2).fill('Put the Shining Oricalkum in first.'));
    safety.take(30);
    start();
    expect(r.said).toEqual(['Each try needs a Shining Oricalkum and an EX Protection Scroll.']);
    expect(r.sent).toEqual([]);
  });

  it('every other piece still takes a Sunstone and SProtect, and neither EX material', () => {
    const { r, safety, go } = setUp();
    safety.take(41);
    safety.take(30);
    safety.take(5);
    safety.take(31);
    expect(r.said.splice(0)).toEqual(Array(2).fill('TID_GAME_SMELT_SAFETY_ERROR06'));
    safety.take(7);
    expect(go()).toEqual([['smeltSafety', 41, 5, 7, NULL_ID, NULL_ID]]);
  });
});
