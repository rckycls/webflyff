// 2026-12-03 (owner: "Add more stats to show in H tab"): the Character window's new "Combat" rows, on the phone and the
// desktop. Webby wears the four Hyper pieces at +10 (the Hyper Set's 4-piece Critical Damage +40, and the set +10's hit
// rate +225 and block +75), the suit awakened with hit rate +9, parry +12 and casting +15: the rows show what V15's
// formulas make of them (sim/combatStats.ts), and a buff's SETDESTPARAM moves its row. The older rows stay where they
// were. Each step leaves a picture in the test's output folder (and in E2E_SHOTS_DIR when it is set).
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeSetDestParam } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

/** PARTS_UPPER_BODY, PARTS_HAND, PARTS_FOOT, PARTS_CAP (defineNeuz.h). */
const PARTS = { suit: 2, gauntlet: 4, boots: 5, helmet: 6 } as const;
const HYPER = { helmet: 18072, suit: 18073, gauntlet: 18074, boots: 18075 } as const;
/** DST_ADJ_HITRATE, DST_PARRY, DST_SPELL_RATE, DST_CRITICAL_BONUS (Resource/defineAttribute.h). */
const DST = { hitRate: 47, parry: 65, spellRate: 75, criticalBonus: 77 } as const;

/** `m_iRandomOptItemId`'s options (randomoption.cpp): DST in bits 10-16 and the value in 0-8 of each 18-bit option. */
function awakening(...options: Array<[number, number]>): bigint {
  return options.reduce((raw, [dst, adj], i) => raw | (BigInt((dst << 10) | adj) << BigInt(8 + 18 * i)), 0n);
}

function scriptOf() {
  const own = newVagrantOwn();
  const ids = { helmet: 40, suit: 41, gauntlet: 42, boots: 43 } as const;
  own.inventory = (Object.keys(ids) as Array<keyof typeof ids>).map((piece) => ({
    objectId: ids[piece], itemId: HYPER[piece], count: 1, abilityOption: 10,
    ...(piece === 'suit' ? { randomOption: awakening([DST.hitRate, 9], [DST.parry, 12], [DST.spellRate, 15]) } : {}),
  }));
  const worn = new Map<number, number>((Object.keys(ids) as Array<keyof typeof ids>).map((piece) => [PARTS[piece], ids[piece]]));
  const equipmentObjectIds = Array.from({ length: 31 }, (_, part) => worn.get(part) ?? NULL_ID);
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, others: [],
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } }),
  });
}

async function openCharacter(page: Page, isMobile: boolean): Promise<void> {
  const start = page.getByRole('button', { name: 'Start' });
  const item = page.getByRole('menuitem', { name: 'Character' });
  if (isMobile) {
    await start.tap();
    await item.tap();
  } else {
    await start.click();
    await item.click();
  }
  await expect(page.locator('.hud-character')).toBeVisible();
}

test('the Character window shows the combat stats V15 computes', async ({ page, isMobile }, info) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const device = isMobile ? 'phone' : 'pc';
  const shot = async (name: string) => {
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    const dir = process.env.E2E_SHOTS_DIR;
    if (dir !== undefined) await page.screenshot({ path: path.join(dir, `${process.env.E2E_SHOTS_TAG ?? 'after'}-character-${name}-${device}.png`) });
  };
  await openCharacter(page, isMobile);
  const window = page.locator('.hud-character');
  const value = (name: string) => window.locator(`[data-value="${name}"]`);
  await expect(value('level')).toHaveText('15');
  await shot('stats');

  // the older rows are all there, each its own place
  for (const name of ['name', 'job', 'level', 'atk', 'def', 'critical', 'speed', 'str', 'sta', 'dex', 'int', 'points']) {
    await expect(value(name)).toBeVisible();
  }
  // the new rows: the Hyper Set's 4 pieces, the set +10 and the awakening
  // the server's set bonuses (x5 since 2026-11-04), which the client shows since 2026-12-10
  await expect(value('criticalDamage')).toHaveText('+200%');
  await expect(value('castingSpeed')).toHaveText('+15%');
  await expect(value('hitRate')).toHaveText('+234%');
  const dex = Number(await value('dex').textContent());
  await expect(value('evasion')).toHaveText(String(Math.trunc(dex * 0.5) + 12));
  // block +75 from the set +10: every roll of 6 to 74 a block, 69 of 80
  await expect(value('blockMelee')).toHaveText('86.25%');
  await expect(value('blockRange')).toHaveText('86.25%');
  for (const name of ['criticalDamage', 'castingSpeed', 'hitRate', 'evasion', 'blockMelee', 'blockRange']) {
    const label = window.locator(`[data-label="${name}"]`);
    await expect(label).toBeVisible();
    await expect(label).toHaveAttribute('title', /.+/);
  }

  // no two texts of the page overlap, and each is inside the page
  const boxes = await window.locator('.hud-char-page[data-page="0"]').evaluate((page) => {
    const pageBox = page.getBoundingClientRect();
    const texts = [...page.querySelectorAll<HTMLElement>('.hud-char-text')].filter((el) => !el.hidden && el.textContent !== '');
    return {
      page: { left: pageBox.left, top: pageBox.top, right: pageBox.right, bottom: pageBox.bottom },
      texts: texts.map((el) => {
        // the text's own width, not its box's
        const range = document.createRange();
        range.selectNodeContents(el);
        const r = range.getBoundingClientRect();
        return { name: el.dataset.label ?? el.dataset.value ?? '', left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }),
    };
  });
  for (const t of boxes.texts) {
    expect(t.right, `${t.name} inside the page`).toBeLessThanOrEqual(boxes.page.right + 1);
    expect(t.bottom, `${t.name} inside the page`).toBeLessThanOrEqual(boxes.page.bottom + 1);
  }
  for (const [i, a] of boxes.texts.entries()) {
    for (const b of boxes.texts.slice(i + 1)) {
      const overlap = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      expect(overlap, `${a.name} and ${b.name} overlap`).toBe(false);
    }
  }

  // a buff's SETDESTPARAM (Critical Damage +20) moves its row, and its end takes it back
  gateway.pushCache(script.later([writeSetDestParam(SELF_ID, DST.criticalBonus, 20, -1)]));
  await expect(value('criticalDamage')).toHaveText('+220%');
  gateway.pushCache(script.later([writeSetDestParam(SELF_ID, DST.criticalBonus, -20, -1)]));
  await expect(value('criticalDamage')).toHaveText('+200%');
});
