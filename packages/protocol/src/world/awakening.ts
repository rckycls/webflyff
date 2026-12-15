// An item's awakening (`m_iRandomOptItemId`, randomoption.cpp): its options, and their wording as Neuz's item tooltip has it
// (WndManager.cpp). Moved here from the client's world/items/itemTooltip.ts on 2026-12-10, so that the website's Discord
// #gm-trades posts say the same; the client's tooltip still gives these names to the rest of the client.

// ---- the DST names (g_DstString, :4338-4451, without __NEWWPN1024) and IsDst_Rate (:4453-4518) --------------------

/** [dst, TID, rate]: generated from the C++ tables; a DST listed twice keeps its first entry, as FindDstString does. */
const DST_TABLE: ReadonlyArray<readonly [number, string, boolean]> = [
  [1, 'TID_TOOLTIP_STR', false], [2, 'TID_TOOLTIP_DEX', false], [3, 'TID_TOOLTIP_INT', false], [4, 'TID_TOOLTIP_STA', false],
  [11, 'TID_TOOLTIP_SPEED', true], [12, 'TID_TOOLTIP_ABILITYMIN', false], [13, 'TID_TOOLTIP_ABILITYMAX', false],
  [24, 'TID_TOOLTIP_ATKSPEED', true], [26, 'TID_TOOLTIP_DEFENCE', false], [27, 'TID_TOOLTIP_DEFMAGIC', false],
  [28, 'TID_TOOLTIP_DEFELECTRICITY', false], [10002, 'TID_TOOLTIP_DEFALLELEMETAL', false], [30, 'TID_TOOLTIP_DEFFIFE', false],
  [31, 'TID_TOOLTIP_DEFWIND', false], [32, 'TID_TOOLTIP_DEFWATER', false], [33, 'TID_TOOLTIP_DEFEARTH', false],
  [35, 'TID_TOOLTIP_MAXHP', false], [36, 'TID_TOOLTIP_MAXMP', false], [37, 'TID_TOOLTIP_MAXFP', false],
  [38, 'TID_TOOLTIP_HP', false], [39, 'TID_TOOLTIP_MP', false], [40, 'TID_TOOLTIP_FP', false],
  [41, 'TID_TOOLTIP_HPRECOVERY', false], [42, 'TID_TOOLTIP_MPRECOVERY', false], [43, 'TID_TOOLTIP_FPRECOVERY', false],
  [10007, 'TID_TOOLTIP_HPRECOVERYRATE', true], [10008, 'TID_TOOLTIP_MPRECOVERYRATE', true],
  [10009, 'TID_TOOLTIP_FPRECOVERYRATE', true], [10012, 'TID_TOOLTIP_ALL_RECOVERY', false],
  [10013, 'TID_TOOLTIP_ALL_RECOVERY_RATE', true], [44, 'TID_TOOLTIP_KILL_HP', false], [45, 'TID_TOOLTIP_KILL_MP', false],
  [46, 'TID_TOOLTIP_KILL_FP', false], [10014, 'TID_TOOLTIP_KILL_ALL', false], [10015, 'TID_TOOLTIP_KILL_HP_RATE', true],
  [10016, 'TID_TOOLTIP_KILL_MP_RATE', true], [10017, 'TID_TOOLTIP_KILL_FP_RATE', true],
  [10018, 'TID_TOOLTIP_KILL_ALL_RATE', true], [10019, 'TID_TOOLTIP_ALL_DEC_RATE', true], [47, 'TID_TOOLTIP_HITRATE', true],
  [63, 'TID_TOOLTIP_CHRDMG', false], [64, 'TID_TOOLTIP_CHRSTATE', false], [65, 'TID_TOOLTIP_PARRY', false],
  [66, 'TID_TOOLTIP_ATKPOWER', true], [68, 'TID_TOOLTIP_JUMPING', false], [14, 'TID_GAME_TOOLTIP_BLOCK', true],
  [8, 'TID_GAME_TOOLTIP_BLOCKRANGE', true], [10003, 'TID_GAME_TOOLTIPALLSTAT', false],
  [52, 'TID_TOOLTIP_DST_HP_MAX_RATE', true], [62, 'TID_GAME_TOOLTIPCONDITIONRATE', false],
  [72, 'TID_TOOLTIP_DST_ADJDEF_RATE', true], [53, 'TID_TOOLTIP_DST_MP_MAX_RATE', true], [54, 'TID_TOOLTIP_DST_FP_RATE', true],
  [9, 'TID_TOOLTIP_DST_CRITICAL_RATE', true], [55, 'TID_TOOLTIP_DST_CHR_WEAEATKCHANGE', false],
  [15, 'TID_TOOLTIP_DST_MASTRY_EARTH', true], [17, 'TID_TOOLTIP_DST_MASTRY_FIRE', true],
  [18, 'TID_TOOLTIP_DST_MASTRY_WATER', true], [19, 'TID_TOOLTIP_DST_MASTRY_ELECTRICITY', true],
  [20, 'TID_TOOLTIP_DST_MASTRY_WIND', true], [29, 'TID_TOOLTIP_DST_REFLECT_DAMAGE', true],
  [73, 'TID_TOOLTIP_DST_MP_DEC_RATE', true], [74, 'TID_TOOLTIP_DST_FP_DEC_RATE', true],
  [75, 'TID_TOOLTIP_DST_SPELL_RATE', true], [76, 'TID_TOOLTIP_DST_CAST_CRITICAL_RATE', true],
  [77, 'TID_TOOLTIP_DST_CRITICAL_BONUS', true], [5, 'TID_TOOLTIP_DST_YOY_DMG', false], [6, 'TID_TOOLTIP_DST_BOW_DMG', false],
  [21, 'TID_TOOLTIP_DST_KNUCKLE_DMG', false], [25, 'TID_TOOLTIP_DST_SWD_DMG', false], [34, 'TID_TOOLTIP_DST_AXE_DMG', false],
  [51, 'TID_TOOLTIP_ATTACKSPEED_RATE', true], [56, 'TID_TOOLTIP_DST_DMG_GET', true], [22, 'TID_TOOLTIP_DST_DMG_GET', false],
  [67, 'TID_TOOLTIP_DST_EXPERIENCE', true], [81, 'TID_TOOLTIP_DST_MELEE_STEALHP', false],
  [79, 'TID_TOOLTIP_DST_MONSTER_DMG', true], [80, 'TID_TOOLTIP_DST_PVP_DMG', true], [82, 'TID_TOOLTIP_DST_HEAL', false],
  [83, 'TID_TOOLTIP_ATKPOWER_VALUE', false], [85, 'TID_TOOLTIP_DST_ONEHANDMASTER_DMG', false],
  [86, 'TID_TOOLTIP_DST_TWOHANDMASTER_DMG', false], [87, 'TID_TOOLTIP_DST_YOYOMASTER_DMG', false],
  [88, 'TID_TOOLTIP_DST_BOWMASTER_DMG', false], [89, 'TID_TOOLTIP_DST_KNUCKLEMASTER_DMG', false],
  [90, 'TID_TOOLTIP_DST_HAWKEYE', true], [91, 'TID_TOOLTIP_DEFMAGIC_RATE', true], [92, 'TID_TOOLTIP_DST_GIFTBOX', false],
  [10004, 'TID_TOOLTIP_DST_HPDMG_UP', false], [10005, 'TID_TOOLTIP_DST_DEFHITRATE_DOWN', true],
  [93, 'TID_TOOLTIP_RESTPOINT_RATE', true], [7, 'TID_GAME_TOOLTIP_ATTACKRANGE4', false],
  [16, 'TID_GAME_TOOLTIP_MOVEMENT1', false], [61, 'TID_GAME_TOOLTIP_IMMUNITY1', false],
  [10020, 'TID_CUSTOM_LUCKY_DROP', true], // custom (owner 2026-12-16): DST_LUCKY_DROP, +n% item drop (the White Christmas Rudolf set)
];
const DST_NAMES = new Map<number, string>();
for (const [dst, tid] of DST_TABLE) if (!DST_NAMES.has(dst)) DST_NAMES.set(dst, tid);
const DST_RATES: ReadonlySet<number> = new Set(DST_TABLE.filter(([, , rate]) => rate).map(([dst]) => dst));

