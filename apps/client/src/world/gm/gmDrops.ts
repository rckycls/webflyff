// custom (owner 2026-12-23, "I send them items through there ... I can add the item in the GM Panel"): the GM Panel's VIP Drops
// tab, for full administrators. The items are found as in Create; the picked one goes on the random list (every VIP rolls an
// item of their own from it, now and then) or is sent now to every VIP, one level or one player. The website keeps all of it
// and checks the account again (apps/web/src/vipdrops/siteDrops.ts); nothing here goes to the World.
//
//   left    the search and its items           right   the random list; a press picks an item of it, to change or take off
//   under   the picked item, its amount and rarity, Add / Change / Take off
//           Send to ..., Send                  the random drops a day, Set; what the last press did

import type { Answer, DropGmOp, DropGmView, DropSendView } from '../../site/vipApi';
import { clampAmount } from './gmPanelRules';

const MAX_COUNT = 9999;
const MAX_PER_DAY = 24;
const RARITIES: ReadonlyArray<readonly [number, string]> = [[1, 'Common'], [2, 'Uncommon'], [3, 'Rare']];
const ONE_PLAYER = 9;

/** The panel's parts this tab is made of (gmPanelWindow.ts). */
export interface GmParts {
  el(tag: string, className: string, ...children: Array<Node | string>): HTMLElement;
  field(name: string, placeholder: string, value: string, change: (text: string) => void): HTMLInputElement;
  number(name: string, value: number, min: number, max: number, change: (n: number) => void): HTMLElement;
  select(name: string, choices: ReadonlyArray<readonly [number, string]>, value: number, change: (n: number) => void): HTMLElement;
  button(label: string, name: string, enabled: boolean, press: () => void): HTMLButtonElement;
  framed(control: HTMLElement, className?: string): HTMLElement;
  boxed(content: HTMLElement): HTMLElement;
  cell(id: number, name: string, pressed: boolean, press: () => void, words?: string): HTMLButtonElement;
  picked(id: number, words: string): HTMLElement;
  paged<T>(list: HTMLElement, all: readonly T[], none: string, make: (each: T) => HTMLElement): void;
  nameOf(id: number): string;
  /** The items a query finds; for none, the ones made last and the handy ones. */
  itemsFound(query: string): number[];
  /** The most of an item in one stack; 0 for one that can't be mailed (Penya). */
  stackOf(id: number): number;
}

export interface GmDropsHost {
  run(op: DropGmOp): Promise<Answer<DropGmView>>;
  newRequestId(): string;
  confirm(text: string, ok: () => void): void;
}

const REFUSED: Readonly<Record<string, string>> = {
  not_gm: 'The website does not take this character for a full game master.',
  session: 'Your website login ran out. Log out of the game and in again.',
  full: 'The random list is full (200 items). Take one off first.',
  no_player: 'No character has that name.',
  nobody: 'Nobody it is for has VIP right now. Nothing was sent.',
  off: 'VIP Drops are off on the website (no admin section).',
  too_many: 'Too many changes this hour. Wait a while.',
  server: 'The website could not do it. Was BB_VipDrops.ps1 -Apply run?',
  unreachable: 'The website does not answer. Press again: nothing is sent twice.',
};

/** Whom a send went to, as words. */
export const targetWords = (send: Pick<DropSendView, 'target' | 'name'>): string =>
  (send.target === 0 ? 'all VIPs' : send.target === ONE_PLAYER ? send.name ?? 'one player' : `VIP${send.target}`);

export class GmDropsTab {
  private view: DropGmView | null = null;
  private asking = false;
  private note: { text: string; bad: boolean } | null = null;
  /** The tab as last drawn: a change is drawn in it, so a field being typed in keeps its words and its cursor. */
  private page: { parts: GmParts; pool: HTMLElement; title: HTMLElement; foot: HTMLElement } | null = null;

  private query = '';
  private pick: number | null = null;
  private count = 1;
  private rarity = 1;
  private target = 0;
  private player = '';
  private perDay: number | null = null;
  /** The last send with no answer yet: the same send again keeps its request id. */
  private unanswered: { key: string; requestId: string } | null = null;

  constructor(private readonly host: GmDropsHost) {}

  /** The tab was opened: the list as it is now. */
  opened(): void {
    this.note = null;
    void this.run({ op: 'list' });
  }

