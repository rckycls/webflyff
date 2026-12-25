import { describe, expect, it } from 'vitest';
import { ClientDiag, FIRST_WINDOW_S, MAX_ERRORS, WINDOW_S } from '../src/diag/clientDiag';
import type { DiagOverlay } from '../src/diag/clientDiag';
import { FrameStats } from '../src/diag/frameStats';
import { RUN_KEY, RunMark } from '../src/diag/runMark';

describe('FrameStats', () => {
  it('counts frames by how long they took, the freezes and the longest', () => {
    const stats = new FrameStats();
    for (const ms of [16.7, 16.7, 21, 33.3, 45, 80, 200, 600, 1500, 0, -1, Number.NaN]) stats.add(ms);
    const w = stats.take();
    expect(w.hist).toEqual([2, 1, 1, 1, 1, 1, 1, 1]);
    expect(w).toMatchObject({ frames: 9, freezes: 1, worst: 1500 });
    expect(w.ms).toBeCloseTo(2512.7, 1);
    expect(stats.take()).toMatchObject({ frames: 0, ms: 0 });
  });
});

function memory(): Pick<Storage, 'getItem' | 'setItem'> & { text: string | null } {
  return { text: null, getItem() { return this.text; }, setItem(_key, value) { this.text = value; } };
}

describe('RunMark', () => {
  it('says how the run before ended: first, clean, shown or hidden', () => {
    const storage = memory();
    let now = 1_000_000;
    const run = (): RunMark => new RunMark(storage, () => now);

    const one = run();
    expect(one.begin(false)).toEqual({ last: 'first', lastSec: 0, lastWorld: false });
    now += 90_000;
    one.enteredWorld();
    one.beat(); // and then it crashed on screen

    const two = run();
    expect(two.begin(false)).toEqual({ last: 'shown', lastSec: 90, lastWorld: true });
    now += 20_000;
    two.setHidden(true); // and the phone took it back in the background

    const three = run();
    expect(three.begin(false)).toEqual({ last: 'hidden', lastSec: 20, lastWorld: false });
    now += 5_000;
    three.end(); // closed

    const four = run();
    expect(four.begin(false)).toEqual({ last: 'clean', lastSec: 5, lastWorld: false });
    four.end();
    four.resume(); // back from the back-forward cache, then killed
    expect(run().begin(false).last).toBe('shown');
    expect(JSON.parse(storage.text!)).toMatchObject({ w: false, e: false });
  });

  it('is a first visit with no storage or a broken mark, and never throws', () => {
    expect(new RunMark(null, () => 1).begin(false).last).toBe('first');
    const storage = memory();
    storage.text = '{broken';
    expect(new RunMark(storage, () => 1).begin(false).last).toBe('first');
    const full = { getItem: () => null, setItem: () => { throw new Error('full'); } };
    const mark = new RunMark(full, () => 1);
    expect(mark.begin(false).last).toBe('first');
    mark.beat();
    expect(RUN_KEY).toBe('flyffweb.run');
  });
});

interface Sent { k: string; p: string; a?: string; n: number; t: number; d: Record<string, unknown> }

function setup(): { diag: ClientDiag; sent: Sent[]; overlay: DiagOverlay; page: { now: number; hidden: boolean; online: boolean; step: number | undefined } } {
  const page = { now: 0, hidden: false, online: true, step: 2 as number | undefined };
  const sent: Sent[] = [];
  const diag = new ClientDiag({
    send: (body) => { sent.push(JSON.parse(body) as Sent); },
    now: () => page.now, hidden: () => page.hidden, online: () => page.online,
    video: () => ({ step: page.step, cap: 60 }),
  }, '0123abcd');
  const overlay: DiagOverlay = {
    onError: null, onFrame: null,
    snapshot: () => ({ cpuMs: 4.26, jsHeapBytes: 80 * 1_048_576, gpuBytes: 190 * 1_048_576, drawCalls: 370, triangles: 350_000 }),
  };
  diag.attach(overlay, { width: 1280, height: 591 });
  return { diag, sent, overlay, page };
}
/** `seconds` of frames, each `ms` long. */
function play(t: ReturnType<typeof setup>, seconds: number, ms = 20): void {
  for (let n = 0; n < (seconds * 1000) / ms; n++) {
    t.page.now += ms;
    t.overlay.onFrame!(ms / 1000);
  }
}

