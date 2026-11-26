# Wing cape cards (2026-11-26, custom)

The owner asked for the CUSTOM wing capes (20250-20260, `render/wingCapes.ts`) to take up to 4 cards, the way piercing
works, with the wings glowing more as the slots fill. This is a feature of this server only: no Neuz rule, and Neuz is
not changed (a Neuz player sees capes without slots or glow).

## The owner's choices

| Question | Answer |
| --- | --- |
| Glow | "A. Mix" from the samples: 1/4 faint inner light; 2/4 brighter, slow pulse, a halo; 3/4 + specks drifting up; 4/4 a second halo, fast pulse, many specks |
| Cards | 4 kinds, +5 each: STR (red), DEX (green), INT (violet), STA (blue). The glow takes the colour of the kind the cape holds most of; a tie goes to the card put in last |
| Getting them | Cards drop from every monster of level 1-150 (the four together about as often as a Craft Stone) and GMs can make them. Slots open at the Piercing NPC as a suit's (Moonstone, 100,000 penya, the suit odds); a failed try never breaks the cape |
| Neuz | Web client only |

## My calls

- New item kind `IK3_WINGCARD` 149, so suit cards never go into a cape, wing cards never into a suit, and Craft Card
  never takes a wing card.
- Card ids 20290-20293 (`II_GEN_MAT_WINGCARD_STR/_DEX/_INT/_STA`), stacking to 99, sold to NPCs for 20,000. Their
  pictures are the element cards of the same colour (Fire, Wind, Water, River); on the ground the card-deck model.
- Card removal at the NPC works for capes as for suits (the last card, 1,000,000 penya): the server's rule is the
  generic `IsPierceAble`.
- The cards and their stats exist only in the server's Resource, so `items/wingCards.ts` adds them to the game data when
  the converted catalogs lack them (as the Craft Stone): no convert and no gear sync.
- Another player's glow comes from the cape's equip option (`m_aEquipInfo[PARTS_CLOAK].nOption`, bits 8-11 the cards,
  12-15 the kind), which the World now fills for a wing cape (`GetAttrOption`). The own cape's comes from its slots in
  the bag. No glow while flying (the cape is hidden) or invisible (as the weapon glow).
- The character select and lobby pictures show no glow.

## How it is drawn (`render/wingGlow.ts`)

- Inner light: the wing material's fragment shader adds the glow colour by the texture's brightness.
- Halo: a copy of the wing mesh on the same skeleton, each vertex pushed out from the mesh's middle, drawn adding its
  colour, in the opaque pass after the world (render order 1) and before the wings (2): the solid feathers cover it, so
  it shows only past the edges and through the gaps between feathers.
- Specks: one `Points` object in the cape holder's space, made at random wing vertices, drifting up and fading.
- Cost at 4/4: two halo draws and one speck draw a glowing player; nothing at 0/4.

## Files

- `apps/client/src/world/items/wingCards.ts`: ids, cards, the glow rule (`wingGlowOf`, same as the server's
  `WingCapeGlowBits`), `wingGlowFromOption`, the catalog additions.
- `apps/client/src/world/render/wingGlow.ts`: the glow; `moverModels.ts` makes one per wing cape; `MoverViews.ts` sets
  and steps it (option `wingGlowOf`); `WorldScreen.ts` says each mover's glow.
- Piercing rules: `upgradeItems.ts` (card on cape), `upgradeNpcWindows.ts` (`isPierceAble`, Safe Piercing's 4),
  `removalWindows.ts` (card removal).
- Tests: `apps/client/test/wingCards.test.ts`, `apps/client/e2e/wingCapeCards.spec.ts`.
- Server: outer repo branch `wing-cape-cards`, `patches/2026-11-26-wing-cape-cards.patch` and
  `docs/2026-11-26-wing-cape-cards-deploy.md`.
