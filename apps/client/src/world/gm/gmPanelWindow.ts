// custom (owner 2026-12-23, "create ingame GM Panel so it's easier for GM to like create item, sro, createnpc, pierce,
// enhance, add jewels etc"): the GM Panel, from Start -> Systems, for game masters and Event GMs only. V15 has none (its
// CWndAdminCreateItem only made items). What it offers and the chat lines it sends are gmPanelRules.ts; the World checks
// every one of them again.
//
//   Create     items found by name or ID, a press picks one; the amount; Create
//   Edit item  the bag's unworn items at the left; the picked one's upgrade, element, sockets, cards, jewels and stats; one Apply;
//              2026-12-26: Make Extreme / Make Ultimate on a piece or weapon that has that form, and the jewels picked by stat
//   Monsters   found by name, level or ID; how many, aggressive or not; Spawn; the targeted one removed
//   GM tools   the modes, the level and job, Penya, a player gone to or brought here, an announcement
//   VIP Drops  full administrators: the random list and the items sent to VIPs, on the website (gmDrops.ts)
//
// It changes the GM's own bag only, and has no button that empties it (the owner's approved design). One layout for the
// desktop and the phone (held on its side): the phone shows the window fitted whole.
//
// V15's look (owner 2026-12-23, "Make buttons and labels follow the v15 theme"): the tabs on WndTabTile (turned over, as the
// Skill window's, being above their page), the buttons a word on START's picture, the ticks ButtCheck.bmp, the boxes and fields
// WndEditTile, a list's arrow ButtQuickListDn, the labels a static's blue.

import type { WebItemProp } from '@flyffweb/formats';
import { awakeningLine, dstTid } from '@flyffweb/protocol';
import type { InventoryItem } from '@flyffweb/protocol';
import { buildSearchIndex, searchItems } from '../directory/directoryData';
import type { SearchEntry } from '../directory/directoryData';
import type { GameData } from '../gameData';
import { Mode } from '../gmModes';
import { themeUrl } from '../hud/art';
import type { UiArt } from '../hud/art';
import { wordButton } from '../hud/button';
import { textButton } from '../hud/numpad';
import { sixFrameButton } from '../hud/radio';
import { ResWindow } from '../hud/resWindow';
import { stretchedEditTiles, tabStrip } from '../hud/tiles';
import { GmDropsTab } from './gmDrops';
import type { GmDropsHost, GmParts } from './gmDrops';
import {
  ELEMENTS, GM_STATS, MAX_CREATE, MAX_ELEMENT, MAX_PENYA, MAX_SPAWN, MAX_STAT, MAX_STATS, announceLine, canCreate, cardsOf, clampAmount,
  createLine, editLines, editOf, editRules, editable, gemsOf, gmJobs, gmTabs, heldEdit, jewelsOf, makeLine, makeOf, mayUse, monsterIndex, penyaLine,
  playerName,
  removeLine, searchMonsters, spawnLine, summonLine, teleportLine,
} from './gmPanelRules';
import type { EditRules, GmJewel, GmMake, GmTab, ItemEdit, MonsterEntry } from './gmPanelRules';

const TAB_NAMES: Readonly<Record<GmTab, string>> = { create: 'Create', edit: 'Edit item', monsters: 'Monsters', tools: 'GM tools', drops: 'VIP Drops' };
/** The body's width (`WIDC_BODY`), which the tabs share out. */
const TABS_WIDTH = 616;
/** Cells and rows drawn at a time; "More" draws the next as many. */
const PAGE = 120;
/** The most matches a search keeps. */
const MAX_MATCHES = 2000;
/** The widest word button; longer words end in dots. */
const WORD_MAX = 190;
/** The items last made, kept in the browser, newest first. */
const RECENT_KEY = 'flyffweb.gmPanelRecent';
const MAX_RECENT = 12;
/** How long Apply waits for the item to change; the World says in the chat why it refused. */
const ANSWER_MS = 4000;
/** Shown before a search: Perin, the upgrade stones, the jewels and the protection scrolls (Resource/defineItem.h). */
const HANDY = [26456, 2034, 2035, 2036, 2029, 2030, 2031, 2032, 2033, 10464, 10488, 26473];
/** The words beside a monster's name by its rank, as the World's `EventGmRankOf` has them (RANK_BOSS 4, _MIDBOSS 5, _SUPER 7). */
const RANKS: Readonly<Record<number, string>> = { 4: 'Giant', 5: 'Boss', 7: 'Boss' };

export interface GmPanelHost {
  data(): GameData | undefined;
  /** The own player's authorization letter and modes (`Mode`). */
  authorization(): number;
  mode(): number;
  /** The unworn items of the bag, in its order. */
  bag(): InventoryItem[];
  /** The focused mover: a player, a monster or another NPC, or null. */
  target(): { objectId: number; name: string; isPlayer: boolean; isMonster: boolean } | null;
  /** A chat line to the World. */
  send(line: string): void;
  confirm(text: string, ok: () => void): void;
  /** The VIP Drops tab's calls to the website. */
  drops: Pick<GmDropsHost, 'run' | 'newRequestId'>;
  /** An item's tooltip by `anchor` (the desktop), or none (nulls). */
  tooltip(item: InventoryItem | null, anchor: HTMLElement | null, within: HTMLElement | null): void;
  mobile(): boolean;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

export class GmPanelWindow implements GmParts {
  private window: ResWindow | null = null;
  private body!: HTMLElement;
  private tab: GmTab = 'create';
  /** What the open tab last drew of the game (`signature`). */
  private drawn = '';

