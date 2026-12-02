// custom (owner 2026-12-02): the Advance Assist window (docs/superpowers/specs/2026-12-02-advance-assist-design.md,
// section 8), from Start -> Extras. No window of Neuz's: Auto Play's look (WindowFrame, Neuz's tab strip, the silver word
// buttons and V15 check boxes). Three pages:
//   log in    the support account and its password (the field is emptied at once; the password is never kept)
//   pick      two or more Assist / Ringmaster characters on that account
//   control   Status (the Assist, the pair, Summon with its countdown, Join My Party, Log out, the notices and Clear),
//             Heal (main / party / self below %, two heal skills, Resurrect, Resurrect the party),
//             Skills (Setup 1-3: the skills in priority order, each on or off, on Main, Party or Self),
//             Potions (the Assist's HP and MP items, each below its own %).

import type { CharacterSummary } from '@flyffweb/protocol';
import { themeUrl } from '../art';
import type { UiArt } from '../art';
import { WindowFrame } from '../frame';
import { TabPages } from '../guildCombat/tabs';
import { textButton } from '../numpad';
import { radioFrame } from '../radio';
import { BELOW } from '../../autoplay/settings';
import type { AssistPair } from '../../assist/advanceAssist';
import type { AssistStatus } from '../../assist/assistSession';
import { MAX_ASSIST_HEALS, MAX_ASSIST_SKILLS, activeSkills } from '../../assist/assistSettings';
import type { AssistSettings, AssistTarget } from '../../assist/assistSettings';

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
  readonly driver: { readonly state: 'working' | 'standBy' | 'idle' };
  rememberedAccount(): string;
  login(account: string, password: string): void;
  pick(playerId: number): void;
  logout(): void;
  summon(): void;
  joinParty(): void;
  clearNotices(): void;
  cooldownLeft(now?: number): number;
  saved(): void;
}

export interface AssistChoice {
  id: number;
  name: string;
  icon: string | null;
  count?: number;
}

/** What the window reads of the game. */
export interface AdvanceAssistWindowDeps {
  model(): AdvanceAssistModel | undefined;
  jobName(job: number): string;
  /** The Assist's learned skills a row may take (no attack, no Blinkpool), and one by id. */
  skillChoices(): AssistChoice[];
  skill(id: number): AssistChoice | null;
  /** The Assist's bag: its potions, refreshers and food; an item by index; how many it holds. */
  potionChoices(): AssistChoice[];
  item(index: number): AssistChoice | null;
  count(index: number): number;
  /** Where the Assist is: "With you", "Far away", "Left behind", or ''. */
  place(): string;
  /** The Assist is in the main's party. */
  inParty(): boolean;
}

export const NO_ASSIST_LINE = 'Only an Assist or a Ringmaster character can assist you.';
const TABS = ['Status', 'Heal', 'Skills', 'Potions'] as const;
const TARGETS: readonly AssistTarget[] = ['main', 'party', 'self'];
const TARGET_NAMES: Readonly<Record<AssistTarget, string>> = { main: 'Main', party: 'Party', self: 'Self' };
const WIDTH = 380;
const HEIGHT = 330;

/** "9:59", "0:05": the cooldown left. */
export function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

type Page = 'login' | 'pick' | 'control';
type Picking = { list: 'heal'; slot: number } | { list: 'skill' } | { list: 'pot'; row: 'hp' | 'mp' } | null;

export class AdvanceAssistWindow {
  readonly frame: WindowFrame;
  private readonly tabs: TabPages;
  private readonly loginPage: HTMLElement;
  private readonly pickPage: HTMLElement;
  private readonly account: HTMLInputElement;
  private readonly password: HTMLInputElement;
  private readonly loginButton: HTMLButtonElement;
  private readonly loginState: HTMLElement;
  private page: Page | null = null;
  private picking: Picking = null;
  private shown = '';

