// @vitest-environment jsdom
// custom (owner 2026-12-16, vendor-stall): buying at a stall, offering, setting one up (world/stall/stallShop.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyStall, StallFigure, StallGood, Vec3 } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import type { CardButton } from '../src/world/hud/phoneItemCard';
import { VendorWindow } from '../src/world/hud/vendor/vendorWindows';
import type { VendorWindowActions } from '../src/world/hud/vendor/vendorWindows';
import type { GameData } from '../src/world/gameData';
import type { OwnState } from '../src/world/OwnState';
import { StallBook } from '../src/world/stall/stallBook';
import { StallShop } from '../src/world/stall/stallShop';
import type { StallHost } from '../src/world/stall/stallShop';
import type { Mover } from '../src/world/WorldState';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const SWORD = 21;
const KEEPER = 20791;

const figure = (stallId: number, pos: Vec3): StallFigure => ({
  stallId, owner: 'Ana', title: 'Cheap swords', pos, angle: 0, avatar: 0,
  look: { sex: 0, hairMesh: 0, headMesh: 0, hairColor: 0, worn: [] },
});
const good: StallGood = { slot: 2, item: { objectId: 4, itemId: SWORD, count: 1 }, count: 1, price: 5_000_000, currency: 0 };

const itemProps = new Map([
  [SWORD, { id: SWORD, name: 'Sword', icon: 'ui/item/sword.png', packMax: 1 }],
  [KEEPER, { id: KEEPER, name: 'Stall Keeper: Aibatt', icon: 'ui/item/keeper.png', packMax: 1 }],
]);

function setUp(options: { vip?: number; gold?: number; registered?: number | null; bag?: number[] } = {}) {
  const self = { objectId: 1, act: { body: { pos: [100, 0, 100] as Vec3 }, isDie: () => false, isFlying: () => false }, dest: null as unknown };
  const inventory = new Map((options.bag ?? []).map((itemId, i) => [i + 50, { objectId: i + 50, itemId, count: 1 }]));
  const own = { gold: options.gold ?? 10_000_000, inventory } as unknown as OwnState;
  const figures = new Map([[7, figure(7, [105, 0, 100])], [8, figure(8, [200, 0, 100])]]);
  const book = new StallBook();
  let card: readonly CardButton[] = [];
  let registered = options.registered === undefined ? 1 : options.registered;
  const host = {
    doc: document, art, data: { texts: new Map(), itemProps } as unknown as GameData, book,
    send: vi.fn(), own: () => own, self: () => self as unknown as Mover, figure: (id: number) => figures.get(id),
    vipLevel: () => options.vip ?? 4, say: vi.fn(), box: vi.fn(),
    card: vi.fn((_item, _cost, _anchor, buttons: readonly CardButton[]) => { card = buttons; }),
    walkTo: vi.fn(() => { self.dest = {}; }), stopWalk: vi.fn(() => { self.dest = null; }), busy: () => false,
    registered: () => (registered === null ? null : { name: 'Cheap swords', count: registered }),
    closeShopWindow: vi.fn(), invalidNames: () => [], wordChange: (text: string) => text, whisper: vi.fn(),
  } satisfies StallHost;
  const shop = new StallShop(host);
  const layer = document.createElement('div');
  layer.append(...shop.elements);
  document.body.append(layer);
  const cardButton = (action: string): void => {
    const slot = shop.window.element.querySelector<HTMLElement>('[data-slot="2"]')!;
    slot.click();
    card.find((button) => button.action === action)!.run();
  };
  const show = (): void => {
    shop.press(7);
    shop.apply({ type: 'stallItems', stallId: 7, owner: 'Ana', title: 'Cheap swords', goods: [good] });
  };
  return { shop, host, self, figures, book, show, cardButton, card: () => card, taken: () => { registered = 0; }, shut: () => { registered = null; } };
}

const padKey = (window: HTMLElement, key: string): void => window.querySelector<HTMLButtonElement>(`[data-pad-key="${key}"]`)!.click();
const field = (window: HTMLElement, n: number): HTMLElement => window.querySelector<HTMLElement>('[data-field="field-' + n + '"]')!;
const button = (window: HTMLElement, name: string): HTMLButtonElement => window.querySelector<HTMLButtonElement>(`[data-button="${name}"]`)!;

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

