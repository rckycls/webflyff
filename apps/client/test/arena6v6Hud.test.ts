// @vitest-environment jsdom
// custom (owner 2026-12-17): Arena 6v6's HUD (world/arena/arena6v6Hud.ts): the World's ARENA_* snapshots to the
// scoreboard, the lock badge, the Arena window, the popups, the match chat and the result; the player's answers to the host.

import { afterEach, describe, expect, it } from 'vitest';
import type { ArenaLadder, ArenaMessage, ArenaState } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import { Arena6v6Hud, isArena6v6Message } from '../src/world/arena/arena6v6Hud';
import type { ArenaHost } from '../src/world/arena/arena6v6Hud';
import { ARENA_GREEN, ARENA_RED } from '../src/world/arena/arenaModel';
import { ReviveWindow } from '../src/world/hud/reviveWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const LIVE: ArenaState = { phase: 'live', myTeam: 0, score: [3, 2], swapped: false, sincePhaseMs: 0, sinceLiveMs: 272_000 };

const huds: Arena6v6Hud[] = [];
function make() {
  const calls: string[] = [];
  let now = 1_000;
  let heard: (samples: Float32Array) => void = () => {};
  const host: ArenaHost = {
    join: () => calls.push('join'),
    leave: () => calls.push('leave'),
    accept: (ok) => calls.push(`accept ${ok}`),
    vote: (forfeit) => calls.push(`vote ${forfeit}`),
    chat: (sender, text) => calls.push(`chat ${sender}: ${text}`),
    system: (text) => calls.push(`system ${text}`),
    move: (kind, channel, note) => calls.push(`move ${kind} ${channel}${note === '' ? '' : ` (${note})`}`),
    rank: () => calls.push('rank'),
    preload: () => calls.push('preload'),
    me: () => 1,
    voice: (sound) => calls.push(`voice ${sound.byteLength}`),
    skill: (skill) => calls.push(`skill ${skill}`),
    carrying: () => false,
    buy: (item, price) => calls.push(`buy ${item} ${price}`),
    lobby: (action) => calls.push(`lobby ${JSON.stringify(action)}`),
    history: (ask) => calls.push(`history ${JSON.stringify(ask)}`),
    jobName: (job) => `Job ${job}`,
    item: (id) => ({ 26970: { name: 'Obsidian Stone', icon: 'obsidian.png' }, 2029: { name: 'Diamond', icon: 'diamond.png' } })[id],
    showItem: (item, anchor) => calls.push(item === null ? 'hide' : `show ${item.itemId} x${item.count} ${item.flag} ${anchor !== null}`),
    speaker: () => null,
    openMic: (frame) => {
      heard = frame;
      return Promise.resolve({ stop: () => calls.push('mic let go') });
    },
  };
  const hud = new Arena6v6Hud(art, host, () => now);
  huds.push(hud);
  document.body.append(hud.board, hud.team.element, hud.skills.element, ...hud.windowElements, hud.result);
  const send = (m: ArenaMessage) => hud.handle(m);
  return { hud, calls, send, speak: () => heard(new Float32Array(960).fill(0.2)), tick: (ms: number) => { now += ms; hud.frame(); } };
}
const text = (e: Element) => e.textContent ?? '';
const press = (root: Element, selector: string) => root.querySelector<HTMLButtonElement>(selector)!.click();

afterEach(() => {
  for (const hud of huds.splice(0)) hud.dispose();
  document.body.replaceChildren();
});

