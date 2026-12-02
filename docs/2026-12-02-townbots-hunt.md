# Town bots: high-level bot parties with party skills, fewer dialogs, more hunting (2026-12-02)

Owner (after seeing townbots-chat live): "Make bot parties high level and actively using party skills", "Lessen bot
dialogs", "Make bots more active in hunting".

Cause: party level and points come only from party EXP (Core `OnAddPartyExp`), a plain party stops at level 10, and
party skills need an advanced party (`CParty::DoUsePartySkill`: `m_nKindTroup == 1`, level, points); the bots never
asked for an advanced party nor used a skill. Talk: scripted talks every 4-8 min per bot with every bot taking part,
small talk every 8-20 min (`TalkTimer`). Hunting: a fifth of the bots stood about, a hunter waited 5 min when its fields
were full, a support 60 s for its party.

Code (`apps/townbots`, generic; names and numbers stay in the server's private settings):
- `party.ts` `PartySkills` (wired in `controller.ts`): the bot leading a roster party in the game sends CHANGETROUP with
  the party's name (`talk.partyNames`) once the party level is 10, then, while it hunts at its spot, keeps Fortune
  Circle, Stretching and Gift Box on and Link Attack while it fights (MODE_SKILLS: levels and points of
  propTroupeSkill.txt), recast 5-40 s after a mode ends, one skill every 2-6 s; it waits after a refusal. The level and
  points come from the World (server patch townbots-hunt, parties of town bots only).
- `talk.ts`/`settings.ts`: optional `chatShare` (share of bots with no language of their own in the talks, by account),
  `lineWaitSeconds` (small talk), `reactChance` (death/kill lines), `partyNames` (checked: 4-16 letters and digits, a
  letter first, none twice, a roster party). A file of before reads as before.
- `fixedRoles.ts`: hunter runs 90-240 min (was 60-180); a hunter or giants bot waits 2 min (was 5) when it cannot start
  or after two failed hunts. `roles/farm.ts`: support waits 30 s for a mate (was 60); Auto Play radius x0.9-1.3.

Test: `npx vitest run apps/townbots`, `npx tsc --noEmit -p apps/townbots`. Live: Party Finder lists the bot parties as
advanced (level 41-72); stand near a bot party's leader: party skill effects on the members; nearby chat is quieter.
