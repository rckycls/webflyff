// custom (owner 2026-12-08, "make a secondary window for Awaken Window. Its just info on each stat on whats the values available
// you may get for awakening"): the Awakening Info window, opened by the Awaken window's Info button and shown beside it. It
// only reads: no packet, no item. It is no window of Neuz's; it is laid out as V15's own (ResWindow, the box of words with its
// scroll bar, the WndTabTile strip under its page, ButtOk):
//
//   the top    how many lines an awakening gets (1, 2 or 3, about equally likely; the Scroll of Triple Awakening's 3)
//   the page   each stat the chosen kind of item can roll, in the tooltip's words and blue: its chance a line, every value it
//              can land on with that value's own chance a line right beside it (`+50  1 in 190 lines`, two columns read
//              down), and the kinds of item that can roll it
//   the tabs   Weapon, Shield, Suit, Gauntlet, Boots, Helmet (the item in the Awaken window picks the first one shown)
//
// The table (`data/randomOption.json`, the server's Resource/randomoption.inc) loads the first time the window opens
// (awakenInfo.ts); without it the page says so. A phone shows it where its windows go (phoneWindows.ts), over the bag.

import type { WebRandomOptions } from '@flyffweb/formats';
import type { UiArt } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import type { WindowFrame } from '../hud/frame';
import { tabStrip } from '../hud/tiles';
import { INFO_TABS, TRIPLE_LINES, awakenInfo, chanceText, linesText } from './awakenInfo';
import type { AwakenInfo } from './awakenInfo';
import type { TooltipData } from './itemTooltip';

const EDIT = 'WndEditTile00.tga';
/** The tab strip's width: the page's. */
const TABS_WIDTH = 376;
/** The gap between the Awaken window and this one. */
const GAP = 4;
const LOADING = 'Loading the awakening table...';
const MISSING = 'The awakening table is not available right now.';

export const AWAKEN_INFO: ResLayout = {
  title: 'Awakening Info',
  // the controls' client area (to 384 x 348) plus the title bar and the frame's edges (as the Item Directory's); under 400 px
  // high, so a landscape phone keeps its Window Size (phoneWindows.ts)
  width: 400,
  height: 396,
  controls: [
    // three lines of words (the phone's 15 px ones too) inside the box's 6 px edges
    { kind: 'text', id: 'WIDC_TEXT1', rect: [8, 8, 384, 66], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [8, 70, 384, 300], tile: EDIT, scroll: true },
    { kind: 'custom', id: 'WIDC_TABS', rect: [8, 302, 384, 322] },
    { kind: 'button', id: 'WIDC_OK', rect: [156, 328, 228, 348], picture: 'ButtOk.tga', label: 'OK', quarter: 72 },
  ],
};

/** What the window asks of the world screen. */
export interface AwakenInfoHost {
  /** The client texts, for the stats' names (the tooltip's). */
  texts(): TooltipData['texts'] | undefined;
  /** The table (loaded once, the first time it is asked for); null without one. */
  load(): Promise<WebRandomOptions | null>;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

export class AwakenInfoWindow {
  private window: ResWindow | null = null;
  private table: WebRandomOptions | null = null;
  private loading: Promise<void> | null = null;
  private loaded = false;
  /** The chosen tab (an index of INFO_TABS). */
  private tab = 0;

  constructor(private readonly host: AwakenInfoHost) {}

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /** The chosen tab's label (for the tests and the e2e). */
  get chosen(): string {
    return INFO_TABS[this.tab]!.label;
  }

  /** The Awaken window's Info: open it (on `part`'s tab, beside `beside`), or close it when it is open. */
  toggle(part?: number, beside?: Pick<WindowFrame, 'position' | 'scaledSize'>): void {
    if (this.isOpen) this.close();
    else this.open(part, beside);
  }

  open(part?: number, beside?: Pick<WindowFrame, 'position' | 'scaledSize'>): void {
    const window = this.make();
    const index = part === undefined ? -1 : INFO_TABS.findIndex((tab) => tab.part === part);
    if (index >= 0) this.tab = index;
    this.ensureLoaded();
    this.draw();
    window.open(this.placeBeside(window, beside));
  }

  close(): void {
    this.window?.close();
  }

  dispose(): void {
    this.window?.dispose();
    this.window = null;
  }

  /** Picks a tab by its index (a press on the strip). */
  choose(index: number): void {
    if (index < 0 || index >= INFO_TABS.length) return;
    this.tab = index;
    this.draw();
    this.window?.control('WIDC_TEXT2').scrollTo?.({ top: 0 });
  }