  private items: SearchEntry[] | null = null;
  private itemQuery = '';
  private itemPick: number | null = null;
  private itemCount = 1;

  private monsters: MonsterEntry[] | null = null;
  private monsterQuery = '';
  private monsterPick: number | null = null;
  private monsterCount = 1;
  private aggressive = false;

  private bagPick: number | null = null;
  private edit: ItemEdit | null = null;
  /** The picked item as `edit` was read from it: a change of it from the World reads it again. */
  private readFrom = '';
  private choosing: 'cards' | 'jewels' | null = null;
  /** The gem whose jewels the chooser shows (owner 2026-12-26); 0: the best one the item takes. */
  private gem = 0;
  /** A weapon being made Ultimate: the item it becomes, and the bag's items before. The World takes the old one out and puts
   * the new one in, so the pick follows it. */
  private making: { itemId: number; had: ReadonlySet<number> } | null = null;
  private note = '';
  private appliedAt = 0;

  private level = 120;
  private job = 0;
  private penya = 1_000_000;
  private player = '';
  private announcement = '';

  private readonly drops: GmDropsTab;

  constructor(private readonly host: GmPanelHost) {
    this.drops = new GmDropsTab({ ...host.drops, confirm: (text, ok) => host.confirm(text, ok) });
  }

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  toggle(): void {
    if (this.isOpen) { this.close(); return; }
    const tabs = gmTabs(this.host.authorization());
    if (tabs.length === 0) return;
    if (!tabs.includes(this.tab)) this.tab = tabs[0]!;
    this.show();
    this.draw();
    if (this.tab === 'drops') this.drops.opened();
  }

  close(): void {
    this.window?.frame.close();
  }

  dispose(): void {
    this.window?.dispose();
    this.window = null;
  }

  /** Now and then while open: the bag, the target and the modes as they are. */
  refresh(): void {
    if (!this.isOpen) return;
    const tabs = gmTabs(this.host.authorization());
    if (tabs.length === 0) { this.close(); return; }
    if (this.note === APPLYING && Date.now() - this.appliedAt >= ANSWER_MS) { this.note = 'Not changed. See the chat.'; this.making = null; this.drawn = ''; }
    if (this.signature() === this.drawn) return;
    if (this.tab === 'edit') this.reread();
    // a field being typed in keeps its words and its cursor: the tab is drawn again once it is left
    if (this.typing()) return;
    this.draw();
  }

  // ---- the window ------------------------------------------------------------------------------------------------------

  private show(): void {
    const { doc, art } = this.host.ui;
    if (this.window === null) {
      const window = new ResWindow({
        title: 'GM Panel', width: 640, height: 400,
        controls: [{ kind: 'custom', id: 'WIDC_BODY', rect: [6, 6, 622, 362] }],
        frame: this.host.mobile() ? { mobileScale: 1, fitWhole: true } : undefined,
      }, art, doc);
      window.frame.element.classList.add('hud-gm-panel');
      window.frame.overBag = true;
      window.frame.rememberAs = 'APP_GM_PANEL';
      window.onClose = () => this.host.tooltip(null, null, null);
      this.body = window.control('WIDC_BODY');
      this.window = window;
    }
    const layer = this.host.ui.layer();
    if (layer !== null && this.window.element.parentElement !== layer) layer.append(this.window.element);
    this.window.open();
  }

  private typing(): boolean {
    const active = this.host.ui.doc.activeElement;
    return active !== null && this.body.contains(active) && active.matches('input[type="text"], select');
  }

  private signature(): string {
    if (this.tab === 'drops') return 'drops'; // it draws its own changes (gmDrops.ts)
    if (this.tab === 'edit') return JSON.stringify(this.bagItems().map((item) => [item.objectId, item.itemId, stateOf(item)]));
    const target = this.host.target();
    return JSON.stringify([target?.objectId ?? null, target?.name ?? null, this.host.mode()]);
  }

  private draw(): void {
    if (this.window === null) return;
    this.host.tooltip(null, null, null);
    if (this.tab === 'edit') this.reread();
    this.drawn = this.signature();
    const ids = gmTabs(this.host.authorization());
    const tabs = tabStrip(this.host.ui.doc, this.host.ui.art, TABS_WIDTH, ids.map((id) => TAB_NAMES[id]), ids.indexOf(this.tab), (i) => {
      this.tab = ids[i]!;
      this.choosing = null;
      this.note = '';
      this.draw();
      if (this.tab === 'drops') this.drops.opened();
    }, true);
    tabs.classList.add('gm-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.querySelectorAll<HTMLElement>('.hud-tab-title').forEach((title, i) => {
      title.dataset.gm = `tab-${ids[i]}`;
      title.setAttribute('role', 'tab');
      title.setAttribute('aria-selected', String(ids[i] === this.tab));
    });
    const page = this.tab === 'create' ? this.drawCreate() : this.tab === 'edit' ? this.drawEdit()
      : this.tab === 'monsters' ? this.drawMonsters() : this.tab === 'drops' ? this.drops.draw(this) : this.el('div', '', this.boxed(this.drawTools()));
    page.classList.add('gm-page');
    this.body.replaceChildren(tabs, page);
  }

