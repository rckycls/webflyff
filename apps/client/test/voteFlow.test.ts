// custom (owner 2026-11-26, GTOP100 daily vote): the Vote window's steps without the window (every answer of the vote
// routes, Vote Now and the GTOP100 tab, the pending checks, the claim with its bag check, a lost answer, a lost session),
// the GTOP100 link and tab opener, and the vote reward mails into the bag.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeQueryGetMailItem } from '@flyffweb/protocol';
import type { InventoryItem, Mail } from '@flyffweb/protocol';
import type { Answer, VoteClaimView, VoteStatusView } from '../src/site/vipApi';
import { CodeMailTaker, VOTE_MAILS, expectedCodeUses, expectedVoteClaims } from '../src/world/codes/codeMailTaker';
import { GTOP100_LISTING, VOTE_TAB_NAME, forgetVoteTab, openVotePage, voteUrl } from '../src/world/vote/votePage';
import { VOTE_MEMORY_KEY, VOTE_PRESS_GAP_MS, VOTE_RECHECK_MS, VOTE_TEXTS, VOTE_TIMEOUT_MS, VoteFlow, browserVoteMemory, leftText } from '../src/world/vote/voteFlow';
import type { VoteApiLike, VoteClaimMemory } from '../src/world/vote/voteFlow';

