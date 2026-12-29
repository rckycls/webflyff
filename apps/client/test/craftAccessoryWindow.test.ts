// @vitest-environment jsdom
// custom (owner 2026-12-23): Bozman's Craft Accessory window (items/craftAccessoryWindow.ts) and its rules (craftAccessoryRules.ts).

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebItemProp } from '@flyffweb/formats';
import {
  AURORA_ACCESSORIES, AURORA_PIECES, AURORA_PIECE_PROPS, accessoriesOf, craftAccessoryChance, withAuroraPieces,
} from '../src/world/items/craftAccessoryRules';
import { OWN_ICONS } from '../src/world/hud/ownIcons';
import { CraftAccessoryWindow } from '../src/world/items/craftAccessoryWindow';
import type { CraftAccessoryHost } from '../src/world/items/craftAccessoryWindow';
import type { NpcWindowPacket } from '../src/world/items/npcWindowKit';
import { itemProp, newVagrant } from './helpers/ownState';

const BOZMAN = 0x3001, STONE = 20280;
const [RING, EARRING, NECKLACE] = [20612, 20613, 20614];
const PROPS = withAuroraPieces(new Map<number, WebItemProp>([
  [STONE, itemProp({ id: STONE, name: 'Craft Stone', icon: 'items/stone.png' })],
  ...AURORA_ACCESSORIES.map((id): [number, WebItemProp] => [id, itemProp({ id, name: `Aurora ${id}`, icon: `items/${id}.png` })]),
]));

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function rig(stacks: ReadonlyArray<readonly [itemId: number, count: number]>, options: { letter?: string; yes?: boolean } = {}) {
  const own = newVagrant();
  own.inventory!.clear();
  stacks.forEach(([itemId, count], i) => own.inventory!.set(i + 1, { objectId: i + 1, itemId, count }));
  const texts: string[] = [], sent: NpcWindowPacket[] = [], asked: string[] = [], opened: string[] = [];
  const layer = document.createElement('div');
  document.body.append(layer);
  const host: CraftAccessoryHost = {
    own: () => own, props: PROPS, ultimate: () => undefined, text: (tid) => tid, alert: () => {}, say: () => {},
    reserve: () => { throw new Error('nothing is held'); }, reserved: () => 0, dieFlag: () => {}, send: (packet) => void sent.push(packet),
    mobile: () => true, bagOpen: () => false, openBag: () => void opened.push('bag'), closeBag: () => {}, bagRect: () => null,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
    authorization: () => (options.letter ?? 'F').charCodeAt(0), sayText: (text) => void texts.push(text),
    confirm: (text, yes) => { asked.push(text); if (options.yes !== false) yes(); },
  };
  const window = new CraftAccessoryWindow(host);
  const text = (id: string): string => layer.querySelector(`[data-control="${id}"]`)!.textContent ?? '';
  return { own, layer, window, texts, sent, asked, opened, text, button: () => layer.querySelector<HTMLButtonElement>('[data-craft="craft"]')!,
    kind: (kind: number) => layer.querySelector<HTMLButtonElement>(`[data-kind="${kind}"]`)!,
    results: () => [...layer.querySelectorAll<HTMLElement>('.craft-accessory-grid [data-item]')].map((c) => Number(c.dataset.item)) };
}

