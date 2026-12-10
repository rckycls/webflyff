// 2026-12-09 (bot service part 2): one habit at a time through the habit book, for a role: the ask, its answer (one that
// comes after `end` is let go) and the hold. The town roles (stand breaks, AFK) and the farm role (breaks, sitting,
// emotes) ask through it.
import type { Vec3 } from '@flyffweb/protocol';
import type { RoleIo } from '../roles/types';
import type { HabitKind } from './book';

export class HabitAsk {
  private id = 0;
  private holding = false;
  /** Asked, no answer yet: the bot stays as it is. */
  waiting = false;

  constructor(private readonly io: RoleIo) {}

  ask(habit: HabitKind, at: Vec3, holdMs: number, then: (ok: boolean) => void): void {
    const id = ++this.id;
    this.waiting = true;
    this.io.habit(habit, at, holdMs, (ok) => {
      if (id !== this.id) return;
      this.waiting = false;
      this.holding = ok;
      then(ok);
    });
  }

  /** The habit is over, or the role: the book is told (a hold, or an ask still waiting for its answer). */
  end(): void {
    this.id++;
    if (this.waiting || this.holding) this.io.habitDone();
    this.waiting = false;
    this.holding = false;
  }
}
