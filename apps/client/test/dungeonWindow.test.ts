// @vitest-environment jsdom
// custom (owner 2026-12-01): the Dungeons window (world/dungeon/dungeonWindow.ts): the list, the party's ready check and the
// Ready check, Enter, Return and Leave buttons.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DungeonEntry } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { DungeonWindow } from '../src/world/dungeon/dungeonWindow';
import type { DungeonHost } from '../src/world/dungeon/dungeonWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

const IVILLIS: DungeonEntry = {
  worldId: 245, name: 'Ivillis Dungeon', kind: 'daily', minLevel: 45, maxLevel: 70, minPlayers: 1, maxPlayers: 4,
  clearsPerReset: 1, myClears: 0, secondsToReset: 3600,
};
const CLEARED: DungeonEntry = { ...IVILLIS, myClears: 1 };
const WEEKLY_CLEARED: DungeonEntry = { ...CLEARED, kind: 'weekly' };

function host(party: { inParty: boolean; isLeader: boolean } = { inParty: false, isLeader: false }): DungeonHost & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    calls,
    ask: () => { calls.push(['ask']); },
    readyCheck: (id) => { calls.push(['readyCheck', id]); },
    enter: (id) => { calls.push(['enter', id]); },
    returnToRun: () => { calls.push(['return']); },
    leave: () => { calls.push(['leave']); },
    answer: (ready) => { calls.push(['answer', ready]); },
    pick: (slot) => { calls.push(['pick', slot]); },
    party: () => party,
    say: (text) => { calls.push(['say', text]); },
  };
}

function open(h: DungeonHost): DungeonWindow {
  const window = new DungeonWindow(art, h);
  document.body.append(window.element);
  window.toggle();
  return window;
}