describe('the rules (Source/WORLDSERVER/CraftAccessory.h)', () => {
  it("are the owner's chances: 50% and 52, 55, 59, 65% for VIP1 to VIP4", () => {
    expect([0, 1, 2, 3, 4, 5, -1].map(craftAccessoryChance)).toEqual([50, 52, 55, 59, 65, 50, 50]);
  });
  it('the pieces are stackable materials, each added only when the catalog lacks it', () => {
    expect(AURORA_PIECES).toEqual([RING, EARRING, NECKLACE]);
    expect(AURORA_PIECE_PROPS.map((p) => [p.id, p.name, p.packMax, p.kind2, p.icon])).toEqual([
      [RING, 'Aurora Ring Piece', 9999, 17, 'ui/ownitem/itm_aurringpiece.png'],
      [EARRING, 'Aurora Earring Piece', 9999, 17, 'ui/ownitem/itm_aurearringpiece.png'],
      [NECKLACE, 'Aurora Necklace Piece', 9999, 17, 'ui/ownitem/itm_aurnecklacepiece.png'],
    ]);
    const own = itemProp({ id: EARRING });
    const props = withAuroraPieces(new Map([[EARRING, own]]));
    expect([props.get(RING), props.get(EARRING), props.get(NECKLACE)]).toEqual([AURORA_PIECE_PROPS[0], own, AURORA_PIECE_PROPS[2]]);
  });
  it("the 24 accessories wear their own icons, in place of the older sets' (owner 2026-12-23), the four job sets their parent's (2026-12-29), and all pictures are there", () => {
    const props = withAuroraPieces(new Map(AURORA_ACCESSORIES.map((id) => [id, itemProp({ id, name: `Aurora ${id}`, icon: 'ui/item/itm_genjewrinnorrin01.png' })])));
    expect(AURORA_ACCESSORIES).toEqual([...Array.from({ length: 12 }, (_, i) => 20600 + i), ...Array.from({ length: 12 }, (_, i) => 21580 + i)]);
    // Colossus and Falcon are made from Gale, Masquerade from Valor, Oracle from Arcane
    expect(AURORA_ACCESSORIES.map((id) => props.get(id)!.icon)).toEqual(['valor', 'aegis', 'arcane', 'gale', 'gale', 'gale', 'valor', 'arcane'].flatMap((set) =>
      ['ring', 'earring', 'necklace'].map((kind) => `ui/ownitem/itm_aur${set}${kind}.png`)));
    expect(props.get(20600)!.name).toBe('Aurora 20600'); // only the icon
    expect([...props.values()].filter((p) => !OWN_ICONS.has(p.icon!)).map((p) => p.icon)).toEqual([]);
    expect(withAuroraPieces(new Map()).has(20600)).toBe(false); // one the catalog lacks is not added
  });
  it("a kind's pieces become that kind's eight, in the World's order (CraftAccessoryResult)", () => {
    expect([0, 1, 2].map(accessoriesOf)).toEqual([
      [20600, 20603, 20606, 20609, 21580, 21583, 21586, 21589],
      [20601, 20604, 20607, 20610, 21581, 21584, 21587, 21590],
      [20602, 20605, 20608, 20611, 21582, 21585, 21588, 21591]]);
  });
});