  // ---- Create ----------------------------------------------------------------------------------------------------------

  private drawCreate(): HTMLElement {
    const list = this.el('div', 'gm-cells');
    const foot = this.el('div', 'gm-foot');
    const search = this.field('item-search', 'Search items by name or ID', this.itemQuery, (text) => {
      this.itemQuery = text;
      this.fillItems(list, foot);
    });
    this.fillItems(list, foot);
    this.drawCreateFoot(foot);
    return this.el('div', 'gm-create', this.framed(search), this.boxed(list), foot);
  }

  /** The items a query finds; for none, the ones made last and the handy ones. */
  itemsFound(typed: string): number[] {
    const props = this.host.data()?.itemProps;
    if (props === undefined) return [];
    const makes = (id: number): boolean => { const prop = props.get(id); return prop !== undefined && canCreate(prop); };
    const query = typed.trim();
    if (query === '') return [...new Set([...this.recent(), ...HANDY])].filter(makes);
    this.items ??= buildSearchIndex(props, null);
    const byId = /^\d+$/.test(query) ? [Number(query)] : [];
    return [...new Set([...byId, ...searchItems(this.items, query, MAX_MATCHES).results.map(({ id }) => id)])].filter(makes);
  }

  private fillItems(list: HTMLElement, foot: HTMLElement): void {
    const ids = this.itemsFound(this.itemQuery);
    this.paged(list, ids, 'No item has that name or ID.', (id) => {
      const cell = this.cell(id, `item-${id}`, id === this.itemPick, () => {
        this.itemPick = id;
        for (const other of list.querySelectorAll('[aria-pressed]')) other.setAttribute('aria-pressed', String(other === cell));
        this.drawCreateFoot(foot);
      });
      return cell;
    });
  }

  private drawCreateFoot(foot: HTMLElement): void {
    const pick = this.itemPick;
    const press = (): void => {
      if (this.itemPick === null) return;
      this.host.send(createLine(this.itemPick, this.itemCount));
      this.keepRecent(this.itemPick);
    };
    foot.replaceChildren(
      ...(pick === null ? [this.el('span', 'gm-picked', 'Pick an item')] : [this.picked(pick, `${this.nameOf(pick)} (${pick})`)]),
      this.el('label', 'gm-amount', 'Amount', this.number('item-count', this.itemCount, 1, MAX_CREATE, (n) => { this.itemCount = n; })),
      this.button('Create', 'create', pick !== null, press),
    );
  }

  private recent(): number[] {
    try {
      const kept: unknown = JSON.parse(this.host.ui.doc.defaultView?.localStorage.getItem(RECENT_KEY) ?? '[]');
      return Array.isArray(kept) ? kept.filter((id): id is number => typeof id === 'number') : [];
    } catch { return []; }
  }

  private keepRecent(id: number): void {
    const kept = [id, ...this.recent().filter((other) => other !== id)].slice(0, MAX_RECENT);
    try { this.host.ui.doc.defaultView?.localStorage.setItem(RECENT_KEY, JSON.stringify(kept)); } catch { /* storage shut off */ }
  }

  // ---- Edit item -------------------------------------------------------------------------------------------------------

  private rights(): { edit: boolean; stat: boolean } {
    const letter = this.host.authorization();
    return { edit: mayUse(letter, 'gmedit'), stat: mayUse(letter, 'gmstat') };
  }

  private rulesOf(item: InventoryItem): EditRules | null {
    const data = this.host.data();
    const prop = data?.itemProps.get(item.itemId);
    return prop === undefined ? null : editRules(prop, item, data?.itemEtc?.accessories.has(prop.id) === true);
  }

  /** The bag's items the account can set something on. */
  private bagItems(): InventoryItem[] {
    const { edit, stat } = this.rights();
    return this.host.bag().filter((item) => {
      const rules = this.rulesOf(item);
      return rules !== null && editable(rules, edit, stat);
    });
  }

  private pickedItem(): InventoryItem | undefined {
    return this.bagItems().find((item) => item.objectId === this.bagPick);
  }

  /** The picked item read again when it changed or left the bag; what was being set stays while it is the same. */
  private reread(): void {
    let item = this.pickedItem();
    if (this.making !== null) {
      // the weapon made Ultimate comes back as a new item, in the old one's place or another
      const { itemId, had } = this.making;
      if (item?.itemId !== itemId) item = this.bagItems().find((each) => each.itemId === itemId && !had.has(each.objectId));
      if (item === undefined) return; // not here yet: `refresh` gives up after `ANSWER_MS`
      this.making = null;
      this.bagPick = item.objectId;
    }
    if (item === undefined) {
      if (this.bagPick !== null) { this.bagPick = null; this.edit = null; this.choosing = null; this.readFrom = ''; this.note = ''; }
      return;
    }
    const now = `${item.itemId} ${stateOf(item)}`;
    if (now === this.readFrom && this.edit !== null) return;
    if (this.readFrom !== '' && this.note === APPLYING) this.note = 'Applied.';
    this.readFrom = now;
    this.edit = editOf(item);
  }

