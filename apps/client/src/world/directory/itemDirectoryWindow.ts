// custom (owner 2026-11-24, "Item Directory"; docs/2026-11-24-item-directory.md): a window to look any item up, from Start ->
// Extras. It is no window of Neuz's; it is laid out as V15's own (ResWindow, the edit tiles, the list box, the group bar,
// the tooltip's lines and colours, the WndTabTile tab strip under its pages):
//
//   left       the search (any part of the name, any case; 150 ms after the last key) and the matches, icon and name, the
//              items with a known source first; 100 a page, "More" for the next
//   right      the item: its name in the group bar, its icon, its tooltip lines (itemTooltip, the viewer's colours), its kind
//   the tabs   Monsters: every monster that gives it (its own drops, the random-kind drops, the world-wide drops, the quest
//              drops), the best live chance first, sortable by chance, level and name, with the level, Giant / Boss, the
//              places (the .rgn spawns) and the chance at the live rate with the x1 chance under it
//              Other sources: NPC shops, quest rewards, exchanges, gift boxes, packages, chests, the ground, Craft Card
//   the foot   the live rate, and what a chance assumes
//
// The catalog (`data/itemDirectory.json`) loads the first time the window opens; until it has, or without it, the search and
// the details still work and the sources say why they are missing. The phone: the list first (the search, then the matches
// in two columns), a pick shows the item with a Back button, its lines on the left and its sources on the right (style.css,
// `.hud-item-dir`, 2026-12-03).

