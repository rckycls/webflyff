// custom (owner 2026-12-01, the daily dungeon; docs/superpowers): the Dungeons window, from Start -> Extras. No window of
// Neuz's: it is built from V15's controls as the Party Finder is (hud/party/partyFinderWindow.ts). 2026-12-06 (owner, Dark
// Ivillis: "make it bigger, I want more emphasis on the dungeon list"): 672 x 504, the list first.
//
//   the list     the dungeons the World sends (DUNGEON_LIST), one big row each: the dungeon's picture, its name, "Lv 60+"
//                (owner 2026-12-08: no maximum level; each difficulty has its own minimum, on its button),
//                "1-4 players", the "Clears left 1/2" badge (the clears a reset allows less this period's; 2026-12-07: a
//                pip per clear, gold while left, grey with none left) and "Resets 12:00 AM / in 1 h 0 m", counting down;
//                every daily dungeon resets at 12:00 AM (owner 2026-12-07: the World's day is Manila's, whatever time
//                the clear was). When the countdown reaches 0 the list is asked again (a new day or week began)
//   the details  beside the list: the chosen dungeon's picture, big, with its clears badge, its difficulties (Easy /
//                Medium / Hard, the World's list; each button's tooltip has its HP, damage and EXP rates and boss
//                drops) and under them the dungeon's one-sentence description (2026-12-07, the Lua's SetDescription).
//                Solo, the player picks; in a party only the leader picks, and the members see the open check's
//   the tabs     (owner 2026-12-16) under the list: "Team" (at first) and "Rankings"; a ready check opening shows Team
//   the party    (Team) while a ready check is open (DUNGEON_READY): each member and his state, or the reason a member
//                cannot go (state 3)
//   the rankings (Rankings) the chosen dungeon's board at the chosen difficulty (DUNGEON_RANK): the own best run on top,
//                then the top 10 in two columns of five. Asked when the tab is shown or the dungeon or difficulty changes,
//                at least 600 ms apart, asked once more with no answer in 2 s, and kept until the window is opened again.
//                A party's member may press a difficulty here to see its board (it changes nothing for the party)
//   Ready check  the party leader's: asks the World for the check at the chosen difficulty (a pick while the check is
//                open asks again: the World starts it over); a member, or a lone player in a party, hears the rule
//   Enter        solo: goes in at the chosen difficulty (a dungeon with no clears left says so); a party's leader: goes
//                in once every member is ready, at the check's. It is lit only then (a party's leader with every member
//                ready, a lone player on a dungeon with clears left) and drawn in its disabled state otherwise, still
//                answering a press with its line
//   Return       only with a run to return to (the list's last number): back into it
//   Leave        only inside a run (DUNGEON_RUN): asks first in a Yes / No box (the Duel Request's layout), as leaving is
//                final; Yes takes the player out (2026-12-02: to the dungeon's SetLeavePos, Ivillis's Flaris). The goal
//                list at the left has the same button (goalHud.ts), always in sight inside a run
//
// The status line counts down the run's "Leaving in N s." from the moment the World sent it.
// The buttons are FlyffWeb's own pictures in V15's word-button template (scripts/drawDungeonButtons.ts, hud/ownIcons.ts);
// so are the dungeons' pictures (`ui/dungeon_<world id>.png`, scripts/drawDungeonPictures.ts); a dungeon with none gets
// the plain violet ground of style.css.
// The phone: the window fitted whole, its rows taller for a finger (style.css).

import type {
  DungeonDifficulty, DungeonEntry, DungeonRankBoard, DungeonRankEntry, DungeonReadyMember, ReadyState,
} from '@flyffweb/protocol';
import { jobFrames, playerDataFrame } from '../friends/friendRules';
import { themeUrl } from '../hud/art';
import type { UiArt } from '../hud/art';
import { DUEL_CONFIRM } from '../hud/duel/duelWindows';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';
import { drawGradeLetter, gradeLayout } from './gradeArt';

/** What the window asks of the dungeon HUD (and what the other dungeon windows use). */
export interface DungeonHost {
  /** DUNGEON_LIST: the list again. */
  ask(): void;
  /** DUNGEON_READY_CHECK; 2026-12-06: at a difficulty (its index in the dungeon's list). */
  readyCheck(worldId: number, difficulty: number): void;
  /** DUNGEON_ENTER; 2026-12-06: at a difficulty (a party's: the check's). */
  enter(worldId: number, difficulty: number): void;
  /** DUNGEON_RETURN. */
  returnToRun(): void;
  /** DUNGEON_LEAVE. */
  leave(): void;
  /** DUNGEON_READY_ANSWER. */
  answer(ready: boolean): void;
  /** custom (owner 2026-12-16, chest peek): DUNGEON_CHEST_PEEK. */
  peek(slot: number): void;
  /** DUNGEON_CHEST_PICK. */
  pick(slot: number): void;
  /** DUNGEON_RANK: the board of a dungeon at a difficulty. */
  rank(worldId: number, difficulty: number): void;
  /** A job's name ('' unknown). */
  jobName(job: number): string;
  /** The own player's party: in one, and its leader. */
  party(): { inParty: boolean; isLeader: boolean };
  /** A line of the window's own in the chat. */
  say(text: string): void;
}

/** The ready check as the window shows it (a DUNGEON_READY snapshot). */
export type DungeonReadyInfo =
  | { open: false }
  | {
      open: true; worldId: number; leaderId: number; leaderName: string; secondsLeft: number; canEnter: boolean;
      members: readonly DungeonReadyMember[];
      /** 2026-12-06: the check's difficulty (0 when missing). */
      difficulty?: number;
    };