describe('asking a stall', () => {
  it('asks a stall in reach at once', () => {
    const { shop, host } = setUp();
    expect(shop.press(7)).toBe(true);
    expect(host.send).toHaveBeenCalledWith({ op: 'view', stallId: 7 });
    expect(host.walkTo).not.toHaveBeenCalled();
  });

  it('walks to one out of reach and asks on arrival', () => {
    const { shop, host, self } = setUp();
    shop.press(8);
    expect(host.walkTo).toHaveBeenCalledWith([200, 0, 100]);
    shop.step();
    expect(host.send).not.toHaveBeenCalled();
    self.act.body.pos = [181, 0, 100];
    shop.step();
    expect(host.stopWalk).toHaveBeenCalled();
    expect(host.send).toHaveBeenCalledWith({ op: 'view', stallId: 8 });
  });

  it('gives the walk up with the stall gone', () => {
    const { shop, host, self, figures } = setUp();
    shop.press(8);
    figures.delete(8);
    shop.step();
    self.act.body.pos = [199, 0, 100];
    shop.step();
    expect(host.send).not.toHaveBeenCalled();
  });
});

describe("a stall's window", () => {
  it('shows the items with Buy and Add Offer, and goes with the stall', () => {
    const { shop, host, show, card } = setUp();
    show();
    expect(shop.window.isOpen).toBe(true);
    shop.window.element.querySelector<HTMLElement>('[data-slot="2"]')!.click();
    expect(host.card).toHaveBeenCalled();
    expect(card().map((b) => b.label)).toEqual(['Buy', 'Add Offer']);
    shop.apply({ type: 'stallRemove', stallId: 7 });
    expect(shop.window.isOpen).toBe(false);
  });

  it('ignores items of a stall it did not ask for', () => {
    const { shop } = setUp();
    shop.apply({ type: 'stallItems', stallId: 7, owner: 'Ana', title: 'Cheap swords', goods: [good] });
    expect(shop.window.isOpen).toBe(false);
  });

  it('closes when the player walks away', () => {
    const { shop, show } = setUp();
    show();
    shop.moved();
    expect(shop.window.isOpen).toBe(false);
  });

  it('buys by slot and item id at the price shown, and refuses without the penya', () => {
    const { shop, host, show, cardButton } = setUp();
    show();
    cardButton('buy');
    expect(shop.buyPad.isOpen).toBe(true);
    shop.buy(1); // the keypad's OK
    expect(host.send).toHaveBeenLastCalledWith({ op: 'buy', stallId: 7, slot: 2, itemId: SWORD, count: 1, price: 5_000_000, currency: 0 });
  });

  it('says it when the penya is short, and sends nothing', () => {
    const { shop, host, show, cardButton } = setUp({ gold: 10 });
    show();
    cardButton('buy');
    shop.buy(1);
    expect(host.box).toHaveBeenCalled();
    expect(host.send).toHaveBeenCalledTimes(1); // the view alone
  });
});

describe('Add Offer', () => {
  it('cannot be sent with all three amounts at 0', () => {
    const { shop, host, show, cardButton } = setUp();
    show();
    cardButton('offer');
    const ok = button(shop.offerPad.element, 'ok');
    expect(ok.disabled).toBe(true);
    shop.offerPad.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(host.send).toHaveBeenCalledTimes(1);
  });

  it('sends the typed amounts and nothing else', () => {
    const { shop, host, show, cardButton } = setUp();
    show();
    cardButton('offer');
    for (const key of ['2', '000', '000']) padKey(shop.offerPad.element, key);
    field(shop.offerPad.element, 1).click();
    padKey(shop.offerPad.element, '1');
    field(shop.offerPad.element, 2).click();
    padKey(shop.offerPad.element, '5');
    button(shop.offerPad.element, 'ok').click();
    expect(host.send).toHaveBeenLastCalledWith(
      { op: 'offer', stallId: 7, slot: 2, itemId: SWORD, penya: 2_000_000, perin: 1, chips: 5 });
    expect(shop.offerPad.isOpen).toBe(false);
    expect(host.own().inventory!.size).toBe(0);
  });

  it('keeps each amount to what the server takes', () => {
    const { shop, host, show, cardButton } = setUp();
    show();
    cardButton('offer');
    field(shop.offerPad.element, 1).click();
    padKey(shop.offerPad.element, 'max');
    button(shop.offerPad.element, 'ok').click();
    expect(host.send).toHaveBeenLastCalledWith(expect.objectContaining({ perin: 999_999, penya: 0 }));
  });
});

