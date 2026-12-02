# Assist Resurrection on web players (2026-12-02, branch resurrection-confirm)

Owner: "Can you check about assist ressurection? It seems like its not working".

## Cause
V15's Resurrection needs the dead player's answer. The World casts it, sends the dead player
`SNAPSHOTTYPE_RESURRECTION_MESSAGE` (0x0027, `CUser::AddResurrectionMessage`, User.cpp:3043) and waits. Only
`PACKETTYPE_RESURRECTION_OK` (0xffffff78) from that player's client revives them (`CDPSrvr::OnResurrectionOK`,
DPSrvr.cpp:4736), which everyone in view sees as `SNAPSHOTTYPE_RESURRECTION` (0x00eb). The web client had no reader for
either snapshot (the World's snapshot index let it skip them silently), no confirm box and no OK/Cancel packet, so a web
player was never raised, by hand or by Auto Play's Support. (The World also ignored later casts on that player until they
used Lodestar, because it still waited for the first answer.)

## What changed
- protocol: readers for 0x0027 and 0x00eb, `encodeResurrectionOk` / `encodeResurrectionCancel`.
- client: `CWndResurrectionConfirm` in V15's look (APP_RESURRECTION, 288 x 144, centred 70 px down, over the revive
  window, modal); Yes sends RESURRECTION_OK, No RESURRECTION_CANCEL; any revival or a world change closes it.
- `OBJMSG_RESURRECTION` for any mover: it plays the get-up motion and is alive at its end; the own revive window closes.
- Auto Play Support: after the World takes a Resurrection, it waits 10 s for the partner to answer instead of recasting
  every second (each extra cast only cost MP).
- testkit: `writeResurrectionMessage`, `writeResurrection`.

## How to test
Two web players: one dies, an Assist casts Resurrection on them (or Auto Play Support with Resurrect on). The dead one
sees "Another player is trying to resurrect you." over the revive window; Yes gets them up where they died.
No server patch, convert or data change is needed.
