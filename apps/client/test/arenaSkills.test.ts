// @vitest-environment jsdom
// custom (owner 2026-12-23): Arena 6v6's own skills (world/arena/arenaSkills.ts): the button, its key and the team's
// cooldown; in the match's HUD (arena6v6Hud.ts); Scout's pings on the Navigator (hud/minimap.ts).
import { afterEach, describe, expect, it } from 'vitest';
import type { WorldManifest } from '@flyffweb/formats';
import type { UiArt } from '../src/world/hud/art';
import { Minimap } from '../src/world/hud/minimap';
import { arenaPingSpots } from '../src/world/arena/arenaModel';
import { ArenaSkills, SCOUT } from '../src/world/arena/arenaSkills';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const made: ArenaSkills[] = [];

function make(ready = true) {
  const used: number[] = [];
  let carrying = false;
  const skills = new ArenaSkills(art, { use: (skill) => void used.push(skill), carrying: () => carrying });
  made.push(skills);
  document.body.append(skills.element);
  skills.frame(0, true, ready);
  const button = skills.element.querySelector<HTMLButtonElement>('[data-skill="1"]')!;
  const key = (init: KeyboardEventInit = {}, on: EventTarget = document.body) =>
    on.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV', bubbles: true, cancelable: true, ...init }));
  return { skills, used, button, key, carry: () => { carrying = true; }, left: () => button.querySelector('.arena-skill-left')!.textContent };
}
afterEach(() => {
  for (const skills of made.splice(0)) skills.dispose();
  document.body.replaceChildren();
});

describe('the Arena skill button', () => {
  it('uses Scout with a press or V, once a press', () => {
    const { used, button, key } = make();
    expect(button.getAttribute('aria-label')).toBe('Scout');
    expect(button.dataset.state).toBe('ready');
    button.click();
    key();
    key({ repeat: true });
    expect(used).toEqual([SCOUT, SCOUT]);
  });

  it('leaves V alone while typing, with Ctrl, while a shortcut is carried, or out of a match', () => {
    const { skills, used, key, carry } = make();
    const field = document.body.appendChild(document.createElement('input'));
    key({}, field);
    key({ ctrlKey: true });
    skills.frame(0, false, false);
    expect(skills.element.hidden).toBe(true);
    key();
    skills.frame(0, true, true);
    carry();
    key();
    expect(used).toEqual([]);
  });

  it('counts the team\'s cooldown down over the picture, and is ready again by itself', () => {
    const { skills, used, button, key, left } = make();
    skills.set(SCOUT, 180_000, 180_000, 1_000);
    skills.frame(1_000, true, true);
    expect([button.dataset.state, left(), button.style.getPropertyValue('--cool-done')]).toEqual(['cooling', '3:00', '0%']);
    button.click();
    key();
    expect(used).toEqual([]);
    skills.frame(91_500, true, true);
    expect([left(), button.style.getPropertyValue('--cool-done')]).toEqual(['1:30', '50.3%']);
    skills.frame(171_500, true, true);
    expect(left()).toBe('10');
    skills.frame(181_000, true, true);
    expect([button.dataset.state, left(), button.hasAttribute('data-cooling')]).toEqual(['ready', '', false]);
    button.click();
    expect(used).toEqual([SCOUT]);
  });

  it('waits, dim, before the exit opens and while dead', () => {
    const { skills, used, button } = make(false);
    expect(button.dataset.state).toBe('waiting');
    button.click();
    expect(used).toEqual([]);
    skills.reset();
    skills.frame(0, true, true);
    expect(button.dataset.state).toBe('ready');
  });

  it('says what it does and how often, by the World\'s own cooldown', () => {
    const { skills, button } = make();
    expect(button.title).toContain('every 3:00');
    skills.set(SCOUT, 0, 90_000, 0);
    skills.frame(0, true, true);
    expect(button.title).toContain('every 1:30');
    skills.set(99, 5_000, 5_000, 0); // a skill this page does not know yet
  });
});

describe('Scout\'s pings', () => {
  const manifest = { name: 'WdArena6v6', size: [3, 3], mapSize: 128, mpu: 4 } as WorldManifest;
  const map = () => {
    const ui = new Minimap(art, manifest, 'wdarena6v6', () => null);
    document.body.append(ui.frame.element);
    return ui;
  };
  const pings = (ui: Minimap) => [...ui.frame.element.querySelectorAll<HTMLElement>('.navigator-ping')]
    .map((e) => [e.dataset.ping, e.style.left, e.style.top, e.hasAttribute('data-off')]);

  it('stand where the enemies are; one outside the map waits at its edge, pointing there', () => {
    const ui = map();
    ui.open();
    ui.setPings([{ id: 7, pos: [820, 0, 540] }, { id: 8, pos: [1100, 0, 536] }, { id: 9, pos: [800, 0, 100] }, { id: 10, pos: [500, 0, 536] }]);
    ui.update([800, 0, 536], 0, []);
    // 132 x 128 px, half a pixel a metre; the edge keeps 7 px (the buttons' side 17)
    expect(pings(ui)).toEqual([['7', '76px', '62px', false], ['8', '125px', '64px', true], ['9', '66px', '121px', true], ['10', '17px', '64px', true]]);
    const turn = (id: number) => ui.frame.element.querySelector<HTMLElement>(`[data-ping="${id}"]`)!.style.getPropertyValue('--turn');
    expect([turn(8), turn(9), turn(10)]).toEqual(['90deg', '180deg', '-90deg']);
    ui.setPings([{ id: 8, pos: [800, 0, 536] }]);
    ui.update([800, 0, 536], 0, []);
    expect(pings(ui)).toEqual([['8', '66px', '64px', false]]);
    ui.setPings([]);
    ui.update([800, 0, 536], 0, []);
    expect(pings(ui)).toEqual([]);
    expect(ui.frame.isOpen).toBe(true);
    ui.dispose();
  });

  it('open a Navigator that was closed, and close it after; not again once closed by hand', () => {
    const ui = map();
    ui.setPings([]);
    expect(ui.frame.isOpen).toBe(false);
    ui.setPings([{ id: 7, pos: [820, 0, 540] }]);
    expect(ui.frame.isOpen).toBe(true);
    ui.setPings([]);
    expect(ui.frame.isOpen).toBe(false);
    ui.setPings([{ id: 7, pos: [820, 0, 540] }]);
    ui.toggle();
    ui.setPings([{ id: 7, pos: [821, 0, 540] }]);
    expect(ui.frame.isOpen).toBe(false);
    ui.dispose();
  });

  it('follow an enemy the page sees; the others stand where the World said', () => {
    const seen = [
      { added: { player: { playerId: 70002 } }, act: { body: { pos: [560, 131, 1041] as [number, number, number] } } },
      { added: { player: null }, act: { body: { pos: [1, 1, 1] as [number, number, number] } } },
    ];
    expect(arenaPingSpots([{ playerId: 70002, x: 566.5, z: 1040 }, { playerId: 70003, x: 10, z: 20 }], seen)).toEqual([
      { id: 70002, pos: [560, 131, 1041] }, { id: 70003, pos: [10, 0, 20] },
    ]);
  });
});