describe('the Arena skills in a match (custom, owner 2026-12-23): Scout', () => {
  const ROSTER = (status: 'here' | 'dead'): ArenaMessage => ({ type: 'arenaRoster', members: [
    { playerId: 1, status, hp: 50, hpMax: 100, kills: 2, deaths: 1, name: 'Webby' },
  ] });
  const PINGS: ArenaMessage = { type: 'arenaPings', leftMs: 3_000, enemies: [{ playerId: 5, x: 600, z: 500 }] };

  it('is there from the loading to the end, ready only while the match is live and the player alive', () => {
    const { hud, calls, send, tick } = make();
    const button = hud.skills.element.querySelector<HTMLButtonElement>('button')!;
    expect(hud.boardElements).toContain(hud.skills.element);
    tick(0);
    expect(hud.skills.element.hidden).toBe(true);
    send({ type: 'arenaState', ...LIVE, phase: 'prep' });
    tick(0);
    expect([hud.skills.element.hidden, button.dataset.state]).toEqual([false, 'waiting']);
    send({ type: 'arenaState', ...LIVE });
    send(ROSTER('here'));
    tick(0);
    button.click();
    expect(calls).toEqual(['skill 1']);
    hud.ownDeath();
    tick(0);
    expect(button.dataset.state).toBe('waiting');
    send(ROSTER('dead'));
    tick(0);
    expect(button.dataset.state).toBe('waiting');
    send(ROSTER('here'));
    tick(0);
    expect(button.dataset.state).toBe('ready');
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    tick(0);
    expect(hud.skills.element.hidden).toBe(true);
  });

  it('a teammate\'s use starts the cooldown here too and says who; the World\'s own word on it says nothing', () => {
    const { hud, calls, send, tick } = make();
    const button = hud.skills.element.querySelector<HTMLButtonElement>('button')!;
    send({ type: 'arenaState', ...LIVE });
    send({ type: 'arenaSkill', skill: 1, leftMs: 180_000, coolMs: 180_000, by: 'Ally' });
    tick(0);
    expect(button.dataset.state).toBe('cooling');
    expect(calls).toEqual(['system Ally used Scout: every enemy is on the map.']);
    send({ type: 'arenaSkill', skill: 1, leftMs: 0, coolMs: 180_000, by: '' });
    tick(0);
    expect(button.dataset.state).toBe('ready');
    expect(calls).toHaveLength(1);
    // the next match starts without the last one's cooldown
    send({ type: 'arenaSkill', skill: 1, leftMs: 180_000, coolMs: 180_000, by: '' });
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    send({ type: 'arenaState', ...LIVE });
    tick(0);
    expect(button.dataset.state).toBe('ready');
  });

  it('pings for the World\'s 3 seconds, and never past the match', () => {
    const { hud, send, tick } = make();
    send(PINGS); // out of a match: a late one
    expect(hud.pings).toEqual([]);
    send({ type: 'arenaState', ...LIVE });
    send(PINGS);
    expect(hud.pings).toEqual([{ playerId: 5, x: 600, z: 500 }]);
    tick(2_000);
    send({ type: 'arenaPings', leftMs: 1_000, enemies: [{ playerId: 5, x: 610, z: 500 }] });
    tick(999);
    expect(hud.pings).toEqual([{ playerId: 5, x: 610, z: 500 }]);
    tick(1);
    expect(hud.pings).toEqual([]);
    expect(hud.pings).toBe(hud.pings); // the same empty list, not a new one each frame
    send(PINGS);
    send({ type: 'arenaState', ...LIVE, phase: 'ended' });
    expect(hud.pings).toEqual([]);
  });
});

