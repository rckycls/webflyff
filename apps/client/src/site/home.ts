// The home page (website spec §3.2), rebuilt phone first (owner 2026-12-22, "attract more players with just the landing
// page featuring all the custom features and rates"): a first screen with Play free and the server's status, the rates,
// what is different here, the gear odds, screenshots, free to play beside VIP, the latest news and how to start. No game
// code: three.js, the scene and the world stay on /play (`npm run check:public-build`).
import { content } from 'virtual:site-content';
import { closingCall, footer, playBar, postIds, section, topBar } from './chrome';
import { showDiscord } from './discordBox';
import { FEATURES, FREE_PERKS, RATES } from './facts';
import { el, showLobbyArt, siteRoot } from './page';
import { shotLabel } from './shotLabel';
import { watchStatus } from './statusBox';
import { icon } from './vipIcons';
import './site.css';

const root = siteRoot('home-page');
const status = el('p', { class: 'site-status', role: 'status' });
// 2026-12-03 (owner): the online peak, today and ever, under the status (statusBox.ts); hidden until the service gives one
const peak = el('p', { class: 'site-peak', hidden: '' });
// the Discord button: hidden until the web service gives an invite (discordBox.ts)
const discord = el('div', { class: 'home-discord', hidden: '' });

const calls = el('div', { class: 'cta-row' },
  el('a', { class: 'play-button', href: '/play/' }, 'Play free'),
  el('a', { class: 'ghost-button', href: '/sign-up/' }, 'Create account'));

const hero = el('div', { class: 'hero' },
  el('div', { class: 'hero-call' },
    el('div', { class: 'hero-part' },
      el('p', { class: 'site-badge' }, 'Now open · Free to play'),
      el('h1', {}, 'Classic FlyFF, ', el('em', {}, 'in your browser')),
      el('p', { class: 'hero-lead' }, 'Level fast, hunt rare drops and fly with friends on PC or phone. Nothing to download.')),
    el('div', { class: 'hero-part' },
      calls,
      status,
      peak,
      discord)));

const rates = el('ul', { class: 'rates', 'aria-label': 'Server rates' },
  ...RATES.map((rate) => el('li', {}, el('strong', {}, rate.value), el('span', {}, rate.label))));

const features = section('features', 'Why OldSkool', 'The classic game, with much more to do', null,
  el('ul', { class: 'cards' }, ...FEATURES.map((feature) => el('li', { class: 'card' },
    el('span', { class: 'card-icon' }, icon(feature.icon, 'card-svg')),
    el('h3', {}, feature.title),
    el('p', {}, feature.text)))),
  el('p', { class: 'more' }, el('a', { href: '/features/' }, 'See every feature →')));

const gear = section('gear', 'Gear', 'Upgrade, pierce and awaken', 'No hidden odds: every chance is written down.',
  el('ul', { class: 'stats' },
    el('li', {}, el('strong', {}, '+10'), el('span', {}, 'upgrades, safe to +3')),
    el('li', {}, el('strong', {}, '10'), el('span', {}, 'weapon piercing slots')),
    el('li', {}, el('strong', {}, '1–3'), el('span', {}, 'awakening lines'))),
  el('p', { class: 'more' }, el('a', { href: '/rates/' }, 'Rates, drops and odds →')));

// each picture opens full size; its caption comes from the file name
const shots = section('shots', 'Screenshots', 'See it in the game', null,
  content.screenshots.length === 0
    ? el('p', { class: 'site-quiet' }, 'Screenshots coming soon')
    : el('ul', { class: 'shots' }, ...content.screenshots.map((url, i) => el('li', {},
      el('a', { href: url, target: '_blank', rel: 'noopener' },
        el('img', { src: url, alt: shotLabel(url, i), loading: 'lazy' }),
        el('span', {}, shotLabel(url, i)))))));

const list = (items: string[]): HTMLElement => el('ul', { class: 'ticks' }, ...items.map((text) => el('li', {}, text)));

const free = section('free', 'Free to play', 'Play it all without paying',
  'Every job, dungeon and drop is open to free players. VIP is an optional monthly extra that supports the server.',
  el('div', { class: 'versus' },
    el('div', { class: 'plan' },
      el('h3', {}, 'Free'),
      list([...FREE_PERKS])),
    el('div', { class: 'plan plan-vip' },
      el('h3', {}, 'VIP, optional'),
      list(['More dungeon runs and a peek into chests', 'More Auto Play hours', 'Your own Vendor Stall',
        'Monthly gift box and NPC shop discounts', 'Less, or no, EXP lost on death']))),
  el('p', { class: 'more' }, el('a', { href: '/vip/' }, 'Compare the VIP tiers →')));

const latest = content.news.slice(0, 3);
const ids = postIds(latest);
const news = section('news', 'News', 'Always something new', null,
  latest.length === 0
    ? el('p', { class: 'site-quiet' }, 'No news yet.')
    : el('ul', { class: 'news-teasers' }, ...latest.map((post, i) => el('li', {},
      el('a', { href: `/news/#${ids[i]}` }, el('time', { datetime: post.date }, post.date), el('h3', {}, post.title))))),
  el('p', { class: 'more' }, el('a', { href: '/news/' }, 'All patch notes →')));

const steps = section('start', 'Getting started', 'Playing in three steps', null,
  el('ol', { class: 'steps' },
    el('li', {}, el('h3', {}, 'Make an account'), el('p', {}, 'A name and a password. It takes a minute.')),
    el('li', {}, el('h3', {}, 'Press Play'), el('p', {}, 'The game opens right in your browser.')),
    el('li', {}, el('h3', {}, 'Start levelling'), el('p', {}, 'With x100 rates you are fighting giants in no time.'))),
  el('p', { class: 'more' }, el('a', { href: '/start/' }, 'New player guide →')));

root.replaceChildren(
  topBar('home'), hero,
  el('div', { class: 'wrap' }, rates, features, gear, shots, free, news, steps, closingCall()),
  footer(), playBar(hero));

showLobbyArt();
watchStatus(status, fetch.bind(window), document, peak);
void showDiscord(discord, fetch.bind(window));
