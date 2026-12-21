// custom (owner 2026-11-15): the Auto Play window, with no counterpart in Neuz (V15 has no bot, auto pots or auto
// skills): three tabs, Farm, Potions and Skills (docs/superpowers/specs/2026-11-15-auto-play-design.md, 6.11), in the
// look of the HUD's other windows: the frame of WindowFrame and the tab strip under the pages of Neuz's CWndTabCtrl
// (hud/guildCombat/tabs.ts). Slots are filled as the phone's Action Slot window fills its own: a tap on the slot opens a
// list to pick from, so desktop and phone work the same way. Numbers move with [-] and [+], so no keyboard is needed.
// custom (owner 2026-11-16): the farm bot's looting skips what the Pet Filter leaves behind (hud/petFilterWindow.ts, U).
// 2026-11-20 (owner, "stop and start should be inside the autoplay window"): Start / Stop is one bar under the tab strip,
// on every tab (`refreshRun`); the AUTO button opens this window and starts nothing (autoButton.ts).
// 2026-12-14 (owner, "make autoplay window bigger so slots are more seen, make it more responsive to mobile so it does not
// cramp up"): a bigger window and slots; on a phone it fills the room, its lines in two columns (`autoPlayWindowSize`).
// 2026-12-15 (owner, "so much empty spaces, use space better to make it prettier"): every tab in cards that fill the page,
// the skills' names under their slots, the pick list opening over the page.

import { themeUrl } from '../art';
import type { UiArt } from '../art';
import { radioFrame } from '../radio';
import { WindowFrame, layoutBottomOf } from '../frame';
import { PHONE_QUERY, chosenPhoneWindowScale } from '../phoneWindows';
import { TabPages } from '../guildCombat/tabs';
import { textButton } from '../numpad';
import { formatDuration } from '../duration';
import { usageLeftMin } from '../../autoplay/usageLimit';
import {
  BELOW, GAUGE_ROWS, MAX_BUFFS, MAX_HEALS, MAX_PARTNER_BUFFS, MAX_READY, PENYA_AT, RADIUS, STOP_AFTER,
} from '../../autoplay/settings';
import type { AutoPlaySettings, GaugeRow } from '../../autoplay/settings';

/** An item a slot can take: its prop index, name, picture (a URL, or null) and how many the bag holds. */
export interface AutoPlayItemChoice {
  itemIndex: number;
  name: string;
  icon: string | null;
  count: number;
}

/** A learned skill a slot can take: its skill slot (`m_aJobSkill`), name and picture. */
export interface AutoPlaySkillChoice {
  skillIndex: number;
  name: string;
  icon: string | null;
  /** 2026-12-15: a buff (the Support tab's list; not set: taken as one), and on whom it can be kept. */
  buff?: boolean;
  sides?: { me: boolean; partner: boolean };
}

/** What the window reads of the game. */
export interface AutoPlayWindowDeps {
  /** The bag's potions, refreshers, drinks, food and pills, one entry per item index. */
  potionChoices(): AutoPlayItemChoice[];
  /** An item's name and picture by its index (a row's item may no longer be in the bag). */
  item(itemIndex: number): { name: string; icon: string | null } | null;
  /** How many of the item the bag holds. */
  count(itemIndex: number): number;
  /** Whether the farm bot may run here (the world, a duel). */
  farmAllowed(): boolean;
  /** The rules' clock (ms), for the counts' time. */
  now(): number;
  /** The player's learned skills, in skill slot order. */
  skillChoices(): AutoPlaySkillChoice[];
  /** A skill slot's name and picture, or null when the character has no skill there now. */
  skill(skillIndex: number): AutoPlaySkillChoice | null;
  /** The bag's buff items (not worn, with an effect that is not a heal), one entry per item index. */
  buffItemChoices(): AutoPlayItemChoice[];
  /** Opens the battery saver screen (M4). */
  showSaver?(): void;
  /** 2026-11-17 (owner): the monster kinds inside the radius now (around the start point while farming), nearest first. */
  monstersNear?(): Array<{ index: number; name: string; level: number; count: number }>;
  /** A monster kind's name, for a chosen kind no longer near. */
  monsterName?(index: number): string;
  /** 2026-11-17 (owner): the player targeted now (Support mode's partner), or null. */
  targetPlayer?(): { playerId: number; name: string } | null;
  /** 2026-11-17 (owner): the weekly hours the web service counted, or null while unknown. */
  usage?(): { usedMin: number; limitMin: number | null; resetsAt: string; bonusMin?: number } | null;
  /** 2026-12-21: asks the server for the count again (the window is open: a capsule may have been used). */
  refreshUsage?(): void;
  /** 2026-12-16: the Penya -> Perin uses left today: a count, null for no limit, undefined while not known. */
  perinUsesLeft?(): number | null | undefined;
}

/** What the window edits and shows: Auto Play's settings (kept after each change) and the farm bot. */
export interface AutoPlayWindowPlay {
  settings: AutoPlaySettings;
  saved(): void;
  readonly farm: 'off' | 'running' | 'stopped';
  readonly phase: string;
  readonly lastStop: string | null;
  readonly bagIsFull: boolean;
  readonly stats: { lines(now: number): string[] };
  start(): boolean;
  stop(reason: string): void;
  /** 2026-11-17: Support mode, and which mode runs. */
  startSupport?(): boolean;
  readonly mode?: 'farm' | 'support';
}

export type AutoPlayTab = 'farm' | 'potions' | 'skills' | 'support';
/** Minutes as hours, never days ('26h', '1h30m', '45m', '0h'): the weekly allowance is counted in hours. */
function hoursText(minutes: number): string {
  const total = Math.max(0, Math.floor(minutes)), h = Math.floor(total / 60), m = total % 60;
  if (h === 0) return m === 0 ? '0h' : `${m}m`;
  return m === 0 ? `${h}h` : `${h}h${m}m`;
}
/** How often the open window asks for the weekly count again (ms). */
const USAGE_POLL_MS = 30_000;
const TABS: readonly AutoPlayTab[] = ['farm', 'potions', 'skills', 'support'];
const TAB_LABELS = ['Farm', 'Potions', 'Skills', 'Support'];
/** The slot rows: the Skills tab's ready skills and buffs, and (2026-11-17) the Support tab's heals. */
type SlotList = 'ready' | 'buffs' | 'heals';
type SlotEntry = { kind: 'skill' | 'item'; index: number };
const ROW_NAMES: Record<GaugeRow, string> = { hp: 'HP', mp: 'MP', fp: 'FP' };