const TOKEN = 'ABCDEFGHJK234567';
// 2026-11-27: with the two 2-hour scrolls (items/voteScrolls.ts)
const REWARD = [
  { itemId: 10270, count: 1 }, { itemId: 10218, count: 1 }, { itemId: 10207, count: 1 }, { itemId: 10208, count: 1 },
  { itemId: 20281, count: 1 }, { itemId: 20282, count: 1 },
];
const status = (over: Partial<VoteStatusView> = {}): VoteStatusView => ({
  state: 'vote', token: TOKEN, nextAt: null, waitSec: 0, verified: false, reason: null, reward: REWARD, cooldownHours: 24, ...over,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setUp(api: Partial<VoteApiLike> = {}, options: { free?: number; open?: 'opened' | 'already' | 'blocked'; account?: string; memory?: VoteClaimMemory } = {}) {
  let clock = 1_000_000;
  let free = options.free ?? 10;
  const calls = { claims: [] as Array<[number, string]>, opened: [] as string[], expected: [] as number[], said: [] as string[], statuses: [] as boolean[] };
  let next: Answer<VoteStatusView> = { ok: true, value: status() };
  const full: VoteApiLike = {
    session: vi.fn(async () => options.account ?? 'Tester1'),
    login: vi.fn(async () => ({ ok: true, value: 'tester1' }) as Answer<string>),
    voteStatus: vi.fn(async (opened: boolean) => { calls.statuses.push(opened); return next; }),
    voteClaim: vi.fn(async (character: number, requestId: string) => {
      calls.claims.push([character, requestId]);
      return { ok: true, value: { claimId: 5, repeat: false, nextAt: '2026-11-27T08:00:00Z', waitSec: 86_400 } } as Answer<VoteClaimView>;
    }),
    ...api,
  };
  let ids = 0;
  const flow = new VoteFlow({
    api: full, account: () => 'tester1', playerId: () => 3, freeSlots: () => free,
    expectMails: (claimId) => { calls.expected.push(claimId); }, newRequestId: () => `press-${++ids}`, now: () => clock,
    openPage: (url) => { calls.opened.push(url); return options.open ?? 'opened'; },
    say: (text) => { calls.said.push(text); },
    claimMemory: options.memory,
  }, () => {});
  return {
    flow, api: full, calls,
    answer: (a: Answer<VoteStatusView>) => { next = a; },
    advance: (ms: number) => { clock += ms; },
    setFree: (n: number) => { free = n; },
  };
}

describe('the GTOP100 link and tab', () => {
  it('opens the listing, with the token only when it is one', () => {
    expect(GTOP100_LISTING).toBe('https://gtop100.com/Flyff/server-107338');
    expect(voteUrl(TOKEN)).toBe(`https://gtop100.com/Flyff/server-107338?vote=1&pingUsername=${TOKEN}`);
    expect(voteUrl(null)).toBe(GTOP100_LISTING);
    expect(voteUrl('tester1')).toBe(GTOP100_LISTING);
    expect(voteUrl('ABCDEFGHJK23456&x=1')).toBe(GTOP100_LISTING);
  });

  it('opens one tab per link while it is open, cuts its opener, and says blocked when nothing opened', () => {
    forgetVoteTab();
    const tab = { opener: {} as unknown, closed: false, location: { href: '' }, focus: vi.fn() };
    const win = { open: vi.fn(() => tab as unknown as Window) };
    expect(openVotePage(win, voteUrl(TOKEN))).toBe('opened');
    expect(win.open).toHaveBeenCalledWith('', VOTE_TAB_NAME);
    expect(tab.opener).toBeNull();
    expect(tab.location.href).toBe(voteUrl(TOKEN));
    expect(tab.focus).toHaveBeenCalledTimes(1);
    // a press again while it is open on the same link: brought forward, nothing new
    tab.location.href = 'https://gtop100.com/Flyff';
    expect(openVotePage(win, voteUrl(TOKEN))).toBe('already');
    expect(win.open).toHaveBeenCalledTimes(1);
    expect(tab.focus).toHaveBeenCalledTimes(2);
    // another link (the token came): a tab for it
    expect(openVotePage(win, GTOP100_LISTING)).toBe('opened');
    expect(win.open).toHaveBeenCalledTimes(2);
    // the player closed it: the next press opens one (here a blocker says no)
    tab.closed = true;
    expect(openVotePage({ open: () => null }, GTOP100_LISTING)).toBe('blocked');
    expect(openVotePage({ open: () => { throw new Error('no'); } }, GTOP100_LISTING)).toBe('blocked');
    // a GTOP100 tab of an earlier page found by its name: its opener cannot be set (another site's page), used all the same
    const old = { closed: false, location: { href: 'https://gtop100.com/Flyff' }, focus: () => {} };
    Object.defineProperty(old, 'opener', { set: () => { throw new Error('SecurityError'); } });
    expect(openVotePage({ open: () => old as unknown as Window }, GTOP100_LISTING)).toBe('opened');
    expect(old.location.href).toBe(GTOP100_LISTING);
  });

  it('counts a wait down in hours and minutes', () => {
    expect(leftText(5 * 3_600_000 + 20 * 60_000)).toBe('5h 20m');
    expect(leftText(24 * 3_600_000)).toBe('24h');
    expect(leftText(59_000)).toBe('1m');
    expect(leftText(0)).toBe('under a minute');
  });
});

describe('VoteFlow', () => {
  it('waits for the first answer before Vote Now, then opens GTOP100 with the token and marks the vote opened', async () => {
    const { flow, calls, answer } = setUp();
    expect(flow.view.canVote).toBe(false);
    flow.voteNow();
    expect(calls.opened).toEqual([]);
    await flow.opened();
    expect(flow.view).toMatchObject({ shown: 'vote', line: VOTE_TEXTS.vote, canVote: true, canClaim: false });
    answer({ ok: true, value: status({ state: 'pending' }) });
    flow.voteNow();
    expect(calls.opened).toEqual([voteUrl(TOKEN)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.statuses).toEqual([false, true]);
    expect(flow.view).toMatchObject({ shown: 'pending', note: VOTE_TEXTS.opened });
  });

  it('opens one tab for presses close together', async () => {
    const { flow, calls, advance } = setUp();
    await flow.opened();
    flow.voteNow();
    flow.voteNow();
    advance(VOTE_PRESS_GAP_MS - 1);
    flow.voteNow();
    expect(calls.opened).toHaveLength(1);
    advance(1);
    flow.voteNow();
    expect(calls.opened).toHaveLength(2);
  });

  it('shows the link when the browser blocked the tab, keeps it over a check, and the link marks the vote opened', async () => {
    const { flow, calls } = setUp({}, { open: 'blocked' });
    await flow.opened();
    flow.voteNow();
    expect(flow.view).toMatchObject({ message: VOTE_TEXTS.blocked, blockedUrl: voteUrl(TOKEN) });
    expect(calls.statuses).toEqual([false]);
    await flow.refresh();
    expect(flow.view).toMatchObject({ message: VOTE_TEXTS.blocked, blockedUrl: voteUrl(TOKEN) });
    flow.linkUsed();
    await vi.advanceTimersByTimeAsync(0);
    expect(flow.view).toMatchObject({ message: null, blockedUrl: null, note: VOTE_TEXTS.opened });
    expect(calls.statuses).toEqual([false, false, true]);
  });

  it('says the tab is already open, and marks the vote opened again', async () => {
    const { flow, calls } = setUp({}, { open: 'already' });
    await flow.opened();
    flow.voteNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(flow.view.note).toBe(VOTE_TEXTS.already);
    expect(calls.statuses).toEqual([false, true]);
  });

  it('checks again every 20 s while pending and open, never once delayed or closed', async () => {
    const { flow, calls, answer } = setUp();
    answer({ ok: true, value: status({ state: 'pending' }) });
    await flow.opened();
    await vi.advanceTimersByTimeAsync(VOTE_RECHECK_MS);
    await vi.advanceTimersByTimeAsync(VOTE_RECHECK_MS);
    expect(calls.statuses).toHaveLength(3);
    answer({ ok: true, value: status({ state: 'delayed' }) });
    await vi.advanceTimersByTimeAsync(VOTE_RECHECK_MS);
    expect(flow.view.line).toBe(VOTE_TEXTS.delayed);
    await vi.advanceTimersByTimeAsync(5 * VOTE_RECHECK_MS);
    expect(calls.statuses).toHaveLength(4);
    // pending again (another Vote Now): checks again; the window closes: they stop
    answer({ ok: true, value: status({ state: 'pending' }) });
    await flow.refresh();
    flow.closed();
    await vi.advanceTimersByTimeAsync(5 * VOTE_RECHECK_MS);
    expect(calls.statuses).toHaveLength(5);
  });

  it('shows GTOP100 refusing, off, and no answer, and never lets those claim', async () => {
    const { flow, answer, api } = setUp();
    answer({ ok: true, value: status({ state: 'failed', reason: 'You have already voted' }) });
    await flow.opened();
    expect(flow.view).toMatchObject({ line: 'GTOP100 did not count the vote: You have already voted. Press Vote Now to try again.', canClaim: false });
    answer({ ok: false, error: 'off' });
    await flow.refresh();
    expect(flow.view).toMatchObject({ shown: 'off', line: VOTE_TEXTS.off, canClaim: false, canVote: true });
    (api.voteStatus as ReturnType<typeof vi.fn>).mockImplementationOnce(() => new Promise(() => {}));
    const late = flow.refresh();
    await vi.advanceTimersByTimeAsync(VOTE_TIMEOUT_MS);
    await late;
    expect(flow.view).toMatchObject({ shown: 'unreachable', line: VOTE_TEXTS.unreachable, canClaim: false });
  });

  it('turns Vote Now off while the 24 hours run (owner 2026-12-09), and counts the wait from the server seconds', async () => {
    const { flow, calls, answer, advance } = setUp();
    answer({ ok: true, value: status({ state: 'cooldown', token: null, nextAt: '2026-11-27T08:00:00Z', waitSec: 5 * 3600 + 20 * 60 }) });
    await flow.opened();
    expect(flow.view.line).toMatch(/^Reward claimed\. Next reward: .+ \(in 5h 20m\)\.$/);
    expect(flow.view.canVote).toBe(false);
    flow.voteNow();
    expect(calls.opened).toEqual([]);
    expect(flow.view.note).toBeNull();
    expect(calls.statuses).toEqual([false]);
    advance(3 * 3_600_000);
    flow.tick();
    expect(flow.view.line).toMatch(/\(in 2h 20m\)\.$/);
    // the wait is over: the window asks again (a new vote) and Vote Now is on again
    answer({ ok: true, value: status() });
    advance(3 * 3_600_000);
    flow.tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(flow.view.shown).toBe('vote');
    expect(flow.view.canVote).toBe(true);
  });

  it('turns Vote Now off once GTOP100 confirmed the vote (the reward waits for Claim)', async () => {
    const { flow, calls, answer } = setUp();
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.opened();
    expect(flow.view).toMatchObject({ shown: 'ready', canVote: false, canClaim: true });
    flow.voteNow();
    expect(calls.opened).toEqual([]);
  });

  it('keeps Vote Now on while a vote waits for GTOP100 or was refused', async () => {
    for (const state of ['pending', 'delayed', 'failed'] as const) {
      const s = setUp();
      s.answer({ ok: true, value: status({ state }) });
      await s.flow.opened();
      expect(s.flow.view.canVote, state).toBe(true);
    }
  });

  it('ignores the PC clock: a date moved two days on changes neither the wait shown nor Claim', async () => {
    const { flow, answer } = setUp();
    answer({ ok: true, value: status({ state: 'cooldown', token: null, nextAt: '2026-11-27T08:00:00Z', waitSec: 5 * 3600 }) });
    await flow.opened();
    vi.setSystemTime(Date.now() + 2 * 86_400_000);
    flow.tick();
    expect(flow.view.line).toMatch(/\(in 5h\)\.$/);
    expect(flow.view.canClaim).toBe(false);
  });

  it('claims once GTOP100 confirmed: the bag first, the playing character, the mails, the chat line, then the wait', async () => {
    const { flow, calls, answer, setFree } = setUp({}, { free: 5 });
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.opened();
    expect(flow.view).toMatchObject({ line: VOTE_TEXTS.ready, canClaim: true });
    await flow.claim();
    expect(flow.view.message).toBe('Your bag needs 6 free slots (you have 5). Your vote stays saved.');
    expect(calls.claims).toEqual([]);
    expect(flow.view.canClaim).toBe(true);
    setFree(6);
    await flow.claim();
    expect(calls.claims).toEqual([[3, 'press-1']]);
    expect(calls.expected).toEqual([5]);
    expect(calls.said).toEqual([VOTE_TEXTS.doneChat]);
    expect(flow.view).toMatchObject({ shown: 'cooldown', canClaim: false, note: VOTE_TEXTS.done });
    expect(flow.view.line).toMatch(/\(in 24h\)\.$/);
  });

  it('presses again with the same request id after a lost answer, and a refusal shows the server state', async () => {
    const claim = vi.fn<VoteApiLike['voteClaim']>()
      .mockResolvedValueOnce({ ok: false, error: 'unreachable' })
      .mockResolvedValueOnce({ ok: false, error: 'server' })
      .mockResolvedValueOnce({ ok: true, value: { claimId: 9, repeat: true, nextAt: '2026-11-27T08:00:00Z', waitSec: 86_000 } });
    const { flow, calls, answer } = setUp({ voteClaim: claim });
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.opened();
    await flow.claim();
    expect(flow.view).toMatchObject({ message: VOTE_TEXTS.unreachable, canClaim: true });
    await flow.claim();
    expect(flow.view.message).toBe(VOTE_TEXTS.server);
    await flow.claim();
    expect(claim.mock.calls.map((c) => c[1])).toEqual(['press-1', 'press-1', 'press-1']);
    expect(calls.expected).toEqual([9]);

    const refused = setUp({ voteClaim: vi.fn(async () => ({ ok: false, error: 'cooldown', waitSec: 100 }) as Answer<VoteClaimView>) });
    refused.answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await refused.flow.opened();
    refused.answer({ ok: true, value: status({ state: 'cooldown', token: null, waitSec: 100, nextAt: '2026-11-27T08:00:00Z' }) });
    await refused.flow.claim();
    expect(refused.flow.view.shown).toBe('cooldown');
    const other = setUp({ voteClaim: vi.fn(async () => ({ ok: false, error: 'character' }) as Answer<VoteClaimView>) });
    other.answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await other.flow.opened();
    await other.flow.claim();
    expect(other.flow.view).toMatchObject({ message: VOTE_TEXTS.character, canClaim: true });
  });

  it('a claim whose answer was lost and that the website took: its first answer once more, its mails expected (the final review)', async () => {
    const claim = vi.fn<VoteApiLike['voteClaim']>()
      .mockResolvedValueOnce({ ok: false, error: 'unreachable' })
      .mockResolvedValueOnce({ ok: true, value: { claimId: 12, repeat: true, nextAt: '2026-11-27T08:00:00Z', waitSec: 86_000 } });
    const { flow, calls, answer } = setUp({ voteClaim: claim });
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.opened();
    await flow.claim();
    answer({ ok: true, value: status({ state: 'cooldown', token: null, waitSec: 86_000, nextAt: '2026-11-27T08:00:00Z' }) });
    await flow.refresh();
    expect(claim.mock.calls.map((c) => c[1])).toEqual(['press-1', 'press-1']);
    expect(calls.expected).toEqual([12]);
    expect(flow.view).toMatchObject({ shown: 'cooldown', note: VOTE_TEXTS.done });
  });

  it('drops an old claim press id once its vote is gone, so the next vote gets a new one (the final review)', async () => {
    const claim = vi.fn<VoteApiLike['voteClaim']>().mockResolvedValueOnce({ ok: false, error: 'server' })
      .mockResolvedValue({ ok: true, value: { claimId: 13, repeat: false, nextAt: '2026-11-28T08:00:00Z', waitSec: 86_400 } });
    const { flow, answer } = setUp({ voteClaim: claim });
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.opened();
    await flow.claim();
    // the website did not take it and the vote is open again (a new token): the old id is dropped
    answer({ ok: true, value: status({ state: 'vote' }) });
    await flow.refresh();
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.refresh();
    await flow.claim();
    expect(claim.mock.calls.map((c) => c[1])).toEqual(['press-1', 'press-2']);
  });

  it('asks for the password after a lost session (or a session of another account), then goes on', async () => {
    const lost = vi.fn<VoteApiLike['voteStatus']>().mockResolvedValueOnce({ ok: false, error: 'session' }).mockResolvedValueOnce({ ok: false, error: 'session' })
      .mockResolvedValue({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    const { flow, api } = setUp({ voteStatus: lost });
    await flow.opened();
    expect(flow.view).toMatchObject({ step: 'password', line: VOTE_TEXTS.password });
    (api.login as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: false, error: 'wrong' });
    await flow.password('nope');
    expect(flow.view).toMatchObject({ step: 'password', message: VOTE_TEXTS.wrong });
    await flow.password('right');
    expect(api.login).toHaveBeenLastCalledWith('tester1', 'right');
    expect(flow.view).toMatchObject({ step: 'shown', shown: 'ready', canClaim: true });

    const stranger = setUp({}, { account: 'someone-else' });
    await stranger.flow.opened();
    expect(stranger.flow.view.step).toBe('password');
    expect(stranger.api.voteStatus).not.toHaveBeenCalled();
  });

  it('at the log-in: due with no vote yet or a confirmed one to claim; quiet (no password row) and a no otherwise (owner 2026-11-26)', async () => {
    const fresh = setUp();
    expect(await fresh.flow.dueAtLogin()).toBe(true);
    // one status call, not marking a vote opened, and nothing shown
    expect(fresh.calls.statuses).toEqual([false]);
    expect(fresh.calls.opened).toEqual([]);
    expect(fresh.flow.view.step).toBe('loading');
    const ready = setUp();
    ready.answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    expect(await ready.flow.dueAtLogin()).toBe(true);
    // voted (waiting for GTOP100 or late), refused by GTOP100, or the 24-hour wait: shut
    for (const state of ['pending', 'delayed', 'failed', 'cooldown'] as const) {
      const s = setUp();
      s.answer({ ok: true, value: status({ state, token: state === 'cooldown' ? null : TOKEN, waitSec: state === 'cooldown' ? 3_600 : 0 }) });
      expect(await s.flow.dueAtLogin(), state).toBe(false);
    }
    const off = setUp();
    off.answer({ ok: false, error: 'off' });
    expect(await off.flow.dueAtLogin()).toBe(false);
    // a session of another account, or none: no status call and no password row
    const stranger = setUp({}, { account: 'someone-else' });
    expect(await stranger.flow.dueAtLogin()).toBe(false);
    expect(stranger.api.voteStatus).not.toHaveBeenCalled();
    expect(stranger.flow.view.step).toBe('loading');
    const none = setUp({ session: vi.fn(async () => undefined) });
    expect(await none.flow.dueAtLogin()).toBe(false);
    // no answer within the 15 seconds: a no
    const slow = setUp({ voteStatus: vi.fn(() => new Promise<Answer<VoteStatusView>>(() => {})) });
    const late = slow.flow.dueAtLogin();
    await vi.advanceTimersByTimeAsync(VOTE_TIMEOUT_MS);
    expect(await late).toBe(false);
    // the window opened after a yes asks again and shows it as usual
    await fresh.flow.opened();
    expect(fresh.calls.statuses).toEqual([false, false]);
    expect(fresh.flow.view).toMatchObject({ step: 'shown', shown: 'vote', canVote: true });
  });

  it('at the log-in: no pop-up for a fresh vote while this browser remembers a claimed reward (owner 2026-12-09)', async () => {
    let until = 0;
    const memory: VoteClaimMemory = { active: () => until > 0, keep: (nextAt) => { if (nextAt !== null) until = 1; } };
    const claimed = setUp({}, { memory });
    claimed.answer({ ok: true, value: status({ state: 'cooldown', token: null, nextAt: '2026-11-27T08:00:00Z', waitSec: 3_600 }) });
    expect(await claimed.flow.dueAtLogin()).toBe(false);
    expect(memory.active()).toBe(true);
    // another account on the same browser: its fresh vote stays shut, a confirmed vote to claim still opens
    const alt = setUp({}, { memory });
    expect(await alt.flow.dueAtLogin()).toBe(false);
    const ready = setUp({}, { memory });
    ready.answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    expect(await ready.flow.dueAtLogin()).toBe(true);
    // the window opened by hand still shows the vote with Vote Now on
    await alt.flow.opened();
    expect(alt.flow.view).toMatchObject({ shown: 'vote', canVote: true });
  });

  it('remembers a claim in the browser until the next reward time', async () => {
    const memory: VoteClaimMemory & { kept: Array<string | null> } = { kept: [], active: () => false, keep(nextAt) { this.kept.push(nextAt); } };
    const { flow, answer } = setUp({}, { memory });
    answer({ ok: true, value: status({ state: 'ready', token: null, verified: true }) });
    await flow.opened();
    await flow.claim();
    expect(memory.kept).toContain('2026-11-27T08:00:00Z');
  });
});

describe('browserVoteMemory', () => {
  const HOUR = 3_600_000;
  const store = () => {
    const map = new Map<string, string>();
    return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
  };

  it('is active until the next reward time, then not', () => {
    let now = Date.parse('2026-12-09T00:00:00Z');
    const s = store();
    const memory = browserVoteMemory(s, () => now);
    expect(memory.active()).toBe(false);
    memory.keep('2026-12-09T20:00:00Z');
    expect(s.map.get(VOTE_MEMORY_KEY)).toBe(String(Date.parse('2026-12-09T20:00:00Z')));
    expect(memory.active()).toBe(true);
    now += 20 * HOUR;
    expect(memory.active()).toBe(false);
  });

  it('never runs past 25 hours, ignores a past or missing time, and never shortens a longer wait', () => {
    const now = Date.parse('2026-12-09T00:00:00Z');
    const s = store();
    const memory = browserVoteMemory(s, () => now);
    memory.keep(null);
    memory.keep('2026-12-08T00:00:00Z');
    memory.keep('not a date');
    expect(s.map.size).toBe(0);
    memory.keep('2026-12-20T00:00:00Z');
    expect(Number(s.map.get(VOTE_MEMORY_KEY))).toBe(now + 25 * HOUR);
    memory.keep('2026-12-09T05:00:00Z');
    expect(Number(s.map.get(VOTE_MEMORY_KEY))).toBe(now + 25 * HOUR);
    // a stored time far ahead (a moved clock or an edited value) counts as nothing
    s.map.set(VOTE_MEMORY_KEY, String(now + 100 * HOUR));
    expect(memory.active()).toBe(false);
  });

  it('works without a storage, or with one that refuses', () => {
    const none = browserVoteMemory(null, () => 0);
    none.keep('2026-12-09T20:00:00Z');
    expect(none.active()).toBe(false);
    const refusing = browserVoteMemory({ getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } }, () => 0);
    expect(() => refusing.keep('2026-12-09T20:00:00Z')).not.toThrow();
    expect(refusing.active()).toBe(false);
  });
});

describe('the vote reward mails', () => {
  const ITEM = { itemId: 10270, count: 1 } as unknown as InventoryItem;
  const mail = (id: number, title: string, senderId = 0): Mail => ({ id, senderId, item: ITEM, gold: 0, age: 30, read: false, title, text: 'x' });
  beforeEach(() => { expectedCodeUses.clear(); expectedVoteClaims.clear(); });

  it('takes only the claimed vote\'s system mails, and never a code\'s or a player\'s', () => {
    const sent: Uint8Array[] = [];
    const votes = new CodeMailTaker({ send: (b) => { sent.push(b); }, freeSlots: () => 10, say: () => {} }, VOTE_MAILS);
    votes.expect(5, 0);
    votes.handle({ type: 'mailBox', receiverId: 1, mails: [mail(1, 'Vote reward #5'), mail(2, 'Code reward #5'), mail(3, 'Vote reward #5', 77), mail(4, 'Vote reward #6')] }, 1000);
    expect(sent).toEqual([encodeQueryGetMailItem(1)]);
    expect(expectedCodeUses.size).toBe(0);
    const said: string[] = [];
    const full = new CodeMailTaker({ send: () => {}, freeSlots: () => 0, say: (t) => { said.push(t); } }, VOTE_MAILS);
    full.expect(6, 0);
    full.handle({ type: 'mailBox', receiverId: 1, mails: [mail(9, 'Vote reward #6')] }, 1000);
    expect(said).toEqual([VOTE_MAILS.waitingText]);
    expect(VOTE_MAILS.waitingText).toBe('Your bag is full: your vote reward waits in your mailbox (Post). Make room and it comes in.');
  });
});
