// 2026-12-03 (skill-states, owner: "Sneaker skill is not working. Check skills that stuns, roots or sleeps or anything
// that disables mobs or other players if it works", "Dark Illusion not turning invisible"): the parts of a mover's
// parameters that disable it or hide it, which Neuz keeps for every mover in view and the browser kept for the own
// mover only (`OwnState`'s numbers):
//
//   m_adjParamAry[ DST_CHRSTATE ]   the CHS_* bits: CHS_STUN, CHS_INVISIBILITY (Dark Illusion), CHS_LOOT (Ultimate
//                                   Defense), CHS_SETSTONE (Stone Feet), CHS_SILENT (Silence) ...
//   m_chgParamAry[ DST_SPEED ]      a count of the stops (Sneaker, Rooting, Satanology: DST_SPEED with no adjustment),
//                                   `GetSpeed` 0 while any is on (MoverParam.cpp:3299-3305)
//
//   CDPClient::OnSetDestParam        Neuz/DPClient.cpp:3266-3276    SETDESTPARAM, to every client in view of the mover
//   CDPClient::OnResetDestParam      DPClient.cpp:3278-3288         RESETDESTPARAM
//   CDPClient::OnResetDestParamSync  DPClient.cpp:3290-3301         RESETDESTPARAM_SYNC (DST_SPEED's end)
//   CMover::SetDestParam             _Common/MoverParam.cpp:2471-2539
//   CMover::ResetDestParam           MoverParam.cpp:2544-2731
//   CMover::ResetDestParamSync       MoverParam.cpp:2734-2757
//   CMover::ApplyParam               _Common/MoverActEvent.cpp:205-437, an ADD_OBJ's buff (CBuffSkill::Apply, buff.cpp:458-468)
//
// The World sends the live changes itself: a skill's `ApplyParam( ..., bSend = TRUE )` (Ctrl.cpp:1218-1229) sends
// SETDESTPARAM for DST_SPEED and the plain CHS_* bits, `SetDarkCover` (MoverParam.cpp:2007-2025) SETDESTPARAM of
// CHS_INVISIBILITY, `SetStun` (:2028-2056) SETSTUN; the skill's end (`OnEndSkillState`, MoverSkill.cpp:1115-1120)
// RESETDESTPARAM, or RESETDESTPARAM_SYNC for DST_SPEED (`__SPEED_SYNC_0108`). A DST_SPEED adjustment of another mover
// (Quick Step, a slow of 1 to 10 %) is not kept: the browser's run of another player is its table speed (and its ground
// mount's), and the slows disable nothing.

import { Dst } from './params';

/** The `CHS_*` bits of `DST_CHRSTATE` (`Resource/defineAttribute.h:169-192`) the browser reads or sets. */
export const Chs = {
  STUN: 0x00000008,
  DARK: 0x00000100,
  INVISIBILITY: 0x00000400,
  POISON: 0x00000800,
  SLOW: 0x00001000,
  BLEEDING: 0x00008000,
  SILENT: 0x00010000,
  LOOT: 0x00080000,
  SETSTONE: 0x00100000,
} as const;

/**
 * `CMover::m_dwFlag`'s bans (`_Common/MoverMsg.h:193-197`): no move, no attack (a swing, a shot, a skill), no item;
 * `MVRF_NOACTION` all three, a stun's (`OBJMSG_STUN`, `ActionMoverMsg.cpp:229`).
 */
export const Mvrf = {
  NOMOVE: 0x00000100,
  NOATTACK: 0x00000200,
  NOUSERITEM: 0x00000400,
  NOACTION: 0x00000700,
} as const;

/** `NULL_CHGPARAM` (`_Common/Mover.h:109`): no change, `m_chgParamAry`'s empty value. */
export const NULL_CHGPARAM = 0x7fffffff;
/** `NULL_ID` (-1 as an `int`): a `=` cell of the tables, and no state. */
const NULL_ID = -1;
/** `MAX_ADJPARAMARY` (`Resource/defineAttribute.h:346`): the parameters `m_adjParamAry` has (a larger one is a compound). */
const MAX_ADJPARAMARY = 94;
/** `RANK_MIDBOSS`, `RANK_SUPER` (`Resource/defineAttribute.h:163-165`). */
const RANK_MIDBOSS = 5;
const RANK_SUPER = 7;

/** What a mover keeps of its parameters for its states (`ActionMover`, which the rules read them on). */
export interface ChrParams {
  /** `m_adjParamAry[ DST_CHRSTATE ]`: the `CHS_*` bits. */
  chrState: number;
  /** `m_chgParamAry[ DST_SPEED ]` as a count: 0 is `NULL_CHGPARAM`, any more a stop. */
  speedStops: number;
}

