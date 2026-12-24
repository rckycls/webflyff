// The window shortcuts at the top right (`.hud-mobile-tools`, style.css): a FlyffWeb control with no Neuz counterpart, as
// the joystick is. 2026-11-10 (owner): each shows, alone, with no box or border, the icon Neuz's Start menu gives the same
// window; one with no such icon keeps its text. Round 2 (owner): the important windows of the Start menu
// (MOBILE_SHORTCUTS), half the space between the icons, and the icons smoothed. 2026-11-20 (owner, "add the 10 icons like
// mobile in desktop as well"): the same ten on the desktop too, in the same two rows of five left of the Navigator, 32 px;
// under the mouse each shows the task bar's tooltip of an applet (`PutTooTip`, WndTaskBar.cpp:548-569): the Start menu's
// name of the window and, for one with a hotkey, "[Hotkey H]" in blue under it.
//
//   CWndTaskMenu::OnInitialUpdate  _Interface/WndTaskBar.cpp:2595-2734  the Start menu's lines: APP_STATUS1 (:2595),
//                                                                       APP_CHARACTER3 (:2597), APP_INVENTORY (:2603),
//                                                                       APP_SKILL3 (:2618), APP_QUEST_EX_LIST (:2623); in its
//                                                                       submenus APP_MESSENGER_ (Communication, :2661),
//                                                                       APP_PARTY (Community, :2670), APP_MAP (Navigation,
//                                                                       :2734)
//   CWndTaskMenu::AppendMenu       _Interface/WndTaskBar.cpp:2740-2756  an applet's line takes its icon (SetTexture)
//   CWndTaskMenu::SetTexture       _Interface/WndTaskBar.cpp:2579-2582  the icon: the applet's m_pszIconName, from
//                                                                       Client/Icon (DIR_ICON)
//   CWndMgr::AddAllApplet          _Interface/FuncApplet.cpp:175-302    those applets' icons (`APPLETS`, applets.ts)
//
// The icons are 32 x 32 (Client/Icon), drawn there on a white panel with an orange rim; the shortcuts show them without it
// (`bareIconKey`). Each is drawn at a whole multiple of 32 in device pixels (`iconCssSize`: 3 x on a Pixel 7, whose ratio
// is 2.625), smoothed.

import { APPLETS, AppId } from './applets';
import { themeKey } from './art';
import type { UiArt } from './art';
import { createTooltip, positionItemDetails } from './itemDetails';
import type { TooltipLine } from '../items/itemTooltip';
import { MENU } from './taskBar';
import type { TaskBarWindow } from './taskBar';
import { MAX_SHORTCUTS } from './shortcutOrder';

/** The Start menu's icons' size (Client/Icon/Icon_*.dds, 32 x 32). */
const ICON_SIZE = 32;

/**
 * The key of an applet icon without its frame (its white panel and orange rim): `ui/bare/<web name>.png`, which the UI stage
 * writes for its BARE_ICONS (`stripIconFrame`, tools/convert/src/ui/uiStage.ts). Before that convert, the framed icon shows.
 */
