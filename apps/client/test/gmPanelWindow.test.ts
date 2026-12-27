// @vitest-environment jsdom
// The GM Panel's window (gm/gmPanelWindow.ts, owner 2026-12-23): what each account sees, what a press sends, and what the
// open panel does when the bag changes under it.
import { afterEach, expect, test, vi } from 'vitest';
import type { WebItemProp, WebMover } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { Answer, DropGmOp, DropGmView } from '../src/site/vipApi';
import type { GameData } from '../src/world/gameData';
import { GmPanelWindow } from '../src/world/gm/gmPanelWindow';
import { APPLETS, AppId } from '../src/world/hud/applets';
import { MENU } from '../src/world/hud/taskBar';
import { itemProp } from './helpers/ownState';

const items: WebItemProp[] = [
  itemProp({ id: 26456, name: 'Perin', kind1: 3, kind2: 16, kind3: 34, part: -1, packMax: 9999 }),
  itemProp({ id: 22372, name: 'Ultimate Bloody Sword', kind1: 1, kind2: 2, kind3: 2, part: 10, referStat1: 2 }),
  itemProp({ id: 502, name: 'Cotton Suit' }),
  itemProp({ id: 26597, name: 'Fire Card (A)', kind1: 3, kind2: 16, kind3: 63, part: -1 }),
  itemProp({ id: 2029, name: 'Diamond', kind1: 3, kind2: 16, kind3: 34, part: -1 }),
  itemProp({ id: 13, name: 'Penya', kind1: 0, kind2: 0, kind3: 0, part: -1, packMax: 9999 }),
];
const movers = [
  { index: 21, name: 'Aibatt', ai: 2, level: 1, rank: 2 }, { index: 25, name: 'Giant Aibatt', ai: 2, level: 4, rank: 4 }, { index: 12, name: 'Julia', ai: 0, level: 1, rank: 2 },
] as WebMover[];
const data = {
  itemProps: new Map(items.map((prop) => [prop.id, prop])), movers: new Map(movers.map((mover) => [mover.index, mover])),
  texts: new Map([['TID_TOOLTIP_STR', { text: 'STR', color: 0 }]]), jobs: [{ title: 'Vagrant' }, { title: 'Mercenary' }],
  ultimate: { abilities: [{ dst: 1, jewels: [{ jewel: 2029, ability: 2062, values: [65] }] }], levelGems: [], descriptions: {} },
} as unknown as GameData;

afterEach(() => { vi.useRealTimers(); document.body.replaceChildren(); localStorage.clear(); });

function rig(letter = 'P', bag: InventoryItem[] = []) {
  const sent: string[] = [], asked: string[] = [];
  const game = { letter, bag, mode: 0, target: null as { objectId: number; name: string; isPlayer: boolean; isMonster: boolean } | null };
  const ops: DropGmOp[] = [];
  const site = {
    answer: { ok: true, value: { perDay: 3, vips: [4, 2, 0, 1], pool: [{ itemId: 26456, count: 50, rarity: 2 }], sends: [], sentTo: null } } as Answer<DropGmView>,
  };
  let presses = 0;
  const layer = document.createElement('div');
  document.body.append(layer);
  const panel = new GmPanelWindow({
    data: () => data, authorization: () => game.letter.charCodeAt(0), mode: () => game.mode, bag: () => game.bag, target: () => game.target,
    send: (line) => void sent.push(line), confirm: (text, ok) => { asked.push(text); ok(); }, tooltip: () => {}, mobile: () => false,
    drops: { run: async (op) => { ops.push(op); return structuredClone(site.answer); }, newRequestId: () => `press-${++presses}` },
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  });
  const at = <T extends HTMLElement = HTMLButtonElement>(name: string): T => {
    const found = layer.querySelector<T>(`[data-gm="${name}"]`);
    if (found === null) throw new Error(`no ${name}`);
    return found;
  };
  const has = (name: string): boolean => layer.querySelector(`[data-gm="${name}"]`) !== null;
  const type = (name: string, text: string): void => { const input = at<HTMLInputElement>(name); input.value = text; input.dispatchEvent(new Event('input')); };
  const pick = (name: string, value: number): void => { const select = at<HTMLSelectElement>(name); select.value = String(value); select.dispatchEvent(new Event('change')); };
  return { panel, game, sent, asked, ops, site, layer, at, has, type, pick, tabs: () => [...layer.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent) };
}

