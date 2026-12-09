// 2026-12-09 (bot service part 2): how a bot asks the habit book. Under the bot service the manager holds the one book
// for every worker (`RemoteHabits`: an ask goes up, the answer comes back by its id); an answer that does not come in
// 5 s (the manager restarting, its queue busy) is a no, and the bot carries on with something else. `LocalHabits`: a
// book of its own (one program, no manager).
import type { FromWorker } from '../worker/protocol';
import type { HabitBook, HabitKind } from './book';

/** An ask with no answer in this long is refused (ms). */
export const ANSWER_MS = 5_000;

export interface HabitGate {
  /** Asks the book; `answer` is called once, with the book's word or (no answer in time) a no. */
  ask(account: string, habit: HabitKind, area: string, holdMs: number, answer: (ok: boolean) => void): void;
  /** The bot's habit is over. */
  done(account: string): void;
}

export class RemoteHabits implements HabitGate {
  private nextId = 1;
  private readonly waiting = new Map<number, { account: string; at: number; answer: (ok: boolean) => void }>();

  constructor(private readonly post: (m: FromWorker) => void, private readonly now: () => number) {}

  ask(account: string, habit: HabitKind, area: string, holdMs: number, answer: (ok: boolean) => void): void {
    const id = this.nextId++;
    this.waiting.set(id, { account, at: this.now(), answer });
    this.post({ type: 'habit', id, account, habit, area, holdMs });
  }

  done(account: string): void {
    this.post({ type: 'habitDone', account });
  }

  /** The manager's answer to ask `id` (a late one, or a second, is ignored). */
  onAnswer(id: number, ok: boolean): void {
    const asked = this.waiting.get(id);
    if (asked === undefined) return;
    this.waiting.delete(id);
    asked.answer(ok);
  }

  /** Asks with no answer in time are refused; the manager is told the habit is over, so a late yes holds nothing. */
  tick(): void {
    const now = this.now();
    for (const [id, asked] of this.waiting) {
      if (now - asked.at < ANSWER_MS) continue;
      this.waiting.delete(id);
      this.done(asked.account);
      asked.answer(false);
    }
  }
}

export class LocalHabits implements HabitGate {
  constructor(private readonly book: HabitBook) {}

  ask(account: string, habit: HabitKind, area: string, holdMs: number, answer: (ok: boolean) => void): void {
    answer(this.book.ask(account, habit, area, holdMs));
  }

  done(account: string): void {
    this.book.done(account);
  }
}
