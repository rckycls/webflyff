# Wing cape cards (2026-11-26, custom)

The owner asked for the CUSTOM wing capes (20250-20260, `render/wingCapes.ts`) to take up to 4 cards, the way piercing
works, with the wings glowing more as the slots fill. This is a feature of this server only: no Neuz rule, and Neuz is
not changed (a Neuz player sees capes without slots or glow).

## The owner's choices

| Question | Answer |
| --- | --- |
| Look | First "A. Mix" (a glow); then "wisps rather than actual glow ... from less wisps to more wisps that follows through": 2, 4, 7 and 12 glowing wisps weaving round and through the wings, their tails streaming behind as the wearer moves; then "more extravagant for max upgrade like same colors different shapes and shades": at 4/4 the heads are six spinning shapes in three shades of the card colour, and the tails shed sparkle dust; then "make it more glittery with flares": a starburst flare on each 4/4 head, bursting now and then, and twice the dust with glints |
| Cards | 4 kinds: STR (red), DEX (green), INT (violet), STA (blue); first +5 each, then "the stats are low for a high server make it 30 per card": +30 each. First the wisps took the colour of the kind held most (a tie to the card put in last); then "combine the colors of wings if the cards are mixed": each kind's cards bring wisps of its own colour, shared out by the cards (2 STR, 1 DEX, 1 STA at 4/4: 6 red, 3 green, 3 blue), each wing a mix |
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
- Another player's cards come from the cape's equip option (`m_aEquipInfo[PARTS_CLOAK].nOption`, bits 8-15: the mix
  code, one of 70 numbers for how many STR, DEX, INT and STA cards, counted the same on both sides: `WingCardMixCode`,
  `wingMixCode`), which the World now fills for a wing cape (`GetAttrOption`). The own cape's comes from its slots in
  the bag. No glow while flying (the cape is hidden) or invisible (as the weapon glow).
- The character select and lobby pictures show no glow.

## How it is drawn (`render/wingGlow.ts`)

- No light on the wings themselves. Each wisp goes round a tilted loop beside one wing (by turns left and right), in and
  out through the wing's plane twice a turn, each a little different (fixed by its number, so a cape always looks
  alike). 1/4 to 4/4: 2, 4, 7, 12 wisps; heads 0.22 to 0.26 m; tails of 20 to 32 steps (a third to half a second).
- The tail is kept where the wisp was in the world: standing it traces the loop, running it streams out behind. A step
  longer than 2 m (a teleport) starts the tail again.
- All of a cape's wisps are one `Points` draw in the cape holder's space, three dots a tail step so a fast tail is
  one streak; the head paler and twinkling, the tail narrowing and fading. Drawn premultiplied: the colour added and what
  is behind dimmed a little by the dot's brightness, so wisps show on bright daylight ground and glow on dark.
- 4/4, the max upgrade's show (`fancy` in the knobs): each of the 12 heads is one of six shapes (orb, four-ray
  sparkle, diamond, ring, five-point star, six-petal flower), drawn in the fragment shader and spinning, in one of three
  shades of the card colour (pale towards white, the colour, deep with the weaker channels pressed down; `wispLook`
  gives each wisp its own pair, each wing all six shapes in all three shades). The heads are larger, the tails longer
  (36 steps), and every 2nd step of a tail leaves a twinkling speck of sparkle dust, scattered round the tail, that
  stays where it fell and drifts down as it fades: most four-ray sparkles, some stars, about one in seven a glint (a
  small flare that flashes). Each head also carries a starburst flare (shape 6: a long thin cross, fainter diagonals, a
  small halo; four times the head's size) that turns slowly and bursts bright for 0.4 s once every 2.4 to 4.2 s, each
  wisp at its own time (`flareBurst`, golden-ratio starts, so only a few burst together). 1/4 to 3/4 are as before.
- Cost: one draw a cape with cards (at most 12 x 125 points at 4/4); nothing at 0/4.

## Files

- `apps/client/src/world/items/wingCards.ts`: ids, cards, the glow rule (`wingGlowOf`, same as the server's
  `WingCapeGlowBits`), `wingGlowFromOption`, the catalog additions.
- `apps/client/src/world/render/wingGlow.ts`: the wisps; `moverModels.ts` makes one per wing cape; `MoverViews.ts` sets
  and steps it (option `wingGlowOf`); `WorldScreen.ts` says each mover's glow.
- Piercing rules: `upgradeItems.ts` (card on cape), `upgradeNpcWindows.ts` (`isPierceAble`, Safe Piercing's 4),
  `removalWindows.ts` (card removal).
- Tests: `apps/client/test/wingCards.test.ts`, `apps/client/e2e/wingCapeCards.spec.ts`.
- Server: outer repo branch `wing-cape-cards`, `patches/2026-11-26-wing-cape-cards.patch` and
  `docs/2026-11-26-wing-cape-cards-deploy.md`.