describe('Craft Accessory (custom, owner 2026-12-23)', () => {
  it("shows the three kinds' pieces in every stack, opens on the one the bag has most of, and that kind's four", () => {
    const r = rig([[NECKLACE, 7], [STONE, 1200], [NECKLACE, 5], [RING, 3]], { letter: 'B' });
    expect(r.window.openAt(BOZMAN)).toBe(true);
    expect(r.layer.querySelector('.hud-window-title')!.textContent).toBe('Craft Accessory');
    expect(r.opened).toEqual([]);
    expect([0, 1, 2].map((k) => r.kind(k).textContent)).toEqual(['Ring3 / 10', 'Earring0 / 10', 'Necklace12 / 10']);
    expect([0, 1, 2].map((k) => r.kind(k).getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(r.text('WIDC_ST_STONE')).toBe('Craft Stone1,200 / 10');
    expect(r.text('WIDC_INFO')).toBe('Chance: 55%Makes: one random Aurora necklace');
    expect(r.results()).toEqual([20602, 20605, 20608, 20611, 21582, 21585, 21588, 21591]);
    expect(r.text('WIDC_RESULT')).toContain('One of these 8');
    expect([...r.layer.querySelectorAll('.craft-accessory-set')].map((n) => n.textContent)).toEqual([
      'Valor', 'Aegis', 'Arcane', 'Gale', 'Colossus', 'Falcon', 'Masquerade', 'Oracle']);
    expect(r.button().disabled).toBe(false);
    expect(r.window.take()).toBe('pass'); // a bag press keeps its own use
  });

  it('a press on another piece shows its four, and only the chosen kind counts', () => {
    const r = rig([[RING, 20], [EARRING, 9], [STONE, 10]]);
    r.window.openAt(BOZMAN);
    expect(r.window.state.kind).toBe(0);
    r.window.onResult({ type: 'craftAccessory', code: 0, made: 20603 });
    r.kind(1).click();
    expect(r.results()).toEqual([20601, 20604, 20607, 20610, 21581, 21584, 21587, 21590]);
    expect(r.text('WIDC_RESULT')).not.toContain('Success!'); // the ring's answer goes with the ring
    expect(r.button().disabled).toBe(true); // 20 ring pieces do not help an earring
    expect(r.kind(1).querySelector<HTMLElement>('.craft-accessory-count')!.dataset.enough).toBe('false');
    r.window.craft();
    expect(r.asked).toEqual([]);
    r.own.inventory!.get(2)!.count = 10;
    r.window.refresh();
    expect(r.button().disabled).toBe(false);
    r.own.inventory!.get(3)!.count = 9; // a Craft Stone short
    r.window.refresh();
    expect(r.button().disabled).toBe(true);
  });

  it('asks first, sends one try of the chosen kind, and waits for the answer', () => {
    const r = rig([[RING, 20], [EARRING, 10], [STONE, 20]], { letter: 'E' });
    r.window.openAt(BOZMAN);
    r.kind(1).click();
    r.button().click();
    expect(r.asked).toEqual(['Craft a random Aurora earring with a 65% chance? On a fail the 10 earring pieces and the 10 Craft Stones are lost.']);
    expect(r.sent).toEqual([{ type: 'craftAccessory', npcId: BOZMAN, kind: 1 }]);
    expect(r.button().disabled).toBe(true);
    r.window.craft();
    r.window.choose(0); // not while a try is out
    expect(r.window.state.kind).toBe(1);
    expect(r.sent).toHaveLength(1);
    r.window.onResult({ type: 'craftAccessory', code: 0, made: 20607 });
    expect(r.texts).toEqual(['You crafted Aurora 20607!']);
    expect(r.text('WIDC_RESULT')).toContain('Success!');
    expect([...r.layer.querySelectorAll<HTMLElement>('[data-made]')].map((c) => c.dataset.item)).toEqual(['20607']);
    expect(r.button().disabled).toBe(false);
  });

  it('No sends nothing; a fail and the refusals say so', () => {
    const no = rig([[RING, 10], [STONE, 10]], { yes: false });
    no.window.openAt(BOZMAN);
    no.window.craft();
    expect(no.sent).toEqual([]);
    const r = rig([[RING, 10], [STONE, 10]]);
    r.window.openAt(BOZMAN);
    r.window.onResult({ type: 'craftAccessory', code: 0, made: 0 });
    expect(r.text('WIDC_RESULT')).toContain('Failed');
    expect(r.layer.querySelector('[data-made]')).toBeNull();
    for (const code of [2, 3, 4]) r.window.onResult({ type: 'craftAccessory', code, made: 0 });
    expect(r.texts).toEqual([
      'Crafting failed. The pieces and the Craft Stones are gone.', 'You are too far from Bozman.', 'Not enough space in the inventory.', 'Cannot be done.',
    ]);
  });

  it('works again after 3 s without an answer, and closes when the player moves', () => {
    vi.useFakeTimers();
    const r = rig([[RING, 10], [STONE, 10]]);
    r.window.openAt(BOZMAN);
    r.window.craft();
    expect(r.window.state.sent).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(r.button().disabled).toBe(false);
    r.window.bagClosed();
    expect(r.window.isOpen).toBe(true);
    r.window.dismiss();
    expect(r.window.isOpen).toBe(false);
  });
});
