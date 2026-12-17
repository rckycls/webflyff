// @vitest-environment jsdom
// custom (owner 2026-12-01): the Dungeons window (world/dungeon/dungeonWindow.ts): the list, the party's ready check and the
// Ready check, Enter, Return and Leave buttons. 2026-12-06 (Dark Ivillis): the big rows, the picture and the difficulties.
// 2026-12-08: no maximum level ("Lv 60+"), each difficulty's level on its button, the bosses' rates in its tooltip.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DungeonDifficulty, DungeonEntry, DungeonRankBoard, DungeonRankEntry } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import {
  DungeonWindow, RANK_LOADING, RANK_NO_ANSWER, RANK_NO_CLEARS, RANK_NO_OWN, difficultyText, levelText, rankTime, resetAtText, resetLine,
} from '../src/world/dungeon/dungeonWindow';
import type { DungeonHost } from '../src/world/dungeon/dungeonWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };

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
const IVILLIS: DungeonEntry = {
  worldId: 245, name: 'Ivillis Dungeon', kind: 'daily', minLevel: 45, maxLevel: 70, minPlayers: 1, maxPlayers: 4,
  clearsPerReset: 1, myClears: 0, secondsToReset: 3600, difficulties: THREE,
  description: 'Darkness has swallowed the Temple of Ivillis, and its guardians wait in the shadows for a party brave enough to face them.',
};
const CLEARED: DungeonEntry = { ...IVILLIS, myClears: 1 };
const WEEKLY_CLEARED: DungeonEntry = { ...CLEARED, kind: 'weekly' };

function host(party: { inParty: boolean; isLeader: boolean } = { inParty: false, isLeader: false }): DungeonHost & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  return {
    calls,
    ask: () => { calls.push(['ask']); },
    readyCheck: (id, difficulty) => { calls.push(['readyCheck', id, difficulty]); },
    enter: (id, difficulty) => { calls.push(['enter', id, difficulty]); },
    returnToRun: () => { calls.push(['return']); },
    leave: () => { calls.push(['leave']); },
    answer: (ready) => { calls.push(['answer', ready]); },
    pick: (slot) => { calls.push(['pick', slot]); },
    rank: (id, difficulty) => { calls.push(['rank', id, difficulty]); },
    jobName: (job) => (job === 16 ? 'Lord Templer' : ''),
    peek: (slot) => { calls.push(['peek', slot]); },
    party: () => party,
    say: (text) => { calls.push(['say', text]); },
  };
}

function open(h: DungeonHost, withArt: UiArt = art): DungeonWindow {
  const window = new DungeonWindow(withArt, h);
  document.body.append(window.element);
  window.toggle();
  return window;
}

