// @vitest-environment jsdom
// custom (owner 2026-12-23): Arena 6v6's team window (world/arena/arenaTeam.ts): the teammates' names, HP bars, kills and
// deaths, folded with a press, and the open mic's button; in the match's HUD (arena6v6Hud.ts).
import { afterEach, describe, expect, it } from 'vitest';
import type { ArenaMember } from '@flyffweb/protocol';
import { ArenaTeam } from '../src/world/arena/arenaTeam';
import type { ArenaTeamHost } from '../src/world/arena/arenaTeam';

const member = (playerId: number, name: string, more: Partial<ArenaMember> = {}): ArenaMember =>
  ({ playerId, name, status: 'here', hp: 100, hpMax: 100, kills: 0, deaths: 0, ...more });
const TEAM = [member(1, 'Webby', { hp: 45, kills: 4, deaths: 2 }), member(2, 'Ally', { hp: 0, status: 'dead', kills: 12, deaths: 10 }), member(3, 'Far', { status: 'away', hp: 0, hpMax: 0 })];

function make(storage = new Map<string, string>()) {
  const muted = new Set<number>(), talking = new Set<number>();
  let mic: ReturnType<ArenaTeamHost['mic']> = 'off', presses = 0;
  const team = new ArenaTeam({
    me: () => 1, mic: () => mic, toggleMic: () => void presses++, talking: (id) => talking.has(id),
    muted: (id) => muted.has(id), setMuted: (id, on) => void (on ? muted.add(id) : muted.delete(id)),
  }, { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => void storage.set(k, v) });
  document.body.append(team.element);
  const $ = (selector: string) => team.element.querySelector<HTMLElement>(selector)!;
  const row = (id: number) => $(`[data-player="${id}"]`);
  return { team, $, row, muted, talking, storage, presses: () => presses, setMic: (m: typeof mic) => { mic = m; team.frame(); } };
}
afterEach(() => document.body.replaceChildren());

describe('the team window', () => {
  it('stays away until the match sends a team; a row has the name, the HP bar, the kills and the deaths', () => {
    const { team, row, $ } = make();
    expect(team.element.hidden).toBe(true);
    team.show(TEAM, 0);
    expect(team.element.hidden).toBe(false);
    expect($('.arena-team-fold').textContent).toBe('Team A');
    const cells = (id: number) => ['name', 'kills', 'deaths'].map((c) => row(id).querySelector(`.arena-team-${c}`)!.textContent);
    expect(cells(1)).toEqual(['Webby', '4', '2']);
    expect(cells(2)).toEqual(['Ally', '12', '10']);
    const bar = row(1).querySelector<HTMLElement>('.arena-team-hp i')!;
    expect([bar.style.width, bar.dataset.low]).toEqual(['45%', 'half']);
    expect(row(1).querySelector<HTMLElement>('.arena-team-hp')!.title).toBe('HP 45 / 100');
    expect([row(1).dataset.status, row(2).dataset.status, row(3).dataset.status]).toEqual(['here', 'dead', 'away']);
    expect(row(3).querySelector('.arena-team-hp')!.textContent).toBe('away');
    team.hide();
    expect(team.element.hidden).toBe(true);
  });

  it('the numbers change in place; a name is text, never markup', () => {
    const { team, row } = make();
    team.show(TEAM, 1);
    const before = row(1);
    team.show([member(1, '<b>x</b>', { hp: 10, kills: 5 }), TEAM[1]!], 1);
    expect(row(1)).toBe(before);
    expect(row(1).querySelector('.arena-team-kills')!.textContent).toBe('5');
    expect(row(1).querySelector('.arena-team-name')!.textContent).toBe('<b>x</b>');
    expect(row(1).querySelector('b')).toBeNull();
    expect(row(1).querySelector<HTMLElement>('.arena-team-hp i')!.dataset.low).toBe('low');
    expect(row(3)).toBeNull();
  });

  it('a press on the title folds the list away and back; the choice is kept, the mic stays in reach', () => {
    const { team, $, storage } = make();
    team.show(TEAM, 0);
    $('.arena-team-fold').click();
    expect([$('.arena-team-list').hidden, $('.arena-team-fold').getAttribute('aria-expanded')]).toEqual([true, 'false']);
    expect($('.arena-team-mic').closest('[hidden]')).toBeNull();
    const again = make(storage);
    again.team.show(TEAM, 0);
    expect(again.$('.arena-team-list').hidden).toBe(true);
    again.$('.arena-team-fold').click();
    expect(again.$('.arena-team-list').hidden).toBe(false);
  });

  it('the mic button: Open mic, asking, Mic on', () => {
    const { team, $, presses, setMic } = make();
    team.show(TEAM, 0);
    const mic = $('.arena-team-mic');
    expect([mic.textContent, mic.getAttribute('aria-pressed')]).toEqual(['Open mic', 'false']);
    mic.click();
    expect(presses()).toBe(1);
    setMic('asking');
    expect(mic.textContent).toBe('Allow mic…');
    setMic('on');
    expect([mic.textContent, mic.getAttribute('aria-pressed')]).toEqual(['Mic on', 'true']);
  });

  it('who talks is marked; a press on a teammate\'s speaker mutes them; the own row has none', () => {
    const { team, row, talking, muted } = make();
    team.show(TEAM, 0);
    expect(row(1).querySelector('button')).toBeNull();
    talking.add(2);
    team.frame();
    expect([row(1).hasAttribute('data-talking'), row(2).hasAttribute('data-talking')]).toEqual([false, true]);
    const speaker = row(2).querySelector('button')!;
    expect(speaker.getAttribute('aria-label')).toBe('Mute Ally');
    speaker.click();
    expect([...muted]).toEqual([2]);
    expect([speaker.getAttribute('aria-pressed'), speaker.getAttribute('aria-label')]).toEqual(['true', 'Unmute Ally']);
    speaker.click();
    expect([...muted]).toEqual([]);
  });
});
