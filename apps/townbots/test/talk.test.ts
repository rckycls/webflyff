import { describe, expect, it } from 'vitest';
import { LinePicker, Reactor, ShoutClock, ShoutFullWatch, TalkTimer, chatLang, isBigRank, langLines, partyNoLines, repliesFor, shoutLine } from '../src/talk';
import { Refusals } from '../src/refusals';
import type { RefusalSends } from '../src/refusals';
import type { TalkPlan } from '../src/settings';

const MIN = 60_000;

describe('ShoutClock (2026-11-24: one shout every 3-5 minutes across the programs)', () => {
  it('a program with every shouter shouts every 3-5 minutes', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 1);
    expect(clock.due()).toBe(false);
    t = 3 * MIN;
    expect(clock.due()).toBe(true);
    expect(clock.due()).toBe(false);
    t = 6 * MIN - 1;
    expect(clock.due()).toBe(false);
    t = 6 * MIN;
    expect(clock.due()).toBe(true);
  });

  it('a program with half of the shouters shouts half as often (6-10 minutes), so together it stays 3-5', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0.999999, () => t, 0.5);
    t = 10 * MIN - 1000;
    expect(clock.due()).toBe(false);
    t = 10 * MIN;
    expect(clock.due()).toBe(true);
  });

  it('takes its own gap from the settings (owner 2026-11-24: a busier chat), in seconds', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 1, [40, 100]);
    t = 39_000;
    expect(clock.due()).toBe(false);
    t = 40_000;
    expect(clock.due()).toBe(true);
    const late = new ShoutClock(() => 0.999999, () => t, 1, [40, 100]);
    t = 40_000 + 99_000;
    expect(late.due()).toBe(false);
    t = 40_000 + 100_000;
    expect(late.due()).toBe(true);
  });

  it('a program with no shouters never shouts', () => {
    let t = 0;
    const clock = new ShoutClock(() => 0, () => t, 0);
    t = 999 * MIN;
    expect(clock.due()).toBe(false);
  });
});

describe('LinePicker', () => {
  it('never says a line it said among its last 20', () => {
    const lines = Array.from({ length: 25 }, (_, i) => `line ${i}`);
    let r = 0;
    const picker = new LinePicker(() => { r = (r + 0.37) % 1; return r; });
    const said: string[] = [];
    for (let i = 0; i < 200; i++) said.push(picker.pick(lines)!);
    for (let i = 20; i < said.length; i++) expect(said.slice(i - 20, i)).not.toContain(said[i]);
  });

  it('with few lines, never the same twice in a row; none with no lines', () => {
    const picker = new LinePicker(() => 0);
    const said = [picker.pick(['a', 'b']), picker.pick(['a', 'b']), picker.pick(['a', 'b'])];
    expect(said).toEqual(['a', 'b', 'a']);
    expect(picker.pick([])).toBeUndefined();
  });
});

describe('TalkTimer (a Vietnamese speaker\'s small talk)', () => {
  it('talks every 8-20 minutes when a player is near; with nobody near it waits and asks again', () => {
    let t = 0;
    const timer = new TalkTimer(() => 0, () => t);
    expect(timer.due(true)).toBe(false);
    t = 8 * MIN;
    expect(timer.due(false)).toBe(false);
    t = 8 * MIN + 1;
    expect(timer.due(true)).toBe(true);
    expect(timer.due(true)).toBe(false);
    t = 16 * MIN + 1;
    expect(timer.due(true)).toBe(true);
  });
});

describe('ShoutFullWatch (a Full Shout is an SM mode: SM_SHOUT15 4, SM_SHOUT30 5, SM_SHOUT001 24)', () => {
  it('on for the seconds the server gives, from one mode or from the list at login; off at 0', () => {
    let t = 0;
    const w = new ShoutFullWatch(() => t);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smMode', smType: 5, seconds: 100 } as never);
    expect(w.on()).toBe(true);
    t = 100_000;
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smModeAll', modes: [{ type: 0, seconds: 50 }, { type: 24, seconds: 60 }] } as never);
    expect(w.on()).toBe(true);
    w.onMessage({ type: 'smMode', smType: 24, seconds: 0 } as never);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smMode', smType: 0, seconds: 999 } as never);
    expect(w.on()).toBe(false);
    w.onMessage({ type: 'smModeAll', modes: [{ type: 0, seconds: 50 }] } as never);
    expect(w.on()).toBe(false);
  });
});

const plan = (): TalkPlan => ({
  shouts: ['default shout'], viShouts: ['vi shout'], viLines: ['vi line'],
  langs: {
    th: { shouts: ['th shout'], lines: ['th line'], replies: ['th reply'], deaths: ['th died'], kills: ['th kill'], scripts: [] },
    pt: { shouts: [], lines: [], replies: ['pt reply'], deaths: [], kills: [], scripts: [] },
  },
});

