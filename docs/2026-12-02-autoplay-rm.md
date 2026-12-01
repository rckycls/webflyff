# Auto Play Support: Ringmaster party skills and heals (2026-12-02, branch autoplay-rm)

Owner: "on auto support my rm keep buffing my dps even without the range it is geburah" and "RM not autohealing as support".

## Causes
- Geburah Tiphreth (and Heal Rain, Circle Healing, Blessing) are party skills: `EXT_TROUPE` + `WUI_NOW`. They are cast on
  the caster with no walk, and the World gives them only to the caster's party members closer than `dwSkillRange`
  (Geburah 10 m, Heal Rain 8 m, Circle Healing 16 m; `CCtrl::ApplySkillAroundTroupe`, Ctrl.cpp:738). Support cast them
  as if they landed on the partner: out of the party or out of range the buff never showed, so it cast again every
  ~2 s for ever, standing still (follow came last) and burning the MP the heals needed. Heal Rain as the heal healed
  no one outside a party.
- The partner's max HP is the browser's estimate without items, sets, awakenings and buffs, and the HP was cut to it,
  so a geared partner looked full until it fell below that estimate: "heal under 70 %" came late or never.

## Changes (apps/client/src/world/autoplay, WorldState.ts)
- `support.ts`: `skillReach` (target / self / party with range). A party skill is used for the partner only when they are
  in the party and closer than its range less 1.5 m; farther, the bot walks closer first. Out of the party it is skipped,
  and the chat says once: "<skill> reaches party members only, so it waits until <partner> is in your party."
- Heals before buffs: someone under the percent and a heal for them that waits (MP, timer, range) holds every buff back.
- A skill on oneself in the partner's list is kept up on oneself. A buff shorter than 40 s is recast in its last quarter
  (Geburah's 20 s: last 5 s), not at 10 s left (`buffDue`, farm buffs too).
- `WorldState.raisedMax`: another player's max HP is raised to any higher HP the server sends (target bar, party bars too).

## Test
`npx vitest run apps/client/test/autoPlaySupport.test.ts apps/client/test/autoPlayController.test.ts`. In game: RM with
Geburah + Heal Rain in Support, partner not in party (one chat line, no casts), then invite, walk 15 m apart (RM walks
closer, casts, and not again until the buff's last seconds), let the partner get hit (heal comes first).
