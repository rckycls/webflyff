import { describe, expect, it } from 'vitest';
import { LinePicker, ShoutClock, ShoutFullWatch, TalkTimer } from '../src/talk';

const MIN = 60_000;

describe('ShoutClock (2026-11-24: one shout every 3-5 minutes across the programs)', () => {
  it('a program with every shouter shouts every 3-5 minutes', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 1);
    expect(clock.due()).toBe(false);
    t = 3 * MIN;
    expect(clock.due()).toBe(true);
    expect(clock.due()).toBe(false);
    t = 6 * MIN - 1;
    expect(clock.due()).toBe(false);
    t = 6 * MIN;
    expect(clock.due()).toBe(true);
  });

  it('a program with half of the shouters shouts half as often (6-10 minutes), so together it stays 3-5', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0.999999, () => t, 0.5);
    t = 10 * MIN - 1000;
    expect(clock.due()).toBe(false);
    t = 10 * MIN;
    expect(clock.due()).toBe(true);
  });

  it('takes its own gap from the settings (owner 2026-11-24: a busier chat), in seconds', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 1, [40, 100]);
    t = 39_000;
    expect(clock.due()).toBe(false);
    t = 40_000;
    expect(clock.due()).toBe(true);
    const late = new ShoutClock(() => 0.999999, () => t, 1, [40, 100]);
    t = 40_000 + 99_000;
    expect(late.due()).toBe(false);
    t = 40_000 + 100_000;
    expect(late.due()).toBe(true);
  });

  it('a program with no shouters never shouts', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 0);
    t = 999 * MIN;
    expect(clock.due()).toBe(false);
  });
});

describe('LinePicker', () => {
  it('never says a line it said among its last 20', () => {
    const lines = Array.from({ length: 25 }, (_, i) => `line ${i}`);
    let r = 0;
    const picker = new LinePicker(() => { r = (r + 0.37) % 1; return r; });
    const said: string[] = [];
    for (let i = 0; i < 200; i++) said.push(picker.pick(lines)!);
    for (let i = 20; i < said.length; i++) expect(said.slice(i - 20, i)).not.toContain(said[i]);
  });

  it('with few lines, never the same twice in a row; none with no lines', () => {
    const picker = new LinePicker(() => 0);
    const said = [picker.pick(['a', 'b']), picker.pick(['a', 'b']), picker.pick(['a', 'b'])];
    expect(said).toEqual(['a', 'b', 'a']);
    expect(picker.pick([])).toBeUndefined();
  });
});

describe('TalkTimer (a Vietnamese speaker\'s small talk)', () => {
  it('talks every 8-20 minutes when a player is near; with nobody near it waits and asks again', () => {
    let t = 0;
    const timer = new TalkTimer(() => 0, () => t);
    expect(timer.due(true)).toBe(false);
    t = 8 * MIN;
    expect(timer.due(false)).toBe(false);
    t = 8 * MIN + 1;
    expect(timer.due(true)).toBe(true);
    expect(timer.due(true)).toBe(false);
    t = 16 * MIN + 1;
    expect(timer.due(true)).toBe(true);
  });
});

describe('ShoutFullWatch (a Full Shout is an SM mode: SM_SHOUT15 4, SM_SHOUT30 5, SM_SHOUT001 24)', () => {
  it('on for the seconds the server gives, from one mode or from the list at login; off at 0', () => {
    let t = 0;
    const w = new ShoutFullWatch(() => t);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smMode', smType: 5, seconds: 100 } as never);
    expect(w.on()).toBe(true);
    t = 100_000;
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smModeAll', modes: [{ type: 0, seconds: 50 }, { type: 24, seconds: 60 }] } as never);
    expect(w.on()).toBe(true);
    w.onMessage({ type: 'smMode', smType: 24, seconds: 0 } as never);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smMode', smType: 0, seconds: 999 } as never);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smModeAll', modes: [{ type: 0, seconds: 50 }] } as never);
    expect(w.on()).toBe(false);
  });
});