/** The player's run (a DUNGEON_RUN snapshot). */
export interface DungeonRunInfo {
  inside: boolean;
  worldId: number;
  scrollsLeft: number | null;
  secondsToLeave: number;
  /** The clock (ms) at which the World's snapshot arrived: `secondsToLeave` counts down from it (now when missing). */
  receivedAt?: number;
  /** 2026-12-06: the run's difficulty and its name ("Hard"; empty: not said). */
  difficulty?: number;
  difficultyName?: string;
}

export const ONLY_LEADER_LINE = 'Only the party leader can start the ready check.';
export const ONLY_LEADER_DIFFICULTY_LINE = 'Only the party leader can choose the difficulty.';
export const CLEARED_TODAY_LINE = 'You have already cleared this dungeon today.';
export const CLEARED_WEEK_LINE = 'You have already cleared this dungeon this week.';
export const LEAVE_QUESTION = "Leave the dungeon? You can't come back to this run.";

/** The Leave button's question: the Duel Request's box (288 x 128, a text, Yes and No) with its own title. */
const LEAVE_CONFIRM = { ...DUEL_CONFIRM, title: 'Leave Dungeon' };

/** The members' columns: their key, their title, their left and width in the list (650 px across). */
const MEMBER_COLUMNS: ReadonlyArray<[string, string, number, number]> = [['member', 'Member', 0, 240], ['state', 'Ready', 240, 410]];

const READY_PICTURE = 'ui/buttready.png';
const STATE_TEXT: Readonly<Record<ReadyState, string>> = { waiting: 'Waiting', ready: 'Ready', notReady: 'Not ready', cannot: "Can't go" };

export const DUNGEONS_WIDTH = 672;
/** 2026-12-16: 38 px taller than 504, for the tabs and the rows of the rankings. */
export const DUNGEONS_HEIGHT = 542;

/** owner 2026-12-16: the Rankings tab's asks: apart at least, the wait for an answer, and the asks a board gets. */
export const RANK_GAP_MS = 600;
export const RANK_WAIT_MS = 2000;
const RANK_TRIES = 2;
export const RANK_LOADING = 'Loading the rankings...';
export const RANK_NO_ANSWER = 'No answer from the server. Press Rankings to try again.';
export const RANK_NO_CLEARS = 'Nobody has cleared it yet. Be the first!';
export const RANK_NO_OWN = 'You have no clear here yet.';
/** A board's rows shown: two columns of five. */
const RANK_ROWS = 10;
/** A small grade's letters: the em in CSS px, and the canvas's pixels per CSS px. */
const GRADE_EM = 19;
const GRADE_SHARP = 3;

export type DungeonTab = 'team' | 'rankings';

