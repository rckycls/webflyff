// custom (owner 2026-12-19): the Cases window. V15 has none. The World decides everything (outer repo
// patches/2026-12-19-case-opening.patch, WORLDSERVER/CaseMng.cpp): this window shows the case it sends (world/cases.ts in the
// protocol) and asks to open it.
//
//   top      the cases: picture, name, price
//   middle   the picked case's picture, or the reel while it spins; its five chances
//   list     every prize, Common to Legendary, in its tier's colour
//   bottom   the Perins held, "Skip animation" (kept in the browser), Open and Skip
//
// The World gives the prize at once; the window tells it, and shows the new chances, when the reel stops. One layout for the
// desktop and the phone (held on its side): the phone shows the window fitted whole.

import { CASE_TIERS, CaseResult } from '@flyffweb/protocol';
import type { CaseDetail, CaseMessage, CasePacket, CasePrize, CaseSummary, InventoryItem } from '@flyffweb/protocol';
import type { WebItemProp } from '@flyffweb/formats';
import type { OwnState } from '../OwnState';
import { countOf } from '../autoplay/potions';
import type { UiArt } from '../hud/art';
import { textButton } from '../hud/numpad';
import { sixFrameButton } from '../hud/radio';
import { ResWindow } from '../hud/resWindow';
import { REEL_AT, REEL_MS, reelStrip } from './reel';

export const CASE_TIER_NAMES = ['Common', 'Uncommon', 'Rare', 'Mythical', 'Legendary'] as const;
/** II_SYS_SYS_SCR_PERIN (defineItem.h). */
export const PERIN_ITEM = 26456;
/** A press waits for its answer this long at most before the button works again. */
const LOCK_MS = 3000;
/** After a prize: the World refuses another open within a second (CASE_OPEN_GAP, CaseMng.cpp), so none is asked. */
const GAP_MS = 1100;
/** A reel cell's width, with its gap (style.css `.cases-cell`). */
const CELL = 72;

/** Where "Skip animation" is kept. */
const SKIP_KEY = 'flyffweb.casesSkip';

