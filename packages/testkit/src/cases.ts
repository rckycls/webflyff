// custom (owner 2026-12-19): case opening's SNAPSHOTTYPE_CASE as the World's patch writes it (`CUser::AddCaseList` /
// `AddCaseState`, outer repo patches/2026-12-19-case-opening.patch), in the order of the reader (`@flyffweb/protocol`
// world/cases.ts).

import { ArWriter, CaseMessageType } from '@flyffweb/protocol';
import type { CaseMessage, CaseSummary } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

const summary = (w: ArWriter, c: CaseSummary): ArWriter => w.string(c.name).u32(c.picture).u16(c.price);

export function writeCaseList(objectId: number, cases: CaseSummary[]): ScriptMessage {
  const w = new ArWriter().u8(0).u8(cases.length);
  for (const c of cases) summary(w.string(c.id), c);
  return { objectId, type: CaseMessageType.CASE, fields: w.toBytes() };
}

export function writeCaseState(objectId: number, s: CaseMessage): ScriptMessage {
  if (s.type !== 'caseState') return writeCaseList(objectId, s.cases);
  const w = new ArWriter().u8(1).u8(s.result).string(s.id).u8(s.detail === null ? 0 : 1);
  if (s.detail !== null) {
    summary(w, s.detail);
    for (const weight of s.detail.weights) w.u16(weight);
    w.u16(s.detail.prizes.length);
    for (const prize of s.detail.prizes) w.u32(prize.item).u16(prize.num).u8(prize.tier).u8(prize.up ?? 0).u8(prize.upMax ?? 0);
  }
  w.u32(s.won?.item ?? 0).u16(s.won?.num ?? 0).u8(s.won?.tier ?? 0).u8(s.won?.up ?? 0);
  return { objectId, type: CaseMessageType.CASE, fields: w.toBytes() };
}
