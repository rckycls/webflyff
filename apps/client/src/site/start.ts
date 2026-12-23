// The Getting Started page (owner 2026-12-22): from no account to the first dungeon. No game code.
import { closingCall, footer, pageHead, playBar, section, topBar } from './chrome';
import { el, showLobbyArt, siteRoot } from './page';
import './site.css';

const root = siteRoot('start-page');
const head = pageHead('Getting Started', 'New here? Four steps and you are flying.');

const step = (title: string, ...body: (Node | string)[]): HTMLElement => el('li', {}, el('h2', {}, title), el('p', {}, ...body));
const link = (href: string, text: string): HTMLElement => el('a', { href }, text);

const steps = el('ol', { class: 'steps steps-long' },
  step('Make your account', link('/sign-up/', 'Sign up here'), ' with a name and a password. It takes a minute.'),
  step('Open the game', link('/play/', 'Press Play'), ', log in and make your character. There is nothing to download.'),
  step('Set up your phone', 'On iPhone or iPad: Share, then Add to Home Screen. On Android: the browser menu, then Add to Home screen. You then play full screen.'),
  step('Level up', 'With x100 EXP, penya and drops you move fast. Pick a job and grow it to Master and Hero.'));

const card = (title: string, text: string): HTMLElement => el('li', { class: 'card' }, el('h3', {}, title), el('p', {}, text));

const tips = section('tips', 'Tips', 'What veterans do first', null,
  el('ul', { class: 'cards' },
    card('Vote every day', 'Start menu, Events, Vote. The reward comes by mail.'),
    card('Use Auto Play', '14 free hours a week. Pet Filter keeps your bag tidy.'),
    card('Find any item', 'Item Directory in the Start menu, under Systems.'),
    card('Run Dark Ivillis', 'From level 60, two clears a day, with upgraded gear in the chests.'),
    card('Join a guild', 'Guild Finder and Party Finder help you find people.'),
    card('Ask on Discord', 'News, codes and help from other players.')));

root.replaceChildren(topBar('start'), head, el('div', { class: 'wrap' }, steps, tips, closingCall()), footer(), playBar(head));
showLobbyArt();
