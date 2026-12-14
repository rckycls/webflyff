// custom (owner 2026-12-02): the Advance Assist window (docs/superpowers/specs/2026-12-02-advance-assist-design.md,
// section 8), from Start -> Extras. No window of Neuz's: Auto Play's look (WindowFrame, Neuz's tab strip, the silver word
// buttons and V15 check boxes).
//
// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). About twice round 1's size, in two
// columns, the same on a landscape phone (fitted whole):
//   log in    the original login's edits (WndEditTile) and Login button (ButtLogin.bmp), "Remember password" (off by
//             default; only the hash CERTIFY sends is kept), "Log in as <account>" and Forget once a login is kept
//   pick      two or more Assist / Ringmaster characters on that account
//   control   left: the Assist's card (its badge, name and level, HP/MP/FP, status, distance, buffs and their
//             time left, Summon with its cooldown, Join Party, Log out) and the eight quick buttons, which the mouse drags
//             to the task bar (a finger: To bar, then the button, then the slot);
//             right: Buffs (learned buffs, "on me" / "on the Assist", their order), Heal (Heal, Resurrection, Gvur
//             Tialla, Circle Healing, Heal Rain, learned only), Items (the Assist's bag, Use, the auto-use rules), Log
//             (the notices and Clear), Setup (follow distance, rebuff every 15/30/60 min, Assist Skill 1-3, presets).
// Closing the window stops nothing: the Assist goes on.
//
// custom (owner 2026-12-08): Advance Assist 3 (docs/2026-12-08-advance-assist-3.md). Every Log in (the form's and "Log in
// as <account>") asks first in a Yes/No box what the Assist costs (`deps.confirm`); the login view's cost line; Summon's
// price in its tooltip; the own Advance Assist badge; Follow / Stay drawn as the mode on, lit; To bar and its hint only
// where a finger can't drag (the phone HUD's flag); the Items tab lists only what the Assist can use.
//
// custom (owner 2026-12-08, "Advance assist cost: Non vip 100k per minute / Vip 1 80k / Vip 2 60k / Vip 3 40k / Vip 4
// free"): the cost box and the cost line say the main's own price a minute, by its VIP level (`deps.mainVipLevel`).

import type { CharacterSummary } from '@flyffweb/protocol';
import { themeKey, themeUrl } from '../art';
import type { UiArt } from '../art';
import { APPLETS } from '../applets';
import { WindowFrame } from '../frame';
import { TabPages } from '../guildCombat/tabs';
import { textButton } from '../numpad';
import { radioFrame } from '../radio';
import { BELOW } from '../../autoplay/settings';
import { assistCostLine, assistCostText } from '../../assist/advanceAssist';
import type { AssistPair, AssistQuick, AssistQuickState } from '../../assist/advanceAssist';
import type { AssistStatus } from '../../assist/assistSession';
import { AssistSkill } from '../../assist/assistSkills';
import { FOLLOW_DISTANCE, MAX_ASSIST_ITEMS, MAX_PRESET_NAME, REBUFF_MINUTES } from '../../assist/assistSettings';
import type { AssistHealAt, AssistItemRule, AssistSettings } from '../../assist/assistSettings';
import { ASSIST_APPLET } from './assistApplets';

/** What the window shows and drives: the page's Advance Assist (advanceAssist.ts). */
export interface AdvanceAssistModel {
  readonly status: AssistStatus;
  readonly statusText: string;
  readonly characters: readonly CharacterSummary[];
  readonly pair: AssistPair | undefined;
  readonly notices: readonly string[];
  readonly settings: AssistSettings;
  readonly version: number;
  readonly session: { readonly character: CharacterSummary | undefined };
  readonly driver: { readonly state: 'working' | 'standBy' | 'idle'; readonly status: string; readonly stay: boolean; distance(): number | null };
  rememberedAccount(): string;
  savedLogin(): string | null;
  login(account: string, password: string, remember?: boolean): void;
  loginSaved(): void;
  forget(): void;
  pick(playerId: number): void;
  logout(message?: string): void;
  summon(): void;
  joinParty(): void;
  clearNotices(): void;
  cooldownLeft(now?: number): number;
  saved(): void;
  savePreset(name: string): boolean;
  loadPreset(name: string): void;
  deletePreset(name: string): void;
  useItem(itemIndex: number): void;
  quick(action: AssistQuick): void;
  quickState(action: AssistQuick, now?: number): AssistQuickState;
}

export interface AssistChoice {
  id: number;
  name: string;
  /** A picture's URL, or null. */
  icon: string | null;
  count?: number;
}

/** A learned skill the Assist may cast: its tooltip (assistSkillTip), whether it is a buff, and on whom it can be kept. */
export interface AssistSkillChoice extends AssistChoice {
  tip: string;
  buff: boolean;
  sides: { main: boolean; self: boolean };
}

/** The Assist as its card shows it. */
export interface AssistCard {
  name: string;
  job: string;
  level: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  fp: number;
  maxFp: number;
  buffs: ReadonlyArray<{ id: number; name: string; icon: string | null; leftMs: number }>;
}