const rows = (w: DungeonWindow) => [...w.element.querySelectorAll<HTMLElement>('[data-dungeon]')];
const cells = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-cell]')].map((cell) => cell.textContent);
const button = (w: DungeonWindow, id: string) => w.element.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!;
const shown = (b: HTMLElement) => !b.hidden;
const lit = (w: DungeonWindow) => !button(w, 'WIDC_ENTER').hasAttribute('data-unlit');
const levels = (w: DungeonWindow) => [...w.element.querySelectorAll<HTMLElement>('[data-difficulty]')];
/** 2026-12-08: a difficulty button's name (its level is under it, small). */
const levelName = (b: HTMLElement) => b.querySelector('.hud-dungeons-level-name')!.textContent;
const levelMin = (b: HTMLElement) => b.querySelector('[data-cell="difficulty-level"]')!.textContent;
const checked = (w: DungeonWindow) => levels(w).filter((b) => b.getAttribute('aria-checked') === 'true').map(levelName);
const tips = (w: DungeonWindow) => levels(w).map((b) => b.title);
const description = (w: DungeonWindow) => w.element.querySelector('.hud-dungeons-description')?.textContent;
const pips = (badge: Element) => [...badge.querySelectorAll('.hud-dungeons-pip')].map((p) => (p.hasAttribute('data-on') ? 'on' : 'off'));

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

  it('a row per dungeon: its picture, its name, the levels, the players, the clears left and the time to the reset', () => {
    const w = open(host());
    w.setList([IVILLIS], 0);
    expect(rows(w).map(cells)).toEqual([['Ivillis Dungeon', 'Lv 45-70', '1-4 players', 'Clears left 1/1', 'Resets 12:00 AM\nin 1 h 0 m']]);
    expect(rows(w)[0]!.querySelector<HTMLElement>('.hud-dungeons-thumb')!.style.backgroundImage).toBe('url("/assets/ui/dungeon_245.png")');
    w.setList([{ ...IVILLIS, clearsPerReset: 2 }], 0);
    expect(cells(rows(w)[0]!)[3]).toBe('Clears left 2/2');
    w.setList([CLEARED], 0);
    expect(cells(rows(w)[0]!)[3]).toBe('Clears left 0/1');
    expect(rows(w)[0]!.querySelector('[data-cell="clears"]')!.hasAttribute('data-none')).toBe(true);
  });

  it('2026-12-07: the clears badge has a pip per clear, lit while left; grey with none left; no pips past 10', () => {
    const w = open(host());
    const badge = () => rows(w)[0]!.querySelector('[data-cell="clears"]')!;
    w.setList([{ ...IVILLIS, clearsPerReset: 2, myClears: 1 }], 0);
    expect(pips(badge())).toEqual(['on', 'off']);
    expect(badge().hasAttribute('data-none')).toBe(false);
    w.setList([{ ...IVILLIS, clearsPerReset: 2, myClears: 2 }], 0);
    expect(pips(badge())).toEqual(['off', 'off']);
    expect(badge().hasAttribute('data-none')).toBe(true);
    w.setList([{ ...IVILLIS, clearsPerReset: 11 }], 0);
    expect(pips(badge())).toEqual([]);
    expect(badge().textContent).toBe('Clears left 11/11');
    // the same badge on the big picture beside the list
    w.setList([{ ...IVILLIS, clearsPerReset: 2, myClears: 1 }], 0);
    const big = w.element.querySelector('.hud-dungeons-picture .hud-dungeons-clears')!;
    expect(big.textContent).toBe('Clears left 1/2');
    expect(pips(big)).toEqual(['on', 'off']);
  });

  it('2026-12-07: every daily dungeon resets at 12:00 AM (weekly: Monday), said with the time left', () => {
    expect(resetAtText('daily')).toBe('Resets 12:00 AM');
    expect(resetAtText('weekly')).toBe('Resets Mon 12:00 AM');
    expect(resetLine('daily', 5 * 3600 + 3 * 60)).toBe('Resets 12:00 AM\nin 5 h 3 m');
    const w = open(host());
    w.setList([{ ...IVILLIS, kind: 'weekly', secondsToReset: 2 * 86400 + 3 * 3600 }], 0);
    expect(cells(rows(w)[0]!)[4]).toBe('Resets Mon 12:00 AM\nin 2 d 3 h');
    expect(w.element.querySelector('.hud-dungeons-about')!.textContent).toBe('Weekly · Lv 45-70 · Resets Mon 12:00 AM');
    w.setList([IVILLIS], 0);
    expect(w.element.querySelector('.hud-dungeons-about')!.textContent).toBe('Daily · Lv 45-70 · Resets 12:00 AM');
  });

  it('2026-12-06: the chosen dungeon beside the list: its picture big (the plain ground when the build has none), Easy chosen first', () => {
    const w = open(host());
    w.setList([IVILLIS], 0);
    const picture = w.element.querySelector<HTMLElement>('.hud-dungeons-picture')!;
    expect(picture.style.backgroundImage).toBe('url("/assets/ui/dungeon_245.png")');
    expect(picture.querySelector('.hud-dungeons-picture-name')!.textContent).toBe('Ivillis Dungeon');
    expect(levels(w).map(levelName)).toEqual(['Easy', 'Medium', 'Hard']);
    expect(levels(w).map(levelMin)).toEqual(['Lv 60+', 'Lv 80+', 'Lv 120+']); // 2026-12-08
    expect(checked(w)).toEqual(['Easy']);
    // 2026-12-07: the rates are each button's tooltip; under the buttons, the dungeon's description. 2026-12-08: the level
    // first, the bosses' own HP and damage last (2026-12-09: HP per bar and the stacked bars)
    expect(tips(w)).toEqual([
      'Lv 60+ · Monsters HP x1, damage x1 · EXP x1 · Boss drops x1 · Mid-bosses 1,250,000 HP · Final boss 3,750,000 HP · Bosses damage x1',
      'Lv 80+ · Monsters HP x3, damage x3 · EXP x2 · Boss drops x1 · Mid-bosses 2,500,000 HP x2 bars · Final boss 7,500,000 HP x2 bars · Bosses damage x2',
      'Lv 120+ · Monsters HP x8, damage x8 · EXP x4 · Boss drops x2 · Mid-bosses 5,000,000 HP x4 bars · Final boss 15,000,000 HP x4 bars · Bosses damage x4',
    ]);
    expect(description(w)).toBe('Darkness has swallowed the Temple of Ivillis, and its guardians wait in the shadows for a party brave enough to face them.');
    expect(w.element.querySelector('.hud-dungeons-rates')).toBeNull();
    const plain = open(host(), { url: () => '', sheets: null });
    plain.setList([IVILLIS], 0);
    expect(plain.element.querySelector('.hud-dungeons-picture')!.hasAttribute('data-plain')).toBe(true);
    expect(plain.element.querySelector('.hud-dungeons-thumb')!.hasAttribute('data-plain')).toBe(true);
  });

  it('2026-12-08: no maximum level from the World (0): the row and the line under the picture say "Lv 60+"', () => {
    const w = open(host());
    w.setList([{ ...IVILLIS, minLevel: 60, maxLevel: 0 }], 0);
    expect(cells(rows(w)[0]!)[1]).toBe('Lv 60+');
    expect(w.element.querySelector('.hud-dungeons-about')!.textContent).toBe('Daily · Lv 60+ · Resets 12:00 AM');
    expect([levelText(60), levelText(45, 70)]).toEqual(['Lv 60+', 'Lv 45-70']);
    expect(difficultyText(THREE[2]!)).toBe('Lv 120+ · Monsters HP x8, damage x8 · EXP x4 · Boss drops x2 · Mid-bosses 5,000,000 HP x4 bars · Final boss 15,000,000 HP x4 bars · Bosses damage x4');
    // a difficulty without SetBossHp: the rates only (no "Monsters", no boss HP or damage)
    const normal = { name: 'Normal', hp: 100, damage: 100, exp: 100, bossDrops: 1, minLevel: 45, bossDamage: 0, midBossHp: 0, finalBossHp: 0, bossBars: 0 };
    expect(difficultyText(normal)).toBe('Lv 45+ · HP x1 · Damage x1 · EXP x1 · Boss drops x1');
  });

  it('2026-12-06: solo, a difficulty pressed is the one Enter goes in at, kept per dungeon', () => {
    const h = host();
    const w = open(h);
    w.setList([IVILLIS, { ...IVILLIS, worldId: 246, name: 'Second Dungeon' }], 0);
    w.element.dispatchEvent(new Event('pointerdown'));
    levels(w)[2]!.click();
    expect(checked(w)).toEqual(['Hard']);
    expect(description(w)).toBe('Darkness has swallowed the Temple of Ivillis, and its guardians wait in the shadows for a party brave enough to face them.');
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['enter', 245, 2]]);
    rows(w)[1]!.click();
    expect(checked(w)).toEqual(['Easy']);
    rows(w)[0]!.click();
    expect(checked(w)).toEqual(['Hard']);
  });

  it("2026-12-06: the leader's check asks at his difficulty; a pick while it is open asks again; the status says it", () => {
    const h = host({ inParty: true, isLeader: true });
    const w = open(h);
    w.setList([IVILLIS], 0);
    w.element.dispatchEvent(new Event('pointerdown'));
    levels(w)[1]!.click();
    h.calls.length = 0;
    button(w, 'WIDC_READY').click();
    expect(h.calls).toEqual([['readyCheck', 245, 1]]);
    h.calls.length = 0;
    const check = { open: true as const, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 20, canEnter: false, members: [] };
    w.setReady({ ...check, difficulty: 1 });
    expect(w.window.control('WIDC_STATIC2').textContent).toBe('Ready check (Medium): 20 s');
    levels(w)[2]!.click();
    expect(h.calls).toEqual([['readyCheck', 245, 2]]);
    w.setReady({ ...check, difficulty: 2, canEnter: true });
    expect(checked(w)).toEqual(['Hard']);
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['enter', 245, 2]]);
  });

  it("2026-12-06: a member sees the check's difficulty; a press says only the leader chooses, and asks nothing", () => {
    const h = host({ inParty: true, isLeader: false });
    const w = open(h);
    w.setList([IVILLIS], 0);
    w.setReady({ open: true, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 20, canEnter: false, members: [], difficulty: 2 });
    expect(checked(w)).toEqual(['Hard']);
    expect(levels(w).every((b) => b.hasAttribute('data-locked'))).toBe(true);
    w.element.dispatchEvent(new Event('pointerdown'));
    h.calls.length = 0;
    levels(w)[0]!.click();
    expect(h.calls).toEqual([['say', 'Only the party leader can choose the difficulty.']]);
    expect(checked(w)).toEqual(['Hard']);
  });

  it('solo: Enter enters; a cleared dungeon says so and does not enter (weekly: this week)', () => {
    const h = host();
    const w = open(h);
    w.setList([IVILLIS], 0);
    button(w, 'WIDC_ENTER').click();
    expect(h.calls.slice(1)).toEqual([['enter', 245, 0]]);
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
    expect(h.calls).toEqual([['readyCheck', 245, 0]]);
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
    expect(h.calls).toEqual([['enter', 245, 0]]);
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

  it('2026-12-15: with two dungeons, Enter belongs to the dungeon of the ready check; the status names it', () => {
    const FROZEN: DungeonEntry = { ...IVILLIS, worldId: 247, name: 'Frozen Kebaras', kind: 'weekly' };
    const h = host({ inParty: true, isLeader: true });
    const w = open(h);
    w.setList([IVILLIS, FROZEN], 0);
    w.element.dispatchEvent(new Event('pointerdown'));
    w.setReady({ open: true, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 24, canEnter: true, difficulty: 2, members: [] });
    expect(w.window.control('WIDC_STATIC2').textContent).toBe('Ready check: Ivillis Dungeon (Hard): 24 s - everyone is ready');
    expect(lit(w)).toBe(true);
    rows(w)[1]!.click(); // the other dungeon is chosen
    expect(lit(w)).toBe(false);
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([]);
    rows(w)[0]!.click(); // the check's dungeon again
    expect(lit(w)).toBe(true);
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['enter', 245, 2]]);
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
    // 2026-12-06: the run's difficulty
    w.setRun({ inside: true, worldId: 245, scrollsLeft: 3, secondsToLeave: 0, difficulty: 2, difficultyName: 'Hard' });
    expect(status()).toBe('You are in the dungeon. Difficulty: Hard. Resurrection scrolls: 3.');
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
    expect(cells(rows(w)[0]!)[4]).toBe('Resets 12:00 AM\nin 3 s');
    h.calls.length = 0;
    vi.advanceTimersByTime(2000);
    expect(cells(rows(w)[0]!)[4]).toBe('Resets 12:00 AM\nin 1 s');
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
    expect(cells(after[0]!)[4]).toBe('Resets 12:00 AM\nin 59 m');
    before[1]!.click();
    expect(rows(w)[1]!.getAttribute('aria-selected')).toBe('true');
    vi.advanceTimersByTime(1000);
    expect(rows(w)[1]!.getAttribute('aria-selected')).toBe('true');
    h.calls.length = 0;
    button(w, 'WIDC_ENTER').click();
    expect(h.calls).toEqual([['enter', 246, 0]]);
  });
});

