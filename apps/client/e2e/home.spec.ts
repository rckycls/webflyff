// The home page (website spec §3.2): the status from /api/status (mocked here), the news, the about section and the
// links, on a desktop, a landscape phone and an upright phone.

import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * 2026-11-27: the newest post's date, from the news files' names (`content/news/YYYY-MM-DD-slug.md`), so that a new post
 * does not break the test (it said 2026-11-21 until the 2026-11-24 post came).
 */
const NEWEST = readdirSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../content/news'))
  .map((name) => /^(\d{4}-\d{2}-\d{2})-.+\.md$/.exec(name)?.[1])
  .filter((date): date is string => date !== undefined)
  .sort()
  .at(-1)!;

async function statusAnswers(page: Page, body: unknown): Promise<void> {
  await page.route('**/api/status', (route) => route.fulfill({ json: body }));
}

const DISCORD = { url: 'https://discord.gg/abc', name: 'OldSkool', online: 42, members: 310 };
async function discordAnswers(page: Page, status: number, body: unknown): Promise<void> {
  await page.route('**/api/discord', (route) => route.fulfill({ status, json: body }));
}

test('shows the online count, the news and the links', async ({ page }) => {
  await statusAnswers(page, { online: true, players: 3, checkedAt: '2026-11-11T00:00:00.000Z' });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Online · 3 players');
  // 2026-12-03: no peak in the answer, no peak line
  await expect(page.locator('.site-peak')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Play free', exact: true }).first()).toHaveAttribute('href', '/play/');
  await expect(page.locator('.hero').getByRole('link', { name: 'Create account' })).toHaveAttribute('href', '/sign-up/');
  await expect(page.getByText('Now open · Free to play', { exact: true })).toBeVisible();
  await expect(page.locator('.rates li strong')).toHaveText(['x100', 'x100', 'x100', 'Free']);
  // the latest three posts, each a link to its place on the News page
  const teasers = page.locator('.news-teasers li');
  await expect(teasers).toHaveCount(3);
  await expect(teasers.first().locator('time')).toHaveText(NEWEST);
  await expect(teasers.first().getByRole('link')).toHaveAttribute('href', `/news/#${NEWEST}`);
  // the screenshots: captions from their file names, each opening the full picture
  await expect(page.getByRole('img', { name: 'Boss fight' })).toBeAttached();
  await expect(page.locator('.shots a')).toHaveCount(6);
});

test('the News page holds every post, and a link opens the one asked for', async ({ page }) => {
  await page.goto('/news/#2026-11-11');
  expect(await page.locator('details.post').count()).toBeGreaterThan(20);
  await expect(page.locator('details.post time').first()).toHaveText(NEWEST);
  await expect(page.locator('details.post').nth(4)).not.toHaveAttribute('open');
  await expect(page.locator('[id="2026-11-11"]')).toHaveAttribute('open', '');
});

test('the public pages open, with no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [address, heading] of [['/features/', 'Features'], ['/rates/', 'Rates & Drops'], ['/start/', 'Getting Started'], ['/news/', 'News'], ['/vip/', 'Free to Play & VIP'], ['/codes/', 'Codes']] as const) {
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Features' })).toBeVisible();
});

test('the Codes page lists the open codes, and says so when there are none', async ({ page }) => {
  let codes: unknown[] = [{ key: 'OPENCODE', label: 'Gift', vipLevel: 1, vipDays: 3, expiresAt: '2027-01-01T00:00:00Z', usesLeft: 5, bound: true, items: [{ name: 'APT Capsule (1h)', count: 2 }] }];
  await page.route('**/api/codes/public', (route) => route.fulfill({ json: { codes } }));
  await page.goto('/codes/');
  const card = page.locator('.code-card');
  await expect(card.locator('.code-key')).toHaveText('OPENCODE');
  await expect(card.locator('li')).toHaveText(['VIP 1 for 3 days', '2 × APT Capsule (1h)']);
  await expect(card.locator('.code-notes')).toContainText('5 left');
  await expect(card.getByRole('button', { name: 'Copy' })).toBeVisible();
  codes = [];
  await page.reload();
  await expect(page.getByText('No codes are open right now.')).toBeVisible();
});

test('the awakening options follow the kind of item picked', async ({ page }) => {
  await page.goto('/rates/');
  const rows = page.locator('.odds-awake tbody tr');
  await expect(rows).toHaveCount(14);
  await page.getByRole('button', { name: 'Boots' }).click();
  await expect(rows).toHaveCount(6);
});

