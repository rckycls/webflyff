// Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md): the panel on the Free & VIP
// page for a logged-in account: the account's invite link with Copy, the four share buttons (each network's picture with
// its name small and bold below), the weekly share reward, the welcome gift of an invited account, the counts and the
// friend rewards' Claim. What it does is invite/inviteFlow.ts, the same as the game's window; a reward claimed here goes
// by in-game mail to the account's online or most played character. While the feature is off the section is empty and
// hidden. No game code (`npm run check:public-build`).

import { INVITE_TEXTS, InviteFlow } from '../invite/inviteFlow';
import type { InviteFlowHost, InviteView } from '../invite/inviteFlow';
import { shareIcon } from '../invite/inviteIcons';
import { SHARE_NETWORKS } from '../invite/inviteShare';
import { el } from './page';

export const INVITE_PANEL_TEXTS = {
  heading: 'Invite Friends',
  intro: 'Share your link. A friend who joins by it gets an APT Capsule (1h). You get an APT Capsule (2h) when they reach level 100.',
  mail: 'Rewards come by in-game mail, bound to the character.',
  welcome: 'Welcome gift: APT Capsule (1h)',
} as const;

export function invitePanel(host: InviteFlowHost): HTMLElement {
  const section = el('section', { class: 'site-panel invite-panel', 'aria-labelledby': 'invite-head' });
  section.hidden = true;

  const link = el('input', { class: 'invite-link', type: 'text', readonly: '', 'aria-label': 'Your invite link' });
  link.addEventListener('focus', () => link.select());
  const button = (label: string, name: string, press: () => void): HTMLButtonElement => {
    const made = el('button', { type: 'button', class: 'invite-button', 'data-invite': name }, label);
    made.addEventListener('click', press);
    return made;
  };
  const copy = button('Copy', 'copy', () => void flow.copyLink());
  const shares = SHARE_NETWORKS.map((network) => {
    const made = el('button', {
      type: 'button', class: 'invite-share-button', 'data-share': network.id,
      title: network.id === 'tiktok' ? 'Copy the link and a caption for TikTok' : `Share on ${network.name}`,
    }, shareIcon(document, network.id, 40), el('span', { class: 'invite-share-name' }, network.name));
    // the click itself opens the tab: nothing waits before it
    made.addEventListener('click', () => void flow.share(network.id));
    return made;
  });
  const shareLine = el('p', { class: 'invite-week' });
  const welcomeButton = button('Claim', 'claim-welcome', () => void flow.claim('welcome'));
  const welcome = el('div', { class: 'invite-row invite-welcome' }, el('span', {}, INVITE_PANEL_TEXTS.welcome), welcomeButton);
  const invited = el('li', {});
  const reached = el('li', {});
  const week = el('span', {});
  const friendButton = button('Claim', 'claim-friend', () => void flow.claim('friend'));
  const note = el('p', { class: 'invite-note', role: 'status', 'aria-live': 'polite' });
  const body = el('div', { class: 'invite-body' },
    el('div', { class: 'invite-link-row' }, link, copy),
    el('div', { class: 'invite-share' }, ...shares),
    shareLine, welcome,
    el('ul', { class: 'invite-counts' }, invited, reached),
    el('div', { class: 'invite-row' }, week, friendButton));
  const parts = [
    el('h2', { id: 'invite-head' }, INVITE_PANEL_TEXTS.heading),
    el('p', { class: 'site-quiet' }, INVITE_PANEL_TEXTS.intro, ' ', INVITE_PANEL_TEXTS.mail),
    body, note,
  ];

  const render = (view: InviteView): void => {
    const status = view.status !== null && view.status.on ? view.status : null;
    // nothing while it loads, is off, or could not be read at all (an old or unreachable service): a panel that may not
    // be there never flashes, and the page has its own line for a service it cannot reach
    if (view.step === 'off' || view.step === 'loading' || view.status === null) {
      section.hidden = true;
      section.replaceChildren();
      return;
    }
    if (section.childElementCount === 0) section.append(...parts);
    section.hidden = false;
    body.hidden = status === null;
    const active = view.step === 'shown' && status !== null;
    link.value = view.link;
    copy.disabled = !active;
    for (const share of shares) share.disabled = !active;
    shareLine.textContent = status === null ? '' : status.shareClaimed ? INVITE_TEXTS.shareDone : INVITE_TEXTS.shareOpen;
    shareLine.dataset.state = status?.shareClaimed === true ? 'done' : 'open';
    welcome.hidden = status?.welcome !== 'open';
    welcomeButton.disabled = !active || status.welcome !== 'open';
    invited.textContent = status === null ? '' : `Friends invited: ${status.invited}`;
    reached.textContent = status === null ? '' : `Reached level ${status.level}: ${status.reached}`;
    week.textContent = status === null ? '' : `Rewards this week: ${status.paidThisWeek} of ${status.perWeek}`;
    friendButton.disabled = !active || status.claimable <= 0;
    note.dataset.step = view.step;
    note.textContent = view.note;
  };
  const flow = new InviteFlow(host, render);
  void flow.load();
  return section;
}
