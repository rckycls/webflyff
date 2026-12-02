// custom (owner 2026-12-02, the daily dungeon's goals and timer; docs/2026-12-02-dungeon-goals.md): what DUNGEON_GOAL puts
// on the screen while inside a run, in its world (`activeGoal`), under the windows as Neuz draws its world's lines:
//
//   the timer       top centre, 110 px down, "Elapsed time 00:03:25": V15's Secret Room time (CWndWorld::OnDraw,
//                   WndWorld.cpp, `m_dwRemainTime`: centred, y 110, white outlined 0xff990099, the guild combat text
//                   font), the siege's count-down's look (style.css `.hud-dungeon-timer`); it ticks here from the World's
//                   seconds, frozen after the clear. Under the target bar (56 px) and its buffs.
//   the goal list   at the left, in the quest quick info's text (questTracker.ts: yellow title, white rows, outlined): the
//                   dungeon's name and "Goal n of m", the goal's title in bold, one row per monster kind ("Kill Crasher
//                   2/4", a done row green with a tick); after the clear the title ("Dungeon cleared") and the clear time.
//                   The phone puts it where the quest tracker stands (under the status window), which hides meanwhile.
//                   Its top follows what is open at the left over it (`placeUnder`: the status window, the party's
//                   quick view, which opens under it and grows 34 px a member), so that no window covers it.
//   Leave           (owner 2026-12-02, "add leave dungeon button") under the rows (the phone: beside the list's top
//                   right), V15's ButtLeave.bmp (the party window's): the Dungeons window's Leave question (`leave`),
//                   always in sight inside a run. Yes ends the
//                   run for this player (no coming back) and the World sends them to the dungeon's SetLeavePos (Flaris).
//                   The panel takes no press; the button alone does.
//
// The rows go in as text, never as markup.

import type { UiArt } from '../hud/art';
import { pictureButton } from '../hud/button';
import { activeGoal, clearTimeText, elapsedSeconds, goalHeader, goalRows, timerText } from './dungeonGoal';
import type { DungeonGoalState } from './dungeonGoal';

export class GoalHud {
  readonly timer: HTMLElement;
  readonly panel: HTMLElement;
  /** The Leave button, kept under the rows whenever they are drawn again. */
  readonly leaveButton: HTMLButtonElement;
  private drawn = '';
  private placed: number | null = null;

  /** `leave`: the Leave question (dungeonWindow.ts `askLeave`). */
  constructor(art: UiArt, leave: () => void, private readonly doc: Document = document) {
    this.leaveButton = pictureButton(doc, art, 'ButtLeave.bmp', { left: 0, top: 0, width: 72, height: 20 }, 72, leave);
    this.leaveButton.classList.add('dungeon-goal-leave');
    this.leaveButton.setAttribute('aria-label', 'Leave the dungeon');
    this.leaveButton.title = 'Leave the dungeon';
    this.timer = doc.createElement('div');
    this.timer.className = 'hud-dungeon-timer';
    this.timer.setAttribute('role', 'timer');
    this.timer.hidden = true;
    this.panel = doc.createElement('div');
    this.panel.className = 'hud-dungeon-goals';
    this.panel.setAttribute('role', 'status');
    this.panel.hidden = true;
  }

  /** Whether the timer and the list show. */
  get shown(): boolean {
    return !this.panel.hidden;
  }

  /**
   * Each frame: the goal (`state`) in the world `worldId` at the clock `now` (ms, the clock of the goal's `receivedAt`);
   * `dungeonName` the run's name from the dungeon list, if known; `moverName` a monster's name, null when unknown.
   */
  update(
    state: DungeonGoalState, worldId: number | undefined, now: number, dungeonName: string | undefined,
    moverName: (id: number) => string | null,
  ): void {
    const goal = activeGoal(state, worldId);
    if (goal === null) {
      this.timer.hidden = true;
      this.panel.hidden = true;
      return;
    }
    const seconds = elapsedSeconds(goal, now);
    const time = timerText(seconds);
    if (this.timer.textContent !== time) this.timer.textContent = time;
    this.timer.hidden = false;
    this.panel.hidden = false;
    const header = goalHeader(goal, dungeonName);
    const rows = goalRows(goal, moverName);
    const cleared = goal.running ? null : clearTimeText(goal.elapsed);
    const key = JSON.stringify([header, goal.title, rows, cleared, goal.running]);
    if (key === this.drawn) return;
    this.drawn = key;
    const line = (className: string, text: string): HTMLElement => {
      const element = this.doc.createElement('div');
      element.className = className;
      element.textContent = text;
      return element;
    };
    const children: HTMLElement[] = [line('dungeon-goal-header', header), line('dungeon-goal-title', goal.title)];
    for (const row of rows) {
      const element = this.doc.createElement('div');
      element.className = row.done ? 'dungeon-goal-row done' : 'dungeon-goal-row';
      element.dataset.monster = String(row.monster);
      const text = this.doc.createElement('span');
      text.className = 'dungeon-goal-text';
      text.textContent = row.done ? `✓ ${row.text}` : row.text;
      const count = this.doc.createElement('span');
      count.className = 'dungeon-goal-count';
      count.textContent = row.count;
      element.append(text, count);
      children.push(element);
    }
    if (cleared !== null) children.push(line('dungeon-goal-cleared', cleared));
    this.panel.toggleAttribute('data-cleared', !goal.running);
    this.panel.replaceChildren(...children, this.leaveButton);
  }

  /**
   * The list's top: `bottom` px down the HUD layer (the bottom of the windows open at the left over it), the style's
   * gap under it; null: the style's own place (under the status window).
   */
  placeUnder(bottom: number | null): void {
    if (bottom === this.placed) return;
    this.placed = bottom;
    if (bottom === null) this.panel.style.removeProperty('--dungeon-goals-top');
    else this.panel.style.setProperty('--dungeon-goals-top', `${bottom}px`);
  }

  dispose(): void {
    this.timer.remove();
    this.panel.remove();
  }
}
