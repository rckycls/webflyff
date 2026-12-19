// @vitest-environment jsdom
// custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab (docs/superpowers/specs/2026-12-15-guild-buffs-design.md,
// outer repo): any member buys a buff for the whole guild with their own penya, and everybody sees who bought what.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuildBuffMessage, GuildBuffPurchase } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { GuildBuffPage, atMaximum, timeLeftText } from '../src/world/hud/guild/guildBuffPage';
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
  const asks: number[] = [], bought: number[] = [], hours: number[] = [], errors: string[] = [];
  const questions: Array<{ text: string; yes: () => void }> = [];
  const host = {
    own,
    ask: () => { asks.push(1); },
    buy: (buff: number, count: number) => { bought.push(buff); hours.push(count); },
    error: (text: string) => { errors.push(text); },
    confirm: (text: string, yes: () => void) => { questions.push({ text, yes }); },
    state() { return this.own; },
  };
  const page = new GuildBuffPage(art, host);
  document.body.append(page.element);
  const card = (i: number): HTMLElement => page.element.querySelectorAll<HTMLElement>('.hud-guild-buff')[i]!;
  // the card's words under its effect, without the dropdown's own option texts
  const status = (i: number): string => {
    const copy = card(i).querySelector('.hud-guild-buff-status')!.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('select').forEach((select) => select.remove());
    return copy.textContent!;
  };
  const select = (i: number): HTMLSelectElement | null => card(i).querySelector('select');
  const choose = (i: number, label: string): void => {
    select(i)!.value = [...select(i)!.options].find((option) => option.textContent === label)!.value;
    select(i)!.dispatchEvent(new Event('change'));
  };
  const button = (i: number): HTMLButtonElement | null => card(i).querySelector('button');
  const time = (i: number): string | null => card(i).querySelector('.hud-guild-buff-left')?.textContent ?? null;
  const history = (): string[][] => [...page.element.querySelectorAll('.hud-guild-buff-row')].map((row) => [...row.children].map((cell) => cell.textContent!));
  return { page, host, asks, bought, hours, errors, questions, card, status, button, select, choose, time, history };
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

  it('a buff that is up shows its time and a button for one more hour, one that is not its Buy button, one the guild is too low for its level', () => {
    const { page, card, button, status, time } = pageWith();
    page.shown();
    page.setState(stateOf());
    expect([0, 1, 2].map(status)).toEqual(['1M penyaBuy42:10 left', '1M penyaBuy', 'Guild level 30']);
    expect(time(0)).toBe('42:10 left');
    expect(button(0)!.textContent).toBe('Buy');
    expect(button(0)!.disabled).toBe(false);
    expect(time(1)).toBeNull();
    expect(button(1)!.disabled).toBe(false);
    expect(button(2)).toBeNull();
    expect([0, 1, 2].map((i) => card(i).hasAttribute('data-locked'))).toEqual([false, false, true]);
  });

  it('the time counts down, and at 0 the plain Buy button comes back without a new answer', () => {
    const { page, asks, button, time, status } = pageWith();
    page.shown();
    page.setState(stateOf([3600, 0, 0]));
    expect(time(0)).toBe('60:00 left');
    vi.advanceTimersByTime(3_591_000);
    page.update();
    expect(time(0)).toBe('0:09 left');
    vi.advanceTimersByTime(9_000);
    page.update();
    expect(status(0)).toBe('1M penyaBuy');
    expect(time(0)).toBeNull();
    expect(button(0)!.disabled).toBe(false);
    expect(asks).toHaveLength(1);
  });

  it('over an hour the time is days, hours and minutes, and it moves on by the minute', () => {
    const { page, time } = pageWith();
    page.shown();
    page.setState(stateOf([2 * 86_400 + 5 * 3600 + 10 * 60 + 30, 3600 + 59, 5 * 3600]));
    expect([0, 1, 2].map(time)).toEqual(['2 d 5 h 10 m left', '1 h 0 m left', '5 h 0 m left']);
    vi.advanceTimersByTime(31_000);
    page.update();
    expect(time(0)).toBe('2 d 5 h 9 m left');
  });

  it('the time text: m:ss up to the hour, then days, hours and minutes, a zero day left out', () => {
    expect([0, 59, 60, 3599, 3600].map(timeLeftText)).toEqual(['0:00 left', '0:59 left', '1:00 left', '59:59 left', '60:00 left']);
    expect([3601, 7380, 86_399, 86_400, 90_000, 2_592_000 - 3600].map(timeLeftText))
      .toEqual(['1 h 0 m left', '2 h 3 m left', '23 h 59 m left', '1 d 0 h 0 m left', '1 d 1 h 0 m left', '29 d 23 h 0 m left']);
  });

  it('30 days less an hour is the most: one more hour would pass the 30 days', () => {
    const day30 = 30 * 86_400;
    expect([day30 - 3601, day30 - 3600, day30 - 1, day30].map(atMaximum)).toEqual([false, true, true, true]);
  });

  it('a buff that is up can be bought again: asked, sent, and again after the next state; no local block', () => {
    const { page, questions, bought, button } = pageWith();
    page.shown();
    page.setState(stateOf());
    button(0)!.click();
    expect(questions.map((q) => q.text)).toEqual(['Add 1 hour to the Harvest Banner of your whole guild for 1,000,000 penya?']);
    questions[0]!.yes();
    expect(bought).toEqual([0]);
    expect(button(0)!.disabled).toBe(true); // while the World answers
    page.setState(stateOf([2530 + 3600, 0, 0]));
    expect(button(0)!.disabled).toBe(false);
    expect(button(0)!.textContent).toBe('Buy');
    button(0)!.click();
    questions[1]!.yes();
    expect(bought).toEqual([0, 0]);
  });

  it('at 30 days less an hour the button reads Max 30 days, is grey and sends nothing; an hour passing does not light it until it is under', () => {
    const { page, questions, bought, button, time } = pageWith({ guildId: 77, level: 20, penya: 50 * MILLION });
    page.shown();
    const high = 720 * 3600 - 3600 + 30; // 719 h and 30 s: one more hour would pass 720
    page.setState(stateOf([high, 0, 0]));
    expect(time(0)).toBe('29 d 23 h 0 m left');
    expect(button(0)!.textContent).toBe('Max 30 days');
    expect(button(0)!.disabled).toBe(true);
    button(0)!.click();
    expect(questions).toEqual([]);
    vi.advanceTimersByTime(29_000);
    page.update();
    expect(button(0)!.textContent).toBe('Max 30 days');
    vi.advanceTimersByTime(2_000); // one second under 719 h
    page.update();
    expect(button(0)!.textContent).toBe('Buy');
    expect(button(0)!.disabled).toBe(false);
    expect(bought).toEqual([]);
  });

  it('a press on a buff that is not up asks first; No buys nothing, Yes buys once, and not again before the next state', () => {
    const { page, questions, bought, button } = pageWith();
    page.shown();
    page.setState(stateOf());
    button(1)!.click();
    expect(questions.map((q) => q.text)).toEqual(['Buy 1 hour of the Battle Banner for your whole guild for 1,000,000 penya?']);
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

  it('a Yes given late buys nothing once the buff is at its 30 days, or the guild is gone; another member buying meanwhile only adds an hour', () => {
    const { page, host, questions, bought, button } = pageWith();
    page.shown();
    page.setState(stateOf());
    button(1)!.click();
    page.setState(stateOf([2530, 3600, 0]));
    questions[0]!.yes();
    expect(bought).toEqual([1]);
    page.setState(stateOf());
    button(1)!.click();
    page.setState(stateOf([2530, 720 * 3600 - 3600, 0]));
    questions[1]!.yes();
    expect(bought).toEqual([1]);
    page.setState(stateOf());
    button(1)!.click();
    host.own = { guildId: 78, level: 50, penya: 5 * MILLION };
    page.guildChanged();
    page.setState(stateOf([0, 0, 0]));
    questions[2]!.yes();
    expect(bought).toEqual([1]);
  });

  it('the dropdown beside Buy: 1hr chosen, then 1d, 1w, 2w and Max; no dropdown where nothing can be bought', () => {
    const { page, select, choose, button } = pageWith();
    page.shown();
    page.setState(stateOf([2530, 0, 0]));
    expect([...select(1)!.options].map((option) => option.textContent)).toEqual(['1hr', '1d', '1w', '2w', 'Max']);
    expect(select(1)!.selectedOptions[0]!.textContent).toBe('1hr');
    expect(button(1)!.nextElementSibling).toBe(select(1));
    expect(select(2)).toBeNull(); // the guild is too low
    // the choice stays while the time counts down, and is 1hr again when the tab is opened anew
    choose(0, '1w');
    vi.advanceTimersByTime(61_000);
    page.update();
    expect(select(0)!.selectedOptions[0]!.textContent).toBe('1w');
    page.shown();
    expect(select(0)!.selectedOptions[0]!.textContent).toBe('1hr');
  });

  it('each choice asks its own price and sends its hours', () => {
    const { page, questions, bought, hours, button, choose } = pageWith({ guildId: 77, level: 20, penya: 2_000 * MILLION });
    page.shown();
    for (const label of ['1d', '1w', '2w', 'Max']) {
      page.setState(stateOf([0, 0, 0]));
      choose(1, label);
      button(1)!.click();
      questions.at(-1)!.yes();
    }
    expect(questions.map((q) => q.text)).toEqual([
      'Buy 1 day of the Battle Banner for your whole guild for 24,000,000 penya?',
      'Buy 7 days of the Battle Banner for your whole guild for 168,000,000 penya?',
      'Buy 14 days of the Battle Banner for your whole guild for 336,000,000 penya?',
      'Buy 30 days of the Battle Banner for your whole guild for 720,000,000 penya?',
    ]);
    expect(bought).toEqual([1, 1, 1, 1]);
    expect(hours).toEqual([24, 168, 336, 720]);
  });

  it('Max buys the whole hours that still fit under 30 days', () => {
    const { page, questions, hours, button, choose } = pageWith({ guildId: 77, level: 20, penya: 2_000 * MILLION });
    page.shown();
    for (const left of [14 * 86_400, 86_400, 5 * 3600 + 1800]) {
      page.setState(stateOf([left, 0, 0]));
      choose(0, 'Max');
      button(0)!.click();
      questions.at(-1)!.yes();
    }
    expect(questions.map((q) => q.text)).toEqual([
      'Add 16 days to the Harvest Banner of your whole guild for 384,000,000 penya?',
      'Add 29 days to the Harvest Banner of your whole guild for 696,000,000 penya?',
      'Add 29 days 18 hours to the Harvest Banner of your whole guild for 714,000,000 penya?',
    ]);
    expect(hours).toEqual([384, 696, 714]);
  });

  it('a choice that would pass 30 days, or costs more than the penya: an error, and nothing is bought', () => {
    const { page, host, questions, errors, bought, button, choose } = pageWith({ guildId: 77, level: 20, penya: 100 * MILLION });
    page.shown();
    page.setState(stateOf([29 * 86_400, 0, 0]));
    choose(0, '1w');
    button(0)!.click();
    expect(errors).toEqual(['Only 1 day more fits on the Harvest Banner (30 days at most). Nothing was bought.']);
    page.setState(stateOf([0, 0, 0]));
    choose(0, '1w');
    expect(button(0)!.disabled).toBe(false);
    button(0)!.click();
    expect(errors.at(-1)).toBe('You need 168,000,000 penya for 7 days of the Harvest Banner. Nothing was bought.');
    expect(questions).toEqual([]);
    expect(bought).toEqual([]);
    // the penya goes while the question is open: the same error at Yes
    host.own = { guildId: 77, level: 20, penya: 200 * MILLION };
    button(0)!.click();
    host.own = { guildId: 77, level: 20, penya: 0 };
    questions[0]!.yes();
    expect(errors).toHaveLength(3);
    expect(bought).toEqual([]);
  });

  it('the price above the button: 1M to start with, then what the chosen time costs; the time left below', () => {
    const { page, card, choose } = pageWith();
    page.shown();
    page.setState(stateOf([14 * 86_400, 0, 0]));
    const cost = (i: number): string => card(i).querySelector('.hud-guild-buff-cost')!.textContent!;
    const order = (i: number): string[] => [...card(i).querySelector('.hud-guild-buff-status')!.children].map((child) => child.className);
    expect(order(0)).toEqual(['hud-guild-buff-cost', 'hud-guild-buff-buy', 'hud-guild-buff-left']);
    expect(order(1)).toEqual(['hud-guild-buff-cost', 'hud-guild-buff-buy']);
    expect([cost(0), cost(1)]).toEqual(['1M penya', '1M penya']);
    for (const [label, text] of [['1d', '24M penya'], ['1w', '168M penya'], ['2w', '336M penya'], ['Max', '720M penya'], ['1hr', '1M penya']] as const) {
      choose(1, label);
      expect(cost(1), label).toBe(text);
    }
    choose(0, 'Max'); // 14 days up: 16 more fit, and an hour later one more
    expect(cost(0)).toBe('384M penya');
    vi.advanceTimersByTime(3_600_000);
    page.update();
    expect(cost(0)).toBe('385M penya');
    page.shown();
    expect([cost(0), cost(1)]).toEqual(['1M penya', '1M penya']);
    // full: nothing to buy, so no price
    page.setState(stateOf([720 * 3600, 0, 0]));
    expect(cost(0)).toBe('');
  });

  it('the history: when by the local clock, who and what, newest first; a deleted buyer; a name is only text', () => {
    const { page, history } = pageWith();
    page.shown();
    page.setState(stateOf([2530, 0, 0], [
      { name: 'Webby', buff: 0, boughtAt: AT, hours: 1 }, { name: '', buff: 1, boughtAt: AT - 3600, hours: 1 }, { name: '<img src=x>', buff: 2, boughtAt: AT - 86_400, hours: 1 },
    ]));
    expect(page.element.querySelector('.hud-guild-buff-heading')!.textContent).toBe('History');
    expect(history()).toEqual([
      ['12/15 20:41', 'Webby', 'Harvest Banner'], ['12/15 19:41', '(deleted)', 'Battle Banner'], ['12/14 20:41', '<img src=x>', 'Kinship Banner'],
    ]);
    expect(page.element.querySelector('.hud-guild-buff-row img')).toBeNull();
  });

  it('the history says how much was bought when it was more than 1hr, as the dropdown names it', () => {
    const { page, history } = pageWith();
    page.shown();
    page.setState(stateOf([2530, 0, 0], [1, 5, 24, 168, 336, 384, 714, 720].map((hours) => ({ name: 'Webby', buff: 1, boughtAt: AT, hours }))));
    expect(history().map((cells) => cells[2])).toEqual(['', ' +5h', ' +1d', ' +1w', ' +2w', ' +16d', ' +29d 18h', ' +30d']
      .map((amount) => `Battle Banner${amount}`));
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
    page.setState(stateOf([2530, 0, 0], [{ name: 'Webby', buff: 0, boughtAt: AT, hours: 1 }]));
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