describe('ClientDiag', () => {
  it('reports the first minute in a world apart, then every five minutes of play', () => {
    const t = setup();
    t.overlay.onFrame!(0.02); // the lobby: nothing counts before a world
    t.diag.worldOpening('Webby', false);
    t.overlay.onFrame!(9); // the frame across the world's opening is not counted
    play(t, FIRST_WINDOW_S);
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]).toMatchObject({ k: 'fps', p: '0123abcd', a: 'Webby', n: 0 });
    expect(t.sent[0]!.d).toMatchObject({
      sec: 60, frames: 3000, hist: [0, 3000, 0, 0, 0, 0, 0, 0], freezes: 0, worst: 20, step: 2, cap: 60, first: true,
      cpu: 4.3, heap: 80, gpuMb: 190, draws: 370, tris: 350_000, bw: 1280, bh: 591,
    });
    play(t, WINDOW_S - 1);
    expect(t.sent).toHaveLength(1);
    play(t, 1);
    expect(t.sent).toHaveLength(2);
    expect(t.sent[1]!.d).toMatchObject({ sec: 300, frames: 15000 });
    expect(t.sent[1]!.d.first).toBeUndefined();
  });

  it('does not count the frame across a hidden page as a freeze, nor the hidden time as play', () => {
    const t = setup();
    t.diag.worldOpening('Webby', false);
    t.overlay.onFrame!(0.02);
    play(t, 10);
    t.page.hidden = true;
    t.diag.visibilityChanged();
    t.page.now += 600_000;
    t.page.hidden = false;
    t.diag.visibilityChanged();
    t.overlay.onFrame!(600); // the first frame back
    play(t, FIRST_WINDOW_S - 10);
    expect(t.sent[0]!.d).toMatchObject({ sec: 60, freezes: 0, worst: 20 });
  });

  it('reports a drop with what the page knew, and the reconnect that got back in', () => {
    const t = setup();
    t.diag.worldOpening('Webby', false);
    t.overlay.onFrame!(0.02);
    play(t, 30);
    t.page.hidden = true;
    t.diag.visibilityChanged();
    t.page.now += 5_000;
    t.page.hidden = false;
    t.diag.visibilityChanged();
    t.page.online = false;
    t.diag.dropped('The connection to the server was lost.');
    expect(t.sent[0]).toMatchObject({ k: 'drop', a: 'Webby' });
    // hidden: it was hidden 5 s before, within the grace
    expect(t.sent[0]!.d).toEqual({ text: 'The connection to the server was lost.', hidden: true, online: false, sec: 35, part: 30, fps: 50, heap: 80 });
    t.diag.dropped('again'); // not in a world any more
    play(t, 100); // the frozen picture behind the box is no play
    t.page.now += 4_000;
    // 2026-12-25 (review): an entry that fails before the world draws is the same drop going on: no report, no new drop
    t.diag.worldOpening('Webby', true);
    t.diag.dropped('The world server did not answer.');
    t.diag.worldOpening('Webby', true);
    t.diag.worldEnded('The world server did not answer.');
    expect(t.sent).toHaveLength(1);
    // "back" is said when the world draws again, with the time since the one drop
    t.diag.worldOpening('Webby', true);
    expect(t.sent).toHaveLength(1);
    t.overlay.onFrame!(0.02);
    t.overlay.onFrame!(0.02);
    expect(t.sent).toHaveLength(2);
    expect(t.sent[1]).toMatchObject({ k: 'back', d: { ms: 104_000, n: 1 } });
    t.overlay.onFrame!(0.02);
    expect(t.sent).toHaveLength(2);
    // a drop after that is a new one
    t.diag.dropped('The connection to the server was lost.');
    expect(t.sent[2]).toMatchObject({ k: 'drop' });
    t.diag.worldOpening('Webby', true);
    t.overlay.onFrame!(0.02);
    t.overlay.onFrame!(0.02);
    expect(t.sent[3]).toMatchObject({ k: 'back', d: { n: 2 } });
  });

  it('counts a drop noticed just after a long-hidden page is shown again as hidden (a phone unlocked)', () => {
    const t = setup();
    t.diag.worldOpening('Webby', false);
    t.overlay.onFrame!(0.02);
    play(t, 30);
    t.page.hidden = true;
    t.diag.visibilityChanged();
    t.page.now += 600_000;
    t.page.hidden = false;
    t.diag.visibilityChanged();
    t.page.now += 1_000;
    t.diag.dropped('The connection to the server was lost.');
    expect(t.sent[0]!.d).toMatchObject({ hidden: true });
  });

  it('marks a world that never came on screen as early, and reports nothing when the player leaves', () => {
    const t = setup();
    t.diag.worldOpening('Webby', false);
    t.diag.worldEnded('The world server did not answer.');
    expect(t.sent[0]!.d).toMatchObject({ text: 'The world server did not answer.', early: true });
    t.diag.worldOpening('Webby', false);
    t.diag.worldEnded();
    t.diag.worldOpening('Webby', false); // a new login is no reconnect
    expect(t.sent).toHaveLength(1);
  });

  it('reports each different error once, the first few, cut short', () => {
    const t = setup();
    t.overlay.onError!('TypeError: x is undefined');
    t.overlay.onError!('TypeError: x is undefined');
    t.diag.error('y'.repeat(500));
    for (let n = 0; n < 10; n++) t.diag.error(`error ${n}`);
    expect(t.sent).toHaveLength(MAX_ERRORS);
    expect(t.sent[0]).toMatchObject({ k: 'error', d: { text: 'TypeError: x is undefined', world: false } });
    expect((t.sent[1]!.d.text as string).length).toBe(200);
    expect(t.sent[0]!.a).toBeUndefined(); // nobody logged in yet
  });

  it('leaves out an account the website would refuse, and survives a send that throws', () => {
    const page = { now: 0 };
    const bodies: string[] = [];
    const diag = new ClientDiag({
      send: (body) => { bodies.push(body); throw new Error('no network'); },
      now: () => page.now, hidden: () => false, online: () => true, video: () => ({ step: undefined, cap: 0 }),
    }, '0123abcd');
    diag.worldOpening('bad name!', false);
    diag.start({ gpu: 'Mali-G52', mem: undefined });
    expect(JSON.parse(bodies[0]!)).toEqual({ k: 'start', p: '0123abcd', n: 0, t: 0, d: { gpu: 'Mali-G52' } });
  });
});