test('it is in the Start menu\'s Systems folder, with an icon', () => {
  const systems = MENU.find((entry) => 'folder' in entry && entry.folder === 'Systems') as { items: ReadonlyArray<{ id: number; text: string }> };
  expect(systems.items.at(-1)).toEqual({ id: AppId.GM_PANEL, text: 'GM Panel' });
  expect(APPLETS.get(AppId.GM_PANEL)?.icon).toBe('Icon_GmPanel.png');
  expect(new Set(Object.values(AppId)).size).toBe(Object.values(AppId).length);
});

test('a player can\'t open it; each account has its own tabs', () => {
  const player = rig('F');
  player.panel.toggle();
  expect(player.panel.isOpen).toBe(false);
  const admin = rig('P');
  admin.panel.toggle();
  expect(admin.tabs()).toEqual(['Create', 'Edit item', 'Monsters', 'GM tools', 'VIP Drops']);
  const gm = rig('L');
  gm.panel.toggle();
  expect(gm.tabs()).toEqual(['GM tools']);
  expect(['invisible', 'teleport', 'summon', 'announce'].map(gm.has)).toEqual([true, true, true, true]);
  expect(['undying', 'onekill', 'set-level', 'add-penya'].map(gm.has)).toEqual([false, false, false, false]);
});

test('it closes when the account loses its letter', () => {
  const r = rig('P');
  r.panel.toggle();
  r.game.letter = 'F';
  r.panel.refresh();
  expect(r.panel.isOpen).toBe(false);
});

test('Create: found by name or ID, made with an amount, and kept for the next time', () => {
  const r = rig();
  r.panel.toggle();
  expect(r.at('create').disabled).toBe(true);
  r.type('item-search', 'bloody');
  r.at('item-22372').click();
  r.at('create').click();
  r.type('item-search', '26456');
  r.at('item-26456').click();
  r.type('item-count', '250');
  r.at('create').click();
  expect(r.sent).toEqual(['/createitem 22372 1', '/createitem 26456 250']);
  r.type('item-search', '');
  expect(r.layer.querySelector('.gm-cell')!.getAttribute('data-gm')).toBe('item-26456');
  r.type('item-search', 'no such thing');
  expect(r.layer.querySelector('.gm-note')!.textContent).toBe('No item has that name or ID.');
});

const SWORD: InventoryItem = { objectId: 4, itemId: 22372, count: 1 };

test('Edit item: everything set, then one Apply', () => {
  const r = rig('P', [SWORD, { objectId: 5, itemId: 26456, count: 3 }]);
  r.panel.toggle();
  r.at('tab-edit').click();
  expect(r.has('bag-5')).toBe(false); // nothing to set on a Perin
  r.at('bag-4').click();
  r.pick('option', 10);
  r.pick('element', 1);
  r.pick('sockets', 3);
  r.at('cards-0').click();
  r.at('choose-26597').click();
  r.at('fill').click();
  r.at('done').click();
  r.at('jewels-0').click();
  r.at('choose-2062').click();
  r.at('done').click();
  r.at('add-stat').click();
  r.type('amount-0', '28');
  r.at('apply').click();
  expect(r.sent).toEqual(['/gmedit 4 10 1 10 3 26597 26597 26597 1 2062', '/gmstat 4 1 28']);
  expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Applying...');
  // the World's answer: the item as it now is, and nothing left to send
  r.game.bag = [{ ...SWORD, abilityOption: 10, resist: 1, resistOption: 10, piercing: [26597, 26597, 26597], ultimate: [2062, 0, 0, 0, 0], randomOption: BigInt((1 << 10) | 28) << 8n }];
  r.panel.refresh();
  expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Applied.');
  r.at('apply').click();
  expect(r.sent).toHaveLength(2);
  expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Nothing changed.');
});

