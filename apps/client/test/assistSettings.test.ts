// custom (owner 2026-12-02): Advance Assist. The control window's settings per support character, made safe on load.
import { describe, expect, it } from 'vitest';
import {
  MAX_ASSIST_SKILLS, activeSkills, clampAssistSettings, defaultAssistSettings, loadAssistAccount, loadAssistSettings,
  saveAssistAccount, saveAssistSettings,
} from '../src/world/assist/assistSettings';

function memoryStore() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, map };
}

describe('Advance Assist settings (custom, owner 2026-12-02)', () => {
  it('defaults: main 70 %, party and self 50 %, resurrect on, party resurrect off, HP pot 50 %, MP pot 30 %', () => {
    const d = defaultAssistSettings();
    expect(d.heal).toEqual({ mainBelow: 70, partyBelow: 50, selfBelow: 50, skills: [], resurrect: true, resurrectParty: false });
    expect(d.pots.hp).toEqual({ itemIndex: 0, below: 50, on: true });
    expect(d.pots.mp).toEqual({ itemIndex: 0, below: 30, on: true });
    expect(d.setup).toBe(0);
  });

  it('percents snap to 5 within 10..90; heal skills at most 2, no repeats', () => {
    const s = clampAssistSettings({ heal: { mainBelow: 3, partyBelow: 99, selfBelow: 47, skills: [44, 44, 45, 46] } });
    expect([s.heal.mainBelow, s.heal.partyBelow, s.heal.selfBelow]).toEqual([10, 90, 45]);
    expect(s.heal.skills).toEqual([44, 45]);
  });

  it('skill rows: no repeats, bad targets become main, bad rows dropped, at most 16', () => {
    const rows = [{ skill: 51, on: true, target: 'self' }, { skill: 51, on: false, target: 'party' }, { skill: 52, target: 'x' },
      { skill: -1 }, 'nope', ...Array.from({ length: 30 }, (_, i) => ({ skill: 100 + i, on: true, target: 'party' }))];
    const s = clampAssistSettings({ setups: [rows, [], []], setup: 2 });
    expect(s.setups[0].slice(0, 2)).toEqual([{ skill: 51, on: true, target: 'self' }, { skill: 52, on: true, target: 'main' }]);
    expect(s.setups[0]).toHaveLength(MAX_ASSIST_SKILLS);
    expect(s.setup).toBe(2);
    expect(activeSkills(s)).toBe(s.setups[2]);
  });

  it('round trip per support character; bad JSON or a blocked store gives the defaults', () => {
    const store = memoryStore();
    const s = defaultAssistSettings();
    s.heal.mainBelow = 80;
    s.setups[1] = [{ skill: 20, on: false, target: 'party' }];
    saveAssistSettings(store, 501, s);
    expect(loadAssistSettings(store, 501)).toEqual(s);
    expect(loadAssistSettings(store, 502)).toEqual(defaultAssistSettings());
    store.map.set('flyffweb.assist.503', '{oops');
    expect(loadAssistSettings(store, 503)).toEqual(defaultAssistSettings());
    expect(loadAssistSettings({ getItem: () => { throw new Error('blocked'); } }, 501)).toEqual(defaultAssistSettings());
  });

  it('remembers the support account\'s name per main, and nothing else', () => {
    const store = memoryStore();
    saveAssistAccount(store, 70002, 'helper');
    expect(loadAssistAccount(store, 70002)).toBe('helper');
    expect(loadAssistAccount(store, 70003)).toBe('');
    expect([...store.map.keys()]).toEqual(['flyffweb.assist.account.70002']);
  });
});
