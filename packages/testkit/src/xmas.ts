// custom (owner 2026-12-12/13): the Christmas exchange's XMAS_STATE snapshot as the World's patch writes it
// (`CUser::AddXmasState`, outer repo patches/2026-12-14-christmas-exchange.patch), in the order of the reader
// (`@flyffweb/protocol` world/xmas.ts).

import { ArWriter, XmasMessageType } from '@flyffweb/protocol';
import type { XmasState } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** XMAS_STATE: the answer to a press, with the board or without. */
export function writeXmasState(objectId: number, s: XmasState): ScriptMessage {
  const w = new ArWriter().u8(s.result).u32(s.item).i32(s.num).u8(s.board === null ? 0 : 1);
  if (s.board !== null) {
    const b = s.board;
    w.i32(b.rerolls).i32(b.dropsLeft).i32(b.closeLeft);
    for (const kind of b.kinds) w.u32(kind);
    for (const chance of b.chances) w.u8(chance);
    for (const offer of b.offers) {
      w.u32(offer.serial).u32(offer.item).u16(offer.num).u8(offer.tier);
      for (const price of offer.price) w.u16(price);
    }
    w.u8(b.tasks.length);
    for (const task of b.tasks) w.u16(task.quest).u8(task.state).u16(task.count).u16(task.need);
  }
  return { objectId, type: XmasMessageType.XMAS_STATE, fields: w.toBytes() };
}
