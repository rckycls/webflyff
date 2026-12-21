// @vitest-environment jsdom
// custom (owner 2026-12-21): the Badges window (hud/badgeWindow.ts): which badges it lists as owned, what a click sends and
// shows at once, and the two display switches.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadgeWindow, OTHERS_KEY } from '../src/world/hud/badgeWindow';
import { BadgeFeed } from '../src/world/hud/worldBossMarksFeed';
import type { SiegeWeekly } from '../src/world/guildCombat/siegeWebApi';

const ME = 7;
const NOW = Date.parse('2026-12-21T00:00:00+08:00');
const WEEKLY: SiegeWeekly = { champion: { guildId: 5, name: 'G' }, mvp: null, endedAt: null, expiresAt: '2026-12-28T00:00:00+08:00' };
afterEach(() => { document.body.replaceChildren(); document.defaultView!.localStorage.clear(); });

async function rig(answer = { slayers: [{ playerId: ME, name: 'Me' }], hunters: [{ playerId: ME, name: 'Me' }], prefs: [] as Array<{ playerId: number; choice: string; hidden: boolean }> }) {
  const feed = new BadgeFeed({ fetcher: () => Promise.resolve(new Response(JSON.stringify(answer))) });
  feed.start();
  await vi.waitFor(() => expect(feed.boss(ME).length + feed.boss(99).length).toBeGreaterThan(0));
  const commands: string[] = [];
  const layer = document.createElement('div');
  document.body.append(layer);
  let others = 0;
  const window = new BadgeWindow({
    feed, weekly: () => WEEKLY, playerId: () => ME, guildId: () => 5, now: () => NOW, command: (t) => void commands.push(t), onOthersChange: () => { others += 1; },
    mobile: () => false, ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  });
  const rows = (): HTMLButtonElement[] => [...layer.querySelectorAll<HTMLButtonElement>('.badge-row')];
  return { feed, window, commands, layer, rows, others: () => others };
}

describe('the Badges window', () => {
  it('lists the four badges, the owned ones clickable, the best one shown by default', async () => {
    const r = await rig();
    r.window.toggle();
    expect(r.rows().map((row) => row.dataset.badge)).toEqual(['bossSlayer', 'bossHunter', 'weeklyMvp', 'weeklyChampion']);
    expect(r.rows().map((row) => row.dataset.owned)).toEqual(['1', '1', '0', '1']); // champion: a member of the champion guild
    expect(r.rows().map((row) => row.disabled)).toEqual([false, false, true, false]);
    expect(r.rows().map((row) => row.dataset.shown)).toEqual(['1', '0', '0', '0']);
    r.feed.stop();
  });
  it('a click sends /badge and shows the choice at once', async () => {
    const r = await rig();
    r.window.toggle();
    r.rows()[1]!.click();
    expect(r.commands).toEqual(['/badge hunter']);
    expect(r.feed.pref(ME)).toEqual({ playerId: ME, choice: 'hunter', hidden: false });
    r.window.refresh();
    expect(r.rows().map((row) => row.dataset.shown)).toEqual(['0', '1', '0', '0']);
    r.layer.querySelector<HTMLButtonElement>('[data-button="badge-auto"]')!.click();
    expect(r.commands[1]).toBe('/badge auto');
    r.feed.stop();
  });
  it('"Show my badge" sends on/off and keeps the choice; the others\' switch is kept in the browser', async () => {
    const r = await rig();
    r.window.toggle();
    const mine = r.layer.querySelector<HTMLInputElement>('[data-check="badge-mine"]')!;
    mine.checked = false;
    mine.dispatchEvent(new Event('change'));
    expect(r.commands).toEqual(['/badge off']);
    expect(r.feed.pref(ME)?.hidden).toBe(true);
    const others = r.layer.querySelector<HTMLInputElement>('[data-check="badge-others"]')!;
    expect(r.window.showOthers).toBe(true);
    others.checked = false;
    others.dispatchEvent(new Event('change'));
    expect(r.window.showOthers).toBe(false);
    expect(document.defaultView!.localStorage.getItem(OTHERS_KEY)).toBe('0');
    expect(r.others()).toBe(1);
    r.feed.stop();
  });
  it('a player with no badge sees them all locked', async () => {
    const r = await rig({ slayers: [{ playerId: 99, name: 'X' }], hunters: [], prefs: [] });
    // the feed is loaded for player 99; the window is for ME (guild 5 is champion: still owns that one)
    r.window.toggle();
    expect(r.rows().map((row) => row.disabled)).toEqual([true, true, true, false]);
    r.feed.stop();
  });
});
