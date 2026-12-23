// Search and share tags for the site's pages (2026-12-15, owner: "check our SEO"), put into the pages when they are built:
//
// - each page's title, description, canonical address and share card (Open Graph, so a link in Discord or Facebook shows a
//   title, a text and a picture); the 404 page asks search engines to leave it out;
// - the home page also carries its news and About text as plain HTML (visually hidden, replaced by the page's own script
//   as soon as it runs), because the page is drawn by script and a crawler that does not run it would see an empty page;
// - `robots.txt` and `sitemap.xml` at the site's root.
//
// The site's address is `https://osflyff.online`; a build for another address sets `SITE_ORIGIN`.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { readSiteContent, type SiteContent } from './siteContent';

export const DEFAULT_ORIGIN = 'https://osflyff.online';
export const SITE_NAME = 'OldSkool';
/** The share card's picture, `content/share-card.png` (1200 x 630, scripts/drawShareCard.ts), served at the site's root. */
export const SHARE_CARD_FILE = 'share-card.png';
export const SHARE_CARD_PATH = `/${SHARE_CARD_FILE}`;
/** Without it: this screenshot of content/screenshots. */
export const SHARE_IMAGE = '02-boss-fight.webp';
/** The posts the home page's plain HTML carries (the page itself shows them all). */
export const PRERENDERED_POSTS = 10;

export interface PageSeo { title: string; description: string; path: string; index: boolean }

/** The pages, by the file that makes them. */
export const PAGES: Record<string, PageSeo> = {
  'index.html': {
    title: 'OldSkool: free FlyFF in your browser, on PC and phone',
    description: 'OldSkool is a free to play FlyFF server in your browser on a PC, tablet or phone, with nothing to install. EXP, penya and drops x100, dungeons, pets, guilds and every job up to Master and Hero.',
    path: '/', index: true,
  },
  'features/index.html': {
    title: 'Features · OldSkool',
    description: 'Dungeons graded C to SSS, Pet Rebirth, giant looter pets, Auto Play, guild buffs, new weapons and sets, all free to play in your browser.',
    path: '/features/', index: true,
  },
  'rates/index.html': {
    title: 'Rates, drops and awakening options · OldSkool',
    description: 'EXP, penya and drops x100. Where items drop, upgrade and piercing chances and every awakening option on OldSkool.',
    path: '/rates/', index: true,
  },
  'start/index.html': {
    title: 'Getting started · OldSkool',
    description: 'How to start playing OldSkool: make an account, open the game in your browser and level up.',
    path: '/start/', index: true,
  },
  'news/index.html': {
    title: 'News and patch notes · OldSkool',
    description: 'Every OldSkool patch note and event, newest first.',
    path: '/news/', index: true,
  },
  'codes/index.html': {
    title: 'Free redeem codes · OldSkool',
    description: 'The redeem codes you can use right now on OldSkool, with what each one gives and when it ends.',
    path: '/codes/', index: true,
  },
  'sign-up/index.html': {
    title: 'Sign up · OldSkool',
    description: 'Make your free OldSkool account and play FlyFF in your browser, on a PC, tablet or phone.',
    path: '/sign-up/', index: true,
  },
  'vip/index.html': {
    title: 'Free to play and VIP · OldSkool',
    description: 'OldSkool is free to play. VIP is an optional monthly extra: more dungeon runs, more Auto Play, your own Vendor Stall and more.',
    path: '/vip/', index: true,
  },
  'play/index.html': {
    title: 'Play OldSkool in your browser',
    description: 'Play OldSkool, the classic FlyFF world, right in your browser on a PC, tablet or phone.',
    path: '/play/', index: true,
  },
  '404.html': { title: 'Page not found · OldSkool', description: 'There is no page at this address.', path: '/404.html', index: false },
};

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** The origin without a slash at its end. */
export function siteOrigin(env: Record<string, string | undefined> = process.env): string {
  return (env.SITE_ORIGIN?.trim() || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

/** The `<title>` and the tags for `page`; `image` is a path on the site (the share card's picture), or null. */
export function headTags(page: PageSeo, origin: string, image: string | null): string {
  const url = origin + page.path;
  const lines = [
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    page.index ? `<meta name="robots" content="index, follow" />` : `<meta name="robots" content="noindex" />`,
  ];
  if (page.index) {
    lines.push(
      `<link rel="canonical" href="${escapeHtml(url)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="${SITE_NAME}" />`,
      `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
      `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
      `<meta property="og:url" content="${escapeHtml(url)}" />`,
      `<meta name="twitter:card" content="${image === null ? 'summary' : 'summary_large_image'}" />`,
      `<meta name="twitter:title" content="${escapeHtml(page.title)}" />`,
      `<meta name="twitter:description" content="${escapeHtml(page.description)}" />`,
    );
    if (image !== null) {
      lines.push(`<meta property="og:image" content="${escapeHtml(origin + image)}" />`, `<meta name="twitter:image" content="${escapeHtml(origin + image)}" />`);
      if (image === SHARE_CARD_PATH) lines.push(`<meta property="og:image:width" content="1200" />`, `<meta property="og:image:height" content="630" />`);
    }
  }
  return lines.join('\n    ');
}

/** The home page's structured data: the site and the game, as JSON for `<script type="application/ld+json">`. */
export function homeJsonLd(origin: string): string {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: SITE_NAME, url: `${origin}/` },
      {
        '@type': 'VideoGame', name: SITE_NAME, url: `${origin}/`, description: PAGES['index.html']!.description,
        genre: 'MMORPG', gamePlatform: ['Web browser', 'Android', 'iOS'], playMode: 'MultiPlayer', applicationCategory: 'Game',
        inLanguage: 'en',
      },
    ],
  };
  // a "<" in the data cannot end the script
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** The home page's news and About text as plain HTML, visually hidden (`.site-prerender`, site.css). */
export function homePlainHtml(content: SiteContent, origin: string): string {
  const posts = content.news.slice(0, PRERENDERED_POSTS).map((post) =>
    `<article><h3>${escapeHtml(post.title)}</h3><time datetime="${post.date}">${post.date}</time>${post.html}</article>`).join('');
  const about = content.aboutHtml === '' ? '' : `<section><h2>About ${SITE_NAME}</h2>${content.aboutHtml}</section>`;
  const links = `<nav><a href="${origin}/play/">Play</a> <a href="${origin}/sign-up/">Sign up</a> <a href="${origin}/features/">Features</a> <a href="${origin}/rates/">Rates and drops</a> <a href="${origin}/vip/">Free to play and VIP</a> <a href="${origin}/start/">Getting started</a> <a href="${origin}/news/">News</a> <a href="${origin}/codes/">Codes</a></nav>`;
  return `<div class="site-prerender"><h1>${SITE_NAME}: play FlyFF in your browser</h1>${links}<section><h2>News</h2>${posts}</section>${about}</div>`;
}