describe('DungeonWindow: the Team and Rankings tabs (custom, owner 2026-12-16)', () => {
  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never; // jsdom draws nothing
    vi.useFakeTimers();
  });

  const entry = (rank: number, over: Partial<DungeonRankEntry> = {}): DungeonRankEntry => ({
    rank, playerId: 100 + rank, name: `Player${rank}`, job: 16, level: 120, grade: 'S', seconds: 342, deaths: 1, ...over,
  });
  const board = (difficulty: number, over: Partial<DungeonRankBoard> = {}): DungeonRankBoard => ({
    worldId: 245, difficulty, mine: null, top: [], ...over,
  });
  const tab = (w: DungeonWindow, name: 'team' | 'rankings') => w.element.querySelector<HTMLElement>(`[data-tab="${name}"]`)!;
  const part = (w: DungeonWindow, id: string) => w.element.querySelector<HTMLElement>(`[data-control="${id}"]`)!;
  const panel = (w: DungeonWindow) => part(w, 'WIDC_CUSTOM2');
  const asks = (h: { calls: unknown[][] }) => h.calls.filter((c) => c[0] === 'rank').map((c) => c.slice(1));
  const opened = (party?: { inParty: boolean; isLeader: boolean }) => {
    const h = host(party);
    const w = open(h);
    w.element.dispatchEvent(new Event('pointerdown'));
    w.setList([IVILLIS], 0);
    return { h, w };
  };
  const ready = { open: true, worldId: 245, leaderId: 1, leaderName: 'Lead', secondsLeft: 30, canEnter: false, members: [] } as const;

  it('the time', () => {
    expect([rankTime(5), rankTime(342), rankTime(3725)]).toEqual(['0:05', '5:42', '1:02:05']);
  });

  it('Team at first; Rankings asks for the chosen board and draws it, the own row on top and in the ten', () => {
    const { h, w } = opened();
    expect(tab(w, 'team').getAttribute('aria-selected')).toBe('true');
    expect(panel(w).hidden).toBe(true);
    expect(part(w, 'WIDC_LISTBOX2').hidden).toBe(false);
    expect(asks(h)).toEqual([]);
    tab(w, 'rankings').click();
    expect(asks(h)).toEqual([[245, 0]]);
    expect(part(w, 'WIDC_LISTBOX2').hidden).toBe(true);
    expect(part(w, 'WIDC_STATIC3').hidden).toBe(true);
    expect(panel(w).textContent).toBe(RANK_LOADING);
    expect(w.element.querySelector('.hud-dungeons-board-title')!.textContent).toBe('Best times: Ivillis Dungeon (Easy)');
    const top = Array.from({ length: 10 }, (_, i) => entry(i + 1));
    w.setRank(board(0, { mine: top[2]!, top }));
    const mine = panel(w).querySelector<HTMLElement>('[data-rank-mine]')!;
    expect(cells(mine)).toEqual(['#3', 'Player3', '', '', '5:42']);
    expect(mine.hasAttribute('data-own')).toBe(true);
    expect(mine.title).toBe('Player3, Lord Templer, Lv 120, 1 death');
    expect(mine.querySelector('[data-grade]')!.getAttribute('data-grade')).toBe('S');
    expect(mine.querySelectorAll('.hud-dungeons-rank-icon')).toHaveLength(2); // a master's mark and the job's
    const listed = [...panel(w).querySelectorAll<HTMLElement>('.hud-dungeons-rank-top > *')];
    expect(listed).toHaveLength(10);
    expect(listed.filter((row) => row.hasAttribute('data-own')).map((row) => row.dataset.player)).toEqual(['103']);
  });

  it('nobody yet, and no own clear, in words', () => {
    const { w } = opened();
    tab(w, 'rankings').click();
    w.setRank(board(0));
    expect(panel(w).textContent).toBe(RANK_NO_OWN + RANK_NO_CLEARS);
  });

  it('asks at least 600 ms apart, keeps what it has, and asks afresh when opened again', () => {
    const { h, w } = opened();
    tab(w, 'rankings').click();
    w.setRank(board(0));
    levels(w)[1]!.click(); // at once: it waits
    levels(w)[2]!.click(); // only the last is asked
    expect(asks(h)).toEqual([[245, 0]]);
    vi.advanceTimersByTime(599);
    expect(asks(h)).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(asks(h)).toEqual([[245, 0], [245, 2]]);
    w.setRank(board(2));
    levels(w)[0]!.click(); // kept: no ask
    tab(w, 'team').click();
    tab(w, 'rankings').click();
    vi.advanceTimersByTime(5000);
    expect(asks(h)).toHaveLength(2);
    w.close();
    w.open();
    expect(asks(h)).toEqual([[245, 0], [245, 2], [245, 0]]);
  });

  it('asks once more after 2 s with no answer, then says so; the tab pressed again asks again', () => {
    const { h, w } = opened();
    tab(w, 'rankings').click();
    vi.advanceTimersByTime(1999);
    expect(asks(h)).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(asks(h)).toHaveLength(2);
    vi.advanceTimersByTime(2000);
    expect(asks(h)).toHaveLength(2);
    expect(panel(w).textContent).toBe(RANK_NO_ANSWER);
    tab(w, 'rankings').click();
    expect(asks(h)).toHaveLength(3);
  });

  it('a closed window asks no more', () => {
    const { h, w } = opened();
    tab(w, 'rankings').click();
    w.close();
    vi.advanceTimersByTime(10_000);
    expect(asks(h)).toHaveLength(1);
  });

  it('a ready check opening shows Team; its later states leave the tab alone', () => {
    const { w } = opened({ inParty: true, isLeader: true });
    tab(w, 'rankings').click();
    w.setReady(ready);
    expect(tab(w, 'team').getAttribute('aria-selected')).toBe('true');
    expect(panel(w).hidden).toBe(true);
    tab(w, 'rankings').click();
    w.setReady({ ...ready, secondsLeft: 29 });
    expect(tab(w, 'rankings').getAttribute('aria-selected')).toBe('true');
  });

  it('a party member looks at another difficulty on Rankings without changing the party\'s', () => {
    const { h, w } = opened({ inParty: true, isLeader: false });
    tab(w, 'rankings').click();
    w.setRank(board(0));
    vi.advanceTimersByTime(600);
    levels(w)[2]!.click();
    expect(asks(h)).toEqual([[245, 0], [245, 2]]);
    expect(checked(w)).toEqual(['Hard']);
    tab(w, 'team').click();
    expect(checked(w)).toEqual(['Easy']);
    expect(h.calls.filter((c) => c[0] === 'say' || c[0] === 'readyCheck')).toEqual([]);
  });
});
