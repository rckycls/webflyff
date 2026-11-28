// custom (owner 2026-11-28, Quiz Event): the game's poller of /api/quiz/public (world/quiz/quizWatch.ts): the chat's
// announcement lines once per id per tab, the HUD icon's countdown on the server's clock, and how often it asks.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Answer, QuizEventView, QuizPublicView } from '../src/site/vipApi';
import { QUIZ_FAST_POLL_MS, QUIZ_POLL_MS, QuizWatch, clockText } from '../src/world/quiz/quizWatch';

const MANILA = 8 * 3_600_000;
/** Epoch ms of a Manila wall time on 2026-11-28 (UTC+8, no daylight saving). */
const manila = (h: number, m: number, s = 0): number => Date.UTC(2026, 10, 28, h, m, s) - MANILA;

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => { map.set(key, value); } };
}

const SCHEDULE = [{ time: '07:00', label: 'morning' }, { time: '15:00', label: 'afternoon' }, { time: '23:00', label: 'evening' }];
const view = (over: Partial<QuizPublicView> = {}): QuizPublicView => ({
  serverNow: manila(14, 50), enabled: true, schedule: SCHEDULE, event: null, announcements: [], ...over,
});
const event = (over: Partial<QuizEventView> = {}): QuizEventView => ({
  id: 7, status: 'open', label: 'afternoon', announceAt: manila(14, 45), startAt: manila(15, 0), quizStartsAt: manila(15, 0, 15),
  registered: 3, humanWinners: null, endedAt: null, ...over,
});
const SOON = { id: 11, kind: 'soon' as const, text: 'The Quiz Event starts in 15 minutes! Open the Quiz window to join.', at: manila(14, 45) };
const END = { id: 12, kind: 'end' as const, text: 'The Quiz Event is over: 5 winners!', at: manila(15, 2) };

function apiOf(answer: () => QuizPublicView) {
  return { quizPublic: vi.fn(async () => ({ ok: true, value: answer() }) as Answer<QuizPublicView>) };
}

afterEach(() => vi.useRealTimers());

