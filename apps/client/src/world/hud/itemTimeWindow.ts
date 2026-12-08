// 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): the Item Time window,
// `CWndCommItem` (APP_COMM_ITEM), opened by J, its task bar applet and the Start menu's Duration line (Systems folder). One
// tab, Time Left, of the running premium timers (SM modes) and then the cash shop item buffs, each a row of its icon, its
// name in blue and what it has left; the mouse over a row shows the item's name, its time and its use.
//
//   resdata.inc APP_COMM_ITEM              Resource/resdata.inc:10658-10672  "WndTile03.tga" tiled, 256 x 256, "Item
//                                                                            Duration" (IDS_RESDATA_INC_001206); WIDC_TABCTRL1
//                                                                            8,8-240,218
//   CWndCommItem::OnInitialUpdate          _Interface/WndCommItem.cpp:23-52   the one tab, TID_TOOLTIP_ITEMTIME; the window
//                                                                            moved to the screen's right, then to its middle
//                                                                            (MoveParentCenter)
//   CWndTabCtrl::InsertItem                _Interface/WndControl.cpp:4572-4597  the page: the tab control less the strip of
//                                                                            18 px under it and 15 px at its right
//   CWndCommItemCtrl::OnInitialUpdate      WndCommItem.cpp:131-143           a docked scroll bar; a row every 30 px
//   CWndCommItemCtrl::OnDraw               WndCommItem.cpp:1039-1073         from (3, 3): DrawSM, then DrawSkill
//   CWndCommItemCtrl::DrawSM               WndCommItem.cpp:393-443           every SM mode with time left, by its type: the
//                                                                            icon of its item at (2, y) at alpha 192, the name
//                                                                            blue at (40, y + 3), the time at (40, y + 18)
//                                                                            (the Scroll of Blessing's TID_GAME_COND_USE)
//   CWndCommItemCtrl::DrawSkill            WndCommItem.cpp:444-720           the buffs in the map's order (`MAKELONG( id,
//                                                                            type )`) but the skills' and the buff pet's
//                                                                            (BUFF_SKILL, BUFF_EQUIP); an ES scroll's kind one
//                                                                            row of its times; only a bCharged item, no egg,
//                                                                            no housing item, one with an icon
//   CWndCommItemCtrl::OnMouseWndSurface    WndCommItem.cpp:144-359           the tooltip: the name blue and bold, the time,
//                                                                            TID_TOOLTIP_USE with the item's szCommand
//
// The times as `formatDuration` ("19m59s"), not TID_TOOLTIP_DATE's "%d Day(s) %d Hr(s) %d Min(s) %d Sec(s)" (the owner's
// rule of 2026-11-14, as itemTooltip.ts and lordHud.ts have them); an ES scroll's ticking clocks (`"%.1d:%.2d:%.2d "`) stay.
// The phone: the same window, scaled and placed by the phone's one rule (frame.ts `phone: 'window'`); a tap on a row shows
// its tooltip, the next tap anywhere hides it.

import type { WebItemProp } from '@flyffweb/formats';
import type { BuffShown } from '../buffs';
import { IK3_ANGEL_BUFF } from '../angel/angelRules';
import type { TooltipLine } from '../items/itemTooltip';
import type { UiArt } from './art';
import { ES_KINDS, smItem } from './buffStatus';
import type { ResistElements, SmShown } from './buffStatus';
import { place } from './button';
import type { ControlRect } from './button';
import { formatDuration } from './duration';
import { formatText } from './format';
import { WindowFrame } from './frame';
import { createTooltip, positionItemDetails } from './itemDetails';
import { textScrollBar } from './resWindow';
import type { TextScrollBar } from './resWindow';
import { byFinger } from './slotGestures';
import { TAB_TILE, TAB_TILE_HEIGHT, editTiles, tabStrip } from './tiles';

/**
 * APP_COMM_ITEM's size and title (IDS_RESDATA_INC_001206, which the texts catalog does not hold), and WIDC_TABCTRL1.
 * custom (owner 2026-12-08, "Yes, widen it"): 352 wide, not V15's 256, so the long lines fit ("Return to your former
 * position.", "Takes effect when player dies.", the Amplification scrolls' names), which V15's cut at the edge; the tab
 * control keeps V15's 8 px left and 16 px right margins.
 */
