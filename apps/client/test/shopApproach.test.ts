// @vitest-environment jsdom
// 2026-11-24 (owner, shop-chat-fixes): a click or tap on a seller asks for its shop within 20 m of the character, else walks
// there first and asks on arrival; another's shop window closes when the player moves, with the bag it opened.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddedMover, Vec3, WorldMessage } from '@flyffweb/protocol';
import type { UiArt } from '../src/world/hud/art';
import type { WindowFrame } from '../src/world/hud/frame';
import type { GameData } from '../src/world/gameData';
import type { Mover } from '../src/world/WorldState';
import { MAX_SHORT_STOPS, PersonalShop } from '../src/world/vendor/personalShop';
import type { ShopHost, VendorSend } from '../src/world/vendor/personalShop';
import { APPROACH_RANGE, SHOP_REACH, inShopReach } from '../src/world/vendor/vendorRules';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const SELF = 1;
const SELLER = 9300;
const OTHER = 9400;

/** What the shop reads of a mover: the rules' `dest` (a point or an object to walk to), its place, flying or dead. */
interface FakeMover {
  objectId: number;
  kind: 'player';
  isSelf: boolean;
  name: string;
  dest: { pos: Vec3 | null; targetId: number | null } | null;
  added: { objectId: number; player: { playerId: number; shopTitle: string } };
  act: { body: { pos: Vec3 }; isFlying(): boolean; isDie(): boolean };
}

function mover(objectId: number, pos: Vec3, isSelf = false): FakeMover {
  return {
    objectId, kind: 'player', isSelf, name: isSelf ? 'Webby' : `P${objectId}`, dest: null,
    added: { objectId, player: { playerId: objectId + 1, shopTitle: '' } },
    act: { body: { pos }, isFlying: () => false, isDie: () => false },
  };
}
const asMover = (m: FakeMover | undefined): Mover | undefined => m as unknown as Mover | undefined;

function setup(sellerAt: Vec3 = [110, 0, 100]) {
  const self = mover(SELF, [100, 0, 100], true);
  const movers = new Map<number, FakeMover>([[SELF, self], [SELLER, mover(SELLER, sellerAt)], [OTHER, mover(OTHER, [101, 0, 100])]]);
  const send = {
    open: vi.fn(), close: vi.fn(), register: vi.fn(), unregister: vi.fn(), query: vi.fn(), buy: vi.fn(), enterChat: vi.fn(),
    chat: vi.fn(), openChat: vi.fn(), closeChat: vi.fn(),
  } satisfies VendorSend;
  const bag = { isOpen: false, position: { x: 900, y: 80 }, scaledSize: { width: 240, height: 464 } };
  const walkTo = vi.fn((objectId: number) => { self.dest = { pos: null, targetId: objectId }; });
  const stopWalk = vi.fn(() => { self.dest = null; });
  const closeBag = vi.fn(() => { bag.isOpen = false; });
  const host: ShopHost = {
    doc: document, art, data: { texts: new Map(), itemProps: new Map() } as unknown as GameData, send,
    own: () => undefined, self: () => asMover(self), mover: (id) => asMover(movers.get(id)),
    say: vi.fn(), box: vi.fn(),
    inventory: {
      open: () => { bag.isOpen = true; }, close: closeBag, frame: bag as unknown as WindowFrame,
      reserve: vi.fn(), held: () => false, pick: vi.fn(),
    },
    busy: () => false, invalidNames: () => [], wordChange: (text) => text, tooltip: vi.fn(), card: vi.fn(),
    walkTo, stopWalk,
  };
  const shop = new PersonalShop(host);
  const layer = document.createElement('div');
  layer.append(...shop.elements);
  document.body.append(layer);
  const openShop = (objectId: number, title = 'Cheap potions here'): void => {
    shop.added({ objectId, player: { shopTitle: title } } as unknown as AddedMover);
  };
  openShop(SELLER);
  const items = (objectId: number): void => shop.apply(objectId, { type: 'pvendorItems', items: [], chatting: false } as WorldMessage);
  return { shop, self, movers, send, bag, walkTo, stopWalk, closeBag, openShop, items };
}