  private changed(): void {
    if (this.page === null) return;
    const { parts, pool, foot } = this.page;
    this.fillPool(parts, pool);
    const active = foot.ownerDocument.activeElement;
    if (active !== null && foot.contains(active) && active.matches('input')) {
      // typing there: only what is said and what can be pressed; the rest with the next press
      foot.querySelector('.gm-status')?.replaceWith(this.status(parts));
      for (const button of foot.querySelectorAll<HTMLButtonElement>('button')) button.disabled = !this.ready || (button.dataset.gm !== 'drop-set' && this.pick === null);
    } else this.fillFoot(parts, foot);
  }

  private get ready(): boolean {
    return this.view !== null && !this.asking;
  }

  private async run(op: DropGmOp, done?: (view: DropGmView) => string): Promise<boolean> {
    if (this.asking) return false;
    this.asking = true;
    // V15's buttons leave the focus where it was (hud/button.ts): a press leaves the field here, so the answer is drawn whole
    if (op.op !== 'list') this.page?.foot.querySelector<HTMLElement>('input:focus')?.blur();
    this.changed();
    const answer = await this.host.run(op);
    this.asking = false;
    if (answer.ok) {
      this.view = answer.value;
      if (op.op !== 'list') this.note = done === undefined ? null : { text: done(answer.value), bad: false };
    } else this.note = { text: REFUSED[answer.error] ?? REFUSED.server!, bad: true };
    this.changed();
    return answer.ok;
  }

  private send(name: string): void {
    const itemId = this.pick!, { count, target } = this;
    const player = this.player.trim();
    if (target === ONE_PLAYER && player === '') { this.note = { text: 'Type the player\'s name.', bad: true }; this.changed(); return; }
    const to = target === ONE_PLAYER ? player : `${targetWords({ target, name: null })} (${this.vips(target)})`;
    this.host.confirm(`Send ${count} x ${name} to ${to}? It can't be taken back.`, () => {
      const key = JSON.stringify([itemId, count, target, target === ONE_PLAYER ? player.toLowerCase() : '']);
      const requestId = this.unanswered?.key === key ? this.unanswered.requestId : this.host.newRequestId();
      this.unanswered = { key, requestId };
      void this.run({ op: 'send', target, ...(target === ONE_PLAYER ? { name: player } : {}), itemId, count, requestId },
        (view) => `Sent to ${view.sentTo ?? 0} ${view.sentTo === 1 ? 'VIP' : 'VIPs'}.`)
        .then(() => { if (this.note?.text !== REFUSED.unreachable && this.note?.text !== REFUSED.server) this.unanswered = null; });
    });
  }

  private vips(target: number): number {
    const vips = this.view?.vips ?? [];
    return target === 0 ? vips.reduce((sum, n) => sum + n, 0) : vips[target - 1] ?? 0;
  }

  // ---- the page --------------------------------------------------------------------------------------------------------

  draw(parts: GmParts): HTMLElement {
    const { el } = bound(parts);
    const found = el('div', 'gm-cells'), pool = el('div', 'gm-cells'), foot = el('div', 'gm-drops-foot'), title = el('span', 'gm-label');
    this.page = { parts, pool, title, foot };
    const fill = (): void => parts.paged(found, parts.itemsFound(this.query).filter((id) => parts.stackOf(id) > 0), 'No item has that name or ID.', (id) => this.cell(parts, id, 'drop-item'));
    const search = parts.field('drop-search', 'Search items by name or ID', this.query, (text) => { this.query = text; fill(); });
    fill();
    this.fillPool(parts, pool);
    this.fillFoot(parts, foot);
    return el('div', 'gm-drops',
      el('div', 'gm-drops-lists',
        el('div', 'gm-drops-list', parts.framed(search), parts.boxed(found)),
        el('div', 'gm-drops-list', title, parts.boxed(pool))),
      foot);
  }

  private cell(parts: GmParts, id: number, name: string, words?: string): HTMLButtonElement {
    const cell = parts.cell(id, `${name}-${id}`, id === this.pick, () => {
      const listed = this.view?.pool.find(({ itemId }) => itemId === id);
      this.pick = id;
      this.count = Math.min(parts.stackOf(id), listed?.count ?? this.count);
      if (listed !== undefined) this.rarity = listed.rarity;
      for (const each of cell.closest('.gm-page')!.querySelectorAll<HTMLElement>('.gm-cell')) each.setAttribute('aria-pressed', String(each.dataset.item === String(id)));
      this.fillFoot(parts, this.page!.foot);
    }, words);
    cell.dataset.item = String(id);
    return cell;
  }

