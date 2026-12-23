// The News page (owner 2026-12-22): every patch note, newest first (content/news, built into the page); the newest few open,
// the older ones folded. A link from the home page opens its post. No game code.
import { content } from 'virtual:site-content';
import { closingCall, footer, pageHead, playBar, postIds, topBar } from './chrome';
import { el, showLobbyArt, siteRoot } from './page';
import './site.css';

const OPEN = 4;

const root = siteRoot('news-page');
const head = pageHead('News', 'Patch notes, events and everything new.');
const ids = postIds(content.news);

const posts = content.news.map((post, i) => {
  const body = el('div', { class: 'site-text' });
  body.innerHTML = post.html; // built from the Markdown files, escaped there (siteContent.ts)
  return el('details', { class: 'post', id: ids[i]!, ...(i < OPEN ? { open: '' } : {}) },
    el('summary', {}, el('time', { datetime: post.date }, post.date), el('h2', {}, post.title)),
    body);
});

root.replaceChildren(topBar('news'), head,
  el('div', { class: 'wrap wrap-narrow' },
    ...(posts.length === 0 ? [el('p', { class: 'site-quiet' }, 'No news yet.')] : posts), closingCall()),
  footer(), playBar(head));
showLobbyArt();

const asked = document.getElementById(decodeURIComponent(location.hash.slice(1)));
if (asked instanceof HTMLDetailsElement) {
  asked.open = true;
  asked.scrollIntoView();
}
