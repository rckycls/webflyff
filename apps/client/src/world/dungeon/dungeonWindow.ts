// custom (owner 2026-12-01, the daily dungeon; docs/superpowers): the Dungeons window, from Start -> Extras. No window of
// Neuz's: it is built from V15's controls as the Party Finder is (hud/party/partyFinderWindow.ts), 448 x 336.
//
//   the list     the dungeons the World sends (DUNGEON_LIST): the name, "Lv 45-70", the players "1-4", "Not cleared" or
//                "Cleared" (clears this period against the clears a reset allows) and "Resets in 1 h 0 m", counting down;
//                when the countdown reaches 0 the list is asked again (a new day or week began)
//   the party    under the list while a ready check is open (DUNGEON_READY): each member and his state, or the reason a
//                member cannot go (state 3)
//   Ready check  the party leader's: asks the World for the check; a member, or a lone player in a party, hears the rule
//   Enter        solo: goes in (a cleared dungeon says so); a party's leader: goes in once every member is ready. It is
//                lit only then (a party's leader with every member ready, a lone player on a dungeon not cleared) and
//                drawn in its disabled state otherwise, still answering a press with its line
//   Return       only with a run to return to (the list's last number): back into it
//   Leave        only inside a run (DUNGEON_RUN): asks first in a Yes / No box (the Duel Request's layout), as leaving is
//                final; Yes takes the player out (2026-12-02: to the dungeon's SetLeavePos, Ivillis's Flaris). The goal
//                list at the left has the same button (goalHud.ts), always in sight inside a run
//
// The status line counts down the run's "Leaving in N s." from the moment the World sent it.
// The buttons are FlyffWeb's own pictures in V15's word-button template (scripts/drawDungeonButtons.ts, hud/ownIcons.ts).
// The phone: the window fitted whole, its rows taller for a finger (style.css).

import type { DungeonEntry, DungeonReadyMember, ReadyState } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { DUEL_CONFIRM } from '../hud/duel/duelWindows';
import { ResWindow } from '../hud/resWindow';
import type { ResLayout } from '../hud/resWindow';

/** What the window asks of the dungeon HUD (and what the other dungeon windows use). */
export interface DungeonHost {
  /** DUNGEON_LIST: the list again. */
  ask(): void;
  /** DUNGEON_READY_CHECK. */
  readyCheck(worldId: number): void;
  /** DUNGEON_ENTER. */
  enter(worldId: number): void;
  /** DUNGEON_RETURN. */
  returnToRun(): void;
  /** DUNGEON_LEAVE. */
  leave(): void;
  /** DUNGEON_READY_ANSWER. */
  answer(ready: boolean): void;
  /** DUNGEON_CHEST_PICK. */
  pick(slot: number): void;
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
    };

/** The player's run (a DUNGEON_RUN snapshot). */
export interface DungeonRunInfo {
  inside: boolean;
  worldId: number;
  scrollsLeft: number | null;
  secondsToLeave: number;
  /** The clock (ms) at which the World's snapshot arrived: `secondsToLeave` counts down from it (now when missing). */
  receivedAt?: number;
}

export const ONLY_LEADER_LINE = 'Only the party leader can start the ready check.';
export const CLEARED_TODAY_LINE = 'You have already cleared this dungeon today.';
export const CLEARED_WEEK_LINE = 'You have already cleared this dungeon this week.';
export const LEAVE_QUESTION = "Leave the dungeon? You can't come back to this run.";

/** The Leave button's question: the Duel Request's box (288 x 128, a text, Yes and No) with its own title. */
const LEAVE_CONFIRM = { ...DUEL_CONFIRM, title: 'Leave Dungeon' };

/** The columns: their key, their title, their left and width in the list (420 px across). */
const COLUMNS: ReadonlyArray<[string, string, number, number]> = [
  ['name', 'Dungeon', 0, 92], ['level', 'Level', 92, 74], ['players', 'Players', 166, 60], ['cleared', 'Status', 226, 74],
  ['reset', 'Resets', 300, 120],
];
const MEMBER_COLUMNS: ReadonlyArray<[string, string, number, number]> = [['member', 'Member', 0, 170], ['state', 'Ready', 170, 250]];

const READY_PICTURE = 'ui/buttready.png';
const STATE_TEXT: Readonly<Record<ReadyState, string>> = { waiting: 'Waiting', ready: 'Ready', notReady: 'Not ready', cannot: "Can't go" };