  private pickBag(id: number): void {
    this.bagPick = id;
    this.making = null;
    this.edit = null;
    this.readFrom = '';
    this.choosing = null;
    this.note = '';
    this.draw();
  }

  private drawEdit(): HTMLElement {
    const items = this.bagItems();
    const bag = this.el('div', 'gm-bag');
    bag.setAttribute('aria-label', 'Bag items');
    for (const item of items) {
      const cell = this.el('button', 'gm-slot', this.icon(item.itemId, 32));
      (cell as HTMLButtonElement).type = 'button';
      cell.dataset.gm = `bag-${item.objectId}`;
      cell.setAttribute('aria-pressed', String(item.objectId === this.bagPick));
      cell.setAttribute('aria-label', this.nameOf(item.itemId));
      if (item.abilityOption) cell.append(this.el('small', '', `+${item.abilityOption}`));
      cell.addEventListener('click', () => this.pickBag(item.objectId));
      cell.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') this.host.tooltip(item, cell, this.window!.frame.element); });
      cell.addEventListener('pointerleave', () => this.host.tooltip(null, null, null));
      bag.append(cell);
    }
    if (items.length === 0) bag.append(this.el('p', 'gm-note', 'No gear in the bag. Take off what you wear, or make some in Create.'));
    const item = this.pickedItem(), rules = item === undefined ? null : this.rulesOf(item);
    const maker = item === undefined || rules === null || this.edit === null
      ? this.el('div', 'gm-maker', this.el('p', 'gm-note', 'Pick an item of your bag on the left. Worn items are not listed.'))
      : this.drawMaker(item, rules, this.edit);
    return this.el('div', 'gm-edit', this.boxed(bag), this.boxed(maker));
  }

  private drawMaker(item: InventoryItem, rules: EditRules, edit: ItemEdit): HTMLElement {
    const { edit: canEdit, stat: canStat } = this.rights();
    const set = (part: Partial<ItemEdit>): void => {
      this.edit = heldEditKeepingZeros({ ...edit, ...part }, rules);
      this.note = '';
      this.draw();
    };
    const head = this.picked(item.itemId, `${this.nameOf(item.itemId)}${item.abilityOption ? ` +${item.abilityOption}` : ''}`);
    const top = this.el('div', 'gm-row gm-make', head);
    const make = mayUse(this.host.authorization(), 'gmmake') ? this.makeOf(item) : null;
    if (make !== null) {
      const button = this.button(make.kind === 'extreme' ? 'Make Extreme' : 'Make Ultimate', 'make', this.note !== APPLYING, () => {
        this.choosing = null;
        this.note = APPLYING;
        this.appliedAt = Date.now();
        this.making = make.kind === 'ultimate' ? { itemId: make.itemId, had: new Set(this.host.bag().map(({ objectId }) => objectId)) } : null;
        this.host.send(makeLine(item.objectId));
        this.draw();
      });
      button.title = make.kind === 'extreme' ? 'Makes it Extreme Armor: +10 at least, then up to +15, with its jewel slots'
        : `Makes it ${this.nameOf(make.itemId)}, keeping its upgrade, element, cards and stats`;
      top.append(button);
    }
    const rows: HTMLElement[] = [];
    if (this.choosing !== null) rows.push(this.drawChooser(rules, edit, set));
    else {
      const make = this.el('div', 'gm-row');
      if (canEdit && rules.maxOption >= 0) {
        const levels = range(rules.minOption, rules.maxOption);
        make.append(this.el('label', '', 'Upgrade', this.select('option', levels.map((n) => [n, `+${n}`]), edit.option, (n) => set({ option: n }))));
      }
      if (canEdit && rules.element) {
        make.append(this.el('label', '', 'Element', this.select('element', ELEMENTS.map(({ id, name }) => [id, name]), edit.element,
          (n) => set({ element: n, elementLevel: n === 0 ? 0 : edit.elementLevel || 10 }))));
        if (edit.element !== 0) {
          make.append(this.select('element-level', range(1, MAX_ELEMENT).map((n) => [n, `+${n}`]), edit.elementLevel, (n) => set({ elementLevel: n })));
        }
      }
      if (canEdit && rules.maxSockets > 0) {
        make.append(this.el('label', '', 'Sockets', this.select('sockets', range(0, rules.maxSockets).map((n) => [n, String(n)]), edit.sockets, (n) => set({ sockets: n }))));
      }
      if (make.childElementCount > 0) rows.push(make);
      if (canEdit && rules.maxSockets > 0) rows.push(this.drawFilled('cards', 'Cards', edit.cards, edit.sockets, 'Set the sockets first', set));
      const slots = rules.jewelSlots(edit.option);
      if (canEdit && (slots > 0 || rules.jewelSlots(rules.maxOption) > 0)) {
        rows.push(this.drawFilled('jewels', 'Jewels', edit.jewels, slots, 'From +6', set));
      }
      if (canStat && rules.stats) rows.push(this.drawStats(edit, set));
    }
    const lines = (): string[] => editLines(item, rules, this.edit ?? edit, canEdit, canStat);
    const apply = this.button('Apply', 'apply', true, () => {
      const out = lines();
      if (out.length === 0) { this.note = 'Nothing changed.'; this.draw(); return; }
      this.choosing = null;
      this.note = APPLYING;
      this.appliedAt = Date.now();
      for (const line of out) this.host.send(line);
      this.draw();
    });
    const reset = this.button('Undo', 'undo', lines().length > 0, () => { this.edit = editOf(item); this.choosing = null; this.note = ''; this.draw(); });
    const note = this.el('span', 'gm-status', this.note);
    note.setAttribute('role', 'status');
    return this.el('div', 'gm-maker', top, this.el('div', 'gm-parts', ...rows), this.el('div', 'gm-foot', note, reset, apply));
  }

