// @vitest-environment jsdom
// custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab (docs/superpowers/specs/2026-12-15-guild-buffs-design.md,
// outer repo): any member buys a buff for the whole guild with their own penya, and everybody sees who bought what.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuildBuffMessage, GuildBuffPurchase } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { GuildBuffPage } from '../src/world/hud/guild/guildBuffPage';
import type { GuildBuffHost } from '../src/world/hud/guild/guildBuffPage';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const MILLION = 1_000_000;
/** 2026-12-15 20:41 of this machine, in unix seconds. */
const AT = Math.floor(new Date(2026, 11, 15, 20, 41).getTime() / 1000);

const stateOf = (left: readonly number[] = [2530, 0, 0], history: GuildBuffPurchase[] = []): GuildBuffMessage => ({
  type: 'guildBuffState', buffs: left.map((secondsLeft, i) => ({ guildLevel: 10 * (i + 1), price: MILLION, secondsLeft })), history,
});

/** A Rookie with 5,000,000 penya in a level 20 guild. */
function pageWith(own: ReturnType<GuildBuffHost['state']> = { guildId: 77, level: 20, penya: 5 * MILLION }) {
  const asks: number[] = [], bought: number[] = [];
  const questions: Array<{ text: string; yes: () => void }> = [];
  const host = {
    own,
    ask: () => { asks.push(1); },
    buy: (buff: number) => { bought.push(buff); },
    confirm: (text: string, yes: () => void) => { questions.push({ text, yes }); },
    state() { return this.own; },
  };
  const page = new GuildBuffPage(art, host);
  document.body.append(page.element);
  const card = (i: number): HTMLElement => page.element.querySelectorAll<HTMLElement>('.hud-guild-buff')[i]!;
  const status = (i: number): string => card(i).querySelector('.hud-guild-buff-status')!.textContent!;
  const button = (i: number): HTMLButtonElement | null => card(i).querySelector('button');
  const history = (): string[][] => [...page.element.querySelectorAll('.hud-guild-buff-row')].map((row) => [...row.children].map((cell) => cell.textContent!));
  return { page, host, asks, bought, questions, card, status, button, history };
}

beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 11, 15, 21, 0) }); });
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('the guild buffs page', () => {
  it('shows the three buffs; showing it asks once, and nothing can be bought before the answer', () => {
    const { page, asks, card, button, status } = pageWith();
    page.shown();
    expect(asks).toHaveLength(1);
    expect([0, 1, 2].map((i) => card(i).querySelector('.hud-guild-buff-name')!.textContent)).toEqual(['Harvest Banner', 'Battle Banner', 'Kinship Banner']);
    expect([...card(1).querySelectorAll('.hud-guild-buff-effect')].map((line) => line.textContent)).toEqual(['Attack +10%', 'Defense +10%']);
    expect(card(1).querySelector<HTMLImageElement>('img')!.src).toContain('ui/ownitem/gbuff_battle.png');
    page.update();
    expect([0, 1, 2].map(button)).toEqual([null, null, null]);
    expect([0, 1, 2].map(status)).toEqual(['', '', '']);
  });

  it('a buff that is up shows its time, one that is not its button, one the guild is too low for its level', () => {
    const { page, card, button, status } = pageWith();
    page.shown();
    page.setState(stateOf());
    expect([0, 1, 2].map(status)).toEqual(['42:10 left', 'Buy 1,000,000', 'Guild level 30']);
    expect(button(0)).toBeNull();
    expect(button(1)!.disabled).toBe(false);
    expect(button(2)).toBeNull();
    expect([0, 1, 2].map((i) => card(i).hasAttribute('data-locked'))).toEqual([false, false, true]);
  });

  it('the time counts down, and at 0 the button comes back without a new answer', () => {
    const { page, asks, button, status } = pageWith();
    page.shown();
    page.setState(stateOf([3600, 0, 0]));
    expect(status(0)).toBe('60:00 left');
    vi.advanceTimersByTime(3_591_000);
    page.update();
    expect(status(0)).toBe('0:09 left');
    vi.advanceTimersByTime(9_000);
    page.update();
    expect(status(0)).toBe('Buy 1,000,000');
    expect(button(0)!.disabled).toBe(false);
    expect(asks).toHaveLength(1);
  });

  it('a press asks first; No buys nothing, Yes buys once, and not again before the next state', () => {
    const { page, questions, bought, button } = pageWith();
    page.shown();
    page.setState(stateOf());
    button(1)!.click();
    expect(questions.map((q) => q.text)).toEqual(['Buy the Battle Banner for your whole guild for 1,000,000 penya?']);
    expect(bought).toEqual([]); // not answered, or No
    button(1)!.click();
    questions[1]!.yes();
    questions[1]!.yes();
    questions[0]!.yes();
    page.update();
    button(1)!.click();
    button(0)?.click();
    expect(questions).toHaveLength(2);
    expect(bought).toEqual([1]);
    // refused by the World: its state again, and the button works again
    page.setState(stateOf());
    button(1)!.click();
    expect(questions).toHaveLength(3);
  });

  it('a Yes given late buys nothing: another member bought it meanwhile, or the guild is gone', () => {
    const { page, host, questions, bought, button } = pageWith();
    page.shown();
    page.setState(stateOf());
    button(1)!.click();
    page.setState(stateOf([2530, 3600, 0]));
    questions[0]!.yes();
    page.setState(stateOf());
    button(1)!.click();
    host.own = { guildId: 78, level: 50, penya: 5 * MILLION };
    page.guildChanged();
    page.setState(stateOf([0, 0, 0]));
    questions[1]!.yes();
    expect(bought).toEqual([]);
  });

  it('with less than the price the button is grey, and it lights as the penya comes', () => {
    const { page, host, questions, button } = pageWith({ guildId: 77, level: 20, penya: 999_999 });
    page.shown();
    page.setState(stateOf());
    expect(button(1)!.disabled).toBe(true);
    button(1)!.click();
    expect(questions).toEqual([]);
    host.own = { guildId: 77, level: 20, penya: MILLION };
    page.update();
    expect(button(1)!.disabled).toBe(false);
  });

  it('the history: when by the local clock, who and what, newest first; a deleted buyer; a name is only text', () => {
    const { page, history } = pageWith();
    page.shown();
    page.setState(stateOf([2530, 0, 0], [
      { name: 'Webby', buff: 0, boughtAt: AT }, { name: '', buff: 1, boughtAt: AT - 3600 }, { name: '<img src=x>', buff: 2, boughtAt: AT - 86_400 },
    ]));
    expect(page.element.querySelector('.hud-guild-buff-heading')!.textContent).toBe('History');
    expect(history()).toEqual([
      ['12/15 20:41', 'Webby', 'Harvest Banner'], ['12/15 19:41', '(deleted)', 'Battle Banner'], ['12/14 20:41', '<img src=x>', 'Kinship Banner'],
    ]);
    expect(page.element.querySelector('.hud-guild-buff-row img')).toBeNull();
  });

  it('an empty history says so, once the World has answered', () => {
    const { page } = pageWith();
    page.shown();
    const list = page.element.querySelector('.hud-guild-buff-list')!;
    expect(list.textContent).toBe('');
    page.setState(stateOf());
    expect(list.textContent).toBe('Nobody has bought a buff yet.');
  });

  it('another guild: the buffs and the history go, and it asks again if the tab is showing', () => {
    const { page, host, asks, history, status } = pageWith();
    page.shown();
    page.setState(stateOf([2530, 0, 0], [{ name: 'Webby', buff: 0, boughtAt: AT }]));
    host.own = { guildId: 78, level: 50, penya: 0 };
    page.guildChanged();
    expect(asks).toHaveLength(2);
    expect([0, 1, 2].map(status)).toEqual(['', '', '']);
    expect(history()).toEqual([]);
    // out of the guild: nothing to ask, and a state still on its way is not shown
    host.own = null;
    page.guildChanged();
    expect(asks).toHaveLength(2);
    page.setState(stateOf());
    expect([0, 1, 2].map(status)).toEqual(['', '', '']);
    // not showing: asked when it next shows
    host.own = { guildId: 79, level: 20, penya: 0 };
    page.element.hidden = true;
    page.guildChanged();
    expect(asks).toHaveLength(2);
    page.element.hidden = false;
    page.shown();
    expect(asks).toHaveLength(3);
  });
});