/** What the window reads of the game. */
export interface AdvanceAssistWindowDeps {
  model(): AdvanceAssistModel | undefined;
  jobName(job: number): string;
  /** The Assist in its world, or null. */
  card(): AssistCard | null;
  /** The Assist's learned skills it may cast (no attack but Holy Cross, no Blinkpool), and one by id. */
  skills(): AssistSkillChoice[];
  skill(id: number): AssistChoice | null;
  /** The Assist's bag, one entry per item, its count. custom (owner 2026-12-08): only what it can use (potions, refreshers, food). */
  bag(): AssistChoice[];
  item(index: number): AssistChoice | null;
  count(index: number): number;
  /** The Assist is in the main's party. */
  inParty(): boolean;
  /** A quick button carried to the task bar by the mouse, or picked for the next slot pressed. */
  carry(quick: AssistQuick, event: PointerEvent): void;
  pickToBar(quick: AssistQuick, within: Element): void;
  /** custom (owner 2026-12-08): Advance Assist 3: the Yes/No box (`AssistCostConfirm`); Yes runs `yes`. */
  confirm(text: string, yes: () => void): void;
  /** custom (owner 2026-12-08): the main's name, whose penya pays. */
  mainName(): string;
  /** custom (owner 2026-12-08): the main's VIP level (0 for none), which sets its price a minute. */
  mainVipLevel(): number;
  /** custom (owner 2026-12-08): the phone HUD is on (a finger can't drag to the task bar): To bar is shown. */
  phone(): boolean;
}

export const NO_ASSIST_LINE = 'Only an Assist or a Ringmaster character can assist you.';
/** custom (owner 2026-12-08): Advance Assist 3: the Items tab's bag with nothing the Assist can use. */
export const NO_USABLE_ITEMS = 'No usable items in your Assist\'s bag.';
const TABS = ['Buffs', 'Heal', 'Items', 'Log', 'Setup'] as const;
const QUICKS: readonly AssistQuick[] = ['skill1', 'skill2', 'skill3', 'rebuff', 'heal', 'resurrect', 'follow', 'summon'];
const WIDTH = 640;
const HEIGHT = 440;
const CARD_WIDTH = 204;
const TABS_WIDTH = WIDTH - 8 - CARD_WIDTH - 6;
const RULE_NAMES: Readonly<Record<AssistItemRule, string>> = { hp: 'HP below', mp: 'MP below', fp: 'FP below', effect: 'Effect ends' };
const RULES: readonly AssistItemRule[] = ['hp', 'mp', 'fp', 'effect'];

