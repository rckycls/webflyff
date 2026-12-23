// custom (owner 2026-12-23): Create EX Protection Scroll, "something like when you create shining oricalkum", at whoever makes Shining
// Oricalkum (Peach). One Scroll of SProtect, XProtect, GProtect and AProtect each make one EX Protection Scroll, which an EX armor
// upgrade takes (upgradeNpcWindows.ts). It always succeeds. V15 has none.
//
// Nothing is put in by hand: the World counts and takes the scrolls from the bag (outer repo patches/2026-12-23-ex-protection-scroll.patch,
// `CDPSrvr::OnExProtectCreate`); this window shows what the bag has, sends how many (one EXPROTECT_CREATE) and says what ULTIMATE state
// EXPROTECT answers. The count row and the box at the end are Create Shining Oricalkum's (jewelMenuWindows.ts).

import { UltimateResult } from '@flyffweb/protocol';
import type { ResLayout, ResWindow } from '../hud/resWindow';
import { EX_PROTECT_PARTS } from './exArmorRules';
import { MadeConfirm, wireBulkRow } from './jewelMenuWindows';
import { MIX_COUNT_MAX, mixCount } from './mixBulk';
import { EX_PROTECT } from './newScrolls';
import { NpcWindow, drawSlotIcon, propTooltip } from './npcWindowKit';
import type { BagPress } from './npcWindowKit';

/** A press waits for its answer this long at most before START works again (an old World ignores the packet). */
const LOCK_MS = 3000;

export const EX_PROTECT_CREATE: ResLayout = {
  title: 'Create EX Protection Scroll', width: 288, height: 272, // the frame is drawn in 16 px tiles
  controls: [
    { kind: 'custom', id: 'WIDC_PARTS', rect: [8, 22, 272, 90] },
    { kind: 'custom', id: 'WIDC_MADE', rect: [8, 96, 272, 134] },
    { kind: 'custom', id: 'WIDC_BULK', rect: [8, 142, 272, 166] },
    { kind: 'button', id: 'WIDC_START', rect: [106, 174, 170, 194], picture: 'ButtStart.bmp', label: 'Start', quarter: 64 },
    { kind: 'custom', id: 'WIDC_BULK_LINE', rect: [8, 200, 272, 232] },
  ],
};

export class ExProtectWindow extends NpcWindow {
  /** The scrolls asked and not answered (0: none). */
  private sent = 0;
  private lockTimer: ReturnType<typeof setTimeout> | null = null;
  /** The count box; kept over the window's openings. */
  private count = '1';
  /** The line under START, '' for how many the bag allows. */
  private line = '';
  private drawn = '';
  private readonly confirm = new MadeConfirm(this.host);

  protected layout(): ResLayout { return EX_PROTECT_CREATE; }
  protected className(): string { return 'hud-ex-protect'; }
  /** Nothing goes in from the bag: it need not be open, on a phone neither. */
  protected override takesItems(): boolean { return false; }
  protected override closesWithBag(): boolean { return false; }
  take(): BagPress { return 'pass'; }

  /** The bag may have changed: the counts again. */
  refresh(): void {
    if (this.isOpen && this.held().join() !== this.drawn) this.draw();
  }

  /** Max: as many as the bag's scrolls make, put in the count box. */
  max(): void {
    if (this.sent > 0) return;
    this.count = String(this.most());
    this.line = '';
    this.draw();
  }

  /** START: the count box's number, one request. */
  start(): void {
    if (this.sent > 0) return;
    const most = this.most(), count = mixCount(this.count, most);
    if (most === 0) this.line = 'One needs a Scroll of SProtect, XProtect, GProtect and AProtect.';
    else if (count === null) this.line = `Type a number from 1 to ${most}.`;
    else {
      this.sent = count;
      this.line = '';
      this.lockTimer = setTimeout(() => { this.unlock(); this.draw(); }, LOCK_MS);
      this.host.send({ type: 'exProtect', count });
    }
    this.draw();
  }

  /** ULTIMATE state EXPROTECT: made, no room in the bag, or refused. */
  onResult(result: number): void {
    const count = this.sent;
    if (count === 0) return; // closed since, or too late
    this.unlock();
    this.line = result === UltimateResult.SUCCESS ? `Made ${count} EX Protection Scroll${count === 1 ? '' : 's'}.`
      : result === UltimateResult.INVENTORY ? 'Not enough space in the inventory.' : 'Cannot be done.';
    this.draw();
    if (result === UltimateResult.SUCCESS) this.confirm.open(EX_PROTECT, this.line);
  }

  protected wire(window: ResWindow): void {
    window.setContent('WIDC_PARTS', ...EX_PROTECT_PARTS.map(([itemId, name]) => {
      const part = this.div('ex-protect-part', this.icon(itemId), this.words('ex-protect-name', name), this.words('ex-protect-count', ''));
      part.dataset.part = String(itemId);
      return part;
    }));
    const made = this.div('ex-protect-words', this.words('ex-protect-name', this.host.props.get(EX_PROTECT)?.name ?? ''),
      this.words('ex-protect-note', 'One of each. Always succeeds.'));
    window.setContent('WIDC_MADE', this.icon(EX_PROTECT), made);
    window.button('WIDC_START').onclick = () => this.start();
    wireBulkRow(this.host, window, { start: () => this.start(), count: (digits) => { this.count = digits; this.draw(); }, max: () => this.max() });
  }

  protected reset(): void {
    this.unlock();
    this.line = '';
  }

  protected override closing(): void {
    this.confirm.close();
    this.host.tooltip?.(null, null, null);
  }

  protected draw(): void {
    const window = this.window;
    if (window === null) return;
    const held = this.held(), busy = this.sent > 0, need = Math.max(1, Number(this.count) || 1);
    this.drawn = held.join();
    window.control('WIDC_PARTS').querySelectorAll<HTMLElement>('.ex-protect-count').forEach((line, i) => {
      line.textContent = `${held[i]!.toLocaleString('en-US')} / ${need}`;
      line.dataset.enough = String(held[i]! >= need);
    });
    const count = window.control('WIDC_BULK').querySelector<HTMLInputElement>('[data-bulk="count"]')!;
    if (count.value !== this.count) count.value = this.count;
    count.disabled = busy;
    window.control('WIDC_BULK').querySelector<HTMLButtonElement>('[data-bulk="max"]')!.disabled = busy;
    window.button('WIDC_START').disabled = busy;
    window.control('WIDC_BULK_LINE').textContent = this.line !== '' ? this.line : `Max: ${this.most()}`;
  }

  private unlock(): void {
    if (this.lockTimer !== null) clearTimeout(this.lockTimer);
    this.lockTimer = null;
    this.sent = 0;
  }

  /** The bag's scrolls of each kind, in every stack. */
  private held(): number[] {
    const items = [...(this.host.own()?.inventory?.values() ?? [])];
    return EX_PROTECT_PARTS.map(([itemId]) => items.reduce((sum, item) => sum + (item.itemId === itemId ? item.count : 0), 0));
  }

  private most(): number {
    return Math.min(MIX_COUNT_MAX, ...this.held());
  }

  private icon(itemId: number): HTMLElement {
    const box = this.div('ex-protect-icon');
    drawSlotIcon(this.host, box, this.host.props.get(itemId));
    propTooltip(this.host, box, itemId);
    return box;
  }

  private words(className: string, text: string): HTMLElement {
    const line = this.div(className);
    line.textContent = text;
    return line;
  }

  private div(className: string, ...children: HTMLElement[]): HTMLElement {
    const box = this.host.ui.doc.createElement('div');
    box.className = className;
    box.append(...children);
    return box;
  }
}
