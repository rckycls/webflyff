# Aurora armors: the black panels (2026-12-16)

**What the owner saw:** worn Aurora sets showed flat black panels around the arms, legs and shoulders (and black slits in the
Knight's visor), where the original armors have holes.

**Cause:** the original armor textures are DXT1 with the 1 bit of alpha (a block with colour0 <= colour1 has a transparent
index 3), and the models' materials are alpha-tested (`XE_OPACITY`, alpha mask, as the game does). `tools/dodgers_set/paint.cjs`,
which `tools/aurora_sets/make.cjs` uses, decoded such a texel as opaque black and wrote every block opaque, so the recoloured
Aurora textures had no holes: the black texels were drawn. The models and the client's material setup were right (the Aurora
`.glb` files carry the same MASK materials as the originals); only the texture files had lost their alpha. Counted in the
client folder: 33 of the 64 Aurora colour textures had holes in their originals (Blade hands and feet 6,736 and 15,995 texels, the
Ringmaster and Billposter caps 43,888 and 22,583, ...) and none had them afterwards.

**Fix:** `paint.cjs` now decodes the hole as alpha 0, `upscale` keeps it (colour weighted by alpha, so the black of a hole does not
dim the edge of the shape), and `dxt1` writes it back as the 3-colour mode's transparent index, down the whole mip chain.
`tools/convert/test/paintAlpha.test.ts` covers it. The Dodgers, soccer and Iced Vampire makers share the same functions.

**What to run** (the Aurora files are not in git; where the client folder holds them, make them again, then convert):

    node tools/aurora_sets/make.cjs --client <Client> --assets <FlyffWeb>/dist/assets

(`--only` takes a comma list of globs, `*` the only wildcard:)

    npm run convert -- --client <Client> --only "part_mkinar*,part_fkinar*,part_mblaar*,part_fblaar*,part_mjstar*,part_fjstar*,part_mragar*,part_fragar*,part_mrinar*,part_frinar*,part_mbilar*,part_fbilar*,part_mpsyar*,part_fpsyar*,part_melear*,part_felear*"

Only the textures change (the models, icons and item data are the same), so the converted `textures/part_*ar*.dds.ktx2` files
are what to publish; the world and the servers need nothing.