  /** What Make turns the item into (`makeOf`), or null. */
  private makeOf(item: InventoryItem): GmMake | null {
    const data = this.host.data();
    const prop = data?.itemProps.get(item.itemId);
    return data === undefined || prop === undefined ? null : makeOf(prop, item, data.itemEtc?.setOf.has(prop.id) === true, data.itemProps);
  }

  /** A row of sockets or jewel slots: a filled one is taken out by a press, "+" opens the choice. */
  private drawFilled(
    part: 'cards' | 'jewels', label: string, ids: readonly number[], slots: number, none: string, set: (part: Partial<ItemEdit>) => void,
  ): HTMLElement {
    const row = this.el('div', 'gm-row gm-filled', this.el('span', 'gm-label', label));
    for (let i = 0; i < slots; i++) {
      const id = ids[i];
      const cell = this.el('button', 'gm-socket', ...(id === undefined ? [i === ids.length ? '+' : ''] : [this.icon(id, 26)])) as HTMLButtonElement;
      cell.type = 'button';
      cell.dataset.gm = `${part}-${i}`;
      cell.title = id === undefined ? `Add ${label.toLowerCase()}` : `${this.wordsOf(part, id)} (press to take out)`;
      cell.setAttribute('aria-label', cell.title);
      cell.addEventListener('click', () => {
        if (id === undefined) { this.choosing = part; this.draw(); } else set({ [part]: ids.filter((_, k) => k !== i) });
      });
      // a set jewel says its stat under it (owner 2026-12-26)
      row.append(part === 'jewels' && id !== undefined ? this.el('span', 'gm-jewel', cell, this.el('small', '', this.jewelStat(id))) : cell);
    }
    if (slots === 0) row.append(this.el('span', 'gm-hint', none));
    return row;
  }

  /**
   * The cards or jewels to put in: a press adds one, "Fill" puts the last one in every place left. The jewels (owner 2026-12-26,
   * "choose what jewel setting stat we want"): one gem's at a time, a cell a stat with what one jewel of it gives; the gem is
   * the best the item takes unless another is picked from the list (an Extreme piece takes the Diamond's only).
   */
  private drawChooser(rules: EditRules, edit: ItemEdit, set: (part: Partial<ItemEdit>) => void): HTMLElement {
    const part = this.choosing!;
    const data = this.host.data()!;
    const ids = edit[part], slots = part === 'cards' ? edit.sockets : rules.jewelSlots(edit.option);
    const last = ids[ids.length - 1];
    const list = this.el('div', 'gm-cells');
    const jewels = part === 'jewels' ? jewelsOf(data.ultimate, rules.diamondOnly) : [];
    const gems = gemsOf(jewels);
    if (!gems.includes(this.gem)) this.gem = gems[0] ?? 0;
    const choices: Array<[id: number, words: string | undefined]> = part === 'cards'
      ? cardsOf(data.itemProps, rules.cardKind).map(({ id }) => [id, undefined])
      : jewels.filter(({ gem }) => gem === this.gem).map((jewel) => [jewel.ability, this.statWords(jewel)]);
    for (const [id, words] of choices) {
      const cell = this.cell(id, `choose-${id}`, false, () => set({ [part]: [...ids, id] }), words);
      cell.title = this.wordsOf(part, id);
      cell.disabled = ids.length >= slots;
      list.append(cell);
    }
    if (choices.length === 0) list.append(this.el('p', 'gm-note', 'Nothing fits this item.'));
    return this.el('div', 'gm-chooser',
      this.el('div', 'gm-row',
        this.el('b', '', `${part === 'cards' ? 'Cards' : 'Pick a stat. Jewels'} ${ids.length} / ${slots}`),
        ...(gems.length > 1 ? [this.select('gem', gems.map((gem) => [gem, this.nameOf(gem)]), this.gem, (gem) => { this.gem = gem; this.draw(); })] : []),
        this.button('Fill all', 'fill', last !== undefined && ids.length < slots, () => set({ [part]: [...ids, ...Array<number>(slots - ids.length).fill(last!)] })),
        this.button('Empty', 'empty', ids.length > 0, () => set({ [part]: [] })),
        this.button('Done', 'done', true, () => { this.choosing = null; this.draw(); })),
      this.boxed(list));
  }

