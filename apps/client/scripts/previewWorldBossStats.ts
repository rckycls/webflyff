// `npx tsx apps/client/scripts/previewWorldBossStats.ts`: draws the World Boss's Damage Stats window on a dark world picture
// into docs/world-boss-stats-2026-12-21.png (owner 2026-12-21). Not the game: the window's own DOM, style.css and theme pictures.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const client = path.resolve(here, '..');
const out = path.resolve(here, '../../../../docs/world-boss-stats-2026-12-21.png');
const bundle = await build({ entryPoints: [path.join(client, 'src/world/hud/worldBossStats.ts')], bundle: true, write: false, format: 'iife', globalName: 'WB', platform: 'browser' });
const css = readFileSync(path.join(client, 'src/style.css'), 'utf8');
// the theme's converted pictures (`npm run convert`), as data URLs by their keys without the hash
const ui = path.resolve(client, '../../dist/assets/ui');
const pictures = Object.fromEntries(readdirSync(ui).filter((f) => /^(wndtile|wndedittile0|gau|buttwnd)/.test(f))
  .map((f) => [`ui/${f.replace(/\.[0-9a-f]+\.png$/, '.png')}`, `data:image/png;base64,${readFileSync(path.join(ui, f)).toString('base64')}`]));
const stats = {
  boss: 'World Boss', hpNow: 41_300_000_000, hpMax: 50_000_000_000, secondsLeft: 3_100, barsLeft: 83, myRank: 7, myDamage: 612_000_000, myDps: 4_800_000,
  rows: [
    ['Ahri', 2_840_000_000, 21_300_000], ['Bakbak', 2_310_000_000, 18_900_000], ['Soulhunter', 1_950_000_000, 15_100_000], ['Mavis', 1_420_000_000, 11_800_000],
    ['Kasaka', 1_180_000_000, 9_700_000], ['Lunatic', 870_000_000, 6_900_000], ['You', 612_000_000, 4_800_000], ['Pyro', 540_000_000, 4_100_000],
    ['Zed', 405_000_000, 3_300_000], ['Nyx', 311_000_000, 2_450_000],
  ].map(([name, damage, dps]) => ({ name, damage, dps })),
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
await page.setContent(`<html><body style="margin:0;background:linear-gradient(180deg,#2c4a2a,#1a2a1a 70%,#0d140d);height:560px;position:relative;overflow:hidden"><style>${css}</style><div class="world" style="position:absolute;inset:0"><div id="layer" class="world-hud"></div></div></body></html>`);
await page.addScriptTag({ content: `window.__name = (f) => f;\n${bundle.outputFiles[0]!.text}` });
await page.evaluate(([s, pics]) => {
  const art = { url: (key: string) => (pics as Record<string, string>)[key] ?? '', sheets: null };
  const w = new (window as any).WB.WorldBossStatsWindow(art, () => 'You');
  document.getElementById('layer')!.append(w.element);
  w.update(s);
  // and the same collapsed, under it
  const small = new (window as any).WB.WorldBossStatsWindow(art, () => 'You');
  document.getElementById('layer')!.append(small.element);
  small.update(s);
  small.element.querySelector('.hud-wb-fold').click();
  small.element.style.left = '440px';
}, [{ ...stats, myRank: 12, rows: stats.rows.map((r) => (r.name === 'You' ? { ...r, name: 'Ember' } : r)) }, pictures] as const);
await page.waitForTimeout(800);
await page.screenshot({ path: out });
await browser.close();
console.log(out);
