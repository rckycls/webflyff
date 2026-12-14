// @vitest-environment jsdom
// custom (owner 2026-12-12/13): the Christmas exchange in the client: Santa, the three kinds and his quests in the game data
// (xmas/xmasData.ts), his menu, and the window (xmas/xmasWindow.ts): what it shows, sends and refuses.

import { afterEach, describe, expect, it } from 'vitest';
import type { WebItemProp, WebNpc, WebPets, WebQuest } from '@flyffweb/formats';
import { XmasResult } from '@flyffweb/protocol';
import type { XmasBoard, XmasPacket, XmasState } from '@flyffweb/protocol';
import { MMI, npcMenuEntries, soleEntry } from '../src/world/hud/moverMenu';
import { conditionRows } from '../src/world/quests/questRules';
import type { QuestOwner } from '../src/world/quests/questRules';
import { XMAS_ITEM_PROPS, XMAS_QUESTS, XMAS_SANTA_KEY, XMAS_SANTA_NPC, withXmasItems, withXmasSanta } from '../src/world/xmas/xmasData';
import { XmasWindow, rewardItem, timeLeft } from '../src/world/xmas/xmasWindow';
import { itemProp, newVagrant } from './helpers/ownState';

const SANTA = 0x3001;
const PROPS = withXmasItems(new Map<number, WebItemProp>([
  [10211, itemProp({ id: 10211, name: 'Re-Stat', icon: 'items/restat.png' })],
  [20283, itemProp({ id: 20283, name: 'OSF Premium Gacha Box', icon: 'items/box.png' })],
  [21041, itemProp({ id: 21041, name: 'Rabbit Coop', kind3: 120, icon: 'ui/item/rabbit.png' })],
]));
const PETS = { kinds: [{ kind: 0, itemId: 21039 }, { kind: 1, itemId: 21041 }], maxEnergy: [1, 2, 3, 4, 5000] } as unknown as WebPets;

const board = (change: Partial<XmasBoard> = {}): XmasBoard => ({
  rerolls: 1, dropsLeft: 2 * 86400, closeLeft: 6 * 86400 + 3600, kinds: [20316, 20317, 20318], chances: [50, 35, 10, 5],
  offers: [
    { serial: 71, item: 10211, num: 1, tier: 0, price: [5, 15, 0] },
    { serial: 72, item: 20283, num: 3, tier: 1, price: [0, 0, 50] },
    { serial: 73, item: 10211, num: 1, tier: 0, price: [20, 0, 0] },
    { serial: 74, item: 10211, num: 1, tier: 0, price: [0, 20, 0] },
    { serial: 75, item: 10211, num: 1, tier: 1, price: [25, 25, 0] },
  ],
  tasks: [{ quest: 5112, state: 1, count: 12, need: 30 }, { quest: 5113, state: 0, count: 0, need: 20 }],
  ...change,
});
const answer = (change: Partial<XmasState> = {}): XmasState => ({ result: XmasResult.OPEN, item: 0, num: 0, board: board(), ...change });

afterEach(() => document.body.replaceChildren());

function rig(counts: readonly [number, number, number]) {
  const own = newVagrant();
  // Ornaments in two stacks: both count
  const stacks: Array<[number, number]> = [[20316, Math.min(counts[0], 3)], [20316, Math.max(0, counts[0] - 3)], [20317, counts[1]], [20318, counts[2]]];
  stacks.forEach(([itemId, count], i) => { if (count > 0) own.inventory!.set(100 + i, { objectId: 100 + i, itemId, count }); });
  const sent: XmasPacket[] = [], said: string[] = [], asked: string[] = [];
  let now = 1000;
  const layer = document.createElement('div');
  document.body.append(layer);
  const window = new XmasWindow({
    own: () => own, props: PROPS, pets: PETS, send: (packet) => void sent.push(packet), say: (text) => void said.push(text),
    confirm: (text, yes) => { asked.push(text); yes(); }, tooltip: () => {}, card: () => {}, mobile: () => false, now: () => now,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  });
  const all = (selector: string): HTMLElement[] => [...layer.querySelectorAll<HTMLElement>(selector)];
  const button = (name: string, at = 0): HTMLButtonElement => all(`[data-xmas="${name}"]`)[at] as HTMLButtonElement;
  return { own, window, sent, said, asked, all, button, pass: (ms: number) => { now += ms; } };
}