test('a card or jewel is taken out by a press, and Undo goes back to the item as it is', () => {
  const r = rig('P', [{ ...SWORD, abilityOption: 7, piercing: [26597, 26597], ultimate: [2062, 0] }]);
  r.panel.toggle();
  r.at('tab-edit').click();
  r.at('bag-4').click();
  r.at('cards-1').click();
  r.at('undo').click();
  r.at('jewels-0').click();
  r.at('apply').click();
  expect(r.sent).toEqual(['/gmedit 4 -1 -1 0 -1 0']);
});

test('the picked item gone from the bag: nothing is left to apply', () => {
  const r = rig('P', [SWORD]);
  r.panel.toggle();
  r.at('tab-edit').click();
  r.at('bag-4').click();
  r.pick('option', 10);
  // another item of the bag changes: what was being set stays
  r.game.bag = [SWORD, { objectId: 6, itemId: 502, count: 1 }];
  r.panel.refresh();
  expect(r.at<HTMLSelectElement>('option').value).toBe('10');
  r.game.bag = [{ objectId: 6, itemId: 502, count: 1 }];
  r.panel.refresh();
  expect(r.has('apply')).toBe(false);
  expect(r.sent).toEqual([]);
});

test('the World refuses: the panel says so after a while, and what was being set stays', () => {
  vi.useFakeTimers();
  const r = rig('P', [SWORD]);
  r.panel.toggle();
  r.at('tab-edit').click();
  r.at('bag-4').click();
  r.pick('option', 10);
  r.at('apply').click();
  vi.advanceTimersByTime(3000);
  r.panel.refresh();
  expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Applying...');
  vi.advanceTimersByTime(1000);
  r.panel.refresh();
  expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Not changed. See the chat.');
  expect(r.at<HTMLSelectElement>('option').value).toBe('10');
});

test('a stat typed over can be undone', () => {
  const r = rig('P', [{ ...SWORD, randomOption: BigInt((1 << 10) | 28) << 8n }]);
  r.panel.toggle();
  r.at('tab-edit').click();
  r.at('bag-4').click();
  expect(r.at('undo').disabled).toBe(true);
  r.type('amount-0', '90');
  r.at('undo').click();
  expect(r.at<HTMLInputElement>('amount-0').value).toBe('28');
  expect(r.sent).toEqual([]);
});

test('an Event GM edits stats only', () => {
  const r = rig('K', [SWORD]);
  r.panel.toggle();
  r.at('tab-edit').click();
  r.at('bag-4').click();
  expect(['option', 'element', 'sockets', 'cards-0'].map(r.has)).toEqual([false, false, false, false]);
  r.at('add-stat').click();
  r.at('apply').click();
  expect(r.sent).toEqual(['/gmstat 4 1 10']);
  r.at('tab-tools').click();
  expect(['set-level', 'add-penya', 'onekill'].map(r.has)).toEqual([false, false, false]);
});

test('Monsters: spawned, and the targeted one removed', () => {
  const r = rig();
  r.panel.toggle();
  r.at('tab-monsters').click();
  expect(r.has('monster-12')).toBe(false); // an NPC is not made
  expect(r.has('remove')).toBe(false);
  r.type('monster-search', 'giant');
  expect(r.at('monster-25').textContent).toContain('Giant');
  r.at('monster-25').click();
  r.type('monster-count', '5');
  r.at<HTMLInputElement>('aggressive').click();
  r.at('spawn').click();
  r.game.target = { objectId: 9301, name: 'Aibatt', isPlayer: false, isMonster: true };
  r.panel.refresh();
  r.at('remove').click();
  expect(r.sent).toEqual(['/createnpc 25 5 1', '/rmvnpc 9301']);
  r.game.target = { objectId: 9302, name: 'Webby', isPlayer: true, isMonster: false };
  r.panel.refresh();
  expect(r.has('remove')).toBe(false);
  // a shop's NPC stays, and a pet
  r.game.target = { objectId: 9303, name: 'Boboku', isPlayer: false, isMonster: false };
  r.panel.refresh();
  expect(r.has('remove')).toBe(false);
});