// The owner's design (2026-11-11): the game's art over the first screen; Play stands out, Sign up stays quiet.
test('the art fills the first screen; Play stands out and Sign up stays quiet', async ({ page }) => {
  await statusAnswers(page, { online: true, players: 3, checkedAt: '2026-11-11T00:00:00.000Z' });
  await page.goto('/');
  // the art comes after the page, with the 2 MB asset index: slow on a busy machine's first read
  await expect(page.locator('html')).toHaveClass(/has-art/, { timeout: 20_000 });
  const art = await page.evaluate(() => {
    const layer = getComputedStyle(document.body, '::before');
    return { image: layer.backgroundImage, position: layer.position, width: parseFloat(layer.width), height: parseFloat(layer.height) };
  });
  expect(art.image).toContain('screen.');
  expect(art.width).toBeGreaterThanOrEqual(page.viewportSize()!.width - 1);
  // the screen below the top bar
  expect(art.height).toBeGreaterThanOrEqual(page.viewportSize()!.height - 66);
  const play = (await page.getByRole('link', { name: 'Play free', exact: true }).first().boundingBox())!;
  const signUp = (await page.locator('.hero').getByRole('link', { name: 'Create account' }).boundingBox())!;
  expect(play.width * play.height).toBeGreaterThan(2 * signUp.width * signUp.height);
  // Play is on the first screen
  expect(play.y + play.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test('shows Offline', async ({ page }) => {
  await statusAnswers(page, { online: false, players: 0, checkedAt: '2026-11-11T00:00:00.000Z' });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Offline');
});

test('shows Status unavailable when the service is down', async ({ page }) => {
  await page.route('**/api/status', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Status unavailable');
  await expect(page.getByRole('link', { name: 'Play free', exact: true }).first()).toBeVisible();
});

test.describe('portrait phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('shows the page, not the turn-your-phone cover', async ({ page }) => {
    await statusAnswers(page, { online: true, players: 1, checkedAt: '2026-11-11T00:00:00.000Z' });
    await discordAnswers(page, 200, DISCORD);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Play free', exact: true }).first()).toBeVisible();
    await expect(page.getByText('42 online · 310 members')).toBeVisible();
    await expect(page.getByText('Turn your device sideways')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText('Online · 1 player');
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('the page scrolls sideways');
      for (const element of document.querySelectorAll<HTMLElement>('#site *')) {
        const text = [...element.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '');
        if (text && parseFloat(getComputedStyle(element).fontSize) < 14) found.push(`${element.tagName} "${element.textContent}" is under 14px`);
      }
      return found;
    });
    expect(problems).toEqual([]);
  });
});

// The Discord button (docs/superpowers/specs/2026-11-20-discord-box-design.md): from /api/discord, on the first screen.
test('shows the Discord button with the live numbers', async ({ page }) => {
  await statusAnswers(page, { online: true, players: 3, checkedAt: '2026-11-11T00:00:00.000Z' });
  await discordAnswers(page, 200, DISCORD);
  await page.goto('/');
  const button = page.getByRole('link', { name: /Join our Discord/ });
  await expect(button).toHaveAttribute('href', 'https://discord.gg/abc');
  await expect(button).toHaveAttribute('target', '_blank');
  await expect(button).toHaveAttribute('rel', /noopener/);
  await expect(button).toContainText('42 online · 310 members');
  const box = (await button.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  // Play still stands out
  const play = (await page.getByRole('link', { name: 'Play free', exact: true }).first().boundingBox())!;
  expect(play.width * play.height).toBeGreaterThan(box.width * box.height);
});

test('shows the button without numbers when Discord gave none', async ({ page }) => {
  await statusAnswers(page, { online: true, players: 3, checkedAt: '2026-11-11T00:00:00.000Z' });
  await discordAnswers(page, 200, { ...DISCORD, online: null, members: null });
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Join our Discord/ })).toHaveText('Join our Discord');
});

test('shows no Discord button when it is off or the answer is bad', async ({ page }) => {
  await statusAnswers(page, { online: true, players: 3, checkedAt: '2026-11-11T00:00:00.000Z' });
  await discordAnswers(page, 404, { error: 'off' });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Online · 3 players');
  await expect(page.getByRole('link', { name: /Join our Discord/ })).toHaveCount(0); // the button (the news may link the server)
  await page.unroute('**/api/discord');
  await discordAnswers(page, 200, { ...DISCORD, url: 'https://evil.example/x' });
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Online · 3 players');
  await expect(page.getByRole('link', { name: /Join our Discord/ })).toHaveCount(0); // the button (the news may link the server)
});

// 2026-12-03 (owner): the online peak, today and the record, under the status, inside the first screen
test('shows the online peak under the status', async ({ page }) => {
  await statusAnswers(page, { online: true, players: 3, checkedAt: '2026-12-03T00:00:00.000Z', peak: { today: 20, record: 57 } });
  await page.goto('/');
  await expect(page.getByRole('status')).toHaveText('Online · 3 players');
  const peak = page.locator('.site-peak');
  await expect(peak).toHaveText('Peak today 20 · Record 57');
  await expect(peak).toBeInViewport();
  const [statusBox, peakBox] = [await page.getByRole('status').boundingBox(), await peak.boundingBox()];
  expect(peakBox!.y).toBeGreaterThanOrEqual(statusBox!.y + statusBox!.height);
});