const WIDTH = 352;
const HEIGHT = 256;
const TITLE = 'Item Duration';
const TABS: ControlRect = { left: 8, top: 8, width: WIDTH - 24, height: 210 };
/** `rect.right -= 15`: the tab control's tiles, strip and page stop 15 px short of its right (WndControl.cpp:4589-4590). */
const SHORT = 15;
/** The strip of tabs at the tab control's bottom, which the page ends above (`rect.bottom -= 18`, :4587). */
const STRIP = 18;
/** The page: the tab control less its strip and its right 15 px. */
const PAGE: ControlRect = { left: TABS.left, top: TABS.top, width: TABS.width - SHORT, height: TABS.height - STRIP };
/** `m_nFontHeight = 30`: a row's height; the first at (3, 3) (`CPoint pt( 3, 3 )`, :1047). */
const ROW = 30;
const FIRST = 3;
/** The scroll bar docked at the page's right (`textScrollBar`'s 16 px). */
const SCROLL = 16;

/** `BUFF_SKILL` 1 and `BUFF_EQUIP` 4 (`_Common/buff.h`): the buffs DrawSkill leaves out (:458-459); `BUFF_ITEM2` 3. */
const BUFF_SKILL = 1;
const BUFF_EQUIP = 4;
const BUFF_ITEM2 = 3;
/** `IK1_HOUSING` 7, `IK2_BUFF2` 33, `IK3_EGG` 120, `IK3_TICKET` 122 (`Resource/defineItemkind.h`). */
const IK1_HOUSING = 7;
const IK2_BUFF2 = 33;
const IK3_EGG = 120;
const IK3_TICKET = 122;
/** `II_SYS_SYS_SCR_BLESSING`, `_RETURN`, `_PET_FEED_POCKET` (`Resource/defineItem.h`; the world screen finds the pocket). */
const BLESSING = 10430;
const RETURN_SCROLL = 10469;
export const FEED_POCKET = 21035;
/**
 * The scrolls that work at the next upgrade (TID_GAME_DEMOL_USE, :583-596 and :178-195): SMELPROT 10464, SMELTING 10468,
 * SUPERSMELTING 26203, SMELPROT3 10488, SMELPROT4 26473, SMELTING2 10489. SMELPROT2 (10487) is `__SM_ITEM_2ND_EX`'s,
 * which V15 does not define.
 */
const UPGRADE_SCROLLS: ReadonlySet<number> = new Set([10464, 10468, 26203, 10488, 26473, 10489]);
/** `__BS_ITEM_UNLIMITEDTIME` (Neuz/VersionCommon.h:248): a `dwSkillTime` of 999999999 (0x3b9ac9ff) or more has no limit. */
const NO_LIMIT = 999_999_999;
/** The name's colour (`#cff0000ff`, :427, :572), the time's (`0xff000000`, :425), and the tooltip's first line's (:170). */
const NAME_COLOR = 0x0000ff;
const TEXT_COLOR = 0x000000;

/** The texts the window shows, for a texts catalog without them (V15's English). */
const FALLBACKS: Readonly<Record<string, string>> = {
  TID_TOOLTIP_ITEMTIME: 'Time Left',
  TID_GAME_COND_USE: 'Takes effect when player dies.',
  TID_GAME_DEMOL_USE: 'Effective after refining',
  TID_TOOLTIP_RETURN_USE: 'Return to your former position.',
  TID_GAME_TIP_ANGEL_PLAIN: 'Heavenly Angel',
  TID_GAME_TOOLTIP_PERMANENTTIME_1: 'No Time Limit',
  TID_TOOLTIP_PERIOD: 'Period',
  TID_TOOLTIP_USE: 'Use : %s',
};

/** The item columns the window reads. */
export type ItemTimeItems = ReadonlyMap<number, Pick<WebItemProp, 'name' | 'icon' | 'description' | 'kind1' | 'kind2' | 'kind3'
  | 'circleTime' | 'skillTime' | 'abilityMin' | 'charged'>>;

