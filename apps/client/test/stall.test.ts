// custom (owner 2026-12-16, vendor-stall): the stall packets as the World writes and reads them
// (WORLDSERVER/StallMng.cpp, patches/2026-12-16-vendor-stall.patch in the outer repo), and the book of what was sent.
import { describe, expect, it } from 'vitest';
import {
  ArReader, ArWriter, DPID_UNKNOWN, StallMessageType, WORLD_READERS, decodeWorldPacket, encodeStall, readStall,
} from '@flyffweb/protocol';
import type { StallMessage, StallOp } from '@flyffweb/protocol';
import { writeItemElem } from '@flyffweb/testkit';
import { StallBook } from '../src/world/stall/stallBook';

const read = (w: ArWriter): StallMessage => {
  const r = new ArReader(w.toBytes());
  const value = readStall(r);
  r.expectEnd();
  return value;
};

const item = { objectId: 4, itemId: 2800, count: 20 };

/** `WriteGoods`: BYTE n, n x (BYTE slot, CItemElem, WORD left, DWORD price, BYTE currency). */
function goods(w: ArWriter): ArWriter {
  w.u8(1).u8(3);
  writeItemElem(w, item);
  return w.u16(12).u32(3_000_000_000).u8(2);
}

const added: StallMessage = {
  type: 'stallAdd',
  stall: {
    stallId: 7, owner: 'Ana', title: 'Cheap potions', pos: [100, 5.5, 200], angle: 90, avatar: 0,
    look: {
      sex: 1, hairMesh: 4, headMesh: 2, hairColor: 0xff112233,
      worn: [{ part: 2, itemId: 510, flag: 0 }],
    },
  },
};

describe('the stall snapshot', () => {
  it('reads a figure with its title and look, and its removal', () => {
    const w = new ArWriter().u8(1).u32(7).string('Ana').string('Cheap potions').f32(100).f32(5.5).f32(200).f32(90).u32(0)
      .u8(1).u32(4).u32(2).u32(0xff112233).u8(1).u8(2).u16(510).u8(0);
    expect(read(w)).toEqual(added);
    expect(read(new ArWriter().u8(2).u32(7))).toEqual({ type: 'stallRemove', stallId: 7 });
  });

  it("reads a stall's items", () => {
    expect(read(goods(new ArWriter().u8(3).u32(7).string('Ana').string('Cheap potions')))).toEqual({
      type: 'stallItems', stallId: 7, owner: 'Ana', title: 'Cheap potions',
      goods: [{ slot: 3, item, count: 12, price: 3_000_000_000, currency: 2 }],
    });
  });

  it("reads the own stall's state: items, money, sales and offers", () => {
    const w = goods(new ArWriter().u8(4).u8(1).string('').i32(3600).u8(8))
      .i64(5_000_000_000n).i32(40).i32(7)
      .u8(1).u32(2800).u16(5).u32(120).u8(0).string('Ben').u32(1_800_000_000)
      .u16(1).u8(3).string('Cy').u8(1).u32(1000).u32(2).u32(3).u32(1_800_000_100);
    expect(read(w)).toEqual({
      type: 'stallMine',
      mine: {
        state: 'open', character: '', secondsLeft: 3600, slots: 8,
        goods: [{ slot: 3, item, count: 12, price: 3_000_000_000, currency: 2 }],
        penya: 5_000_000_000, perin: 40, chips: 7,
        sales: [{ itemId: 2800, count: 5, price: 120, currency: 0, buyer: 'Ben', at: 1_800_000_000 }],
        offers: [{ slot: 3, buyer: 'Cy', online: true, penya: 1000, perin: 2, chips: 3, at: 1_800_000_100 }],
      },
    });
  });

  it('reads no stall, a closed one, and one of another character', () => {
    const none = (state: number, character: string): ArWriter =>
      new ArWriter().u8(4).u8(state).string(character).i32(-1).u8(20).u8(0).i64(0n).i32(0).i32(0).u8(0).u16(0);
    expect(read(none(0, ''))).toMatchObject({ mine: { state: 'none', secondsLeft: -1 } });
    expect(read(none(2, ''))).toMatchObject({ mine: { state: 'closed' } });
    expect(read(none(3, 'Ana'))).toMatchObject({ mine: { state: 'other', character: 'Ana' } });
  });

  it('reads a line and the two kinds of news', () => {
    expect(read(new ArWriter().u8(5).string('That stall is gone.'))).toEqual({ type: 'stallMessage', text: 'That stall is gone.' });
    expect(read(new ArWriter().u8(6).u8(1))).toEqual({ type: 'stallNews', news: 'offer' });
    expect(read(new ArWriter().u8(6).u8(2))).toEqual({ type: 'stallNews', news: 'sale' });
  });

  it('is registered with the world readers', () => {
    expect(StallMessageType.STALL).toBe(0x9a40);
    expect(WORLD_READERS.has(StallMessageType.STALL)).toBe(true);
  });
});

