// The personal shop's rules (2026-11-10, docs/superpowers/specs/2026-11-10-personal-shop-research.md §2-§6): what Neuz's
// shop windows check before they send, as pure functions.
//
//   CWndVendor::OnChildNotify      _Interface/WndVendor.cpp:242-465     the drop on a slot (:250-300), OK (:308-379)
//   CWndRegVend::OnChildNotify     _Interface/WndRegVend.cpp:272-349    the registration's count, price and gold check
//   CWndVendorCtrl::OnDraw         _Interface/WndVendorCtrl.cpp:79-233  the slots' places, names, prices and colours
//   CWndWorld::OnLButtonDown       _Interface/WndWorld.cpp:7019-7048    the click that opens another's shop (2026-11-24:
//                                                                       its reach from the character, `SHOP_REACH`)

import { MAX_VENDOR_REVISION, MAX_VENDITEM } from '@flyffweb/protocol';

/** The slots the V8+ window shows (`MAX_VENDOR_REVISION`, ProjectCmn.h:41). */
export const VENDOR_SLOTS = MAX_VENDOR_REVISION;
export { MAX_VENDITEM };
/** The cap on the bag's penya and the shop's prices together (WndVendor.cpp:332, WndRegVend.cpp:326). */
export const MAX_TOTAL_GOLD = 2_100_000_000;
/** `INT_MAX`: the price is read as 64 bits and capped (WndRegVend.cpp:290-294). */
export const MAX_PRICE = 0x7fffffff;
/** The shop's name in bytes: 6 to 32 (`__RULE_0615`, WndVendor.cpp:351-353). */
export const MIN_NAME = 6;
export const MAX_NAME = 32;
/**
 * 2026-11-24 (owner, shop-chat-fixes): a click or tap on a seller asks for its shop at once within this distance of the
 * character (3-D, metres), the reach of V15's mover menu (`ShowMoverMenu`'s `fDistSq < 20.0f * 20.0f`, WndWorld.cpp:6527-6531).
 * Farther, the character walks to the seller first (vendor/personalShop.ts). Neuz measured `m_fDistCamera < 20` from the
 * camera (WndWorld.cpp:7019-7048), which sits 16 m behind the character at the default zoom (`4 + m_fZoom * 2`, backCamera.ts),
 * up to 18 m zoomed out: a seller 5 m in front of it was out of reach
 * while one 10 m to its side was not, so the same click opened the shop or not as the camera turned. The world server takes
 * the query from any distance (`CDPSrvr::OnQueryPVendorItem`, DPSrvr.cpp:7017-7050).
 */
export const SHOP_REACH = 20;
/**
 * The walk to a seller out of reach: `SetDestObj( seller, APPROACH_RANGE )`, the arrival range the rules and the server
 * both stop at (`IsRangeObj`: the distance under 0.8 of each radius plus the range), 4 m inside the reach for the radii.
 */
export const APPROACH_RANGE = SHOP_REACH - 4;

/** Whether a seller at `seller` is within `SHOP_REACH` of the character at `own` (3-D, as the menu's `D3DXVec3LengthSq`). */
export function inShopReach(own: readonly number[], seller: readonly number[]): boolean {
  const dx = own[0]! - seller[0]!, dy = own[1]! - seller[1]!, dz = own[2]! - seller[2]!;
  return dx * dx + dy * dy + dz * dz < SHOP_REACH * SHOP_REACH;
}
/** `IK3_CLOAK`, `IK3_QUEST` (Resource/defineItemkind.h:92, :118); `CItemElem::expired` (`m_byFlag`, Item.h:119). */
const IK3_CLOAK = 24;
const IK3_QUEST = 43;
const ITEM_EXPIRED = 0x01;
/** `MAX_VENDOR_ITEM_TEXT_EXTENT` (WndVendorCtrl.cpp:77): a slot's name is cut to 108 px. */
export const NAME_EXTENT = 108;