const rows = (w: DungeonWindow) => [...w.element.querySelectorAll<HTMLElement>('[data-dungeon]')];
const cells = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-cell]')].map((cell) => cell.textContent);
const button = (w: DungeonWindow, id: string) => w.element.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!;
const shown = (b: HTMLElement) => !b.hidden;
const lit = (w: DungeonWindow) => !button(w, 'WIDC_ENTER').hasAttribute('data-unlit');

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('DungeonWindow (custom, owner 2026-12-01)', () => {
  it('opening asks once; the title is "Dungeons"', () => {
    const h = host();
    const w = open(h);
    expect(w.isOpen).toBe(true);
    expect(h.calls).toEqual([['ask']]);
    expect(w.element.querySelector('.hud-window-title')!.textContent).toBe('Dungeons');
  });

  it('a row per dungeon: its name, the levels, the players, Not cleared / Cleared and the time to the reset', () => {
    const w = open(host());
    w.setList([IVILLIS], 0);
    expect(rows(w).map(cells)).toEqual([['Ivillis Dungeon', 'Lv 45-70', '1-4', 'Not cleared', 'Resets in 1 h 0 m']]);
    w.setList([CLEARED], 0);
    expect(cells(rows(w)[0]!)[3]).toBe('Cleared');
  });

  it('solo: Enter enters; a cleared dungeon says so and does not enter (weekly: this week)', () => {
    const h = host();
    const w = open(h);
    w.setList([IVILLIS], 0);
    button(w, 'WIDC_ENTER').click();
    expect(h.calls.slice(1)).toEqual([['enter', 245]]);
    h.calls.length = 0;
    w.setList([CLEARED], 0);
    expect(shown(button(w, 'WIDC_ENTER'))).toBe(true);
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['say', 'You have already cleared this dungeon today.']]);
    h.calls.length = 0;
    w.setList([WEEKLY_CLEARED], 0);
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['say', 'You have already cleared this dungeon this week.']]);
  });

  it('a party member: Ready check and Enter say only the leader can', () => {
    const h = host({ inParty: true, isLeader: false });
    const w = open(h);
    w.setList([IVILLIS], 0);
    h.calls.length = 0;
    button(w, 'WIDC_READY').click();
    button(w, 'WIDC_ENTER').click();
    const line = ['say', 'Only the party leader can start the ready check.'];
    expect(h.calls).toEqual([line, line]);
  });

  it('the party leader: Ready check asks; Enter waits for every member, then enters; a member that cannot shows its reason', () => {
    const h = host({ inParty: true, isLeader: true });
    const w = open(h);
    w.setList([IVILLIS], 0);
    h.calls.length = 0;
    button(w, 'WIDC_READY').click();
    expect(h.calls).toEqual([['readyCheck', 245]]);
    h.calls.length = 0;
    w.setReady({
      open: true, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 20, canEnter: false,
      members: [
        { playerId: 1, name: 'Lead', state: 'ready', reason: '' },
        { playerId: 2, name: 'Slow', state: 'waiting', reason: '' },
        { playerId: 3, name: 'Low', state: 'cannot', reason: 'Level 45-70 only' },
      ],
    });
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([]);
    const members = [...w.element.querySelectorAll<HTMLElement>('[data-member]')];
    expect(members.map((m) => [...m.querySelectorAll('[data-cell]')].map((c) => c.textContent))).toEqual([
      ['Lead', 'Ready'], ['Slow', 'Waiting'], ['Low', 'Level 45-70 only'],
    ]);
    w.setReady({ open: true, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 10, canEnter: true, members: [] });
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['enter', 245]]);
  });

  it('a ready check that closes (open: false) clears the members and Enter waits again', () => {
    const h = host({ inParty: true, isLeader: true });
    const w = open(h);
    w.setList([IVILLIS], 0);
    w.setReady({ open: true, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 10, canEnter: true, members: [] });
    w.setReady({ open: false });
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([]);
    expect(w.element.querySelectorAll('[data-member]').length).toBe(0);
  });

  it('Return shows only with a run to return to; Leave only while inside a run', () => {
    const h = host();
    const w = open(h);
    w.setList([IVILLIS], 0);
    expect([shown(button(w, 'WIDC_RETURN')), shown(button(w, 'WIDC_LEAVE'))]).toEqual([false, false]);
    w.setList([IVILLIS], 245);
    expect(shown(button(w, 'WIDC_RETURN'))).toBe(true);
    h.calls.length = 0;
    button(w, 'WIDC_RETURN').click();
    expect(h.calls).toEqual([['return']]);
    w.setRun({ inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0 });
    expect(shown(button(w, 'WIDC_LEAVE'))).toBe(true);
    h.calls.length = 0;
    button(w, 'WIDC_LEAVE').click();
    w.leaveConfirm.button('WIDC_YES').click();
    expect(h.calls).toEqual([['leave']]);
    w.setRun({ inside: false, worldId: 0, scrollsLeft: null, secondsToLeave: 0 });
    expect(shown(button(w, 'WIDC_LEAVE'))).toBe(false);
  });

  it('Leave asks first ("Leave the dungeon? ..."): No and the close box send nothing, Yes sends DUNGEON_LEAVE once', () => {
    const h = host();
    const w = open(h);
    document.body.append(w.leaveConfirm.element);
    w.setRun({ inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0 });
    h.calls.length = 0;
    button(w, 'WIDC_LEAVE').click();
    expect(w.leaveConfirm.isOpen).toBe(true);
    expect(w.leaveConfirm.control('WIDC_TEXT1').textContent).toBe("Leave the dungeon? You can't come back to this run.");
    expect(h.calls).toEqual([]);
    w.leaveConfirm.button('WIDC_NO').click();
    expect(w.leaveConfirm.isOpen).toBe(false);
    button(w, 'WIDC_LEAVE').click();
    w.leaveConfirm.element.querySelector<HTMLElement>('.hud-window-close')!.click();
    expect(w.leaveConfirm.isOpen).toBe(false);
    expect(h.calls).toEqual([]);
    button(w, 'WIDC_LEAVE').click();
    w.leaveConfirm.button('WIDC_YES').click();
    w.leaveConfirm.button('WIDC_YES').click();
    expect(h.calls).toEqual([['leave']]);
    expect(w.leaveConfirm.isOpen).toBe(false);
  });

  it('the Leave box closes by itself when the World puts the player out meanwhile', () => {
    const h = host();
    const w = open(h);
    w.setRun({ inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0 });
    button(w, 'WIDC_LEAVE').click();
    expect(w.leaveConfirm.isOpen).toBe(true);
    w.setRun({ inside: false, worldId: 245, scrollsLeft: 3, secondsToLeave: 0 });
    expect(w.leaveConfirm.isOpen).toBe(false);
  });

  it('inside, "Leaving in N s." counts down from the moment the World sent it, then goes', () => {
    vi.useFakeTimers();
    const w = open(host());
    const status = () => w.window.control('WIDC_STATIC2').textContent;
    w.setRun({ inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 90 });
    expect(status()).toBe('You are in the dungeon. Leaving in 90 s. Resurrection scrolls: 3.');
    vi.advanceTimersByTime(3000);
    expect(status()).toBe('You are in the dungeon. Leaving in 87 s. Resurrection scrolls: 3.');
    // a run the world screen kept across a world change counts from its arrival
    w.setRun({ inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 90, receivedAt: Date.now() - 10_000 });
    expect(status()).toBe('You are in the dungeon. Leaving in 80 s. Resurrection scrolls: 3.');
    vi.advanceTimersByTime(80_000);
    expect(status()).toBe('You are in the dungeon. Resurrection scrolls: 3.');
  });

  it('Enter is lit only when it can go: alone on a dungeon not cleared (unlit it still says why)', () => {
    const h = host();
    const w = open(h);
    expect(lit(w)).toBe(false); // no list yet
    w.setList([IVILLIS], 0);
    expect(lit(w)).toBe(true);
    w.setList([CLEARED], 0);
    expect(lit(w)).toBe(false);
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['say', 'You have already cleared this dungeon today.']]);
    // choosing a row not cleared lights it
    w.setList([CLEARED, { ...IVILLIS, worldId: 246, name: 'Second Dungeon' }], 0);
    expect(lit(w)).toBe(false);
    w.element.dispatchEvent(new Event('pointerdown'));
    rows(w)[1]!.click();
    expect(lit(w)).toBe(true);
  });

  it('Enter lights up for the party leader once every member is ready; never for a member', () => {
    const h = host({ inParty: true, isLeader: true });
    const w = open(h);
    w.setList([IVILLIS], 0);
    expect(lit(w)).toBe(false);
    const check = { open: true as const, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 20, members: [] };
    w.setReady({ ...check, canEnter: false });
    expect(lit(w)).toBe(false);
    w.setReady({ ...check, canEnter: true });
    expect(lit(w)).toBe(true);
    w.setReady({ open: false });
    expect(lit(w)).toBe(false);
    const member = open(host({ inParty: true, isLeader: false }));
    member.setList([IVILLIS], 0);
    member.setReady({ ...check, canEnter: true });
    expect(lit(member)).toBe(false);
  });

  it('a party joined while the window is open: Enter goes unlit at the next tick', () => {
    vi.useFakeTimers();
    const party = { inParty: false, isLeader: false };
    const w = open(host(party));
    w.setList([IVILLIS], 0);
    expect(lit(w)).toBe(true);
    party.inParty = true;
    party.isLeader = true;
    vi.advanceTimersByTime(1000);
    expect(lit(w)).toBe(false);
  });

  it('the reset countdown ticks, and at 0 the list is asked again (once)', () => {
    vi.useFakeTimers();
    const h = host();
    const w = open(h);
    w.setList([{ ...IVILLIS, secondsToReset: 3 }], 0);
    expect(cells(rows(w)[0]!)[4]).toBe('Resets in 3 s');
    h.calls.length = 0;
    vi.advanceTimersByTime(2000);
    expect(cells(rows(w)[0]!)[4]).toBe('Resets in 1 s');
    expect(h.calls).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(h.calls).toEqual([['ask']]);
    vi.advanceTimersByTime(5000);
    expect(h.calls).toEqual([['ask']]);
  });

  it('closed, it stops counting', () => {
    vi.useFakeTimers();
    const h = host();
    const w = open(h);
    w.setList([{ ...IVILLIS, secondsToReset: 2 }], 0);
    w.close();
    h.calls.length = 0;
    vi.advanceTimersByTime(5000);
    expect(h.calls).toEqual([]);
  });

  it('a tick updates only the countdown: the rows stay, so a click between two ticks still selects its row', () => {
    vi.useFakeTimers();
    const h = host();
    const w = open(h);
    const second: DungeonEntry = { ...IVILLIS, worldId: 246, name: 'Second Dungeon' };
    w.setList([IVILLIS, second], 0);
    w.element.dispatchEvent(new Event('pointerdown'));
    const before = rows(w);
    vi.advanceTimersByTime(1000);
    const after = rows(w);
    expect(after[1]).toBe(before[1]);
    expect(cells(after[0]!)[4]).toBe('Resets in 59 m');
    before[1]!.click();
    expect(rows(w)[1]!.getAttribute('aria-selected')).toBe('true');
    vi.advanceTimersByTime(1000);
    expect(rows(w)[1]!.getAttribute('aria-selected')).toBe('true');
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['enter', 246]]);
  });
});