/** What the rows are made of, each frame. */
export interface ItemTimeState {
  /** The SM modes with time left (`m_dwSMTime`), and the elements RESISTSMMODE gave (the element stones' items). */
  sm: readonly SmShown[];
  resist?: ResistElements;
  /** The own buffs (`m_buffs.m_mapBuffs`). */
  buffs: readonly BuffShown[];
  /** The seconds the ticket in use has left (`GetTicket()->m_dwKeepTime - time_null()`), null with none. */
  ticketLeft: number | null;
  /** The seconds the first active feed pocket of the bag has left (keep time, not expired), null with none. */
  pocketLeft: number | null;
}

/** A row: its item (whose tooltip it shows), name, icon, the time under the name and the tooltip's three lines. */
export interface ItemTimeRow {
  key: string;
  itemId: number;
  name: string;
  icon: string | null;
  time: string;
  tip: readonly [name: string, time: string, use: string];
}

type Text = (tid: string) => string;
type Item = ItemTimeItems extends ReadonlyMap<number, infer I> ? I : never;

/** Whole seconds of a time left in ms (`CTimeSpan( dwOddTime / 1000 )`). */
const seconds = (ms: number): number => Math.max(0, Math.trunc(ms / 1000));

/** An ES scroll's time (`"%.1d:%.2d:%.2d "`, :605-611): the hours within the day (`CTimeSpan::GetHours`), minutes, seconds. */
function esClock(ms: number): string {
  const s = seconds(ms);
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${Math.trunc(s / 3600) % 24}:${two(Math.trunc(s / 60) % 60)}:${two(s % 60)} `;
}

/**
 * The tooltip's second line (`OnMouseWndSurface`, :172-353): the Scroll of Blessing's TID_GAME_COND_USE; an upgrade
 * scroll's TID_GAME_DEMOL_USE; an angel's TID_GAME_TIP_ANGEL_PLAIN; a ticket's time and TID_TOOLTIP_PERIOD; the feed
 * pocket's and an IK2_BUFF2's "Time Left : " and what it has left; any other item's "Time Left : " and its whole time
 * (`dwCircleTime`, else `dwSkillTime / 1000`), TID_GAME_TOOLTIP_PERMANENTTIME_1 for one with no limit, no circle time and
 * no `dwAbilityMin`.
 */
function tipTime(id: number, item: Item, state: ItemTimeState, text: Text): string {
  const left = `${text('TID_TOOLTIP_ITEMTIME')} : `;
  if (id === BLESSING) return text('TID_GAME_COND_USE');
  if (UPGRADE_SCROLLS.has(id)) return text('TID_GAME_DEMOL_USE');
  if (item.kind3 === IK3_ANGEL_BUFF) return text('TID_GAME_TIP_ANGEL_PLAIN');
  if (item.kind3 === IK3_TICKET) return ticketTime(state, text);
  if (id === FEED_POCKET) return state.pocketLeft !== null && state.pocketLeft > 0 ? left + formatDuration(state.pocketLeft) : '';
  if (item.kind2 === IK2_BUFF2) {
    const buff = state.buffs.find((b) => b.buffType === BUFF_ITEM2 && b.id === id);
    return left + formatDuration(buff === undefined ? 0 : seconds(buff.leftMs));
  }
  const circle = item.circleTime ?? -1, skill = item.skillTime ?? -1;
  if (skill >= NO_LIMIT && circle === -1 && item.abilityMin === -1) return left + text('TID_GAME_TOOLTIP_PERMANENTTIME_1');
  // `(long)( pItem->dwSkillTime / 1000.0f )`: a DWORD, so a `=` (-1) is 4294967 s
  return left + formatDuration(circle === -1 ? Math.trunc((skill >>> 0) / 1000) : circle);
}

/** A ticket's time (:640-656): what it has left and TID_TOOLTIP_PERIOD, or nothing with no ticket in use. */
function ticketTime(state: ItemTimeState, text: Text): string {
  if (state.ticketLeft === null) return '';
  return `${state.ticketLeft > 0 ? `${formatDuration(state.ticketLeft)} ` : ''}${text('TID_TOOLTIP_PERIOD')}`;
}

/**
 * DrawSkill's time under the name (:583-711): an upgrade scroll's TID_GAME_DEMOL_USE, the Scroll of Return's
 * TID_TOOLTIP_RETURN_USE, an ES kind's clocks (`es`), an angel's TID_GAME_TIP_ANGEL_PLAIN, an IK2_BUFF2's "Time Left : "
 * and its time, a ticket's, the feed pocket's time, TID_GAME_TOOLTIP_PERMANENTTIME_1 for a `dwSkillTime` of no limit, else
 * the buff's time left.
 */
function rowTime(buff: BuffShown, id: number, item: Item, es: readonly BuffShown[] | null, state: ItemTimeState, text: Text): string {
  if (UPGRADE_SCROLLS.has(id)) return text('TID_GAME_DEMOL_USE');
  if (id === RETURN_SCROLL) return text('TID_TOOLTIP_RETURN_USE');
  if (es !== null) return es.map((b) => esClock(b.leftMs)).join('/ ');
  if (item.kind3 === IK3_ANGEL_BUFF) return text('TID_GAME_TIP_ANGEL_PLAIN');
  if (item.kind2 === IK2_BUFF2) return `${text('TID_TOOLTIP_ITEMTIME')} : ${formatDuration(seconds(buff.leftMs))}`;
  if (item.kind3 === IK3_TICKET) return ticketTime(state, text);
  if (id === FEED_POCKET) return state.pocketLeft !== null && state.pocketLeft > 0 ? formatDuration(state.pocketLeft) : '';
  if ((item.skillTime ?? -1) >= NO_LIMIT) return text('TID_GAME_TOOLTIP_PERMANENTTIME_1');
  // a buff with no end (`GetTotal()` 0) shows no time: Neuz's DWORD wraps round to a nonsense one
  return buff.totalMs > 0 ? formatDuration(seconds(buff.leftMs)) : '';
}

/**
 * The window's rows (`OnDraw`, :1039-1073): DrawSM's, every SM mode with time left by its type, then DrawSkill's, the
 * buffs in the map's order (by type, then id) but BUFF_SKILL's and BUFF_EQUIP's, an ES scroll's kind once (where its first
 * is) with the times of up to three of it, each kept only when its item is bCharged, no IK3_EGG, no IK1_HOUSING, and has
 * an icon (:548-571). `charged` false (a catalog converted before 2026-12-08, which has no `charged`) keeps every item buff
 * that the other rules keep.
 */
export function itemTimeRows(state: ItemTimeState, items: ItemTimeItems, text: Text, charged = true): ItemTimeRow[] {
  const rows: ItemTimeRow[] = [];
  const use = (item: Item): string => formatText(text('TID_TOOLTIP_USE'), [item.description ?? '']);
  for (const { type, seconds: left } of [...state.sm].sort((a, b) => a.type - b.type)) {
    if (left <= 0) continue;
    const itemId = smItem(type, state.resist), item = items.get(itemId);
    if (item === undefined) continue; // Neuz would read a null `pItem` (:422-426); none is shown here
    rows.push({
      key: `sm:${type}:${itemId}`, itemId, name: item.name, icon: item.icon,
      time: itemId === BLESSING ? text('TID_GAME_COND_USE') : formatDuration(left),
      tip: [item.name, tipTime(itemId, item, state, text), use(item)],
    });
  }
  const all = [...state.buffs].sort((a, b) => a.buffType - b.buffType || a.id - b.id);
  const esDone = new Set<number>();
  for (const buff of all) {
    if (buff.buffType === BUFF_SKILL || buff.buffType === BUFF_EQUIP) continue;
    const kind = ES_KINDS.find((k) => k.ids.includes(buff.id));
    if (kind !== undefined && esDone.has(kind.base)) continue;
    const id = kind?.base ?? buff.id;
    // an ES kind's times: E's first alone, the others' up to three of their ids, in the map's order (:510-543)
    const es = kind === undefined ? null : all.filter((b) => kind.ids.includes(b.id)).slice(0, kind.ids.length === 1 ? 1 : 3);
    const item = items.get(id);
    if (item === undefined || (charged && item.charged !== 1) || item.kind3 === IK3_EGG || item.kind1 === IK1_HOUSING || !item.icon) continue;
    if (kind !== undefined) esDone.add(kind.base);
    rows.push({
      key: kind === undefined ? `buff:${buff.buffType}:${id}` : `es:${kind.base}`, itemId: id, name: item.name, icon: item.icon,
      time: rowTime(buff, id, item, es, state, text), tip: [item.name, tipTime(id, item, state, text), use(item)],
    });
  }
  return rows;
}

/** What the window asks of the world screen. */
export interface ItemTimeHost {
  /** A text of the catalog ('' when it lacks it). */
  text(tid: string): string;
  /** The items (their names, icons, kinds, times, uses). */
  readonly items: ItemTimeItems;
}

/** A row on the page: its element and the parts a frame writes. */
interface RowView {
  row: ItemTimeRow;
  element: HTMLElement;
  time: HTMLElement;
}

export class ItemTimeWindow {
  readonly frame: WindowFrame;
  private readonly list: HTMLElement;
  private readonly scroll: TextScrollBar;
  private views: RowView[] = [];
  private listed = '';
  private tip: { element: HTMLElement; row: HTMLElement; lines: string } | null = null;
  /** Whether the catalog has `charged` (converted from 2026-12-08), worked out the first time it is needed. */
  private chargedKnown: boolean | null = null;

  constructor(private readonly art: UiArt, private readonly host: ItemTimeHost, private readonly doc: Document = document) {
    this.frame = new WindowFrame(TITLE, art, { width: WIDTH, height: HEIGHT }, doc);
    this.frame.element.classList.add('hud-item-time');
    // where it was left, for the next time (regInfo.dat, frame.ts `rememberAs`)
    this.frame.rememberAs = 'APP_COMM_ITEM';
    this.frame.overBag = true;
    this.frame.onClose = () => this.hideTip();
    const body = this.frame.body;
    // the tab control's edit tiles, every 8 px over its whole height (CWndTabCtrl::AdditionalSkinTexture, WndControl.cpp:4320-4365)
    const drawn = TABS.width - SHORT;
    const tiles = editTiles(doc, art, Math.trunc(drawn / TAB_TILE), Math.trunc(TABS.height / 8));
    tiles.classList.add('hud-item-time-tiles');
    place(tiles, { ...TABS, width: drawn });
    const page = doc.createElement('div');
    page.className = 'hud-item-time-page';
    place(page, PAGE);
    const list = doc.createElement('div');
    list.className = 'hud-item-time-list';
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', host.text('TID_TOOLTIP_ITEMTIME') || FALLBACKS.TID_TOOLTIP_ITEMTIME!);
    place(list, { left: 0, top: 0, width: PAGE.width - SCROLL, height: PAGE.height });
    // a row a step (the scroll bar's position counts rows, :1052-1057)
    list.addEventListener('scroll', () => {
      const snapped = Math.round(list.scrollTop / ROW) * ROW;
      if (snapped !== list.scrollTop) list.scrollTop = snapped;
      this.hideTip();
    });
    this.scroll = textScrollBar(doc, art, list, { left: 0, top: 0, width: PAGE.width, height: PAGE.height }, ROW);
    page.append(list, this.scroll.element);
    const strip = tabStrip(doc, art, drawn, [host.text('TID_TOOLTIP_ITEMTIME') || FALLBACKS.TID_TOOLTIP_ITEMTIME!], 0);
    strip.classList.add('hud-item-time-tabs');
    strip.style.left = `${TABS.left}px`;
    strip.style.top = `${TABS.top + TABS.height - TAB_TILE_HEIGHT}px`;
    body.append(tiles, page, strip);
    this.list = list;
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** J, the Start menu's Duration line, an applet slot: opened in the screen's middle (`MoveParentCenter`, :51), or closed. */
  toggle(): void {
    if (this.frame.isOpen) this.frame.close();
    else this.frame.open('center');
  }

  /** A frame: the rows of `state` while the window is open, their times written again (`OnDraw` every frame). */
  update(state: ItemTimeState): void {
    if (!this.frame.isOpen) return;
    this.chargedKnown ??= [...this.host.items.values()].some((item) => item.charged !== undefined);
    const rows = itemTimeRows(state, this.host.items, (tid) => this.host.text(tid) || FALLBACKS[tid] || '', this.chargedKnown);
    const listed = rows.map((row) => row.key).join(',');
    if (listed !== this.listed) {
      this.listed = listed;
      this.hideTip();
      this.views = rows.map((row) => this.rowView(row));
      this.list.replaceChildren(...this.views.map((view) => view.element));
      this.scroll.draw();
    } else {
      rows.forEach((row, i) => {
        const view = this.views[i]!;
        view.row = row;
        if (view.time.textContent !== row.time) view.time.textContent = row.time;
      });
    }
    // the tooltip under the mouse follows its row's time (Neuz makes it again at every move, :144-359)
    if (this.tip !== null) {
      const view = this.views.find((v) => v.element === this.tip!.row);
      if (view === undefined) this.hideTip();
      else if (view.row.tip.join('\n') !== this.tip.lines) this.showTip(view);
    }
  }

  /** The rows shown, for the tests. */
  get rows(): readonly ItemTimeRow[] {
    return this.views.map((view) => view.row);
  }

  private rowView(row: ItemTimeRow): RowView {
    const element = this.doc.createElement('div');
    element.className = 'hud-item-time-row';
    element.setAttribute('role', 'listitem');
    element.dataset.item = String(row.itemId);
    element.dataset.key = row.key;
    const icon = this.doc.createElement('img');
    icon.className = 'hud-item-time-icon';
    icon.alt = '';
    icon.draggable = false;
    const url = row.icon === null ? '' : this.art.url(row.icon);
    if (url !== '') icon.src = url;
    else icon.hidden = true;
    const name = this.doc.createElement('div');
    name.className = 'hud-item-time-name';
    name.textContent = row.name;
    const time = this.doc.createElement('div');
    time.className = 'hud-item-time-left';
    time.textContent = row.time;
    element.append(icon, name, time);
    const view: RowView = { row, element, time };
    element.addEventListener('pointerenter', (event) => { if (!byFinger(event)) this.showTip(view); });
    element.addEventListener('pointerleave', (event) => { if (!byFinger(event)) this.hideTip(); });
    element.addEventListener('pointerup', (event) => {
      if (!byFinger(event)) return;
      if (this.tip?.row === element) this.hideTip();
      else this.showTip(view);
    });
    return view;
  }

  /** The row's tooltip (`g_toolTip.PutToolTip`, :357): the name blue and bold, its time, its use. */
  private showTip(view: RowView): void {
    this.hideTip();
    const [name, time, use] = view.row.tip;
    const lines: TooltipLine[] = [
      [{ text: name, color: NAME_COLOR, bold: true }], [{ text: time, color: TEXT_COLOR }], [{ text: use, color: TEXT_COLOR }],
    ];
    const tip = createTooltip(this.doc, this.art, lines);
    tip.classList.add('hud-taskbar-tooltip', 'hud-item-time-tooltip');
    this.doc.body.append(tip);
    positionItemDetails(tip, view.element, this.doc);
    this.tip = { element: tip, row: view.element, lines: view.row.tip.join('\n') };
    // while it shows, a press anywhere but on its row hides it (a finger's tap has no pointerleave)
    this.doc.addEventListener('pointerdown', this.pressAway, true);
  }

  private readonly pressAway = (event: PointerEvent): void => {
    if (this.tip !== null && !(event.target instanceof Node && this.tip.row.contains(event.target))) this.hideTip();
  };

  private hideTip(): void {
    this.doc.removeEventListener('pointerdown', this.pressAway, true);
    this.tip?.element.remove();
    this.tip = null;
  }
}