/** A registered item of the own shop: its bag object id, the count up for sale (`SetExtra`) and the unit price (`m_nCost`). */
export interface OwnSlot {
  objectId: number;
  count: number;
  cost: number;
  /** 2026-12-14 (vendor-currency): 0 penya, 1 Perin, 2 Red Chips. */
  currency: number;
}

/**
 * The top left of slot `i`'s icon in the shop window's client area: the control at (5, 60) (WndVendor.cpp:82), column `i % 2`
 * at x 15 or 235, row `i / 2` at `row * 32 + 8 + row * 4` (WndVendorCtrl.cpp:172-180).
 */
export function slotPoint(i: number): { x: number; y: number } {
  const row = Math.trunc(i / 2);
  return { x: 5 + (i % 2 === 0 ? 15 : 235), y: 60 + row * 36 + 8 };
}

/** The price's colour by its size (WndVendorCtrl.cpp:142-152). */
export function priceColor(cost: number, currency = 0): number {
  if (currency === PERIN) return 0xff9a5b00;
  if (currency === CHIP) return 0xffb00040;
  if (cost >= 1_000_000_000) return 0xff990099;
  if (cost >= 100_000_000) return 0xffcc0303;
  if (cost >= 10_000_000) return 0xffff6600;
  if (cost >= 1_000_000) return 0xff3333ff;
  if (cost >= 100_000) return 0xff009900;
  return 0xff000000;
}

/** `GetNumberFormatEx`: the thousands with commas (the English format; the Korean one is LANG_KOR's). */
export const withCommas = (n: number): string => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/**
 * 2026-11-14 (owner): a price short enough for a phone's 5 x 2 grid cell: whole under 10,000 (with commas), then K, M and B
 * with one decimal where it is not .0, cut, never rounded up (1,999,999 is "1.9M"). The whole price shows on a tap.
 */
export function shortPrice(cost: number): string {
  const n = Math.max(0, Math.trunc(cost));
  if (n < 10_000) return withCommas(n);
  const unit = (size: number, mark: string): string => {
    const tenths = Math.trunc(n / (size / 10));
    return tenths % 10 === 0 || tenths >= 1000 ? `${Math.trunc(tenths / 10)}${mark}` : `${(tenths / 10).toFixed(1)}${mark}`;
  };
  if (n < 1_000_000) return unit(1_000, 'K');
  if (n < 1_000_000_000) return unit(1_000_000, 'M');
  return unit(1_000_000_000, 'B');
}

/**
 * A slot's name (WndVendorCtrl.cpp:82-114): "name +N" for an upgraded item, cut letter by letter once it is wider than
 * 108 px, the part that fits followed by "...".
 */
export function slotName(name: string, abilityOption: number, width: (text: string) => number): string {
  const full = abilityOption > 0 ? `${name} +${abilityOption}` : name;
  if (width(full) <= NAME_EXTENT) return full;
  let fits = '';
  for (const letter of full) {
    if (width(fits + letter) > NAME_EXTENT) break;
    fits += letter;
  }
  return `${fits}...`;
}

/**
 * Whether a bag item may go on the shop (WndVendor.cpp:250-300): not a quest item, not expired, not held already
 * (`IsUsingItem`), not worn. (A guild cloak is refused too; the browser does not keep `m_idGuild`, so the server's own
 * refusal stands for it: DPSrvr.cpp:7155-7156.)
 */
export function canPutUp(item: { objectId: number; count: number; flag?: number }, kind3: number | undefined, held: boolean, worn: boolean): boolean {
  if (kind3 === IK3_QUEST) return false;
  if (((item.flag ?? 0) & ITEM_EXPIRED) !== 0) return false;
  if (held || worn) return false;
  return item.count > 0;
}

/** Whether a guild cloak (the client's check, for a caller that knows the guild). */
export const isGuildCloak = (kind3: number | undefined, guildId: number): boolean => kind3 === IK3_CLOAK && guildId !== 0;

