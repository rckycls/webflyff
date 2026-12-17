// custom (owner 2026-12-01, the daily dungeon): the dungeon windows' owner. It holds the Dungeons window and the ready
// check's prompt, routes the World's dungeon snapshots (DUNGEON_LIST, _READY, _CHEST, _RUN: always under the own player's
// id) to them, and sends the player's answers through the session.
//
//   DUNGEON_LIST   the window's list (and the dungeons' names for the prompt)
//   DUNGEON_READY  the window's party column; for a member who has not answered, the prompt (the leader has none: his
//                  Ready check button asked it); a closed check closes the prompt
//   DUNGEON_RUN    the window's Leave button and status. The World sends it before the teleport lands and not again after
//                  the arrival, so the world screen keeps the last one across a world change (`run`, given back to the next
//                  HUD) and the revive window reads it: with no scroll left "Revive here" is greyed (`scrollsExhausted`).
//                  A countdown that starts (after the clear) is said once in the chat too: "Leaving the dungeon in 90 s."
//   DUNGEON_CHEST  the chest window (chestWindow.ts): an offer opens it, a result reveals the chests. A player who reconnects
//                  may hear a result with no offer before it: the window then opens straight into the revealed state
//   DUNGEON_GOAL   (2026-12-02) the elapsed time at the top and the goal list at the left (goalHud.ts), in the run's world;
//                  kept across a world change as the run is (`setGoal`): the World sends it right after the REPLACE. The
//                  dungeons' names (the list's) are the world screen's (`names`), so the next world's HUD still has them
//   DUNGEON_BOSS   (2026-12-06, Dark Ivillis) a boss of the run appeared: "<boss> has appeared!" in the chat and, for 3 s,
//                  big in the middle of the screen (bossBanner.ts)
//   DUNGEON_LOOT   (2026-12-08) what each member of the clear got from a chest: a small green line in the chat (lootLine.ts),
//                  "You got a Fire Ring +7 from a Bronze Chest"; the own one once the chest window has opened the chest
//   DUNGEON_GRADE  (2026-12-15) the run's grade, right before the chest offer: the grade's screen (gradeScreen.ts), which then
//                  shows the chests in place of the window; closed before the pick, the window takes them over
//   DUNGEON_RANK   (2026-12-16) the window's Rankings tab: a dungeon's and difficulty's best times
//
// 2026-12-06: the difficulty. The window asks the ready check and the entry at the one chosen; the prompt says the check's
// ("Lead wants to enter Dark Ivillis (Hard). Are you ready?"), from the list's difficulties; the run keeps its own.

import type { DungeonDifficulty, DungeonGrade, DungeonMessage, DungeonChestPeekState } from '@flyffweb/protocol';
import type { WorldSession } from '../WorldSession';
import type { UiArt } from '../hud/art';
import { BossBanner, bossLine } from './bossBanner';
import { ChestWindow } from './chestWindow';
import { NO_GOAL, goalStateOf } from './dungeonGoal';
import type { DungeonGoalState } from './dungeonGoal';
import { GoalHud } from './goalHud';
import { GradeScreen } from './gradeScreen';
import type { GradeScreenHost } from './gradeScreen';
import { lootColor, lootLine } from './lootLine';
import { DungeonWindow } from './dungeonWindow';
import type { DungeonHost, DungeonRunInfo } from './dungeonWindow';
import { ReadyPrompt } from './readyPrompt';

export type DungeonChestMessage = Extract<DungeonMessage, { type: 'dungeonChest' }>;

/** What the HUD needs of the world screen. */
export interface DungeonHudHost {
  session: Pick<WorldSession, 'sendDungeonList' | 'sendDungeonReadyCheck' | 'sendDungeonReadyAnswer' | 'sendDungeonEnter'
    | 'sendDungeonReturn' | 'sendDungeonLeave' | 'sendDungeonChestPick' | 'sendDungeonRank' | 'sendDungeonChestPeek'>;
  /** The own player's party: in one, and its leader. */
  party(): { inParty: boolean; isLeader: boolean };
  /** A line in the chat. */
  say(text: string): void;
  /** 2026-12-08: a system line in the chat window in `color` (the chests' green loot lines); absent: `say`. */
  announce?(text: string, color: number): void;
  /** The own player's id (the ready check lists members by it). */
  ownPlayerId(): number;
  /** The catalog's name of an item (the chest's "You got ..." line). */
  itemName(itemId: number): string;
  /** 2026-12-02: a monster's name (the game data's movers), null when unknown: the goal list's rows. */
  moverName(id: number): string | null;
  /** 2026-12-16: a job's name (the Rankings tab's icons' tooltips). */
  jobName(job: number): string;
  /** 2026-12-02: the dungeons' names by world id, kept by the host across world changes (none: the HUD's own). */
  names?: Map<number, string>;
  /** 2026-12-15: the share pictures of a run whose grade just came (gradePictures.ts). */
  gradePictures(grade: DungeonGrade): ReturnType<GradeScreenHost['pictures']>;
}

