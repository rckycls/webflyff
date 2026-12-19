// @vitest-environment jsdom
// custom (owner 2026-12-19): the Cases window (cases/casesWindow.ts): what it asks, shows and refuses, and its reel.

import { afterEach, describe, expect, it } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import { CaseResult } from '@flyffweb/protocol';
import type { CaseDetail, CasePacket, CasePrize } from '@flyffweb/protocol';
import { CasesWindow, percent } from '../src/world/cases/casesWindow';
import { REEL_AT, REEL_LENGTH, REEL_MS, reelStrip } from '../src/world/cases/reel';
import { itemProp, newVagrant } from './helpers/ownState';

const PERIN = 26456;
const PROPS = new Map<number, WebItemProp>([
  [10211, itemProp({ id: 10211, name: 'Re-Stat', icon: 'items/restat.png' })],
  [20344, itemProp({ id: 20344, name: 'Golden Bike', icon: 'items/bike.png' })],
  [20283, itemProp({ id: 20283, name: 'Gacha Box', icon: 'items/box.png' })],
  [20212, itemProp({ id: 20212, name: "Defender's Ring", icon: 'items/ring.png' })],
]);
const WON: CasePrize = { item: 20344, num: 1, tier: 4 };
const detail = (change: Partial<CaseDetail> = {}): CaseDetail => ({
  id: 'starter', name: 'Starter Case', picture: 20283, price: 1, weights: [2500, 2500, 3000, 1400, 600],
  prizes: [WON, { item: 10211, num: 3, tier: 0 }], ...change,
});
const LIST = { type: 'caseList' as const, cases: [
  { id: 'starter', name: 'Starter Case', picture: 20283, price: 1 }, { id: 'two', name: 'Second', picture: 20283, price: 3 },
] };
const state = (result: number, d: CaseDetail | null = detail(), won: CasePrize | null = null, id = 'starter') =>
  ({ type: 'caseState' as const, result, id, detail: d, won });

afterEach(() => {
  document.body.replaceChildren();
  document.defaultView!.localStorage.clear();
});

function rig(perins = 5) {
  const own = newVagrant();
  if (perins > 0) own.inventory!.set(100, { objectId: 100, itemId: PERIN, count: perins });
  const sent: CasePacket[] = [], said: string[] = [], tones: Array<string | undefined> = [];
  let now = 1000;
  const layer = document.createElement('div');
  document.body.append(layer);
  const window = new CasesWindow({
    own: () => own, props: PROPS, send: (packet) => void sent.push(packet), say: (text, tone) => { said.push(text); tones.push(tone); },
    tooltip: () => {}, card: () => {}, mobile: () => false, now: () => now, rnd: () => 0.5,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  });
  const all = (selector: string): HTMLElement[] => [...layer.querySelectorAll<HTMLElement>(selector)];
  const button = (name: string): HTMLButtonElement => all(`[data-cases="${name}"]`)[0] as HTMLButtonElement;
  /** Opens the window and shows the first case. */
  const shown = (d: CaseDetail = detail()): void => {
    window.toggle();
    window.onMessage(LIST);
    window.onMessage(state(CaseResult.VIEW, d));
    sent.length = 0;
  };
  return { own, window, sent, said, tones, all, button, shown, pass: (ms: number) => { now += ms; window.frame(); } };
}