describe('Set up stall', () => {
  it('is for VIP 1 to 4', () => {
    expect(setUp({ vip: 0 }).shop.canSetUp()).toBe(false);
    for (const vip of [1, 2, 3, 4]) expect(setUp({ vip }).shop.canSetUp()).toBe(true);
  });

  it("is a button of the shop's registering view, hidden unless shown", () => {
    const actions = { setUpStall: vi.fn() } as unknown as VendorWindowActions;
    const window = new VendorWindow(art, actions, document);
    window.setMode(true, '');
    const stallButton = window.element.querySelector<HTMLButtonElement>('[data-button="set-up-stall"]')!;
    expect(stallButton.hidden).toBe(true);
    window.setStallButton(true);
    expect(stallButton.hidden).toBe(false);
    stallButton.click();
    expect(actions.setUpStall).toHaveBeenCalled();
  });

  it('refuses a fifth item of VIP 1 with the number', () => {
    const { shop, host } = setUp({ vip: 1, registered: 5 });
    shop.setUp();
    expect(host.box).toHaveBeenCalledWith('A VIP 1 stall holds up to 4 items.', 'ok', expect.any(Function));
    expect(shop.setUpWindow.isOpen).toBe(false);
    expect(host.send).not.toHaveBeenCalled();
  });

  it('refuses with nothing registered', () => {
    const { shop, host } = setUp({ registered: 0 });
    shop.setUp();
    expect(host.box).toHaveBeenCalled();
    expect(shop.setUpWindow.isOpen).toBe(false);
  });

  it('offers the own look and each stall keeper in the bag, and asks with the hours and slots', () => {
    const { shop, host } = setUp({ vip: 2, registered: 3, bag: [KEEPER, SWORD, KEEPER] });
    shop.setUp();
    const window = shop.setUpWindow.element;
    expect(window.textContent).toContain('3 items');
    expect(window.textContent).toContain('up to 8 items');
    expect(window.textContent).toContain('14 hours a day');
    const looks = [...window.querySelectorAll<HTMLElement>('[data-look]')];
    expect(looks.map((look) => look.dataset.look)).toEqual(['0', String(KEEPER)]);
    looks[1]!.click();
    button(window, 'ok').click();
    expect(host.send).toHaveBeenCalledWith({ op: 'setUp', title: 'Cheap swords', avatarItem: KEEPER });
    expect(shop.setUpWindow.isOpen).toBe(false);
  });

  it('closes the shop window once the stall stands, not when the World refused', () => {
    const { shop, host, taken } = setUp({ registered: 2 });
    shop.setUp();
    button(shop.setUpWindow.element, 'ok').click();
    const mine: MyStall = {
      state: 'open', character: '', secondsLeft: -1, slots: 20, goods: [good], penya: 0, perin: 0, chips: 0, sales: [], offers: [],
    };
    shop.apply({ type: 'stallMine', mine });
    expect(host.closeShopWindow).not.toHaveBeenCalled(); // the items are still registered
    taken();
    shop.apply({ type: 'stallMine', mine });
    expect(host.closeShopWindow).toHaveBeenCalled();
  });

  it('forgets a refused set up with the shop window shut, or with an old stall opened again', () => {
    const mine: MyStall = {
      state: 'open', character: '', secondsLeft: -1, slots: 20, goods: [good], penya: 0, perin: 0, chips: 0, sales: [], offers: [],
    };
    const shut = setUp({ registered: 2 });
    shut.shop.setUp();
    button(shut.shop.setUpWindow.element, 'ok').click();
    shut.shut();
    shut.shop.step();
    shut.taken(); // opened later, with nothing registered yet
    shut.shop.apply({ type: 'stallMine', mine });
    expect(shut.host.closeShopWindow).not.toHaveBeenCalled();

    const again = setUp({ registered: 2 });
    again.shop.setUp();
    button(again.shop.setUpWindow.element, 'ok').click();
    again.taken();
    again.book.apply({ type: 'stallMine', mine: { ...mine, state: 'closed' } });
    again.shop.toggleMine();
    button(again.shop.mine.element, 'open-again').click();
    expect(again.host.send).toHaveBeenLastCalledWith({ op: 'open' });
    again.shop.apply({ type: 'stallMine', mine });
    expect(again.host.closeShopWindow).not.toHaveBeenCalled();
  });
});

