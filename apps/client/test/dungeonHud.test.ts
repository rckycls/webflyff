// @vitest-environment jsdom
// custom (owner 2026-12-01): the dungeon HUD (world/dungeon/dungeonHud.ts): which messages open the ready prompt, and the
// chest window. 2026-12-06 (Dark Ivillis): the difficulty in the prompt and the requests, the boss's line, and the chest's
// 2 s reveal. 2026-12-08: the chests' green loot lines (DUNGEON_LOOT), the own one after the reveal.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DungeonDifficulty, DungeonEntry, DungeonGoal, DungeonMessage } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { BOSS_BANNER_MS } from '../src/world/dungeon/bossBanner';
import { CHEST_SHAKE_MS } from '../src/world/dungeon/chestWindow';
import { DungeonHud } from '../src/world/dungeon/dungeonHud';
import type { DungeonHudHost } from '../src/world/dungeon/dungeonHud';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const OWN = 7;
const IVILLIS: DungeonEntry = {
  worldId: 245, name: 'Ivillis Dungeon', kind: 'daily', minLevel: 45, maxLevel: 70, minPlayers: 1, maxPlayers: 4,
  clearsPerReset: 1, myClears: 0, secondsToReset: 3600,
  difficulties: [{ name: 'Normal', hp: 100, damage: 100, exp: 100, bossDrops: 1, minLevel: 45, bossDamage: 0, midBossHp: 0, finalBossHp: 0, bossBars: 0 }],
  description: '',
};
/** 2026-12-06: RunDungeon.lua's three. */
const THREE: DungeonDifficulty[] = [
  {
    name: 'Easy', hp: 100, damage: 100, exp: 100, bossDrops: 1, minLevel: 60,
    bossDamage: 100, midBossHp: 1_250_000, finalBossHp: 3_750_000, bossBars: 1,
  },
  {
    name: 'Medium', hp: 300, damage: 300, exp: 200, bossDrops: 1, minLevel: 80,
    bossDamage: 200, midBossHp: 2_500_000, finalBossHp: 7_500_000, bossBars: 2,
  },
  {
    name: 'Hard', hp: 800, damage: 800, exp: 400, bossDrops: 2, minLevel: 120,
    bossDamage: 400, midBossHp: 5_000_000, finalBossHp: 15_000_000, bossBars: 4,
  },
];

type Ready = Extract<DungeonMessage, { type: 'dungeonReady'; open: true }>;
function ready(state: 'waiting' | 'ready', leaderId = 9, worldId = 245, difficulty = 0): Ready {
  return {
    type: 'dungeonReady', open: true, worldId, leaderId, leaderName: 'Lead', secondsLeft: 30, canEnter: false, difficulty,
    members: [{ playerId: leaderId, name: 'Lead', state: 'ready', reason: '' }, { playerId: OWN, name: 'Me', state, reason: '' }],
  };
}