describe('the Cases window', () => {
  it('opening asks for the list, and the list for the first case', () => {
    const r = rig();
    r.window.toggle();
    expect(r.window.isOpen).toBe(true);
    expect(r.sent).toEqual([{ type: 'caseAsk' }]);
    r.window.onMessage(LIST);
    expect(r.sent[1]).toEqual({ type: 'caseView', id: 'starter' });
    expect(r.all('.cases-tab').map((t) => t.textContent)).toEqual(['Starter Case1 Perin', 'Second3 Perin']);
    r.button('case-two').click();
    expect(r.sent[2]).toEqual({ type: 'caseView', id: 'two' });
    r.window.toggle();
    expect(r.window.isOpen).toBe(false);
  });

  it('shows the chances, the prizes from Common up, and the Perins held', () => {
    const r = rig(5);
    r.shown();
    expect(r.all('.cases-odds [data-tier]').map((e) => e.textContent)).toEqual(
      ['Common 25%', 'Uncommon 25%', 'Rare 30%', 'Mythical 14%', 'Legendary 6%']);
    expect(r.all('.cases-prize').map((e) => e.dataset.tier)).toEqual(['0', '4']);
    expect(r.all('.cases-held')[0]!.textContent).toContain('5');
    expect(r.button('open').textContent).toBe('Open (1 Perin)');
    expect([percent(10000), percent(50), percent(1234), percent(0)]).toEqual(['100%', '0.5%', '12.34%', '0%']);
  });

  it('an upgraded prize: its levels in the list, the one drawn in the chat and the stage', () => {
    const r = rig();
    r.shown(detail({ prizes: [{ item: 20212, num: 1, tier: 1, up: 6, upMax: 12 }, { item: 10211, num: 1, tier: 0 }, { item: 20344, num: 1, tier: 4, up: 8, upMax: 8 }] }));
    expect(r.all('.cases-prize').map((e) => e.querySelector('.cases-up')?.textContent ?? '')).toEqual(['', '+6-12', '+8']);
    r.button('skip-animation').click();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail(), { item: 20212, num: 1, tier: 1, up: 9 }));
    expect(r.said).toEqual(["You got Defender's Ring +9 (Uncommon)."]);
    expect(r.all('.cases-stage')[0]!.textContent).toBe("Defender's Ring +9");
  });

  it('Open asks once until it is answered', () => {
    const r = rig();
    r.shown();
    r.button('open').click();
    r.button('open').click();
    expect(r.sent).toEqual([{ type: 'caseOpen', id: 'starter', price: 1 }]);
    expect(r.button('open').disabled).toBe(true);
  });

  it('Open is off with fewer Perins than the price', () => {
    const r = rig(2);
    r.shown(detail({ price: 3 }));
    expect(r.button('open').disabled).toBe(true);
  });

  it('the prize is told when the reel stops, not before', () => {
    const r = rig();
    r.shown();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail({ weights: [6000, 2500, 1000, 400, 100] }), WON));
    expect(r.all('.cases-reel')).toHaveLength(1);
    expect(r.said).toEqual([]);
    expect(r.button('open').disabled).toBe(true);
    // the old chances stay while it spins: the new ones would tell the tier
    expect(r.all('.cases-odds [data-tier="4"]')[0]!.textContent).toBe('Legendary 6%');
    r.pass(REEL_MS);
    expect(r.said).toEqual(['You got Golden Bike (Legendary).']);
    expect(r.all('.cases-odds [data-tier="4"]')[0]!.textContent).toBe('Legendary 1%');
    // and the stage shows what was won
    expect([r.all('.cases-stage')[0]!.textContent, r.all('.cases-stage')[0]!.dataset.tier]).toEqual(['Golden Bike', '4']);
    r.pass(1100); // a second after the prize
    expect(r.button('open').disabled).toBe(false);
    r.pass(REEL_MS);
    expect(r.said).toHaveLength(1);
  });

  it('a Mythical or Legendary win is highlighted in the winner\'s own message', () => {
    const r = rig();
    r.shown();
    r.button('skip-animation').click();
    for (const tier of [2, 3, 4]) {
      r.button('open').click();
      r.window.onMessage(state(CaseResult.OPENED, detail(), { item: 10211, num: 1, tier }));
      r.pass(2000);
    }
    expect(r.said).toHaveLength(3);
    expect(r.tones).toEqual([undefined, 'mythical', 'legendary']);
  });

  it('spam: nothing more is asked within a second of a prize, so the World never has to refuse', () => {
    const r = rig();
    r.shown();
    r.button('skip-animation').click();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail(), { item: 10211, num: 1, tier: 0 }));
    r.button('open').click();
    r.pass(900);
    r.button('open').click();
    expect(r.sent.filter((packet) => packet.type === 'caseOpen')).toHaveLength(1);
    expect(r.button('open').disabled).toBe(true);
    r.pass(300);
    r.button('open').click();
    expect(r.sent.filter((packet) => packet.type === 'caseOpen')).toHaveLength(2);
  });

  it('spam: Skip does not take the place of Open, so a second click leaves the reel running', () => {
    const r = rig();
    r.shown();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail(), { item: 10211, num: 1, tier: 0 }));
    const row = [...r.all('.cases-bottom')[0]!.querySelectorAll<HTMLElement>('[data-cases]')].map((e) => e.dataset.cases);
    expect(row).toEqual(['skip-animation', 'skip', 'open']);
  });

  it('with Skip animation ticked, the prize is shown and told at once', () => {
    const r = rig();
    r.shown();
    expect(r.button('skip-animation').getAttribute('aria-checked')).toBe('false');
    r.button('skip-animation').click();
    expect(r.button('skip-animation').getAttribute('aria-checked')).toBe('true');
    expect(r.sent).toEqual([]);
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail({ weights: [6000, 2500, 1000, 400, 100] }), { item: 10211, num: 3, tier: 0 }));
    expect(r.all('.cases-reel')).toHaveLength(0);
    expect(r.said).toEqual(['You got Re-Stat x3 (Common).']);
    expect(r.all('.cases-stage')[0]!.textContent).toBe('Re-Stat x3');
    expect(r.all('.cases-odds [data-tier="4"]')[0]!.textContent).toBe('Legendary 1%');
    r.pass(1100); // a second after the prize
    expect(r.button('open').disabled).toBe(false);
    // another case: its own picture again, not the last prize
    r.button('case-two').click();
    r.window.onMessage(state(CaseResult.VIEW, detail({ id: 'two', name: 'Second' }), null, 'two'));
    expect(r.all('.cases-stage')[0]!.textContent).toBe('Second');
  });

  it('the tick is kept for the next time', () => {
    const r = rig();
    r.shown();
    r.button('skip-animation').click();
    document.body.replaceChildren();
    const s = rig();
    s.shown();
    expect(s.button('skip-animation').getAttribute('aria-checked')).toBe('true');
    s.button('skip-animation').click();
    document.body.replaceChildren();
    const t = rig();
    t.shown();
    expect(t.button('skip-animation').getAttribute('aria-checked')).toBe('false');
  });

  it('Skip stops the reel at once', () => {
    const r = rig();
    r.shown();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail(), { item: 10211, num: 3, tier: 0 }));
    r.button('skip').click();
    expect(r.said).toEqual(['You got Re-Stat x3 (Common).']);
    r.pass(1100); // a second after the prize
    expect(r.button('open').disabled).toBe(false);
  });

  it('closed while it spins: told once, and no reel on coming back', () => {
    const r = rig();
    r.shown();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.OPENED, detail(), WON));
    r.window.close();
    expect(r.said).toHaveLength(1);
    r.window.toggle();
    r.window.onMessage(LIST);
    r.window.onMessage(state(CaseResult.VIEW));
    expect(r.all('.cases-reel')).toHaveLength(0);
    expect(r.said).toHaveLength(1);
    r.pass(1100); // a second after the prize
    expect(r.button('open').disabled).toBe(false);
  });

  it('a case that is gone brings the list again; a new price is shown', () => {
    const r = rig();
    r.shown();
    r.button('open').click();
    r.window.onMessage(state(CaseResult.GONE, null));
    expect(r.said).toEqual(['That case is not available any more.']);
    expect(r.sent.at(-1)).toEqual({ type: 'caseAsk' });

    const s = rig();
    s.shown();
    s.button('open').click();
    s.window.onMessage(state(CaseResult.PRICE, detail({ price: 2 })));
    expect(s.said).toEqual(['The price of this case changed.']);
    expect(s.button('open').textContent).toBe('Open (2 Perin)');
    expect(s.button('open').disabled).toBe(false);
  });

  it('every other refusal says why and lets Open be pressed again', () => {
    const lines: Array<[number, string]> = [
      [CaseResult.NO_PERIN, 'You do not have enough Perins.'],
      [CaseResult.BAG_FULL, 'You need an empty bag slot.'],
      [CaseResult.BUSY, 'You cannot open a case now.'],
      [CaseResult.LOADING, 'Still loading. Try again in a moment.'],
      [CaseResult.ERROR, 'Cases cannot be loaded right now.'],
      [CaseResult.WAIT, 'Not so fast.'],
    ];
    for (const [result, line] of lines) {
      const r = rig();
      r.shown();
      r.button('open').click();
      r.window.onMessage(state(result, result === CaseResult.LOADING || result === CaseResult.ERROR ? null : detail()));
      expect(r.said).toEqual([line]);
      expect(r.button('open').disabled).toBe(false);
    }
  });

  it('loading a case it was not asked to open says nothing', () => {
    const r = rig();
    r.window.toggle();
    r.window.onMessage(LIST);
    r.window.onMessage(state(CaseResult.LOADING, null));
    expect(r.said).toEqual([]);
    expect(r.all('.cases-note')[0]!.textContent).toBe('Loading...');
  });

  it('no cases', () => {
    const r = rig();
    r.window.toggle();
    r.window.onMessage({ type: 'caseList', cases: [] });
    expect(r.all('.cases-note')[0]!.textContent).toBe('There are no cases right now.');
  });
});

describe('the reel', () => {
  it('ends on the prize, and holds only the case\'s prizes', () => {
    let i = 0;
    const strip = reelStrip(detail(), WON, () => ((i += 7) % 10) / 10);
    expect(strip).toHaveLength(REEL_LENGTH);
    expect(strip[REEL_AT]).toEqual(WON);
    expect(strip.every((p) => p.item === 20344 || p.item === 10211)).toBe(true);
    expect([REEL_LENGTH, REEL_AT]).toEqual([40, 34]);
  });
});