describe('per-language talk (2026-11-25)', () => {
  const pickers = () => [new LinePicker(() => 0), new LinePicker(() => 0), new LinePicker(() => 0)] as const;

  it('a th bot shouts th lines', () => {
    const [a, b, c] = pickers();
    expect(shoutLine(plan(), 'th', a, b, c)).toBe('th shout');
  });

  it("a bot without lang keeps today's lines, a vi bot its own", () => {
    const [a, b, c] = pickers();
    expect(shoutLine(plan(), undefined, a, b, c)).toBe('default shout');
    expect(shoutLine(plan(), 'vi', a, b, c)).toBe('vi shout');
    expect(langLines(plan(), undefined, 'lines')).toEqual([]);
  });

  it('a language with an empty list or no entry falls back to the default shouts and replies', () => {
    const [a, b, c] = pickers();
    expect(shoutLine(plan(), 'pt', a, b, c)).toBe('default shout');
    expect(shoutLine(plan(), 'en', a, b, c)).toBe('default shout');
    expect(repliesFor(['default'], plan(), 'en')).toEqual(['default']);
    expect(repliesFor(['default'], plan(), undefined)).toEqual(['default']);
    expect(repliesFor(['default'], plan(), 'vi')).toEqual(['default']);
    expect(repliesFor(['default'], undefined, 'th')).toEqual(['default']);
    expect(repliesFor(['default'], { ...plan(), langs: { pt: { ...plan().langs!.pt!, replies: [] } } }, 'pt')).toEqual(['default']);
  });

  it('a pt bot answers a whisper in pt', () => {
    const calls: string[] = [];
    const sends = { whisper: (n: string, t: string) => calls.push(`${n} ${t}`) } as unknown as RefusalSends;
    const refusals = new Refusals(sends, repliesFor(['default'], plan(), 'pt'), () => 0, () => 0, {
      ownName: () => 'Abcd', isBot: () => false, ofObject: () => undefined, ofPlayer: () => undefined,
    });
    refusals.onMessage(0, { type: 'whisper', sender: 'Someone', recipient: 'Abcd', text: 'hi', fromId: 0, toId: 0, search: 0 } as never);
    expect(calls).toEqual(['Someone pt reply']);
  });

  it('only captain and boss ranks react to a kill', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter(isBigRank)).toEqual([3, 4, 5, 7]);
  });
});

describe('Reactor (a death or kill line, at most one a minute)', () => {
  it("says one line a minute at most, from the bot's language", () => {
    let t = 0;
    const said: string[] = [];
    const r = new Reactor(() => 0, () => t, (line) => said.push(line));
    r.react('death', plan(), 'th');
    r.react('death', plan(), 'th');
    t = 30_000;
    r.react('kill', plan(), 'th');
    expect(said).toEqual(['th died']);
    t = 60_000;
    r.react('kill', plan(), 'th');
    expect(said).toEqual(['th died', 'th kill']);
  });

  it('is silent with no language, vi, or no lines', () => {
    const said: string[] = [];
    const r = new Reactor(() => 0, () => 0, (line) => said.push(line));
    r.react('death', plan(), undefined);
    r.react('death', plan(), 'vi');
    r.react('death', plan(), 'pt');
    r.react('death', undefined, 'th');
    expect(said).toEqual([]);
  });
});

describe('buying and selling shouts apart (2026-12-02: owner, fewer buy/sell shouts)', () => {
  const pickers = () => [new LinePicker(() => 0), new LinePicker(() => 0), new LinePicker(() => 0)] as const;
  const trade = (): TalkPlan => ({ ...plan(), tradeShouts: ['S> default'], tradeShare: 0.2,
    langs: { ...plan().langs, th: { ...plan().langs!.th!, tradeShouts: ['S> th'] }, en: { shouts: [], lines: [], replies: [], deaths: [], kills: [], scripts: [], tradeShouts: ['S> en'] } } });

  it('takes a trade shout only for tradeShare of the shouts, from the same side', () => {
    const [a, b, c] = pickers();
    expect(shoutLine(trade(), undefined, a, b, c, () => 0.19)).toBe('S> default');
    expect(shoutLine(trade(), undefined, a, b, c, () => 0.2)).toBe('default shout');
    expect(shoutLine(trade(), 'th', a, b, c, () => 0.1)).toBe('S> th');
    expect(shoutLine(trade(), 'th', a, b, c, () => 0.5)).toBe('th shout');
  });

  it('10 % when the settings give no share; a language with only trade shouts shouts them; vi keeps its own', () => {
    const [a, b, c] = pickers();
    const plain = { ...trade(), tradeShare: undefined };
    expect(shoutLine(plain, undefined, a, b, c, () => 0.09)).toBe('S> default');
    expect(shoutLine(plain, undefined, a, b, c, () => 0.1)).toBe('default shout');
    expect(shoutLine(trade(), 'en', a, b, c, () => 0.9)).toBe('S> en');
    expect(shoutLine(trade(), 'vi', a, b, c, () => 0)).toBe('vi shout');
    // no trade list: the old way, whatever the share
    expect(shoutLine({ ...plan(), tradeShare: 1 }, undefined, a, b, c, () => 0)).toBe('default shout');
  });

  it('over many shouts the trade share holds', () => {
    let r = 0;
    const random = () => { r = (r + 0.6180339887) % 1; return r; };
    const picker = new LinePicker(random);
    const t: TalkPlan = { ...plan(), shouts: Array.from({ length: 30 }, (_, i) => `lfg ${i}`), tradeShouts: Array.from({ length: 30 }, (_, i) => `S> ${i}`), tradeShare: 0.1 };
    let sold = 0;
    for (let i = 0; i < 1000; i++) if (shoutLine(t, undefined, picker, picker, picker, random)!.startsWith('S>')) sold++;
    expect(sold).toBeGreaterThan(60);
    expect(sold).toBeLessThan(140);
  });
});

