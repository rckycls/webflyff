// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { BOSS_GO_REST_MS, WorldBossGoWindow, isBossGoLine, parseBossArrived } from '../src/world/hud/worldBossGo';
import type { UiArt } from '../src/world/hud/art';

const art = { url: () => '' } as unknown as UiArt;

describe('the World Boss arrival lines', () => {
  it('reads "!WBA|x|z|place"', () => {
    expect(parseBossArrived('!WBA|7140|3615|Madren Town, Flaris')).toEqual({ x: 7140, z: 3615, place: 'Madren Town, Flaris' });
  });
  it('gives null for any other or a bad line', () => {
    expect(parseBossArrived('hello')).toBeNull();
    expect(parseBossArrived('!WBA|7140|3615')).toBeNull();
    expect(parseBossArrived('!WBA|x|3615|Flaris')).toBeNull();
    expect(parseBossArrived('!WBA|7140|-3|Flaris')).toBeNull();
    expect(parseBossArrived('!WBA|7140|3615|')).toBeNull();
    expect(parseBossArrived('!WBA|7140|3615|a|b')).toBeNull();
    expect(parseBossArrived('!WBZ')).toBeNull();
  });
  it('keeps both lines out of the chat', () => {
    expect(isBossGoLine('!WBA|1|2|x')).toBe(true);
    expect(isBossGoLine('!WBA|garbage')).toBe(true);
    expect(isBossGoLine('!WBZ')).toBe(true);
    expect(isBossGoLine('!WBS|x')).toBe(false);
    expect(isBossGoLine('World Boss appeared near Flaris')).toBe(false);
  });
});

describe('WorldBossGoWindow', () => {
  it('opens when a boss comes, names the place and closes when it is gone', () => {
    const w = new WorldBossGoWindow(art, () => {});
    document.body.append(w.element);
    expect(w.isShown).toBe(false);
    w.show({ x: 7140, z: 3615, place: 'Madren Town, Flaris' });
    expect(w.isShown).toBe(true);
    expect(w.element.textContent).toContain('near Madren Town, Flaris');
    w.show({ x: 1, z: 2, place: 'Pumpkin Town, Saint Morning' });
    expect(w.element.textContent).toContain('near Pumpkin Town, Saint Morning');
    w.hide();
    expect(w.isShown).toBe(false);
    w.dispose();
  });
  it('sends one go a press and rests the button after it', () => {
    vi.useFakeTimers();
    const go = vi.fn();
    const w = new WorldBossGoWindow(art, go);
    document.body.append(w.element);
    w.show({ x: 1, z: 2, place: 'Flaris' });
    const button = w.element.querySelector<HTMLButtonElement>('[data-button="teleport"]')!;
    expect(button.textContent).toBe('Teleport');
    button.click();
    button.click();
    expect(go).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    vi.advanceTimersByTime(BOSS_GO_REST_MS);
    expect(button.disabled).toBe(false);
    button.click();
    expect(go).toHaveBeenCalledTimes(2);
    w.dispose();
    vi.useRealTimers();
  });
});

// review 2026-12-25: a player who logs in while a boss is out got the line before the window was made, and no button
describe('a boss that was out before the window was made', () => {
  it('follows what is known: opens for a boss, closes for none', () => {
    const w = new WorldBossGoWindow(art, () => {});
    document.body.append(w.element);
    w.follow({ x: 7140, z: 3615, place: 'Madren Town, Flaris' });
    expect(w.isShown).toBe(true);
    expect(w.element.textContent).toContain('near Madren Town, Flaris');
    w.follow(null);
    expect(w.isShown).toBe(false);
    w.dispose();
  });
  it('is told of the boss it missed, once the game\'s windows are made', () => {
    const source = readFileSync('apps/client/src/world/WorldScreen.ts', 'utf8');
    const made = source.indexOf('this.bossGo = new WorldBossGoWindow(');
    const told = source.indexOf('this.bossGo.follow(this.bossArrival)', made);
    expect(made).toBeGreaterThan(0);
    expect(told).toBeGreaterThan(made);
  });
});