function layout(mobile: boolean): ResLayout {
  return {
    title: 'Dungeons',
    width: 448,
    height: 336,
    controls: [
      { kind: 'static', id: 'WIDC_STATIC1', rect: [8, 8, 428, 26], group: 'WndEditTile200.tga' },
      { kind: 'list', id: 'WIDC_LISTBOX1', rect: [8, 30, 428, 112], tile: 'WndEditTile00.tga' },
      { kind: 'static', id: 'WIDC_STATIC3', rect: [8, 116, 428, 134], group: 'WndEditTile200.tga' },
      { kind: 'list', id: 'WIDC_LISTBOX2', rect: [8, 138, 428, 238], tile: 'WndEditTile00.tga' },
      { kind: 'static', id: 'WIDC_STATIC2', rect: [8, 244, 428, 262] },
      { kind: 'button', id: 'WIDC_READY', rect: [24, 270, 120, 290], picture: READY_PICTURE, label: 'Ready check', quarter: 96 },
      { kind: 'button', id: 'WIDC_ENTER', rect: [132, 270, 204, 290], picture: 'ui/buttenter.png', label: 'Enter', quarter: 72 },
      { kind: 'button', id: 'WIDC_RETURN', rect: [216, 270, 288, 290], picture: 'ui/buttreturn.png', label: 'Return', quarter: 72 },
      { kind: 'button', id: 'WIDC_LEAVE', rect: [300, 270, 372, 290], picture: 'ui/buttleave.png', label: 'Leave', quarter: 72 },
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

export class DungeonWindow {
  readonly window: ResWindow;
  /** Leave's Yes / No box (its element goes in the windows' layer with the window's). */
  readonly leaveConfirm: ResWindow;
  private dungeons: DungeonEntry[] = [];
  private returnWorldId = 0;
  private chosen = 0;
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

  constructor(art: UiArt, private readonly host: DungeonHost, private readonly doc: Document = document) {
    const mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    const window = new ResWindow(layout(mobile), art, doc);
    window.frame.element.classList.add('hud-dungeons');
    window.frame.element.toggleAttribute('data-phone', mobile);
    window.frame.overBag = true;
    window.frame.rememberAs = 'APP_DUNGEONS';
    window.frame.element.addEventListener('pointerdown', () => { this.pressed = true; }, true);
    window.setContent('WIDC_STATIC1', this.header(COLUMNS));
    window.setContent('WIDC_STATIC3', this.header(MEMBER_COLUMNS));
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

  /** The party's ready check (open: false closes it). */
  setReady(ready: DungeonReadyInfo): void {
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
    this.host.readyCheck(dungeon.worldId);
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
      // the leader goes in once the World says every member is ready
      if (this.ready.open && this.ready.canEnter) this.host.enter(this.ready.worldId);
      return;
    }
    if (dungeon.myClears >= dungeon.clearsPerReset) {
      this.host.say(dungeon.kind === 'weekly' ? CLEARED_WEEK_LINE : CLEARED_TODAY_LINE);
      return;
    }
    this.host.enter(dungeon.worldId);
  }

  /** Leave asks first: leaving is final. 2026-12-02: the goal list's Leave button (goalHud.ts) asks the same. */
  askLeave(): void {
    if (!this.run.inside || this.leaveConfirm.isOpen) return;
    this.leaveConfirm.open('center');
  }

  /** Enter "lights up for the leader" (the spec): a party's leader once every member is ready, a lone player on a dungeon not cleared. */
  private enterLit(): boolean {
    const party = this.host.party();
    if (party.inParty) return party.isLeader && this.ready.open && this.ready.canEnter;
    const dungeon = this.current();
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
    this.window.setText('WIDC_STATIC2', this.statusLine());
  }

  /** The clock's step: the countdown texts only, never the rows themselves (a click on a row is not lost to a rebuild). */
  private tick(): void {
    this.dungeons.forEach((dungeon, index) => {
      const cell = this.resetCells[index];
      if (cell !== undefined) cell.textContent = `Resets in ${resetText(this.remaining(dungeon))}`;
    });
    this.drawEnter(); // a party joined or left meanwhile
    this.window.setText('WIDC_STATIC2', this.statusLine());
  }

  private statusLine(): string {
    if (this.ready.open) {
      const left = Math.max(0, this.ready.secondsLeft - Math.floor((this.now() - this.readyAt) / 1000));
      return `Ready check: ${left} s${this.ready.canEnter ? ' - everyone is ready' : ''}`;
    }
    if (this.run.inside) {
      const parts = ['You are in the dungeon.'];
      const leaving = this.run.secondsToLeave - Math.floor((this.now() - this.runAt) / 1000);
      if (this.run.secondsToLeave > 0 && leaving > 0) parts.push(`Leaving in ${leaving} s.`);
      if (this.run.scrollsLeft !== null) parts.push(`Resurrection scrolls: ${this.run.scrollsLeft}.`);
      return parts.join(' ');
    }
    return this.dungeons.length === 0 ? 'No dungeons right now.' : '';
  }

  private row(dungeon: DungeonEntry, index: number): HTMLElement {
    const row = this.doc.createElement('div');
    row.setAttribute('role', 'option');
    row.dataset.dungeon = String(dungeon.worldId);
    row.setAttribute('aria-selected', String(index === this.chosen));
    const values: Readonly<Record<string, string>> = {
      name: dungeon.name,
      level: `Lv ${dungeon.minLevel}-${dungeon.maxLevel}`,
      players: dungeon.minPlayers === dungeon.maxPlayers ? String(dungeon.minPlayers) : `${dungeon.minPlayers}-${dungeon.maxPlayers}`,
      cleared: dungeon.myClears >= dungeon.clearsPerReset ? 'Cleared' : 'Not cleared',
      reset: `Resets in ${resetText(this.remaining(dungeon))}`,
    };
    for (const [key, , left, width] of COLUMNS) row.append(this.cell(key, values[key] ?? '', left, width));
    row.title = `${dungeon.name}: ${dungeon.kind === 'weekly' ? 'resets weekly' : 'resets daily'}`;
    row.addEventListener('click', () => {
      // on a phone the tap that opened the window must not choose a row
      if (this.pressed) this.choose(index);
    });
    return row;
  }

  private memberRow(member: DungeonReadyMember): HTMLElement {
    const row = this.doc.createElement('div');
    row.dataset.member = String(member.playerId);
    const state = member.state === 'cannot' && member.reason !== '' ? member.reason : STATE_TEXT[member.state];
    row.append(this.cell('member', member.name, 0, 170), this.cell('state', state, 170, 250));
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
    const cell = this.doc.createElement('span');
    cell.className = 'hud-dungeons-cell';
    cell.dataset.cell = key;
    cell.textContent = text;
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
  }
}