/** The desktop's size (2026-12-15: 620 x 410, two columns as a phone on its side; was 360 x 290). */
const WIDTH = 620;
const HEIGHT = 410;
/** A phone shows it this big at most, with this much of the room left round it (8 px a side, and one for rounding). */
const PHONE_SHOWN = { width: 620, height: 440, spare: 17 };
/** From this width the tabs' cards stand side by side. */
const WIDE = 600;

/**
 * 2026-12-14 (owner): the window's size. On a phone, as much of `room` (the HUD's layer less the task bar) as it may
 * show, laid out at that divided by the Window Size's `scale`, so that the phone's one rule (phoneWindows.ts) shows it
 * whole with its words at the other windows' size; `wide` for two columns.
 */
export function autoPlayWindowSize(phone: boolean, room: { width: number; height: number }, scale: number): { width: number; height: number; wide: boolean } {
  if (!phone || room.width <= 0 || room.height <= 0) return { width: WIDTH, height: HEIGHT, wide: true };
  const width = Math.floor(Math.min(room.width - PHONE_SHOWN.spare, PHONE_SHOWN.width) / scale);
  const height = Math.floor(Math.min(room.height - PHONE_SHOWN.spare, PHONE_SHOWN.height) / scale);
  return { width, height, wide: width >= WIDE };
}

export class AutoPlayWindow {
  readonly frame: WindowFrame;
  private readonly tabs: TabPages;
  /** The potion row whose pick list is open. */
  private picking: GaugeRow | null = null;
  /** The Skills tab's slot whose pick list is open. */
  private pickingSkill: { list: SlotList; slot: number } | null = null;
  /** 2026-12-07: a slot was just pressed: its pick list is scrolled into sight at the next draw (`revealPickList`). */
  private revealPick = false;
  /** The Support tab's partner line says this after "Use target" with nobody targeted. */
  private partnerNote = '';
  /** The Farm tab's list of monster kinds is open. */
  private choosingKinds = false;
  /** What was drawn, as a string, to draw only what changed. */
  private shown = '';
  /** When the weekly count was last asked for while the window was open (ms). */
  private usagePolledAt = 0;
  /**
   * 2026-11-20 (owner, "stop and start should be inside the autoplay window"): the bar under the tabs, on every tab: Start
   * (Stop while Auto Play runs), Battery saver while the farm bot runs, and what Auto Play is doing.
   */
  private readonly run: HTMLElement;
  /** What the bar shows, as a string, to draw only what changed. */
  private runShown = '';

  constructor(private readonly art: UiArt, private readonly play: AutoPlayWindowPlay, private readonly deps: AutoPlayWindowDeps,
    private readonly doc: Document = document) {
    this.frame = new WindowFrame('Auto Play', art, { width: WIDTH, height: HEIGHT, mobileScale: 1, fitWhole: true }, doc);
    this.frame.element.classList.add('hud-auto-play');
    // 2026-11-16 (owner): above the phone's open bag (`overBag`)
    this.frame.overBag = true;
    // (merge with the consistency scan) the strip on Neuz's WndTabTile pictures, at the body's width inside its 4 px padding
    this.tabs = new TabPages(doc, art, TAB_LABELS, WIDTH - 8, () => { this.shown = ''; this.refresh(); });
    const holder = doc.createElement('div');
    holder.className = 'auto-play-tabs';
    holder.append(this.tabs.element);
    this.run = doc.createElement('div');
    this.run.className = 'auto-play-run';
    this.frame.body.append(holder, this.run);
    this.frame.onClose = () => {
      this.picking = null; this.pickingSkill = null; this.choosingKinds = false; this.shown = ''; this.runShown = '';
    };
    doc.defaultView?.addEventListener('resize', this.onScreen);
  }

  /** 2026-12-14: the screen changed (a phone turned): an open window sized and put again. */
  private readonly onScreen = (): void => {
    if (!this.frame.isOpen) return;
    this.fitSize();
    this.frame.refit();
  };