/** "9:59", "0:05": the cooldown left. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A buff's time left on the card: "12m", "45s", "1h". */
export function shortLeft(ms: number): string {
  if (ms <= 0) return '';
  const s = Math.ceil(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`;
}

type Page = 'login' | 'pick' | 'control';
type Picking = { list: 'slot'; slot: 0 | 1 | 2 } | { list: 'item' } | null;

interface QuickButton {
  button: HTMLButtonElement;
  icon: HTMLElement;
  cooldown: HTMLElement;
}

interface CardParts {
  name: HTMLElement;
  level: HTMLElement;
  bars: Record<'hp' | 'mp' | 'fp', { fill: HTMLElement; text: HTMLElement }>;
  status: HTMLElement;
  distance: HTMLElement;
  buffs: HTMLElement;
  summon: HTMLButtonElement;
  join: HTMLButtonElement;
  toBar: HTMLButtonElement;
  quick: Record<AssistQuick, QuickButton>;
}

export class AdvanceAssistWindow {
  readonly frame: WindowFrame;
  private readonly tabs: TabPages;
  private readonly loginPage: HTMLElement;
  private readonly pickPage: HTMLElement;
  private readonly control: HTMLElement;
  private readonly account: HTMLInputElement;
  private readonly password: HTMLInputElement;
  private readonly loginButton: HTMLButtonElement;
  private readonly rememberBox: HTMLButtonElement;
  private readonly savedRow: HTMLElement;
  private readonly savedButton: HTMLButtonElement;
  /** custom (owner 2026-12-08): the cost line, the main's own price (written again on every refresh of the login view). */
  private readonly costLine: HTMLElement;
  private readonly loginState: HTMLElement;
  private readonly card: CardParts;
  private readonly presetName: HTMLInputElement;
  private remember = false;
  /** "To bar": the next quick button pressed is picked for the task bar (a finger has no drag). */
  private toBar = false;
  private page: Page | null = null;
  private picking: Picking = null;
  private shown = '';
  private cardShown = '';

  constructor(private readonly art: UiArt, private readonly deps: AdvanceAssistWindowDeps, private readonly doc: Document = document) {
    this.frame = new WindowFrame('Advance Assist', art, { width: WIDTH, height: HEIGHT, mobileScale: 1, fitWhole: true }, doc);
    this.frame.element.classList.add('hud-advance-assist');
    this.frame.overBag = true;
    this.frame.rememberAs = 'APP_ADVANCE_ASSIST';

    // the log-in page, built once: a redraw never takes what the player is typing
    this.loginPage = doc.createElement('form');
    this.loginPage.className = 'assist-login';
    this.loginPage.setAttribute('autocomplete', 'off');
    const box = doc.createElement('div');
    box.className = 'assist-login-box';
    for (let i = 0; i < 9; i++) box.style.setProperty(`--assist-edit${i}`, themeUrl(art, `WndEditTile0${i}.tga`));
    box.style.setProperty('--assist-buttlogin', themeUrl(art, 'ButtLogin.bmp'));
    const title = doc.createElement('div');
    title.className = 'assist-title';
    title.textContent = 'Log in your Assist';
    this.account = this.field('text', 'Support account', 'account');
    this.password = this.field('password', 'Password', 'password');
    this.rememberBox = this.ownCheck('Remember password', () => this.remember, (on) => { this.remember = on; }, 'remember');
    this.loginButton = doc.createElement('button');
    this.loginButton.type = 'submit';
    this.loginButton.className = 'assist-buttlogin';
    this.loginButton.dataset.assist = 'login';
    this.loginButton.setAttribute('aria-label', 'Log in');
    const loginWord = doc.createElement('span');
    loginWord.textContent = 'Log in';
    this.loginButton.append(loginWord);
    this.savedRow = doc.createElement('div');
    this.savedRow.className = 'assist-buttons assist-saved';
    this.savedButton = this.word('Log in as', () => this.loginSaved(), 'login-saved');
    this.savedRow.append(this.savedButton, this.word('Forget', () => { this.deps.model()?.forget(); this.refresh(); }, 'forget'));
    // custom (owner 2026-12-08): Advance Assist 3: what it costs, under the buttons (the main's own price: `refreshLogin`)
    const cost = doc.createElement('div');
    cost.className = 'assist-cost-line';
    cost.dataset.assist = 'cost';
    this.costLine = cost;
    this.loginState = doc.createElement('div');
    this.loginState.className = 'assist-line assist-login-state';
    const hint = doc.createElement('div');
    hint.className = 'assist-hint';
    hint.textContent = NO_ASSIST_LINE;
    box.append(title, this.label('Account', this.account), this.label('Password', this.password), this.rememberBox, this.loginButton,
      this.savedRow, cost, this.loginState, hint);
    this.loginPage.append(box);
    this.loginPage.addEventListener('submit', (event) => { event.preventDefault(); this.submit(); });

    this.pickPage = doc.createElement('div');
    this.pickPage.className = 'assist-pick-page';

    this.control = doc.createElement('div');
    this.control.className = 'assist-control';
    const cardElement = doc.createElement('div');
    cardElement.className = 'assist-card';
    this.card = this.buildCard(cardElement);
    this.tabs = new TabPages(doc, art, TABS, TABS_WIDTH, () => { this.picking = null; this.shown = ''; this.refresh(); });
    const holder = doc.createElement('div');
    holder.className = 'auto-play-tabs assist-tabs';
    holder.append(this.tabs.element);
    this.control.append(cardElement, holder);
    this.presetName = this.field('text', 'Preset name', 'preset-name');
    this.presetName.maxLength = MAX_PRESET_NAME;
    this.frame.body.append(this.loginPage, this.pickPage, this.control);
    this.frame.onClose = () => { this.picking = null; this.toBar = false; this.shown = ''; this.password.value = ''; };
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  open(): void {
    if (!this.frame.isOpen) this.frame.open('center');
    this.page = null;
    this.shown = '';
    this.cardShown = '';
    const model = this.deps.model();
    if (model !== undefined && this.account.value === '') this.account.value = model.rememberedAccount();
    this.refresh();
  }

  toggle(): void {
    if (this.frame.isOpen) this.frame.close();
    else this.open();
  }

  /** Draws what changed (each frame while it is open). */
  refresh(): void {
    if (!this.frame.isOpen) return;
    const model = this.deps.model();
    if (model === undefined) return;
    const page: Page = model.status === 'picking' ? 'pick' : model.status === 'connected' || model.status === 'reconnecting' ? 'control' : 'login';
    if (page !== this.page) {
      this.page = page;
      this.shown = '';
      this.cardShown = '';
      this.loginPage.hidden = page !== 'login';
      this.pickPage.hidden = page !== 'pick';
      this.control.hidden = page !== 'control';
      if (page === 'control') this.tabs.select(this.tabs.selected < 0 ? 0 : this.tabs.selected);
    }
    if (page === 'login') { this.refreshLogin(model); return; }
    if (page === 'pick') { this.refreshPick(model); return; }
    this.refreshCard(model);
    this.refreshTab(model);
  }

  dispose(): void {
    this.password.value = '';
    this.frame.close();
    this.frame.element.remove();
  }

  // ---- log in and pick

  private submit(): void {
    const model = this.deps.model();
    const account = this.account.value, password = this.password.value, remember = this.remember;
    this.password.value = ''; // never kept by the window
    if (model === undefined || model.status === 'connecting') return;
    // an empty field is said at once (the model's line); custom (owner 2026-12-08): else the price is asked first
    if (account.trim() === '' || password === '') { model.login(account, password, remember); this.refresh(); return; }
    this.confirmCost(() => this.deps.model()?.login(account, password, remember));
  }

  private loginSaved(): void {
    const model = this.deps.model();
    this.password.value = '';
    if (model === undefined || model.status === 'connecting') return;
    this.confirmCost(() => this.deps.model()?.loginSaved());
  }

  /** custom (owner 2026-12-08): Advance Assist 3: the Yes/No box with the price; Yes logs in, No logs in nothing. */
  private confirmCost(login: () => void): void {
    this.deps.confirm(assistCostText(this.deps.mainName(), this.deps.mainVipLevel()), () => {
      const model = this.deps.model();
      if (model === undefined || model.status === 'connecting') return;
      login();
      this.refresh();
    });
  }

  private refreshLogin(model: AdvanceAssistModel): void {
    const connecting = model.status === 'connecting';
    this.loginButton.disabled = connecting;
    const saved = model.savedLogin();
    this.savedRow.hidden = saved === null;
    const text = `Log in as ${saved ?? ''}`;
    if (this.savedButton.textContent !== text) this.savedButton.textContent = text;
    this.savedButton.disabled = connecting;
    this.loginState.textContent = connecting ? 'Logging in...' : model.statusText;
    const cost = assistCostLine(this.deps.mainVipLevel());
    if (this.costLine.textContent !== cost) this.costLine.textContent = cost;
    this.drawToggle(this.rememberBox, this.remember);
  }

  private refreshPick(model: AdvanceAssistModel): void {
    const key = JSON.stringify(['pick', model.characters.map((c) => c.playerId)]);
    if (key === this.shown) return;
    this.shown = key;
    const doc = this.doc;
    const title = doc.createElement('div');
    title.className = 'assist-line assist-title';
    title.textContent = 'Choose your Assist:';
    const list = doc.createElement('div');
    list.className = 'assist-pick-chars';
    for (const c of model.characters) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'auto-pick assist-char';
      button.dataset.assist = 'char';
      button.textContent = `${c.name} - ${this.deps.jobName(c.job)} Lv ${c.level}`;
      button.addEventListener('click', () => model.pick(c.playerId));
      list.append(button);
    }
    this.pickPage.replaceChildren(title, list, this.word('Cancel', () => model.logout(), 'cancel'));
  }

  // ---- the card (built once: its buttons are never replaced under a press)

  private buildCard(element: HTMLElement): CardParts {
    const doc = this.doc;
    const head = doc.createElement('div');
    head.className = 'assist-card-head';
    const badge = doc.createElement('span');
    badge.className = 'assist-badge';
    badge.style.backgroundImage = themeUrl(this.art, 'Icon_AdvanceAssist.png'); // custom (owner 2026-12-08): its own
    const who = doc.createElement('div');
    who.className = 'assist-who';
    const name = doc.createElement('div');
    name.className = 'assist-name';
    name.dataset.assist = 'name';
    const level = doc.createElement('div');
    level.className = 'assist-level';
    who.append(name, level);
    head.append(badge, who);
    const bar = (kind: 'hp' | 'mp' | 'fp'): { row: HTMLElement; fill: HTMLElement; text: HTMLElement } => {
      const row = doc.createElement('div');
      row.className = 'assist-bar';
      row.dataset.bar = kind;
      const fill = doc.createElement('span');
      fill.className = 'assist-bar-fill';
      const text = doc.createElement('span');
      text.className = 'assist-bar-text';
      row.append(fill, text);
      return { row, fill, text };
    };
    const hp = bar('hp'), mp = bar('mp'), fp = bar('fp');
    const status = doc.createElement('div');
    status.className = 'assist-line assist-status';
    status.dataset.assist = 'status';
    const distance = doc.createElement('div');
    distance.className = 'assist-line assist-distance';
    distance.dataset.assist = 'distance';
    const buffs = doc.createElement('div');
    buffs.className = 'assist-card-buffs';
    buffs.setAttribute('aria-label', 'Buffs on your Assist');
    const summon = this.word('Summon Assist', () => this.deps.model()?.summon(), 'summon');
    const join = this.word('Join Party', () => this.deps.model()?.joinParty(), 'join');
    const logout = this.word('Log out', () => this.deps.model()?.logout(), 'logout');
    const buttons = doc.createElement('div');
    buttons.className = 'assist-buttons assist-card-buttons';
    buttons.append(summon, join, logout);
    const quickRow = doc.createElement('div');
    quickRow.className = 'assist-quicks';
    const quick = {} as Record<AssistQuick, QuickButton>;
    for (const q of QUICKS) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'assist-quick';
      button.dataset.quick = q;
      const icon = doc.createElement('span');
      icon.className = 'assist-quick-icon';
      const cooldown = doc.createElement('span');
      cooldown.className = 'assist-quick-cd';
      button.append(icon, cooldown);
      button.addEventListener('pointerdown', (event) => { if (event.pointerType !== 'touch' && !this.toBar) this.deps.carry(q, event); });
      button.addEventListener('click', () => this.pressQuick(q));
      quick[q] = { button, icon, cooldown };
      quickRow.append(button);
    }
    const toBar = this.word('To bar', () => { this.toBar = !this.toBar; this.cardShown = ''; this.refresh(); }, 'to-bar');
    toBar.title = 'Press To bar, then a quick button, then a task bar slot.';
    const quickHead = doc.createElement('div');
    quickHead.className = 'assist-line assist-quick-head';
    quickHead.append(this.caption('Quick'), toBar);
    element.append(head, hp.row, mp.row, fp.row, status, distance, buffs, buttons, quickHead, quickRow);
    return { name, level, bars: { hp, mp, fp }, status, distance, buffs, summon, join, toBar, quick };
  }

  private pressQuick(q: AssistQuick): void {
    const model = this.deps.model();
    if (model === undefined) return;
    if (this.toBar) {
      this.toBar = false;
      this.cardShown = '';
      this.deps.pickToBar(q, this.frame.element);
      return;
    }
    model.quick(q);
  }

  private refreshCard(model: AdvanceAssistModel): void {
    const now = performance.now();
    const c = this.deps.card(), character = model.session.character;
    const left = model.cooldownLeft(now);
    const distance = model.driver.distance();
    const states = QUICKS.map((q) => model.quickState(q, now));
    const inParty = this.deps.inParty();
    // custom (owner 2026-12-08): Advance Assist 3: To bar only where a finger can't drag
    const phone = this.deps.phone();
    if (!phone && this.toBar) this.toBar = false;
    const key = JSON.stringify([phone,
      c === null ? null : [c.name, c.level, c.hp, c.maxHp, c.mp, c.maxMp, c.fp, c.maxFp, c.buffs.map((b) => [b.id, shortLeft(b.leftMs)])],
      character?.playerId, model.status, model.driver.status, model.driver.stay, distance === null ? null : Math.round(distance), left,
      model.pair?.state, inParty, this.toBar,
      states.map((s) => [s.name, s.skill, s.greyed, s.faded, s.tip, s.icon, s.lit, s.cooldown === null ? 0 : Math.ceil(s.cooldown.leftMs / 1000)]),
    ]);
    if (key === this.cardShown) return;
    this.cardShown = key;
    const card = this.card;
    card.name.textContent = c?.name ?? character?.name ?? '-';
    card.level.textContent = c !== null ? `${c.job} Lv ${c.level}`
      : character !== undefined ? `${this.deps.jobName(character.job)} Lv ${character.level}` : '';
    const gauge = (kind: 'hp' | 'mp' | 'fp', value: number, max: number): void => {
      const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
      card.bars[kind].fill.style.width = `${(share * 100).toFixed(1)}%`;
      card.bars[kind].text.textContent = `${kind.toUpperCase()} ${max > 0 ? `${value} / ${max}` : '-'}`;
    };
    gauge('hp', c?.hp ?? 0, c?.maxHp ?? 0);
    gauge('mp', c?.mp ?? 0, c?.maxMp ?? 0);
    gauge('fp', c?.fp ?? 0, c?.maxFp ?? 0);
    card.status.textContent = model.status === 'reconnecting' ? 'Reconnecting...'
      : model.driver.status || (model.pair?.state === 2 ? 'Standing by' : 'Waiting for the pair...');
    card.distance.textContent = distance === null ? 'Distance: -' : `Distance: ${Math.round(distance)} m`;
    const buffs = (c?.buffs ?? []).map((b) => {
      const cell = this.doc.createElement('span');
      cell.className = 'assist-card-buff';
      cell.title = b.name;
      const time = this.doc.createElement('span');
      time.className = 'assist-card-buff-left';
      time.textContent = shortLeft(b.leftMs);
      cell.append(this.picture(b.icon), time);
      return cell;
    });
    if (buffs.length === 0) card.buffs.textContent = 'No buffs.';
    else card.buffs.replaceChildren(...buffs);
    card.summon.textContent = left > 0 ? `Summon (${countdown(left)})` : 'Summon Assist';
    card.summon.disabled = left > 0 || model.pair?.state !== 2 || model.status !== 'connected';
    card.summon.title = states[QUICKS.indexOf('summon')]!.tip; // custom (owner 2026-12-08): its price
    card.join.disabled = model.status !== 'connected' || inParty;
    card.toBar.toggleAttribute('data-on', this.toBar);
    card.toBar.hidden = !phone;
    QUICKS.forEach((q, i) => {
      const state = states[i]!, quick = card.quick[q];
      const slotSkill = state.skill !== null && (q === 'skill1' || q === 'skill2' || q === 'skill3');
      const skillIcon = slotSkill ? this.deps.skill(state.skill!)?.icon ?? null : null;
      // custom (owner 2026-12-08): Advance Assist 3: an icon of its own now (Follow or Stay) before the entry's
      const appletIcon = state.icon ?? APPLETS.get(ASSIST_APPLET[q])?.icon;
      const icon = skillIcon ?? (appletIcon ? this.art.url(themeKey(appletIcon)) : null);
      quick.icon.style.backgroundImage = icon === null ? '' : `url(${JSON.stringify(icon)})`;
      quick.button.setAttribute('aria-label', state.name);
      quick.button.title = this.toBar ? `${state.name}\nPress it, then a task bar slot.` : state.tip;
      quick.button.toggleAttribute('data-greyed', state.greyed);
      quick.button.toggleAttribute('data-faded', state.faded);
      quick.button.toggleAttribute('data-on', state.lit === true); // custom (owner 2026-12-08): the mode on, lit
      quick.cooldown.textContent = state.cooldown === null ? '' : String(Math.ceil(state.cooldown.leftMs / 1000));
    });
  }

  // ---- the tabs

  private refreshTab(model: AdvanceAssistModel): void {
    const tab = this.tabs.selected;
    const page = this.tabs.pages[tab];
    if (page === undefined) return;
    // the settings themselves, not the model's version: a notice never redraws a page under the player's typing
    const extra = tab === 3 ? [model.notices.length, model.notices.at(-1)]
      : tab === 2 ? this.deps.bag().map((b) => [b.id, b.count])
        : this.deps.skills().map((s) => s.id);
    const key = JSON.stringify([tab, model.settings, this.picking, extra, this.deps.phone()]);
    if (key === this.shown) return;
    this.shown = key;
    const content = tab === 0 ? this.buffsPage(model) : tab === 1 ? this.healPage(model) : tab === 2 ? this.itemsPage(model)
      : tab === 3 ? this.logPage(model) : this.setupPage(model);
    page.replaceChildren(...content);
  }

  private buffsPage(model: AdvanceAssistModel): HTMLElement[] {
    const s = model.settings;
    const learned = this.deps.skills().filter((c) => c.buff);
    const byId = new Map(learned.map((c) => [c.id, c]));
    // the kept order first (learned only: an unlearned buff is hidden, its row kept), then the other learned buffs
    const order = [...s.buffs.map((b) => b.skill).filter((id) => byId.has(id)),
      ...learned.filter((c) => !s.buffs.some((b) => b.skill === c.id)).map((c) => c.id)];
    const rowOf = (id: number): AssistSettings['buffs'][number] => {
      let row = s.buffs.find((b) => b.skill === id);
      if (row === undefined) { row = { skill: id, onMain: false, onSelf: false }; s.buffs.push(row); }
      return row;
    };
    const move = (i: number, by: -1 | 1): void => {
      for (const id of order) rowOf(id);
      const a = s.buffs.findIndex((r) => r.skill === order[i]), b = s.buffs.findIndex((r) => r.skill === order[i + by]);
      if (a < 0 || b < 0) return;
      [s.buffs[a], s.buffs[b]] = [s.buffs[b]!, s.buffs[a]!];
      this.changed(model);
    };
    const head = this.doc.createElement('div');
    head.className = 'assist-buff-row assist-buff-head';
    for (const text of ['Buff', 'On me', 'On Assist', 'Order']) head.append(this.caption(text));
    const list = this.doc.createElement('div');
    list.className = 'assist-buff-rows';
    order.forEach((id, i) => {
      const choice = byId.get(id)!, kept = s.buffs.find((b) => b.skill === id);
      const line = this.doc.createElement('div');
      line.className = 'assist-buff-row';
      line.dataset.skill = String(id);
      line.title = choice.tip;
      const name = this.doc.createElement('span');
      name.className = 'assist-skill-name';
      name.append(this.picture(choice.icon), this.doc.createTextNode(choice.name));
      const side = (on: boolean, can: boolean, set: (v: boolean) => void, label: 'on-me' | 'on-assist'): HTMLElement => {
        if (!can) {
          const none = this.doc.createElement('span');
          none.className = 'assist-none';
          none.textContent = '-';
          return none;
        }
        const box = this.check('', on, set, model);
        box.setAttribute('aria-label', `${choice.name} ${label === 'on-me' ? 'on me' : 'on the Assist'}`);
        box.dataset.assist = label;
        return box;
      };
      const up = this.word('↑', () => move(i, -1), 'up');
      up.disabled = i === 0;
      const down = this.word('↓', () => move(i, 1), 'down');
      down.disabled = i === order.length - 1;
      const arrows = this.doc.createElement('span');
      arrows.className = 'assist-arrows';
      arrows.append(up, down);
      line.append(name,
        side(kept?.onMain === true, choice.sides.main, (v) => { rowOf(id).onMain = v; }, 'on-me'),
        side(kept?.onSelf === true, choice.sides.self, (v) => { rowOf(id).onSelf = v; }, 'on-assist'),
        arrows);
      list.append(line);
    });
    if (order.length === 0) list.textContent = 'Your Assist has learned no buffs yet.';
    const note = this.doc.createElement('div');
    note.className = 'assist-hint';
    note.textContent = `A full rebuff every ${s.rebuffMin} min (Setup) and after you revive; a buff that ends early is cast again on its own.`;
    return [head, list, note];
  }

  private healPage(model: AdvanceAssistModel): HTMLElement[] {
    const heal = model.settings.heal;
    const learned = new Map(this.deps.skills().map((c) => [c.id, c]));
    const out: HTMLElement[] = [];
    const named = (id: number): HTMLElement => {
      const c = learned.get(id)!;
      const name = this.doc.createElement('span');
      name.className = 'assist-skill-name';
      name.title = c.tip;
      name.append(this.picture(c.icon), this.doc.createTextNode(c.name));
      return name;
    };
    const percent = (who: string, get: () => number, set: (v: number) => void, label: string): HTMLElement[] => {
      const value = this.doc.createElement('span');
      value.className = 'assist-value';
      value.textContent = `${who} below ${get()}%`;
      return [value, this.step('-', `${label} lower`, () => set(Math.max(BELOW.min, get() - BELOW.step)), model),
        this.step('+', `${label} higher`, () => set(Math.min(BELOW.max, get() + BELOW.step)), model)];
    };
    const row = (id: number, ...rest: HTMLElement[]): HTMLElement => {
      const line = this.doc.createElement('div');
      line.className = 'assist-heal-row';
      line.dataset.skill = String(id);
      line.append(named(id), ...rest);
      return line;
    };
    const at = (id: number, h: AssistHealAt, name: string): void => {
      if (!learned.has(id)) return;
      const on = this.check('', h.on, (v) => { h.on = v; }, model);
      on.setAttribute('aria-label', `Use ${name}`);
      out.push(row(id, on, ...percent('you', () => h.below, (v) => { h.below = v; }, name)));
    };
    if (learned.has(AssistSkill.HEAL)) {
      const on = this.check('', heal.heal, (v) => { heal.heal = v; }, model);
      on.setAttribute('aria-label', 'Use Heal');
      out.push(row(AssistSkill.HEAL, on, ...percent('you', () => heal.mainBelow, (v) => { heal.mainBelow = v; }, 'Heal on you')));
      const self = this.doc.createElement('div');
      self.className = 'assist-heal-row assist-heal-sub';
      self.append(...percent('Assist', () => heal.selfBelow, (v) => { heal.selfBelow = v; }, 'Heal on the Assist'));
      out.push(self);
    }
    if (learned.has(AssistSkill.RESURRECTION)) {
      out.push(row(AssistSkill.RESURRECTION, this.check('Resurrect you', heal.resurrect, (v) => { heal.resurrect = v; }, model)));
    }
    at(AssistSkill.GVUR_TIALLA, heal.gvur, 'Gvur Tialla');
    at(AssistSkill.CIRCLE_HEALING, heal.circle, 'Circle Healing');
    at(AssistSkill.HEAL_RAIN, heal.rain, 'Heal Rain');
    const note = this.doc.createElement('div');
    note.className = 'assist-hint';
    note.textContent = out.length === 0 ? 'Your Assist has learned no heals yet.' : 'Heals go on you and your Assist only.';
    out.push(note);
    return out;
  }

  private itemsPage(model: AdvanceAssistModel): HTMLElement[] {
    const s = model.settings;
    const bag = this.deps.bag();
    const bagList = this.doc.createElement('div');
    bagList.className = 'assist-bag';
    for (const item of bag) {
      const line = this.doc.createElement('div');
      line.className = 'assist-bag-row';
      line.dataset.item = String(item.id);
      const name = this.doc.createElement('span');
      name.className = 'assist-skill-name';
      name.append(this.picture(item.icon), this.doc.createTextNode(`${item.name} ×${item.count ?? 0}`));
      line.append(name, this.word('Use', () => model.useItem(item.id), 'use'));
      bagList.append(line);
    }
    if (bag.length === 0) bagList.textContent = NO_USABLE_ITEMS; // custom (owner 2026-12-08)
    const rules = this.doc.createElement('div');
    rules.className = 'assist-item-rules';
    s.items.forEach((rule, i) => {
      const shown = this.deps.item(rule.itemIndex);
      const line = this.doc.createElement('div');
      line.className = 'assist-item-row';
      line.dataset.item = String(rule.itemIndex);
      const count = this.deps.count(rule.itemIndex);
      line.classList.toggle('is-missing', count === 0);
      const name = this.doc.createElement('span');
      name.className = 'assist-skill-name';
      name.append(this.picture(shown?.icon ?? null), this.doc.createTextNode(`${shown?.name ?? '?'} ×${count}`));
      const on = this.check('', rule.on, (v) => { rule.on = v; }, model);
      on.setAttribute('aria-label', `Use ${shown?.name ?? 'the item'} by itself`);
      const kind = this.word(RULE_NAMES[rule.rule], () => {
        rule.rule = RULES[(RULES.indexOf(rule.rule) + 1) % RULES.length]!;
        this.changed(model);
      }, 'rule');
      const parts: HTMLElement[] = [on, name, kind];
      if (rule.rule !== 'effect') {
        const below = this.doc.createElement('span');
        below.className = 'assist-value';
        below.textContent = `${rule.below}%`;
        parts.push(this.step('-', 'lower', () => { rule.below = Math.max(BELOW.min, rule.below - BELOW.step); }, model), below,
          this.step('+', 'higher', () => { rule.below = Math.min(BELOW.max, rule.below + BELOW.step); }, model));
      }
      parts.push(this.word('×', () => { s.items.splice(i, 1); this.changed(model); }, 'remove'));
      line.append(...parts);
      rules.append(line);
    });
    const add = this.word('Add rule', () => this.pick({ list: 'item' }), 'add-item');
    add.disabled = s.items.length >= MAX_ASSIST_ITEMS;
    const out: HTMLElement[] = [this.caption('Bag'), bagList, this.caption('Auto use'), rules, add];
    if (this.picking?.list === 'item') {
      const used = new Set(s.items.map((r) => r.itemIndex));
      out.push(this.pickList(bag.filter((b) => !used.has(b.id)), NO_USABLE_ITEMS, (choice) => {
        if (s.items.length < MAX_ASSIST_ITEMS) s.items.push({ itemIndex: choice.id, on: false, rule: 'hp', below: 50 });
      }, model));
    }
    const note = this.doc.createElement('div');
    note.className = 'assist-hint';
    note.textContent = 'Rules are off until ticked. After a use the Assist waits for its result (or 3 s).';
    out.push(note);
    return out;
  }

  private logPage(model: AdvanceAssistModel): HTMLElement[] {
    const notices = this.doc.createElement('div');
    notices.className = 'assist-notices';
    notices.setAttribute('aria-label', 'Notices');
    for (const text of model.notices) {
      const row = this.doc.createElement('div');
      row.textContent = text;
      notices.append(row);
    }
    const clear = this.word('Clear', () => model.clearNotices(), 'clear');
    clear.disabled = model.notices.length === 0;
    return [notices, clear];
  }

  private setupPage(model: AdvanceAssistModel): HTMLElement[] {
    const s = model.settings;
    const follow = this.doc.createElement('div');
    follow.className = 'assist-line';
    const distance = this.doc.createElement('span');
    distance.className = 'assist-value';
    distance.dataset.assist = 'follow-distance';
    distance.textContent = `${s.followDistance} m`;
    follow.append(this.caption('Follow at'),
      this.step('-', 'Follow distance lower', () => { s.followDistance = Math.max(FOLLOW_DISTANCE.min, s.followDistance - FOLLOW_DISTANCE.step); }, model),
      distance,
      this.step('+', 'Follow distance higher', () => { s.followDistance = Math.min(FOLLOW_DISTANCE.max, s.followDistance + FOLLOW_DISTANCE.step); }, model));
    const rebuff = this.doc.createElement('div');
    rebuff.className = 'assist-line';
    rebuff.append(this.caption('Rebuff every'));
    for (const min of REBUFF_MINUTES) {
      const radio = this.check(`${min} min`, s.rebuffMin === min, () => { s.rebuffMin = min; }, model, 'radio');
      radio.dataset.assist = `rebuff-${min}`;
      rebuff.append(radio);
    }
    const slots = this.doc.createElement('div');
    slots.className = 'auto-slot-row assist-slots';
    slots.append(this.caption('Assist Skill'));
    for (const i of [0, 1, 2] as const) {
      const id = s.slots[i];
      slots.append(this.slot(id === 0 ? null : this.deps.skill(id), `Choose Assist Skill ${i + 1}`, () => this.pick({ list: 'slot', slot: i }),
        id === 0 ? undefined : () => { s.slots[i] = 0; this.changed(model); }));
    }
    const out: HTMLElement[] = [follow, rebuff, slots];
    const picking = this.picking;
    if (picking?.list === 'slot') {
      out.push(this.pickList(this.deps.skills(), 'No skills learned.', (choice) => { s.slots[picking.slot] = choice.id; }, model));
    }
    // presets: the name field is the window's own (never rebuilt under the typing)
    const presets = this.doc.createElement('div');
    presets.className = 'assist-presets';
    const save = this.word('Save', () => { if (model.savePreset(this.presetName.value)) this.presetName.value = ''; }, 'preset-save');
    const saveRow = this.doc.createElement('div');
    saveRow.className = 'assist-line';
    saveRow.append(this.caption('Preset'), this.presetName, save);
    presets.append(saveRow);
    for (const preset of s.presets) {
      const line = this.doc.createElement('div');
      line.className = 'assist-preset-row';
      line.dataset.preset = preset.name;
      const name = this.doc.createElement('span');
      name.className = 'assist-skill-name';
      name.textContent = preset.name;
      line.append(name, this.word('Load', () => model.loadPreset(preset.name), 'preset-load'),
        this.word('Delete', () => model.deletePreset(preset.name), 'preset-delete'));
      presets.append(line);
    }
    const hint = this.doc.createElement('div');
    hint.className = 'assist-hint';
    // custom (owner 2026-12-08): Advance Assist 3: the way that works here (drag, or To bar where a finger can't drag)
    hint.textContent = (this.deps.phone() ? 'To put a quick button on the task bar: To bar, then the button, then a slot. '
      : 'Drag a quick button (left) to the task bar. ') + 'Closing this window does not stop your Assist.';
    out.push(presets, hint);
    return out;
  }

  // ---- pieces

  private pick(next: Exclude<Picking, null>): void {
    this.picking = JSON.stringify(this.picking) === JSON.stringify(next) ? null : next;
    this.shown = '';
    this.refresh();
  }

  private changed(model: AdvanceAssistModel): void {
    model.saved();
    this.shown = '';
    this.refresh();
  }

  private pickList(choices: Array<AssistChoice & { tip?: string }>, empty: string, choose: (choice: AssistChoice) => void,
    model: AdvanceAssistModel): HTMLElement {
    const list = this.doc.createElement('div');
    list.className = 'auto-pick-list';
    for (const choice of choices) {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.className = 'auto-pick';
      if (choice.tip !== undefined) button.title = choice.tip;
      button.append(this.picture(choice.icon), this.doc.createTextNode(choice.count === undefined ? choice.name : `${choice.name} ×${choice.count}`));
      button.addEventListener('click', () => { choose(choice); this.picking = null; this.changed(model); });
      list.append(button);
    }
    if (choices.length === 0) { list.textContent = empty; list.dataset.empty = ''; }
    return list;
  }

  private slot(shown: AssistChoice | null, label: string, press: () => void, clear?: () => void): HTMLElement {
    const cell = this.doc.createElement('span');
    cell.className = 'auto-slot-cell';
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'auto-slot';
    button.setAttribute('aria-label', label);
    button.title = shown?.name ?? 'Choose';
    button.append(this.picture(shown?.icon ?? null));
    button.addEventListener('click', press);
    cell.append(button);
    if (clear !== undefined) {
      const x = this.word('×', clear, 'clear-slot');
      x.classList.add('auto-slot-clear');
      x.setAttribute('aria-label', `Clear ${label.replace(/^Choose /, '')}`);
      cell.append(x);
    }
    return cell;
  }

  private caption(text: string): HTMLElement {
    const span = this.doc.createElement('span');
    span.className = 'auto-farm-caption';
    span.textContent = text;
    return span;
  }

  private label(text: string, input: HTMLInputElement): HTMLElement {
    const label = this.doc.createElement('label');
    label.className = 'assist-field';
    const span = this.doc.createElement('span');
    span.textContent = text;
    label.append(span, input);
    return label;
  }

  private field(type: 'text' | 'password', label: string, name: string): HTMLInputElement {
    const input = this.doc.createElement('input');
    input.type = type;
    input.className = 'assist-edit';
    input.maxLength = 32;
    input.autocomplete = type === 'password' ? 'new-password' : 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', label);
    input.dataset.assist = name;
    return input;
  }

  private step(label: string, name: string, change: () => void, model: AdvanceAssistModel): HTMLButtonElement {
    const button = this.word(label, () => { change(); this.changed(model); }, label === '-' ? 'lower' : 'higher');
    button.setAttribute('aria-label', name);
    return button;
  }

  private word(label: string, press: () => void, name: string): HTMLButtonElement {
    const button = textButton(this.doc, label, press, name, 'assist');
    button.classList.add('auto-word');
    return button;
  }

  /** A V15 check box or radio (ButtCheck.bmp / ButtRadio.bmp), as Auto Play's; a press saves the settings. */
  private check(label: string, checked: boolean, change: (on: boolean) => void, model: AdvanceAssistModel,
    kind: 'checkbox' | 'radio' = 'checkbox'): HTMLButtonElement {
    const button = this.box(label, kind);
    this.drawToggle(button, checked);
    button.addEventListener('click', () => { change(!checked); this.changed(model); });
    return button;
  }

  /** A check box of the window's own state (Remember password), not of the settings. */
  private ownCheck(label: string, get: () => boolean, set: (on: boolean) => void, name: string): HTMLButtonElement {
    const button = this.box(label, 'checkbox');
    button.dataset.assist = name;
    this.drawToggle(button, get());
    button.addEventListener('click', () => { set(!get()); this.drawToggle(button, get()); });
    return button;
  }

  private box(label: string, kind: 'checkbox' | 'radio'): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'auto-check';
    button.setAttribute('role', kind);
    button.addEventListener('mousedown', (event) => event.preventDefault());
    const box = this.doc.createElement('span');
    box.className = 'auto-v15-check';
    box.style.backgroundImage = themeUrl(this.art, kind === 'radio' ? 'ButtRadio.bmp' : 'ButtCheck.bmp');
    button.append(box);
    if (label !== '') {
      const text = this.doc.createElement('span');
      text.className = 'auto-check-label';
      text.textContent = label;
      button.append(text);
    }
    return button;
  }

  private drawToggle(button: HTMLButtonElement, checked: boolean): void {
    button.setAttribute('aria-checked', String(checked));
    const box = button.querySelector<HTMLElement>('.auto-v15-check');
    if (box !== null) box.dataset.frame = String(radioFrame({ checked, disabled: false, highlighted: false, pressed: false }));
  }

  private picture(url: string | null): HTMLElement {
    const icon = this.doc.createElement('span');
    icon.className = 'auto-icon';
    if (url !== null) icon.style.backgroundImage = `url(${JSON.stringify(url)})`;
    return icon;
  }
}