export const bareIconKey = (file: string): string => themeKey(file).replace(/^ui\//, 'ui/bare/');

/**
 * A shortcut: its name (its label; an icon's tooltip is the Start menu's, `shortcutTip`), the applet whose Start-menu icon
 * it shows (null: none, its text shows, its name its tooltip), its action, and its rank (`data-rank`).
 */
export interface MobileTool {
  /** Custom (owner 2026-12-14): the name its order and hiding are kept by (its window's); none, a fixed one (Stats). */
  id?: string;
  label: string;
  applet: number | null;
  run: () => void;
  rank?: number;
}

/**
 * The windows the phone's shortcuts open (2026-11-10, owner: "the important icons from the Start menu"), in two rows of
 * six (style.css; five until 2026-11-28), and their rank (`data-rank`). Status has no shortcut since 2026-11-15 (its window shows from the start).
 * Stats, the diagnostics panel, follows them, with no icon (WorldScreen).
 * 2026-11-20 (owner, "replace autoplay icon with teleporter and rearrange the 10 icons"): Auto Play's icon is the AUTO
 * button's now (autoPlay/autoButton.ts) and the Teleport window takes its place; the first row the player's own windows
 * (Character, Bag, Skill, Quest) and the Teleport, the second the map, the others and the extras (World Map, Party,
 * Messenger, Pet Filter, Siege Ranking). 2026-11-20 (owner, "add the 10 icons like mobile in desktop as well"): the
 * desktop shows the same ten (Stats has its own button there, on the diagnostics panel).
 * 2026-11-28 (owner, "make the icons above 2x6, add item directory and redeem code"): twelve, the Item Directory last of
 * the first row, the Redeem Code last of the second.
 * custom (owner 2026-12-08, "Replace quest icon on shortcut on top right with dungeons icon"): the Dungeons window, with its
 * own icon (ownIcons.ts), in the Quest Diary's place and rank; the Quest Diary still opens from Start and with Q.
 * 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): the Item Time window
 * (APP_COMM_ITEM, Icon_CItemTime.dds, FuncApplet.cpp:225), the thirteenth, in the third row beside the full screen button
 * (style.css), the phone's way to it with no J.
 */
export const MOBILE_SHORTCUTS: ReadonlyArray<{ label: string; applet: number; window: TaskBarWindow; rank: number }> = [
  { label: 'Character', applet: AppId.CHARACTER3, window: 'character', rank: 3 },
  { label: 'Bag', applet: AppId.INVENTORY, window: 'inventory', rank: 1 },
  { label: 'Skill', applet: AppId.SKILL3, window: 'skills', rank: 2 },
  { label: 'Dungeons', applet: AppId.DUNGEONS, window: 'dungeons', rank: 4 },
  { label: 'Teleport', applet: AppId.TELEPORT, window: 'teleport', rank: 5 },
  { label: 'Item Directory', applet: AppId.ITEM_DIRECTORY, window: 'itemDirectory', rank: 11 },
  { label: 'World Map', applet: AppId.MAP, window: 'worldmap', rank: 6 },
  { label: 'Party', applet: AppId.PARTY, window: 'party', rank: 7 },
  { label: 'Messenger', applet: AppId.MESSENGER_EX, window: 'messenger', rank: 8 },
  { label: 'Pet Filter', applet: AppId.PETFILTER, window: 'petFilter', rank: 9 },
  // 2026-11-15 (owner, Guild Siege C2): the Siege Ranking window, with FlyffWeb's own icon (2026-11-17, ownIcons.ts)
  { label: 'Siege Ranking', applet: AppId.SIEGE_RANKING, window: 'siegeRanking', rank: 10 },
  { label: 'Redeem Code', applet: AppId.REDEEM_CODE, window: 'redeemCode', rank: 12 },
  // 2026-12-08 (owner): the Item Time window (J), the Start menu's Duration
  { label: 'Duration', applet: AppId.COMM_ITEM, window: 'itemTime', rank: 13 },
];

/**
 * Custom (owner 2026-12-14, "add the other icons like awaken, party finder etc as options"): the Start menu's other
 * windows, offered on the Option window's Top Icons page, in the Start menu's order (those of its folders after its top
 * lines'). None shows until ticked there.
 */
const EXTRA_SHORTCUTS: ReadonlyArray<{ label: string; applet: number; window: TaskBarWindow }> = [
  { label: 'Status', applet: AppId.STATUS1, window: 'status' },
  { label: 'Backpack', applet: 689, window: 'bagEx' },
  { label: 'Quest Diary', applet: AppId.QUEST_EX_LIST, window: 'quests' },
  { label: 'Motion', applet: 172, window: 'motion' },
  { label: 'Navigator', applet: AppId.NAVIGATOR, window: 'navigator' },
  { label: 'Chatting', applet: 1014, window: 'chat' },
  { label: 'Couple', applet: 813, window: 'couple' },
  { label: 'Party Finder', applet: AppId.PARTY_FINDER, window: 'partyFinder' },
  { label: 'Guild', applet: 323, window: 'guild' },
  { label: 'Guild Finder', applet: AppId.GUILD_FINDER, window: 'guildFinder' },
  { label: 'Cases', applet: AppId.CASES, window: 'cases' }, // custom (owner 2026-12-19)
  { label: 'Quiz Event', applet: AppId.QUIZ, window: 'quiz' },
  // OFF for now (owner 2026-12-20): Arena 6v6
  // { label: 'Arena 6v6', applet: AppId.ARENA_6V6, window: 'arena6v6' }, // custom (owner 2026-12-17)
  { label: 'Vote', applet: AppId.VOTE, window: 'vote' },
  { label: 'VIP Drops', applet: AppId.VIP_DROPS, window: 'vipDrops' }, // custom (owner 2026-12-23)
  { label: 'Invite Friends', applet: AppId.INVITE, window: 'invite' }, // 2026-12-25
  { label: 'Auto Play', applet: AppId.AUTO_PLAY, window: 'autoPlay' },
  { label: 'Advance Assist', applet: AppId.ADVANCE_ASSIST, window: 'advanceAssist' },
  { label: 'Awaken', applet: AppId.AWAKEN, window: 'awaken' },
  { label: 'Job Change', applet: AppId.QUICK_JOB_CHANGE, window: 'quickJob' },
  { label: 'Private Shop', applet: 591, window: 'vendor' },
  { label: 'My Stall', applet: AppId.MY_STALL, window: 'myStall' },
  { label: 'Housing', applet: 811, window: 'housing' },
  { label: 'Quick Sell', applet: AppId.QUICK_SELL, window: 'quickSell' },
  { label: 'Option', applet: AppId.OPTIONEX, window: 'option' },
];

/** Custom (owner 2026-12-14): every window a top shortcut can be, as the Top Icons page lists them. */
export const ALL_SHORTCUTS: ReadonlyArray<{ label: string; applet: number; window: TaskBarWindow; rank?: number }> =
  [...MOBILE_SHORTCUTS, ...EXTRA_SHORTCUTS];

/**
 * Custom (owner 2026-12-14, "only show max of 12 icons"): the shortcuts shown unless chosen otherwise: the first 12 of
 * `MOBILE_SHORTCUTS`, its two rows. Duration, the thirteenth, is ticked in another's place on the Top Icons page.
 */
export const DEFAULT_SHORTCUTS: readonly TaskBarWindow[] = MOBILE_SHORTCUTS.slice(0, MAX_SHORTCUTS).map(({ window }) => window);

/** 2026-11-20: the Start menu's name of an applet's line (a folder's too, taskBar.ts MENU), or null for none there. */
export function startMenuName(applet: number): string | null {
  for (const entry of MENU) {
    if ('id' in entry) {
      if (entry.id === applet) return entry.text;
    } else {
      const line = entry.items.find((item) => item.id === applet);
      if (line !== undefined) return line.text;
    }
  }
  return null;
}

/** The V15 word before a hotkey (`TID_GAME_TOOLTIP_HOTKEY`), for a texts catalog without it. */
const HOTKEY_WORD = 'Hotkey';
/** The hotkey line's colour (`0xff0000ff`, WndTaskBar.cpp:565), blue. */
const HOTKEY_COLOR = 0x0000ff;

/**
 * 2026-11-20: a shortcut's tooltip, the task bar's of an applet (`PutTooTip`, WndTaskBar.cpp:548-569): the Start menu's
 * name in black; with a hotkey, `[Hotkey H]` in blue under it.
 */
export function shortcutTip(applet: number, label: string, hotkeyWord: string = HOTKEY_WORD): TooltipLine[] {
  const lines: TooltipLine[] = [[{ text: startMenuName(applet) ?? label, color: 0x000000 }]];
  const hotkey = APPLETS.get(applet)?.hotkey ?? null;
  if (hotkey !== null) lines.push([{ text: `[${hotkeyWord || HOTKEY_WORD} ${hotkey}]`, color: HOTKEY_COLOR }]);
  return lines;
}

/** The URL of an applet's icon without its frame, or with it before that convert; '' for none. */
export function appletIconUrl(art: UiArt, applet: number): string {
  const file = APPLETS.get(applet)?.icon ?? null;
  return file === null ? '' : art.url(bareIconKey(file)) || art.url(themeKey(file));
}

/** The shortcuts to a row (style.css); fewer shown narrow the rows to their number (`--hud-shortcut-columns`). */
const COLUMNS = 6;

/**
 * The icons' size in CSS px at a device pixel ratio: 32 device px times the ratio rounded to a whole number (at least 1), so
 * a picture pixel is a whole number of device pixels; 32 at a whole ratio, and for a ratio it cannot read.
 */
export function iconCssSize(devicePixelRatio: number): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return (ICON_SIZE * Math.max(1, Math.round(ratio))) / ratio;
}

