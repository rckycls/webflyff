// `npx tsx apps/client/scripts/drawShareCard.ts`: makes `content/share-card.png` (1200 x 630), the picture Facebook, Discord
// and the others show when the site's link is pasted or advertised (siteSeo.ts: og:image). The boss fight screenshot behind,
// the name and a line on the left, the app icon on the right. Run it again after changing the text or the pictures.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const data = async (file: string, type: string): Promise<string> => `data:${type};base64,${(await readFile(file)).toString('base64')}`;
const shot = await data(path.join(here, '../content/screenshots/02-boss-fight.webp'), 'image/webp');
const icon = await data(path.join(here, 'appIconOldskool.png'), 'image/png');

const html = `<!doctype html><html><body style="margin:0;width:1200px;height:630px;position:relative;overflow:hidden;font-family:'Segoe UI',Arial,sans-serif;color:#fff;background:#080a12">
<img src="${shot}" style="position:absolute;inset:0;width:1200px;height:630px;object-fit:cover">
<div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(6,10,24,.94) 0%,rgba(6,10,24,.82) 48%,rgba(6,10,24,.15) 100%)"></div>
<div style="position:absolute;left:70px;top:120px;width:620px">
  <div style="font-size:112px;font-weight:900;letter-spacing:2px;line-height:1;color:#ffe58a;text-shadow:0 4px 18px rgba(0,0,0,.6)">OldSkool</div>
  <div style="font-size:50px;font-weight:700;margin-top:22px;line-height:1.15">FlyFF in your browser</div>
  <div style="font-size:30px;margin-top:20px;color:#d9e4ff">Free to play · x100 rates · every job to Hero</div>
  <div style="margin-top:38px;display:inline-block;padding:16px 44px;border-radius:999px;background:linear-gradient(180deg,#ffe58a,#f3a81c);color:#2a1a00;font-size:34px;font-weight:800">Play now</div>
  <div style="font-size:26px;margin-top:26px;color:#aab8d8">PC · Android · iPhone · nothing to install</div>
</div>
<img src="${icon}" style="position:absolute;right:70px;top:155px;width:320px;height:320px;border-radius:56px;box-shadow:0 16px 50px rgba(0,0,0,.6)">
</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(html);
  await page.evaluate(async () => { await Promise.all([...document.images].map((i) => i.decode())); });
  await writeFile(path.join(here, '../content/share-card.png'), await page.screenshot({ type: 'png' }));
} finally {
  await browser.close();
}
console.log('content/share-card.png written');