describe('Arena Points and the ladder shop (custom, owner 2026-12-23)', () => {
  const LADDER: ArenaLadder = {
    news: 'now', gain: { match: 0, firstWin: 0, tier: 0 }, item: 0, open: true, points: 120, weekPoints: 480, weekCap: 1500,
    weekMatches: 7, bonusMatches: 10, tierBonus: 60, firstWin: 80,
    offers: [{ item: 26970, num: 1, price: 150, limit: 1, bought: 0 }, { item: 2029, num: 3, price: 100, limit: 2, bought: 1 }],
  };
  /** The window open on its Shop tab (the last of four since 2026-12-26: Ranked, Lobbies, History, Shop). */
  function shop(ladder: Partial<ArenaLadder> = {}) {
    const made = make();
    const root = made.hud.window.window.element;
    made.hud.window.open();
    press(root, '.hud-tab-title[data-tab="3"]');
    made.send({ type: 'arenaLadder', ...LADDER, ...ladder });
    made.calls.length = 0;
    const offers = () => [...root.querySelectorAll<HTMLElement>('.arena-offer')];
    const buys = () => offers().map((o) => o.querySelector<HTMLButtonElement>('button[data-arena="buy"]')!);
    return { ...made, root, offers, buys };
  }

  it('the Shop tab: the points, and each offer\'s picture, name, price and what is left this week', () => {
    const { root, offers } = shop();
    expect(root.querySelector('.arena-page[data-page="0"]')!.hasAttribute('hidden')).toBe(true);
    expect(text(root.querySelector('.arena-points')!)).toBe('120 Arena Points');
    expect(offers().map((o) => o.querySelector('img')!.getAttribute('src'))).toEqual(['/assets/obsidian.png', '/assets/diamond.png']);
    expect(offers().map((o) => [...o.querySelectorAll('.arena-offer-name, .arena-offer-price, .arena-offer-left')].map(text))).toEqual([
      ['Obsidian Stone', '150 points', '1 left'], ['Diamond', '100 points', '1 left'],
    ]);
    expect(offers().map((o) => text(o.querySelector('.arena-offer-count')!))).toEqual(['', '3']);
    expect([...root.querySelectorAll('.hud-tab-title')].map(text)).toEqual(['Ranked', 'Lobbies', 'History', 'Shop']);
    press(root, '.hud-tab-title[data-tab="0"]');
    expect(root.querySelector('.arena-page[data-page="3"]')!.hasAttribute('hidden')).toBe(true);
  });

  it('Buy asks first, with the price and that it is soul-linked, and only Buy again sends it at the price shown', () => {
    const { hud, calls, buys, root } = shop({ points: 400 });
    buys()[0]!.click();
    expect(hud.prompt.kind).toBe('buy');
    const box = hud.prompt.window.element;
    expect(text(box)).toContain('Buy Obsidian Stone for 150 Arena Points?');
    // owner 2026-12-25: no stone soul-links the gear it is used on, so the question does not say so
    expect(text(box)).toContain('It is soul-linked.');
    expect(text(box)).not.toMatch(/gear/i);
    expect(text(root.querySelector('.arena-shop-note')!)).toBe('All soul-linked: they cannot be traded or sold.');
    // no time runs: no empty box where the seconds stand
    expect(box.querySelector<HTMLElement>('[data-control="WIDC_TEXT2"]')!.hidden).toBe(true);
    press(box, '[data-arena="no"]');
    expect(calls).toEqual([]);
    buys()[1]!.click();
    expect(text(box)).toContain('Buy Diamond x3 for 100 Arena Points?');
    press(box, '[data-arena="yes"]');
    expect(calls).toEqual(['buy 2029 100']);
  });

  it('no Buy without the points, with the week\'s share bought, or in a match', () => {
    const { send, buys, offers } = shop();
    expect(buys().map((b) => b.disabled)).toEqual([true, false]);
    send({ type: 'arenaLadder', ...LADDER, points: 900, offers: LADDER.offers.map((o) => ({ ...o, bought: o.limit })) });
    expect(buys().map((b) => b.disabled)).toEqual([true, true]);
    expect(offers().map((o) => text(o.querySelector('.arena-offer-left')!))).toEqual(['Back Monday', 'Back Monday']);
    send({ type: 'arenaLadder', ...LADDER, points: 900 });
    expect(buys().map((b) => b.disabled)).toEqual([false, false]);
    send({ type: 'arenaState', ...LIVE });
    expect(buys().map((b) => b.disabled)).toEqual([true, true]);
  });

  it('a Buy question never takes the place of the match\'s own popup', () => {
    const { hud, send, buys } = shop({ points: 900 });
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    buys()[0]!.click();
    expect(hud.prompt.kind).toBe('accept');
    expect(hud.prompt.window.element.querySelector<HTMLElement>('[data-control="WIDC_TEXT2"]')!.hidden).toBe(false);
  });

  it('owner 2026-12-25: a match state that closes the match\'s popups leaves the Buy question open', () => {
    const { hud, calls, send, buys } = shop({ points: 900 });
    buys()[0]!.click();
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    expect([hud.prompt.isOpen, hud.prompt.kind]).toEqual([true, 'buy']);
    press(hud.prompt.window.element, '[data-arena="yes"]');
    expect(calls).toEqual(['buy 26970 150']);
  });

  it('shut, or not told yet: a word instead of the offers', () => {
    const { hud, root, offers, send } = shop({ open: false, offers: [] });
    expect(offers()).toEqual([]);
    expect(text(root.querySelector('.arena-shop-word')!)).toBe('The Arena shop is closed right now.');
    send({ type: 'arenaLadder', ...LADDER });
    expect(offers()).toHaveLength(2);
    hud.window.close();
  });

  it('switched off (owner 2026-12-25): nothing to buy, the points and the week still show, and it opens again with offers', () => {
    const { hud, root, offers, buys, send } = shop({ offers: [] });
    expect(offers()).toEqual([]);
    expect(buys()).toEqual([]);
    expect(text(root.querySelector('.arena-points')!)).toBe('120 Arena Points');
    expect(text(root.querySelector('.arena-shop-off')!)).toBe('The Arena shop is closed for now. Your Arena Points are kept.');
    expect([...root.querySelectorAll('.hud-arena-shop > p')].map(text)).toContain('This week: 480 of 1,500');
    send({ type: 'arenaLadder', ...LADDER });
    expect(offers()).toHaveLength(2);
    expect(root.querySelector('.arena-shop-off')).toBeNull();
    hud.window.close();
  });

  it('an item\'s picture shows its tooltip as the soul-linked item it is; the close takes it away', () => {
    const { hud, calls, offers } = shop();
    const picture = offers()[1]!.querySelector<HTMLElement>('.arena-offer-icon')!;
    const point = (type: string) => {
      const event = new Event(type) as Event & { pointerType?: string };
      event.pointerType = 'mouse';
      picture.dispatchEvent(event);
    };
    point('pointerenter');
    point('pointerleave');
    picture.click(); // a finger's tap
    hud.window.close();
    expect(calls).toEqual(['show 2029 x3 2 true', 'hide', 'show 2029 x3 2 true', 'hide']);
  });

  it('a match\'s points and a purchase are said in the chat; the numbers alone are not', () => {
    const { calls, send, root } = shop();
    send({ type: 'arenaLadder', ...LADDER, news: 'paid', gain: { match: 30, firstWin: 80, tier: 0 }, points: 230 });
    send({ type: 'arenaLadder', ...LADDER, news: 'bought', item: 2029, points: 130 });
    send({ type: 'arenaLadder', ...LADDER, points: 130 });
    expect(calls).toEqual(['system +110 Arena Points: match 30, first win today 80.', 'system You bought Diamond x3.']);
    expect(text(root.querySelector('.arena-points')!)).toBe('130 Arena Points');
  });

  it('the badge by the rank has its tier\'s colour', () => {
    const { send, root } = shop();
    send({ type: 'arenaQueue', state: 'out', seconds: 0, rank: 720, wins: 40, losses: 30 });
    expect(root.querySelector<HTMLElement>('.arena-tier')!.dataset.tier).toBe('gold');
    expect(isArena6v6Message({ type: 'arenaLadder' })).toBe(true);
  });
});

