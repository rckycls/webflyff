// 2026-12-09 (bot service part 2; owner: "Dont make more than 1 bot do the same habit at the same time"): the habit
// book the manager keeps for every bot: one bot per habit per area, and the same habit starts once a minute at most.
import { describe, expect, it } from 'vitest';
import { HabitBook, START_GAP_MS } from '../../src/habits/book';

const MIN = 60_000;

function book() {
  let t = 0;
  const b = new HabitBook(() => t);
  return { b, at: (ms: number) => { t = ms; } };
}

describe('HabitBook', () => {
  it('one bot per habit per area', () => {
    const { b, at } = book();
    expect(b.ask('a', 'stand', 'X', 10 * MIN)).toBe(true);
    // past the start gap, a's hold still on
    at(2 * MIN);
    expect(b.ask('b', 'stand', 'X', MIN / 2)).toBe(false);
    expect(b.held()).toBe(1);
  });

  it('another habit in the same area is fine', () => {
    const { b } = book();
    expect(b.ask('a', 'stand', 'X', MIN)).toBe(true);
    expect(b.ask('b', 'sit', 'X', MIN)).toBe(true);
    expect(b.held()).toBe(2);
  });

  it('server-wide, the same habit starts once a minute', () => {
    const { b, at } = book();
    expect(START_GAP_MS).toBe(60_000);
    expect(b.ask('a', 'stand', 'X', 10 * MIN)).toBe(true);
    at(30_000);
    expect(b.ask('b', 'stand', 'Y', MIN)).toBe(false);
    // a refused ask does not move the clock
    at(61_000);
    expect(b.ask('b', 'stand', 'Y', MIN)).toBe(true);
    at(100_000);
    expect(b.ask('c', 'stand', 'Z', MIN)).toBe(false);
    at(121_000);
    expect(b.ask('c', 'stand', 'Z', MIN)).toBe(true);
  });

  it('a bot holds one habit: a new ask lets the old one go', () => {
    const { b, at } = book();
    expect(b.ask('a', 'stand', 'X', 10 * MIN)).toBe(true);
    expect(b.ask('a', 'sit', 'Y', 10 * MIN)).toBe(true);
    expect(b.held()).toBe(1);
    at(2 * MIN);
    // its stand in X was let go
    expect(b.ask('b', 'stand', 'X', MIN)).toBe(true);
  });

  it('a hold ends by itself after its time', () => {
    const { b, at } = book();
    expect(b.ask('a', 'stand', 'X', 2 * MIN)).toBe(true);
    at(2 * MIN - 1);
    expect(b.ask('b', 'stand', 'X', MIN)).toBe(false);
    expect(b.held()).toBe(1);
    at(2 * MIN);
    expect(b.held()).toBe(0);
    expect(b.ask('b', 'stand', 'X', MIN)).toBe(true);
  });

  it('done frees the area at once', () => {
    const { b, at } = book();
    expect(b.ask('a', 'npc', 'X', 10 * MIN)).toBe(true);
    b.done('a');
    expect(b.held()).toBe(0);
    at(START_GAP_MS);
    expect(b.ask('b', 'npc', 'X', MIN)).toBe(true);
    // done for a bot holding nothing does nothing
    b.done('nobody');
    expect(b.held()).toBe(1);
  });
});
