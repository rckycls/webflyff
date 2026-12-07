// @vitest-environment jsdom
// custom (owner 2026-12-02): the Advance Assist window. 2026-12-07 (Advance Assist 2): log in with Remember, "Log in as"
// and Forget, the picker, the card (gauges, buffs, Summon's countdown), Log's Clear and Join Party, Buffs (on me / on the
// Assist, the order), Heal (learned only), Items (Use, a rule added), Setup (rebuff, presets) and the quick buttons.
import { describe, expect, it } from 'vitest';
import type { CharacterSummary } from '@flyffweb/protocol';
import { AdvanceAssistWindow, countdown } from '../src/world/hud/advanceAssist/advanceAssistWindow';
import type { AdvanceAssistModel, AssistCard, AssistSkillChoice } from '../src/world/hud/advanceAssist/advanceAssistWindow';
import type { AssistPair } from '../src/world/assist/advanceAssist';
import type { AssistStatus } from '../src/world/assist/assistSession';
import { defaultAssistSettings, deletePreset, loadPreset, savePreset } from '../src/world/assist/assistSettings';
import type { AssistSettings } from '../src/world/assist/assistSettings';

const art = { url: (key: string) => `/art/${key}`, sheets: null } as never;
const char = (playerId: number, name: string, job: number): CharacterSummary => ({ playerId, slot: 0, name, job, level: 60 }) as CharacterSummary;
const skill = (id: number, name: string, buff: boolean, sides = { main: true, self: true }): AssistSkillChoice =>
  ({ id, name, icon: null, tip: name, buff, sides });
const SKILLS = [skill(20, 'Haste', true), skill(48, 'Prevention', false, { main: false, self: true }), skill(44, 'Heal', false),
  skill(52, 'Geburah Tiphreth', true, { main: true, self: false })];
const CARD: AssistCard = {
  name: 'Helper', job: 'Ringmaster', level: 60, hp: 50, maxHp: 100, mp: 30, maxMp: 60, fp: 5, maxFp: 10,
  buffs: [{ id: 20, name: 'Haste', icon: null, leftMs: 125_000 }],
};

type TestModel = AdvanceAssistModel & {
  status: AssistStatus; characters: CharacterSummary[]; pair: AssistPair | undefined; notices: string[]; version: number;
  settings: AssistSettings; session: { character: CharacterSummary | undefined };
};

function setup() {
  const calls: string[] = [];
  let cooldown = 0;
  let saved: string | null = null;
  const model: TestModel = {
    status: 'off', statusText: '', characters: [], pair: undefined, notices: [], settings: defaultAssistSettings(), version: 0,
    session: { character: undefined },
    driver: { state: 'working', status: 'Following', stay: false, distance: () => 4 },
    rememberedAccount: () => 'helper',
    savedLogin: () => saved,
    login: (account, password, remember) => {
      calls.push(`login ${account} ${password} ${remember === true}`);
      model.status = 'connecting';
    },
    loginSaved: () => { calls.push('login-saved'); model.status = 'connecting'; },
    forget: () => { calls.push('forget'); saved = null; },
    pick: (id) => { calls.push(`pick ${id}`); },
    logout: () => { calls.push('logout'); },
    summon: () => { calls.push('summon'); },
    joinParty: () => { calls.push('join'); },
    clearNotices: () => { model.notices.length = 0; model.version++; },
    cooldownLeft: () => cooldown,
    saved: () => { model.version++; },
    savePreset: (name) => savePreset(model.settings, name),
    loadPreset: (name) => { loadPreset(model.settings, name); },
    deletePreset: (name) => { deletePreset(model.settings, name); },
    useItem: (id) => { calls.push(`use ${id}`); },
    quick: (q) => { calls.push(`quick ${q}`); },
    quickState: (q) => {
      const off = model.status !== 'connected';
      return { name: q, skill: null, greyed: off, faded: off, tip: off ? `${q}\nYour Assist is not logged in.` : q, cooldown: null };
    },
  };
  const win = new AdvanceAssistWindow(art, {
    model: () => model,
    jobName: (job) => (job === 10 ? 'Ringmaster' : 'Assist'),
    card: () => (model.status === 'connected' ? CARD : null),
    skills: () => SKILLS,
    skill: (id) => { const s = SKILLS.find((c) => c.id === id); return s === undefined ? null : { id, name: s.name, icon: null }; },
    bag: () => [{ id: 500, name: 'Refresher', icon: null, count: 9, wearable: false }, { id: 600, name: 'Sword', icon: null, count: 1, wearable: true }],
    item: (id) => ({ id, name: id === 500 ? 'Refresher' : 'Sword', icon: null }),
    count: (id) => (id === 500 ? 9 : 1),
    inParty: () => false,
    carry: (q) => { calls.push(`carry ${q}`); },
    pickToBar: (q) => { calls.push(`to-bar ${q}`); },
  }, document);
  document.body.append(win.frame.element);
  win.open();
  const el = win.frame.element;
  const q = <T extends HTMLElement>(sel: string): T => el.querySelector<T>(sel)!;
  const all = <T extends HTMLElement>(sel: string): T[] => [...el.querySelectorAll<T>(sel)];
  const connect = (): void => {
    model.status = 'connected';
    model.session = { character: char(501, 'Helper', 10) };
    model.pair = { state: 2, role: 0, mainPlayerId: 7, supportPlayerId: 501, withMain: true, cooldownLeftSec: 0, cooldownTotalSec: 600, note: 10, receivedAt: 0 };
    win.refresh();
  };
  const tab = (i: number): void => { all<HTMLButtonElement>('[role="tab"]')[i]!.click(); win.refresh(); };
  return { win, model, calls, el, q, all, connect, tab, setCooldown: (s: number) => { cooldown = s; }, setSaved: (a: string | null) => { saved = a; } };
}

