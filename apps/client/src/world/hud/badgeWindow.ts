// custom (owner 2026-12-21): the Badges window, the badge drawer. A player can own several badges (World Boss Slayer, World
// Boss Hunter, Weekly MVP, Weekly Champion) but one shows over their name: a click on an owned badge makes it the one
// (`/badge slayer|hunter|mvp|champion`, which the World keeps for the website's /api/badges), "Auto" shows the best owned, and
// "Show my badge" hides or shows it for everyone. All of it is display only: the stats of a mark never change with it.
// "Show other players' badges" is the owner's own choice in this browser (the others' badges, not their stats).
import type { SiegeWeekly } from '../guildCombat/siegeWebApi';
import worldBossSlayer from '../../icons/worldbossslayer.png';
import worldBossHunter from '../../icons/worldbosshunter.png';
import weeklyChampion from '../../icons/weeklychampion.png';
import weeklyMvp from '../../icons/weeklymvp.png';
import type { UiArt } from './art';
import { ResWindow } from './resWindow';
import { BADGE_NAMES, BADGE_NOTES, BADGE_ORDER, badgeOfChoice, choiceOf, ownedBadges, shownBadge } from './worldBossMarksFeed';
import type { BadgeFeed, TagBadge } from './worldBossMarksFeed';

const PICTURES: Readonly<Record<TagBadge, string>> = { bossSlayer: worldBossSlayer, bossHunter: worldBossHunter, weeklyMvp, weeklyChampion };
/** Where "Show other players' badges" is kept. */
export const OTHERS_KEY = 'flyffweb.showOtherBadges';

export interface BadgeHost {
  feed: BadgeFeed;
  weekly(): SiegeWeekly | null;
  playerId(): number;
  guildId(): number;
  now(): number;
  /** A chat command to the World, as typed. */
  command(text: string): void;
  /** The others' badges were turned on or off: the name tags are drawn again. */
  onOthersChange(): void;
  mobile(): boolean;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

export class BadgeWindow {
  private window: ResWindow | null = null;
  private body: HTMLElement | null = null;
  private others = true;

  constructor(private readonly host: BadgeHost) {
    try { this.others = host.ui.doc.defaultView?.localStorage.getItem(OTHERS_KEY) !== '0'; } catch { /* storage shut off */ }
  }

  /** Whether other players' badges are drawn over their names. */
  get showOthers(): boolean { return this.others; }

  get isOpen(): boolean { return this.window?.isOpen === true; }

  toggle(): void {
    if (this.isOpen) { this.close(); return; }
    this.host.feed.refresh();
    this.show();
    this.draw();
  }

  close(): void { this.window?.frame.close(); }

  /** The answer or a choice changed. */
  refresh(): void { if (this.isOpen) this.draw(); }

  private show(): void {
    const { doc, art } = this.host.ui;
    if (this.window === null) {
      const window = new ResWindow({
        title: 'Badges', width: 380, height: 372,
        controls: [{ kind: 'custom', id: 'WIDC_BODY', rect: [6, 6, 356, 328] }],
        frame: this.host.mobile() ? { mobileScale: 1, fitWhole: true } : undefined,
      }, art, doc);
      window.frame.element.classList.add('hud-badges');
      window.frame.element.toggleAttribute('data-phone', this.host.mobile());
      window.frame.overBag = true;
      window.frame.rememberAs = 'APP_BADGES';
      this.body = window.control('WIDC_BODY');
      this.window = window;
    }
    const layer = this.host.ui.layer();
    if (layer !== null && this.window.element.parentElement !== layer) layer.append(this.window.element);
    this.window.open();
  }

  private el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
    const element = this.host.ui.doc.createElement(tag);
    element.className = className;
    element.append(...children);
    return element;
  }

  private draw(): void {
    if (this.body === null || !this.isOpen) return;
    const { feed } = this.host;
    const id = this.host.playerId(), now = this.host.now(), weekly = this.host.weekly();
    const owned = new Set(ownedBadges(feed, weekly, id, this.host.guildId(), now));
    const pref = feed.pref(id);
    const hidden = pref?.hidden === true;
    const chosen = pref === null ? null : badgeOfChoice(pref.choice);
    const shown = shownBadge(feed, weekly, id, this.host.guildId(), now);

    const rows = BADGE_ORDER.map((badge) => {
      const has = owned.has(badge);
      const row = this.el('button', 'badge-row');
      row.type = 'button';
      row.dataset.badge = badge;
      row.dataset.owned = has ? '1' : '0';
      row.dataset.shown = shown === badge && !hidden ? '1' : '0';
      row.disabled = !has;
      const picture = this.el('img', 'badge-picture');
      picture.src = PICTURES[badge];
      picture.alt = BADGE_NAMES[badge];
      const state = !has ? 'Not earned' : shown === badge ? (hidden ? 'Chosen (display off)' : chosen === badge ? 'Shown' : 'Shown (auto)') : 'Owned';
      row.append(picture, this.el('span', 'badge-text', this.el('b', 'badge-name', BADGE_NAMES[badge]), this.el('span', 'badge-note', BADGE_NOTES[badge])), this.el('span', 'badge-state', state));
      row.addEventListener('click', () => this.choose(badge));
      return row;
    });

    const auto = this.el('button', 'badge-auto', 'Auto (best badge)');
    auto.type = 'button';
    auto.dataset.button = 'badge-auto';
    auto.dataset.on = chosen === null ? '1' : '0';
    auto.addEventListener('click', () => this.setChoice('auto'));

    const mine = this.checkbox('badge-mine', 'Show my badge', !hidden, (on) => this.setHidden(!on));
    const others = this.checkbox('badge-others', 'Show other players\' badges', this.others, (on) => this.setOthers(on));
    const note = this.el('div', 'badge-foot', 'Your badge is for show only: the stats of a World Boss mark stay either way.');
    this.body.replaceChildren(this.el('div', 'badge-list', ...rows), this.el('div', 'badge-controls', auto, mine, others), note);
  }

  private checkbox(name: string, label: string, on: boolean, change: (on: boolean) => void): HTMLLabelElement {
    const input = this.el('input', 'badge-check');
    input.type = 'checkbox';
    input.checked = on;
    input.dataset.check = name;
    input.addEventListener('change', () => change(input.checked));
    return this.el('label', 'badge-label', input, label);
  }

  private choose(badge: TagBadge): void {
    this.setChoice(choiceOf(badge));
  }

  private setChoice(choice: string): void {
    const id = this.host.playerId();
    const pref = this.host.feed.pref(id);
    this.host.command(`/badge ${choice}`);
    this.host.feed.setOwn({ playerId: id, choice: choice === 'auto' ? '' : choice, hidden: pref?.hidden === true });
  }

  private setHidden(hidden: boolean): void {
    const id = this.host.playerId();
    const pref = this.host.feed.pref(id);
    this.host.command(hidden ? '/badge off' : '/badge on');
    this.host.feed.setOwn({ playerId: id, choice: pref?.choice ?? '', hidden });
  }

  private setOthers(on: boolean): void {
    this.others = on;
    try { this.host.ui.doc.defaultView?.localStorage.setItem(OTHERS_KEY, on ? '1' : '0'); } catch { /* storage shut off */ }
    this.host.onOthersChange();
  }
}