  constructor(private readonly art: UiArt, private readonly deps: AdvanceAssistWindowDeps, private readonly doc: Document = document) {
    this.frame = new WindowFrame('Advance Assist', art, { width: WIDTH, height: HEIGHT, mobileScale: 1, fitWhole: true }, doc);
    this.frame.element.classList.add('hud-advance-assist');
    this.frame.overBag = true;
    this.frame.rememberAs = 'APP_ADVANCE_ASSIST';

    // the log-in page, built once: a redraw never takes what the player is typing
    this.loginPage = doc.createElement('form');
    this.loginPage.className = 'assist-login';
    this.loginPage.setAttribute('autocomplete', 'off');
    this.account = this.field('text', 'Support account', 'account');
    this.password = this.field('password', 'Password', 'password');
    this.loginButton = this.word('Log in', () => this.submit(), 'login');
    this.loginButton.type = 'submit';
    this.loginState = doc.createElement('div');
    this.loginState.className = 'assist-line assist-login-state';
    const hint = doc.createElement('div');
    hint.className = 'assist-hint';
    hint.textContent = NO_ASSIST_LINE;
    this.loginPage.append(this.label('Support account', this.account), this.label('Password', this.password), this.loginButton,
      this.loginState, hint);
    this.loginPage.addEventListener('submit', (event) => { event.preventDefault(); this.submit(); });

    this.pickPage = doc.createElement('div');
    this.pickPage.className = 'assist-pick-page';

    this.tabs = new TabPages(doc, art, TABS, WIDTH - 8, () => { this.picking = null; this.shown = ''; this.refresh(); });
    const holder = doc.createElement('div');
    holder.className = 'auto-play-tabs assist-tabs';
    holder.append(this.tabs.element);
    this.frame.body.append(this.loginPage, this.pickPage, holder);
    this.frame.onClose = () => { this.picking = null; this.shown = ''; this.password.value = ''; };
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  open(): void {
    if (!this.frame.isOpen) this.frame.open('center');
    this.page = null;
    this.shown = '';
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
      this.loginPage.hidden = page !== 'login';
      this.pickPage.hidden = page !== 'pick';
      (this.tabs.element.parentElement as HTMLElement).hidden = page !== 'control';
      if (page === 'control') this.tabs.select(this.tabs.selected < 0 ? 0 : this.tabs.selected);
    }
    if (page === 'login') { this.refreshLogin(model); return; }
    if (page === 'pick') { this.refreshPick(model); return; }
    this.refreshControl(model);
  }

  dispose(): void {
    this.password.value = '';
    this.frame.close();
    this.frame.element.remove();
  }

  private submit(): void {
    const model = this.deps.model();
    const account = this.account.value, password = this.password.value;
    this.password.value = ''; // never kept by the window
    if (model === undefined || model.status === 'connecting') return;
    model.login(account, password);
    this.refresh();
  }

