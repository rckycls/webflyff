// Invite Friends (2026-12-25): the panel on the Free & VIP page against a mocked web service, on a desktop and a phone:
// hidden for a visitor, shown for a logged-in account with the link, the four share buttons and the counts; a friend
// reward claimed; nothing wider than the page.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function mockService(page: Page, loggedIn: boolean, status: Record<string, unknown>): Promise<unknown[]> {
  const claims: unknown[] = [];
  let now = { ...status };
  await page.route('**/api/account/session', (route) => (loggedIn
    ? route.fulfill({ json: { account: 'tester1', csrf: 'tok' } }) : route.fulfill({ status: 401, json: { error: 'session' } })));
  await page.route('**/api/vip', (route) => route.fulfill({
    json: { tiers: [{ level: 1, name: 'VIP 1', priceCents: 200, pricePhpCents: 11500 }], qrs: [], maxPending: 3, ...(loggedIn ? { me: { account: 'tester1', vip: null, requests: [] } } : {}) },
  }));
  await page.route('**/api/invite/status', (route) => route.fulfill({ json: now }));
  await page.route('**/api/invite/claim', (route) => {
    const body = route.request().postDataJSON() as { kind: string };
    claims.push(body);
    if (body.kind === 'friend') now = { ...now, claimable: 0, paidThisWeek: 2 };
    return route.fulfill({ json: { ok: true, claimId: 31, repeat: false } });
  });
  return claims;
}

const STATUS = {
  on: true, code: 'K7M2QX', shareClaimed: false, welcome: 'open', invited: 4, reached: 2, paidThisWeek: 1, claimable: 1,
  perWeek: 5, level: 100, hasCharacter: true,
};

test('Invite Friends on the site: the panel of a logged-in account, and a friend reward claimed', async ({ page }, info) => {
  const claims = await mockService(page, true, STATUS);
  await page.goto('/vip/');
  const panel = page.locator('.invite-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.invite-link')).toHaveValue(/\/\?ref=K7M2QX$/);
  await expect(panel.locator('.invite-share-name')).toHaveText(['Facebook', 'X', 'Threads', 'TikTok']);
  await expect(panel).toContainText('Friends invited: 4');
  await expect(panel).toContainText('Rewards this week: 1 of 5');
  // nothing wider than the page, and every button whole inside the panel
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  const outside = await panel.evaluate((root) => {
    const edge = root.getBoundingClientRect();
    return [...root.querySelectorAll<HTMLElement>('button, input')].filter((el) => el.offsetParent !== null)
      .map((el) => ({ name: el.dataset.share ?? el.dataset.invite ?? el.className, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.left < edge.left - 0.5 || r.right > edge.right + 0.5).map(({ name }) => name);
  });
  expect(outside).toEqual([]);
  await panel.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('1-panel.png') });
  await panel.locator('[data-invite="claim-friend"]').click();
  await expect(panel.locator('.invite-note')).toHaveText('Your reward is on its way by mail. It goes to your online or most played character.');
  await expect(panel).toContainText('Rewards this week: 2 of 5');
  await expect(panel.locator('[data-invite="claim-friend"]')).toBeDisabled();
  expect(claims).toEqual([{ kind: 'friend', requestId: expect.any(String) }]);
  await page.screenshot({ path: info.outputPath('2-claimed.png') });
});

test('Invite Friends on the site: no panel for a visitor, nor while the feature is off', async ({ page }) => {
  await mockService(page, false, STATUS);
  await page.goto('/vip/');
  await expect(page.locator('.vip-plans, .site-panel').first()).toBeVisible();
  await expect(page.locator('.invite-panel')).toHaveCount(0);
  await page.unrouteAll();
  await mockService(page, true, { on: false });
  await page.goto('/vip/');
  await expect(page.getByText('Logged in as')).toBeVisible();
  await expect(page.locator('.invite-panel')).toBeHidden();
});