/**
 * The bag's penya plus every registered price times its count, added as Neuz's `int` adds them (it wraps past
 * 2,147,483,647: WndVendor.cpp:321-330, WndRegVend.cpp:308-316).
 */
export function vendorGold(gold: number, slots: readonly (OwnSlot | null)[]): number {
  let total = gold | 0;
  // 2026-12-14: a Perin or chip price brings no penya
  for (const slot of slots) if (slot !== null && !slot.currency) total = (total + Math.imul(slot.cost, slot.count)) | 0;
  return total;
}

/** OK's gold check (WndVendor.cpp:332): the total must be over 0 and under 2,100,000,000. */
export const openGoldOk = (gold: number, slots: readonly (OwnSlot | null)[]): boolean => {
  const total = vendorGold(gold, slots);
  // 2026-12-14: a shop of Perin or chip prices alone opens with no penya in the bag
  return (total > 0 || slots.some((slot) => Boolean(slot?.currency))) && total >= 0 && total < MAX_TOTAL_GOLD;
};

/** The registration's gold check (WndRegVend.cpp:308-330): with this price and count added (in 64 bits), over 0, under the cap, and grown. */
export function registerGoldOk(gold: number, slots: readonly (OwnSlot | null)[], cost: number, count: number): boolean {
  const old = vendorGold(gold, slots);
  const sum = old + cost * count;
  return !(sum <= 0 || sum >= MAX_TOTAL_GOLD || old >= sum);
}

/** CP949 bytes of the name, as `GetLength` counts them: one byte a letter for the English client's letters. */
export const nameBytes = (name: string): number => [...name].reduce((n, ch) => n + (ch.charCodeAt(0) > 0xff ? 2 : 1), 0);

export type NameCheck = { ok: true; name: string } | { ok: false; box: 'TID_DIAG_0020' | 'TID_DIAG_0011' };

/**
 * OK's name rules (WndVendor.cpp:314-359): trimmed; a banned word inside (`IsInvalidName`, lower case) is "not allowed"
 * (the vendor's letter set, Letter2_ENG.inc, does not exist: every letter passes, ProjectCmn.cpp:845-873); the chat's word
 * filter changes it (`WordChange`); then 6 to 32 bytes.
 */
export function checkShopName(typed: string, invalidNames: readonly string[], wordChange: (text: string) => string): NameCheck {
  let name = typed.trim();
  const lower = name.toLowerCase();
  if (invalidNames.some((word) => word !== '' && lower.includes(word))) return { ok: false, box: 'TID_DIAG_0020' };
  name = wordChange(name);
  const bytes = nameBytes(name);
  if (bytes < MIN_NAME || bytes > MAX_NAME) return { ok: false, box: 'TID_DIAG_0011' };
  return { ok: true, name };
}

/** The balloon's text (DialogMsg.cpp:932-942): the line breaks as spaces. */
export const balloonText = (title: string): string => title.replace(/\n/g, ' ');

// --- 2026-12-14 (owner: "Make private shops sell with either penya, perin or red chips"), each item in its own ---

export const PERIN = 1, CHIP = 2;
/** The most Perin or chips one payment moves (an item count is a short; the World's `VENDOR_PAY_MAX`). */
export const PAY_MAX = 32767;
/** II_SYS_SYS_SCR_PERIN and II_CHP_RED (defineItem.h), by currency. */
export const CURRENCY_ITEM: readonly number[] = [0, 26456, 26460];
export const currencyName = (currency: number): string => currency === PERIN ? 'Perin' : currency === CHIP ? 'Red Chips' : 'penya';
export const priceText = (cost: number, currency: number): string => `${withCommas(cost)} ${currencyName(currency)}`;

/** The Perin or chips of the bag that can pay: not expired (flag 1), not bound (flag 2), as the World counts them. */
export function payable(items: Iterable<{ itemId: number; count: number; flag?: number }>, currency: number): number {
  let total = 0;
  for (const item of items) if (item.itemId === CURRENCY_ITEM[currency] && ((item.flag ?? 0) & 3) === 0) total += item.count;
  return total;
}