describe('Party Finder whispers and chat languages (2026-12-02)', () => {
  it("a leader's whisper to a Finder joiner: its language's, else the shared list, else its replies", () => {
    const t: TalkPlan = { ...plan(), partyNo: ['shared no'], langs: { ...plan().langs, th: { ...plan().langs!.th!, partyNo: ['th no'] } } };
    expect(partyNoLines(t, 'th', ['reply'])).toEqual(['th no']);
    expect(partyNoLines(t, 'pt', ['reply'])).toEqual(['shared no']);
    expect(partyNoLines(t, undefined, ['reply'])).toEqual(['shared no']);
    expect(partyNoLines(plan(), 'th', ['reply'])).toEqual(['reply']);
    expect(partyNoLines(undefined, undefined, ['reply'])).toEqual(['reply']);
  });

  it("a bot's own language first; one with none talks in one of chatLangs, always the same; none without them", () => {
    const t: TalkPlan = { ...plan(), chatLangs: ['tl', 'en'] };
    expect(chatLang(t, 'th', 'bot01')).toBe('th');
    expect(chatLang(t, 'vi', 'bot01')).toBe('vi');
    expect(chatLang(plan(), undefined, 'bot01')).toBeUndefined();
    expect(chatLang(undefined, undefined, 'bot01')).toBeUndefined();
    const got = new Set<string | undefined>();
    for (let i = 1; i <= 40; i++) {
      const lang = chatLang(t, undefined, `bot${i}`);
      expect(chatLang(t, undefined, `bot${i}`)).toBe(lang);
      got.add(lang);
    }
    expect([...got].sort()).toEqual(['en', 'tl']);
  });
});

describe('fewer dialogs (2026-12-02: owner, "lessen bot dialogs")', () => {
  it('small talk waits the settings\' lineWaitSeconds when given', () => {
    let t = 0;
    const timer = new TalkTimer(() => 0, () => t, [1200, 2400]);
    t = 20 * MIN - 1;
    expect(timer.due(true)).toBe(false);
    t = 20 * MIN;
    expect(timer.due(true)).toBe(true);
    t = 40 * MIN - 1;
    expect(timer.due(true)).toBe(false);
    t = 40 * MIN;
    expect(timer.due(true)).toBe(true);
  });

  it('only chatShare of the bots with no language of their own talk with the bots near them, the same ones every time', () => {
    const t = (chatShare?: number): TalkPlan => ({ ...plan(), chatLangs: ['tl', 'en'], ...(chatShare === undefined ? {} : { chatShare }) });
    const talkers = (share?: number) => Array.from({ length: 400 }, (_, i) => chatLang(t(share), undefined, `acct${i}`)).filter((l) => l !== undefined).length;
    expect(talkers()).toBe(400);
    expect(talkers(1)).toBe(400);
    expect(talkers(0)).toBe(0);
    const some = talkers(0.4);
    expect(some).toBeGreaterThan(120);
    expect(some).toBeLessThan(200);
    expect(chatLang(t(0.4), undefined, 'acct7')).toBe(chatLang(t(0.4), undefined, 'acct7'));
    // a bot's own language is never cut
    expect(chatLang(t(0), 'pt', 'acct7')).toBe('pt');
  });

  it('a death or kill line only for reactChance of them', () => {
    const said: string[] = [];
    let r = 0.5, t = 0;
    const reactor = new Reactor(() => r, () => t, (line) => said.push(line));
    reactor.react('death', { ...plan(), reactChance: 0.5 }, 'th');
    expect(said).toEqual([]);
    r = 0.49;
    reactor.react('death', { ...plan(), reactChance: 0.5 }, 'th');
    expect(said).toEqual(['th died']);
    t = 60_000;
    reactor.react('kill', { ...plan(), reactChance: 0 }, 'th');
    expect(said).toHaveLength(1);
  });
});

describe('talkShare (2026-12-20: owner, reduce the bot scripts by 90%)', () => {
  it('a small-talk line that comes due is said only for the share, and the wait starts again either way', () => {
    let t = 0, r = 0;
    const timer = new TalkTimer(() => r, () => t, [600, 600], 0.1);
    t = 10 * MIN;
    r = 0.5;
    expect(timer.due(true)).toBe(false);
    r = 0.05;
    expect(timer.due(true)).toBe(false);
    t = 20 * MIN;
    expect(timer.due(true)).toBe(true);
  });
});