/**
 * The toolbar of the shortcuts: `element` goes in the HUD; `dispose` stops following the pixel ratio. The icons' size is the
 * page's `--hud-mobile-icon` (on the root element, 2026-11-18), which the target bar reads too, to step left of the rows
 * (style.css); the desktop draws them at 32 px. `hotkeyWord` is the texts catalog's `TID_GAME_TOOLTIP_HOTKEY`.
 */
export class MobileTools {
  readonly element: HTMLElement;
  readonly buttons: readonly HTMLButtonElement[];
  private readonly view: Window | null;
  private readonly root: HTMLElement;
  /** The tooltip shown while the mouse is over an icon (2026-11-20), or null. */
  private tip: HTMLElement | null = null;
  /** Custom (owner 2026-12-14): the shortcuts a player chooses from, by their names. */
  private readonly named: ReadonlyMap<string, HTMLButtonElement>;

  constructor(private readonly art: UiArt, tools: readonly MobileTool[], private readonly doc: Document = document,
    private readonly hotkeyWord: string = HOTKEY_WORD) {
    const element = doc.createElement('div');
    element.className = 'hud-mobile-tools';
    element.setAttribute('role', 'toolbar');
    element.setAttribute('aria-label', 'Window shortcuts');
    this.buttons = tools.map(({ label, applet, run, rank }) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', label);
      if (rank !== undefined) button.dataset.rank = String(rank);
      const url = applet === null ? '' : appletIconUrl(art, applet);
      if (url === '' || applet === null) {
        button.textContent = label;
        button.title = label;
      } else {
        button.dataset.icon = '';
        const icon = doc.createElement('span');
        icon.className = 'hud-mobile-tool-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.style.backgroundImage = `url(${JSON.stringify(url)})`;
        button.append(icon);
        // 2026-11-20 (desktop): the task bar's applet tooltip under the mouse (no browser tooltip: `title` is not set)
        button.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') this.showTip(button, applet, label); });
        button.addEventListener('pointerleave', () => this.hideTip());
        button.addEventListener('pointerdown', () => this.hideTip());
      }
      // (2026-11-20: a second finger's tap, while the first walks, clicks it too: secondFingerTaps.ts)
      button.addEventListener('click', () => { this.hideTip(); run(); button.blur(); });
      return button;
    });
    element.append(...this.buttons);
    this.named = new Map(tools.flatMap(({ id }, i) => (id === undefined ? [] : [[id, this.buttons[i]!] as const])));
    this.element = element;
    this.view = doc.defaultView;
    this.root = doc.documentElement;
    this.relayout();
    this.view?.addEventListener('resize', this.relayout);
  }

  /**
   * custom (owner 2026-11-30, "a red dot on the icon ... if there are something to be done"): marks the shortcuts named in
   * `labels` (`data-alert`, a red dot at the icon's bottom right, style.css) and unmarks the others; a button's mark is
   * written only when it changes.
   */
  setAlerts(labels: ReadonlySet<string>): void {
    for (const button of this.buttons) {
      const on = labels.has(button.getAttribute('aria-label') ?? '');
      if (button.hasAttribute('data-alert') !== on) button.toggleAttribute('data-alert', on);
    }
  }

  /**
   * custom (owner 2026-12-14): the toolbar holds the named shortcuts of `shown` only, in its order; the others (Stats, the
   * full screen button appended after) stay after them. `buttons` keeps every one, in the order made.
   */
  arrange(shown: readonly string[]): void {
    this.hideTip();
    const named = new Set<Element>(this.named.values());
    for (const button of named) button.remove();
    const after = this.element.firstElementChild;
    let count = 0;
    for (const name of shown) {
      const button = this.named.get(name);
      if (button === undefined) continue;
      this.element.insertBefore(button, after);
      count += 1;
    }
    this.element.style.setProperty('--hud-shortcut-columns', String(Math.max(1, Math.min(COLUMNS, count))));
  }

  dispose(): void {
    this.hideTip();
    this.view?.removeEventListener('resize', this.relayout);
    this.root.style.removeProperty('--hud-mobile-icon');
    this.element.remove();
  }

  /** The tooltip of the icon under the mouse, placed as the task bar's (under it at the screen's top). */
  private showTip(button: HTMLElement, applet: number, label: string): void {
    this.hideTip();
    const tip = createTooltip(this.doc, this.art, shortcutTip(applet, label, this.hotkeyWord));
    tip.classList.add('hud-taskbar-tooltip', 'hud-shortcut-tooltip');
    this.doc.body.append(tip);
    positionItemDetails(tip, button, this.doc);
    this.tip = tip;
  }

  private hideTip(): void {
    this.tip?.remove();
    this.tip = null;
  }

  /** Sizes the icons for the window's pixel ratio (a zoom or a move to another screen changes it, with a resize). */
  private readonly relayout = (): void => {
    this.root.style.setProperty('--hud-mobile-icon', `${iconCssSize(this.view?.devicePixelRatio ?? 1)}px`);
  };
}

// 2026-11-20 (owner, "remove ranking icon on top right for desktop"): the desktop's Siege Ranking button left of the
// Navigator (2026-11-15) is gone; its window opens from the Start menu.
