# 2026-12-02: pets put away for a flight, bulk Shining Oricalkum (branch pet-fly-shining)

## 1. "Automatic unsummon buffpet, pet when flying"
- V15 refuses a ride while any pet is out (`TID_GAME_CANNOT_FLY_WITH_PET`, `Mover.cpp:8707-8715`, `MoverEquip.cpp:1561-1569`)
  and calls no pet in the air (`MoverSkill.cpp:4009`, `:4073`). So players had to put pets away by hand before every flight.
- Built on the World, not here. The client never learns which pick-up pet is out (only `CAIPet::m_idPetItem` knows), and a
  put-away from the client costs a raised pet exp on every flight (`PetRelease`'s penalty). See the outer repo's
  `patches/2026-12-02-pet-fly.patch` and `docs/2026-12-02-pet-fly-deploy.md` (branch `pet-fly-shining`). No web change.

## 2. "Bulk shining oricalkum creation feature"
- V15 makes one Shining Oricalkum per START (`CWndMixJewel`, ULTIMATE_MAKEITEM, `CUltimateWeapon::MakeItem`).
- New row under START in Peach's "Sunstone & Moonstone Use." window (`items/jewelMenuWindows.ts`, rules in
  `items/mixBulk.ts`, style in `style.css`): "Make [count] [Max] [Make]" and a line.
  - Max fills in what the bag's Sunstones and Moonstones allow (five of each per make; event stones count too).
  - Make sends the same request one at a time, each after the answer, with ids picked from the bag. While it runs the
    button reads Stop.
  - It stops on any answer that is not a success. A full bag says so in the line, not in a box.
  - The line shows "Making 2 of 10..." while it runs, then "Made N Shining Oricalkum." (and why, when it stopped early).
    The confirm opens once at the end.
- The slots and START are unchanged; they wait while a run goes. Client only.

## How to test
- Unit: `npx vitest run apps/client/test/mixBulk.test.ts apps/client/test/itemNpcWindows.test.ts`.
- e2e: `itemNpcWindows.spec.ts -g "Shining Oricalkum"` (desktop and phone).
- In game: carry 15 Sunstones and 15 Moonstones to Peach, then Create Shining Oricalkum, Max (3), Make.
