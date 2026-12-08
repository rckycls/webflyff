# Dark Ivillis 3 (2026-12-09): hand-over, web client

CUSTOM. This builds on Dark Ivillis 2 (`docs/2026-12-08-dark-ivillis-2.md`), which is in main.

The owner's asks: the bosses' HP in stacked bars on Medium and Hard (one bar's HP set per difficulty, mid-bosses and the
final boss apart), the bosses' damage x1 / x2 / x4, the small monsters stronger by difficulty, Bloody weapons in the
chests and new accessory +N. The server side (World, `Resource/RunDungeon.lua`, `Resource/LuaFunc/RunDungeonFunc.lua`)
is the server repository's `dark-ivillis-3` branch. Only the list and the tooltip change here.

## Wire

| Snapshot | Change |
|---|---|
| `DUNGEON_LIST` 0x9A05 | per difficulty, after its boss drops: u16 `minLevel`, u16 `bossDamage` %, u32 `midBossHp`, u32 `finalBossHp`, u8 `bossBars` (was u16 `minLevel`, u16 `bossHp` %, u16 `bossDamage` %). `bossBars` 0: the bosses take the difficulty's HP rate. |

The World and this client must ship together: either one alone misreads the list.

## Client

- `DungeonDifficulty` drops `bossHp` and gets `midBossHp`, `finalBossHp` and `bossBars`; `bossDamage` stays.
- The difficulty button's tooltip (`difficultyText`), with boss HP set: "Lv 120+ · Monsters HP x2, damage x2 · EXP x4 ·
  Boss drops x2 · Mid-bosses 5,000,000 HP x4 bars · Final boss 15,000,000 HP x4 bars · Bosses damage x4". One bar has no
  "x1 bars". A difficulty without boss HP keeps the old text.
- The stacked bars themselves need no change: the World sends `HP_LAYER` for the bosses as for Razgul, and the top target
  bar already draws "xN" and the shaded bars for any monster with more than one bar (`layeredBossHp.spec.ts`).
- `DARK_IVILLIS_DIFFICULTIES` (testkit) has the Lua's numbers: monsters x1 / x1.5 / x2, EXP x1 / x2 / x4, bosses
  1,250,000 / 3,750,000 in 1 bar, 2,500,000 / 7,500,000 in 2 bars, 5,000,000 / 15,000,000 in 4 bars, damage x1 / x2 / x4.