// jsdom draws nothing: the windows' and balloons' text measures fall back to their sizes without a canvas
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

describe('the reach of a seller (SHOP_REACH)', () => {
  it('is 20 m from the character in 3-D, as the mover menu; the walk stops 4 m inside it', () => {
    expect(SHOP_REACH).toBe(20);
    expect(APPROACH_RANGE).toBe(16);
    expect(inShopReach([0, 0, 0], [19.9, 0, 0])).toBe(true);
    expect(inShopReach([0, 0, 0], [20, 0, 0])).toBe(false);
    expect(inShopReach([0, 0, 0], [12, 12, 12])).toBe(false); // 20.8 m with the height
  });
});

describe('a press on a seller (request)', () => {
  it('within reach: the walk stopped, then QUERY_PVENDOR_ITEM, whatever the camera', () => {
    const { shop, send, stopWalk, walkTo } = setup([115, 0, 100]);
    expect(shop.press(SELLER, false)).toBe(true);
    expect(stopWalk).toHaveBeenCalledOnce();
    expect(send.query).toHaveBeenCalledWith(SELLER);
    expect(walkTo).not.toHaveBeenCalled();
    expect(shop.approachingId).toBeNull();
  });

  it('Alt held, the own mover, a player without a shop, or an item up: not asked', () => {
    const { shop, send, walkTo } = setup();
    expect(shop.press(SELLER, true)).toBe(false);
    expect(shop.request(SELF)).toBe(false);
    expect(shop.request(OTHER)).toBe(false);
    expect(send.query).not.toHaveBeenCalled();
    expect(walkTo).not.toHaveBeenCalled();
  });

  it('out of reach: the character walks to it (arrival range 16) and asks once the walk has arrived within reach', () => {
    const { shop, self, send, walkTo } = setup([140, 0, 100]);
    expect(shop.request(SELLER)).toBe(true);
    expect(walkTo).toHaveBeenCalledWith(SELLER, APPROACH_RANGE);
    expect(send.query).not.toHaveBeenCalled();
    expect(shop.approachingId).toBe(SELLER);
    // on the way: nothing asked, nothing walked again
    self.act.body.pos = [118, 0, 100];
    shop.stepApproach();
    expect(send.query).not.toHaveBeenCalled();
    // in reach but still walking (the rules stop it at the arrival range): still nothing
    self.act.body.pos = [123, 0, 100];
    shop.stepApproach();
    expect(send.query).not.toHaveBeenCalled();
    // arrived: ClearDestObj; the query goes, once
    self.act.body.pos = [124, 0, 100];
    self.dest = null;
    shop.stepApproach();
    shop.stepApproach();
    expect(send.query).toHaveBeenCalledOnce();
    expect(send.query).toHaveBeenCalledWith(SELLER);
    expect(shop.approachingId).toBeNull();
    expect(walkTo).toHaveBeenCalledOnce();
  });

  it('a walk a wall ended short goes again, and is given up after a few tries', () => {
    const { shop, self, send, walkTo } = setup([160, 0, 100]);
    shop.request(SELLER);
    for (let i = 0; i < MAX_SHORT_STOPS; i++) {
      shop.stepApproach(); // walking
      self.dest = null; // the wall's ClearDest
      shop.stepApproach(); // walks again
      expect(shop.approachingId).toBe(SELLER);
    }
    expect(walkTo).toHaveBeenCalledTimes(1 + MAX_SHORT_STOPS);
    shop.stepApproach();
    self.dest = null;
    shop.stepApproach();
    expect(shop.approachingId).toBeNull();
    expect(send.query).not.toHaveBeenCalled();
  });

  it('ends when the walk is taken by something else, the shop shuts, the seller goes, or it is cancelled', () => {
    const { shop, self, movers, send, openShop } = setup([140, 0, 100]);
    shop.request(SELLER);
    self.dest = { pos: [90, 0, 90], targetId: null }; // a tap on the ground
    shop.stepApproach();
    expect(shop.approachingId).toBeNull();

    shop.request(SELLER);
    self.dest = { pos: null, targetId: OTHER }; // a skill's walk to its target
    shop.stepApproach();
    expect(shop.approachingId).toBeNull();

    shop.request(SELLER);
    openShop(SELLER, ''); // the seller shut its shop
    shop.stepApproach();
    expect(shop.approachingId).toBeNull();

    openShop(SELLER);
    shop.request(SELLER);
    movers.delete(SELLER); // gone from view
    shop.stepApproach();
    expect(shop.approachingId).toBeNull();

    movers.set(SELLER, mover(SELLER, [140, 0, 100]));
    shop.request(SELLER);
    shop.cancelApproach(); // a press in the world, a move key, the joystick
    self.dest = null;
    self.act.body.pos = [125, 0, 100];
    shop.stepApproach();
    expect(shop.approachingId).toBeNull();
    expect(send.query).not.toHaveBeenCalled();
  });

  it('the shop window opening ends the walk to another seller', () => {
    const { shop, items } = setup([140, 0, 100]);
    shop.request(SELLER);
    items(SELLER);
    expect(shop.browsing).toBe(true);
    expect(shop.approachingId).toBeNull();
  });
});