/** DST_ATTACKSPEED. */
const ATTACKSPEED = 24;

/** `IsDst_Rate`: the DST's value is a percentage. */
export const isDstRate = (dst: number): boolean => DST_RATES.has(dst);
/** 2026-11-11: the TID of a DST's name (`GetDSTStringId`), for the item NPC windows. */
export const dstTid = (dst: number): string | undefined => DST_NAMES.get(dst);
/** A value as the rate formats print it: ATTACKSPEED's is `adj / 2 / 10` (C integer division). */
export const rateValue = (dst: number, adj: number): number => (dst === ATTACKSPEED ? Math.trunc(Math.trunc(adj / 2) / 10) : adj);

// ---- the options ------------------------------------------------------------------------------------------------------

/** The Awakening Protection flag (`SetSafeFlag`). */
export const AWAKE_SAFE_FLAG = 1n << 61n;
const MAX_RANDOM_OPTION = 3;

const unsigned = (raw: bigint): bigint => BigInt.asUintN(64, raw);

/** The options counted from the first, up to the first empty one; the safe flag is not cleared (GetViewRandomOptionSize). */
export function awakeningOptionCount(raw: bigint): number {
  const bits = unsigned(raw);
  let n = 0;
  while (n < MAX_RANDOM_OPTION && ((bits >> BigInt(8 + 18 * n)) & 0x3ffffn) !== 0n) n++;
  return n;
}

/** `GetParam` (:151-169): option `i`'s DST (7 bits) and value, or null when its DST is 0. */
export function awakeningOption(raw: bigint, i: number): { dst: number; adj: number } | null {
  const n = Number(BigInt.asIntN(32, BigInt.asIntN(64, raw) >> BigInt(8 + 18 * i)));
  let adj = n & 0x1ff;
  if ((n & 0x200) !== 0) adj = -adj;
  const dst = (n >> 10) & 0x7f;
  return dst > 0 ? { dst, adj } : null;
}

/** One option as `PutAwakeningBlessing` words it (:4719-4830); Attack Speed's ends in a space, as Neuz's. */
export function awakeningLine(opt: { dst: number; adj: number }, tidText: (tid: string) => string): string {
  const name = tidText(DST_NAMES.get(opt.dst) ?? '');
  const sign = opt.adj > 0 ? '+' : '-';
  return isDstRate(opt.dst)
    ? `${name} ${sign}${Math.abs(rateValue(opt.dst, opt.adj))}%${opt.dst === ATTACKSPEED ? ' ' : ''}`
    : `${name} ${sign}${Math.abs(opt.adj)}`;
}

/** The awakening options, a trimmed line each (those under the Awakening Protection flag included). `tidText` gives a text by its TID. */
export function awakeningTexts(raw: bigint, tidText: (tid: string) => string): string[] {
  const lines: string[] = [];
  for (let i = 0; i < awakeningOptionCount(raw); i++) {
    const opt = awakeningOption(raw, i);
    if (opt !== null) lines.push(awakeningLine(opt, tidText).trim());
  }
  return lines;
}
