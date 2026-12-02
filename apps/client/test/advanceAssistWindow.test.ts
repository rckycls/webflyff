// @vitest-environment jsdom
// custom (owner 2026-12-02): the Advance Assist window: log in (the password field emptied at once), the picker, the
// control page's Summon countdown, Clear and Join My Party, and the skill rows.
import { describe, expect, it } from 'vitest';
import type { CharacterSummary } from '@flyffweb/protocol';
import { AdvanceAssistWindow, countdown } from '../src/world/hud/advanceAssist/advanceAssistWindow';
import type { AdvanceAssistModel } from '../src/world/hud/advanceAssist/advanceAssistWindow';
import type { AssistPair } from '../src/world/assist/advanceAssist';
import type { AssistStatus } from '../src/world/assist/assistSession';
import { defaultAssistSettings } from '../src/world/assist/assistSettings';

const art = { url: (key: string) => `/art/${key}`, sheets: null } as never;
const char = (playerId: number, name: string, job: number): CharacterSummary => ({ playerId, slot: 0, name, job, level: 60 }) as CharacterSummary;

function setup() {
  const calls: string[] = [];
  let cooldown = 0;
  const model: AdvanceAssistModel & { status: AssistStatus; characters: CharacterSummary[]; pair: AssistPair | undefined; notices: string[]; version: number;
    session: { character: CharacterSummary | undefined } } = {
    status: 'off', statusText: '', characters: [], pair: undefined, notices: [], settings: defaultAssistSettings(), version: 0,
    session: { character: undefined },
    driver: { state: 'working' },
    rememberedAccount: () => 'helper',
    login: (account, password) => { calls.push(`login ${account} ${password}`); model.status = 'connecting'; },
    pick: (id) => { calls.push(`pick ${id}`); },
    logout: () => { calls.push('logout'); },
    summon: () => { calls.push('summon'); },
    joinParty: () => { calls.push('join'); },
    clearNotices: () => { model.notices.length = 0; model.version++; },
    cooldownLeft: () => cooldown,
    saved: () => { model.version++; },
  };
  const win = new AdvanceAssistWindow(art, {
    model: () => model,
    jobName: (job) => (job === 10 ? 'Ringmaster' : 'Assist'),
    skillChoices: () => [{ id: 20, name: 'Haste', icon: null }, { id: 44, name: 'Heal', icon: null }],
    skill: (id) => (id === 20 ? { id, name: 'Haste', icon: null } : id === 44 ? { id, name: 'Heal', icon: null } : null),
    potionChoices: () => [{ id: 500, name: 'Refresher', icon: null, count: 9 }],
    item: (id) => ({ id, name: 'Refresher', icon: null }),
    count: () => 9,
    place: () => 'With you',
    inParty: () => false,
  }, document);
  document.body.append(win.frame.element);
  win.open();
  const el = win.frame.element;
  const q = <T extends HTMLElement>(sel: string): T => el.querySelector<T>(sel)!;
  return { win, model, calls, el, q, setCooldown: (s: number) => { cooldown = s; } };
}

describe('Advance Assist window (custom, owner 2026-12-02)', () => {
  it('logs in with the remembered account; the password field is empty right after', () => {
    const { win, model, calls, q } = setup();
    expect(q<HTMLInputElement>('[data-assist="account"]').value).toBe('helper');
    q<HTMLInputElement>('[data-assist="password"]').value = 'secret';
    q<HTMLButtonElement>('[data-assist="login"]').click();
    expect(calls).toEqual(['login helper secret']);
    expect(q<HTMLInputElement>('[data-assist="password"]').value).toBe('');
    win.refresh();
    expect(q<HTMLButtonElement>('[data-assist="login"]').disabled).toBe(true);
    expect(model.status).toBe('connecting');
  });

  it('the picker lists two or more characters and picks one', () => {
    const { win, model, calls, el } = setup();
    model.status = 'picking';
    model.characters = [char(501, 'Helper', 10), char(502, 'Medic', 3)];
    win.refresh();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('[data-assist="char"]')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Helper - Ringmaster Lv 60', 'Medic - Assist Lv 60']);
    buttons[1]!.click();
    expect(calls).toEqual(['pick 502']);
  });

  it('Summon shows its countdown, disabled while cooling; "Summon Assist" at 0', () => {
    const { win, model, calls, q, setCooldown } = setup();
    model.status = 'connected';
    model.session = { character: char(501, 'Helper', 10) };
    model.pair = { state: 2, role: 0, mainPlayerId: 7, supportPlayerId: 501, withMain: true, cooldownLeftSec: 599, cooldownTotalSec: 600, note: 10, receivedAt: 0 };
    setCooldown(599);
    win.refresh();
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

  it('Clear empties the notices; Join My Party asks the model', () => {
    const { win, model, calls, el, q } = setup();
    model.status = 'connected';
    model.notices = ['Your Assist is ready.', 'Your Assist came along.'];
    win.refresh();
    expect(el.querySelectorAll('.assist-notices > div')).toHaveLength(2);
    q<HTMLButtonElement>('[data-assist="clear"]').click();
    win.refresh();
    expect(el.querySelectorAll('.assist-notices > div')).toHaveLength(0);
    q<HTMLButtonElement>('[data-assist="join"]').click();
    expect(calls).toContain('join');
  });

  it('Skills: adds a row, cycles its target, turns it off; the order is kept', () => {
    const { win, model, el } = setup();
    model.status = 'connected';
    win.refresh();
    (el.querySelectorAll<HTMLButtonElement>('[role="tab"]')[2]!).click();
    win.refresh();
    el.querySelector<HTMLButtonElement>('[data-assist="add"]')!.click();
    [...el.querySelectorAll<HTMLButtonElement>('.auto-pick')].find((b) => b.textContent === 'Haste')!.click();
    expect(model.settings.setups[0]).toEqual([{ skill: 20, on: true, target: 'main' }]);
    el.querySelector<HTMLButtonElement>('.assist-skill-row [data-assist="target"]')!.click();
    expect(model.settings.setups[0]![0]!.target).toBe('party');
    el.querySelector<HTMLButtonElement>('.assist-skill-row .auto-check')!.click();
    expect(model.settings.setups[0]![0]!.on).toBe(false);
  });
});