  private refreshLogin(model: AdvanceAssistModel): void {
    const connecting = model.status === 'connecting';
    this.loginButton.disabled = connecting;
    this.loginState.textContent = connecting ? 'Logging in...' : model.statusText;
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

  private refreshControl(model: AdvanceAssistModel): void {
    const tab = this.tabs.selected;
    const page = this.tabs.pages[tab];
    if (page === undefined) return;
    const now = performance.now();
    const left = model.cooldownLeft(now);
    const extra = tab === 0 ? [left, this.deps.place(), this.deps.inParty()]
      : tab === 3 ? [this.deps.count(model.settings.pots.hp.itemIndex), this.deps.count(model.settings.pots.mp.itemIndex)] : [];
    const key = JSON.stringify([tab, model.version, this.picking, extra]);
    if (key === this.shown) return;
    this.shown = key;
    const content = tab === 0 ? this.statusPage(model, left) : tab === 1 ? this.healPage(model) : tab === 2 ? this.skillsPage(model)
      : this.potionsPage(model);
    page.replaceChildren(...content);
  }

  private statusPage(model: AdvanceAssistModel, left: number): HTMLElement[] {
    const c = model.session.character, pair = model.pair;
    const lines: Array<[string, string]> = [
      ['Assist', c === undefined ? '-' : `${c.name} (${this.deps.jobName(c.job)} Lv ${c.level})`],
      ['Connection', model.status === 'reconnecting' ? 'Reconnecting...' : 'Connected'],
      ['Pair', pair?.state === 2 ? 'Paired' : pair?.state === 1 ? 'Waiting...' : 'Not paired'],
      ['Party', this.deps.inParty() ? 'In your party' : 'Not in your party'],
      ['Place', this.deps.place() || '-'],
      ['Work', model.driver.state === 'working' ? 'Working' : model.driver.state === 'standBy' ? 'Stands by (weekly hours used up)' : 'Idle'],
    ];
    const out: HTMLElement[] = lines.map(([caption, value]) => this.line(caption, value));
    const summon = this.word(left > 0 ? `Summon (${countdown(left)})` : 'Summon Assist', () => model.summon(), 'summon');
    summon.disabled = left > 0 || pair?.state !== 2 || model.status !== 'connected';
    const join = this.word('Join My Party', () => model.joinParty(), 'join');
    join.disabled = model.status !== 'connected' || this.deps.inParty();
    const buttons = this.doc.createElement('div');
    buttons.className = 'assist-buttons';
    buttons.append(summon, join, this.word('Log out', () => model.logout(), 'logout'));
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
    out.push(buttons, notices, clear);
    return out;
  }

  private healPage(model: AdvanceAssistModel): HTMLElement[] {
    const heal = model.settings.heal;
    const percent = (caption: string, get: () => number, set: (v: number) => void, name: string): HTMLElement => {
      const row = this.line(caption, '');
      const value = row.querySelector<HTMLElement>('.assist-value')!;
      value.textContent = `below ${get()}%`;
      row.append(
        this.step('-', `${name} lower`, () => set(Math.max(BELOW.min, get() - BELOW.step)), model),
        this.step('+', `${name} higher`, () => set(Math.min(BELOW.max, get() + BELOW.step)), model));
      return row;
    };
    const slots = this.doc.createElement('div');
    slots.className = 'auto-slot-row assist-heal-skills';
    slots.append(this.caption('Heal skills'));
    for (let i = 0; i < MAX_ASSIST_HEALS; i++) {
      const id = heal.skills[i];
      slots.append(this.slot(id === undefined ? null : this.deps.skill(id), `Choose heal skill ${i + 1}`, i > heal.skills.length,
        () => this.pick({ list: 'heal', slot: i }), id === undefined ? undefined : () => { heal.skills.splice(i, 1); this.changed(model); }));
    }
    const out = [
      percent('Main', () => heal.mainBelow, (v) => { heal.mainBelow = v; }, 'Main'),
      percent('Party', () => heal.partyBelow, (v) => { heal.partyBelow = v; }, 'Party'),
      percent('Self', () => heal.selfBelow, (v) => { heal.selfBelow = v; }, 'Self'),
      slots,
      this.check('Resurrect the main', heal.resurrect, (on) => { heal.resurrect = on; }, model),
      this.check('Resurrect the party', heal.resurrectParty, (on) => { heal.resurrectParty = on; }, model),
    ];
    const picking = this.picking;
    if (picking?.list === 'heal') {
      out.push(this.pickList(this.deps.skillChoices(), 'No skills learned.', (choice) => {
        if (!heal.skills.includes(choice.id)) heal.skills[picking.slot] = choice.id;
        heal.skills = heal.skills.filter((id) => id !== undefined).slice(0, MAX_ASSIST_HEALS);
      }, model));
    }
    return out;
  }

  private skillsPage(model: AdvanceAssistModel): HTMLElement[] {
    const s = model.settings;
    const setups = this.doc.createElement('div');
    setups.className = 'assist-setups';
    for (const i of [0, 1, 2] as const) setups.append(this.check(`Setup ${i + 1}`, s.setup === i, () => { s.setup = i; }, model, 'radio'));
    const rows = activeSkills(s);
    const list = this.doc.createElement('div');
    list.className = 'assist-skill-rows';
    rows.forEach((row, i) => {
      const line = this.doc.createElement('div');
      line.className = 'assist-skill-row';
      line.dataset.skill = String(row.skill);
      const shown = this.deps.skill(row.skill);
      const name = this.doc.createElement('span');
      name.className = 'assist-skill-name';
      name.append(this.picture(shown?.icon ?? null), this.doc.createTextNode(shown?.name ?? '?'));
      if (shown === null) line.classList.add('is-missing');
      const on = this.check('', row.on, (value) => { row.on = value; }, model);
      on.setAttribute('aria-label', `Use ${shown?.name ?? 'skill'}`);
      const target = this.word(TARGET_NAMES[row.target], () => {
        row.target = TARGETS[(TARGETS.indexOf(row.target) + 1) % TARGETS.length]!;
        this.changed(model);
      }, 'target');
      target.setAttribute('aria-label', `${shown?.name ?? 'skill'} on`);
      const up = this.word('↑', () => { rows.splice(i - 1, 0, ...rows.splice(i, 1)); this.changed(model); }, 'up');
      up.disabled = i === 0;
      const down = this.word('↓', () => { rows.splice(i + 1, 0, ...rows.splice(i, 1)); this.changed(model); }, 'down');
      down.disabled = i === rows.length - 1;
      const remove = this.word('×', () => { rows.splice(i, 1); this.changed(model); }, 'remove');
      line.append(name, on, target, up, down, remove);
      list.append(line);
    });
    if (rows.length === 0) list.textContent = 'No skills yet: add the buffs to keep up, first one first.';
    const add = this.word('Add skill', () => this.pick({ list: 'skill' }), 'add');
    add.disabled = rows.length >= MAX_ASSIST_SKILLS;
    const out: HTMLElement[] = [setups, list, add];
    if (this.picking?.list === 'skill') {
      const used = new Set(rows.map((r) => r.skill));
      out.push(this.pickList(this.deps.skillChoices().filter((c) => !used.has(c.id)), 'No other skills learned.', (choice) => {
        if (rows.length < MAX_ASSIST_SKILLS) rows.push({ skill: choice.id, on: true, target: 'main' });
      }, model));
    }
    return out;
  }

  private potionsPage(model: AdvanceAssistModel): HTMLElement[] {
    const out: HTMLElement[] = (['hp', 'mp'] as const).map((row) => {
      const set = model.settings.pots[row], name = row === 'hp' ? 'HP' : 'MP';
      const line = this.doc.createElement('div');
      line.className = 'auto-pot-row';
      line.dataset.row = row;
      const label = this.doc.createElement('span');
      label.className = 'auto-pot-name';
      label.textContent = name;
      const count = this.deps.count(set.itemIndex);
      line.classList.toggle('is-missing', set.itemIndex > 0 && count === 0);
      const amount = this.doc.createElement('span');
      amount.className = 'auto-pot-count';
      amount.textContent = set.itemIndex > 0 ? `×${count}` : '';
      const below = this.doc.createElement('span');
      below.className = 'auto-pot-below';
      below.textContent = `${set.below}%`;
      const on = this.check('', set.on, (value) => { set.on = value; }, model);
      on.setAttribute('aria-label', `Use the ${name} item`);
      const clear = this.word('×', () => { set.itemIndex = 0; this.changed(model); }, 'clear');
      clear.setAttribute('aria-label', `Clear the ${name} item`);
      clear.disabled = set.itemIndex <= 0;
      line.append(label,
        this.slot(set.itemIndex > 0 ? this.deps.item(set.itemIndex) : null, `Choose the ${name} item`, false, () => this.pick({ list: 'pot', row })),
        amount, this.step('-', `${name} lower`, () => { set.below = Math.max(BELOW.min, set.below - BELOW.step); }, model), below,
        this.step('+', `${name} higher`, () => { set.below = Math.min(BELOW.max, set.below + BELOW.step); }, model), on, clear);
      return line;
    });
    const picking = this.picking;
    if (picking?.list === 'pot') {
      out.push(this.pickList(this.deps.potionChoices(), 'No potions or food in the Assist\'s bag.', (choice) => {
        model.settings.pots[picking.row].itemIndex = choice.id;
      }, model));
    }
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

  private pickList(choices: AssistChoice[], empty: string, choose: (choice: AssistChoice) => void, model: AdvanceAssistModel): HTMLElement {
    const list = this.doc.createElement('div');
    list.className = 'auto-pick-list';
    for (const choice of choices) {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.className = 'auto-pick';
      button.append(this.picture(choice.icon), this.doc.createTextNode(choice.count === undefined ? choice.name : `${choice.name} ×${choice.count}`));
      button.addEventListener('click', () => { choose(choice); this.picking = null; this.changed(model); });
      list.append(button);
    }
    if (choices.length === 0) { list.textContent = empty; list.dataset.empty = ''; }
    return list;
  }

  private slot(shown: AssistChoice | null, label: string, disabled: boolean, press: () => void, clear?: () => void): HTMLElement {
    const cell = this.doc.createElement('span');
    cell.className = 'auto-slot-cell';
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'auto-slot';
    button.setAttribute('aria-label', label);
    button.disabled = disabled;
    button.title = shown?.name ?? 'Choose';
    button.append(this.picture(shown?.icon ?? null));
    button.addEventListener('click', press);
    cell.append(button);
    if (clear !== undefined) {
      const x = this.word('×', clear, 'clear');
      x.classList.add('auto-slot-clear');
      x.setAttribute('aria-label', `Clear ${label.replace(/^Choose /, '')}`);
      cell.append(x);
    }
    return cell;
  }

  private line(caption: string, value: string): HTMLElement {
    const row = this.doc.createElement('div');
    row.className = 'assist-line';
    const v = this.doc.createElement('span');
    v.className = 'assist-value';
    v.textContent = value;
    row.append(this.caption(caption), v);
    return row;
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
    input.maxLength = 32;
    input.autocomplete = 'off';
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

  /** A V15 check box or radio (ButtCheck.bmp / ButtRadio.bmp), as Auto Play's. */
  private check(label: string, checked: boolean, change: (on: boolean) => void, model: AdvanceAssistModel,
    kind: 'checkbox' | 'radio' = 'checkbox'): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = 'auto-check';
    button.setAttribute('role', kind);
    button.setAttribute('aria-checked', String(checked));
    button.addEventListener('mousedown', (event) => event.preventDefault());
    const box = this.doc.createElement('span');
    box.className = 'auto-v15-check';
    box.style.backgroundImage = themeUrl(this.art, kind === 'radio' ? 'ButtRadio.bmp' : 'ButtCheck.bmp');
    box.dataset.frame = String(radioFrame({ checked, disabled: false, highlighted: false, pressed: false }));
    button.append(box);
    if (label !== '') {
      const text = this.doc.createElement('span');
      text.className = 'auto-check-label';
      text.textContent = label;
      button.append(text);
    }
    button.addEventListener('click', () => { change(!checked); this.changed(model); });
    return button;
  }

  private picture(url: string | null): HTMLElement {
    const icon = this.doc.createElement('span');
    icon.className = 'auto-icon';
    if (url !== null) icon.style.backgroundImage = `url(${JSON.stringify(url)})`;
    return icon;
  }
}