test('GM tools: the modes switch, the level asks first, and the rest', () => {
  const r = rig();
  r.panel.toggle();
  r.at('tab-tools').click();
  r.at('invisible').click();
  r.game.mode = 0x2 | 0x1;
  r.panel.refresh();
  expect(r.at('invisible').getAttribute('aria-checked')).toBe('true');
  r.at('invisible').click();
  r.at('undying').click();
  r.at('onekill').click();
  expect(r.sent.splice(0)).toEqual(['/invisible', '/noinvisible', '/noundying', '/onekill']);
  r.pick('job', 1);
  r.at('set-level').click();
  expect(r.asked).toEqual(['Set your character to Mercenary, level 60? Your stats and skills start again.']);
  r.at('add-penya').click();
  r.at('teleport').click(); // no name typed: nothing goes
  r.type('player', 'Webby');
  r.at('teleport').click();
  r.at('summon').click();
  r.type('announcement', 'Event at 8 PM');
  r.at('announce').click();
  r.at('announce').click(); // sent once: the field is empty again
  expect(r.sent).toEqual(['/level Mercenary 60', '/getgold 1000000', '/teleport Webby', '/summon Webby', '/system Event at 8 PM']);
});

const settled = () => new Promise((resolve) => { setTimeout(resolve, 0); });
async function onDrops(letter = 'P') {
  const r = rig(letter);
  r.panel.toggle();
  r.at('tab-drops').click();
  await settled();
  const status = () => r.layer.querySelector('.gm-status')!.textContent;
  return { ...r, status };
}

test('VIP Drops: an item is found, added with its amount and rarity, changed and taken off', async () => {
  const r = await onDrops();
  expect(r.ops).toEqual([{ op: 'list' }]);
  r.type('drop-search', 'bloody');
  r.at('drop-item-22372').click();
  expect(r.has('drop-remove')).toBe(false);
  r.type('drop-count', '20'); // one sword to a stack
  r.pick('drop-rarity', 3);
  r.at('drop-add').click();
  await settled();
  r.at('drop-pool-26456').click(); // on the list already: its own amount and rarity
  expect([r.at<HTMLInputElement>('drop-count').value, r.at<HTMLSelectElement>('drop-rarity').value, r.at('drop-add').textContent]).toEqual(['50', '2', 'Change']);
  r.at('drop-remove').click();
  await settled();
  expect(r.ops.slice(1)).toEqual([{ op: 'add', itemId: 22372, count: 1, rarity: 3 }, { op: 'remove', itemId: 26456 }]);
  r.type('drop-search', 'penya');
  expect(r.has('drop-item-13')).toBe(false);
  expect(r.sent).toEqual([]); // nothing goes to the World
});

test('VIP Drops: sent to all, a level or one player after a yes; a lost answer keeps the send\'s id', async () => {
  const r = await onDrops();
  r.at('drop-pool-26456').click();
  r.site.answer = { ok: false, error: 'unreachable' };
  r.at('drop-send').click();
  await settled();
  expect(r.asked).toEqual(['Send 50 x Perin to all VIPs (7)? It can\'t be taken back.']);
  expect(r.status()).toContain('nothing is sent twice');
  r.site.answer = { ok: true, value: { perDay: 3, vips: [4, 2, 0, 1], pool: [], sends: [{ target: 0, name: null, itemId: 26456, count: 50, sentTo: 7, claimed: 0, at: '' }], sentTo: 7 } };
  r.at('drop-send').click();
  await settled();
  expect(r.status()).toBe('Sent to 7 VIPs.');
  r.pick('drop-target', 1);
  r.at('drop-send').click();
  await settled();
  r.pick('drop-target', 9);
  r.at('drop-send').click();
  expect(r.status()).toBe('Type the player\'s name.');
  r.type('drop-player', 'Alpha');
  r.at('drop-send').click();
  await settled();
  const send = { op: 'send', itemId: 26456, count: 50 };
  expect(r.ops.slice(1)).toEqual([
    { ...send, target: 0, requestId: 'press-1' }, { ...send, target: 0, requestId: 'press-1' }, { ...send, target: 1, requestId: 'press-2' },
    { ...send, target: 9, name: 'Alpha', requestId: 'press-3' },
  ]);
  expect(r.asked.slice(2)).toEqual(['Send 50 x Perin to VIP1 (4)? It can\'t be taken back.', 'Send 50 x Perin to Alpha? It can\'t be taken back.']);
});