/**
 * `CMover::SetDestParam( nDst, nAdj, nChg )` (`MoverParam.cpp:2471-2533`) for the states: `DST_CHRSTATE` turns its bits on
 * (`|=`, :2477-2489; `NULL_ID` none); `DST_SPEED` with no adjustment and a change counts a stop (:2518-2528). Anything
 * else is not kept here.
 */
export function setDestParam(p: ChrParams, dst: number, adj: number, chg: number): void {
  if (dst < 0 || dst >= MAX_ADJPARAMARY) return;
  if (adj !== 0) {
    if (dst === Dst.CHRSTATE && adj !== NULL_ID) p.chrState = (p.chrState | adj) >>> 0;
  } else if (chg !== NULL_CHGPARAM && dst === Dst.SPEED) {
    p.speedStops++;
  }
}

/**
 * `CMover::ResetDestParam( nDst, nAdj )` (`MoverParam.cpp:2697-2717`): `DST_CHRSTATE` turns its bits off (`&= ~`); for
 * no adjustment, `DST_SPEED`'s count goes down one (`NULL_CHGPARAM` at 0).
 */
export function resetDestParam(p: ChrParams, dst: number, adj: number): void {
  if (dst < 0 || dst >= MAX_ADJPARAMARY) return;
  if (adj !== 0) {
    if (dst === Dst.CHRSTATE) p.chrState = (p.chrState & ~adj) >>> 0;
  } else if (dst === Dst.SPEED && p.speedStops > 0) {
    p.speedStops--;
  }
}

/**
 * `CMover::ResetDestParamSync( DST_SPEED, nAdj, nTotal )` (`MoverParam.cpp:2734-2757`), the client's: the total
 * adjustment is the World's (not kept here), and for no adjustment the count goes down one.
 */
export function resetDestParamSync(p: ChrParams, dst: number, adj: number): void {
  if (dst === Dst.SPEED && adj === 0 && p.speedStops > 0) p.speedStops--;
}

/** A skill level's or an item's parameters (`AddSkillProp`, `ItemProp`): -1 for none, as the catalog keeps a `=`. */
export interface BuffLevelParams {
  destParams?: readonly number[];
  adjParams?: readonly number[];
  chgParams?: readonly number[];
}

/**
 * `CMover::ApplyParam( ..., bSend = FALSE )` (`MoverActEvent.cpp:205-437`) for the states, what Neuz does with each buff
 * of an ADD_OBJ (`CBuffMgr::Process` -> `IBuff::Process` -> `CBuffSkill::Apply`, `buff.cpp:179-197`, :458-468) of a mover
 * of rank `rank` (`dwClass`). For its two parameters:
 * - `DST_CHRSTATE`: `CHS_INVISIBILITY` is `SetDarkCover`'s bit; else `CHS_STUN` `SetStun`'s, which a `RANK_SUPER` or
 *   `RANK_MIDBOSS` takes not (MoverParam.cpp:2033-2034), and `stun` is then true for the caller's `OBJMSG_STUN`; else
 *   `CHS_POISON`, `CHS_DARK`, `CHS_BLEEDING` their own bit; else the bits as they are, but `CHS_SLOW` not on a
 *   `RANK_MIDBOSS` (:301-304);
 * - `DST_SPEED`: `SetDestParam` for any but a `RANK_MIDBOSS` or `RANK_SUPER` (:415-428), a stop for no adjustment.
 * A level with no parameters (a skill the catalog lacks) changes nothing.
 */
export function applyBuffParams(p: ChrParams, params: BuffLevelParams, rank: number): { stun: boolean } {
  let stun = false;
  for (let i = 0; i < 2; i++) {
    const dst = params.destParams?.[i] ?? NULL_ID;
    const adj = params.adjParams?.[i] ?? 0;
    const chg = params.chgParams?.[i] ?? NULL_ID;
    if (dst === Dst.CHRSTATE) {
      if (adj & Chs.INVISIBILITY) setDestParam(p, dst, Chs.INVISIBILITY, NULL_CHGPARAM);
      else if (adj & Chs.STUN) {
        if (rank === RANK_SUPER || rank === RANK_MIDBOSS) continue;
        setDestParam(p, dst, Chs.STUN, NULL_CHGPARAM);
        stun = true;
      } else if (adj & Chs.POISON) setDestParam(p, dst, Chs.POISON, NULL_CHGPARAM);
      else if (adj & Chs.DARK) setDestParam(p, dst, Chs.DARK, NULL_CHGPARAM);
      else if (adj & Chs.BLEEDING) setDestParam(p, dst, Chs.BLEEDING, NULL_CHGPARAM);
      else if (!((adj & Chs.SLOW) && rank === RANK_MIDBOSS)) setDestParam(p, dst, adj, NULL_CHGPARAM);
    } else if (dst === Dst.SPEED) {
      if (rank !== RANK_MIDBOSS && rank !== RANK_SUPER) setDestParam(p, dst, adj, chg);
    }
  }
  return { stun };
}