export const NO_RUN: DungeonRunInfo = { inside: false, worldId: 0, scrollsLeft: null, secondsToLeave: 0 };

/** The chat line when the run's countdown starts. */
export const leavingLine = (seconds: number): string => `Leaving the dungeon in ${seconds} s.`;

export class DungeonHud {
  readonly window: DungeonWindow;
  readonly prompt: ReadyPrompt;
  readonly chest: ChestWindow;
  /** custom (owner 2026-12-16, chest peek): the offer's peek state, for the window when the grade's screen is closed. */
  private peeked: DungeonChestPeekState | null = null;
  /** 2026-12-15: the grade's screen. */
  readonly grade: GradeScreen;
  private readonly names: Map<number, string>;
  /** 2026-12-06: the dungeons' difficulties by world id (the list's). */
  private readonly difficulties = new Map<number, readonly DungeonDifficulty[]>();
  /** 2026-12-06: the boss's line in the middle of the screen. */
  readonly boss: BossBanner;
  /** 2026-12-02: the timer and the goal list, and the goal they show. */
  readonly goal: GoalHud;
  private goalState: DungeonGoalState = NO_GOAL;
  private pendingReady: Extract<DungeonMessage, { type: 'dungeonReady'; open: true }> | null = null;
  private run: DungeonRunInfo = NO_RUN;
  private readonly host: DungeonHost;

  constructor(art: UiArt, private readonly hostOf: DungeonHudHost, doc: Document = document) {
    const session = hostOf.session;
    this.names = hostOf.names ?? new Map();
    this.goal = new GoalHud(art, () => this.window.askLeave(), doc); // its Leave asks as the window's does
    this.boss = new BossBanner(doc);
    this.host = {
      ask: () => session.sendDungeonList(),
      readyCheck: (worldId, difficulty) => session.sendDungeonReadyCheck(worldId, difficulty),
      enter: (worldId, difficulty) => session.sendDungeonEnter(worldId, difficulty),
      returnToRun: () => session.sendDungeonReturn(),
      leave: () => session.sendDungeonLeave(),
      answer: (ready) => session.sendDungeonReadyAnswer(ready),
      pick: (slot) => session.sendDungeonChestPick(slot),
      rank: (worldId, difficulty) => session.sendDungeonRank(worldId, difficulty),
      jobName: (job) => hostOf.jobName(job),
      peek: (slot) => session.sendDungeonChestPeek(slot),
      party: () => hostOf.party(),
      say: (text) => hostOf.say(text),
    };
    this.window = new DungeonWindow(art, this.host, doc);
    this.prompt = new ReadyPrompt(art, (ready) => this.host.answer(ready), (worldId) => this.names.get(worldId) ?? 'a dungeon', doc);
    this.chest = new ChestWindow(art, this.host, (id) => hostOf.itemName(id), (text) => hostOf.say(text), doc);
    this.grade = new GradeScreen(art, {
      pick: (slot) => this.host.pick(slot),
      peek: (slot) => this.host.peek(slot),
      itemName: (id) => hostOf.itemName(id),
      say: (text) => hostOf.say(text),
      onWaiting: (secondsLeft) => {
        this.chest.offer(secondsLeft);
        if (this.peeked !== null) this.chest.peeks(this.peeked); // owner 2026-12-16, chest peek: the window takes them over too
      },
      pictures: (grade) => hostOf.gradePictures(grade),
    }, doc);
  }

  /** The window and the prompt, for the HUD's layer. */
  get elements(): HTMLElement[] {
    return [this.window.element, this.window.leaveConfirm.element, this.prompt.window.element, this.chest.element, this.grade.element];
  }

  /** 2026-12-02: the timer and the goal list, for the HUD's layer under the windows; 2026-12-06: and the boss's line. */
  get goalElements(): HTMLElement[] {
    return [this.goal.timer, this.goal.panel, this.boss.element];
  }

  /** Inside a run with no Scroll of Resurrection left: the revive window greys "Revive here". */
  get scrollsExhausted(): boolean {
    return this.run.inside && this.run.scrollsLeft === 0;
  }

  toggle(): void {
    this.window.toggle();
  }

  /** The run the last HUD knew (a world change builds a new HUD: the World does not send the run again on arrival). */
  setRun(run: DungeonRunInfo): void {
    this.run = run;
    this.window.setRun(run);
  }

  /** 2026-12-02: the goal the last HUD knew (as `setRun`: the World sends it before the arrival). */
  setGoal(goal: DungeonGoalState): void {
    this.goalState = goal;
  }

