// The upgrade cursor's flow (2026-11-05): a material starts it, the next bag item is its target, UPGRADE_WAIT_MS later the
// packet goes, 4 s in Neuz (custom 2026-12-08: 2 s for VIP 1-2, 1.33 s for VIP 3-4) (CWndInventory, WndField.cpp:1664-1745, 13284-13583;
// CWndItemCtrl::OnLButtonDown, WndItemCtrl.cpp:723-922).

import { describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { UPGRADE_WAIT_MS, UpgradeCursor, upgradeWaitMs } from '../src/world/items/upgradeCursor';
import { safeTries, upgradeSpeed } from '../src/world/items/upgradeItems';
import { newVagrant, itemProp } from './helpers/ownState';

const SUNSTONE = itemProp({ id: 2035, kind3: 119, part: -1 });
const RANDOM_STR = itemProp({ id: 30012, kind3: 101, part: -1 });
const SWORD = itemProp({ id: 500, kind1: 1, kind2: 2, kind3: 3, part: 10, name: 'Sword' });
const RING = itemProp({ id: 504, kind1: 2, kind2: 13, kind3: 23, part: 16 });
const PROPS = new Map<number, WebItemProp>([[2035, SUNSTONE], [30012, RANDOM_STR], [500, SWORD], [504, RING]]);

function rig(sword: { abilityOption?: number; randomOption?: bigint } = {}, vip = 0) {
  const own = newVagrant();
  own.inventory!.set(3, { objectId: 3, itemId: 2035, count: 5 });
  own.inventory!.set(4, { objectId: 4, itemId: 30012, count: 1 });
  own.inventory!.set(12, { objectId: 12, itemId: 500, count: 1, ...sword });
  own.inventory!.set(13, { objectId: 13, itemId: 504, count: 1 });
  const sent: unknown[] = [];
  const said: string[] = [];
  const boxes: Array<{ tid: string; args: string[]; ok: () => void; cancel: () => void }> = [];
  const effects: boolean[] = [];
  let now = 0;
  let boxOpen = false;
  const cursor = new UpgradeCursor({
    own: () => own, props: PROPS, now: () => now, hasItemBuff: () => false, boxOpen: () => boxOpen,
    say: (tid) => void said.push(tid), sayText: (text) => void said.push(text),
    confirm: (tid, args, ok, cancel) => void boxes.push({ tid, args, ok, cancel }),
    effect: (on) => void effects.push(on),
    send: (packet) => void sent.push(packet),
    vipLevel: () => vip,
  });
  return { cursor, sent, said, boxes, effects, setNow: (t: number) => { now = t; }, setBox: (open: boolean) => { boxOpen = open; } };
}

describe('UpgradeCursor', () => {
  it('custom (owner 2026-12-23): a Sunstone on an Extreme armor says what it takes, with no box and nothing sent', () => {
    const own = newVagrant();
    own.inventory!.set(3, { objectId: 3, itemId: 2035, count: 5 });
    own.inventory!.set(5, { objectId: 5, itemId: 700, count: 1, abilityOption: 11, ultimate: [0] });
    const said: string[] = [], boxes: string[] = [];
    const cursor = new UpgradeCursor({
      own: () => own, props: new Map([[2035, SUNSTONE], [700, itemProp({ id: 700, kind1: 2, kind2: 7, kind3: 18, part: 2 })]]), now: () => 0,
      hasItemBuff: () => false, boxOpen: () => false, say: (tid) => void said.push(tid), sayText: (text) => void said.push(text),
      confirm: (tid) => void boxes.push(tid), effect: () => {}, send: () => { throw new Error('nothing is sent'); },
    });
    cursor.begin(3);
    cursor.pick(5);
    expect(boxes).toEqual([]);
    expect(said).toEqual(['Extreme Armor is upgraded in Safe Upgrade, with Shining Oricalkum and an EX Protection Scroll.']);
    expect(cursor.waitingTarget).toBeNull();
  });

  it('2026-11-11: Shining Oricalkum on the weapon Jewel Setting holds is refused (WndField.cpp:13372-13381)', () => {
    const ORICHALCUM02 = itemProp({ id: 2034, kind3: 119, part: -1 });
    const ULTIMATE = itemProp({ id: 502, kind1: 1, kind2: 2, kind3: 2, part: 10, referStat1: 2 });
    const own = newVagrant();
    own.inventory!.set(3, { objectId: 3, itemId: 2034, count: 2 });
    own.inventory!.set(5, { objectId: 5, itemId: 502, count: 1, abilityOption: 1 });
    const said: string[] = [];
    let held: number | null = 5;
    const cursor = new UpgradeCursor({
      own: () => own, props: new Map([[2034, ORICHALCUM02], [502, ULTIMATE]]), now: () => 0, hasItemBuff: () => true,
      boxOpen: () => false, say: (tid) => void said.push(tid), sayText: () => {}, confirm: (_tid, _args, ok) => ok(), effect: () => {},
      send: () => {}, jewelSettingWeapon: () => held,
    });
    cursor.begin(3);
    cursor.pick(5);
    expect(said).toEqual(['TID_GAME_NOTEQUALITEM']);
    expect(cursor.waitingTarget).toBeNull();
    held = null; // Jewel Setting closed: the weapon takes it
    cursor.begin(3);
    cursor.pick(5);
    expect(cursor.waitingTarget).toBe(5);
  });

  it('2026-12-08 (VIP speed): x1 without VIP, x2 for VIP 1-2, x3 for VIP 3-4; the wait 4000 / 2000 / 1333 ms', () => {
    expect([0, 1, 2, 3, 4].map((vip) => upgradeSpeed(vip))).toEqual([1, 2, 2, 3, 3]);
    expect([0, 1, 2, 3, 4].map((vip) => upgradeWaitMs(vip))).toEqual([4000, 2000, 2000, 1333, 1333]);
    expect([5, -1, 1.5].map((vip) => upgradeSpeed(vip))).toEqual([1, 1, 1]);
    expect(UPGRADE_WAIT_MS).toBe(4000);
  });

  it('2026-12-08 (VIP tries): Safe Upgrade takes 10 tries without VIP, 15 / 20 / 30 / 50 for VIP 1-4', () => {
    expect([0, 1, 2, 3, 4].map((vip) => safeTries(vip))).toEqual([10, 15, 20, 30, 50]);
    expect([5, -1].map((vip) => safeTries(vip))).toEqual([10, 10]);
  });

  it('2026-12-08 (VIP speed): a VIP 1 sends 2000 ms after the pick, a VIP 3 1333 ms after', () => {
    for (const [vip, wait] of [[1, 2000], [3, 1333]] as const) {
      const r = rig({}, vip);
      r.cursor.begin(3);
      r.cursor.pick(12);
      r.setNow(wait - 1);
      r.cursor.step();
      expect(r.sent).toEqual([]);
      r.setNow(wait);
      r.cursor.step();
      expect(r.sent).toEqual([{ packet: 'enchant', first: 12, second: 3 }]);
    }
  });

  it('Sunstone on a sword: the mode, the target, the wait, then ENCHANT (target, material)', () => {
    const r = rig();
    expect(r.cursor.begin(3)).toBe(true);
    expect(r.cursor.active).toBe(true);
    expect(r.effects).toEqual([true]);
    expect(r.cursor.pick(12)).toBe(true);
    expect(r.cursor.active).toBe(false); // RunUpgrade ends the mode at once
    expect(r.cursor.waitingTarget).toBe(12);
    r.setNow(UPGRADE_WAIT_MS - 1);
    r.cursor.step();
    expect(r.sent).toEqual([]);
    r.setNow(UPGRADE_WAIT_MS);
    r.cursor.step();
    expect(r.sent).toEqual([{ packet: 'enchant', first: 12, second: 3 }]);
    expect(r.cursor.waitingTarget).toBeNull();
    expect(r.effects).toEqual([true, false]);
  });

  it('a target it does not take: said, and the mode ends', () => {
    const r = rig();
    r.cursor.begin(3);
    expect(r.cursor.pick(13)).toBe(true);
    expect(r.said).toEqual(['TID_GAME_NOTEQUALITEM']);
    expect(r.cursor.active).toBe(false);
    expect(r.effects).toEqual([true, false]);
    r.setNow(5000);
    r.cursor.step();
    expect(r.sent).toEqual([]);
  });

  it('from +3 the safety box asks first; No ends it, Yes goes on', () => {
    const r = rig({ abilityOption: 3 });
    r.cursor.begin(3);
    r.cursor.pick(12);
    expect(r.boxes.map((b) => b.tid)).toEqual(['TID_GAME_SMELT_SAFETY_CONFIRM_NORMAL']);
    r.boxes[0]!.cancel();
    expect(r.cursor.active).toBe(false);
    expect(r.cursor.waitingTarget).toBeNull();
    r.cursor.begin(3);
    r.cursor.pick(12);
    r.boxes[1]!.ok();
    expect(r.cursor.waitingTarget).toBe(12);
  });

  it("a random scroll asks after the wait, naming the item; Yes sends RANDOMSCROLL", () => {
    const r = rig({ randomOption: 2n });
    r.cursor.begin(4);
    r.cursor.pick(12);
    r.setNow(UPGRADE_WAIT_MS);
    r.cursor.step();
    expect(r.sent).toEqual([]);
    expect(r.boxes.map((b) => [b.tid, b.args])).toEqual([['TID_GAME_RANDOMSCROLL_CONFIRM1', ['Sword']]]);
    r.boxes[0]!.ok();
    expect(r.sent).toEqual([{ packet: 'randomScroll', first: 12, second: 4 }]);
  });

  it('while waiting, another start or pick is refused (TID_MMI_NOTUPGRADE); a cancel ends the mode only', () => {
    const r = rig();
    r.cursor.begin(3);
    r.cursor.pick(12);
    expect(r.cursor.begin(3)).toBe(false);
    expect(r.said).toEqual(['TID_MMI_NOTUPGRADE']);
    r.cursor.cancel(); // BaseMouseCursor: the wait goes on (WndField.cpp:13574-13583)
    r.setNow(UPGRADE_WAIT_MS);
    r.cursor.step();
    expect(r.sent).toHaveLength(1);
  });

  it('a pick with no mode does nothing, and reset clears the wait', () => {
    const r = rig();
    expect(r.cursor.pick(12)).toBe(false);
    r.cursor.begin(3);
    r.cursor.pick(12);
    r.cursor.reset();
    r.setNow(UPGRADE_WAIT_MS);
    r.cursor.step();
    expect(r.sent).toEqual([]);
  });
});