describe('Advance Assist window (custom, owner 2026-12-02; round 2 2026-12-07)', () => {
  it('logs in with Remember ticked (off by default); the password field is empty right after', () => {
    const { win, model, calls, q } = setup();
    expect(q<HTMLInputElement>('[data-assist="account"]').value).toBe('helper');
    const remember = q<HTMLButtonElement>('[data-assist="remember"]');
    expect(remember.getAttribute('aria-checked')).toBe('false');
    remember.click();
    expect(remember.getAttribute('aria-checked')).toBe('true');
    q<HTMLInputElement>('[data-assist="password"]').value = 'secret';
    q<HTMLButtonElement>('[data-assist="login"]').click();
    expect(calls).toEqual(['login helper secret true']);
    expect(q<HTMLInputElement>('[data-assist="password"]').value).toBe('');
    win.refresh();
    expect(q<HTMLButtonElement>('[data-assist="login"]').disabled).toBe(true);
    expect(model.status).toBe('connecting');
  });

  it('a kept login shows "Log in as <account>" and Forget; Forget hides it', () => {
    const { win, model, calls, q, setSaved } = setup();
    const row = (): HTMLElement => q('.assist-saved');
    expect(row().hidden).toBe(true);
    setSaved('helper');
    win.refresh();
    expect(row().hidden).toBe(false);
    expect(q('[data-assist="login-saved"]').textContent).toBe('Log in as helper');
    q<HTMLButtonElement>('[data-assist="login-saved"]').click();
    expect(calls).toEqual(['login-saved']);
    model.status = 'off';
    q<HTMLButtonElement>('[data-assist="forget"]').click();
    expect(calls).toContain('forget');
    expect(row().hidden).toBe(true);
  });

  it('the picker lists two or more characters and picks one', () => {
    const { win, model, calls, all } = setup();
    model.status = 'picking';
    model.characters = [char(501, 'Helper', 10), char(502, 'Medic', 3)];
    win.refresh();
    const buttons = all<HTMLButtonElement>('[data-assist="char"]');
    expect(buttons.map((b) => b.textContent)).toEqual(['Helper - Ringmaster Lv 60', 'Medic - Assist Lv 60']);
    buttons[1]!.click();
    expect(calls).toEqual(['pick 502']);
  });

  it('the card: gauges, buffs and their time left; Summon shows its countdown, disabled while cooling', () => {
    const { win, calls, q, connect, setCooldown } = setup();
    setCooldown(599);
    connect();
    expect(q('[data-assist="name"]').textContent).toBe('Helper');
    expect(q('[data-bar="hp"] .assist-bar-text').textContent).toBe('HP 50 / 100');
    expect(q<HTMLElement>('[data-bar="hp"] .assist-bar-fill').style.width).toBe('50%');
    expect(q('.assist-card-buff-left').textContent).toBe('2m');
    expect(q('[data-assist="distance"]').textContent).toBe('Distance: 4 m');
    const summon = (): HTMLButtonElement => q('[data-assist="summon"]');
    expect(summon().textContent).toBe('Summon (9:59)');
    expect(summon().disabled).toBe(true);
    setCooldown(0);
    win.refresh();
    expect(summon().textContent).toBe('Summon Assist');
    expect(summon().disabled).toBe(false);
    summon().click();
    expect(calls).toContain('summon');
    expect(countdown(65)).toBe('1:05');
  });

  it('Log: Clear empties the notices; Join Party asks the model', () => {
    const { model, calls, all, q, connect, tab, win } = setup();
    model.notices = ['Your Assist is ready.', 'Your Assist came along.'];
    connect();
    tab(3);
    expect(all('.assist-notices > div')).toHaveLength(2);
    q<HTMLButtonElement>('[data-assist="clear"]').click();
    win.refresh();
    expect(all('.assist-notices > div')).toHaveLength(0);
    q<HTMLButtonElement>('[data-assist="join"]').click();
    expect(calls).toContain('join');
  });

  it('Buffs: learned buffs only; a side the skill cannot take shows "-"; on me / on the Assist; the order moves', () => {
    const { model, all, q, connect } = setup();
    connect();
    expect(all('.assist-buff-row[data-skill]').map((r) => r.dataset.skill)).toEqual(['20', '52']);
    expect(q('.assist-buff-row[data-skill="52"] [data-assist="on-assist"]')).toBeNull();
    expect(q('.assist-buff-row[data-skill="52"] .assist-none').textContent).toBe('-');
    q<HTMLButtonElement>('.assist-buff-row[data-skill="20"] [data-assist="on-me"]').click();
    expect(model.settings.buffs.find((b) => b.skill === 20)).toEqual({ skill: 20, onMain: true, onSelf: false });
    q<HTMLButtonElement>('.assist-buff-row[data-skill="20"] [data-assist="down"]').click();
    expect(all('.assist-buff-row[data-skill]').map((r) => r.dataset.skill)).toEqual(['52', '20']);
  });

  it('Heal: only the learned heals have rows', () => {
    const { model, all, q, connect, tab } = setup();
    connect();
    tab(1);
    expect(all('.assist-heal-row[data-skill]').map((r) => r.dataset.skill)).toEqual(['44']);
    const was = model.settings.heal.heal;
    q<HTMLButtonElement>('.assist-heal-row[data-skill="44"] .auto-check').click();
    expect(model.settings.heal.heal).toBe(!was);
  });

  it('Items: Use asks the model; Add rule lists what can be used (no wearables), off until ticked', () => {
    const { model, calls, all, q, connect, tab } = setup();
    connect();
    tab(2);
    q<HTMLButtonElement>('.assist-bag-row[data-item="500"] [data-assist="use"]').click();
    expect(calls).toContain('use 500');
    expect(q('.assist-bag-row[data-item="600"]').classList.contains('is-wearable')).toBe(true);
    q<HTMLButtonElement>('[data-assist="add-item"]').click();
    const picks = all<HTMLButtonElement>('.auto-pick-list .auto-pick');
    expect(picks.map((b) => b.textContent)).toEqual(['Refresher ×9']);
    picks[0]!.click();
    expect(model.settings.items).toEqual([{ itemIndex: 500, on: false, rule: 'hp', below: 50 }]);
    q<HTMLButtonElement>('.assist-item-row [data-assist="rule"]').click();
    expect(model.settings.items[0]!.rule).toBe('mp');
  });

  it('Setup: rebuff every 60 min; a preset is saved, loaded back and deleted', () => {
    const { win, model, q, connect, tab } = setup();
    connect();
    tab(4);
    q<HTMLButtonElement>('[data-assist="rebuff-60"]').click();
    expect(model.settings.rebuffMin).toBe(60);
    q<HTMLInputElement>('[data-assist="preset-name"]').value = 'Farm';
    q<HTMLButtonElement>('[data-assist="preset-save"]').click();
    expect(q<HTMLInputElement>('[data-assist="preset-name"]').value).toBe('');
    win.refresh();
    expect(q('.assist-preset-row[data-preset="Farm"]')).not.toBeNull();
    q<HTMLButtonElement>('[data-assist="rebuff-15"]').click();
    expect(model.settings.rebuffMin).toBe(15);
    q<HTMLButtonElement>('.assist-preset-row[data-preset="Farm"] [data-assist="preset-load"]').click();
    expect(model.settings.rebuffMin).toBe(60);
    win.refresh();
    q<HTMLButtonElement>('.assist-preset-row[data-preset="Farm"] [data-assist="preset-delete"]').click();
    win.refresh();
    expect(model.settings.presets).toEqual([]);
    expect(q('.assist-preset-row')).toBeNull();
  });

  it('a quick button runs its action; To bar picks it for a task bar slot instead', () => {
    const { win, calls, q, connect } = setup();
    connect();
    const rebuff = q<HTMLButtonElement>('[data-quick="rebuff"]');
    expect(rebuff.hasAttribute('data-faded')).toBe(false);
    rebuff.click();
    expect(calls).toContain('quick rebuff');
    q<HTMLButtonElement>('[data-assist="to-bar"]').click();
    q<HTMLButtonElement>('[data-quick="heal"]').click();
    expect(calls).toContain('to-bar heal');
    expect(calls).not.toContain('quick heal');
    win.refresh();
  });
});