test('VIP Drops: an answer is drawn while a field has the cursor, and never disturbs what is typed', async () => {
  const r = await onDrops();
  r.at('drop-pool-26456').click();
  r.at('drop-count').focus(); // a V15 button takes no focus
  r.at('drop-add').click();
  await settled();
  expect(r.status()).toBe('Perin is on the random list.');
  r.type('drop-count', '7');
  r.at('drop-add').click();
  const search = r.at<HTMLInputElement>('drop-search');
  search.focus();
  r.type('drop-search', 'blo');
  await settled();
  expect([document.activeElement === search, search.isConnected, search.value, r.at<HTMLButtonElement>('drop-add').disabled]).toEqual([true, true, 'blo', false]);
});

test('VIP Drops: the drops a day, and a refusal said in words', async () => {
  const r = await onDrops();
  expect(r.at<HTMLInputElement>('drop-per-day').value).toBe('3');
  r.type('drop-per-day', '99');
  r.at('drop-set').click();
  await settled();
  expect(r.ops[1]).toEqual({ op: 'perDay', perDay: 24 });
  r.site.answer = { ok: false, error: 'not_gm' };
  r.at('drop-set').click();
  await settled();
  expect(r.status()).toBe('The website does not take this character for a full game master.');
  expect(r.layer.querySelector('.gm-status')!.classList.contains('is-bad')).toBe(true);
});

// ---- owner 2026-12-26: Make Extreme / Make Ultimate, and the jewels picked by stat ----

/** The shared data with more items and the sets, for one test. */
function withData(more: WebItemProp[], sets: number[], ultimate: unknown, run: () => void): void {
  const kept = { etc: data.itemEtc, ultimate: data.ultimate, texts: data.texts };
  for (const prop of more) data.itemProps.set(prop.id, prop);
  (data as { itemEtc: unknown }).itemEtc = { accessories: new Map(), setOf: new Map(sets.map((id) => [id, {}])) };
  if (ultimate !== null) (data as { ultimate: unknown }).ultimate = ultimate;
  try { run(); } finally {
    for (const prop of more) data.itemProps.delete(prop.id);
    Object.assign(data, { itemEtc: kept.etc, ultimate: kept.ultimate, texts: kept.texts });
  }
}

test('Make Extreme: a level 120 set piece is sent to the World, then goes on to +15 with two jewels', () => {
  const suit = itemProp({ id: 30000, name: 'Aurora Suit', kind1: 2, kind2: 7, kind3: 18, part: 2, limitLevel: 120 });
  withData([suit], [30000], null, () => {
    const r = rig('P', [{ objectId: 9, itemId: 30000, count: 1, abilityOption: 3 }]);
    r.panel.toggle();
    r.at('tab-edit').click();
    r.at('bag-9').click();
    expect(r.at<HTMLSelectElement>('option').options).toHaveLength(11); // +0 to +10 while it is a plain piece
    expect(r.at('make').textContent).toBe('Make Extreme');
    r.at('make').click();
    expect(r.sent).toEqual(['/gmmake 9']);
    expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Applying...');
    // the World made it: +10 with its jewel slot
    r.game.bag = [{ objectId: 9, itemId: 30000, count: 1, abilityOption: 10, ultimate: [0] }];
    r.panel.refresh();
    expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Applied.');
    expect(r.has('make')).toBe(false);
    expect([...r.at<HTMLSelectElement>('option').options].map((o) => o.textContent)).toEqual(['+10', '+11', '+12', '+13', '+14', '+15']);
    r.pick('option', 15);
    r.at('jewels-0').click();
    r.at('choose-2062').click();
    r.at('fill').click();
    r.at('done').click();
    r.at('apply').click();
    expect(r.sent[1]).toBe('/gmedit 9 15 -1 0 -1 2 2062 2062');
  });
});