import type { WebItemDirectory, WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { GameData } from '../gameData';
import { TabPages } from '../hud/guildCombat/tabs';
import type { UiArt } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { itemTooltip } from '../items/itemTooltip';
import type { TooltipLine, TooltipViewer } from '../items/itemTooltip';
import { craftKindOf } from '../items/craftCardRules';
import { AURORA_ACCESSORIES, AURORA_PIECES, CRAFT_ACCESSORY_KINDS } from '../items/craftAccessoryRules';
import { EX_PROTECT } from '../items/newScrolls';
import {
  buildSearchIndex, formatChance, formatRaw, kindLine, monsterRows, otherSources, placeLines, searchItems,
} from './directoryData';
import type { MonsterRow, SearchEntry } from './directoryData';

const EDIT = 'WndEditTile00.tga';
const GROUP = 'WndEditTile200.tga';
/** The search waits this long after the last key. */
export const SEARCH_DELAY_MS = 150;
/** Matches and monster rows drawn at a time; "More" draws the next as many. */
export const PAGE_ROWS = 100;
const MONSTER_PAGE = 60;
/** The most matches a search keeps. */
const MAX_MATCHES = 2000;

export const ITEM_DIRECTORY_LAYOUT: ResLayout = {
  title: 'Item Directory',
  // the whole window: the controls' client area (to 424) plus the title bar and the frame's edges (46, as the Teleport window's)
  width: 624,
  height: 472,
  controls: [
    { kind: 'edit', id: 'WIDC_EDIT1', rect: [8, 8, 200, 28], tile: EDIT, maxLength: 40 },
    { kind: 'static', id: 'WIDC_STATIC3', rect: [8, 31, 200, 46] },
    { kind: 'list', id: 'WIDC_LISTBOX1', rect: [8, 48, 200, 416], tile: EDIT },
    { kind: 'static', id: 'WIDC_STATIC1', rect: [208, 8, 608, 26], group: GROUP },
    { kind: 'custom', id: 'WIDC_CUSTOM1', rect: [208, 30, 248, 70], tile: EDIT },
    { kind: 'text', id: 'WIDC_TEXT1', rect: [252, 30, 608, 166], tile: EDIT, scroll: true },
    { kind: 'custom', id: 'WIDC_CUSTOM2', rect: [208, 172, 608, 380] },
    { kind: 'text', id: 'WIDC_TEXT2', rect: [208, 382, 608, 424] },
    // ButtCharApply.tga is 200 x 20, four states of 50: the phone's Back (hidden on the desktop, style.css)
    { kind: 'button', id: 'WIDC_BACK', rect: [208, 8, 258, 28], picture: 'ButtCharApply.tga', label: 'Back', quarter: 50 },
  ],
};

/** What the window asks of the world screen. */
export interface ItemDirectoryHost {
  /** The game data the client holds (items, texts, ...); undefined before the world has loaded it. */
  data(): GameData | undefined;
  /** Who judges the tooltip's colours: the own player. */
  viewer(): TooltipViewer | null;
  /** The catalog (loaded once, the first time it is asked for); null without one. */
  load(): Promise<WebItemDirectory | null>;
  /** 2026-12-02: what the own player wears on part `part` (`PARTS_*`), so a set's pieces and effects show as reached. */
  worn?(part: number): InventoryItem | undefined;
}

type SortKey = 'chance' | 'level' | 'name';

export class ItemDirectoryWindow {
  readonly window: ResWindow;
  private directory: WebItemDirectory | null = null;
  private loading: Promise<void> | null = null;
  private loaded = false;
  private index: SearchEntry[] | null = null;
  private matches: SearchEntry[] = [];
  private shownMatches = 0;
  private selected: number | null = null;
  private timer = 0;
  private sort: SortKey = 'chance';
  private monsters: MonsterRow[] = [];
  private shownMonsters = 0;
  private readonly tabs: TabPages;
  private readonly monsterPage: HTMLElement;
  private readonly otherPage: HTMLElement;
  private readonly icon: HTMLImageElement;
  /** A press went down on the window since it opened (as the Teleport window: the opening tap must not pick a row). */
  private pressed = false;

  constructor(private readonly host: ItemDirectoryHost, private readonly art: UiArt, private readonly doc: Document = document) {
    const window = new ResWindow(ITEM_DIRECTORY_LAYOUT, art, doc);
    this.window = window;
    const frame = window.frame.element;
    frame.classList.add('hud-item-dir');
    frame.dataset.view = 'list';
    window.frame.overBag = true;
    frame.addEventListener('pointerdown', () => { this.pressed = true; }, true);

    const input = window.input('WIDC_EDIT1');
    input.placeholder = 'Search items';
    input.setAttribute('aria-label', 'Search items by name');
    // 2026-12-03 (owner: the phone's search): a clear button at the field's end while it has words (the phone's only,
    // style.css); it empties the field and keeps the keyboard up for the next name
    const clear = doc.createElement('button');
    clear.type = 'button';
    clear.className = 'item-dir-clear';
    clear.textContent = '×';
    clear.setAttribute('aria-label', 'Clear the search');
    clear.hidden = true;
    clear.addEventListener('click', () => {
      input.value = '';
      clear.hidden = true;
      (this.doc.defaultView ?? globalThis).clearTimeout(this.timer);
      this.search();
      input.focus();
    });
    input.after(clear);
    input.addEventListener('input', () => {
      clear.hidden = input.value === '';
      this.queueSearch();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        (this.doc.defaultView ?? globalThis).clearTimeout(this.timer);
        this.search();
        const first = this.matches[0];
        if (first !== undefined) this.choose(first.id);
      }
    });
    window.control('WIDC_LISTBOX1').setAttribute('aria-label', 'Matching items');
    window.control('WIDC_LISTBOX1').classList.add('item-dir-results');

    const iconBox = window.control('WIDC_CUSTOM1');
    iconBox.classList.add('item-dir-icon');
    this.icon = doc.createElement('img');
    this.icon.alt = '';
    this.icon.hidden = true;
    iconBox.append(this.icon);

    const sources = window.control('WIDC_CUSTOM2');
    sources.classList.add('item-dir-sources');
    this.tabs = new TabPages(doc, art, ['Monsters', 'Other sources'], 400);
    [this.monsterPage, this.otherPage] = this.tabs.pages as [HTMLElement, HTMLElement];
    this.monsterPage.classList.add('item-dir-page');
    this.otherPage.classList.add('item-dir-page');
    sources.append(this.tabs.element);
    this.tabs.select(0);

    window.control('WIDC_TEXT2').classList.add('item-dir-foot');
    const back = window.button('WIDC_BACK');
    back.dataset.word = 'Back';
    back.title = 'Back to the list';
    back.addEventListener('click', () => { frame.dataset.view = 'list'; });

    this.showEmpty();
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  get element(): HTMLElement {
    return this.window.element;
  }

  /** The Start menu line: open it, or close it when it is open. */
  toggle(): void {
    if (this.window.isOpen) this.window.close();
    else this.open();
  }

  open(): void {
    this.pressed = false;
    this.window.open();
    this.ensureLoaded();
    const input = this.window.input('WIDC_EDIT1');
    // a phone's keyboard only comes up on the player's own tap
    if (!(this.doc.defaultView?.matchMedia?.('(pointer: coarse)').matches ?? false)) input.focus();
  }

  close(): void {
    this.window.close();
  }

  dispose(): void {
    (this.doc.defaultView ?? globalThis).clearTimeout(this.timer);
    this.window.dispose();
  }

  /** Opens the window on an item (the window's own links: a box's or an exchange's item). */
  show(itemId: number): void {
    if (!this.window.isOpen) this.open();
    this.choose(itemId);
  }

  // ---- loading -------------------------------------------------------------------------------------------------------

  private ensureLoaded(): void {
    if (this.loading !== null) return;
    this.setFoot('Loading the item sources...');
    this.loading = this.host.load().then((directory) => {
      this.directory = directory;
      this.loaded = true;
      this.index = null; // made again with the known sources
      this.setFoot(this.footText());
      if (this.window.input('WIDC_EDIT1').value.trim() !== '') this.search();
      if (this.selected !== null) this.renderSources(this.selected);
    }, () => {
      this.loaded = true;
      this.setFoot(this.footText());
    });
  }

  private footText(): string {
    const directory = this.directory;
    if (directory === null) return 'Item sources are not available right now. Item details still show.';
    return ruleText(directory);
  }

  private setFoot(text: string): void {
    this.window.setText('WIDC_TEXT2', text);
  }

  // ---- search --------------------------------------------------------------------------------------------------------

  private queueSearch(): void {
    const view = this.doc.defaultView ?? globalThis;
    view.clearTimeout(this.timer);
    this.timer = view.setTimeout(() => this.search(), SEARCH_DELAY_MS) as unknown as number;
  }

  private searchIndex(): SearchEntry[] | null {
    const data = this.host.data();
    if (data === undefined) return null;
    this.index ??= buildSearchIndex(data.itemProps, this.directory);
    return this.index;
  }

  private search(): void {
    const query = this.window.input('WIDC_EDIT1').value;
    const index = this.searchIndex();
    if (query.trim() === '' || index === null) {
      this.matches = [];
      this.renderMatches(query.trim() === '' ? 'Type a name, or part of one.' : 'The item list is still loading.');
      return;
    }
    const { results, total } = searchItems(index, query, MAX_MATCHES);
    this.matches = results;
    this.shownMatches = 0;
    this.renderMatches(total === 0 ? 'No item has that in its name.' : null, total);
  }

  private renderMatches(empty: string | null, total = 0): void {
    const list = this.window.control('WIDC_LISTBOX1');
    list.replaceChildren();
    list.scrollTop = 0;
    if (empty !== null) {
      this.window.setText('WIDC_STATIC3', '');
      const note = this.doc.createElement('div');
      note.className = 'item-dir-note';
      note.textContent = empty;
      list.append(note);
      return;
    }
    this.window.setText('WIDC_STATIC3', total > this.matches.length
      ? `${this.matches.length.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} items`
      : `${total.toLocaleString('en-US')} item${total === 1 ? '' : 's'}`);
    this.moreMatches();
  }

  /** The next page of matches, with a "More" line after them while some are left. */
  private moreMatches(): void {
    const list = this.window.control('WIDC_LISTBOX1');
    list.querySelector('.item-dir-more')?.remove();
    const data = this.host.data();
    const next = this.matches.slice(this.shownMatches, this.shownMatches + PAGE_ROWS);
    // names that come more than once are told apart by their level and id
    const counts = new Map<string, number>();
    for (const entry of this.matches) counts.set(entry.lower, (counts.get(entry.lower) ?? 0) + 1);
    for (const entry of next) {
      const prop = data?.itemProps.get(entry.id);
      const row = this.doc.createElement('div');
      row.setAttribute('role', 'option');
      row.dataset.item = String(entry.id);
      row.toggleAttribute('data-unknown', !entry.known);
      row.setAttribute('aria-selected', String(entry.id === this.selected));
      const img = this.doc.createElement('img');
      img.className = 'item-dir-row-icon';
      img.alt = '';
      img.loading = 'lazy';
      if (prop?.icon) img.src = this.art.url(prop.icon);
      const name = this.doc.createElement('span');
      name.className = 'item-dir-row-name';
      name.textContent = entry.name;
      row.append(img, name);
      const twins = (counts.get(entry.lower) ?? 0) > 1;
      const level = prop?.limitLevel ?? prop?.itemLevel;
      if (twins) {
        const tag = this.doc.createElement('span');
        tag.className = 'item-dir-row-tag';
        tag.textContent = `${level !== undefined && level > 0 ? `Lv ${level} ` : ''}#${entry.id}`;
        row.append(tag);
      }
      row.title = `${entry.name}${twins ? ` (#${entry.id})` : ''}${entry.known ? '' : ' - no known source'}`;
      row.addEventListener('click', () => {
        if (!this.pressed) return;
        this.choose(entry.id);
      });
      list.append(row);
    }
    this.shownMatches += next.length;
    if (this.shownMatches < this.matches.length) list.append(this.moreRow(this.matches.length - this.shownMatches, () => this.moreMatches()));
  }

  private moreRow(left: number, more: () => void): HTMLElement {
    const row = this.doc.createElement('button');
    row.type = 'button';
    row.className = 'item-dir-more';
    row.textContent = `More (${left.toLocaleString('en-US')} left)`;
    row.addEventListener('click', more);
    return row;
  }

  // ---- the chosen item -------------------------------------------------------------------------------------------------

  private choose(itemId: number): void {
    this.selected = itemId;
    this.window.frame.element.dataset.view = 'item';
    for (const row of this.window.control('WIDC_LISTBOX1').querySelectorAll<HTMLElement>('[role="option"]')) {
      row.setAttribute('aria-selected', String(row.dataset.item === String(itemId)));
    }
    const data = this.host.data();
    const prop = data?.itemProps.get(itemId);
    this.renderDetails(itemId, prop, data);
    this.renderSources(itemId);
  }

  private showEmpty(): void {
    this.window.setText('WIDC_STATIC1', 'Item Directory');
    this.icon.hidden = true;
    this.window.setText('WIDC_TEXT1', 'Search for an item on the left to see what it is and where it comes from.');
    this.monsterPage.replaceChildren(this.note('Pick an item to see the monsters that drop it.'));
    this.otherPage.replaceChildren(this.note('Pick an item to see its shops, quests, boxes and other sources.'));
  }

  private renderDetails(itemId: number, prop: WebItemProp | undefined, data: GameData | undefined): void {
    if (prop === undefined || data === undefined) {
      this.window.setText('WIDC_STATIC1', `Item #${itemId}`);
      this.icon.hidden = true;
      this.window.setText('WIDC_TEXT1', 'This item is not in the item table.');
      return;
    }
    this.window.setText('WIDC_STATIC1', prop.name);
    if (prop.icon) {
      this.icon.src = this.art.url(prop.icon);
      this.icon.hidden = false;
    } else {
      this.icon.hidden = true;
    }
    let lines: TooltipLine[];
    try {
      // 2026-12-02 (owner): a set piece lists each set effect with the pieces it needs, (2/4), (3/4) ...
      const worn = this.host.worn?.bind(this.host);
      lines = itemTooltip({ objectId: -1, itemId, count: 1 }, prop, data, {
        flag: 'other', viewer: this.host.viewer(), setTiers: true, ...(worn !== undefined ? { worn } : {}),
      });
    } catch {
      lines = [[{ text: prop.name, color: 0x2e70a9, bold: true }]];
    }
    const kind = kindLine(prop);
    const nodes: Node[] = [];
    lines.forEach((line, i) => {
      const row = this.doc.createElement('div');
      row.className = 'item-dir-line';
      for (const run of line) {
        const span = this.doc.createElement('span');
        span.textContent = run.text;
        span.style.color = `#${run.color.toString(16).padStart(6, '0')}`;
        if (run.bold) span.style.fontWeight = 'bold';
        if (run.strike) span.style.textDecoration = 'line-through';
        row.append(span);
      }
      nodes.push(row);
      if (i === 0 && kind !== '') nodes.push(this.line(`Kind: ${kind}`, 'item-dir-kind'));
    });
    this.window.setContent('WIDC_TEXT1', ...nodes);
    this.window.control('WIDC_TEXT1').scrollTop = 0;
  }

  private renderSources(itemId: number): void {
    const directory = this.directory;
    if (directory === null) {
      const why = this.loaded ? 'Item sources are not available right now.' : 'Loading the item sources...';
      this.monsterPage.replaceChildren(this.note(why));
      this.otherPage.replaceChildren(this.note(why));
      this.tabs.setLabel(0, 'Monsters');
      this.tabs.setLabel(1, 'Other sources');
      return;
    }
    const texts = this.host.data()?.texts ?? new Map();
    // in the order the player last picked (monsterRows gives the best chance first)
    this.monsters = monsterRows(directory, itemId, texts).sort(sorter(this.sort));
    this.shownMonsters = 0;
    this.renderMonsters();
    const others = this.renderOthers(itemId, directory);
    this.tabs.setLabel(0, `Monsters (${this.monsters.length})`);
    this.tabs.setLabel(1, `Other sources (${others})`);
    // the tab with something in it
    this.tabs.select(this.monsters.length === 0 && others > 0 ? 1 : 0);
  }

  private renderMonsters(): void {
    const page = this.monsterPage;
    page.replaceChildren();
    page.scrollTop = 0; // 2026-12-03: a new item or order starts at its top, not where the last list was scrolled to
    if (this.monsters.length === 0) {
      page.append(this.note('No monster drops this item.'));
      return;
    }
    const head = this.doc.createElement('div');
    head.className = 'item-dir-sort';
    head.append(this.text('Sort:'));
    for (const [key, label] of [['chance', 'Chance'], ['level', 'Level'], ['name', 'Name']] as const) {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.toggleAttribute('data-chosen', this.sort === key);
      button.setAttribute('aria-pressed', String(this.sort === key));
      button.addEventListener('click', () => {
        this.sort = key;
        this.monsters.sort(sorter(key));
        this.shownMonsters = 0;
        this.renderMonsters();
      });
      head.append(button);
    }
    const list = this.doc.createElement('div');
    list.className = 'item-dir-list';
    list.setAttribute('role', 'list');
    // the foot's rule again under the rows, which the phone shows in the place of the foot (style.css)
    const rule = this.note(this.directory === null ? '' : ruleText(this.directory));
    rule.classList.add('item-dir-rule');
    page.append(head, list, rule);
    this.moreMonsters(list);
  }

  private moreMonsters(list: HTMLElement): void {
    list.querySelector('.item-dir-more')?.remove();
    const next = this.monsters.slice(this.shownMonsters, this.shownMonsters + MONSTER_PAGE);
    for (const row of next) list.append(this.monsterRow(row));
    this.shownMonsters += next.length;
    if (this.shownMonsters < this.monsters.length) {
      list.append(this.moreRow(this.monsters.length - this.shownMonsters, () => this.moreMonsters(list)));
    }
  }

  private monsterRow(row: MonsterRow): HTMLElement {
    const el = this.doc.createElement('div');
    el.className = 'item-dir-mon';
    el.setAttribute('role', 'listitem');
    el.dataset.monster = String(row.monster);
    el.dataset.way = row.way;
    const top = this.doc.createElement('div');
    top.className = 'item-dir-mon-top';
    const name = this.doc.createElement('span');
    name.className = 'item-dir-mon-name';
    name.textContent = row.name;
    top.append(name);
    if (row.giant || row.boss) {
      const tag = this.doc.createElement('span');
      tag.className = row.giant ? 'item-dir-giant' : 'item-dir-boss';
      tag.textContent = row.giant ? 'Giant' : 'Boss';
      top.append(tag);
    }
    const chance = this.doc.createElement('span');
    chance.className = 'item-dir-chance';
    chance.textContent = formatChance(row.live);
    top.append(chance);

    const info = this.doc.createElement('div');
    info.className = 'item-dir-mon-info';
    const level = row.level > 0 ? `Lv ${row.level}` : 'Lv ?';
    const way = row.way === 'kind' ? ` - random ${row.pick === 1 ? 'pick' : `pick of ${row.pick}`}`
      : row.way === 'event' ? ' - world drop'
      : row.way === 'quest' ? ` - only on quest: ${row.quest?.title ?? ''}` : '';
    const count = row.count > 1 ? ` - x1-${row.count}` : '';
    const plus = row.plus !== undefined ? ` - +${row.plus}` : '';
    info.append(this.text(`${level}${way}${count}${plus}`));
    const base = this.doc.createElement('span');
    base.className = 'item-dir-base';
    base.textContent = row.way === 'quest' ? 'not changed by the rate' : `x1: ${formatChance(row.base)}`;
    info.append(base);

    const places = this.doc.createElement('div');
    places.className = 'item-dir-places';
    const summoned = row.summonedBy.length > 0 ? `Summoned in battle by ${row.summonedBy.join(', ')}` : null;
    if (row.roams && row.places.length > 0) {
      // 2026-12-02: a random event monster stands at one of its spots at a time
      places.textContent = `Moves between ${row.places.map((p) => p.label).join(' / ')} (one at a time)`;
      places.title = row.places.map((p) => `${p.label} (near ${p.x}, ${p.z})`).join('\n');
    } else if (row.places.length === 0) {
      places.textContent = summoned ?? 'No fixed spawn';
    } else {
      const shown = row.places.slice(0, 3).map((p) => `${p.label} x${p.count}`);
      places.textContent = shown.join(' / ') + (row.places.length > 3 ? ` / +${row.places.length - 3} more` : '');
      places.title = [
        ...row.places.map((p) => `${p.label}: ${p.count} in ${p.spots} spot${p.spots === 1 ? '' : 's'} (near ${p.x}, ${p.z})`),
        ...(summoned === null ? [] : [summoned]),
      ].join('\n');
    }
    el.append(top, info, places);
    const tips = [
      row.raw !== undefined ? `Data: ${formatRaw(row.raw)}` : null,
      row.way !== 'quest' && row.maxItems > 0 ? `At most ${row.maxItems} items a kill (Maxitem)` : null,
      row.flying ? 'Flying: drops go to the bag' : null,
      row.noLevelCut ? 'No level-gap cut' : null,
      row.way === 'kind' ? `One random item of its kind and level range; this is one of ${row.pick}` : null,
    ].filter((t) => t !== null);
    if (tips.length > 0) el.title = tips.join('\n');
    return el;
  }

  /** The other sources' rows; returns how many. */
  private renderOthers(itemId: number, directory: WebItemDirectory): number {
    const page = this.otherPage;
    page.replaceChildren();
    page.scrollTop = 0;
    const data = this.host.data();
    const texts = data?.texts ?? new Map();
    const itemName = (id: number): string => (id === 0 ? '' : data?.itemProps.get(id)?.name ?? `Item #${id}`);
    const list = this.doc.createElement('div');
    list.className = 'item-dir-list';
    list.setAttribute('role', 'list');
    let count = 0;
    const seen = new Set<string>();
    for (const source of otherSources(directory, itemId)) {
      const el = this.doc.createElement('div');
      el.className = 'item-dir-src';
      el.setAttribute('role', 'listitem');
      el.dataset.kind = source.t;
      const head = this.doc.createElement('div');
      head.className = 'item-dir-src-head';
      const sub = this.doc.createElement('div');
      sub.className = 'item-dir-src-info';
      switch (source.t) {
        case 'shop': {
          head.append(this.text(`Sold by ${source.npc}`));
          if (source.chip === true) head.append(this.tag('Red Chips'));
          const where = source.at === undefined ? [] : placeLines(directory, source.at, texts).map((p) => p.label);
          sub.textContent = [source.tab.trim() === '' ? null : `Tab: ${source.tab.trim()}`, where.length > 0 ? where.join(' / ') : null]
            .filter((t) => t !== null).join(' - ') || 'NPC shop';
          break;
        }
        case 'reward': {
          head.append(this.text(`Quest reward: ${directory.quests[String(source.quest)] ?? `Quest ${source.quest}`}`));
          const who = [
            source.count > 1 ? `x${source.count}` : null,
            source.sex === 0 ? 'male characters' : source.sex === 1 ? 'female characters' : null,
            source.job !== undefined ? `job: ${data?.jobs[source.job]?.title || `#${source.job}`}` : null,
          ].filter((t) => t !== null);
          sub.textContent = who.length > 0 ? who.join(' - ') : 'Given when the quest is completed';
          break;
        }
        case 'exchange': {
          head.append(this.text(`Exchange: ${source.npcs.join(', ')}`));
          head.append(this.chance(source.p));
          // what it takes, each item a link to it
          sub.append(this.text(`${source.set === '' ? '' : `${source.set} - `}needs`));
          if (source.needs.length === 0) sub.append(this.text('nothing'));
          source.needs.forEach(([id, n], i) => {
            const amount = `x${n.toLocaleString('en-US')}${i < source.needs.length - 1 ? ',' : ''}`;
            if (id > 0 && data?.itemProps.has(id) && data.itemProps.get(id)!.kind1 !== 0) sub.append(this.link(id, itemName(id)), this.text(amount));
            else sub.append(this.text(`${id > 0 ? itemName(id) : 'Penya'} ${amount}`));
          });
          if (source.count > 1) sub.append(this.text(`- gives x${source.count}`));
          break;
        }
        case 'box': {
          head.append(this.text('Inside '), this.link(source.box, itemName(source.box)));
          head.append(this.chance(source.p));
          sub.textContent = `Opening one gives one of its items${source.count > 1 ? ` (this one x${source.count})` : ''}`;
          break;
        }
        case 'pack': {
          head.append(this.text('In the package '), this.link(source.box, itemName(source.box)));
          sub.textContent = `Every opening gives it${source.count > 1 ? ` x${source.count}` : ''}`;
          break;
        }
        case 'chest': {
          head.append(this.text(`Chest: ${placeLines(directory, [source.at], texts)[0]?.label ?? ''}`));
          head.append(this.chance(source.p));
          sub.textContent = 'Chance per opening';
          break;
        }
        case 'ground': {
          head.append(this.text(`On the ground: ${placeLines(directory, [source.at], texts)[0]?.label ?? ''}`));
          sub.textContent = `${source.at.n} there at a time, they come back`;
          break;
        }
        default:
          continue;
      }
      const key = `${head.textContent}|${sub.textContent}`;
      if (seen.has(key)) continue; // the same shop tab placed twice, the same pack line twice
      seen.add(key);
      el.append(head, sub);
      list.append(el);
      count++;
    }
    // custom (owner 2026-11-19): Bozman's Craft Card makes the top cards (items/craftCardRules.ts mirrors the World's rules)
    const craftKind = craftKindOf(itemId);
    if (craftKind !== null) {
      const el = this.doc.createElement('div');
      el.className = 'item-dir-src';
      el.setAttribute('role', 'listitem');
      el.dataset.kind = 'craft';
      const head = this.doc.createElement('div');
      head.className = 'item-dir-src-head';
      head.textContent = 'Craft Card (Bozman)';
      const sub = this.doc.createElement('div');
      sub.className = 'item-dir-src-info';
      // custom (owner 2026-12-29): the job weapon cards have a line of their own, four cards a grade
      sub.textContent = craftKind === 'jobA' ? 'Combine job A cards and a Craft Stone: up to 45% success, then one of the 4 job S cards at random'
        : craftKind === 'job' ? 'Combine job B cards and a Craft Stone: up to 90% success, then one of the 4 job A cards at random'
        : craftKind === 'weaponA' ? 'Combine A cards and a Craft Stone: up to 45% success, then one of the 5 S cards at random'
        : 'Combine lower cards and a Craft Stone: up to 90% success, then one of the 5 top cards of that kind at random';
      el.append(head, sub);
      list.append(el);
      count++;
    }
    // custom (owner 2026-12-23): Bozman's Craft Accessory makes the Aurora accessories (24 since 2026-12-29, 8 a kind); its pieces come from the last boss's chests
    // (and from EX Floor 2's monsters: those are in the directory's own drop lists)
    const piece = AURORA_PIECES.includes(itemId);
    if (piece || AURORA_ACCESSORIES.includes(itemId)) {
      const kind = CRAFT_ACCESSORY_KINDS[AURORA_ACCESSORIES.indexOf(itemId) % 3] ?? '';
      const el = this.doc.createElement('div');
      el.className = 'item-dir-src';
      el.setAttribute('role', 'listitem');
      el.dataset.kind = 'craft';
      const head = this.line(piece ? 'Dungeons, Hard' : 'Craft Accessory (Bozman)', 'item-dir-src-head');
      const sub = this.line(piece ? "The final boss's chest. Frozen Kebaras and Saint Morning Circus: 4 to 6 pieces in the aurora chest, 2 to 5 in the others. Coral Isle: 1 piece. Each is a ring, earring or necklace piece at random"
        : `10 Aurora ${kind} Pieces and 10 Craft Stones: 50% success (up to 65% for VIPs), then one of the 8 Aurora ${kind.toLowerCase()}s at random`, 'item-dir-src-info');
      el.append(head, sub);
      list.append(el);
      count++;
    }
    // custom (owner 2026-12-23): the EX Protection Scroll is only made
    if (itemId === EX_PROTECT) {
      const el = this.doc.createElement('div');
      el.className = 'item-dir-src';
      el.setAttribute('role', 'listitem');
      el.dataset.kind = 'craft';
      el.append(this.line('Create EX Protection Scroll (Peach)', 'item-dir-src-head'),
        this.line('One Scroll of SProtect, XProtect, GProtect and AProtect: always succeeds', 'item-dir-src-info'));
      list.append(el);
      count++;
    }
    page.append(count === 0
      ? this.note(directory.items[String(itemId)] === undefined && !directory.events.some((e) => e.item === itemId)
        ? 'No known source. It may come only from events, the Item Mall or a GM.'
        : 'No other source than monsters.')
      : list);
    return count;
  }

  // ---- small pieces ----------------------------------------------------------------------------------------------------

  private note(text: string): HTMLElement {
    const note = this.doc.createElement('div');
    note.className = 'item-dir-note';
    note.textContent = text;
    return note;
  }

  private line(text: string, className: string): HTMLElement {
    const row = this.doc.createElement('div');
    row.className = className;
    row.textContent = text;
    return row;
  }

  private text(value: string): HTMLElement {
    const span = this.doc.createElement('span');
    span.textContent = value;
    return span;
  }

  private tag(value: string): HTMLElement {
    const span = this.doc.createElement('span');
    span.className = 'item-dir-boss';
    span.textContent = value;
    return span;
  }

  private chance(p: number | null): HTMLElement {
    const span = this.doc.createElement('span');
    span.className = 'item-dir-chance';
    span.textContent = formatChance(p);
    return span;
  }

  /** An item's name that opens it in the window. */
  private link(itemId: number, name: string): HTMLElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'item-dir-link';
    button.textContent = name;
    button.title = `Look up ${name}`;
    button.addEventListener('click', () => this.choose(itemId));
    return button;
  }
}

/** What a chance assumes, under the lists. */
export function ruleText(directory: WebItemDirectory): string {
  return `Per kill at the live item rate x${trimRate(directory.itemRate.value)} (x1 under it), a killer at most 1 level above `
    + 'the monster, no drop buffs or events. Killer higher: +2 x0.8, +3-4 x0.6, +5-7 x0.3, +8 x0.1 (not quest drops).';
}

const trimRate = (rate: number): string => (Number.isInteger(rate) ? String(rate) : rate.toFixed(2).replace(/0+$/, ''));

function sorter(key: SortKey): (a: MonsterRow, b: MonsterRow) => number {
  if (key === 'level') return (a, b) => a.level - b.level || (b.live ?? -1) - (a.live ?? -1) || a.name.localeCompare(b.name);
  if (key === 'name') return (a, b) => a.name.localeCompare(b.name) || a.level - b.level;
  return (a, b) => (b.live ?? -1) - (a.live ?? -1) || a.level - b.level || a.name.localeCompare(b.name);
}