  private make(): ResWindow {
    if (this.window !== null) {
      this.attach(this.window.element);
      return this.window;
    }
    const window = new ResWindow(AWAKEN_INFO, this.host.ui.art, this.host.ui.doc);
    window.frame.element.classList.add('hud-awaken-info');
    window.frame.overBag = true;
    window.control('WIDC_TEXT1').classList.add('awaken-info-head');
    window.control('WIDC_TEXT2').classList.add('awaken-info-list');
    window.control('WIDC_TEXT2').setAttribute('aria-label', 'Awakening stats and values');
    window.button('WIDC_OK').onclick = () => window.close();
    this.window = window;
    this.attach(window.element);
    return window;
  }

  private attach(element: HTMLElement): void {
    const layer = this.host.ui.layer();
    if (layer !== null && element.parentElement !== layer) layer.append(element);
  }

  /** Right of the Awaken window, else left of it, else centred (a phone puts it in its own spot whatever this says). */
  private placeBeside(window: ResWindow, beside: Pick<WindowFrame, 'position' | 'scaledSize'> | undefined): { x: number; y: number } | 'center' {
    if (beside === undefined) return 'center';
    const room = window.element.parentElement?.clientWidth ?? 0;
    const { x, y } = beside.position;
    const width = AWAKEN_INFO.width;
    const right = x + beside.scaledSize.width + GAP;
    if (room <= 0 || right + width <= room) return { x: right, y };
    if (x - GAP - width >= 0) return { x: x - GAP - width, y };
    return 'center';
  }

  private ensureLoaded(): void {
    if (this.loading !== null) return;
    this.loading = this.host.load().then((table) => {
      this.table = table;
      this.loaded = true;
      this.draw();
    }, () => {
      this.loaded = true;
      this.draw();
    });
  }

  private draw(): void {
    const window = this.window;
    if (window === null) return;
    const doc = this.host.ui.doc;
    window.control('WIDC_TABS').replaceChildren(
      tabStrip(doc, this.host.ui.art, TABS_WIDTH, INFO_TABS.map((tab) => tab.label), this.tab, (index) => this.choose(index)),
    );
    const texts = this.host.texts();
    if (this.table === null || texts === undefined) {
      const words = this.loaded ? MISSING : LOADING;
      window.setText('WIDC_TEXT1', words);
      window.setContent('WIDC_TEXT2', words);
      return;
    }
    const info = awakenInfo(this.table, INFO_TABS[this.tab]!.part, texts);
    window.setContent('WIDC_TEXT1', ...this.head(info));
    window.setContent('WIDC_TEXT2', ...info.stats.map((stat) => this.statBlock(stat)));
  }

  /** The lines (`Each awakening gives 1, 2 or 3 lines (about equally likely).`) and the triple scroll's. */
  private head(info: AwakenInfo): HTMLElement[] {
    const doc = this.host.ui.doc;
    const row = (className: string, text: string): HTMLElement => {
      const element = doc.createElement('div');
      element.className = className;
      element.textContent = text;
      return element;
    };
    return [
      row('awaken-info-lines', linesText(info.lines)),
      row('awaken-info-note', `Scroll of Triple Awakening: always ${TRIPLE_LINES} lines.`),
    ];
  }

  /**
   * One stat: its name and, right after it, its chance a line (`(any value: 1 in 14 lines)`); its values, each with its own
   * chance a line beside it, in two columns read down (the first half on the left); the kinds of item that can roll it.
   */
  private statBlock(stat: AwakenInfo['stats'][number]): HTMLElement {
    const doc = this.host.ui.doc;
    const block = doc.createElement('section');
    block.className = 'awaken-info-stat';
    block.dataset.dst = String(stat.dst);
    const head = doc.createElement('div');
    head.className = 'awaken-info-stat-head';
    const name = doc.createElement('span');
    name.className = 'awaken-info-name';
    name.textContent = stat.name;
    const chance = doc.createElement('span');
    chance.className = 'awaken-info-chance';
    chance.textContent = `(any value: ${chanceText(stat.chance)})`;
    head.append(name, chance);
    const values = doc.createElement('div');
    values.className = 'awaken-info-values';
    const rows = Math.ceil(stat.values.length / 2);
    values.style.gridTemplateRows = `repeat(${Math.max(1, rows)}, auto)`;
    stat.values.forEach((value, index) => {
      const cell = doc.createElement('span');
      cell.className = index < rows ? 'awaken-info-value' : 'awaken-info-value is-right';
      const words = doc.createElement('b');
      words.textContent = value.text;
      const odds = doc.createElement('i');
      odds.textContent = chanceText(value.perLine);
      cell.append(words, odds);
      values.append(cell);
    });
    const items = doc.createElement('div');
    items.className = 'awaken-info-items';
    items.textContent = `Rolls on: ${stat.items.join(', ')}`;
    block.append(head, values, items);
    return block;
  }
}