/** owner 2026-12-16: "5:42", "1:02:05". */
export function rankTime(seconds: number): string {
  const s = Math.max(0, Math.trunc(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  const hours = Math.trunc(s / 3600);
  const minutes = Math.trunc(s / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

function layout(mobile: boolean): ResLayout {
  return {
    title: 'Dungeons',
    width: DUNGEONS_WIDTH,
    height: DUNGEONS_HEIGHT,
    controls: [
      { kind: 'static', id: 'WIDC_STATIC1', rect: [8, 8, 404, 26], group: 'WndEditTile200.tga', text: 'Dungeons' },
      { kind: 'list', id: 'WIDC_LISTBOX1', rect: [8, 30, 404, 288], tile: 'WndEditTile00.tga' },
      { kind: 'custom', id: 'WIDC_CUSTOM1', rect: [412, 8, 652, 288], tile: 'WndEditTile00.tga' },
      { kind: 'custom', id: 'WIDC_TABS', rect: [8, 292, 652, 312] },
      { kind: 'static', id: 'WIDC_STATIC3', rect: [8, 314, 652, 332], group: 'WndEditTile200.tga' },
      { kind: 'list', id: 'WIDC_LISTBOX2', rect: [8, 334, 652, 444], tile: 'WndEditTile00.tga' },
      { kind: 'custom', id: 'WIDC_CUSTOM2', rect: [8, 314, 652, 444], tile: 'WndEditTile00.tga' },
      { kind: 'static', id: 'WIDC_STATIC2', rect: [8, 450, 652, 468] },
      { kind: 'button', id: 'WIDC_READY', rect: [156, 476, 252, 496], picture: READY_PICTURE, label: 'Ready check', quarter: 96 },
      { kind: 'button', id: 'WIDC_ENTER', rect: [264, 476, 336, 496], picture: 'ui/buttenter.png', label: 'Enter', quarter: 72 },
      { kind: 'button', id: 'WIDC_RETURN', rect: [348, 476, 420, 496], picture: 'ui/buttreturn.png', label: 'Return', quarter: 72 },
      { kind: 'button', id: 'WIDC_LEAVE', rect: [432, 476, 504, 496], picture: 'ui/buttleave.png', label: 'Leave', quarter: 72 },
    ],
    frame: mobile ? { mobileScale: 1, fitWhole: true } : undefined,
  };
}

/** "1 h 0 m", "5 m", "40 s", "2 d 3 h": the time to the reset. */
export function resetText(seconds: number): string {
  const s = Math.max(0, Math.trunc(seconds));
  const days = Math.trunc(s / 86400);
  const hours = Math.trunc((s % 86400) / 3600);
  const minutes = Math.trunc((s % 3600) / 60);
  if (days > 0) return `${days} d ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} m`;
  if (minutes > 0) return `${minutes} m`;
  return `${s} s`;
}

/**
 * owner 2026-12-07: when the reset comes. Every daily dungeon resets at 12:00 AM (the World's day is Manila's), a weekly
 * one on Monday at 12:00 AM.
 */
export function resetAtText(kind: DungeonEntry['kind']): string {
  return kind === 'weekly' ? 'Resets Mon 12:00 AM' : 'Resets 12:00 AM';
}

/** The row's reset cell, two lines: "Resets 12:00 AM", then "in 5 h 3 m". */
export function resetLine(kind: DungeonEntry['kind'], seconds: number): string {
  return `${resetAtText(kind)}\nin ${resetText(seconds)}`;
}

/** The most pips the clears badge draws; a dungeon of more clears per reset shows the text alone. */
export const CLEARS_PIPS_MAX = 10;

/** "Clears left 1/2": the clears a reset allows less this period's. */
export function clearsLeftText(dungeon: Pick<DungeonEntry, 'myClears' | 'clearsPerReset'>): string {
  return `Clears left ${Math.max(0, dungeon.clearsPerReset - dungeon.myClears)}/${dungeon.clearsPerReset}`;
}

/** "x4", "x1.5": a rate the World gives in percent (400, 150). */
export function rateText(percent: number): string {
  return `x${Math.round(percent) / 100}`;
}

/** "Lv 60+" (owner 2026-12-08: the World sends no maximum, 0); "Lv 45-70" when it does send one. */
export function levelText(minLevel: number, maxLevel = 0): string {
  return maxLevel > 0 ? `Lv ${minLevel}-${maxLevel}` : `Lv ${minLevel}+`;
}

/** One boss's HP: "5,000,000 HP x4 bars" (owner 2026-12-09: stacked bars, as Razgul's), "1,250,000 HP" with one bar. */
function bossHpText(hp: number, bars: number): string {
  const text = `${hp.toLocaleString('en-US')} HP`;
  return bars > 1 ? `${text} x${bars} bars` : text;
}

/**
 * "Lv 60+ · HP x1 · Damage x1 · EXP x1 · Boss drops x1"; owner 2026-12-09, a difficulty with its own boss HP (SetBossHp):
 * "Lv 120+ · Monsters HP x2, damage x2 · EXP x4 · Boss drops x2 · Mid-bosses 5,000,000 HP x4 bars · Final boss 15,000,000
 * HP x4 bars · Bosses damage x4".
 */
export function difficultyText(difficulty: DungeonDifficulty): string {
  const bossHp = difficulty.bossBars > 0;
  const parts = [levelText(difficulty.minLevel)];
  if (bossHp) parts.push(`Monsters HP ${rateText(difficulty.hp)}, damage ${rateText(difficulty.damage)}`);
  else parts.push(`HP ${rateText(difficulty.hp)}`, `Damage ${rateText(difficulty.damage)}`);
  parts.push(`EXP ${rateText(difficulty.exp)}`, `Boss drops x${difficulty.bossDrops}`);
  if (bossHp) {
    parts.push(
      `Mid-bosses ${bossHpText(difficulty.midBossHp, difficulty.bossBars)}`,
      `Final boss ${bossHpText(difficulty.finalBossHp, difficulty.bossBars)}`,
    );
  }
  if (difficulty.bossDamage > 0) parts.push(`Bosses damage ${rateText(difficulty.bossDamage)}`);
  return parts.join(' · ');
}

/** The key of a dungeon's picture (FlyffWeb's own, hud/ownIcons.ts): `ui/dungeon_<world id>.png`. */
export function dungeonPictureKey(worldId: number): string {
  return `ui/dungeon_${worldId}.png`;
}

export class DungeonWindow {
  readonly window: ResWindow;
  /** Leave's Yes / No box (its element goes in the windows' layer with the window's). */
  readonly leaveConfirm: ResWindow;
  private dungeons: DungeonEntry[] = [];
  private returnWorldId = 0;
  private chosen = 0;
  /** The difficulty chosen for each dungeon (by its world), Easy (0) until another is. */
  private readonly difficulties = new Map<number, number>();
  private ready: DungeonReadyInfo = { open: false };
  private run: DungeonRunInfo = { inside: false, worldId: 0, scrollsLeft: null, secondsToLeave: 0 };
  /** The clock (ms) at which the list, the check and the run were received, and whether this list's end was asked for. */
  private listAt = 0;
  private readyAt = 0;
  private runAt = 0;
  private asked = false;
  private timer: number | undefined;
  private pressed = false;
  /** The reset cells of the rows drawn (the tick rewrites only these and the status line). */
  private resetCells: HTMLElement[] = [];
  /** 2026-12-16: the tab shown, its two buttons and the board's title beside them. */
  private tab: DungeonTab = 'team';
  private readonly tabButtons = new Map<DungeonTab, HTMLButtonElement>();
  private readonly boardTitle: HTMLElement;
  /** The boards received since the window was opened, by "world:difficulty". */
  private readonly boards = new Map<string, DungeonRankBoard>();
  /** A party member's difficulty pressed on the Rankings tab, by dungeon: the board he looks at. */
  private readonly viewed = new Map<number, number>();
  /** The board asked for and not yet answered, the one that got no answer, and when the last ask went. */
  private rankAsked: string | null = null;
  private rankFailed: string | null = null;
  private rankAskedAt = -RANK_GAP_MS;
  private rankTimer: number | undefined;

  constructor(private readonly art: UiArt, private readonly host: DungeonHost, private readonly doc: Document = document) {
    const mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    const window = new ResWindow(layout(mobile), art, doc);
    window.frame.element.classList.add('hud-dungeons');
    window.frame.element.toggleAttribute('data-phone', mobile);
    window.frame.overBag = true;
    window.frame.rememberAs = 'APP_DUNGEONS';
    window.frame.element.addEventListener('pointerdown', () => { this.pressed = true; }, true);
    window.setContent('WIDC_STATIC3', this.header(MEMBER_COLUMNS));
    const tabs = doc.createElement('div');
    tabs.className = 'hud-dungeons-tabs';
    tabs.setAttribute('role', 'tablist');
    for (const [tab, title] of [['team', 'Team'], ['rankings', 'Rankings']] as const) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'hud-dungeons-tab';
      button.setAttribute('role', 'tab');
      button.dataset.tab = tab;
      button.textContent = title;
      button.addEventListener('click', () => this.showTab(tab));
      this.tabButtons.set(tab, button);
      tabs.append(button);
    }
    this.boardTitle = doc.createElement('span');
    this.boardTitle.className = 'hud-dungeons-board-title';
    window.setContent('WIDC_TABS', tabs, this.boardTitle);
    window.button('WIDC_READY').addEventListener('click', () => this.readyCheck());
    window.button('WIDC_ENTER').addEventListener('click', () => this.enter());
    window.button('WIDC_RETURN').addEventListener('click', () => this.host.returnToRun());
    window.button('WIDC_LEAVE').addEventListener('click', () => this.askLeave());
    window.onClose = () => this.stop();
    this.window = window;
    // leaving is final: Yes sends DUNGEON_LEAVE once, No and the close box send nothing
    const confirm = new ResWindow(LEAVE_CONFIRM, art, doc);
    confirm.frame.element.classList.add('hud-dungeon-leave'); // the duel boxes' look (style.css), not their class
    confirm.frame.overBag = true; // a phone: above the Dungeons window
    confirm.setText('WIDC_TEXT1', LEAVE_QUESTION);
    confirm.button('WIDC_YES').addEventListener('click', () => {
      if (!confirm.isOpen) return;
      confirm.close();
      this.host.leave();
    });
    confirm.button('WIDC_NO').addEventListener('click', () => confirm.close());
    this.leaveConfirm = confirm;
    this.draw();
  }

  get element(): HTMLElement {
    return this.window.element;
  }

  get isOpen(): boolean {
    return this.window.isOpen;
  }

  toggle(): void {
    if (this.window.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.pressed = false;
    this.boards.clear(); // the rankings are asked afresh
    this.viewed.clear();
    this.rankFailed = null;
    this.window.open();
    this.draw();
    this.schedule();
    this.host.ask();
  }

  close(): void {
    this.window.close();
    this.leaveConfirm.close();
    this.stop();
  }

  dispose(): void {
    this.stop();
    this.leaveConfirm.dispose();
    this.window.dispose();
  }

  /** The World's list and the world of the run the player can return to (0: none). */
  setList(dungeons: readonly DungeonEntry[], returnWorldId: number): void {
    const chosenId = this.dungeons[this.chosen]?.worldId;
    this.dungeons = [...dungeons];
    this.returnWorldId = returnWorldId;
    const found = chosenId === undefined ? -1 : this.dungeons.findIndex((d) => d.worldId === chosenId);
    this.chosen = found >= 0 ? found : 0;
    this.listAt = Date.now();
    this.asked = false;
    this.draw();
    this.schedule();
  }

  /** 2026-12-16: a board from the World (a late one is kept too). */
  setRank(board: DungeonRankBoard): void {
    const key = `${board.worldId}:${board.difficulty}`;
    this.boards.set(key, board);
    if (this.rankFailed === key) this.rankFailed = null;
    if (this.rankAsked === key) {
      this.rankAsked = null;
      this.stopRankTimer();
    }
    this.drawRankings();
  }

  /** The party's ready check (open: false closes it). */
  setReady(ready: DungeonReadyInfo): void {
    if (ready.open && !this.ready.open) this.tab = 'team'; // a check opening: the members' states are what matters
    this.ready = ready;
    this.readyAt = Date.now();
    this.draw();
    this.schedule();
  }

  setRun(run: DungeonRunInfo): void {
    this.run = run;
    this.runAt = run.receivedAt ?? Date.now();
    if (!run.inside) this.leaveConfirm.close(); // out already: nothing left to ask
    this.draw();
  }

  /** The difficulty the window would ask for the dungeon `worldId` (its index; the open check's when one is). */
  difficultyOf(worldId: number): number {
    const looked = this.viewed.get(worldId);
    if (looked !== undefined && this.lookingAsMember()) return looked;
    if (this.ready.open && this.ready.worldId === worldId && this.host.party().inParty) return this.ready.difficulty ?? 0;
    return this.difficulties.get(worldId) ?? 0;
  }

  // ---- the buttons

  private current(): DungeonEntry | undefined {
    return this.dungeons[this.chosen];
  }

  private readyCheck(): void {
    const dungeon = this.current();
    if (dungeon === undefined) return;
    const party = this.host.party();
    if (!party.inParty) return;
    if (!party.isLeader) {
      this.host.say(ONLY_LEADER_LINE);
      return;
    }
    this.host.readyCheck(dungeon.worldId, this.difficulties.get(dungeon.worldId) ?? 0);
  }

  private enter(): void {
    const dungeon = this.current();
    if (dungeon === undefined) return;
    const party = this.host.party();
    if (party.inParty) {
      if (!party.isLeader) {
        this.host.say(ONLY_LEADER_LINE);
        return;
      }
      // the leader goes in once the World says every member is ready, at the check's difficulty; only on the check's dungeon
      if (this.ready.open && this.ready.canEnter && dungeon.worldId === this.ready.worldId) this.host.enter(this.ready.worldId, this.ready.difficulty ?? 0);
      return;
    }
    if (dungeon.myClears >= dungeon.clearsPerReset) {
      this.host.say(dungeon.kind === 'weekly' ? CLEARED_WEEK_LINE : CLEARED_TODAY_LINE);
      return;
    }
    this.host.enter(dungeon.worldId, this.difficulties.get(dungeon.worldId) ?? 0);
  }

  /**
   * A difficulty pressed: solo, it is the one Enter asks for; a party's leader, the one the check asks for, and while his
   * check of this dungeon is open, the check is asked again at it (the World starts it over); a member hears the rule.
   */
  private pickDifficulty(dungeon: DungeonEntry, index: number): void {
    const party = this.host.party();
    if (party.inParty && !party.isLeader) {
      // on the Rankings tab a member looks at that difficulty's board; the party's choice stays the leader's
      if (this.tab === 'rankings') {
        this.viewed.set(dungeon.worldId, index);
        this.drawDetails();
        this.drawRankings();
      } else {
        this.host.say(ONLY_LEADER_DIFFICULTY_LINE);
      }
      return;
    }
    this.difficulties.set(dungeon.worldId, index);
    if (party.inParty && this.ready.open && this.ready.worldId === dungeon.worldId && (this.ready.difficulty ?? 0) !== index) {
      this.host.readyCheck(dungeon.worldId, index);
    }
    this.drawDetails();
    this.drawRankings();
  }

  // ---- the tabs and the rankings (2026-12-16)

  private showTab(tab: DungeonTab): void {
    if (tab === 'rankings') this.rankFailed = null; // pressing the tab again after no answer asks again
    this.tab = tab;
    this.drawTabs();
    this.drawDetails(); // a member's buttons are his to look with on the Rankings tab
    this.drawRankings();
  }

  private lookingAsMember(): boolean {
    const party = this.host.party();
    return this.tab === 'rankings' && party.inParty && !party.isLeader;
  }

  private drawTabs(): void {
    for (const [tab, button] of this.tabButtons) button.setAttribute('aria-selected', String(tab === this.tab));
    const part = (id: string) => this.window.element.querySelector<HTMLElement>(`[data-control="${id}"]`)!;
    part('WIDC_STATIC3').hidden = this.tab !== 'team';
    part('WIDC_LISTBOX2').hidden = this.tab !== 'team';
    part('WIDC_CUSTOM2').hidden = this.tab !== 'rankings';
    this.boardTitle.hidden = this.tab !== 'rankings';
  }

  /** The chosen dungeon's and difficulty's board, or why there is none yet; asks for it when it is not here. */
  private drawRankings(): void {
    if (this.tab !== 'rankings') return;
    const dungeon = this.current();
    if (dungeon === undefined) {
      this.boardTitle.textContent = '';
      this.window.setContent('WIDC_CUSTOM2', this.span('hud-dungeons-rank-note', 'No dungeons right now.'));
      return;
    }
    const difficulty = this.difficultyOf(dungeon.worldId);
    const name = this.difficultyName(dungeon.worldId, difficulty);
    this.boardTitle.textContent = `Best times: ${dungeon.name}${name !== '' ? ` (${name})` : ''}`;
    const key = `${dungeon.worldId}:${difficulty}`;
    const board = this.boards.get(key);
    if (board === undefined) {
      const failed = this.rankFailed === key;
      this.window.setContent('WIDC_CUSTOM2', this.span('hud-dungeons-rank-note', failed ? RANK_NO_ANSWER : RANK_LOADING));
      if (!failed) this.wantRank();
      return;
    }
    const mine = board.mine === null ? this.span('hud-dungeons-rank-none', RANK_NO_OWN) : this.rankRow(board.mine, true);
    mine.dataset.rankMine = '';
    let rest: HTMLElement;
    if (board.top.length === 0) {
      rest = this.span('hud-dungeons-rank-note', RANK_NO_CLEARS);
    } else {
      rest = this.doc.createElement('div');
      rest.className = 'hud-dungeons-rank-top';
      rest.append(...board.top.slice(0, RANK_ROWS).map((entry) => this.rankRow(entry, entry.playerId === board.mine?.playerId)));
    }
    this.window.setContent('WIDC_CUSTOM2', mine, rest);
  }

  /** A board's row: rank, name, job, grade, time; the own one highlighted. */
  private rankRow(entry: DungeonRankEntry, own: boolean): HTMLElement {
    const row = this.doc.createElement('div');
    row.className = 'hud-dungeons-rank-row';
    row.dataset.player = String(entry.playerId);
    row.toggleAttribute('data-own', own);
    const jobName = this.host.jobName(entry.job);
    const deaths = `${entry.deaths} ${entry.deaths === 1 ? 'death' : 'deaths'}`;
    row.title = [entry.name, jobName, `Lv ${entry.level}`, deaths].filter((part) => part !== '').join(', ');
    row.append(
      this.span('hud-dungeons-rank-number', `#${entry.rank}`, 'rank'),
      this.span('hud-dungeons-rank-name', entry.name, 'player'),
      this.jobIcons(entry.job, entry.level, jobName),
      this.gradeMark(entry.grade),
      this.span('hud-dungeons-rank-time', rankTime(entry.seconds), 'time'),
    );
    return row;
  }

  /** V15's job icons as the Messenger draws them: a master's or hero's mark, then the job's. */
  private jobIcons(job: number, level: number, jobName: string): HTMLElement {
    const icons = this.span('hud-dungeons-rank-job', '', 'job');
    icons.setAttribute('role', 'img');
    icons.setAttribute('aria-label', jobName);
    const frames = jobFrames(job, level);
    for (const frame of [frames.type, frames.job]) {
      const at = frame === null ? null : playerDataFrame(frame);
      if (at === null) continue;
      const icon = this.span('hud-dungeons-rank-icon');
      icon.dataset.frame = String(frame);
      icon.style.backgroundImage = themeUrl(this.art, 'icon_PlayerData.dds');
      icon.style.width = `${at.size}px`;
      icon.style.height = `${at.size}px`;
      icon.style.backgroundPosition = `-${at.x}px -${at.y}px`;
      icons.append(icon);
    }
    return icons;
  }

  /** The grade in the grade screen's letters (gradeArt.ts), small, on a dark ground; "-" for a run without one. */
  private gradeMark(grade: DungeonRankEntry['grade']): HTMLElement {
    const mark = this.span('hud-dungeons-rank-grade', '', 'grade');
    if (grade === null) {
      mark.textContent = '-';
      return mark;
    }
    mark.dataset.grade = grade;
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', `Grade ${grade}`);
    const layout = gradeLayout(grade);
    const canvas = this.doc.createElement('canvas');
    const width = Math.ceil((layout.right - layout.left) * GRADE_EM) + 4;
    const height = Math.ceil(layout.cap * GRADE_EM) + 4;
    canvas.width = width * GRADE_SHARP;
    canvas.height = height * GRADE_SHARP;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    if (ctx !== null) {
      const baseline = (layout.cap * GRADE_EM + 2) * GRADE_SHARP;
      for (let i = 0; i < grade.length; i++) drawGradeLetter(ctx, grade, i, canvas.width / 2, baseline, GRADE_EM * GRADE_SHARP);
    }
    mark.append(canvas);
    return mark;
  }

  /** The board the tab shows and still lacks; null when none is wanted. */
  private wantedRank(): { key: string; worldId: number; difficulty: number } | null {
    const dungeon = this.current();
    if (!this.window.isOpen || this.tab !== 'rankings' || dungeon === undefined) return null;
    const difficulty = this.difficultyOf(dungeon.worldId);
    const key = `${dungeon.worldId}:${difficulty}`;
    return this.boards.has(key) || this.rankFailed === key ? null : { key, worldId: dungeon.worldId, difficulty };
  }

  /** Asks for the board shown: at once, or when 600 ms have passed since the last ask. */
  private wantRank(): void {
    const wanted = this.wantedRank();
    if (wanted === null || this.rankAsked === wanted.key) return;
    this.rankAsked = null; // another board: the one asked before is not waited for
    this.stopRankTimer();
    const wait = this.rankAskedAt + RANK_GAP_MS - this.now();
    if (wait > 0) this.rankLater(wait, () => this.wantRank());
    else this.sendRank(wanted, 1);
  }

  private sendRank(wanted: { key: string; worldId: number; difficulty: number }, tries: number): void {
    this.rankAsked = wanted.key;
    this.rankAskedAt = this.now();
    this.host.rank(wanted.worldId, wanted.difficulty);
    this.rankLater(RANK_WAIT_MS, () => {
      this.rankAsked = null;
      if (this.wantedRank()?.key !== wanted.key) return;
      if (tries < RANK_TRIES) {
        this.sendRank(wanted, tries + 1);
        return;
      }
      this.rankFailed = wanted.key;
      this.drawRankings();
    });
  }

  private rankLater(ms: number, run: () => void): void {
    const view = this.doc.defaultView ?? window;
    this.rankTimer = view.setTimeout(() => {
      this.rankTimer = undefined;
      run();
    }, ms);
  }

  private stopRankTimer(): void {
    if (this.rankTimer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.rankTimer);
    this.rankTimer = undefined;
  }

  /** Leave asks first: leaving is final. 2026-12-02: the goal list's Leave button (goalHud.ts) asks the same. */
  askLeave(): void {
    if (!this.run.inside || this.leaveConfirm.isOpen) return;
    this.leaveConfirm.open('center');
  }

  /** Enter "lights up for the leader" (the spec): a party's leader once every member is ready, a lone player with clears left. */
  private enterLit(): boolean {
    const party = this.host.party();
    const dungeon = this.current();
    // a party enters the dungeon of its ready check: with another row chosen Enter stays unlit
    if (party.inParty) return party.isLeader && this.ready.open && this.ready.canEnter && dungeon?.worldId === this.ready.worldId;
    return dungeon !== undefined && dungeon.myClears < dungeon.clearsPerReset;
  }

  /**
   * Unlit (`data-unlit`), Enter shows its disabled picture but still takes the press (which says why it can't go): not
   * `disabled` nor `aria-disabled`, as it is not.
   */
  private drawEnter(): void {
    this.window.button('WIDC_ENTER').toggleAttribute('data-unlit', !this.enterLit());
  }

  // ---- drawing

  private now(): number {
    return Date.now();
  }

  private remaining(dungeon: DungeonEntry): number {
    return dungeon.secondsToReset - Math.floor((this.now() - this.listAt) / 1000);
  }

  private draw(): void {
    const rows = this.dungeons.map((dungeon, index) => this.row(dungeon, index));
    this.window.setContent('WIDC_LISTBOX1', ...rows);
    this.resetCells = rows.map((row) => row.querySelector<HTMLElement>('[data-cell="reset"]')!);
    const members = this.ready.open ? this.ready.members.map((member) => this.memberRow(member)) : [];
    this.window.setContent('WIDC_LISTBOX2', ...members);
    const party = this.host.party();
    this.window.button('WIDC_READY').hidden = !party.inParty;
    this.window.button('WIDC_RETURN').hidden = this.returnWorldId === 0;
    this.window.button('WIDC_LEAVE').hidden = !this.run.inside;
    this.drawEnter();
    this.drawTabs();
    this.drawDetails();
    this.drawRankings();
    this.window.setText('WIDC_STATIC2', this.statusLine());
  }

  /** The clock's step: the countdown texts only, never the rows themselves (a click on a row is not lost to a rebuild). */
  private tick(): void {
    this.dungeons.forEach((dungeon, index) => {
      const cell = this.resetCells[index];
      if (cell !== undefined) cell.textContent = resetLine(dungeon.kind, this.remaining(dungeon));
    });
    this.drawEnter(); // a party joined or left meanwhile
    this.window.setText('WIDC_STATIC2', this.statusLine());
  }

  /** The name of a dungeon's difficulty; '' for a dungeon of one (the World's "Normal": not said). */
  private difficultyName(worldId: number, index: number): string {
    const choices = this.dungeons.find((d) => d.worldId === worldId)?.difficulties ?? [];
    return choices.length > 1 ? choices[index]?.name ?? '' : '';
  }

  private statusLine(): string {
    if (this.ready.open) {
      const left = Math.max(0, this.ready.secondsLeft - Math.floor((this.now() - this.readyAt) / 1000));
      const checkWorld = this.ready.worldId;
      const name = this.difficultyName(this.ready.worldId, this.ready.difficulty ?? 0);
      // with more than one dungeon the line says which dungeon the check is for
      const dungeonName = this.dungeons.length > 1 ? this.dungeons.find((d) => d.worldId === checkWorld)?.name ?? '' : '';
      return `Ready check${dungeonName !== '' ? `: ${dungeonName}` : ''}${name !== '' ? ` (${name})` : ''}: ${left} s${this.ready.canEnter ? ' - everyone is ready' : ''}`;
    }
    if (this.run.inside) {
      const parts = ['You are in the dungeon.'];
      if ((this.run.difficultyName ?? '') !== '') parts.push(`Difficulty: ${this.run.difficultyName}.`);
      const leaving = this.run.secondsToLeave - Math.floor((this.now() - this.runAt) / 1000);
      if (this.run.secondsToLeave > 0 && leaving > 0) parts.push(`Leaving in ${leaving} s.`);
      if (this.run.scrollsLeft !== null) parts.push(`Resurrection scrolls: ${this.run.scrollsLeft}.`);
      return parts.join(' ');
    }
    return this.dungeons.length === 0 ? 'No dungeons right now.' : '';
  }

  /** A dungeon's picture on `element`: its own, or the plain ground (`data-plain`) when the build has none. */
  private picture(element: HTMLElement, worldId: number): void {
    const url = this.art.url(dungeonPictureKey(worldId));
    if (url !== '') element.style.backgroundImage = `url(${JSON.stringify(url)})`;
    element.toggleAttribute('data-plain', url === '');
  }

  private span(className: string, text = '', cell?: string): HTMLElement {
    const span = this.doc.createElement('span');
    span.className = className;
    span.textContent = text;
    if (cell !== undefined) span.dataset.cell = cell;
    return span;
  }

  /**
   * owner 2026-12-07: "Clears left 1/2" as a badge, with a pip per clear the reset allows (gold: still left) and grey
   * (`data-none`) with none left. Its text stays "Clears left 1/2".
   */
  private clearsBadge(dungeon: DungeonEntry, cell?: string): HTMLElement {
    const left = Math.max(0, dungeon.clearsPerReset - dungeon.myClears);
    const badge = this.span('hud-dungeons-clears', '', cell);
    badge.append(this.span('hud-dungeons-clears-text', clearsLeftText(dungeon)));
    if (dungeon.clearsPerReset <= CLEARS_PIPS_MAX) {
      const pips = this.span('hud-dungeons-pips');
      pips.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < dungeon.clearsPerReset; i++) {
        const pip = this.span('hud-dungeons-pip');
        pip.toggleAttribute('data-on', i < left);
        pips.append(pip);
      }
      badge.append(pips);
    }
    badge.toggleAttribute('data-none', left <= 0);
    return badge;
  }

  private row(dungeon: DungeonEntry, index: number): HTMLElement {
    const row = this.doc.createElement('div');
    row.className = 'hud-dungeons-row';
    row.setAttribute('role', 'option');
    row.dataset.dungeon = String(dungeon.worldId);
    row.setAttribute('aria-selected', String(index === this.chosen));
    const thumb = this.span('hud-dungeons-thumb');
    this.picture(thumb, dungeon.worldId);
    const players = dungeon.minPlayers === dungeon.maxPlayers ? String(dungeon.minPlayers) : `${dungeon.minPlayers}-${dungeon.maxPlayers}`;
    row.append(
      thumb,
      this.span('hud-dungeons-name', dungeon.name, 'name'),
      this.span('hud-dungeons-level', levelText(dungeon.minLevel, dungeon.maxLevel), 'level'),
      this.span('hud-dungeons-players', `${players} players`, 'players'),
      this.clearsBadge(dungeon, 'clears'),
      this.span('hud-dungeons-reset', resetLine(dungeon.kind, this.remaining(dungeon)), 'reset'),
    );
    row.title = `${dungeon.name}: ${dungeon.kind === 'weekly' ? 'resets every Monday at 12:00 AM' : 'resets every day at 12:00 AM'}`;
    row.addEventListener('click', () => {
      // on a phone the tap that opened the window must not choose a row
      if (this.pressed) this.choose(index);
    });
    return row;
  }

  /** The chosen dungeon beside the list: its picture with its clears, its name and kind, its difficulties, its description. */
  private drawDetails(): void {
    const dungeon = this.current();
    if (dungeon === undefined) {
      this.window.setContent('WIDC_CUSTOM1');
      return;
    }
    const picture = this.span('hud-dungeons-picture');
    this.picture(picture, dungeon.worldId);
    picture.append(this.span('hud-dungeons-picture-name', dungeon.name), this.clearsBadge(dungeon));
    const about = this.span('hud-dungeons-about',
      `${dungeon.kind === 'weekly' ? 'Weekly' : 'Daily'} · ${levelText(dungeon.minLevel, dungeon.maxLevel)} · ${resetAtText(dungeon.kind)}`);
    const nodes: HTMLElement[] = [picture, about];
    // the difficulties when there is a choice (a dungeon of one, the World's "Normal", shows none)
    if (dungeon.difficulties.length > 1) {
      const party = this.host.party();
      const checked = this.difficultyOf(dungeon.worldId);
      const group = this.doc.createElement('div');
      group.className = 'hud-dungeons-difficulty';
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', 'Difficulty');
      dungeon.difficulties.forEach((difficulty, index) => {
        const button = this.doc.createElement('button');
        button.type = 'button';
        button.className = 'hud-dungeons-level-button';
        button.setAttribute('role', 'radio');
        button.setAttribute('aria-checked', String(index === checked));
        button.dataset.difficulty = String(index);
        button.dataset.name = difficulty.name.toLowerCase();
        // 2026-12-08: the name and, small under it, the level it needs ("Hard" / "Lv 120+")
        button.append(this.span('hud-dungeons-level-name', difficulty.name),
          this.span('hud-dungeons-level-min', levelText(difficulty.minLevel), 'difficulty-level'));
        button.title = difficultyText(difficulty); // 2026-12-07: the rates moved here from under the buttons
        // a member sees the leader's choice: his buttons are not his to press (a press still says why)
        button.toggleAttribute('data-locked', party.inParty && !party.isLeader && this.tab !== 'rankings');
        button.addEventListener('click', () => {
          if (this.pressed) this.pickDifficulty(dungeon, index);
        });
        group.append(button);
      });
      nodes.push(group);
    }
    // owner 2026-12-07: "a sentence described dungeon" under the difficulties, where the rates were
    if (dungeon.description !== '') nodes.push(this.span('hud-dungeons-description', dungeon.description));
    this.window.setContent('WIDC_CUSTOM1', ...nodes);
  }

  private memberRow(member: DungeonReadyMember): HTMLElement {
    const row = this.doc.createElement('div');
    row.dataset.member = String(member.playerId);
    const state = member.state === 'cannot' && member.reason !== '' ? member.reason : STATE_TEXT[member.state];
    row.append(this.cell('member', member.name, 0, 240), this.cell('state', state, 240, 410));
    row.dataset.state = member.state;
    return row;
  }

  private header(columns: ReadonlyArray<[string, string, number, number]>): HTMLElement {
    const header = this.doc.createElement('span');
    header.className = 'hud-dungeons-head';
    for (const [key, title, left, width] of columns) header.append(this.cell(key, title, left, width));
    return header;
  }

  private cell(key: string, text: string, left: number, width: number): HTMLElement {
    const cell = this.span('hud-dungeons-cell', text, key);
    cell.style.left = `${left}px`;
    cell.style.width = `${width}px`;
    return cell;
  }

  private choose(index: number): void {
    this.chosen = index;
    this.window.control('WIDC_LISTBOX1').querySelectorAll('[role="option"]').forEach((row, i) => {
      row.setAttribute('aria-selected', String(i === index));
    });
    this.drawEnter();
    this.drawDetails();
    this.drawRankings();
  }

  // ---- the clock

  /** One step a second while open: the countdowns, and the list again when a reset is reached. */
  private schedule(): void {
    if (!this.window.isOpen || this.timer !== undefined) return;
    const view = this.doc.defaultView ?? window;
    this.timer = view.setTimeout(() => {
      this.timer = undefined;
      if (!this.window.isOpen) return;
      this.tick();
      if (!this.asked && this.dungeons.some((dungeon) => this.remaining(dungeon) <= 0)) {
        this.asked = true;
        this.host.ask();
      }
      this.schedule();
    }, 1000);
  }

  private stop(): void {
    if (this.timer !== undefined) (this.doc.defaultView ?? window).clearTimeout(this.timer);
    this.timer = undefined;
    this.stopRankTimer();
    this.rankAsked = null;
  }
}