describe('news and the World\'s lines', () => {
  it('says a line, keeps the dot until My Stall is opened', () => {
    const { shop, host, book } = setUp();
    shop.apply({ type: 'stallMessage', text: 'That stall is gone.' });
    expect(host.say).toHaveBeenCalledWith('That stall is gone.');
    book.apply({ type: 'stallNews', news: 'offer' });
    shop.apply({ type: 'stallNews', news: 'offer' });
    expect(book.news).toBe(true);
    expect(host.say).toHaveBeenLastCalledWith('You have a new offer on your stall. See My Stall.');
    shop.toggleMine();
    expect(host.send).toHaveBeenCalledWith({ op: 'mine' });
    expect(shop.mine.isOpen).toBe(true);
    expect(book.news).toBe(false);
    shop.toggleMine();
    expect(shop.mine.isOpen).toBe(false);
  });
});

describe('the look (owner 2026-12-19: the game buttons on the offer, set up and shop windows)', () => {
  const isGameArt = (b: HTMLButtonElement): boolean => b.classList.contains('hud-picture-button');

  it('draws Add Offer and Cancel of the offer window with the game art, in a bigger window', () => {
    const { shop, show, cardButton } = setUp();
    show();
    cardButton('offer');
    const pad = shop.offerPad.element;
    expect(button(pad, 'ok').classList.contains('hud-word-button')).toBe(true);
    expect(button(pad, 'ok').getAttribute('aria-label')).toBe('Add Offer');
    expect(isGameArt(button(pad, 'cancel'))).toBe(true);
    expect(button(pad, 'cancel').getAttribute('aria-label')).toBe('Cancel');
    expect(parseInt(pad.style.width, 10)).toBeGreaterThanOrEqual(520);
    expect(pad.querySelector('.stall-offer-item')?.textContent).toContain('Asking');
  });

  it('draws Set up and Cancel of the set up window with the game art, the stall keepers under a section title', () => {
    const { shop } = setUp({ registered: 2 });
    shop.setUp();
    const window = shop.setUpWindow.element;
    expect(button(window, 'ok').classList.contains('hud-word-button')).toBe(true);
    expect(isGameArt(button(window, 'cancel'))).toBe(true);
    expect(window.querySelector('.stall-section')?.textContent).toBe('Stall keeper');
    expect(parseInt(window.style.width, 10)).toBeGreaterThanOrEqual(420);
  });

  it("draws the shop's Set up stall with the game art", () => {
    const window = new VendorWindow(art, {} as unknown as VendorWindowActions, document);
    expect(window.element.querySelector('[data-button="set-up-stall"]')!.classList.contains('hud-word-button')).toBe(true);
  });

  it("puts the shop's Set up stall under the last row of the Sale List, inside the window, as wide as Reset and Chat", () => {
    const window = new VendorWindow(art, {} as unknown as VendorWindowActions, document);
    const stall = window.element.querySelector<HTMLElement>('[data-button="set-up-stall"]')!;
    const reset = window.element.querySelector<HTMLElement>('[data-id="WIDC_RESET"]') ?? window.element.querySelectorAll<HTMLElement>('.hud-picture-button')[2]!;
    expect(parseInt(stall.style.top, 10)).toBeGreaterThanOrEqual(424);
    expect(parseInt(window.element.style.height, 10)).toBeGreaterThanOrEqual(464 + 28);
    expect(stall.style.left).toBe(reset.style.left);
    expect(parseInt(stall.style.width, 10)).toBe(144);
  });
});
