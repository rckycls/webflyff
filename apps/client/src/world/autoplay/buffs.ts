/**
 * custom (owner 2026-11-15): Auto Play's buff list (docs/superpowers/specs/2026-11-15-auto-play-design.md, 6.7): an entry
 * is recast when its buff is missing or has under 10 s left. A buff is keyed as `CBuffMgr` keys it (`wType`, `wId`):
 * a skill's by its skill id, an item's by its item index (buffs.ts).
 */
import { BUFF_ITEM, BUFF_ITEM2, BUFF_SKILL } from '../buffs';
import type { BuffShown } from '../buffs';
import type { BuffEntry } from './settings';

/** Recast under this much left (ms). */
export const BUFF_RECAST_MS = 10_000;

/** `DST_HP`, `DST_MP`, `DST_FP` (Resource/defineAttribute.h): a heal's effects, not a buff's (buffs.ts `NOT_SET`). */
const HEALS = new Set([38, 39, 40]);

/** Whether an item is one the buff list offers: not worn (`dwParts` none) and with an effect that is not a heal. */
export function isBuffItemProp(prop: { part: number; destParams: readonly number[] }): boolean {
  return prop.part < 0 && prop.destParams.some((dst) => dst > 0 && !HEALS.has(dst));
}

/** The buff an entry gives: a skill slot's by its skill id (`skillIdOf`), an item's by its index; null when unknown. */
export function buffOf(e: BuffEntry, skillIdOf: (skillIndex: number) => number | undefined): { buffType: number; id: number } | null {
  if (e.kind === 'item') return { buffType: BUFF_ITEM, id: e.index };
  const id = skillIdOf(e.index);
  return id === undefined ? null : { buffType: BUFF_SKILL, id };
}

/** Whether the item's buff (`BUFF_ITEM` or `BUFF_ITEM2`) is on. */
export function itemBuffOn(buffs: readonly BuffShown[], itemIndex: number): boolean {
  return buffs.some((b) => b.id === itemIndex && (b.buffType === BUFF_ITEM || b.buffType === BUFF_ITEM2));
}

/**
 * Whether a buff is due for its recast: missing, or ending within 10 s (an endless one never). 2026-12-02 (autoplay-rm,
 * owner: Geburah Tiphreth "over and over"): a buff shorter than 40 s within a quarter of its length, so that one of 20 s
 * (Geburah Tiphreth's) is not cast again half-way through, nor one of 10 s or less at once and for ever.
 */
export function buffDue(on: BuffShown | undefined): boolean {
  return on === undefined || (on.totalMs > 0 && on.leftMs < Math.min(BUFF_RECAST_MS, on.totalMs / 4));
}

/**
 * 2026-12-03 (autoplay-support-16): the NPC buffer's event buffs (`SI_GEN_EVE_*`, `Resource/defineSkill.h:243-246`, the
 * town's Buff Pang gives them), by the Assist skill each stands for. They are buffs of other ids, and the World refuses
 * the Assist's own skill on a mover that has one (`__NPC_BUFF`, `CMover::DoUseSkill`, `_Common/MoverSkill.cpp`), telling
 * only that mover (`TID_GAME_NPCBUFF_FAILED`): the bot saw its buff missing and cast it again every 3 s for an hour.
 */
const EVENT_TWINS: ReadonlyMap<number, number> = new Map([
  [114, 317], // SI_ASS_CHEER_QUICKSTEP, SI_GEN_EVE_QUICKSTEP
  [20, 318], // SI_ASS_CHEER_HASTE, SI_GEN_EVE_HASTE
  [49, 319], // SI_ASS_CHEER_HEAPUP, SI_GEN_EVE_HEAPUP
  [116, 320], // SI_ASS_CHEER_ACCURACY, SI_GEN_EVE_ACCURACY
]);

/**
 * Whether the buff of skill `skillId` is due on a mover with `buffs` (`buffDue`). 2026-12-03 (autoplay-support-16): never
 * while the event buff standing for it is on (`EVENT_TWINS`), which the World does not let it go over.
 */
export function skillBuffDue(buffs: readonly BuffShown[], skillId: number): boolean {
  const twin = EVENT_TWINS.get(skillId);
  if (twin !== undefined && buffs.some((b) => b.buffType === BUFF_SKILL && b.id === twin)) return false;
  return buffDue(buffs.find((b) => b.buffType === BUFF_SKILL && b.id === skillId));
}

/** The first entry whose buff is missing or ending (`buffDue`, a skill's `skillBuffDue`), and that can be used now. */
export function pickBuff(list: readonly BuffEntry[], buffs: readonly BuffShown[],
  of: (e: BuffEntry) => { buffType: number; id: number } | null, usable: (e: BuffEntry) => boolean, _now: number): BuffEntry | null {
  for (const entry of list) {
    const key = of(entry);
    if (key === null) continue;
    const due = key.buffType === BUFF_SKILL ? skillBuffDue(buffs, key.id)
      : buffDue(buffs.find((b) => b.id === key.id && (b.buffType === key.buffType || (key.buffType === BUFF_ITEM && b.buffType === BUFF_ITEM2))));
    if (due && usable(entry)) return entry;
  }
  return null;
}