describe('the team window and the open mic in a match (custom, owner 2026-12-23)', () => {
  const ROSTER: ArenaMessage = { type: 'arenaRoster', members: [
    { playerId: 1, status: 'here', hp: 50, hpMax: 100, kills: 2, deaths: 1, name: 'Webby' },
    { playerId: 2, status: 'here', hp: 100, hpMax: 100, kills: 0, deaths: 0, name: 'Ally' },
  ] };

  it('stands under the windows from the first team list to the end of the match', () => {
    const { hud, send } = make();
    expect(hud.boardElements).toContain(hud.team.element);
    send(ROSTER); // out of a match: a late one
    expect(hud.team.shown).toBe(false);
    send({ type: 'arenaState', ...LIVE, myTeam: 1 });
    send(ROSTER);
    expect(hud.team.shown).toBe(true);
    expect(text(hud.team.element)).toContain('Team B');
    expect(text(hud.team.element)).toContain('Ally');
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    expect(hud.team.shown).toBe(false);
  });

  it.each([
    ['the match ends', { type: 'arenaState', ...LIVE, phase: 'none' }],
    ['the way home', { type: 'arenaMoving', kind: 'home', channel: 1 }],
  ] as Array<[string, ArenaMessage]>)('the open mic goes to the World while in the match and is let go: %s', async (_, end) => {
    const { hud, calls, send, speak } = make();
    send({ type: 'arenaState', ...LIVE });
    send(ROSTER);
    press(hud.team.element, '.arena-team-mic');
    await Promise.resolve();
    speak();
    expect(calls).toContain('voice 483');
    send(end);
    expect(calls).toContain('mic let go');
    const before = calls.filter((c) => c.startsWith('voice')).length;
    speak();
    expect(calls.filter((c) => c.startsWith('voice')).length).toBe(before);
    expect(hud.voice.mic).toBe('off');
  });

  it('leaving the game lets the mic go', async () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaState', ...LIVE });
    send(ROSTER);
    press(hud.team.element, '.arena-team-mic');
    await Promise.resolve();
    hud.dispose();
    expect(calls).toContain('mic let go');
    expect(hud.team.element.isConnected).toBe(false);
  });
});

