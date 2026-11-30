// @vitest-environment jsdom
// custom (owner 2026-11-30): the Party Finder window (docs/superpowers/specs/2026-11-30-party-finder-design.md): the public
// parties in a V15 list, Refresh and Join.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PartyFinderEntry } from '@flyffweb/protocol';
import type { Texts } from '../src/world/gameData';
import type { UiArt } from '../src/world/hud/art';
import { PartyFinderWindow } from '../src/world/hud/party/partyFinderWindow';
import type { PartyFinderHost } from '../src/world/hud/party/partyFinderWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const TEXTS: Texts = new Map([
  ['TID_GAME_PARTY1', { id: 'TID_GAME_PARTY1', text: 'Party', color: 0 }],
  ['TID_GAME_PARTY2', { id: 'TID_GAME_PARTY2', text: 'Advance Party', color: 0 }],
]);
const JOBS: Record<number, string> = { 7: 'Blade', 25: 'Lord Templar' };

const LEAD: PartyFinderEntry = {
  partyId: 3, leaderId: 70002, leaderName: 'Lead', leaderLevel: 64, leaderJob: 7, leaderSex: 0, members: 3, partyLevel: 12,
  kind: 0, name: '',
};
const WINNERS: PartyFinderEntry = {
  partyId: 8, leaderId: 70004, leaderName: 'Longnamedhero', leaderLevel: 121, leaderJob: 25, leaderSex: 1, members: 7,
  partyLevel: 20, kind: 1, name: 'Winners',
};
const NAMELESS: PartyFinderEntry = { ...WINNERS, partyId: 9, name: '' };

function host(inParty = false): PartyFinderHost & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    ask: vi.fn(() => { calls.push(['ask']); }),
    join: vi.fn((partyId: number, leaderId: number) => { calls.push(['join', partyId, leaderId]); }),
    inParty: () => inParty,
    jobName: (job) => JOBS[job] ?? '',
    say: vi.fn((text: string) => { calls.push(['say', text]); }),
  };
}

function open(h: PartyFinderHost): PartyFinderWindow {
  const finder = new PartyFinderWindow(art, TEXTS, h);
  document.body.append(finder.window.element);
  finder.toggle();
  return finder;
}

const rows = (finder: PartyFinderWindow) => [...finder.window.element.querySelectorAll<HTMLElement>('[data-party]')];
const cells = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-cell]')].map((cell) => cell.textContent);
const button = (finder: PartyFinderWindow, id: string) => finder.window.element.querySelector<HTMLButtonElement>(`[data-control="${id}"]`)!;

afterEach(() => {
  document.body.replaceChildren();
});

describe('PartyFinderWindow (custom, owner 2026-11-30)', () => {
  it('opening asks for the list once; the title is "Party Finder"', () => {
    const h = host();
    const finder = open(h);
    expect(finder.window.isOpen).toBe(true);
    expect(h.calls).toEqual([['ask']]);
    expect(finder.window.element.querySelector('.hud-window-title')!.textContent).toBe('Party Finder');
  });

  it('Join is a V15 picture button like Refresh (owner: "make the buttons uniformed"): FlyffWeb\'s own ButtJoin, 72 x 20', () => {
    const finder = open(host());
    const [refresh, join] = [button(finder, 'WIDC_REFRESH'), button(finder, 'WIDC_JOIN')];
    expect([refresh.className, join.className]).toEqual(['hud-picture-button', 'hud-picture-button']);
    expect([join.style.width, join.style.height]).toEqual([refresh.style.width, refresh.style.height]);
    expect(join.style.backgroundImage).toContain('ui/buttjoin.png');
    expect(join.getAttribute('aria-label')).toBe('Join');
  });

  it('a row per party: its name, the leader, the level with its mark, the job, the members and the party level', () => {
    const finder = open(host());
    finder.setList([LEAD, WINNERS, NAMELESS]);
    expect(rows(finder).map(cells)).toEqual([
      ['Party', 'Lead', '64', 'Blade', '3/8', '12'],
      ['Winners', 'Longnamedhero', '121-H', 'Lord Templar', '7/8', '20'],
      ['Advance Party', 'Longnamedhero', '121-H', 'Lord Templar', '7/8', '20'],
    ]);
    expect(finder.window.element.textContent).toContain('3 public parties');
  });

  it('an empty list says so', () => {
    const finder = open(host());
    finder.setList([]);
    expect(rows(finder)).toEqual([]);
    expect(finder.window.element.textContent).toContain('No public parties right now.');
  });

  it('a click chooses a row and Join joins it; a double click joins at once; Refresh asks again', () => {
    const h = host();
    const finder = open(h);
    finder.setList([LEAD, WINNERS]);
    button(finder, 'WIDC_JOIN').click();
    expect(h.calls).toEqual([['ask']]);
    finder.window.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    rows(finder)[1]!.click();
    expect(rows(finder).map((row) => row.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    button(finder, 'WIDC_JOIN').click();
    rows(finder)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    button(finder, 'WIDC_REFRESH').click();
    expect(h.calls).toEqual([['ask'], ['join', 8, 70004], ['join', 3, 70002], ['ask']]);
    expect(finder.joinPending).toBe(true);
  });

  it('Join while in a party says "Leave your party first." and sends nothing', () => {
    const h = host(true);
    const finder = open(h);
    finder.setList([LEAD]);
    finder.window.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    rows(finder)[0]!.click();
    button(finder, 'WIDC_JOIN').click();
    expect(h.calls).toEqual([['ask'], ['say', 'Leave your party first.']]);
    expect(finder.joinPending).toBe(false);
  });

  it('closing forgets the pending join', () => {
    const finder = open(host());
    finder.setList([LEAD]);
    rows(finder)[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(finder.joinPending).toBe(true);
    finder.close();
    expect([finder.window.isOpen, finder.joinPending]).toEqual([false, false]);
  });
});
