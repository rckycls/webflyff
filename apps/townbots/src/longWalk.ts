// 2026-12-14 (lag and reconnect batch 2): how a bot's walk is told to the World. A player's walks are as long as a click
// reaches; a bot's leg can be a hundred metres and more. Since batch 1 a phone puts a player it does not draw at the end
// of its walk at once (`farMovers.ts`), so a bot on a long leg would stand far ahead of where the World has it until the
// next word of it. So a long walk goes out in pieces of a click's length, the next asked a little before the last one
// ends (the bot never stops between two), and a walk asked again while it goes well is not sent again: every DESTPOS
// goes to everyone near the bot.
import type { Vec3 } from '@flyffweb/protocol';
import { groundDistance } from '@flyffweb/client/src/world/autoplay/targets';

/** A piece's length, drawn for each piece so that bots walking together do not all send at once (m). */
const PIECE_M: readonly [number, number] = [20, 30];
/** The next piece is asked this near the end of the last (m). */
const NEXT_AT_M = 4;
/** Places this near each other are the same (m). */
const SAME_M = 0.5;
/** The way it must have made since the walk was last asked for, for a walk asked again to count as going well (m). */
const GOES_WELL_M = 2;

export class LongWalk {
  private goal: Vec3 | null = null;
  private piece: Vec3 = [0, 0, 0];
  private askedFrom: Vec3 = [0, 0, 0];

  /** `send` starts a straight walk and tells the World (`botWalkTo`). */
  constructor(private readonly send: (to: Vec3) => void, private readonly random: () => number = Math.random) {}

  /** A walk to `goal`; the bot is at `pos`, and its rules walk it to `to` (null: to no point). */
  start(goal: Vec3, pos: Vec3, to: Vec3 | null): void {
    const goesWell = this.goal !== null && this.under(to) && groundDistance(goal, this.goal) <= SAME_M
      && groundDistance(pos, this.askedFrom) >= GOES_WELL_M;
    this.askedFrom = [pos[0], pos[1], pos[2]];
    if (goesWell) return;
    this.goal = [goal[0], goal[1], goal[2]];
    this.next(pos);
  }

  /** Once a rules step: the next piece when the last is nearly walked. A walk that something else ended is let go. */
  step(pos: Vec3, to: Vec3 | null): void {
    if (this.goal === null) return;
    if (!this.under(to)) this.goal = null;
    else if (this.piece !== this.goal && groundDistance(pos, this.piece) <= NEXT_AT_M) this.next(pos);
  }

  private under(to: Vec3 | null): boolean {
    return to !== null && groundDistance(to, this.piece) <= SAME_M;
  }

  private next(pos: Vec3): void {
    const goal = this.goal!, d = groundDistance(pos, goal);
    const m = PIECE_M[0] + this.random() * (PIECE_M[1] - PIECE_M[0]), t = m / d;
    // the last piece ends at the goal itself, with no short rest left over
    this.piece = d <= m + 2 * NEXT_AT_M ? goal
      : [pos[0] + (goal[0] - pos[0]) * t, pos[1] + (goal[1] - pos[1]) * t, pos[2] + (goal[2] - pos[2]) * t];
    this.send(this.piece);
  }
}