  private fillPool(parts: GmParts, pool: HTMLElement): void {
    const view = this.view, top = pool.scrollTop;
    this.page!.title.textContent = `Random list${view === null ? '' : ` (${view.pool.length})`}`;
    parts.paged(pool, view?.pool ?? [], view === null ? (this.asking ? 'Asking the website...' : '') : 'Empty: no random drops. Pick an item and press Add to list.', (item) => {
      const cell = this.cell(parts, item.itemId, 'drop-pool', `${parts.nameOf(item.itemId)}${item.count > 1 ? ` x${item.count}` : ''}`);
      cell.dataset.rarity = String(item.rarity);
      cell.title = `${parts.nameOf(item.itemId)} (${item.itemId}), ${(RARITIES.find(([n]) => n === item.rarity)?.[1] ?? '').toLowerCase()}`;
      return cell;
    });
    pool.scrollTop = top;
  }

  private status(parts: GmParts): HTMLElement {
    const last = this.view?.sends[0];
    const status = parts.el('span', 'gm-status', this.note?.text ?? (last === undefined ? ''
      : `Last sent: ${last.count} x ${parts.nameOf(last.itemId)} to ${targetWords(last)}, claimed by ${last.claimed} of ${last.sentTo}.`));
    status.setAttribute('role', 'status');
    status.classList.toggle('is-bad', this.note?.bad === true);
    return status;
  }

  private fillFoot(parts: GmParts, foot: HTMLElement): void {
    const { el } = bound(parts);
    const { view, pick, ready } = this;
    const listed = pick === null ? undefined : view?.pool.find(({ itemId }) => itemId === pick);
    const name = pick === null ? '' : parts.nameOf(pick);
    const most = pick === null ? MAX_COUNT : Math.min(MAX_COUNT, parts.stackOf(pick));
    this.count = Math.min(this.count, most);
    const enabled = ready && pick !== null;
    const levels: Array<readonly [number, string]> = [[0, `All VIPs (${this.vips(0)})`], ...[1, 2, 3, 4].map((n) => [n, `VIP${n} (${this.vips(n)})`] as const), [ONE_PLAYER, 'One player']];
    foot.replaceChildren(
      el('div', 'gm-foot',
        pick === null ? el('span', 'gm-picked', 'Pick an item') : parts.picked(pick, `${name} (${pick})`),
        el('label', 'gm-amount', 'Amount', parts.number('drop-count', this.count, 1, most, (n) => { this.count = n; })),
        parts.select('drop-rarity', RARITIES, this.rarity, (n) => { this.rarity = n; }),
        ...(listed === undefined ? [] : [parts.button('Take off', 'drop-remove', enabled, () => void this.run({ op: 'remove', itemId: pick! }, () => `${name} is off the random list.`))]),
        parts.button(listed === undefined ? 'Add to list' : 'Change', 'drop-add', enabled,
          () => void this.run({ op: 'add', itemId: pick!, count: this.count, rarity: this.rarity }, () => `${name} is on the random list.`))),
      el('div', 'gm-foot',
        el('label', 'gm-amount', 'Drops a day', parts.number('drop-per-day', this.perDay ?? view?.perDay ?? 0, 0, MAX_PER_DAY, (n) => { this.perDay = n; })),
        parts.button('Set', 'drop-set', ready, () => {
          const perDay = clampAmount(String(this.perDay ?? view!.perDay), 0, MAX_PER_DAY);
          void this.run({ op: 'perDay', perDay }, () => (perDay === 0 ? 'Random drops are off.' : `About ${perDay} random ${perDay === 1 ? 'drop' : 'drops'} a day for each VIP.`))
            .then((ok) => { if (ok) this.perDay = null; });
        }),
        el('span', 'gm-gap'),
        el('label', 'gm-amount', 'Send to', parts.select('drop-target', levels, this.target, (n) => { this.target = n; this.fillFoot(parts, foot); })),
        ...(this.target === ONE_PLAYER ? [parts.framed(parts.field('drop-player', 'Name', this.player, (text) => { this.player = text; }), 'gm-player')] : []),
        parts.button('Send', 'drop-send', enabled, () => this.send(name))),
      this.status(parts),
    );
  }
}

/** `parts.el` free of its object. */
const bound = (parts: GmParts): { el: GmParts['el'] } => ({ el: (tag, className, ...children) => parts.el(tag, className, ...children) });
