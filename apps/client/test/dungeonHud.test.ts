// @vitest-environment jsdom
// custom (owner 2026-12-01): the dungeon HUD (world/dungeon/dungeonHud.ts): which messages open the ready prompt, and the
// chest window.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DungeonEntry, DungeonGoal, DungeonMessage } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { DungeonHud } from '../src/world/dungeon/dungeonHud';
import type { DungeonHudHost } from '../src/world/dungeon/dungeonHud';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const OWN = 7;
const IVILLIS: DungeonEntry = {
  worldId: 245, name: 'Ivillis Dungeon', kind: 'daily', minLevel: 45, maxLevel: 70, minPlayers: 1, maxPlayers: 4,
  clearsPerReset: 1, myClears: 0, secondsToReset: 3600,
};

type Ready = Extract<DungeonMessage, { type: 'dungeonReady'; open: true }>;
function ready(state: 'waiting' | 'ready', leaderId = 9, worldId = 245): Ready {
  return {
    type: 'dungeonReady', open: true, worldId, leaderId, leaderName: 'Lead', secondsLeft: 30, canEnter: false,
    members: [{ playerId: leaderId, name: 'Lead', state: 'ready', reason: '' }, { playerId: OWN, name: 'Me', state, reason: '' }],
  };
}

function make(names?: Map<number, string>): { hud: DungeonHud; counts: { asks: number; picks: number[]; said: string[]; leaves: number } } {
  const counts = { asks: 0, picks: [] as number[], said: [] as string[], leaves: 0 };
  const session = {
    sendDungeonList: () => { counts.asks += 1; },
    sendDungeonReadyCheck: () => {}, sendDungeonReadyAnswer: () => {}, sendDungeonEnter: () => {}, sendDungeonReturn: () => {},
    sendDungeonLeave: () => { counts.leaves += 1; }, sendDungeonChestPick: (slot: number) => { counts.picks.push(slot); },
  };
  const host: DungeonHudHost = {
    session, party: () => ({ inParty: true, isLeader: false }), say: (text) => { counts.said.push(text); }, ownPlayerId: () => OWN, itemName: (id) => `Item #${id}`,
    moverName: (id) => (id === 861 ? 'Crasher' : id === 1157 ? 'Guardian' : null), names,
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
  lines: [{ monster: 861, killed: 2, total: 4 }, { monster: 1157, killed: 1, total: 1 }], walls: [[1052, 592, 1052, 624]], ...over,
});
const goal = (over: Partial<DungeonGoal> = {}): DungeonMessage => ({ type: 'dungeonGoal', inside: true, ...goalFields(over) });

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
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
    const { hud } = make();
    hud.handle({ type: 'dungeonChest', phase: 'result', picked: 1, kinds: ['bronze', 'gold', 'silver', 'silver'], itemId: 5, count: 2, mailed: false });
    expect(hud.chest.isOpen).toBe(true);
    expect(hud.chest.element.textContent).toContain('Gold');
    expect(hud.chest.element.textContent).toContain('You got Item #5 x2.');
  });

  it("the run's countdown is said once in the chat when it starts (after the clear), not again for a later snapshot of it", () => {
    const { hud, counts } = make();
    const run = (secondsToLeave: number, inside = true): DungeonMessage => ({ type: 'dungeonRun', inside, worldId: 245, scrollsLeft: 3, secondsToLeave });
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
    hud.handle({ type: 'dungeonRun', inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0 });
    hud.window.window.button('WIDC_LEAVE').click();
    expect(counts.leaves).toBe(0);
    hud.window.leaveConfirm.button('WIDC_YES').click();
    expect(counts.leaves).toBe(1);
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
});
