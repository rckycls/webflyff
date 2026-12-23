// `npx tsx apps/client/scripts/previewSite.ts [page ...]`: pictures of the public pages (owner 2026-12-22), on a phone and
// a desktop, into test-results/site/. The web service is pretended (sample numbers), so no server has to run.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(clientRoot, 'test-results', 'site');
const wanted = process.argv.slice(2);
const pages = wanted.length > 0 ? wanted : ['home'];
const SIZES = { phone: { width: 390, height: 844 }, sideways: { width: 863, height: 360 }, desktop: { width: 1366, height: 768 } } as const;

const server = await createServer({ configFile: path.join(clientRoot, 'vite.config.ts'), server: { port: 5199, strictPort: false }, logLevel: 'silent' });
await server.listen();
const base = server.resolvedUrls!.local[0]!.replace(/\/$/, '');
const browser = await chromium.launch();
try {
  for (const [size, viewport] of Object.entries(SIZES)) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: size !== 'desktop', isMobile: size !== 'desktop' });
    const page = await context.newPage();
    await page.route('**/api/**', (route) => route.fulfill({ status: 404, json: { error: 'off' } }));
    await page.route('**/api/status', (route) => route.fulfill({ json: { online: true, players: 24, checkedAt: '2026-12-22T00:00:00.000Z', peak: { today: 41, record: 96 } } }));
    await page.route('**/api/codes/public', (route) => route.fulfill({ json: { codes: [
      { key: 'SAMPLECODE1', label: 'Sample: welcome gift', vipLevel: 0, vipDays: 0, expiresAt: '2026-12-31T15:59:00Z', usesLeft: null, bound: true, items: [{ name: 'APT Capsule (1h)', count: 2 }, { name: 'OSF Premium Gacha Box', count: 1 }] },
      { key: 'SAMPLECODE2', label: 'Sample: VIP weekend', vipLevel: 1, vipDays: 3, expiresAt: '2026-12-27T15:59:00Z', usesLeft: 37, bound: false, items: [] },
    ] } }));
    await page.route('**/api/discord', (route) => route.fulfill({ json: { url: 'https://discord.gg/wJTREXRPSE', name: 'OldSkool', online: 37, members: 280 } }));
    for (const name of pages) {
      await page.goto(`${base}/${name === 'home' ? '' : `${name}/`}`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.documentElement.classList.contains('has-art'), undefined, { timeout: 20_000 }).catch(() => {});
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(out, `${name}-${size}-first.png`) });
      // the whole page: the first screen keeps the screen's height, pictures load, the Play bar is left out
      await page.addStyleTag({ content: `.hero{min-height:${viewport.height - 65}px!important}html:not(.subpage) body::before{height:${viewport.height}px!important}.play-bar{display:none}.top-bar{position:relative}` });
      await page.evaluate(async () => {
        for (const img of document.querySelectorAll('img')) { img.loading = 'eager'; await img.decode().catch(() => {}); }
      });
      await page.screenshot({ path: path.join(out, `${name}-${size}-full.png`), fullPage: true });
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      console.log(`${name} ${size}: ${wide > 0 ? `scrolls sideways by ${wide}px` : 'ok'}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}
