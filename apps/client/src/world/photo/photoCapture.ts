// custom (owner 2026-12-25, Photo Mode): the picture Capture saves, and where it goes.
//
// The picture is the game's canvas alone, at its own pixel size (the screen's, at the renderer's pixel ratio): nothing of
// the page over it (the toolbar, the flash) can be in it. The canvas is copied to a 2D canvas right after the frame's draw,
// in the same task (a WebGL canvas made without `preserveDrawingBuffer` is empty once the browser has shown it), and the
// watermark is drawn on the copy (owner 2026-12-25: "include a small water mark on the edge").
//
//   PC      the PNG is downloaded
//   phone   the share menu with the picture, where the browser has one for files (its "Save image" puts it with the
//           phone's photos); else the PNG is downloaded. Facebook's and Messenger's own browsers can do neither and say so
//
// The save is the Dungeon Grade picture's (`dungeon/gradeShare.ts` `ShareEnv`).

import { SHARE_LINE } from '../dungeon/gradeShare';
import type { ShareEnv } from '../dungeon/gradeShare';

/** The game's name (`siteSeo.ts` `SITE_NAME`, a build file the game's code cannot import), the watermark's text. */
export const WATERMARK = 'OldSkool';

export const PHOTO_LINE = {
  saved: 'Picture saved.',
  failed: 'The picture could not be made. Please try again.',
} as const;

const two = (n: number): string => String(n).padStart(2, '0');

/** The picture's file name, by the player's own clock: `oldskool-20261225-153012.png`. */
export function photoName(at: Date): string {
  const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}`;
  const time = `${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `${WATERMARK.toLowerCase()}-${day}-${time}.png`;
}

/**
 * The watermark on a picture of `width` x `height` pixels: its text's size (2.2% of the short side, 12 px at least, so it
 * stays small on a big screen and readable on a small one) and its bottom right corner, 1.2 sizes in from the edges.
 */
export function watermarkPlace(width: number, height: number): { size: number; x: number; y: number } {
  const size = Math.max(12, Math.round(Math.min(width, height) * 0.022));
  const margin = Math.round(size * 1.2);
  return { size, x: width - margin, y: height - margin };
}

/** A copy of `source` (the game's canvas, just drawn) with `watermark` at its bottom right; none for null. */
export function composePhoto(source: HTMLCanvasElement, doc: Document, watermark: string | null): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const context = canvas.getContext('2d');
  if (context === null || canvas.width === 0 || canvas.height === 0) throw new Error('no picture to copy');
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0);
  if (watermark !== null && watermark !== '') {
    const { size, x, y } = watermarkPlace(canvas.width, canvas.height);
    context.font = `bold ${size}px Arial, Helvetica, sans-serif`;
    context.textAlign = 'right';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    // white on a dark rim: read over snow and over a night sky alike
    context.globalAlpha = 0.55;
    context.lineWidth = Math.max(2, size / 6);
    context.strokeStyle = '#000';
    context.strokeText(watermark, x, y);
    context.globalAlpha = 0.85;
    context.fillStyle = '#fff';
    context.fillText(watermark, x, y);
    context.globalAlpha = 1;
  }
  return canvas;
}

/** The PNG of `canvas`. */
export function photoBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (canvas.width === 0 || canvas.height === 0) {
      reject(new Error('the picture is empty'));
      return;
    }
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error('the picture could not be written'));
      else resolve(blob);
    }, 'image/png');
  });
}

const errorName = (error: unknown): string => (error instanceof Error ? error.name : '');

/**
 * Saves `picture` and gives the line to tell the player ('' for none: the share menu took it, or the player closed it).
 * Never rejects.
 */
export async function savePhoto(picture: Blob, name: string, env: ShareEnv): Promise<string> {
  if (env.phone) {
    const file = new File([picture], name, { type: 'image/png' });
    if (env.canShare(file)) {
      try {
        await env.share({ files: [file] });
        return '';
      } catch (error) {
        if (errorName(error) === 'AbortError') return '';
        // refused (the press was too long ago, or the phone's own rule): the picture is saved instead
      }
    }
  }
  if (!env.canSave) return SHARE_LINE.otherBrowser;
  env.save(picture, name);
  return PHOTO_LINE.saved;
}