describe('QuizWatch', () => {
  it('prints each announcement once, across polls and a reload in the same tab', async () => {
    const storage = memoryStorage();
    let answer = view({ event: event(), announcements: [SOON] });
    const api = apiOf(() => answer);
    const said: string[] = [];
    const watch = new QuizWatch(api, () => 5_000, storage);
    watch.onAnnouncement = (text) => said.push(text);
    await watch.poll();
    await watch.poll();
    expect(said).toEqual([SOON.text]);
    // the end comes: only it is new
    answer = view({ serverNow: manila(15, 2, 5), event: event({ status: 'done', endedAt: manila(15, 2) }), announcements: [SOON, END] });
    await watch.poll();
    expect(said).toEqual([SOON.text, END.text]);
    // a reload in the same tab: a new watch on the same sessionStorage says nothing again
    const reloaded = new QuizWatch(api, () => 9_000, storage);
    const saidAgain: string[] = [];
    reloaded.onAnnouncement = (text) => saidAgain.push(text);
    await reloaded.poll();
    expect(saidAgain).toEqual([]);
    // another tab (its own sessionStorage) gets the end, still news; not the "soon" of an event no longer open
    const other = new QuizWatch(api, () => 9_000, memoryStorage());
    const saidThere: string[] = [];
    other.onAnnouncement = (text) => saidThere.push(text);
    await other.poll();
    expect(saidThere).toEqual([END.text]);
    // no storage at all (blocked): still once per watch
    const blocked = new QuizWatch(api, () => 9_000, null);
    const saidBlocked: string[] = [];
    blocked.onAnnouncement = (text) => saidBlocked.push(text);
    await blocked.poll();
    await blocked.poll();
    expect(saidBlocked).toEqual([END.text]);
  });

  // review round 1: a tab opened later hears only what is still news
  it('says a soon only while its event is open, and an end only under 10 minutes old', async () => {
    const heard = async (answer: QuizPublicView): Promise<string[]> => {
      const said: string[] = [];
      const watch = new QuizWatch(apiOf(() => answer), () => 0, memoryStorage());
      watch.onAnnouncement = (text) => said.push(text);
      await watch.poll();
      return said;
    };
    // open: the soon is news
    expect(await heard(view({ serverNow: manila(14, 55), event: event(), announcements: [SOON] }))).toEqual([SOON.text]);
    // running: "begins in 15 minutes" is not
    expect(await heard(view({ serverNow: manila(15, 0, 30), event: event({ status: 'running' }), announcements: [SOON] }))).toEqual([]);
    // a soon written well before the open event's announcement is not that event's
    expect(await heard(view({ serverNow: manila(14, 50), event: event(), announcements: [{ ...SOON, at: manila(14, 20) }] }))).toEqual([]);
    // an end 9:59 old is news; 10:00 old is not; a cancel and a missed the same
    const ended = event({ status: 'done', endedAt: END.at });
    expect(await heard(view({ serverNow: END.at + 599_999, event: ended, announcements: [SOON, END] }))).toEqual([END.text]);
    expect(await heard(view({ serverNow: END.at + 600_000, event: ended, announcements: [SOON, END] }))).toEqual([]);
    const cancel = { id: 13, kind: 'cancel' as const, text: 'The Quiz Event was cancelled this round.', at: manila(14, 45) };
    const missed = { id: 14, kind: 'missed' as const, text: 'The Quiz Event could not start this round.', at: manila(15, 3) };
    expect(await heard(view({ serverNow: manila(14, 50), event: event({ status: 'cancelled', endedAt: manila(14, 45) }), announcements: [cancel] })))
      .toEqual([cancel.text]);
    expect(await heard(view({ serverNow: manila(15, 20), event: event({ status: 'missed', endedAt: manila(15, 3) }), announcements: [missed] })))
      .toEqual([]);
    // what was not said is not said later either (it is marked as heard)
    let answer = view({ serverNow: manila(15, 0, 30), event: event({ status: 'running' }), announcements: [SOON] });
    const said: string[] = [];
    const watch = new QuizWatch(apiOf(() => answer), () => 0, memoryStorage());
    watch.onAnnouncement = (text) => said.push(text);
    await watch.poll();
    answer = view({ serverNow: manila(15, 2, 5), event: event({ status: 'done', endedAt: manila(15, 2) }), announcements: [SOON, END] });
    await watch.poll();
    expect(said).toEqual([END.text]);
  });

  it('keeps its clock offset while the answers agree with it, so the countdown does not jitter', async () => {
    let local = 0;
    let answer = view({ serverNow: manila(14, 45, 1), event: event() });
    // each answer takes 100 ms: half of it, plus 250 ms, is what an answer may differ by and leave the offset
    const api = { quizPublic: vi.fn(async () => { local += 100; return { ok: true, value: answer } as Answer<QuizPublicView>; }) };
    const watch = new QuizWatch(api, () => local, null);
    await watch.poll();
    const first = watch.serverNow();
    expect(first).toBe(manila(14, 45, 1) + 50);
    // 5 s later the server's word is 290 ms past what the kept offset says (at the call's middle): kept
    local += 4_900;
    answer = view({ serverNow: first + 4_950 + 290, event: event() });
    await watch.poll();
    expect(watch.serverNow()).toBe(first + 5_000);
    // 310 ms past: taken
    local += 4_900;
    answer = view({ serverNow: first + 9_950 + 310, event: event() });
    await watch.poll();
    expect(watch.serverNow()).toBe(first + 10_000 + 310);
  });

  it("counts the icon down on the server's clock, not the PC's", async () => {
    let local = 1_000_000; // the PC's clock is hours off
    let answer = view({ serverNow: manila(14, 45, 1), event: event() });
    const watch = new QuizWatch(apiOf(() => answer), () => local, memoryStorage());
    expect(watch.iconState().visible).toBe(false);
    await watch.poll();
    expect(watch.serverNow()).toBe(manila(14, 45, 1));
    expect(watch.iconState()).toEqual({ visible: true, label: 'QUIZ EVENT', countdown: '14:59' });
    local += 60_000;
    expect(watch.iconState().countdown).toBe('13:59');
    local += 13 * 60_000 + 58_500;
    expect(watch.iconState().countdown).toBe('00:01');
    local += 1_000;
    expect(watch.iconState().countdown).toBe('LIVE');
    answer = view({ serverNow: manila(15, 1), event: event({ status: 'running' }) });
    await watch.poll();
    expect(watch.iconState()).toEqual({ visible: true, label: 'QUIZ EVENT', countdown: 'LIVE' });
    answer = view({ serverNow: manila(15, 3), event: event({ status: 'done', endedAt: manila(15, 2) }) });
    await watch.poll();
    expect(watch.iconState().visible).toBe(false);
    // a refused answer keeps what was known
    const failing = new QuizWatch({ quizPublic: async () => ({ ok: false, error: 'unreachable' }) as Answer<QuizPublicView> }, () => local, null);
    await failing.poll();
    expect(failing.iconState().visible).toBe(false);
  });

  it('writes the countdown as mm:ss', () => {
    expect(clockText(14 * 60_000 + 59_000)).toBe('14:59');
    expect(clockText(899_001)).toBe('15:00');
    expect(clockText(0)).toBe('00:00');
    expect(clockText(-5)).toBe('00:00');
  });

  it('asks every 60 s, and every 5 s from 20 minutes before a start until 2 minutes after its end', async () => {
    let answer = view({ serverNow: manila(14, 39, 59) });
    const watch = new QuizWatch(apiOf(() => answer), () => 0, null);
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_POLL_MS);
    answer = view({ serverNow: manila(14, 40) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_FAST_POLL_MS);
    // the evening's slot, past midnight's day change: 22:40 is fast, 22:39:59 is not
    answer = view({ serverNow: manila(22, 39, 59) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_POLL_MS);
    answer = view({ serverNow: manila(22, 40) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_FAST_POLL_MS);
    // the next day's 07:00 from the night before
    answer = view({ serverNow: manila(23, 30) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_POLL_MS);
    answer = view({ serverNow: Date.UTC(2026, 10, 29, 6, 45) - MANILA });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_FAST_POLL_MS);
    // running, then ended: fast until 2 minutes after its end
    answer = view({ serverNow: manila(15, 1), event: event({ status: 'running' }) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_FAST_POLL_MS);
    answer = view({ serverNow: manila(15, 4, 29), event: event({ status: 'done', endedAt: manila(15, 2, 30) }) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_FAST_POLL_MS);
    answer = view({ serverNow: manila(15, 4, 30), event: event({ status: 'done', endedAt: manila(15, 2, 30) }) });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_POLL_MS);
    // the quiz switched off: slow, whatever the clock
    answer = view({ serverNow: manila(14, 50), enabled: false, schedule: [] });
    await watch.poll();
    expect(watch.nextDelay()).toBe(QUIZ_POLL_MS);
  });

  it('polls by itself at that speed once started, and stops', async () => {
    vi.useFakeTimers();
    let answer = view({ serverNow: manila(14, 30) });
    const api = apiOf(() => answer);
    const watch = new QuizWatch(api, () => Date.now(), null);
    watch.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.quizPublic).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(QUIZ_POLL_MS - 1);
    expect(api.quizPublic).toHaveBeenCalledTimes(1);
    answer = view({ serverNow: manila(14, 45), event: event() });
    await vi.advanceTimersByTimeAsync(1);
    expect(api.quizPublic).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(QUIZ_FAST_POLL_MS);
    expect(api.quizPublic).toHaveBeenCalledTimes(3);
    watch.stop();
    await vi.advanceTimersByTimeAsync(QUIZ_POLL_MS * 3);
    expect(api.quizPublic).toHaveBeenCalledTimes(3);
  });
});