describe('the stall packet', () => {
  const sent = (op: number, fields: (w: ArWriter) => ArWriter = (w) => w): Uint8Array =>
    fields(new ArWriter().u32(DPID_UNKNOWN).u32(0x8fff01d0).u8(op)).toBytes();

  const ops: [StallOp, Uint8Array][] = [
    [{ op: 'setUp', title: 'Cheap potions', avatarItem: 20790 }, sent(1, (w) => w.string('Cheap potions').u32(20790))],
    [{ op: 'view', stallId: 7 }, sent(2, (w) => w.u32(7))],
    [{ op: 'buy', stallId: 7, slot: 3, itemId: 2800, count: 5, price: 900, currency: 2 },
      sent(3, (w) => w.u32(7).u8(3).u32(2800).u16(5).u32(900).u8(2))],
    [{ op: 'offer', stallId: 7, slot: 3, itemId: 2800, penya: 1000, perin: 2, chips: 3 },
      sent(4, (w) => w.u32(7).u8(3).u32(2800).u32(1000).u32(2).u32(3))],
    [{ op: 'mine' }, sent(5)],
    [{ op: 'collect' }, sent(6)],
    [{ op: 'takeDown' }, sent(7)],
    [{ op: 'takeBack', slot: 3 }, sent(8, (w) => w.u8(3))],
    [{ op: 'open' }, sent(9)],
  ];

  it.each(ops)('writes $op as the World reads it, and reads it back', (op, bytes) => {
    expect(encodeStall(op)).toEqual(bytes);
    const r = new ArReader(bytes);
    r.u32();
    const type = r.u32();
    expect(decodeWorldPacket(bytes)).toEqual({ type: 'stallRequest', request: op });
    expect(type).toBe(0x8fff01d0);
  });

  it('refuses a slot, a count or an amount that does not fit its field', () => {
    expect(() => encodeStall({ op: 'takeBack', slot: 20 })).toThrow(RangeError);
    expect(() => encodeStall({ op: 'buy', stallId: 7, slot: 0, itemId: 1, count: 0, price: 1, currency: 0 })).toThrow(RangeError);
    expect(() => encodeStall({ op: 'offer', stallId: 7, slot: 0, itemId: 1, penya: -1, perin: 0, chips: 0 })).toThrow(RangeError);
  });
});

describe('StallBook', () => {
  const figure = added.type === 'stallAdd' ? added.stall : undefined;

  it('keeps the figures by their stall, the newest of each', () => {
    const book = new StallBook();
    book.apply(added);
    book.apply({ type: 'stallAdd', stall: { ...figure!, stallId: 8 } });
    book.apply({ type: 'stallAdd', stall: { ...figure!, title: 'Dearer potions' } });
    expect(book.stalls().map((s) => [s.stallId, s.title])).toEqual([[7, 'Dearer potions'], [8, 'Cheap potions']]);
    book.apply({ type: 'stallRemove', stallId: 7 });
    expect(book.stalls().map((s) => s.stallId)).toEqual([8]);
  });

  it('drops the figures on a map change and keeps the own state', () => {
    const book = new StallBook();
    expect(book.mine()).toBeNull();
    const mine = {
      state: 'open' as const, character: '', secondsLeft: -1, slots: 20, goods: [], penya: 0, perin: 0, chips: 0, sales: [], offers: [],
    };
    book.apply(added);
    book.apply({ type: 'stallMine', mine });
    book.clear();
    expect(book.stalls()).toEqual([]);
    expect(book.mine()).toEqual(mine);
  });
});
