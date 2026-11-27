// custom (owner 2026-11-27, the iPhone's way to a full screen): the home-screen app's files, play/app/ (the manifest
// and its icons, scripts/drawAppIcons.ts), at /play/app/ on the site. The dev server serves them from that folder as it
// is (they are files under the root); the build copies them to dist/play/app/ under the same names, since the manifest
// names its icons by address. `publicDir` is off (vite.config.ts), so nothing else would. (The two files play/index.html
// links, the manifest and the iPhone's icon, Vite also copies to client/ with a hash and links those: they work alike.)

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** The folder's address on the site, and in the build's output. */
export const APP_DIR = 'play/app';

export function homeScreenApp(dir: string): Plugin {
  return {
    name: 'flyffweb-home-screen-app',
    apply: 'build',
    generateBundle() {
      for (const name of readdirSync(dir)) {
        this.emitFile({ type: 'asset', fileName: `${APP_DIR}/${name}`, source: readFileSync(path.join(dir, name)) });
      }
    },
  };
}
