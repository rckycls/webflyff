// `npx tsx apps/client/scripts/retitleAppIcon.ts`: the owner's app icon picture (scripts/appIcon.jpg, a capped character on
// lime green with OSFLYFF written behind) with the words behind redrawn as OLDSKOOL (owner 2026-12-22, "rename everything
// that says osflyff and just use oldskool"), into scripts/appIconOldskool.png. The character is kept: every green pixel
// reached from the picture's edge is background and is painted over. Then run drawAppIcons.ts and drawShareCard.ts.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = `data:image/jpeg;base64,${(await readFile(path.join(here, 'appIcon.jpg'))).toString('base64')}`;

const browser = await chromium.launch();
try {
  const tab = await browser.newPage();
  await tab.evaluate('globalThis.__name = (f) => f');
  const png = await tab.evaluate(async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const size = image.width;
    const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      return [c, c.getContext('2d', { willReadFrequently: true })!];
    };
    const [front, f] = make();
    f.drawImage(image, 0, 0);
    const data = f.getImageData(0, 0, size, size);
    const px = data.data;
    // the lime and its lighter and darker words: green leads both other colours
    const green = (i: number): boolean => px[i + 1]! > px[i]! + 6 && px[i + 1]! > px[i + 2]! + 40;
    const seen = new Uint8Array(size * size);
    const queue: number[] = [];
    const visit = (x: number, y: number): void => {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      const n = y * size + x;
      if (seen[n] === 1 || !green(n * 4)) return;
      seen[n] = 1;
      queue.push(n);
    };
    for (let i = 0; i < size; i++) { visit(i, 0); visit(i, size - 1); visit(0, i); visit(size - 1, i); }
    for (let head = 0; head < queue.length; head++) {
      const n = queue[head]!;
      const x = n % size, y = Math.floor(n / size);
      visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
    }
    for (let n = 0; n < seen.length; n++) if (seen[n] === 1) px[n * 4 + 3] = 0;
    f.putImageData(data, 0, 0);

    const [back, b] = make();
    const glow = b.createRadialGradient(size * 0.45, size * 0.68, size * 0.05, size * 0.5, size * 0.55, size * 0.75);
    glow.addColorStop(0, '#c4ee55');
    glow.addColorStop(0.45, '#77d21a');
    glow.addColorStop(1, '#56b508');
    b.fillStyle = glow;
    b.fillRect(0, 0, size, size);
    b.save();
    b.translate(size / 2, size / 2);
    b.rotate(0.2);
    b.textBaseline = 'middle';
    const words = ['OLDSKOOL', 'FLY FOR FUN', 'OLDSKOOL', 'LEVEL UP', 'PVP', 'OLDSKOOL', 'GUILD WAR'];
    for (let row = 0, y = -size * 0.72; y < size * 0.72; row++, y += size * 0.105) {
      let x = -size * 0.85 + (row % 3) * size * 0.11;
      for (let i = row * 2; x < size * 0.85; i++) {
        const word = words[i % words.length]!;
        const big = word === 'OLDSKOOL';
        b.font = `800 ${big ? size * 0.075 : size * 0.05}px 'Segoe UI', Arial, sans-serif`;
        b.fillStyle = big ? 'rgba(255,255,255,0.5)' : 'rgba(20,90,0,0.38)';
        b.fillText(word, x, y);
        x += b.measureText(word).width + size * 0.045;
      }
    }
    b.restore();
    b.drawImage(front, 0, 0);
    return back.toDataURL('image/png').split(',')[1]!;
  }, source);
  await writeFile(path.join(here, 'appIconOldskool.png'), Buffer.from(png, 'base64'));
} finally {
  await browser.close();
}
console.log('scripts/appIconOldskool.png written');