  /** 2026-12-14: the window at the screen's size for it (`autoPlayWindowSize`). */
  private fitSize(): void {
    const layer = this.frame.element.parentElement;
    const room = layer === null ? { width: 0, height: 0 }
      : { width: layer.clientWidth, height: layer.clientHeight - layoutBottomOf(layer) };
    const phone = this.doc.defaultView?.matchMedia?.(PHONE_QUERY).matches === true;
    const size = autoPlayWindowSize(phone, room, chosenPhoneWindowScale());
    this.frame.element.classList.toggle('is-wide', size.wide);
    this.frame.setSize(size.width, size.height);
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** Opens it centred on `tab`. */
  open(tab: AutoPlayTab = 'farm'): void {
    if (!this.frame.isOpen) {
      this.usagePolledAt = 0; // 2026-12-21: asks for the weekly count at once
      this.fitSize();
      this.frame.open('center');
    }
    this.showTab(tab);
  }

  toggle(): void {
    if (this.frame.isOpen) this.frame.close();
    else this.open();
  }

  showTab(tab: AutoPlayTab): void {
    this.tabs.select(TABS.indexOf(tab));
  }

  enableTab(tab: AutoPlayTab, on: boolean): void {
    const button = this.tabs.element.querySelectorAll<HTMLButtonElement>('[role="tab"]')[TABS.indexOf(tab)];
    if (button) button.disabled = !on;
  }

  /** Draws the shown tab as things are now (each frame while it is open; only a change is drawn). */
  refresh(): void {
    if (!this.frame.isOpen) return;
    const nowMs = Date.now();
    if (nowMs - this.usagePolledAt > USAGE_POLL_MS) { this.usagePolledAt = nowMs; this.deps.refreshUsage?.(); }
    const tab = TABS[this.tabs.selected];
    this.refreshRun(tab === 'support');
    if (tab === 'farm') { this.refreshFarm(); return; }
    if (tab === 'skills') { this.refreshSkills(); return; }
    if (tab === 'support') { this.refreshSupport(); return; }
    if (tab !== 'potions') return;
    const choices = this.picking === null ? [] : this.deps.potionChoices();
    const counts = GAUGE_ROWS.map((row) => this.deps.count(this.play.settings.pots.rows[row].itemIndex));
    const key = JSON.stringify([tab, this.play.settings.pots, this.picking, choices, counts]);
    if (key === this.shown) return;
    this.shown = key;
    this.tabs.pages[TABS.indexOf('potions')]!.replaceChildren(...this.potionsPage(choices, counts));
  }

  dispose(): void {
    this.doc.defaultView?.removeEventListener('resize', this.onScreen);
    this.frame.close();
    this.frame.element.remove();
  }

  /**
   * 2026-11-20: the Start / Stop bar. Start runs the farm bot, or on the Support tab Support mode; while either runs the
   * button is Stop (it stops what runs, "you took control"). Start is greyed where it may not start: the week's hours used
   * up (the line says "Weekly limit reached."), farming not allowed here, Support with no partner.
   */
  private refreshRun(supportTab: boolean): void {
    const play = this.play, running = play.farm === 'running', mode = play.mode ?? 'farm';
    const allowed = supportTab || this.deps.farmAllowed();
    const outOfHours = this.outOfHours(), partner = play.settings.support.partnerPlayerId !== 0;
    const saver = running && mode === 'farm' && this.deps.showSaver !== undefined;
    const key = JSON.stringify([supportTab, play.farm, mode, play.phase, play.lastStop, play.bagIsFull, allowed, outOfHours, partner, saver]);
    if (key === this.runShown) return;
    this.runShown = key;
    const go = this.word(running ? 'Stop' : 'Start', () => {
      if (play.farm === 'running') play.stop('you took control');
      else if (supportTab) play.startSupport?.();
      else play.start();
      this.shown = '';
      this.runShown = '';
      this.refresh();
    }, 'go');
    go.classList.add('auto-run-go');
    go.disabled = !running && (outOfHours || (supportTab ? !partner : !allowed));
    const buttons: HTMLElement[] = [go];
    if (saver) buttons.push(this.word('Battery saver', () => this.deps.showSaver?.(), 'saver'));
    const state = this.doc.createElement('div');
    state.className = 'auto-farm-state';
    state.textContent = running ? `Running: ${play.phase}${mode === 'farm' && play.bagIsFull ? ' (bag full)' : ''}`
      : outOfHours ? 'Weekly limit reached.'
        : play.farm === 'stopped' ? `Stopped: ${play.lastStop ?? ''}`
          : supportTab ? (partner ? 'Off' : 'No partner.') : allowed ? 'Off' : 'Not allowed here.';
    this.run.dataset.state = play.farm;
    this.run.replaceChildren(...buttons, state);
  }

  private refreshSkills(): void {
    const skills = this.play.settings.skills, picking = this.pickingSkill;
    const named = [...skills.ready.map((i) => this.deps.skill(i)), ...skills.buffs.map((e) => (e.kind === 'skill' ? this.deps.skill(e.index) : this.deps.item(e.index)))];
    const counts = skills.buffs.map((e) => (e.kind === 'item' ? this.deps.count(e.index) : 0));
    const choices = picking === null ? null : [this.deps.skillChoices(), picking.list === 'buffs' ? this.deps.buffItemChoices() : []];
    const key = JSON.stringify(['skills', skills, picking, named, counts, choices]);
    if (key === this.shown) return;
    this.shown = key;
    const page = this.tabs.pages[TABS.indexOf('skills')]!;
    page.replaceChildren(this.skillsPage());
    this.revealPickList(page);
  }

  private skillsPage(): HTMLElement {
    const doc = this.doc, skills = this.play.settings.skills;
    const page = doc.createElement('div');
    page.className = 'auto-skills';
    const slot = this.check('auto-action-slot', 'Use Action Slot', skills.actionSlot, (on) => { skills.actionSlot = on; });
    page.append(
      this.card('ready', ...this.withPickList('ready', this.slotRow('ready', 'Ready skills', MAX_READY, 'ready skill')), slot),
      this.card('buffs', ...this.withPickList('buffs', this.slotRow('buffs', 'Buffs', MAX_BUFFS, 'buff'))));
    return page;
  }

  /**
   * 2026-12-07 (mobile-fixes-1207, players: the partner buff slots "still not fixed on mobile"): a slot row, and right under
   * it the pick list of its slot being chosen. Before, the list went at the page's end: on a phone the Support page shows
   * 190 of its 294 px (it scrolls), so a tapped slot opened its list out of sight, under "Resurrect partner", and nothing
   * seemed to happen.
   */
  private withPickList(list: SlotList, row: HTMLElement): HTMLElement[] {
    return this.pickingSkill?.list === list ? [row, this.skillPickList(this.pickingSkill)] : [row];
  }

  /**
   * 2026-12-07 (mobile-fixes-1207): a pick list just opened is scrolled into the page's sight, once (`revealPick`, set by a
   * slot's press), so that a later draw while it is open does not pull the page back to it. The page is the scroll box
   * (`.hud-gc-page`, positioned, the list's offset parent); in the window's own pixels, whatever the phone's scale.
   */
  private revealPickList(page: HTMLElement): void {
    if (!this.revealPick) return;
    this.revealPick = false;
    const list = page.querySelector<HTMLElement>('.auto-pick-list');
    if (list === null || list.offsetParent !== page || page.clientHeight <= 0) return;
    const top = list.offsetTop, bottom = top + list.offsetHeight;
    if (bottom > page.scrollTop + page.clientHeight) page.scrollTop = bottom - page.clientHeight;
    if (top < page.scrollTop) page.scrollTop = top;
  }

  /** A row of `size` slots for the ready skills or the buffs: filled ones first, then the next empty one, greyed after. */
  /** A slot list's entries, skills and (the buffs) items. */
  private entries(list: SlotList): SlotEntry[] {
    const { skills, support } = this.play.settings;
    const asSkills = (indexes: number[]): SlotEntry[] => indexes.map((index) => ({ kind: 'skill', index }));
    return list === 'ready' ? asSkills(skills.ready) : list === 'buffs' ? skills.buffs
      : asSkills(support.heals);
  }

  private setEntry(list: SlotList, slot: number, entry: SlotEntry): void {
    const { skills, support } = this.play.settings;
    if (list === 'buffs') skills.buffs[slot] = entry;
    else if (entry.kind === 'skill') (list === 'ready' ? skills.ready : support.heals)[slot] = entry.index;
  }

  private removeEntry(list: SlotList, slot: number): void {
    const { skills, support } = this.play.settings;
    (list === 'ready' ? skills.ready : list === 'buffs' ? skills.buffs : support.heals).splice(slot, 1);
  }

  private slotRow(list: SlotList, caption: string, size: number, name: string): HTMLElement {
    const doc = this.doc;
    const row = doc.createElement('div');
    row.className = `auto-slot-row auto-${list}`;
    row.append(this.caption(caption));
    const entries = this.entries(list);
    const filled = entries.length;
    for (let i = 0; i < size; i++) {
      const cell = doc.createElement('span');
      cell.className = 'auto-slot-cell';
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'auto-slot';
      button.setAttribute('aria-label', `Choose ${name} ${i + 1}`);
      button.disabled = i > filled;
      // 2026-12-07 (mobile-fixes-1207): the slot whose list is open is marked (a finger hides which one it pressed)
      if (this.pickingSkill?.list === list && this.pickingSkill.slot === i) button.classList.add('is-picking');
      let shown: { name: string; icon: string | null } | null = null;
      if (i < filled) {
        const entry = entries[i]!;
        shown = entry.kind === 'skill' ? this.deps.skill(entry.index) : this.deps.item(entry.index);
        if (entry.kind === 'item' && this.deps.count(entry.index) === 0) button.classList.add('is-missing');
        if (shown === null) button.classList.add('is-missing');
      }
      button.classList.toggle('is-empty', i >= filled);
      button.append(this.picture(shown?.icon ?? null));
      button.title = shown?.name ?? (i < filled ? '?' : 'Choose');
      button.addEventListener('click', () => {
        const same = this.pickingSkill?.list === list && this.pickingSkill.slot === i;
        this.pickingSkill = same ? null : { list, slot: i };
        this.revealPick = !same;
        this.shown = '';
        this.refresh();
      });
      cell.append(button);
      if (i < filled) {
        const called = doc.createElement('span');
        called.className = 'auto-slot-name';
        called.textContent = shown?.name ?? '?';
        cell.append(called);
        const clear = this.word('×', () => {
          this.removeEntry(list, i);
          this.pickingSkill = null;
          this.changed();
        }, 'clear', 'autoPlay');
        clear.classList.add('auto-slot-clear');
        clear.setAttribute('aria-label', `Clear ${name} ${i + 1}`);
        cell.append(clear);
      }
      row.append(cell);
    }
    return row;
  }

  private skillPickList(at: { list: SlotList; slot: number }): HTMLElement {
    const doc = this.doc;
    const list = doc.createElement('div');
    list.className = 'auto-pick-list';
    list.dataset.list = at.list;
    const put = (choose: () => void) => {
      choose();
      this.pickingSkill = null;
      this.changed();
    };
    // 2026-12-07 (mobile-fixes-1207): a filled slot's list starts with Clear, the phone's way to empty it (its × is hidden
    // there, style.css: over a finger-sized slot it took the taps meant to change the buff)
    if (at.slot < this.entries(at.list).length) {
      const clear = this.word('Clear', () => put(() => this.removeEntry(at.list, at.slot)), 'pick-clear');
      clear.classList.add('auto-pick-clear');
      clear.setAttribute('aria-label', `Clear slot ${at.slot + 1}`);
      list.append(clear);
    }
    for (const skill of this.deps.skillChoices()) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'auto-pick';
      button.append(this.picture(skill.icon), this.pickName(skill.name));
      button.addEventListener('click', () => put(() => this.setEntry(at.list, at.slot, { kind: 'skill', index: skill.skillIndex })));
      list.append(button);
    }
    if (at.list === 'buffs') {
      for (const item of this.deps.buffItemChoices()) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'auto-pick';
        button.append(this.picture(item.icon), this.pickName(`${item.name} ×${item.count}`));
        button.addEventListener('click', () => put(() => this.setEntry('buffs', at.slot, { kind: 'item', index: item.itemIndex })));
        list.append(button);
      }
    }
    if (list.childElementCount === 0) {
      list.textContent = 'No skill learned yet.';
      list.dataset.empty = '';
    }
    return list;
  }

  private refreshSupport(): void {
    const play = this.play, support = play.settings.support;
    const named = support.heals.map((i) => this.deps.skill(i));
    const key = JSON.stringify(['support', support, play.settings.skills.buffs, this.pickingSkill, named, this.deps.skillChoices(),
      this.partnerNote, this.deps.usage?.() ?? null]);
    const page = this.tabs.pages[TABS.indexOf('support')]!;
    if (key === this.shown) return;
    this.shown = key;
    page.replaceChildren(this.supportPage());
    this.revealPickList(page);
  }

  /**
   * 2026-11-17 (owner, "another tab solely for buffers"): Support mode: the partner (the player targeted), the heals and
   * the percents they are used under, the buffs kept on the partner, raising them (Start / Stop: the bar under the tabs,
   * 2026-11-20). custom (owner 2026-12-15, "make the support tab like ... advance assist", then "only the buffs part"):
   * the partner and the heals in two cards, under them the buffs listed as Advance Assist lists them.
   */
  private supportPage(): HTMLElement {
    const doc = this.doc, support = this.play.settings.support;
    const page = doc.createElement('div');
    page.className = 'auto-support';

    const partner = doc.createElement('div');
    partner.className = 'auto-farm-line';
    const name = doc.createElement('span');
    name.className = 'auto-support-partner';
    name.textContent = this.partnerNote !== '' ? this.partnerNote : support.partnerPlayerId === 0 ? 'None' : support.partnerName;
    const use = this.word('Use target', () => {
      const target = this.deps.targetPlayer?.() ?? null;
      this.partnerNote = target === null ? 'Target a player first' : '';
      if (target !== null) {
        support.partnerPlayerId = target.playerId;
        support.partnerName = target.name;
      }
      this.changed();
    }, 'partner-use');
    const clear = this.word('Clear', () => {
      support.partnerPlayerId = 0;
      support.partnerName = '';
      this.partnerNote = '';
      this.changed();
    }, 'partner-clear');
    clear.disabled = support.partnerPlayerId === 0;
    partner.append(this.caption('Partner'), name, use, clear);

    const percent = (caption: string, label: string, get: () => number, set: (value: number) => void): HTMLElement => {
      const line = doc.createElement('div');
      line.className = 'auto-farm-line';
      const value = doc.createElement('span');
      value.className = 'auto-pot-below';
      value.textContent = `${get()}%`;
      line.append(this.caption(caption),
        this.stepButton('-', `${label} lower`, () => set(Math.max(BELOW.min, get() - BELOW.step))),
        value,
        this.stepButton('+', `${label} higher`, () => set(Math.min(BELOW.max, get() + BELOW.step))));
      return line;
    };

    const percents = doc.createElement('div');
    percents.className = 'auto-percents';
    percents.append(
      percent('Heal partner', 'Partner HP', () => support.partnerBelow, (v) => { support.partnerBelow = v; }),
      percent('Heal me', 'My HP', () => support.selfBelow, (v) => { support.selfBelow = v; }));
    // 2026-12-15: on the partner's line, to leave the buffs their height on a phone
    const resurrect = this.check('auto-resurrect', 'Resurrect', support.resurrect, (on) => { support.resurrect = on; });
    resurrect.setAttribute('aria-label', 'Resurrect partner');
    partner.append(resurrect);
    page.append(
      this.card('partner', partner, percents),
      this.card('heals', ...this.withPickList('heals', this.slotRow('heals', 'Heals', MAX_HEALS, 'heal'))),
      this.card('buff-list', this.buffTable()),
      ...this.weekLine());
    return page;
  }

  /**
   * 2026-12-15: the buffs as Advance Assist lists them: "On me" (the Skills tab's buffs), "On partner" (kept up on them,
   * cast in the order shown) and the arrows that order those. Listed: the buffs learned, and any other skill already kept.
   */
  private buffTable(): HTMLElement {
    const doc = this.doc, { skills, support } = this.play.settings;
    const rows = this.deps.skillChoices().filter((c) => (c.buff ?? true) || support.buffs.includes(c.skillIndex));
    const byIndex = new Map(rows.map((c) => [c.skillIndex, c]));
    const kept = [...new Set(support.buffs.filter((i) => byIndex.has(i)))];
    const order = [...kept, ...rows.map((c) => c.skillIndex).filter((i) => !kept.includes(i))];
    const table = doc.createElement('div');
    table.className = 'auto-buff-table';
    const head = doc.createElement('div');
    head.className = 'auto-buff-row auto-buff-head';
    for (const text of ['Buff', 'On me', 'On partner', 'Order']) {
      const span = doc.createElement('span');
      span.textContent = text;
      head.append(span);
    }
    table.append(head);
    const move = (i: number, by: -1 | 1): void => {
      const next = [...kept];
      [next[i], next[i + by]] = [next[i + by]!, next[i]!];
      support.buffs = [...next, ...support.buffs.filter((index) => !byIndex.has(index))];
      this.changed();
    };
    for (const index of order) {
      const choice = byIndex.get(index)!;
      const line = doc.createElement('div');
      line.className = 'auto-buff-row';
      line.dataset.skill = String(index);
      const name = doc.createElement('span');
      name.className = 'auto-buff-name';
      const called = doc.createElement('span');
      called.textContent = choice.name;
      name.append(this.picture(choice.icon), called);
      const onMe = skills.buffs.some((b) => b.kind === 'skill' && b.index === index);
      const onPartner = kept.includes(index);
      // a "-" where it cannot go; one already there keeps its box, to be taken off
      const side = (on: boolean, can: boolean, full: boolean, label: 'on-me' | 'on-partner', set: (on: boolean) => void): HTMLElement => {
        if (!can && !on) {
          const none = doc.createElement('span');
          none.className = 'auto-none';
          none.textContent = '-';
          return none;
        }
        const box = this.check(label, '', on, set);
        box.setAttribute('aria-label', `${choice.name} ${label === 'on-me' ? 'on me' : 'on the partner'}`);
        box.disabled = !on && full;
        return box;
      };
      const at = kept.indexOf(index);
      const arrow = (text: string, way: 'up' | 'down', by: -1 | 1, off: boolean): HTMLButtonElement => {
        const button = this.word(text, () => move(at, by), way);
        button.setAttribute('aria-label', `Move ${choice.name} ${way}`);
        button.disabled = off;
        return button;
      };
      const arrows = doc.createElement('span');
      arrows.className = 'auto-arrows';
      arrows.append(arrow('↑', 'up', -1, at <= 0), arrow('↓', 'down', 1, at < 0 || at === kept.length - 1));
      line.append(name,
        side(onMe, choice.sides?.me ?? true, skills.buffs.length >= MAX_BUFFS, 'on-me', (on) => {
          skills.buffs = on ? [...skills.buffs, { kind: 'skill', index }] : skills.buffs.filter((b) => b.kind !== 'skill' || b.index !== index);
        }),
        side(onPartner, choice.sides?.partner ?? true, support.buffs.length >= MAX_PARTNER_BUFFS, 'on-partner', (on) => {
          support.buffs = on ? [...support.buffs, index] : support.buffs.filter((i) => i !== index);
        }),
        arrows);
      table.append(line);
    }
    if (order.length === 0) {
      const none = doc.createElement('div');
      none.className = 'auto-none';
      none.textContent = 'You have learned no buffs yet.';
      table.append(none);
    }
    return table;
  }

  private refreshFarm(): void {
    const play = this.play;
    const lines = play.farm === 'off' ? [] : play.stats.lines(this.deps.now());
    const near = this.choosingKinds ? this.deps.monstersNear?.() ?? [] : [];
    const key = JSON.stringify(['farm', play.settings.farm, play.settings.penya, this.deps.perinUsesLeft?.(), lines, this.choosingKinds,
      near, this.deps.usage?.() ?? null]);
    if (key === this.shown) return;
    this.shown = key;
    this.tabs.pages[TABS.indexOf('farm')]!.replaceChildren(this.farmPage(lines));
  }

  /** The Farm tab: the hunting area and what to hunt, the counts of the run (Start / Stop: the bar under the tabs, 2026-11-20). */
  private farmPage(lines: string[]): HTMLElement {
    const doc = this.doc, farm = this.play.settings.farm;
    const page = doc.createElement('div');
    page.className = 'auto-farm';

    const radius = doc.createElement('div');
    radius.className = 'auto-farm-line';
    const radiusText = doc.createElement('span');
    radiusText.className = 'auto-farm-radius';
    radiusText.textContent = `${farm.radius} m`;
    radius.append(this.caption('Radius'),
      this.stepButton('-', 'Radius smaller', () => { farm.radius = Math.max(RADIUS.min, farm.radius - RADIUS.step); }),
      radiusText,
      this.stepButton('+', 'Radius larger', () => { farm.radius = Math.min(RADIUS.max, farm.radius + RADIUS.step); }));

    const loot = this.check('auto-loot', 'Pick up drops', farm.loot, (on) => { farm.loot = on; });
    // custom (owner 2026-11-16)
    loot.title = 'Leaves on the ground what the Pet Filter (U) leaves.';

    const after = doc.createElement('div');
    after.className = 'auto-farm-line';
    const afterText = doc.createElement('span');
    afterText.className = 'auto-farm-stop-after';
    afterText.textContent = farm.stopAfterMin === 0 ? 'off' : `${farm.stopAfterMin / 60}h`;
    after.append(this.caption('Stop after'),
      this.stepButton('-', 'Stop sooner', () => {
        farm.stopAfterMin = farm.stopAfterMin <= STOP_AFTER.min ? 0 : farm.stopAfterMin - STOP_AFTER.step;
      }),
      afterText,
      this.stepButton('+', 'Stop later', () => { farm.stopAfterMin = Math.min(STOP_AFTER.max, farm.stopAfterMin + STOP_AFTER.step); }));

    const stats = doc.createElement('div');
    stats.className = 'auto-farm-stats';
    stats.textContent = lines.join('  ');

    // 2026-11-17 (owner): "avoid giants, select specific monster on the said radius and only attack that mob"
    const giants = this.check('auto-avoid-giants', 'Avoid giants and bosses', farm.avoidGiants, (on) => { farm.avoidGiants = on; });
    // 2026-11-18 (owner): the hunting area's centre: the last kill (the area moves; never walks back) or the start point
    const center = doc.createElement('div');
    center.className = 'auto-farm-line auto-center';
    center.append(this.caption('Centre'),
      this.check('auto-center-lastKill', 'Last kill', farm.center === 'lastKill', () => { farm.center = 'lastKill'; }, 'radio'),
      this.check('auto-center-start', 'Start point', farm.center === 'start', () => { farm.center = 'start'; }, 'radio'));
    const kinds = doc.createElement('div');
    kinds.className = 'auto-farm-line';
    const chosen = doc.createElement('span');
    chosen.className = 'auto-farm-only';
    chosen.textContent = farm.only.length === 0 ? 'All' : farm.only.map((index) => this.deps.monsterName?.(index) ?? String(index)).join(', ');
    const choose = this.word(this.choosingKinds ? 'Done' : 'Choose', () => { this.choosingKinds = !this.choosingKinds; this.shown = ''; this.refresh(); },
      'only-choose');
    choose.setAttribute('aria-label', 'Choose');
    kinds.append(this.caption('Monsters'), chosen, choose);
    const hints: Array<[HTMLElement, string]> = [
      [radius, 'How far from the centre it hunts.'], [center, 'Where the hunting area sits.'],
      [after, 'Auto Play stops by itself after this.'], [loot, 'Leaves what the Pet Filter (U) leaves.'],
      [giants, 'Giants and bosses are left alone.'], [kinds, 'Choose to hunt only some kinds.'],
    ];
    for (const [line, hint] of hints) line.dataset.hint = hint;
    page.append(
      this.card('area', this.title('Hunting area'), radius, center, after),
      this.card('targets', this.title('Targets'), loot, giants, kinds, ...(this.choosingKinds ? [this.kindList()] : [])),
      this.card('penya', this.penyaLine()),
      ...(lines.length > 0 ? [stats] : []), ...this.weekLine());
    return page;
  }

  /**
   * 2026-12-16 (owner, "add autoplay instant convert penya to perin (Add threshold)"): the switch and the penya it waits
   * for. It runs with Auto Play, in either mode, and each convert is one of the bag button's uses of the day.
   */
  private penyaLine(): HTMLElement {
    const doc = this.doc, penya = this.play.settings.penya;
    const line = doc.createElement('div');
    line.className = 'auto-farm-line auto-penya';
    const on = this.check('auto-perin', 'Auto convert Penya to Perin', penya.convert, (value) => { penya.convert = value; });
    const at = doc.createElement('span');
    at.className = 'auto-penya-at';
    at.textContent = `${(penya.at / 1_000_000).toLocaleString('en-US')}M`;
    const threshold = doc.createElement('span');
    threshold.className = 'auto-penya-threshold';
    threshold.append('at',
      this.stepButton('-', 'Threshold lower', () => { penya.at = Math.max(PENYA_AT.min, penya.at - PENYA_AT.step); }),
      at,
      this.stepButton('+', 'Threshold higher', () => { penya.at = Math.min(PENYA_AT.max, penya.at + PENYA_AT.step); }));
    const left = this.deps.perinUsesLeft?.();
    line.dataset.hint = `Converts while Auto Play runs.${left === undefined ? '' : ` Uses left: ${left ?? 'unlimited'}`}`;
    line.append(on, threshold);
    return line;
  }

  /** The monster kinds in the radius, and the chosen ones no longer near, each a V15 check box; "All kinds" clears them. */
  private kindList(): HTMLElement {
    const doc = this.doc, farm = this.play.settings.farm;
    const list = doc.createElement('div');
    list.className = 'auto-only-list';
    const near = this.deps.monstersNear?.() ?? [];
    const rows = near.map((m) => ({ index: m.index, text: `${m.name} Lv ${m.level} ×${m.count}` }));
    for (const index of farm.only) {
      if (!near.some((m) => m.index === index)) rows.push({ index, text: this.deps.monsterName?.(index) ?? String(index) });
    }
    for (const row of rows) {
      list.append(this.check(`auto-only-${row.index}`, row.text, farm.only.includes(row.index), (on) => {
        farm.only = on ? [...farm.only, row.index] : farm.only.filter((index) => index !== row.index);
      }));
    }
    if (rows.length === 0) {
      const none = doc.createElement('span');
      none.className = 'auto-only-none';
      none.textContent = 'No monster in the radius.';
      list.append(none);
    }
    const all = this.word('All kinds', () => { farm.only = []; this.changed(); }, 'only-all');
    all.disabled = farm.only.length === 0;
    list.append(all);
    return list;
  }

  /**
   * 2026-11-17 (owner): the weekly hours; nothing while the count is unknown. 2026-12-21 (owner, "make the hours display
   * prettier with a few colors"): the time left over the week's allowance ("26h / 14h" with a 12 h capsule on top), a bar
   * (the week's hours green, amber or red by how much is left, the capsule time gold after them) and a small note.
   */
  private weekLine(): HTMLElement[] {
    const usage = this.deps.usage?.() ?? null;
    if (usage === null) return [];
    const box = this.doc.createElement('div');
    const part = (tag: string, className: string, text = ''): HTMLElement => {
      const el = this.doc.createElement(tag);
      el.className = className;
      el.textContent = text;
      return el;
    };
    const title = part('span', 'auto-week-title', 'Auto Play time');
    if (usage.limitMin === null) {
      box.className = 'auto-week is-unlimited';
      box.append(title, part('span', 'auto-week-left', 'No limit'), part('span', 'auto-week-note', 'VIP 4'));
      return [box];
    }
    const bonus = Math.max(0, usage.bonusMin ?? 0), weekLeft = Math.max(0, usage.limitMin - usage.usedMin);
    const left = weekLeft + bonus;
    const share = usage.limitMin > 0 ? weekLeft / usage.limitMin : 0;
    const mood = left <= 0 ? 'is-empty' : weekLeft === 0 ? 'is-bonus' : share > 0.5 ? 'is-high' : share > 0.2 ? 'is-mid' : 'is-low';
    box.className = `auto-week ${mood}${bonus > 0 ? ' has-bonus' : ''}`;
    const scale = Math.max(usage.limitMin, left, 1);
    const bar = part('div', 'auto-week-bar'), week = part('i', 'auto-week-fill'), extra = part('i', 'auto-week-extra');
    week.style.width = `${(weekLeft / scale) * 100}%`;
    extra.style.width = `${(bonus / scale) * 100}%`;
    bar.append(week, extra);
    const note = bonus > 0 ? `${hoursText(bonus)} capsule time, kept after Monday` : 'Resets every Monday 00:00';
    box.append(
      title,
      part('span', 'auto-week-left', hoursText(left)),
      part('span', 'auto-week-of', `/ ${hoursText(usage.limitMin)}`),
      bar, part('span', 'auto-week-note', left <= 0 ? `Out of time. ${note}` : note));
    return [box];
  }

  /** No time left: the week's hours and the capsule time are used up (a known limit). */
  private outOfHours(): boolean {
    const usage = this.deps.usage?.() ?? null;
    const left = usage === null ? null : usageLeftMin(usage);
    return left !== null && left <= 0;
  }

  /** 2026-12-15 (owner): a boxed group of a tab's settings; the cards fill the page between them (style.css). */
  private card(name: string, ...parts: HTMLElement[]): HTMLElement {
    const card = this.doc.createElement('div');
    card.className = `auto-card auto-card-${name}`;
    card.append(...parts);
    return card;
  }

  private title(text: string): HTMLElement {
    const title = this.doc.createElement('span');
    title.className = 'auto-card-title';
    title.textContent = text;
    return title;
  }

  private caption(text: string): HTMLElement {
    const span = this.doc.createElement('span');
    span.className = 'auto-farm-caption';
    span.textContent = text;
    return span;
  }

  /** A [-] or [+] that changes a setting, then keeps and draws it. */
  private stepButton(label: string, name: string, change: () => void): HTMLButtonElement {
    const button = this.word(label, () => { change(); this.changed(); }, label === '-' ? 'lower' : 'higher', 'autoPlay');
    button.setAttribute('aria-label', name);
    return button;
  }

  /**
   * 2026-11-17 (owner, "follow the v15 theme"): a check box as Neuz draws one (`CTheme::RenderWndButtonCheck`):
   * ButtCheck.bmp's six 14 px frames, `radioFrame`'s 1 unticked and 3 ticked, its title beside it. The whole line is
   * the press area (a finger's 28 px on a phone, style.css).
   */
  private check(name: string, label: string, checked: boolean, change: (on: boolean) => void, kind: 'checkbox' | 'radio' = 'checkbox'): HTMLButtonElement {
    const doc = this.doc;
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'auto-check';
    button.setAttribute('role', kind);
    button.setAttribute('aria-checked', String(checked));
    button.dataset.name = name;
    button.addEventListener('mousedown', (event) => event.preventDefault());
    const box = doc.createElement('span');
    box.className = 'auto-v15-check';
    // a radio button on ButtRadio.bmp, its six 14 px frames as ButtCheck's (radio.ts)
    box.style.backgroundImage = themeUrl(this.art, kind === 'radio' ? 'ButtRadio.bmp' : 'ButtCheck.bmp');
    box.dataset.frame = String(radioFrame({ checked, disabled: false, highlighted: false, pressed: false }));
    button.append(box);
    if (label !== '') {
      const text = doc.createElement('span');
      text.className = 'auto-check-label';
      text.textContent = label;
      button.append(text);
    }
    button.addEventListener('click', () => { change(!checked); this.changed(); });
    return button;
  }

  /** 2026-11-17 (owner, V15 theme): a word button, in the silver look of Neuz's word buttons (style.css `.auto-word`). */
  private word(label: string, press: () => void, name?: string, attribute = 'autoPlay'): HTMLButtonElement {
    const button = textButton(this.doc, label, press, name, attribute);
    button.classList.add('auto-word');
    return button;
  }

  /** A change from the window: keep it and draw it. */
  private changed(): void {
    this.play.saved();
    this.shown = '';
    this.refresh();
  }

  private potionsPage(choices: AutoPlayItemChoice[], counts: number[]): HTMLElement[] {
    const doc = this.doc, pots = this.play.settings.pots;
    const head = this.check('auto-pots', 'Auto pots', pots.enabled, (on) => { pots.enabled = on; });
    head.classList.add('auto-pots-on');

    const cards = doc.createElement('div');
    cards.className = 'auto-pot-cards';
    cards.append(...GAUGE_ROWS.map((row, i) => this.potionRow(row, counts[i]!)));
    const out: HTMLElement[] = [head, cards];
    if (this.picking !== null) out.push(this.pickList(this.picking, choices));
    return out;
  }

  private potionRow(row: GaugeRow, count: number): HTMLElement {
    const doc = this.doc, set = this.play.settings.pots.rows[row], name = ROW_NAMES[row];
    const line = doc.createElement('div');
    line.className = 'auto-pot-row';
    line.dataset.row = row;
    const label = doc.createElement('span');
    label.className = 'auto-pot-name';
    label.textContent = name;

    const slot = doc.createElement('button');
    slot.type = 'button';
    slot.className = 'auto-slot';
    slot.setAttribute('aria-label', `Choose the ${name} item`);
    const item = set.itemIndex > 0 ? this.deps.item(set.itemIndex) : null;
    slot.append(this.picture(item?.icon ?? null));
    slot.title = item?.name ?? (set.itemIndex > 0 ? '?' : 'Choose an item');
    slot.addEventListener('click', () => { this.picking = this.picking === row ? null : row; this.shown = ''; this.refresh(); });
    line.classList.toggle('is-missing', set.itemIndex > 0 && count === 0);

    const amount = doc.createElement('span');
    amount.className = 'auto-pot-count';
    amount.textContent = set.itemIndex > 0 ? `×${count}` : '';

    const lower = this.word('-', () => { set.below = Math.max(BELOW.min, set.below - BELOW.step); this.changed(); }, 'lower', 'autoPlay');
    lower.setAttribute('aria-label', `${name} lower`);
    const below = doc.createElement('span');
    below.className = 'auto-pot-below';
    below.textContent = `${set.below}%`;
    const higher = this.word('+', () => { set.below = Math.min(BELOW.max, set.below + BELOW.step); this.changed(); }, 'higher', 'autoPlay');
    higher.setAttribute('aria-label', `${name} higher`);

    const on = this.check(`auto-pot-on-${row}`, '', set.on, (value) => { set.on = value; });
    on.setAttribute('aria-label', `Use the ${name} item`);

    const clear = this.word('×', () => { set.itemIndex = 0; this.changed(); }, 'clear', 'autoPlay');
    clear.setAttribute('aria-label', `Clear the ${name} item`);
    clear.disabled = set.itemIndex <= 0;

    const use = doc.createElement('span');
    use.className = 'auto-pot-use';
    use.textContent = 'below';
    const called = doc.createElement('span');
    called.className = 'auto-pot-item';
    called.textContent = set.itemIndex > 0 ? item?.name ?? '?' : 'No item';
    line.append(label, slot, called, amount, use, lower, below, higher, on, clear);
    return line;
  }

  private pickList(row: GaugeRow, choices: AutoPlayItemChoice[]): HTMLElement {
    const doc = this.doc;
    const list = doc.createElement('div');
    list.className = 'auto-pick-list';
    list.dataset.list = 'pots';
    list.setAttribute('aria-label', `${ROW_NAMES[row]} items`);
    for (const choice of choices) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'auto-pick';
      button.append(this.picture(choice.icon), this.pickName(`${choice.name} ×${choice.count}`));
      button.addEventListener('click', () => {
        this.play.settings.pots.rows[row].itemIndex = choice.itemIndex;
        this.picking = null;
        this.changed();
      });
      list.append(button);
    }
    if (choices.length === 0) {
      list.textContent = 'No potions or food in the bag.';
      list.dataset.empty = '';
    }
    return list;
  }

  /** 2026-12-15 (owner): a choice's name, in small bold letters under its icon (style.css `.auto-pick-name`). */
  private pickName(text: string): HTMLElement {
    const name = this.doc.createElement('span');
    name.className = 'auto-pick-name';
    name.textContent = text;
    return name;
  }

  private picture(url: string | null): HTMLElement {
    const icon = this.doc.createElement('span');
    icon.className = 'auto-icon';
    if (url !== null) icon.style.backgroundImage = `url(${JSON.stringify(url)})`;
    return icon;
  }
}
