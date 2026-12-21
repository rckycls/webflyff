import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadgeFeed, isBadgeAnswer, ownedBadges, shownBadge, weeklyBadges } from '../src/world/hud/worldBossMarksFeed';
import type { SiegeWeekly } from '../src/world/guildCombat/siegeWebApi';

const answer = { slayers: [{ playerId: 1, name: 'A' }], hunters: [{ playerId: 1, name: 'A' }, { playerId: 2, name: 'B' }], prefs: [{ playerId: 2, choice: 'mvp', hidden: false }, { playerId: 3, choice: '', hidden: true }] };
const weekly: SiegeWeekly = { champion: { guildId: 9, name: 'G' }, mvp: { playerId: 2, name: 'B' }, endedAt: null, expiresAt: '2026-12-28T00:00:00+08:00' };
const NOW = Date.parse('2026-12-21T00:00:00+08:00');
const loaded = async (body: unknown = answer): Promise<BadgeFeed> => {
  const feed = new BadgeFeed({ fetcher: () => Promise.resolve(new Response(JSON.stringify(body))) });
  feed.start();
  await vi.waitFor(() => expect(feed.boss(1).length + feed.boss(2).length).toBeGreaterThan(0));
  return feed;
};
afterEach(() => { vi.useRealTimers(); });

describe('badge answer', () => {
  it('accepts the website\'s shape and nothing else', () => {
    expect(isBadgeAnswer(answer)).toBe(true);
    expect(isBadgeAnswer({ ...answer, prefs: [{ playerId: 1 }] })).toBe(false);
    expect(isBadgeAnswer(null)).toBe(false);
  });
  it('lists the siege badges while the week lasts', () => {
    expect(weeklyBadges(weekly, 2, 9, NOW)).toEqual(['weeklyMvp', 'weeklyChampion']);
    expect(weeklyBadges(weekly, 5, 0, NOW)).toEqual([]);
    expect(weeklyBadges(weekly, 2, 9, Date.parse('2026-12-29T00:00:00+08:00'))).toEqual([]);
    expect(weeklyBadges(null, 2, 9, NOW)).toEqual([]);
  });
});

describe('which badge shows', () => {
  it('shows the best owned by default (Slayer first), a choice they own, never one they do not', async () => {
    const feed = await loaded();
    expect(ownedBadges(feed, weekly, 1, 0, NOW)).toEqual(['bossSlayer', 'bossHunter']);
    expect(shownBadge(feed, weekly, 1, 0, NOW)).toBe('bossSlayer');
    expect(shownBadge(feed, weekly, 2, 9, NOW)).toBe('weeklyMvp'); // chose mvp
    feed.setOwn({ playerId: 1, choice: 'hunter', hidden: false });
    expect(shownBadge(feed, weekly, 1, 0, NOW)).toBe('bossHunter');
    feed.setOwn({ playerId: 1, choice: 'champion', hidden: false });
    expect(shownBadge(feed, weekly, 1, 0, NOW)).toBe('bossSlayer'); // does not own champion: falls back to the best
    feed.stop();
  });
  it('shows nothing when hidden or when they own none', async () => {
    const feed = await loaded();
    feed.setOwn({ playerId: 1, choice: '', hidden: true });
    expect(shownBadge(feed, weekly, 1, 0, NOW)).toBeNull();
    expect(shownBadge(feed, weekly, 77, 0, NOW)).toBeNull();
    feed.stop();
  });
  it('keeps the last good answer when a fetch fails and reports a change once', async () => {
    const onChange = vi.fn();
    let fail = false;
    const feed = new BadgeFeed({ onChange, fetcher: () => (fail ? Promise.reject(new Error('down')) : Promise.resolve(new Response(JSON.stringify(answer)))) });
    feed.start();
    await vi.waitFor(() => expect(feed.boss(1)).toEqual(['bossSlayer', 'bossHunter']));
    expect(onChange).toHaveBeenCalledTimes(1);
    fail = true;
    feed.refresh();
    await new Promise((r) => setTimeout(r, 20));
    expect(feed.boss(1)).toEqual(['bossSlayer', 'bossHunter']);
    feed.stop();
  });
});
