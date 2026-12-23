import { expect, it } from 'vitest';
import { PAGES, homeJsonLd, homePlainHtml, pageKey, robotsTxt, seoHtml, siteOrigin, sitemapXml } from '../siteSeo';
import type { SiteContent } from '../siteContent';

const ORIGIN = 'https://osflyff.online';
const content: SiteContent = {
  news: [{ date: '2026-12-11', title: 'Pets <b>& cards</b>', html: '<p>Hello</p>' }, { date: '2026-12-09', title: 'Launch', html: '<p>Open</p>' }],
  aboutHtml: '<p>About text</p>',
  screenshots: ['02-boss-fight.webp'],
};
const SHELL = '<html><head>\n<title>FlyFF</title>\n</head><body><main id="site"><noscript>JS</noscript></main></body></html>';

it('puts the title, description, canonical address and share card into the home page', () => {
  const html = seoHtml(SHELL, 'index.html', content, ORIGIN, '/client/site/02-boss-fight.webp');
  expect(html).toContain(`<title>${PAGES['index.html']!.title}</title>`);
  expect(html).not.toContain('<title>FlyFF</title>');
  expect(html).toContain('<meta name="description" content="OldSkool is a free to play FlyFF server');
  expect(html).toContain('<link rel="canonical" href="https://osflyff.online/" />');
  expect(html).toContain('<meta property="og:image" content="https://osflyff.online/client/site/02-boss-fight.webp" />');
  expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  expect(html).toContain('<meta name="robots" content="index, follow" />');
});

it('tells the size of the share card, and only of the card', () => {
  expect(seoHtml(SHELL, 'index.html', content, ORIGIN, '/share-card.png')).toContain('<meta property="og:image:width" content="1200" />');
  expect(seoHtml(SHELL, 'index.html', content, ORIGIN, '/client/site/02-boss-fight.webp')).not.toContain('og:image:width');
});

it('carries the news and About text as plain HTML in the home page, escaped, the newest posts only up to the cap', () => {
  const html = seoHtml(SHELL, 'index.html', content, ORIGIN, null);
  expect(html).toContain('<main id="site"><div class="site-prerender"><h1>OldSkool: play FlyFF in your browser</h1>');
  expect(html).toContain('<h3>Pets &lt;b&gt;&amp; cards&lt;/b&gt;</h3>');
  expect(html).toContain('<p>About text</p>');
  expect(html).toContain('<noscript>JS</noscript>');
  const many: SiteContent = { ...content, news: Array.from({ length: 30 }, (_, i) => ({ date: '2026-12-01', title: `Post ${i}`, html: '' })) };
  expect(homePlainHtml(many, ORIGIN).match(/<article>/g)).toHaveLength(10);
  expect(seoHtml(SHELL, 'sign-up/index.html', content, ORIGIN, null)).not.toContain('site-prerender');
});

it('asks search engines to leave the 404 page out, and gives it no share card', () => {
  const html = seoHtml(SHELL, '404.html', content, ORIGIN, '/x.webp');
  expect(html).toContain('<meta name="robots" content="noindex" />');
  expect(html).not.toContain('canonical');
  expect(html).not.toContain('og:');
});

it('the structured data cannot end its script', () => {
  const json = homeJsonLd(ORIGIN);
  expect(JSON.parse(json)['@graph'].map((n: { '@type': string }) => n['@type'])).toEqual(['WebSite', 'VideoGame']);
  expect(homeJsonLd('https://x/</script>')).not.toContain('</script>');
});

it('robots.txt names the sitemap and keeps crawlers off the web service; the sitemap lists the indexable pages', () => {
  expect(robotsTxt(ORIGIN)).toBe('User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://osflyff.online/sitemap.xml\n');
  const xml = sitemapXml(ORIGIN, '2026-12-11');
  expect(xml).toContain('<loc>https://osflyff.online/</loc><lastmod>2026-12-11</lastmod>');
  for (const p of ['/sign-up/', '/vip/', '/play/', '/features/', '/rates/', '/start/', '/news/', '/codes/']) expect(xml).toContain(`<loc>https://osflyff.online${p}</loc>`);
  expect(xml).not.toContain('404');
});

it('finds the page for the paths Vite gives, and the origin from the environment', () => {
  expect(pageKey('/index.html')).toBe('index.html');
  expect(pageKey('/')).toBe('index.html');
  expect(pageKey('/sign-up/')).toBe('sign-up/index.html');
  expect(pageKey('/404.html')).toBe('404.html');
  expect(pageKey('/other.html')).toBeUndefined();
  expect(siteOrigin({})).toBe('https://osflyff.online');
  expect(siteOrigin({ SITE_ORIGIN: 'https://example.test/' })).toBe('https://example.test');
});