test('Make Ultimate: the weapon comes back as its Ultimate form, and the pick follows it', () => {
  const unique = itemProp({ id: 30010, name: 'Bloody Sword', kind1: 1, kind2: 2, kind3: 2, part: 10, referStat1: 1, referTarget1: 22372 });
  const plain = itemProp({ id: 30011, name: 'Wooden Sword', kind1: 1, kind2: 2, kind3: 2, part: 10 });
  withData([unique, plain], [], null, () => {
    const r = rig('P', [{ objectId: 4, itemId: 30010, count: 1, abilityOption: 10 }, { objectId: 6, itemId: 30011, count: 1 }]);
    r.panel.toggle();
    r.at('tab-edit').click();
    r.at('bag-6').click();
    expect(r.has('make')).toBe(false); // no Ultimate form
    r.at('bag-4').click();
    expect(r.at('make').textContent).toBe('Make Ultimate');
    r.at('make').click();
    expect(r.sent).toEqual(['/gmmake 4']);
    // the old one taken out, the new one not in yet: the panel waits
    r.game.bag = [{ objectId: 6, itemId: 30011, count: 1 }];
    r.panel.refresh();
    expect(r.layer.querySelector('.gm-status')?.textContent ?? '').not.toBe('Applied.');
    // the Ultimate one, in another place of the bag
    r.game.bag = [{ objectId: 6, itemId: 30011, count: 1 }, { objectId: 12, itemId: 22372, count: 1, abilityOption: 10, ultimate: [0, 0, 0, 0, 0] }];
    r.panel.refresh();
    expect(r.at('bag-12').getAttribute('aria-pressed')).toBe('true');
    expect(r.layer.querySelector('.gm-status')!.textContent).toBe('Applied.');
    expect(r.has('make')).toBe(false);
    expect(r.has('jewels-4')).toBe(true);
  });
});

test('the jewels are picked by stat: one gem at a time, each cell a stat, and a set jewel says its stat', () => {
  const ultimate = {
    abilities: [
      { dst: 1, jewels: [{ jewel: 2033, ability: 2066, values: [15] }, { jewel: 2029, ability: 2062, values: [65] }] },
      { dst: 2, jewels: [{ jewel: 2033, ability: 2067, values: [15] }, { jewel: 2029, ability: 2063, values: [65] }] },
    ], levelGems: [], descriptions: {},
  };
  const topaz = itemProp({ id: 2033, name: 'Topaz', kind1: 3, kind2: 16, kind3: 34, part: -1 });
  withData([topaz], [], ultimate, () => {
    data.texts = new Map([['TID_TOOLTIP_STR', { text: 'STR', color: 0 }], ['TID_TOOLTIP_DEX', { text: 'DEX', color: 0 }]]) as unknown as typeof data.texts;
    const r = rig('P', [{ ...SWORD, abilityOption: 7 }]);
    r.panel.toggle();
    r.at('tab-edit').click();
    r.at('bag-4').click();
    r.at('jewels-0').click();
    const cells = (): string[] => [...r.layer.querySelectorAll('.gm-chooser .gm-cell > b')].map((b) => b.textContent ?? '');
    expect(cells()).toEqual(['STR +65', 'DEX +65']); // the Diamond's, the best gem
    expect([...r.at<HTMLSelectElement>('gem').options].map((o) => o.textContent)).toEqual(['Diamond', 'Topaz']);
    r.pick('gem', 2033);
    expect(cells()).toEqual(['STR +15', 'DEX +15']);
    r.at('choose-2067').click();
    r.pick('gem', 2029);
    r.at('choose-2062').click();
    r.at('done').click();
    expect([...r.layer.querySelectorAll('.gm-jewel > small')].map((small) => small.textContent)).toEqual(['DEX', 'STR']);
    r.at('apply').click();
    expect(r.sent).toEqual(['/gmedit 4 -1 -1 0 -1 2 2067 2062']);
  });
});
