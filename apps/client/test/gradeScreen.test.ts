// @vitest-environment jsdom
// custom (owner 2026-12-15): the dungeon grade's screen (world/dungeon/gradeScreen.ts): the letters, the run's line, the
// chests, the picture's choice, the share presses and the closing.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DungeonChestResult, DungeonGrade } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { CHEST_SHAKE_MS } from '../src/world/dungeon/chestBoard';
import type { PictureKind } from '../src/world/dungeon/gradePicture';
import { GradeScreen } from '../src/world/dungeon/gradeScreen';
import type { ShareEnv } from '../src/world/dungeon/gradeShare';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const member = (playerId: number, name: string) => ({ playerId, name, job: 7, level: 120 });
const GRADE: DungeonGrade = {
  grade: 'SS', seconds: 754, deaths: 1, worldId: 245, dungeon: 'Dark Ivillis', difficulty: 2, difficultyName: 'Hard',
  members: [member(500, 'Kaizen'), member(501, 'Lumi')],
};
const RESULT: DungeonChestResult = {
  picked: 2, kinds: ['bronze', 'silver', 'gold', 'silver'], itemId: 20283, count: 3, mailed: false, upgrade: 0, peek: [],
};

function make(over: Partial<ShareEnv> = {}) {
  const picks: number[] = [], waiting: number[] = [], asked: PictureKind[] = [], saved: string[] = [], opened: string[] = [];
  const screen = new GradeScreen(art, {
    pick: (slot) => picks.push(slot), peek: () => undefined, itemName: () => 'Gacha Box', say: () => undefined, onWaiting: (seconds) => waiting.push(seconds),
    pictures: () => ({ picture: async (kind) => { asked.push(kind); return new Blob(['png']); } }),
    share: {
      phone: false, canShare: () => false, share: async () => undefined, copy: async () => undefined, open: (url) => { opened.push(url); return true; }, canSave: true,
      save: (_picture, name) => { saved.push(name); }, pasteKeys: 'Ctrl+V', ...over,
    },
  });
  document.body.append(screen.element);
  return { screen, picks, waiting, asked, saved, opened };
}
const part = (name: string) => document.querySelector<HTMLElement>(`.hud-dungeon-grade-${name}`)!;
const chest = (i: number) => document.querySelector<HTMLButtonElement>(`[data-chest="${i}"]`)!;
const press = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click();

beforeEach(() => { HTMLCanvasElement.prototype.getContext = (() => null) as never; }); // jsdom draws nothing
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('GradeScreen (custom, owner 2026-12-15)', () => {
  it('shows the grade, a canvas a letter, and the run', () => {
    const { screen } = make();
    expect(screen.isOpen).toBe(false);
    screen.show(GRADE);
    expect(screen.isOpen).toBe(true);
    expect(part('stage').getAttribute('aria-label')).toBe('Grade SS');
    expect(document.querySelectorAll('.hud-dungeon-grade-letter')).toHaveLength(2);
    expect([...part('info').children].map((e) => e.textContent)).toEqual(['Dark Ivillis, Hard', 'Time 12:34', 'Deaths 1']);
    expect(part('chests').hidden).toBe(true); // the offer brings them
    screen.show({ ...GRADE, grade: 'C', difficultyName: '', deaths: 0 });
    expect(document.querySelectorAll('.hud-dungeon-grade-letter')).toHaveLength(1);
    expect([...part('info').children].map((e) => e.textContent)).toEqual(['Dark Ivillis', 'Time 12:34', 'Deaths 0']);
  });

  it('the chests: the seconds, one pick, the reward; the screen stays after it', () => {
    vi.useFakeTimers();
    const { screen, picks, waiting } = make();
    screen.show(GRADE);
    screen.offer(15);
    expect(part('chests').hidden).toBe(false);
    expect(part('seconds').textContent).toBe('Choose a chest: 15 s');
    expect(screen.element.hasAttribute('data-choosing')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(part('seconds').textContent).toBe('Choose a chest: 14 s');
    chest(2).click();
    chest(1).click();
    expect(picks).toEqual([2]);
    expect(screen.element.hasAttribute('data-choosing')).toBe(false);
    screen.result(RESULT);
    const ran: string[] = [];
    screen.whenRevealed(() => ran.push('loot line'));
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(CHEST_SHAKE_MS);
    expect(ran).toEqual(['loot line']);
    expect(part('reward').textContent).toBe('You got Gacha Box x3.');
    vi.advanceTimersByTime(60_000);
    expect(screen.isOpen).toBe(true);
    screen.close();
    expect(screen.isOpen).toBe(false);
    expect(waiting).toEqual([]);
  });

  it('the X before the pick hands the offer on with its seconds left; an old offer is not handed on again', () => {
    vi.useFakeTimers();
    const { screen, waiting } = make();
    screen.show(GRADE);
    screen.offer(15);
    vi.advanceTimersByTime(4000);
    press('.hud-dungeon-grade-close');
    expect(screen.isOpen).toBe(false);
    expect(waiting).toEqual([11]);
    screen.show(GRADE);
    screen.close();
    expect(waiting).toEqual([11]);
  });

  it('a party chooses its picture, the party first; a solo player has one', async () => {
    const { screen, asked, saved } = make();
    screen.show(GRADE);
    expect(part('kinds').hidden).toBe(false);
    press('[data-share="download"]');
    await vi.waitFor(() => expect(part('status').textContent).toBe('Picture saved.'));
    press('[data-picture="solo"]');
    expect(part('status').textContent).toBe('');
    press('[data-share="download"]');
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(asked).toEqual(['party', 'solo']);
    screen.show({ ...GRADE, members: [member(500, 'Kaizen')] });
    expect(part('kinds').hidden).toBe(true);
    press('[data-share="download"]');
    await vi.waitFor(() => expect(saved).toHaveLength(3));
    expect(asked).toEqual(['party', 'solo', 'solo']);
    expect(saved[0]).toBe('oldskool-dark-ivillis-ss.png');
  });

  it('the icons wait for the press under way; one of a screen closed meanwhile opens and tells nothing', async () => {
    let copied = (): void => undefined;
    const { screen, asked, opened } = make({ copy: () => new Promise<void>((resolve) => { copied = resolve; }) });
    screen.show(GRADE);
    press('[data-share="facebook"]');
    press('[data-share="x"]');
    press('[data-picture="solo"]');
    expect(asked).toEqual(['party']);
    expect(document.querySelector('[data-picture="party"]')!.getAttribute('aria-checked')).toBe('true');
    expect(part('status').textContent).toBe('Making your picture...');
    screen.close();
    screen.show(GRADE);
    copied();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect([part('status').textContent, opened]).toEqual(['', []]);
    expect(document.querySelector<HTMLButtonElement>('[data-share="x"]')!.disabled).toBe(false);
  });
});