describe('the revive window and a match (custom, owner 2026-12-22)', () => {
  const revive = (inMatch: () => boolean) => {
    const sent: string[] = [];
    const window = new ReviveWindow(art, new Map(), () => void sent.push('lodestar'));
    window.matchRespawns = inMatch;
    document.body.append(window.element);
    return { window, sent };
  };

  it('a death in a match opens no window, nor does Escape: the match brings the player back', () => {
    let inMatch = true;
    const { window, sent } = revive(() => inMatch);
    window.play([{ kind: 'died' }]);
    window.open();
    expect(window.isOpen).toBe(false);
    expect(sent).toEqual([]);
    inMatch = false;
    window.play([{ kind: 'died' }]);
    expect(window.isOpen).toBe(true);
    window.dispose();
  });

  it('any own revival closes an open one, and a death after it opens it again', () => {
    const { window, sent } = revive(() => false);
    window.play([{ kind: 'died' }]);
    window.play([{ kind: 'revived' }]);
    expect(window.isOpen).toBe(false);
    window.play([{ kind: 'revived' }, { kind: 'died' }]);
    expect(window.isOpen).toBe(true);
    window.play([{ kind: 'died' }, { kind: 'revived' }]);
    expect(window.isOpen).toBe(false);
    expect(sent).toEqual([]);
    window.dispose();
  });
});