type Counts = { asks: number; picks: number[]; said: string[]; leaves: number; sent: unknown[][]; announced: [string, number][] };
function make(
  names?: Map<number, string>, party = { inParty: true, isLeader: false }, announce = true,
): { hud: DungeonHud; counts: Counts } {
  const counts: Counts = { asks: 0, picks: [], said: [], leaves: 0, sent: [], announced: [] };
  const session = {
    sendDungeonList: () => { counts.asks += 1; },
    sendDungeonReadyCheck: (worldId: number, difficulty?: number) => { counts.sent.push(['readyCheck', worldId, difficulty]); },
    sendDungeonReadyAnswer: () => {},
    sendDungeonEnter: (worldId: number, difficulty?: number) => { counts.sent.push(['enter', worldId, difficulty]); }, sendDungeonReturn: () => {},
    sendDungeonLeave: () => { counts.leaves += 1; }, sendDungeonChestPick: (slot: number) => { counts.picks.push(slot); },
    sendDungeonRank: (worldId: number, difficulty: number) => { counts.sent.push(['rank', worldId, difficulty]); },
    sendDungeonChestPeek: (slot: number) => { counts.sent.push(['peek', slot]); },
  };
  const host: DungeonHudHost = {
    session, party: () => party, say: (text) => { counts.said.push(text); }, ownPlayerId: () => OWN, itemName: (id) => `Item #${id}`,
    moverName: (id) => (id === 861 ? 'Crasher' : id === 1157 ? 'Guardian' : null), names,
    gradePictures: () => ({ picture: async () => new Blob() }), // 2026-12-15
    jobName: () => '', // 2026-12-16
    ...(announce ? { announce: (text: string, color: number) => { counts.announced.push([text, color]); } } : {}),
  };
  const hud = new DungeonHud(art, host);
  document.body.append(...hud.elements);
  return { hud, counts };
}
const list: DungeonMessage = { type: 'dungeonList', dungeons: [IVILLIS], returnWorldId: 0 };
/** 2026-12-02: the clock the goals come at (the HUD reads Date.now(), held there by the goal tests). */
const now0 = 1_700_000_000_000;
const goalFields = (over: Partial<DungeonGoal> = {}): DungeonGoal => ({
  worldId: 245, elapsed: 205, running: true, goal: 1, goals: 3, title: 'Kill the Mid-boss',
  lines: [{ monster: 861, killed: 2, total: 4 }, { monster: 1157, killed: 1, total: 1 }], walls: [[1052, 592, 1052, 624]], dungeon: '',
  difficultyName: '', ...over,
});
const goal = (over: Partial<DungeonGoal> = {}): DungeonMessage => ({ type: 'dungeonGoal', inside: true, ...goalFields(over) });

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('DungeonHud (custom, owner 2026-12-01)', () => {
  it('the leader gets no ready prompt, a member does', () => {
    const { hud } = make();
    hud.handle(list);
    hud.handle(ready('waiting', OWN));
    expect(hud.prompt.isOpen).toBe(false);
    hud.handle(ready('waiting', 9));
    expect(hud.prompt.isOpen).toBe(true);
    expect(hud.prompt.window.element.textContent).toContain('Lead wants to enter Ivillis Dungeon. Are you ready?');
  });

  it('a member who already answered gets no prompt', () => {
    const { hud } = make();
    hud.handle(list);
    hud.handle(ready('ready'));
    expect(hud.prompt.isOpen).toBe(false);
  });

  it('a world not yet in the list: the list is asked once, and the prompt opens when it arrives', () => {
    const { hud, counts } = make();
    hud.handle(ready('waiting'));
    expect(counts.asks).toBe(1);
    expect(hud.prompt.isOpen).toBe(false);
    hud.handle(list);
    expect(hud.prompt.isOpen).toBe(true);
    expect(counts.asks).toBe(1);
  });

  it('a world still missing after the list arrives: "a dungeon", and the list is not asked again', () => {
    const { hud, counts } = make();
    hud.handle(ready('waiting', 9, 999));
    expect(counts.asks).toBe(1);
    hud.handle(list);
    expect(hud.prompt.isOpen).toBe(true);
    expect(hud.prompt.window.element.textContent).toContain('Lead wants to enter a dungeon. Are you ready?');
    expect(counts.asks).toBe(1);
  });

  it('{ open: false } closes the prompt', () => {
    const { hud } = make();
    hud.handle(list);
    hud.handle(ready('waiting'));
    expect(hud.prompt.isOpen).toBe(true);
    hud.handle({ type: 'dungeonReady', open: false });
    expect(hud.prompt.isOpen).toBe(false);
  });

  it('a chest offer opens the chest window, and a pick goes to the session', () => {
    const { hud, counts } = make();
    expect(hud.chest.isOpen).toBe(false);
    hud.handle({ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 });
    expect(hud.chest.isOpen).toBe(true);
    hud.chest.element.querySelector<HTMLElement>('[data-chest="1"]')!.click();
    expect(counts.picks).toEqual([1]);
  });

  it('a chest result with no offer first shows the result', () => {
    vi.useFakeTimers();
    const { hud } = make();
    hud.handle({ type: 'dungeonChest', phase: 'result', picked: 1, kinds: ['bronze', 'gold', 'silver', 'silver'], itemId: 5, count: 2, mailed: false, upgrade: 0, peek: [] });
    expect(hud.chest.isOpen).toBe(true);
    expect(hud.chest.element.textContent).toContain('Gold');
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(hud.chest.element.textContent).toContain('You got Item #5 x2.');
  });

  it('2026-12-06: the chest result shows the picked kind at once and shakes it 2 s; then all open, the line is said, and 5 s later it closes', () => {
    vi.useFakeTimers();
    const { hud, counts } = make();
    hud.handle({ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 });
    hud.chest.element.querySelector<HTMLElement>('[data-chest="2"]')!.click();
    hud.handle({ type: 'dungeonChest', phase: 'result', picked: 2, kinds: ['bronze', 'silver', 'platinum', 'gold'], itemId: 5, count: 1, mailed: false, upgrade: 0, peek: [] });
    const slot = (i: number) => hud.chest.element.querySelector<HTMLElement>(`[data-chest="${i}"]`)!;
    const words = () => [...hud.chest.element.querySelectorAll('[data-chest-word]')].map((w) => w.textContent);
    expect(words()).toEqual(['', '', 'Platinum', '']);
    expect(slot(2).dataset.tier).toBe('platinum');
    expect(slot(2).classList.contains('is-shaking')).toBe(true);
    expect([0, 1, 3].map((i) => slot(i).dataset.kind)).toEqual(['closed', 'closed', 'closed']);
    expect(counts.said).toEqual([]);
    vi.advanceTimersByTime(CHEST_SHAKE_MS - 1);
    expect(counts.said).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(words()).toEqual(['Bronze', 'Silver', 'Platinum', 'Gold']);
    expect(slot(2).classList.contains('is-shaking')).toBe(false);
    expect(slot(2).classList.contains('is-opening')).toBe(true);
    expect([0, 1, 3].map((i) => slot(i).classList.contains('is-flipping'))).toEqual([true, true, true]);
    expect(counts.said).toEqual([]); // 2026-12-08: the chat's line is the green loot line (DUNGEON_LOOT)
    vi.advanceTimersByTime(4999);
    expect(hud.chest.isOpen).toBe(true);
    vi.advanceTimersByTime(1);
    expect(hud.chest.isOpen).toBe(false);
  });

  it("2026-12-08: a party member's loot is a green system line in the chat at once", () => {
    const { hud, counts } = make();
    hud.handle({ type: 'dungeonLoot', playerId: 70003, name: 'Friend', kind: 'silver', itemId: 20211, count: 1, upgrade: 12, vip: 0 });
    expect(counts.announced).toEqual([['Friend got an Item #20211 +12 from a Silver Chest', 0xff00ff00]]);
    expect(counts.said).toEqual([]);
  });

  it('2026-12-08: the own loot line waits for the picked chest to open (the 2 s shake keeps the surprise)', () => {
    vi.useFakeTimers();
    const { hud, counts } = make();
    hud.handle({ type: 'dungeonChest', phase: 'offer', secondsLeft: 15 });
    hud.chest.element.querySelector<HTMLElement>('[data-chest="2"]')!.click();
    hud.handle({ type: 'dungeonChest', phase: 'result', picked: 2, kinds: ['silver', 'gold', 'platinum', 'gold'], itemId: 20212, count: 1, mailed: false, upgrade: 18, peek: [] });
    hud.handle({ type: 'dungeonLoot', playerId: OWN, name: 'Me', kind: 'platinum', itemId: 20212, count: 1, upgrade: 18, vip: 0 });
    hud.handle({ type: 'dungeonLoot', playerId: 70003, name: 'Friend', kind: 'gold', itemId: 20283, count: 5, upgrade: 0, vip: 0 });
    expect(counts.announced.map(([t]) => t)).toEqual(['Friend got 5 Item #20283 from a Gold Chest']);
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(counts.announced.map(([t]) => t)).toEqual([
      'Friend got 5 Item #20283 from a Gold Chest', 'You got an Item #20212 +18 from a Platinum Chest',
    ]);
    // with no chest shaking (this one has opened), the own line comes at once
    hud.handle({ type: 'dungeonLoot', playerId: OWN, name: 'Me', kind: 'gold', itemId: 7, count: 1, upgrade: 0, vip: 0 });
    expect(counts.announced.at(-1)).toEqual(['You got an Item #7 from a Gold Chest', 0xff00ff00]);
  });

  it('2026-12-08 (VIP perks): a VIP member loot line has "[VIP]" in gold; the own VIP line is plain green', () => {
    const { hud, counts } = make();
    hud.handle({ type: 'dungeonLoot', playerId: 70003, name: 'Friend', kind: 'gold', itemId: 20211, count: 1, upgrade: 0, vip: 3 });
    hud.handle({ type: 'dungeonLoot', playerId: OWN, name: 'Me', kind: 'gold', itemId: 7, count: 1, upgrade: 0, vip: 1 });
    expect(counts.announced).toEqual([
      ['[VIP] Friend got an Item #20211 from a Gold Chest', 0xffffd040], ['You got an Item #7 from a Gold Chest', 0xff00ff00],
    ]);
  });

  it('2026-12-08: a host with no announce says the loot line', () => {
    const { hud, counts } = make(undefined, undefined, false);
    hud.handle({ type: 'dungeonLoot', playerId: 70003, name: '', kind: 'bronze', itemId: 9, count: 1, upgrade: 6, vip: 0 });
    expect(counts.said).toEqual(['A party member got an Item #9 +6 from a Bronze Chest']);
  });

  it("the run's countdown is said once in the chat when it starts (after the clear), not again for a later snapshot of it", () => {
    const { hud, counts } = make();
    const run = (secondsToLeave: number, inside = true): DungeonMessage => ({
      type: 'dungeonRun', inside, worldId: 245, scrollsLeft: 3, secondsToLeave, difficulty: 0, difficultyName: '',
    });
    hud.handle(run(0));
    expect(counts.said).toEqual([]);
    hud.handle(run(90));
    expect(counts.said).toEqual(['Leaving the dungeon in 90 s.']);
    hud.handle(run(60)); // a scroll used meanwhile sends the run again
    hud.handle(run(0, false));
    expect(counts.said).toEqual(['Leaving the dungeon in 90 s.']);
  });

  it("the Leave box is in the HUD's elements, and its Yes sends DUNGEON_LEAVE", () => {
    const { hud, counts } = make();
    expect(hud.elements).toContain(hud.window.leaveConfirm.element);
    hud.handle({ type: 'dungeonRun', inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0, difficulty: 0, difficultyName: '' });
    hud.window.window.button('WIDC_LEAVE').click();
    expect(counts.leaves).toBe(0);
    hud.window.leaveConfirm.button('WIDC_YES').click();
    expect(counts.leaves).toBe(1);
  });
  it("2026-12-06: the prompt says the check's difficulty (the list's name for its index)", () => {
    const { hud } = make();
    hud.handle({ type: 'dungeonList', dungeons: [{ ...IVILLIS, name: 'Dark Ivillis', difficulties: THREE }], returnWorldId: 0 });
    hud.handle(ready('waiting', 9, 245, 2));
    expect(hud.prompt.window.element.textContent).toContain('Lead wants to enter Dark Ivillis (Hard). Are you ready?');
  });

  it('2026-12-06: the window asks the ready check and the entry at the chosen difficulty', () => {
    const { hud, counts } = make(undefined, { inParty: false, isLeader: false });
    hud.handle({ type: 'dungeonList', dungeons: [{ ...IVILLIS, difficulties: THREE }], returnWorldId: 0 });
    hud.window.element.dispatchEvent(new Event('pointerdown'));
    hud.window.element.querySelector<HTMLElement>('[data-difficulty="1"]')!.click();
    hud.window.window.button('WIDC_ENTER').click();
    expect(counts.sent).toEqual([['enter', 245, 1]]);
  });

  it("2026-12-06: DUNGEON_BOSS says '<boss> has appeared!' in the chat and big for 3 s (the game data's name when the World's is empty)", () => {
    vi.useFakeTimers();
    const { hud, counts } = make();
    expect(hud.goalElements).toContain(hud.boss.element);
    hud.handle({ type: 'dungeonBoss', monster: 1157, name: 'Dark Ivillis Guardian' });
    expect(counts.said).toEqual(['Dark Ivillis Guardian has appeared!']);
    expect(hud.boss.isShown).toBe(true);
    expect(hud.boss.element.textContent).toBe('Dark Ivillis Guardian has appeared!');
    vi.advanceTimersByTime(BOSS_BANNER_MS - 1);
    expect(hud.boss.isShown).toBe(true);
    vi.advanceTimersByTime(1);
    expect(hud.boss.isShown).toBe(false);
    hud.handle({ type: 'dungeonBoss', monster: 1157, name: '' });
    expect(counts.said[1]).toBe('Guardian has appeared!');
  });

  it('DUNGEON_GOAL (2026-12-02): the timer and the goal list show in the run world only, and tick', () => {
    vi.spyOn(Date, 'now').mockReturnValue(now0);
    const { hud } = make();
    document.body.append(...hud.goalElements);
    hud.handle(list);
    hud.handle(goal());
    hud.frame(245, now0);
    expect(hud.goal.shown).toBe(true);
    expect(hud.goal.timer.textContent).toBe('Elapsed time 00:03:25');
    const panel = hud.goal.panel;
    expect(panel.querySelector('.dungeon-goal-header')?.textContent).toBe('Ivillis Dungeon · Goal 1 of 3');
    expect(panel.querySelector('.dungeon-goal-title')?.textContent).toBe('Kill the Mid-boss');
    const rows = [...panel.querySelectorAll('.dungeon-goal-row')];
    expect(rows.map((row) => row.textContent)).toEqual(['Kill Crasher2/4', '✓ Kill Guardian1/1']);
    expect(rows.map((row) => row.classList.contains('done'))).toEqual([false, true]);
    hud.frame(245, now0 + 65_000);
    expect(hud.goal.timer.textContent).toBe('Elapsed time 00:04:30');
    // another world: hidden
    hud.frame(1, now0);
    expect(hud.goal.shown).toBe(false);
    expect(hud.goal.timer.hidden).toBe(true);
    // put out of the run: hidden in its world too
    hud.frame(245, now0);
    hud.handle({ type: 'dungeonGoal', inside: false });
    hud.frame(245, now0);
    expect(hud.goal.shown).toBe(false);
  });

  it('DUNGEON_GOAL (2026-12-02): after the clear, the title and the frozen time, no rows; the name from the host', () => {
    vi.spyOn(Date, 'now').mockReturnValue(now0);
    const names = new Map([[245, 'Ivillis Dungeon']]);
    const { hud } = make(names);
    hud.handle(goal({ running: false, elapsed: 754, goal: 3, title: 'Dungeon cleared', lines: [] }));
    hud.frame(245, now0 + 600_000);
    expect(hud.goal.timer.textContent).toBe('Elapsed time 00:12:34');
    const panel = hud.goal.panel;
    expect(panel.hasAttribute('data-cleared')).toBe(true);
    expect(panel.querySelector('.dungeon-goal-header')?.textContent).toBe('Ivillis Dungeon · Goal 3 of 3');
    expect(panel.querySelector('.dungeon-goal-title')?.textContent).toBe('Dungeon cleared');
    expect(panel.querySelectorAll('.dungeon-goal-row')).toHaveLength(0);
    expect(panel.querySelector('.dungeon-goal-cleared')?.textContent).toBe('Clear time 00:12:34');
  });

  it('DUNGEON_GOAL (2026-12-02): a goal kept by the world screen is shown by the next HUD (setGoal)', () => {
    const { hud } = make();
    hud.setGoal({ ...goalFields(), inside: true, receivedAt: now0 });
    hud.frame(245, now0 + 1_000);
    expect(hud.goal.timer.textContent).toBe('Elapsed time 00:03:26');
    expect(hud.goal.panel.querySelector('.dungeon-goal-header')?.textContent).toBe('Dungeon · Goal 1 of 3');
  });

  it("DUNGEON_GOAL (2026-12-02): the list's top goes under the windows open at the left (placeUnder), the style's own without", () => {
    const { hud } = make();
    const panel = hud.goal.panel;
    expect(panel.style.getPropertyValue('--dungeon-goals-top')).toBe('');
    hud.goal.placeUnder(302);
    expect(panel.style.getPropertyValue('--dungeon-goals-top')).toBe('302px');
    hud.goal.placeUnder(null);
    expect(panel.style.getPropertyValue('--dungeon-goals-top')).toBe('');
  });

  // custom (owner 2026-12-15): the dungeon grade
  const grade: DungeonMessage = {
    type: 'dungeonGrade', grade: 'S', seconds: 900, deaths: 0, worldId: 245, dungeon: 'Dark Ivillis', difficulty: 0, difficultyName: 'Easy',
    members: [{ playerId: OWN, name: 'Me', job: 7, level: 120 }],
  };
  const offer: DungeonMessage = { type: 'dungeonChest', phase: 'offer', secondsLeft: 15 };

  beforeEach(() => { HTMLCanvasElement.prototype.getContext = (() => null) as never; }); // jsdom draws nothing

  it('2026-12-15: a graded run shows its chests on the grade screen, not in the window', () => {
    const { hud, counts } = make();
    hud.handle(grade);
    hud.handle(offer);
    expect([hud.grade.isOpen, hud.chest.isOpen]).toEqual([true, false]);
    hud.grade.element.querySelector<HTMLButtonElement>('[data-chest="1"]')!.click();
    expect(counts.picks).toEqual([1]);
  });

  it('2026-12-15: closed before the pick, the chest window takes the offer and the result over', () => {
    const { hud, counts } = make();
    hud.handle(grade);
    hud.handle(offer);
    hud.grade.close();
    expect([hud.grade.isOpen, hud.chest.isOpen]).toEqual([false, true]);
    hud.chest.element.querySelector<HTMLButtonElement>('[data-chest="3"]')!.click();
    expect(counts.picks).toEqual([3]);
  });

  it('2026-12-15: leaving the run closes the grade screen', () => {
    const { hud } = make();
    hud.handle(grade);
    hud.handle({ type: 'dungeonRun', inside: false, worldId: 0, scrollsLeft: null, secondsToLeave: 0, difficulty: 0, difficultyName: '' });
    expect(hud.grade.isOpen).toBe(false);
  });
});
