// custom (owner 2026-12-01, the daily dungeon): the dungeon windows' owner. It holds the Dungeons window and the ready
// check's prompt, routes the World's dungeon snapshots (DUNGEON_LIST, _READY, _CHEST, _RUN: always under the own player's
// id) to them, and sends the player's answers through the session.
//
//   DUNGEON_LIST   the window's list (and the dungeons' names for the prompt)
//   DUNGEON_READY  the window's party column; for a member who has not answered, the prompt (the leader has none: his
//                  Ready check button asked it); a closed check closes the prompt
//   DUNGEON_RUN    the window's Leave button and status. The World sends it before the teleport lands and not again after
//                  the arrival, so the world screen keeps the last one across a world change (`run`, given back to the next
//                  HUD) and the revive window reads it: with no scroll left "Revive here" is greyed (`scrollsExhausted`)
//   DUNGEON_CHEST  not shown here: `onChest` is the seam the chest window (chestWindow.ts) is wired to. A player who
//                  reconnects may hear a result with no offer before it, so every chest message goes there

import type { DungeonMessage } from '@flyffweb/protocol';
import type { WorldSession } from '../WorldSession';
import type { UiArt } from '../hud/art';
import { DungeonWindow } from './dungeonWindow';
import type { DungeonHost, DungeonRunInfo } from './dungeonWindow';
import { ReadyPrompt } from './readyPrompt';

export type DungeonChestMessage = Extract<DungeonMessage, { type: 'dungeonChest' }>;

/** What the HUD needs of the world screen. */
export interface DungeonHudHost {
  session: Pick<WorldSession, 'sendDungeonList' | 'sendDungeonReadyCheck' | 'sendDungeonReadyAnswer' | 'sendDungeonEnter'
    | 'sendDungeonReturn' | 'sendDungeonLeave' | 'sendDungeonChestPick'>;
  /** The own player's party: in one, and its leader. */
  party(): { inParty: boolean; isLeader: boolean };
  /** A line in the chat. */
  say(text: string): void;
  /** The own player's id (the ready check lists members by it). */
  ownPlayerId(): number;
}

export const NO_RUN: DungeonRunInfo = { inside: false, worldId: 0, scrollsLeft: null, secondsToLeave: 0 };

export class DungeonHud {
  readonly window: DungeonWindow;
  readonly prompt: ReadyPrompt;
  /** The chest window's seam (Task 9): every dungeonChest message. */
  onChest: (message: DungeonChestMessage) => void = () => {};
  private readonly names = new Map<number, string>();
  private pendingReady: Extract<DungeonMessage, { type: 'dungeonReady'; open: true }> | null = null;
  private run: DungeonRunInfo = NO_RUN;
  private readonly host: DungeonHost;

  constructor(art: UiArt, private readonly hostOf: DungeonHudHost, doc: Document = document) {
    const session = hostOf.session;
    this.host = {
      ask: () => session.sendDungeonList(),
      readyCheck: (worldId) => session.sendDungeonReadyCheck(worldId),
      enter: (worldId) => session.sendDungeonEnter(worldId),
      returnToRun: () => session.sendDungeonReturn(),
      leave: () => session.sendDungeonLeave(),
      answer: (ready) => session.sendDungeonReadyAnswer(ready),
      pick: (slot) => session.sendDungeonChestPick(slot),
      party: () => hostOf.party(),
      say: (text) => hostOf.say(text),
    };
    this.window = new DungeonWindow(art, this.host, doc);
    this.prompt = new ReadyPrompt(art, (ready) => this.host.answer(ready), (worldId) => this.names.get(worldId) ?? 'a dungeon', doc);
  }

  /** The window and the prompt, for the HUD's layer. */
  get elements(): HTMLElement[] {
    return [this.window.element, this.prompt.window.element];
  }

  /** The host the chest window uses (its pick). */
  get chestHost(): DungeonHost {
    return this.host;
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

  handle(message: DungeonMessage): void {
    switch (message.type) {
      case 'dungeonList': {
        for (const dungeon of message.dungeons) this.names.set(dungeon.worldId, dungeon.name);
        this.window.setList(message.dungeons, message.returnWorldId);
        const pending = this.pendingReady;
        this.pendingReady = null;
        if (pending !== null) this.ready(pending);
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
      case 'dungeonRun':
        this.setRun({
          inside: message.inside, worldId: message.worldId, scrollsLeft: message.scrollsLeft, secondsToLeave: message.secondsToLeave,
        });
        return;
      case 'dungeonChest':
        this.onChest(message);
        return;
    }
  }

  dispose(): void {
    this.prompt.dispose();
    this.window.dispose();
  }

  private ready(message: Extract<DungeonMessage, { type: 'dungeonReady'; open: true }>): void {
    this.window.setReady(message);
    const own = this.hostOf.ownPlayerId();
    const mine = message.members.find((member) => member.playerId === own);
    // the prompt is for a member who has not answered; the leader asked the check himself
    if (message.leaderId === own || mine === undefined || mine.state !== 'waiting') {
      this.prompt.close();
      return;
    }
    if (!this.names.has(message.worldId)) {
      // the dungeon's name is in the list: ask it, the prompt comes with it
      this.pendingReady = message;
      this.host.ask();
      return;
    }
    this.prompt.open({ leaderName: message.leaderName, worldId: message.worldId, secondsLeft: message.secondsLeft });
  }
}