  private drawStats(edit: ItemEdit, set: (part: Partial<ItemEdit>) => void): HTMLElement {
    const text = (tid: string): string => this.host.data()?.texts.get(tid)?.text ?? '';
    const box = this.el('div', 'gm-stats', this.el('span', 'gm-label', 'Stats'));
    edit.stats.forEach((stat, i) => {
      const words = this.el('span', 'gm-stat-words', stat.adj === 0 ? '' : awakeningLine(stat, text).trim());
      const change = (next: { dst: number; adj: number }): Partial<ItemEdit> => ({ stats: edit.stats.map((each, k) => (k === i ? next : each)) });
      const listed = GM_STATS.some(({ dst }) => dst === stat.dst) ? [] : [[stat.dst, text(dstTid(stat.dst) ?? '') || `Stat ${stat.dst}`] as [number, string]];
      box.append(this.el('div', 'gm-row',
        this.select(`stat-${i}`, [...listed, ...GM_STATS.map(({ dst, name }) => [dst, name] as [number, string])], stat.dst, (dst) => set(change({ dst, adj: stat.adj }))),
        this.number(`amount-${i}`, stat.adj, -MAX_STAT, MAX_STAT, (adj) => {
          // typed: the field keeps its cursor, so only its words change, and Undo has something to undo
          stat.adj = adj;
          const undo = this.body.querySelector<HTMLButtonElement>('[data-gm="undo"]');
          if (undo !== null) undo.disabled = false;
          words.textContent = adj === 0 ? '' : awakeningLine(stat, text).trim();
        }),
        this.button('X', `drop-${i}`, true, () => set({ stats: edit.stats.filter((_, k) => k !== i) })),
        words));
    });
    if (edit.stats.length < MAX_STATS) {
      box.append(this.button('+ Add a stat', 'add-stat', true, () => {
        const used = new Set(edit.stats.map(({ dst }) => dst));
        const next = GM_STATS.find(({ dst }) => !used.has(dst)) ?? GM_STATS[0]!;
        set({ stats: [...edit.stats, { dst: next.dst, adj: 10 }] });
      }));
    }
    return box;
  }

  /** A card's or jewel's words: its name, and what it gives. */
  private wordsOf(part: 'cards' | 'jewels', id: number): string {
    if (part === 'jewels') {
      // the ability jewels' own names are wrong in V15 ("Diamond for Exp." gives HP): the gem and its stat instead
      const jewel = this.jewelOf(id);
      return jewel === undefined ? this.nameOf(id) : `${this.nameOf(jewel.gem)}: ${this.statWords(jewel)}`;
    }
    return this.nameOf(id);
  }

  private jewelOf(ability: number): GmJewel | undefined {
    return jewelsOf(this.host.data()?.ultimate, false).find((jewel) => jewel.ability === ability);
  }

  private statName(dst: number): string {
    return this.host.data()?.texts.get(dstTid(dst) ?? '')?.text ?? `Stat ${dst}`;
  }

  /** What one jewel gives: its stat and the amount ("Max HP +5690"), a percentage with its sign. */
  private statWords({ dst, value }: GmJewel): string {
    const text = (tid: string): string => this.host.data()?.texts.get(tid)?.text ?? `Stat ${dst}`;
    return awakeningLine({ dst, adj: value }, text).trim();
  }

  /** A set jewel's stat, for the words under it. */
  private jewelStat(ability: number): string {
    const jewel = this.jewelOf(ability);
    return jewel === undefined ? '' : this.statName(jewel.dst);
  }

  // ---- Monsters --------------------------------------------------------------------------------------------------------

  private drawMonsters(): HTMLElement {
    const list = this.el('div', 'gm-rows');
    const foot = this.el('div', 'gm-foot');
    const search = this.field('monster-search', 'Search monsters by name, level or ID', this.monsterQuery, (text) => {
      this.monsterQuery = text;
      this.fillMonsters(list, foot);
    });
    this.fillMonsters(list, foot);
    this.drawMonsterFoot(foot);
    return this.el('div', 'gm-monsters', this.framed(search), this.boxed(list), foot);
  }

  private fillMonsters(list: HTMLElement, foot: HTMLElement): void {
    const data = this.host.data();
    if (data === undefined) return;
    this.monsters ??= monsterIndex(data.movers);
    this.paged(list, searchMonsters(this.monsters, this.monsterQuery), 'No monster has that name, level or ID.', (monster) => {
      const row = textButton(this.host.ui.doc, '', () => {
        this.monsterPick = monster.id;
        for (const other of list.querySelectorAll('[aria-pressed]')) other.setAttribute('aria-pressed', String(other === row));
        this.drawMonsterFoot(foot);
      }, `monster-${monster.id}`, 'gm');
      row.className = 'gm-monster';
      row.setAttribute('aria-pressed', String(monster.id === this.monsterPick));
      row.append(this.el('span', 'gm-level', monster.level > 0 ? `Lv ${monster.level}` : ''), this.el('b', '', monster.name));
      const rank = RANKS[monster.rank];
      if (rank !== undefined) row.append(this.el('em', '', rank));
      row.append(this.el('small', '', `#${monster.id}`));
      return row;
    });
  }

