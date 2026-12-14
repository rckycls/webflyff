import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { LongWalk } from '../src/longWalk';

/** A bot that walks `speed` metres a step to the last point sent, as its rules do. */
function walker(random = () => 0.5) {
  const sent: Vec3[] = [];
  const bot = { pos: [0, 0, 0] as Vec3, to: null as Vec3 | null };
  const walk = new LongWalk((to) => { sent.push(to); bot.to = to; }, random);
  const run = (steps: number, speed = 0.1) => {
    let stood = 0;
    for (let i = 0; i < steps; i++) {
      if (bot.to === null) stood++;
      else {
        const dx = bot.to[0] - bot.pos[0], dz = bot.to[2] - bot.pos[2], d = Math.hypot(dx, dz);
        if (d <= speed) { bot.pos = bot.to; bot.to = null; }
        else bot.pos = [bot.pos[0] + (dx / d) * speed, 0, bot.pos[2] + (dz / d) * speed];
      }
      walk.step(bot.pos, bot.to);
    }
    return stood;
  };
  const start = (goal: Vec3) => walk.start(goal, bot.pos, bot.to);
  return { bot, sent, run, start };
}

describe('LongWalk', () => {
  it('walks a long leg in pieces of a click, without a stop between two, to the very end', () => {
    const w = walker();
    w.start([100, 0, 0]);
    expect(w.run(999)).toBe(0);
    w.run(10);
    expect(w.bot.pos).toEqual([100, 0, 0]);
    expect(w.sent.length).toBeLessThanOrEqual(5);
    let from = 0;
    for (const [x] of w.sent) { expect(x - from).toBeLessThanOrEqual(34); from = x; }
  });

  it('sends a short walk and a stop as they are', () => {
    const w = walker();
    w.start([8, 0, 0]);
    w.run(20);
    w.start(w.bot.pos); // stand here
    expect(w.sent).toEqual([[8, 0, 0], w.bot.pos]);
  });

  it('does not tell the World again while the same walk goes well, and does when the bot is stuck', () => {
    const w = walker();
    w.start([20, 0, 0]);
    w.run(50);
    w.start([20, 0, 0]);
    expect(w.sent).toHaveLength(1);
    w.start([20, 0, 0]); // no way made since it was last asked
    expect(w.sent).toHaveLength(2);
  });

  it('lets go of a walk that something else ended or took over', () => {
    for (const to of [null, [50, 0, 50] as Vec3]) {
      const w = walker();
      w.start([100, 0, 0]);
      w.run(50);
      w.bot.to = to;
      w.run(300);
      expect(w.sent).toHaveLength(1);
    }
  });
});