describe("the Christmas exchange's game data", () => {
  it('Santa and the three kinds are added when missing, and a converted row stays', () => {
    expect(withXmasSanta(new Map()).get(XMAS_SANTA_KEY)).toBe(XMAS_SANTA_NPC);
    const converted: WebNpc = { key: 'MaFl_XmasSanta', name: 'Converted', menus: [] };
    expect(withXmasSanta(new Map([[XMAS_SANTA_KEY, converted]])).get(XMAS_SANTA_KEY)).toBe(converted);
    expect(XMAS_ITEM_PROPS.map((p) => [p.id, p.name, p.packMax, p.icon])).toEqual([
      [20316, 'Ornaments', 9999, 'ui/ownitem/itm_xmasornament.png'], [20317, 'Holly', 9999, 'ui/ownitem/itm_xmasholly.png'],
      [20318, 'Mistletoe', 9999, 'ui/ownitem/itm_xmasmistletoe.png'],
    ]);
  });

  it('a press on Santa opens the exchange at once; the old Santa keeps his dialogue', () => {
    const entries = npcMenuEntries(XMAS_SANTA_NPC, new Map(), false);
    expect(entries).toEqual([{ id: MMI.XMAS_EXCHANGE, label: 'Christmas Exchange', enabled: true }]);
    expect(soleEntry(XMAS_SANTA_NPC, entries)).toBe(MMI.XMAS_EXCHANGE);
    const old: WebNpc = { key: 'MaFl_Santa', name: 'Santa', menus: [0] };
    expect(npcMenuEntries(old, new Map(), false).some((e) => e.id === MMI.XMAS_EXCHANGE)).toBe(false);
  });

  it('the quest log counts giants by that word, no mover', () => {
    const giants = XMAS_QUESTS[1] as WebQuest;
    const quest = { id: 5113, state: 0, time: 0, kills: [7, 0] as [number, number], patrol: false, dialog: false };
    const rows = conditionRows(quest, giants, {} as QuestOwner,
      { mover: () => '???', item: () => '', npc: () => 'Santa' } as unknown as Parameters<typeof conditionRows>[3], new Map());
    expect(rows[0]!.text).toContain('Giants');
    expect(rows[0]!.text).toContain('7/20');
    expect(rows[1]!.text).toContain('Santa');
  });
});

