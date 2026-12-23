// The Features page (owner 2026-12-22): everything that is different here, a block for each part of the game (facts.ts),
// with the game's pictures between. No game code (`npm run check:public-build`).
import { closingCall, footer, pageHead, playBar, section, topBar } from './chrome';
import { FEATURES } from './facts';
import { el, showLobbyArt, siteRoot } from './page';
import { icon } from './vipIcons';
import './site.css';

const root = siteRoot('features-page');
const head = pageHead('Features', 'The classic FlyFF you remember, with a lot more to do.');

const list = (items: string[]): HTMLElement => el('ul', { class: 'ticks' }, ...items.map((text) => el('li', {}, text)));

const features = el('ul', { class: 'cards cards-wide' }, ...FEATURES.map((feature) => el('li', { class: 'card' },
  el('span', { class: 'card-icon' }, icon(feature.icon, 'card-svg')),
  el('h2', {}, feature.title),
  el('p', {}, feature.text),
  list(feature.points))));

const events = section('events', 'Every day', 'Reasons to log in', null,
  el('ul', { class: 'cards' },
    el('li', { class: 'card' }, el('h3', {}, 'Hide and Seek'),
      el('p', {}, 'At 12:00 noon and 8:00 PM (Philippine time). Find the hider in Madrigal and win a box.')),
    el('li', { class: 'card' }, el('h3', {}, 'Daily vote reward'),
      el('p', {}, 'Vote for the server once a day and get scrolls and stones by mail.')),
    el('li', { class: 'card' }, el('h3', {}, 'Quiz Event and codes'),
      el('p', {}, 'Answer quizzes for prizes, and redeem the codes we post on Discord.'))));

const trade = section('trade', 'Comfort', 'Less busywork', null,
  el('ul', { class: 'cards' },
    el('li', { class: 'card' }, el('h3', {}, 'Teleport and Job Change'), el('p', {}, 'Both are one tap away in the Start menu.')),
    el('li', { class: 'card' }, el('h3', {}, 'A bigger bag'), el('p', {}, 'Used-up items stack to 9999, and Lock Item keeps your gear safe.')),
    el('li', { class: 'card' }, el('h3', {}, 'Your own look'), el('p', {}, 'Show or hide each fashion piece, and pick up to 12 top icons.'))));

root.replaceChildren(topBar('features'), head, el('div', { class: 'wrap' }, features, events, trade, closingCall()), footer(), playBar(head));
showLobbyArt();