describe('the player moves with another shop open (moved)', () => {
  it('the shop window closes with its PVENDOR_CLOSE, and the bag the shop opened with it', () => {
    const { shop, send, bag, closeBag, items } = setup();
    expect(bag.isOpen).toBe(false);
    items(SELLER);
    expect(shop.isOpen).toBe(true);
    expect(bag.isOpen).toBe(true);
    shop.moved();
    expect(shop.isOpen).toBe(false);
    expect(send.close).toHaveBeenCalledWith(SELLER);
    expect(closeBag).toHaveBeenCalledOnce();
    // asked again at once: the browsed shop was let go
    expect(shop.request(SELLER)).toBe(true);
  });

  it('a bag the player had open before stays; and one shut and opened again by the player too', () => {
    const { shop, send, bag, closeBag, items } = setup();
    bag.isOpen = true;
    items(SELLER);
    shop.moved();
    expect(send.close).toHaveBeenCalledWith(SELLER);
    expect(closeBag).not.toHaveBeenCalled();
    expect(bag.isOpen).toBe(true);

    bag.isOpen = false;
    items(SELLER);
    bag.isOpen = false; // the player shut the bag...
    shop.frame({} as never, new DOMRect(), new DOMRect(), () => null);
    bag.isOpen = true; // ...and opened it again
    shop.moved();
    expect(closeBag).not.toHaveBeenCalled();
  });

  it('the shop shut by its own close button leaves the bag, as Neuz does', () => {
    const { shop, send, bag, closeBag, items } = setup();
    items(SELLER);
    shop.window.close();
    expect(send.close).toHaveBeenCalledWith(SELLER);
    expect(bag.isOpen).toBe(true);
    shop.moved();
    expect(closeBag).not.toHaveBeenCalled();
  });
});

describe('the balloon', () => {
  it("is its seller's for a pick off the phone (signAt), the own one left out", () => {
    const { shop, openShop } = setup();
    openShop(SELF, 'My own shop');
    const sign = (id: number) => document.querySelector<HTMLElement>(`.vendor-sign[data-object-id="${id}"]`)!;
    for (const id of [SELLER, SELF]) {
      sign(id).hidden = false;
      sign(id).getBoundingClientRect = () => new DOMRect(100, 50, 160, 32);
    }
    expect(shop.signAt(120, 60)).toBe(SELLER);
    expect(shop.signAt(99, 60)).toBeNull();
    sign(SELLER).hidden = true;
    expect(shop.signAt(120, 60)).toBeNull();
  });
});