/** `robots.txt`: everything open except the web service's addresses. */
export function robotsTxt(origin: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
}

/** `sitemap.xml`: the indexable pages; the home page's date is the newest post's. */
export function sitemapXml(origin: string, newest: string | undefined): string {
  const urls = Object.values(PAGES).filter((page) => page.index).map((page) => {
    const lastmod = page.path === '/' && newest !== undefined ? `<lastmod>${newest}</lastmod>` : '';
    return `  <url><loc>${escapeHtml(origin + page.path)}</loc>${lastmod}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/** The page file (a key of `PAGES`) for the path Vite gives `transformIndexHtml`: `/index.html`, `/sign-up/index.html`, `/` ... */
export function pageKey(htmlPath: string): string | undefined {
  const clean = htmlPath.split('?')[0]!.replace(/^\/+/, '');
  const file = clean === '' || clean.endsWith('/') ? `${clean}index.html` : clean;
  return Object.hasOwn(PAGES, file) ? file : undefined;
}

/** `html` with its title, tags and (home) plain content changed for `key`. */
export function seoHtml(html: string, key: string, content: SiteContent, origin: string, image: string | null): string {
  const page = PAGES[key]!;
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
  let extra = headTags(page, origin, image);
  if (key === 'index.html') extra += `\n    <script type="application/ld+json">${homeJsonLd(origin)}</script>`;
  out = out.replace('</head>', `    ${extra}\n  </head>`);
  if (key === 'index.html' || key === 'news/index.html') out = out.replace(/(<main id="site">)/, `$1${homePlainHtml(content, origin)}`);
  return out;
}

/** The plugin: the tags in every page, and `robots.txt` and `sitemap.xml` in the build. */
export function siteSeo(contentDir: string): Plugin {
  const origin = siteOrigin();
  let building = false;
  const content = (): SiteContent => readSiteContent(contentDir, () => {});
  /** The share card's picture: the card (else the boss fight screenshot, else the first one), as the build puts it (`/client/site/<name>`), or none in the dev server. */
  const shareImage = (c: SiteContent): string | null => {
    if (building && existsSync(path.join(contentDir, SHARE_CARD_FILE))) return SHARE_CARD_PATH;
    const name = c.screenshots.includes(SHARE_IMAGE) ? SHARE_IMAGE : c.screenshots[0];
    return building && name !== undefined ? `/client/site/${encodeURIComponent(name)}` : null;
  };
  return {
    name: 'flyffweb-site-seo',
    configResolved(config) {
      building = config.command === 'build';
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const key = pageKey(ctx.path);
        if (key === undefined) return html;
        const c = content();
        return seoHtml(html, key, c, origin, shareImage(c));
      },
    },
    generateBundle() {
      const newest = content().news[0]?.date;
      const card = path.join(contentDir, SHARE_CARD_FILE);
      if (existsSync(card)) this.emitFile({ type: 'asset', fileName: SHARE_CARD_FILE, source: readFileSync(card) });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt(origin) });
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(origin, newest) });
    },
  };
}