  private drawMonsterFoot(foot: HTMLElement): void {
    const monster = this.monsters?.find(({ id }) => id === this.monsterPick);
    const tick = this.tick('Aggressive', 'aggressive', this.aggressive, () => { this.aggressive = !this.aggressive; this.drawMonsterFoot(foot); });
    foot.replaceChildren(this.el('span', 'gm-picked', monster === undefined ? 'Pick a monster' : this.el('b', '', monster.name)));
    const target = this.host.target();
    if (mayUse(this.host.authorization(), 'rmvnpc') && target?.isMonster === true) {
      foot.append(this.button(`Remove ${target.name}`, 'remove', true, () => this.host.send(removeLine(target.objectId))));
    }
    foot.append(
      tick,
      this.el('label', 'gm-amount', 'How many', this.number('monster-count', this.monsterCount, 1, MAX_SPAWN, (n) => { this.monsterCount = n; })),
      this.button('Spawn', 'spawn', monster !== undefined, () => { if (monster !== undefined) this.host.send(spawnLine(monster.id, this.monsterCount, this.aggressive)); }),
    );
  }

  // ---- GM tools --------------------------------------------------------------------------------------------------------

  private drawTools(): HTMLElement {
    const letter = this.host.authorization(), mode = this.host.mode();
    const page = this.el('div', 'gm-tools');
    const row = (label: string, ...parts: HTMLElement[]): void => {
      if (parts.length > 0) page.append(this.el('div', 'gm-row', this.el('span', 'gm-label', label), ...parts));
    };
    const modes = ([['Invisible', 'invisible', 'noinvisible', Mode.TRANSPARENT], ['Undying', 'undying', 'noundying', Mode.MATCHLESS | Mode.MATCHLESS2],
      ['One-hit kill', 'onekill', 'noonekill', Mode.ONEKILL]] as const).filter(([, on]) => mayUse(letter, on)).map(([name, on, off, bits]) => {
      const lit = (mode & bits) !== 0;
      return this.tick(name, on, lit, () => this.host.send(`/${lit ? off : on}`));
    });
    row('Modes', ...modes);
    if (mayUse(letter, 'level')) {
      const jobs = gmJobs(this.host.data()?.jobs ?? []);
      const job = jobs.find((each) => each.job === this.job) ?? jobs[0];
      if (job !== undefined) {
        this.level = Math.max(job.min, Math.min(job.max, this.level));
        row('Level and job',
          this.select('job', jobs.map(({ job: id, name }) => [id, name]), job.job, (id) => { this.job = id; this.level = jobs.find((each) => each.job === id)!.max; this.draw(); }),
          this.number('level', this.level, job.min, job.max, (n) => { this.level = n; }),
          this.el('span', 'gm-hint', `${job.min} to ${job.max}`),
          this.button('Set', 'set-level', true, () => {
            const line = job.line(this.level);
            this.host.confirm(`Set your character to ${job.name}, level ${this.level}? Your stats and skills start again.`, () => this.host.send(line));
          }));
      }
    }
    if (mayUse(letter, 'getgold')) {
      row('Penya', this.number('penya', this.penya, 1, MAX_PENYA, (n) => { this.penya = n; }), this.button('Add', 'add-penya', true, () => this.host.send(penyaLine(this.penya))));
    }
    const target = this.host.target();
    const name = this.field('player', target?.isPlayer === true ? target.name : 'Name of a player', this.player, (text) => { this.player = text; });
    const go = (line: (player: string) => string) => (): void => {
      const player = playerName(this.player !== '' ? this.player : target?.isPlayer === true ? target.name : '');
      if (player === null) { name.focus(); return; }
      this.host.send(line(player));
    };
    row('Player', ...(mayUse(letter, 'teleport') || mayUse(letter, 'summon') ? [this.framed(name)] : []),
      ...(mayUse(letter, 'teleport') ? [this.button('Go to', 'teleport', true, go(teleportLine))] : []),
      ...(mayUse(letter, 'summon') ? [this.button('Bring here', 'summon', true, go(summonLine))] : []));
    if (mayUse(letter, 'system')) {
      const words = this.field('announcement', 'A message to everyone in the game', this.announcement, (text) => { this.announcement = text; });
      words.maxLength = 200;
      row('Announce', this.framed(words), this.button('Send', 'announce', true, () => {
        const line = announceLine(this.announcement);
        if (line === null) { words.focus(); return; }
        this.host.send(line);
        this.announcement = '';
        words.value = '';
      }));
    }
    return page;
  }

  // ---- small parts -----------------------------------------------------------------------------------------------------

  /** `all` in the list, a page at a time. */
  paged<T>(list: HTMLElement, all: readonly T[], none: string, make: (each: T) => HTMLElement): void {
    list.replaceChildren();
    list.scrollTop = 0;
    if (all.length === 0) { list.append(this.el('p', 'gm-note', none)); return; }
    let shown = 0;
    const more = (): void => {
      const next = all.slice(shown, shown + PAGE);
      shown += next.length;
      list.append(...next.map(make));
      if (shown < all.length) {
        const button = this.button(`More (${(all.length - shown).toLocaleString('en-US')} left)`, 'more', true, () => { button.remove(); more(); });
        list.append(button);
      }
    };
    more();
  }

  /** An item to pick: its icon, its name small and bold under it. */
  cell(id: number, name: string, pressed: boolean, press: () => void, words?: string): HTMLButtonElement {
    const cell = textButton(this.host.ui.doc, '', press, name, 'gm');
    cell.className = 'gm-cell';
    cell.setAttribute('aria-pressed', String(pressed));
    cell.title = `${this.nameOf(id)} (${id})`;
    cell.append(this.icon(id, 32), this.el('b', '', words ?? this.nameOf(id)));
    return cell;
  }