describe('Arena6v6Hud (custom, owner 2026-12-17)', () => {
  it('the scoreboard: both sides, the clock counting from the state, my side marked', () => {
    const { hud, send, tick } = make();
    expect(hud.board.hidden).toBe(true);
    send({ type: 'arenaState', ...LIVE });
    tick(0);
    expect(hud.board.hidden).toBe(false);
    const side = (n: number) => {
      const e = hud.board.querySelector(`.hud-arena-side[data-side="${n}"]`)!;
      const bar = e.querySelector<HTMLElement>('.arena-side-race i')!;
      return [e.classList.contains('is-own'), text(e.querySelector('.arena-side-name')!), text(e.querySelector('.arena-side-kills')!), bar.style.width];
    };
    expect(side(0)).toEqual([true, 'TEAM A', '3', '10%']);
    expect(side(1)).toEqual([false, 'TEAM B', '2', '7%']);
    expect(text(hud.board)).toContain('04:32');
    send({ type: 'arenaState', ...LIVE, myTeam: 1 });
    expect([side(0)[0], side(1)[0]]).toEqual([false, true]);
    tick(3_000);
    expect(text(hud.board)).toContain('04:35');
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    tick(0);
    expect(hud.board.hidden).toBe(true);
  });

  it('a line stands under the scores only while it has something to say: the preparation, no kill yet', () => {
    const { hud, send } = make();
    const sub = hud.board.querySelector<HTMLElement>('.hud-arena-sub')!;
    send({ type: 'arenaState', ...LIVE, phase: 'prep' });
    expect([sub.hidden, text(sub)]).toEqual([false, 'Preparing · you are Team A\nFirst to 30 kills · limit 15:00']);
    send({ type: 'arenaState', ...LIVE });
    expect(sub.hidden).toBe(true);
    send({ type: 'arenaState', ...LIVE, score: [0, 0], sinceLiveMs: 94_000 });
    expect([sub.hidden, text(sub)]).toEqual([false, 'No kills yet: forfeit vote at 2:00']);
  });

  it('the padlock stands by the clock in a match, and with the word LOCKED alone before one', () => {
    const { hud, send } = make();
    const shown = () => ['.hud-arena-side', '.hud-arena-clock', '.hud-arena-lock', '.hud-arena-lock span']
      .map((e) => !hud.board.querySelector<HTMLElement>(`.hud-arena-plate ${e}`)!.hidden);
    send({ type: 'arenaLock', locked: true });
    expect(shown()).toEqual([false, false, true, true]);
    send({ type: 'arenaState', ...LIVE });
    expect(shown()).toEqual([true, true, true, false]);
    send({ type: 'arenaLock', locked: false });
    expect(shown()).toEqual([true, true, false, false]);
  });

  it('a kill pops +1 on the scoring side', () => {
    const { hud, send } = make();
    send({ type: 'arenaState', ...LIVE });
    send({ type: 'arenaState', ...LIVE, score: [3, 3] });
    const pop = hud.board.querySelector<HTMLElement>('.hud-arena-pop')!;
    expect(pop.textContent).toBe('+1');
    expect(pop.dataset.side).toBe('1');
  });

  it('the lock badge shows from Accept, with or without a match', () => {
    const { hud, send } = make();
    send({ type: 'arenaLock', locked: true });
    expect(hud.board.hidden).toBe(false);
    const lock = hud.board.querySelector<HTMLElement>('.hud-arena-lock')!;
    expect(lock.hidden).toBe(false);
    expect(text(lock)).toContain('LOCKED');
    expect(hud.locked).toBe(true);
    send({ type: 'arenaLock', locked: false });
    expect(hud.board.hidden).toBe(true);
    expect(hud.locked).toBe(false);
  });

  it('the accept popup answers the World; the World closes it with kind close', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect(hud.prompt.kind).toBe('accept');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    expect(calls).toEqual(['accept true']);
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    expect(hud.prompt.isOpen).toBe(false);
    expect(calls).toEqual(['accept true']);
  });

  it('the forfeit vote and the Return / Leave box', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaVote', seconds: 15 });
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    press(hud.prompt.window.element, '[data-arena="no"]');
    expect(calls).toEqual(['vote true', 'leave']);
  });

  it('owner 2026-12-26: in a lobby the popups speak of an unranked match: no loss, no queue bar', () => {
    const { hud, send } = make();
    const words = () => hud.prompt.window.element.textContent ?? '';
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    expect(words()).toContain('counts as a loss'); // ranked, as before
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    send({
      type: 'arenaLobby', lobbyId: 7, reason: 'none', name: 'Fun', locked: false, hostId: 1, status: 'playing',
      members: [{ playerId: 1, name: 'Me', team: 0, level: 100, job: 1 }],
    } as ArenaMessage);
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    expect(words()).toContain('unranked');
    expect(words()).not.toContain('loss');
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    send({ type: 'arenaVote', seconds: 15 });
    expect(words()).toContain('More than half');
    expect(words()).not.toContain('7 of 12');
    send({ type: 'arenaPrompt', kind: 'close', seconds: 0 });
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect(words()).toContain('lobby');
  });

  it('the queue: the window line, the preload once per search', () => {
    const { hud, calls, send, tick } = make();
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 120, wins: 14, losses: 9 });
    hud.window.open();
    tick(4_000);
    expect(text(hud.window.window.element)).toContain('Bronze · rank 120 (280 to Silver)');
    expect(text(hud.window.window.element)).toContain('Wins 14');
    expect(text(hud.window.window.element)).toContain('Queue: searching... 0:04');
    send({ type: 'arenaQueue', state: 'searching', seconds: 4, rank: 120, wins: 14, losses: 9 });
    expect(calls.filter((c) => c === 'preload')).toHaveLength(1);
    send({ type: 'arenaQueue', state: 'out', seconds: 0, rank: 120, wins: 14, losses: 9 });
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 120, wins: 14, losses: 9 });
    expect(calls.filter((c) => c === 'preload')).toHaveLength(2);
  });

  it('the window: Join Queue, Leave the queue, and Leave Match asks first', () => {
    const { hud, calls, send } = make();
    hud.window.open();
    press(hud.window.window.element, '[data-arena="join"]');
    send({ type: 'arenaQueue', state: 'searching', seconds: 0, rank: 0, wins: 0, losses: 0 });
    press(hud.window.window.element, '[data-arena="leave"]');
    expect(calls).toEqual(['rank', 'join', 'preload', 'leave']);
    send({ type: 'arenaState', ...LIVE });
    hud.window.open();
    press(hud.window.window.element, '[data-arena="leave"]');
    expect(hud.prompt.kind).toBe('leave');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    expect(calls).toEqual(['rank', 'join', 'preload', 'leave', 'rank', 'leave']);
  });

  it('name colours: my team green, the other red, nobody outside a match', () => {
    const { hud, send } = make();
    send({ type: 'arenaTeams', teams: [{ playerId: 7, team: 0 }, { playerId: 8, team: 1 }] });
    send({ type: 'arenaState', ...LIVE, myTeam: 1 });
    expect(hud.nameColor(7)).toBe(ARENA_RED);
    expect(hud.nameColor(8)).toBe(ARENA_GREEN);
    expect(hud.nameColor(9)).toBeNull();
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    expect(hud.nameColor(8)).toBeNull();
  });

  it('the speed cap holds from the loading to the end', () => {
    const { hud, send } = make();
    expect(hud.speedCapPct).toBeNull();
    for (const phase of ['loading', 'prep', 'live'] as const) {
      send({ type: 'arenaState', ...LIVE, phase });
      expect(hud.speedCapPct).toBe(100);
    }
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    expect(hud.speedCapPct).toBeNull();
  });

  it('the window gets out of the way: closed by a match found and by the match start, not while in it', () => {
    const { hud, send } = make();
    hud.window.open();
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    expect(hud.window.isOpen).toBe(false);
    hud.window.open();
    send({ type: 'arenaState', ...LIVE, phase: 'loading' });
    expect(hud.window.isOpen).toBe(false);
    hud.window.open();
    send({ type: 'arenaState', ...LIVE });
    expect(hud.window.isOpen).toBe(true);
  });

  it("takes Arena 6v6's snapshots, not the Guild Siege's arenaEnter / arenaExit", () => {
    expect(isArena6v6Message({ type: 'arenaState' })).toBe(true);
    expect(isArena6v6Message({ type: 'arenaTeams' })).toBe(true);
    expect(isArena6v6Message({ type: 'arenaEnter' })).toBe(false);
    expect(isArena6v6Message({ type: 'arenaExit' })).toBe(false);
  });

  it('a Leave Match answered Yes shows the loss, and again on the way to the own channel', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaState', ...LIVE });
    hud.window.open();
    press(hud.window.window.element, '[data-arena="leave"]');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaResult', end: 'none', winner: -1, delta: -20, newRank: 0, kind: 'ranked' });
    send({ type: 'arenaMoving', kind: 'home', channel: 1 });
    const line = 'You left the match: Rank -20 (now 0)';
    expect(calls).toEqual(['rank', 'leave', `system ${line}`, `move home 1 (${line})`]);
  });

  it('a Leave the match ended before is the ordinary result, not a leaver\'s', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaState', ...LIVE });
    hud.window.open();
    press(hud.window.window.element, '[data-arena="leave"]');
    press(hud.prompt.window.element, '[data-arena="yes"]');
    send({ type: 'arenaResult', end: 'win', winner: 0, delta: 18, newRank: 138, kind: 'ranked' });
    expect(calls).toEqual(['rank', 'leave', 'system Victory! Rank +18 (now 138, Bronze)']);
  });

  it('opening the window asks the World for the rank, once an opening', () => {
    const { hud, calls, send } = make();
    hud.window.open();
    hud.window.open();
    expect(calls).toEqual(['rank']);
    send({ type: 'arenaQueue', state: 'out', seconds: 0, rank: 120, wins: 14, losses: 9 });
    expect(text(hud.window.window.element)).toContain('Bronze · rank 120 (280 to Silver)');
    hud.window.close();
    hud.window.toggle();
    expect(calls).toEqual(['rank', 'rank']);
  });

  it('Join Queue comes back when the bar for leaving is over', () => {
    const { hud, send, tick } = make();
    send({ type: 'arenaQueue', state: 'barred', seconds: 300, rank: 100, wins: 0, losses: 1 });
    hud.window.open();
    const join = hud.window.window.element.querySelector<HTMLButtonElement>('[data-arena="join"]')!;
    tick(299_000);
    expect(join.disabled).toBe(true);
    tick(1_000);
    expect(join.disabled).toBe(false);
    expect(text(hud.window.window.element)).toContain('Queue: not in the queue');
  });

  it('an enemy to attack: the other team, while the match is live', () => {
    const { hud, send } = make();
    send({ type: 'arenaTeams', teams: [{ playerId: 7, team: 0 }, { playerId: 8, team: 1 }] });
    expect(hud.isEnemy(8)).toBe(false); // no match
    send({ type: 'arenaState', ...LIVE, phase: 'prep' });
    expect(hud.isEnemy(8)).toBe(false);
    send({ type: 'arenaState', ...LIVE });
    expect([hud.isEnemy(8), hud.isEnemy(7), hud.isEnemy(9)]).toEqual([true, false, false]);
    send({ type: 'arenaState', ...LIVE, myTeam: 1 });
    expect([hud.isEnemy(8), hud.isEnemy(7)]).toEqual([false, true]);
    send({ type: 'arenaState', ...LIVE, phase: 'ended' });
    expect(hud.isEnemy(7)).toBe(false);
  });

  it('the own death in a match says when the player is back; nothing out of one', () => {
    const { hud, calls, send } = make();
    hud.ownDeath();
    expect(calls).toEqual([]);
    send({ type: 'arenaState', ...LIVE });
    hud.ownDeath();
    expect(calls).toEqual(['system You died: back in your base in 5 seconds.']);
    expect(hud.result.hidden).toBe(false);
  });

  it('match chat, the result, and the channel move go to the host', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaState', ...LIVE });
    send({ type: 'arenaChat', all: true, sameTeam: false, name: 'Foe', text: 'gg' });
    send({ type: 'arenaChat', all: false, sameTeam: true, name: 'Ally', text: 'push' });
    send({ type: 'arenaResult', end: 'win', winner: 0, delta: 18, newRank: 138, kind: 'ranked' });
    send({ type: 'arenaMoving', kind: 'home', channel: 1 });
    expect(calls).toEqual(['chat [All] Foe: gg', 'chat [Team] Ally: push', 'system Victory! Rank +18 (now 138, Bronze)', 'move home 1']);
    expect(hud.result.hidden).toBe(false);
    expect(text(hud.result)).toContain('Victory!');
  });

  it.each(['ended', 'none'] as const)('owner 2026-12-25: the match\'s own popups go with it (%s), unanswered, and a late press sends nothing', (phase) => {
    const openers: Array<(m: ReturnType<typeof make>) => void> = [
      (m) => m.send({ type: 'arenaVote', seconds: 15 }),
      (m) => m.send({ type: 'arenaPrompt', kind: 'return', seconds: 0 }),
      (m) => { m.hud.window.open(); press(m.hud.window.window.element, '[data-arena="leave"]'); },
    ];
    for (const open of openers) {
      const m = make();
      m.send({ type: 'arenaState', ...LIVE });
      open(m);
      expect(m.hud.prompt.isOpen).toBe(true);
      m.calls.length = 0;
      m.send({ type: 'arenaState', ...LIVE, phase });
      expect([m.hud.prompt.isOpen, m.hud.prompt.kind]).toEqual([false, null]);
      press(m.hud.prompt.window.element, '[data-arena="no"]'); // the Return / Leave box's Leave
      press(m.hud.prompt.window.element, '[data-arena="yes"]');
      expect(m.calls).toEqual([]);
    }
  });

  it('owner 2026-12-25: the accept popup is not the match\'s: a state out of a match, or an ended one, leaves it open', () => {
    const { hud, calls, send } = make();
    send({ type: 'arenaPrompt', kind: 'accept', seconds: 15 });
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    send({ type: 'arenaState', ...LIVE, phase: 'ended' });
    expect([hud.prompt.isOpen, hud.prompt.kind]).toEqual([true, 'accept']);
    expect(calls).toEqual([]);
  });

  it('owner 2026-12-25: the base swap is said once, when it happens; not when the first state has it already', () => {
    const { calls, send } = make();
    send({ type: 'arenaState', ...LIVE, swapped: true }); // a reconnect's first state
    send({ type: 'arenaState', ...LIVE, score: [4, 2], swapped: true });
    expect(calls).toEqual([]);
    send({ type: 'arenaState', ...LIVE, phase: 'none' });
    send({ type: 'arenaState', ...LIVE, score: [14, 9] });
    send({ type: 'arenaState', ...LIVE, score: [15, 9], swapped: true });
    send({ type: 'arenaState', ...LIVE, score: [16, 9], swapped: true });
    expect(calls).toEqual(['system The bases have swapped. You now respawn in the other base.']);
  });

  it('owner 2026-12-25: a popup opened before the HUD has a size is centred by the first frame that has one', () => {
    const { hud, send, tick } = make();
    send({ type: 'arenaState', ...LIVE });
    send({ type: 'arenaPrompt', kind: 'return', seconds: 0 });
    tick(0); // jsdom lays nothing out: no width yet
    Object.defineProperty(document.body, 'clientWidth', { configurable: true, value: 1280 });
    try {
      tick(0);
      expect(hud.prompt.window.element.style.left).toBe('496px');
    } finally {
      Reflect.deleteProperty(document.body, 'clientWidth');
    }
  });
});