export interface CasesHost {
  own(): OwnState | undefined;
  props: ReadonlyMap<number, WebItemProp>;
  send(packet: CasePacket): void;
  /** A line in the chat. */
  /** `tone`: a Mythical or Legendary prize, whose message is highlighted (owner 2026-12-19). */
  say(text: string, tone?: 'mythical' | 'legendary'): void;
  /** An item's tooltip by `anchor` (the desktop), or none (nulls). */
  tooltip(item: InventoryItem | null, anchor: HTMLElement | null, within: HTMLElement | null): void;
  /** The phone's item card. */
  card(item: InventoryItem, anchor: HTMLElement): void;
  mobile(): boolean;
  /** Milliseconds, as `performance.now()`. */
  now(): number;
  /** 0 to 1, as `Math.random`. */
  rnd(): number;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

/** 0.01% units as "12.34%", with no empty decimals. */
export function percent(weight: number): string {
  return `${(weight / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
}

const REFUSALS: Readonly<Record<number, string>> = {
  [CaseResult.NO_PERIN]: 'You do not have enough Perins.',
  [CaseResult.BAG_FULL]: 'You need an empty bag slot.',
  [CaseResult.BUSY]: 'You cannot open a case now.',
  [CaseResult.GONE]: 'That case is not available any more.',
  [CaseResult.PRICE]: 'The price of this case changed.',
  [CaseResult.LOADING]: 'Still loading. Try again in a moment.',
  [CaseResult.ERROR]: 'Cases cannot be loaded right now.',
  [CaseResult.WAIT]: 'Not so fast.',
};

interface Spin { won: CasePrize; after: CaseDetail; startedAt: number; element: HTMLElement }

export class CasesWindow {
  private window: ResWindow | null = null;
  private body!: HTMLElement;
  private cases: CaseSummary[] | null = null;
  private selected = '';
  private detail: CaseDetail | null = null;
  private note = '';
  /** An open was asked and not answered: until when the button waits for it. */
  private opening = 0;
  /** Until when the last prize keeps Open locked (`GAP_MS`). */
  private cooling = 0;
  private spin: Spin | null = null;
  /** What the window last drew that changes without an answer: the Perins and the lock. */
  private drawn = '';
  /** "Skip animation": the prize at once, with no reel. */
  private skip = false;
  /** The picked case's last prize, shown in the stage. */
  private last: CasePrize | null = null;

  constructor(private readonly host: CasesHost) {
    try { this.skip = host.ui.doc.defaultView?.localStorage.getItem(SKIP_KEY) === '1'; } catch { /* storage shut off */ }
  }

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /** The Start menu's Cases: opened with the list asked anew, or closed. */
  toggle(): void {
    if (this.isOpen) { this.close(); return; }
    this.note = 'Loading...';
    this.cases = null;
    this.detail = null;
    this.last = null;
    this.show();
    this.host.send({ type: 'caseAsk' });
    this.draw();
  }

  close(): void {
    this.window?.frame.close();
  }

  onMessage(message: CaseMessage): void {
    if (message.type === 'caseList') { this.onList(message.cases); return; }
    const asked = this.opening > 0;
    this.opening = 0;
    if (message.result === CaseResult.OPENED && message.won !== null && message.detail !== null) {
      this.cooling = this.host.now() + GAP_MS;
      this.start(message.won, message.detail);
      return;
    }
    const current = message.id === this.selected;
    if (current && message.detail !== null) this.detail = message.detail;
    // loading a case only looked at is shown in the window, not said
    const quiet = !asked && message.result === CaseResult.LOADING;
    const line = REFUSALS[message.result];
    if (line !== undefined && !quiet) this.host.say(line);
    if (current && message.detail === null) {
      if (message.result === CaseResult.LOADING && !asked) { this.detail = null; this.note = 'Loading...'; }
      if (message.result === CaseResult.ERROR) this.note = REFUSALS[CaseResult.ERROR]!;
    }
    if (message.result === CaseResult.GONE) {
      this.detail = null;
      this.host.send({ type: 'caseAsk' });
    }
    this.draw();
  }

  /** Each frame while open: the reel's end, the Perins held and the lock's end. */
  frame(): void {
    if (!this.isOpen) return;
    if (this.spin !== null) {
      if (this.host.now() - this.spin.startedAt >= REEL_MS) this.finish();
    } else if (this.signature() !== this.drawn) this.draw();
  }

  private onList(cases: CaseSummary[]): void {
    this.cases = cases;
    if (!cases.some((c) => c.id === this.selected)) this.selected = cases[0]?.id ?? '';
    this.detail = null;
    this.last = null;
    this.note = cases.length === 0 ? 'There are no cases right now.' : 'Loading...';
    if (this.selected !== '') this.host.send({ type: 'caseView', id: this.selected });
    this.draw();
  }

  // ---- the presses
  private pick(id: string): void {
    if (this.spin !== null || id === this.selected) return;
    this.selected = id;
    this.detail = null;
    this.last = null;
    this.note = 'Loading...';
    this.opening = 0;
    this.host.send({ type: 'caseView', id });
    this.draw();
  }

  private open(): void {
    const detail = this.detail;
    if (detail === null || this.spin !== null || this.locked()) return;
    this.opening = this.host.now() + LOCK_MS;
    this.host.send({ type: 'caseOpen', id: detail.id, price: detail.price });
    this.draw();
  }

  // ---- the reel
  private start(won: CasePrize, after: CaseDetail): void {
    // "Skip animation", closed meanwhile, or another case picked: no reel
    if (this.skip || !this.isOpen || after.id !== this.selected || this.detail === null) {
      this.tell(won);
      this.land(won, after);
      this.draw();
      return;
    }
    const strip = reelStrip(this.detail, won, () => this.host.rnd());
    const track = this.el('div', 'cases-track', ...strip.map((prize) => {
      const cell = this.el('span', 'cases-cell', this.icon(prize.item, 48));
      cell.dataset.tier = String(prize.tier);
      return cell;
    }));
    const element = this.el('div', 'cases-reel', track, this.el('i', 'cases-marker'));
    this.spin = { won, after, startedAt: this.host.now(), element };
    this.draw();
    // laid out where it starts first, then moved: the move is the spin (style.css `.cases-track`)
    void element.offsetWidth;
    track.style.transform = `translateX(${element.clientWidth / 2 - (REEL_AT * CELL + CELL / 2)}px)`;
  }

  private finish(): void {
    const spin = this.spin;
    if (spin === null) return;
    this.spin = null;
    this.land(spin.won, spin.after);
    this.tell(spin.won);
    this.draw();
  }

  /** The prize in the stage and the chances after it, when its case is still the picked one. */
  private land(won: CasePrize, after: CaseDetail): void {
    if (after.id !== this.selected) return;
    this.detail = after;
    this.last = won;
  }

  private tick(): void {
    this.skip = !this.skip;
    try { this.host.ui.doc.defaultView?.localStorage.setItem(SKIP_KEY, this.skip ? '1' : '0'); } catch { /* storage shut off */ }
    this.draw();
  }

  private tell(won: CasePrize): void {
    const tone = won.tier === CASE_TIERS - 1 ? 'legendary' : won.tier === CASE_TIERS - 2 ? 'mythical' : undefined;
    this.host.say(`You got ${this.labelOf(won)} (${CASE_TIER_NAMES[won.tier] ?? ''}).`, tone);
  }

  // ---- what it draws
  private locked(): boolean {
    return this.host.now() < Math.max(this.opening, this.cooling);
  }

  private held(): number {
    return countOf(this.host.own()?.inventory ?? null, PERIN_ITEM);
  }

  private signature(): string {
    return `${this.held()}|${this.locked()}`;
  }

  private show(): void {
    const { doc, art } = this.host.ui;
    if (this.window === null) {
      const window = new ResWindow({
        title: 'Cases', width: 640, height: 400,
        controls: [{ kind: 'custom', id: 'WIDC_BODY', rect: [6, 6, 622, 362] }],
        frame: this.host.mobile() ? { mobileScale: 1, fitWhole: true } : undefined,
      }, art, doc);
      window.frame.element.classList.add('hud-cases');
      window.frame.element.toggleAttribute('data-phone', this.host.mobile());
      window.frame.overBag = true;
      window.frame.rememberAs = 'APP_CASES';
      window.onClose = () => {
        this.host.tooltip(null, null, null);
        this.opening = 0;
        this.finish(); // the prize is in the bag already
      };
      this.body = window.control('WIDC_BODY');
      this.window = window;
    }
    const layer = this.host.ui.layer();
    if (layer !== null && this.window.element.parentElement !== layer) layer.append(this.window.element);
    this.window.open();
  }

  private draw(): void {
    if (this.window === null || !this.isOpen) return;
    this.host.tooltip(null, null, null);
    this.drawn = this.signature();
    const tabs = this.el('div', 'cases-tabs', ...(this.cases ?? []).map((c) => this.drawTab(c)));
    const detail = this.detail;
    if (detail === null) {
      this.body.replaceChildren(tabs, this.el('div', 'cases-note', this.note));
      return;
    }
    const held = this.held();
    const spinning = this.spin !== null;
    const stage = this.spin?.element ?? this.drawStage(detail);
    const open = this.button(`Open (${detail.price} Perin)`, 'open', !spinning && !this.locked() && held >= detail.price, () => this.open());
    const buttons = this.el('div', 'cases-bottom', this.el('span', 'cases-held', this.icon(PERIN_ITEM, 24), `Perins: ${held}`), this.drawSkipTick(), open);
    // left of Open, never in its place: a second click on Open must not cut the reel
    if (spinning) open.before(this.button('Skip', 'skip', true, () => this.finish()));
    this.body.replaceChildren(
      tabs,
      stage,
      this.el('div', 'cases-odds', ...CASE_TIER_NAMES.map((name, tier) => {
        const chance = this.el('span', 'cases-tier', `${name} ${percent(detail.weights[tier] ?? 0)}`);
        chance.dataset.tier = String(tier);
        return chance;
      })),
      this.el('div', 'cases-prizes', ...[...detail.prizes].sort((a, b) => a.tier - b.tier).map((prize) => this.drawPrize(prize))),
      buttons,
    );
  }

  /** The case's picture and name, or the prize it last gave. */
  private drawStage(detail: CaseDetail): HTMLElement {
    const won = this.last;
    const label = won === null ? detail.name : this.labelOf(won);
    const stage = this.el('div', 'cases-stage', this.icon(won?.item ?? detail.picture, 64), this.el('b', '', label));
    if (won !== null) stage.dataset.tier = String(won.tier);
    return stage;
  }

  private drawSkipTick(): HTMLElement {
    const { doc, art } = this.host.ui;
    const tick = sixFrameButton(doc, art, 'ButtCheck.bmp', 14, { left: 0, top: 0, width: 112, height: 18 },
      { role: 'checkbox', name: 'Skip animation', label: 'Skip animation' }, () => this.tick());
    tick.checked = this.skip;
    tick.element.dataset.cases = 'skip-animation';
    return tick.element;
  }

  private drawTab(c: CaseSummary): HTMLElement {
    const tab = this.button('', `case-${c.id}`, this.spin === null, () => this.pick(c.id));
    tab.className = 'cases-tab';
    tab.setAttribute('aria-pressed', String(c.id === this.selected));
    tab.append(this.icon(c.picture, 32), this.el('span', '', this.el('b', '', c.name), this.el('small', '', `${c.price} Perin`)));
    return tab;
  }

  private drawPrize(prize: CasePrize): HTMLElement {
    const cell = this.el('span', 'cases-prize', this.icon(prize.item, 32));
    if (prize.num > 1) cell.append(this.el('small', '', String(prize.num)));
    const ranged = (prize.upMax ?? 0) > (prize.up ?? 0);
    if (prize.up) cell.append(this.el('small', 'cases-up', ranged ? `+${prize.up}-${prize.upMax}` : `+${prize.up}`));
    cell.dataset.tier = String(prize.tier);
    cell.dataset.item = String(prize.item);
    const item: InventoryItem = { objectId: 0, itemId: prize.item, count: prize.num };
    // a drawn level is not known yet: the tooltip is the item's own
    if (prize.up && !ranged) item.abilityOption = prize.up;
    cell.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') this.host.tooltip(item, cell, this.window!.frame.element);
    });
    cell.addEventListener('pointerleave', () => this.host.tooltip(null, null, null));
    cell.addEventListener('click', () => { if (this.host.mobile()) this.host.card(item, cell); });
    return cell;
  }

  // ---- small parts
  /** A won prize in words: its name, the upgrade it came with and how many. */
  private labelOf(prize: CasePrize): string {
    const name = this.host.props.get(prize.item)?.name ?? `item #${prize.item}`;
    return `${name}${prize.up ? ` +${prize.up}` : ''}${prize.num > 1 ? ` x${prize.num}` : ''}`;
  }

  private el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
    const element = this.host.ui.doc.createElement(tag);
    if (className !== '') element.className = className;
    element.append(...children);
    return element;
  }

  private button(label: string, name: string, enabled: boolean, press: () => void): HTMLButtonElement {
    const button = textButton(this.host.ui.doc, label, press, name, 'cases');
    button.classList.add('auto-word');
    button.disabled = !enabled;
    return button;
  }

  private icon(id: number, size: number): HTMLElement {
    const img = this.host.ui.doc.createElement('img');
    const key = this.host.props.get(id)?.icon;
    if (key) img.src = this.host.ui.art.url(key);
    img.alt = '';
    img.width = size;
    img.height = size;
    img.draggable = false;
    return img;
  }
}