describe('the Christmas Exchange window', () => {
  it('opens on the answer, with the counts, the prices, the chances and the times', () => {
    const r = rig([5, 15, 2]);
    r.window.request(SANTA);
    expect(r.sent).toEqual([{ type: 'xmasOpen', npcId: SANTA }]);
    expect(r.window.isOpen).toBe(false);
    r.window.onState(answer());
    expect(r.window.isOpen).toBe(true);
    expect(r.all('.xmas-kind').map((k) => k.textContent)).toEqual(['Ornaments 5', 'Holly 15', 'Mistletoe 2']);
    expect(r.all('.xmas-offer')).toHaveLength(5);
    expect(r.all('.xmas-offer .xmas-name')[1]!.textContent).toBe('OSF Premium Gacha Box x3');
    expect(r.all('.xmas-offer .auto-word').map((b) => (b as HTMLButtonElement).disabled)).toEqual([false, true, true, true, true]);
    expect(r.all('.xmas-cost.is-short').map((c) => c.textContent)).toEqual(['50', '20', '20', '25', '25']);
    expect(r.all('.xmas-odds')[0]!.textContent).toBe('Chances: Mini 50% · Minor 35% · Major 10% · Grand 5%');
    expect(r.all('.xmas-times')[0]!.textContent).toBe('Drops end in 2d 0hSanta leaves in 6d 1h');
  });

  it('Trade asks, sends the offer once, and waits for the answer', () => {
    const r = rig([5, 15, 0]);
    r.window.request(SANTA);
    r.window.onState(answer());
    r.button('trade').click();
    expect(r.asked).toEqual(['Trade 5 Ornaments + 15 Holly for Re-Stat?']);
    expect(r.button('trade').disabled).toBe(true);
    expect(r.sent.slice(1)).toEqual([{ type: 'xmasTrade', npcId: SANTA, serial: 71 }]);
    r.own.inventory!.clear();
    r.window.onState(answer({ result: XmasResult.TRADED, item: 10211, num: 1 }));
    expect(r.said).toEqual(['Santa gives you Re-Stat.']);
    expect(r.all('.xmas-kind b').map((b) => b.textContent)).toEqual(['0', '0', '0']);
  });

  it('a raised pet is offered as the perfect one, by name, tooltip and answer (owner 2026-12-15)', () => {
    const r = rig([99, 99, 99]);
    const offers = board().offers.map((offer, i) => (i === 0 ? { ...offer, item: 21041, tier: 3 } : offer));
    r.window.onState(answer({ board: board({ offers }) }));
    expect(r.all('.xmas-offer .xmas-name')[0]!.textContent).toBe('Rabbit Coop (S, 1-3-5-7-9)');
    expect(rewardItem(21041, 1, PETS).pet).toEqual({
      kind: 1, level: 5, exp: 0, energy: 5000, life: 1, availLevels: [1, 3, 5, 7, 9], name: '',
    });
    expect(rewardItem(20283, 3, PETS)).toEqual({ objectId: 0, itemId: 20283, count: 3 });
    r.window.onState(answer({ result: XmasResult.TRADED, item: 21041, num: 1 }));
    expect(r.said).toEqual(['Santa gives you Rabbit Coop (S, 1-3-5-7-9).']);
  });

  it('a press without an answer works again after 3 seconds', () => {
    const r = rig([0, 0, 0]);
    r.window.onState(answer());
    r.button('reroll').click();
    expect(r.button('reroll').disabled).toBe(true);
    r.pass(3000);
    r.window.frame();
    expect(r.button('reroll').disabled).toBe(false);
  });

  it('Re-roll names the first offer, asks first with a Major or Grand on the board, and needs one left', () => {
    const r = rig([0, 0, 0]);
    r.window.request(SANTA);
    r.window.onState(answer());
    r.button('reroll').click();
    expect(r.asked).toEqual([]);
    expect(r.sent.at(-1)).toEqual({ type: 'xmasReroll', npcId: SANTA, serial: 71 });
    const offers = board().offers.map((offer, i) => (i === 4 ? { ...offer, tier: 3 } : offer));
    r.window.onState(answer({ result: XmasResult.REROLLED, board: board({ offers }) }));
    r.button('reroll').click();
    expect(r.asked).toEqual(['You have a Grand offer. Replace all five offers?']);
    r.window.onState(answer({ result: XmasResult.REROLLED, board: board({ rerolls: 0 }) }));
    expect(r.button('reroll').disabled).toBe(true);
  });

  it('Swap: 3 for 1, up to what the bag holds, never a kind for itself', () => {
    const r = rig([10, 4, 0]);
    r.window.request(SANTA);
    r.window.onState(answer());
    r.button('most').click();
    expect(r.all('.xmas-count')[0]!.textContent).toBe('9 → 3');
    r.button('to-2').click();
    r.button('convert').click();
    expect(r.sent.at(-1)).toEqual({ type: 'xmasConvert', npcId: SANTA, from: 0, to: 2, count: 3 });
    r.window.onState(answer({ result: XmasResult.CONVERTED, item: 20318, num: 3 }));
    expect(r.said).toEqual(['You get 3 Mistletoe.']);
    r.button('from-2').click(); // Mistletoe, the other side's: the two change places; none of it, so no swap
    expect(r.button('to-0').getAttribute('aria-pressed')).toBe('true');
    expect(r.button('convert').disabled).toBe(true);
  });

  it('the daily quests: Take, the count, Turn in, Tomorrow', () => {
    const r = rig([0, 0, 0]);
    r.window.request(SANTA);
    r.window.onState(answer());
    expect(r.all('.xmas-task').map((t) => t.textContent)).toEqual(['The Mocomochi Hunt12/30', 'Giant TroubleTake']);
    expect(r.button('task-0').disabled).toBe(true);
    r.button('task-1').click();
    expect(r.sent.at(-1)).toEqual({ type: 'xmasTask', npcId: SANTA, task: 1 });
    r.window.onState(answer({ result: XmasResult.TASK_TAKEN, board: board({
      tasks: [{ quest: 5112, state: 2, count: 30, need: 30 }, { quest: 5113, state: 3, count: 0, need: 20 }] }) }));
    expect(r.all('.xmas-task .auto-word').map((b) => b.textContent)).toEqual(['Turn in', 'Tomorrow']);
    expect(r.button('task-0').disabled).toBe(false);
  });

  it('too far closes it; the bag changing redraws it', () => {
    const r = rig([0, 0, 0]);
    r.window.onState(answer());
    r.own.inventory!.set(200, { objectId: 200, itemId: 20318, count: 60 });
    r.window.frame();
    expect(r.button('trade', 1).disabled).toBe(false);
    r.window.onState(answer({ result: XmasResult.TOO_FAR, board: null }));
    expect(r.window.isOpen).toBe(false);
    expect(r.said).toEqual(['You are too far from Santa.']);
  });

  it('the time left', () => {
    expect([timeLeft(90_000), timeLeft(3 * 3600 + 60), timeLeft(59), timeLeft(-5)]).toEqual(['1d 1h', '3h 1m', '1m', '0m']);
  });
});