  /** 2026-12-02: each frame, in the world `worldId`: the timer ticks, the goal list follows the goal. */
  frame(worldId: number | undefined, now = Date.now()): void {
    const state = this.goalState;
    const name = state.inside ? this.names.get(state.worldId) : undefined;
    this.goal.update(state, worldId, now, name, (id) => this.hostOf.moverName(id));
  }

  handle(message: DungeonMessage): void {
    switch (message.type) {
      case 'dungeonList': {
        for (const dungeon of message.dungeons) {
          this.names.set(dungeon.worldId, dungeon.name);
          this.difficulties.set(dungeon.worldId, dungeon.difficulties);
        }
        this.window.setList(message.dungeons, message.returnWorldId);
        const pending = this.pendingReady;
        this.pendingReady = null;
        // a name still missing now is not asked for again: the prompt says 'a dungeon'
        if (pending !== null) this.ready(pending, true);
        return;
      }
      case 'dungeonReady': {
        if (!message.open) {
          this.pendingReady = null;
          this.prompt.close();
          this.window.setReady({ open: false });
          return;
        }
        this.ready(message);
        return;
      }
      case 'dungeonRun': {
        const before = this.run;
        this.setRun({
          inside: message.inside, worldId: message.worldId, scrollsLeft: message.scrollsLeft, secondsToLeave: message.secondsToLeave,
          receivedAt: Date.now(), difficulty: message.difficulty, difficultyName: message.difficultyName,
        });
        // the countdown's start, for a player without the window open (a later snapshot of the same countdown says nothing)
        const counting = (run: DungeonRunInfo) => run.inside && run.secondsToLeave > 0;
        if (counting(this.run) && !counting(before)) this.hostOf.say(leavingLine(this.run.secondsToLeave));
        if (!this.run.inside) this.grade.close(); // 2026-12-15
        return;
      }
      case 'dungeonGrade':
        this.chest.close();
        this.grade.show(message);
        return;
      case 'dungeonChest': {
        const chests = this.grade.isOpen ? this.grade : this.chest;
        if (message.phase === 'offer') {
          this.peeked = null;
          chests.offer(message.secondsLeft);
        } else if (message.phase === 'peek') {
          this.peeked = message; // owner 2026-12-16, chest peek
          chests.peeks(message);
        } else chests.result(message);
        return;
      }
      case 'dungeonGoal':
        this.setGoal(goalStateOf(message, Date.now()));
        return;
      case 'dungeonRank':
        this.window.setRank(message);
        return;
      case 'dungeonLoot': {
        const own = message.playerId === this.hostOf.ownPlayerId();
        const line = lootLine({
          own, name: message.name, kind: message.kind, itemName: this.hostOf.itemName(message.itemId), count: message.count,
          upgrade: message.upgrade, vip: message.vip,
        });
        const announce = () => {
          if (this.hostOf.announce) this.hostOf.announce(line, lootColor(own, message.vip));
          else this.hostOf.say(line);
        };
        // the own chest's line once it has opened (the 2 s shake keeps the surprise); the others' at once
        if (own) this.grade.whenRevealed(() => this.chest.whenRevealed(announce));
        else announce();
        return;
      }
      case 'dungeonBoss': {
        // the World's name of the boss (its MoverProp's); the game data's when the World sent none
        const name = message.name !== '' ? message.name : this.hostOf.moverName(message.monster) ?? 'A boss';
        const line = bossLine(name);
        this.hostOf.say(line);
        this.boss.show(line);
        return;
      }
    }
  }

  dispose(): void {
    this.boss.dispose();
    this.goal.dispose();
    this.prompt.dispose();
    this.grade.dispose();
    this.chest.dispose();
    this.window.dispose();
  }

  private ready(message: Extract<DungeonMessage, { type: 'dungeonReady'; open: true }>, listArrived = false): void {
    this.window.setReady(message);
    const own = this.hostOf.ownPlayerId();
    const mine = message.members.find((member) => member.playerId === own);
    // the prompt is for a member who has not answered; the leader asked the check himself
    if (message.leaderId === own || mine === undefined || mine.state !== 'waiting') {
      this.prompt.close();
      return;
    }
    if (!listArrived && (!this.names.has(message.worldId) || !this.difficulties.has(message.worldId))) {
      // the dungeon's name and difficulties are in the list: ask it, the prompt comes with it
      this.pendingReady = message;
      this.host.ask();
      return;
    }
    // a dungeon of one difficulty (the World's "Normal") does not say it
    const choices = this.difficulties.get(message.worldId) ?? [];
    const difficultyName = choices.length > 1 ? choices[message.difficulty]?.name ?? '' : '';
    this.prompt.open({ leaderName: message.leaderName, worldId: message.worldId, secondsLeft: message.secondsLeft, difficultyName });
  }
}
