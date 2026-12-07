// custom (owner 2026-12-02): Advance Assist. The control window's settings per support character, made safe on load.
// custom (owner 2026-12-07): Advance Assist 2: version 2 (buffs on me / on the Assist, heals, rebuff timer, follow
// distance, slots, items, presets), the carry-over of a version 1 set, and the remembered login (a hash only).
import { describe, expect, it } from 'vitest';
import {
  MAX_ASSIST_BUFFS, MAX_ASSIST_PRESETS, assistItemUsable, clampAssistSettings, defaultAssistSettings, deletePreset, forgetAssistLogin,
  loadAssistAccount, loadAssistLogin, loadAssistSettings, loadPreset, saveAssistAccount, saveAssistLogin, saveAssistSettings,
  pruneItemRows, savePreset,
} from '../src/world/assist/assistSettings';

function memoryStore() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); }, map,
  };
}

const HASH = '0123456789abcdef0123456789abcdef';

describe('Advance Assist settings (custom, owner 2026-12-07)', () => {
  it('defaults: Heal on (main 70 %, Assist 50 %), Resurrect on, Gvur 40 %, Circle and Rain off, rebuff 30 min, no items', () => {
    const d = defaultAssistSettings();
    expect(d.version).toBe(2);
    expect(d.heal).toEqual({
      heal: true, mainBelow: 70, selfBelow: 50, resurrect: true,
      gvur: { on: true, below: 40 }, circle: { on: false, below: 50 }, rain: { on: false, below: 50 },
    });
    expect(d.rebuffMin).toBe(30);
    expect(d.followDistance).toBe(4);
    expect(d.items).toEqual([]);
    expect(d.buffs).toEqual([]);
    expect(d.slots).toEqual([0, 0, 0]);
    expect(d.presets).toEqual([]);
  });

  it('clamps: percents to steps, rebuff to 15/30/60, follow distance 2..15, buff rows unique and capped, items off unless on', () => {
    const buffs = [{ skill: 20, onMain: true, onSelf: 'yes' }, { skill: 20, onMain: false }, { skill: -3 }, 'x',
      ...Array.from({ length: 40 }, (_, i) => ({ skill: 100 + i, onMain: true, onSelf: true }))];
    const s = clampAssistSettings({
      version: 2, heal: { mainBelow: 3, selfBelow: 99, gvur: { on: false, below: 47 } }, rebuffMin: 20, followDistance: 40,
      buffs, items: [{ itemIndex: 500, rule: 'mp', below: 31 }, { itemIndex: 500 }, { itemIndex: 501, rule: 'nope', on: true }],
      slots: [44, -1, 'x'],
    });
    expect([s.heal.mainBelow, s.heal.selfBelow, s.heal.gvur.below, s.heal.gvur.on]).toEqual([10, 90, 45, false]);
    expect(s.rebuffMin).toBe(30);
    expect(s.followDistance).toBe(15);
    expect(s.buffs[0]).toEqual({ skill: 20, onMain: true, onSelf: false });
    expect(s.buffs).toHaveLength(MAX_ASSIST_BUFFS);
    expect(s.items).toEqual([{ itemIndex: 500, on: false, rule: 'mp', below: 30 }, { itemIndex: 501, on: true, rule: 'hp', below: 50 }]);
    expect(s.slots).toEqual([44, 0, 0]);
  });

  it('carries a version 1 set over: its setup in use as the buffs, its potions as item rows', () => {
    const v1 = {
      heal: { mainBelow: 80, partyBelow: 50, selfBelow: 40, skills: [44], resurrect: false, resurrectParty: false },
      pots: { hp: { itemIndex: 500, below: 50, on: true }, mp: { itemIndex: 0, below: 30, on: true } },
      setups: [[{ skill: 1, on: true, target: 'main' }], [{ skill: 20, on: true, target: 'party' },
        { skill: 21, on: true, target: 'self' }, { skill: 22, on: false, target: 'main' }], []],
      setup: 1,
    };
    const s = clampAssistSettings(v1);
    expect(s.version).toBe(2);
    expect([s.heal.mainBelow, s.heal.selfBelow, s.heal.resurrect]).toEqual([80, 40, false]);
    expect(s.buffs).toEqual([
      { skill: 20, onMain: true, onSelf: false }, { skill: 21, onMain: false, onSelf: true }, { skill: 22, onMain: false, onSelf: false },
    ]);
    expect(s.items).toEqual([{ itemIndex: 500, on: true, rule: 'hp', below: 50 }]);
  });

  it('presets: save the setup in use under a name, load it back, delete it; at most 8, names trimmed', () => {
    const s = defaultAssistSettings();
    s.buffs = [{ skill: 20, onMain: true, onSelf: true }];
    s.rebuffMin = 60;
    expect(savePreset(s, '  farm  ')).toBe(true);
    expect(savePreset(s, '   ')).toBe(false);
    s.buffs = [];
    s.rebuffMin = 15;
    expect(loadPreset(s, 'farm')).toBe(true);
    expect(s.buffs).toEqual([{ skill: 20, onMain: true, onSelf: true }]);
    expect(s.rebuffMin).toBe(60);
    expect(loadPreset(s, 'nope')).toBe(false);
    for (let i = 1; i < MAX_ASSIST_PRESETS; i++) expect(savePreset(s, `p${i}`)).toBe(true);
    expect(savePreset(s, 'one more')).toBe(false);
    expect(savePreset(s, 'farm')).toBe(true); // replacing one of that name still goes
    deletePreset(s, 'farm');
    expect(s.presets.map((p) => p.name)).not.toContain('farm');
  });

  it('round trip per support character; bad JSON or a blocked store gives the defaults', () => {
    const store = memoryStore();
    const s = defaultAssistSettings();
    s.heal.mainBelow = 80;
    s.buffs = [{ skill: 20, onMain: false, onSelf: true }];
    savePreset(s, 'a');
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

  it('a remembered login keeps the account and a 32-digit hash only; anything else is refused; Forget removes it', () => {
    const store = memoryStore();
    saveAssistLogin(store, 70002, { account: ' Helper ', hash: 'plain-password' });
    expect(store.map.size).toBe(0);
    saveAssistLogin(store, 70002, { account: ' Helper ', hash: HASH });
    expect(loadAssistLogin(store, 70002)).toEqual({ account: 'helper', hash: HASH });
    expect(JSON.parse(store.map.get('flyffweb.assist.login.70002')!)).toEqual({ account: 'helper', hash: HASH });
    store.map.set('flyffweb.assist.login.70003', JSON.stringify({ account: 'x', hash: 'not a hash' }));
    expect(loadAssistLogin(store, 70003)).toBeNull();
    forgetAssistLogin(store, 70002);
    expect(loadAssistLogin(store, 70002)).toBeNull();
    expect(store.map.has('flyffweb.assist.login.70002')).toBe(false);
  });

  // custom (owner 2026-12-08, "Remove unconsumable items from Items tab"): Advance Assist 3
  it('the Assist uses potions, refreshers and food only; other rows are dropped', () => {
    expect(assistItemUsable({ kind2: 12, part: -1 })).toBe(true); // a potion
    expect(assistItemUsable({ kind2: 11, part: -1 })).toBe(true); // a refresher
    expect(assistItemUsable({ kind2: 14, part: -1 })).toBe(true); // food
    expect(assistItemUsable({ kind2: 19, part: -1 })).toBe(false); // a scroll
    expect(assistItemUsable({ kind2: 12, part: 2 })).toBe(false); // anything worn
    expect(assistItemUsable({ kind2: 1, part: 10 })).toBe(false); // a weapon
    expect(assistItemUsable(undefined)).toBe(false);
    const s = defaultAssistSettings();
    s.items = [500, 600, 700].map((itemIndex) => ({ itemIndex, on: true, rule: 'hp' as const, below: 50 }));
    expect(pruneItemRows(s, (i) => i !== 600)).toBe(true);
    expect(s.items.map((r) => r.itemIndex)).toEqual([500, 700]);
    expect(pruneItemRows(s, () => true)).toBe(false);
  });
});
