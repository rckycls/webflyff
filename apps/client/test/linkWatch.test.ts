import { describe, expect, it } from 'vitest';
import { BACK_ANSWER_MS, DEAD_AFTER_MS, LinkWatch, PROBE_AFTER_MS } from '../src/net/linkWatch';
import { fakeClock } from './helpers/fakeChannel';

function setup() {
  const clock = fakeClock(0);
  const page = { shown: true, back: (): void => {} };
  const seen = { probes: [] as number[], dead: [] as number[] };
  const watch = new LinkWatch(clock, {
    visible: () => page.shown, online: () => true,
    onBack: (callback) => { page.back = callback; return () => { page.back = () => {}; }; },
  }, () => { seen.probes.push(clock.now()); }, () => { seen.dead.push(clock.now()); });
  watch.start();
  return { clock, page, seen, watch };
}

describe('LinkWatch: the client\'s dead-link timeout (2026-12-12, lag batch 1)', () => {
  it('asks after 7 s of silence and gives up after 15', () => {
    const s = setup();
    s.clock.advance(PROBE_AFTER_MS);
    expect(s.seen).toEqual({ probes: [PROBE_AFTER_MS], dead: [] });
    s.clock.advance(DEAD_AFTER_MS - PROBE_AFTER_MS);
    expect(s.seen).toEqual({ probes: [PROBE_AFTER_MS], dead: [DEAD_AFTER_MS] });
    s.clock.advance(60_000);
    expect(s.seen.dead).toHaveLength(1);
    expect(s.clock.pending()).toBe(0);
  });

  it('keeps a link that is heard from', () => {
    const s = setup();
    for (let i = 0; i < 20; i++) {
      s.clock.advance(5000);
      s.watch.heard();
    }
    expect(s.seen).toEqual({ probes: [], dead: [] });
  });

  it('does not count the silence of a hidden page', () => {
    const s = setup();
    s.page.shown = false;
    s.clock.advance(120_000);
    expect(s.seen).toEqual({ probes: [], dead: [] });
  });

  it('asks at once when the page comes back, and gives the answer a few seconds', () => {
    const s = setup();
    s.page.shown = false;
    s.clock.advance(120_000);
    s.page.shown = true;
    s.page.back();
    expect(s.seen.probes).toEqual([120_000]);
    s.clock.advance(BACK_ANSWER_MS);
    expect(s.seen.dead).toEqual([120_000 + BACK_ANSWER_MS]);
  });

  it('does not blame the network for a page that was held back', () => {
    const s = setup();
    let skipped = 0;
    const real = s.clock.now;
    s.clock.now = () => real() + skipped;
    skipped = 60_000; // one long frame: the next check runs a minute late
    s.clock.advance(1000);
    expect(s.seen.dead).toEqual([]);
  });

  it('stop ends it', () => {
    const s = setup();
    s.watch.stop();
    s.clock.advance(60_000);
    expect(s.seen).toEqual({ probes: [], dead: [] });
    expect(s.clock.pending()).toBe(0);
  });
});