  picked(id: number, words: string): HTMLElement {
    return this.el('span', 'gm-picked', this.icon(id, 26), this.el('b', '', words));
  }

  field(name: string, placeholder: string, value: string, change: (text: string) => void): HTMLInputElement {
    const input = this.host.ui.doc.createElement('input');
    input.type = 'text';
    input.className = 'gm-field';
    input.dataset.gm = name;
    input.placeholder = placeholder;
    input.setAttribute('aria-label', placeholder);
    input.autocomplete = 'off';
    input.maxLength = 40;
    input.value = value;
    input.addEventListener('input', () => change(input.value));
    return input;
  }

  /** A number typed: `change` hears each key, held to its range; the field shows what counts once it is left. */
  number(name: string, value: number, min: number, max: number, change: (n: number) => void): HTMLElement {
    const input = this.field(name, name, String(value), (text) => change(clampAmount(text, min, max)));
    input.placeholder = '';
    input.setAttribute('aria-label', name.replace(/-/g, ' '));
    input.inputMode = min < 0 ? 'text' : 'numeric';
    input.addEventListener('focus', () => input.select());
    input.addEventListener('change', () => { input.value = String(clampAmount(input.value, min, max)); });
    return this.framed(input, 'gm-number');
  }

  select(name: string, choices: ReadonlyArray<readonly [number, string]>, value: number, change: (n: number) => void): HTMLElement {
    const select = this.host.ui.doc.createElement('select');
    select.className = 'gm-select';
    select.dataset.gm = name;
    select.setAttribute('aria-label', name.replace(/-/g, ' '));
    for (const [n, words] of choices) {
      const option = this.host.ui.doc.createElement('option');
      option.value = String(n);
      option.textContent = words;
      option.selected = n === value;
      select.append(option);
    }
    select.addEventListener('change', () => { const n = Number(select.value); select.blur(); change(n); });
    const frame = this.framed(select, 'gm-list');
    const arrow = this.el('span', 'gm-arrow');
    arrow.style.backgroundImage = themeUrl(this.host.ui.art, 'ButtQuickListDn.tga');
    frame.append(arrow);
    return frame;
  }

  button(label: string, name: string, enabled: boolean, press: () => void): HTMLButtonElement {
    const { doc, art } = this.host.ui;
    const width = label.length === 1 ? 24 : Math.min(WORD_MAX, Math.max(72, label.length * 8 + 18));
    const button = wordButton(doc, art, 'ButtStart.bmp', label, { left: 0, top: 0, width, height: 20 }, 64, press);
    button.classList.add('gm-word');
    button.dataset.gm = name;
    button.disabled = !enabled;
    return button;
  }

  /** V15's check box with its words beside it. */
  private tick(label: string, name: string, on: boolean, press: () => void): HTMLElement {
    const { doc, art } = this.host.ui;
    const tick = sixFrameButton(doc, art, 'ButtCheck.bmp', 14, { left: 0, top: 0, width: label.length * 8 + 18, height: 20 },
      { role: 'checkbox', name: label, label }, press);
    tick.checked = on;
    tick.element.dataset.gm = name;
    return tick.element;
  }

  /** A field or a list in V15's edit frame. */
  framed(control: HTMLElement, className = ''): HTMLElement {
    return this.el('span', `gm-frame ${className}`.trim(), stretchedEditTiles(this.host.ui.doc, this.host.ui.art), control);
  }

  /** What scrolls or holds the parts, on V15's edit frame. */
  boxed(content: HTMLElement): HTMLElement {
    return this.el('div', `gm-box of-${content.className}`, stretchedEditTiles(this.host.ui.doc, this.host.ui.art), content);
  }

  el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
    const element = this.host.ui.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.append(...children);
    return element;
  }

  /** The most of an item in one stack; 0 for Penya (IK1_GOLD), which no item mail carries. */
  stackOf(id: number): number {
    const prop = this.host.data()?.itemProps.get(id);
    return prop === undefined || prop.kind1 === 0 ? 0 : Math.max(1, prop.packMax ?? 1);
  }

  nameOf(id: number): string {
    return this.host.data()?.itemProps.get(id)?.name.trim() || `Item ${id}`;
  }

  private icon(id: number, size: number): HTMLElement {
    const img = this.host.ui.doc.createElement('img');
    const prop: WebItemProp | undefined = this.host.data()?.itemProps.get(id);
    if (prop?.icon) img.src = this.host.ui.art.url(prop.icon);
    img.alt = '';
    img.width = size;
    img.height = size;
    img.loading = 'lazy';
    img.draggable = false;
    return img;
  }
}

const APPLYING = 'Applying...';

const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** What the panel sets of an item, as words to compare. */
const stateOf = (item: InventoryItem): string => {
  const { option, element, elementLevel, sockets, cards, jewels, stats } = editOf(item);
  return JSON.stringify([option, element, elementLevel, sockets, cards, item.ultimate?.length ?? 0, jewels, stats]);
};

/** `heldEdit`, but a stat whose amount is not typed yet (0) stays in its row. */
function heldEditKeepingZeros(edit: ItemEdit, rules: EditRules): ItemEdit {
  return { ...heldEdit(edit, rules), stats: edit.stats.slice(0, MAX_STATS) };
}
