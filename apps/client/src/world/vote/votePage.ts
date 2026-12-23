// custom (owner 2026-11-26, GTOP100 daily vote): the GTOP100 page, opened in the player's own browser (a new tab or
// window), never inside the game. The listing is https://gtop100.com/Flyff/server-107338; GTOP100's pingback reads the
// vote's reference from `?vote=1&pingUsername=<token>` on it (gtop100.com/test/pingback), so a vote that can earn the
// reward opens it with the account's open token, and any other press opens the listing as it is.
//
// The new tab is opened empty and sent to GTOP100 only after the game cut its `opener`: GTOP100's page (and the ads in
// it) can then never move the game's own tab (reverse tabnabbing). Once a tab has no opener and is on another site,
// Chromium lets the game neither send it elsewhere nor find it by its name (SecurityError; checked 2026-11-26), but it
// does say when the player closed it. So one tab per link: while the tab of the last press is still open on the same
// link, a press brings it to the front (`already`) and opens nothing; once it is closed, or for another link (the vote's
// token came), a press opens a new one. `blocked` when the browser opened nothing (a pop-up blocker): the window then
// shows a plain link the player can tap.

export const GTOP100_LISTING = 'https://gtop100.com/Flyff/server-107338';
export const VOTE_TAB_NAME = 'oldskool_gtop100';

export type OpenResult = 'opened' | 'already' | 'blocked';

/** The listing, with the vote's token when it has one (A-Z and 0-9 only, as GTOP100 asks). */
export function voteUrl(token: string | null): string {
  return token !== null && /^[A-Z0-9]{16}$/.test(token) ? `${GTOP100_LISTING}?vote=1&pingUsername=${token}` : GTOP100_LISTING;
}

/** The tab of the last press and the link it was sent to, while the browser has it. */
let voteTab: { tab: Window; url: string } | null = null;

function focus(tab: Window): void {
  try {
    tab.focus();
  } catch {
    // some browsers refuse focus(); the tab is open all the same
  }
}

function isOpen(tab: Window): boolean {
  try {
    return !tab.closed;
  } catch {
    return false;
  }
}

/** Opens the vote tab at `url`, or brings the open one forward. Must run inside the press itself (browsers allow it then). */
export function openVotePage(win: Pick<Window, 'open'>, url: string): OpenResult {
  const kept = voteTab;
  if (kept !== null && isOpen(kept.tab) && kept.url === url) {
    focus(kept.tab);
    return 'already';
  }
  let tab: Window | null = null;
  try {
    tab = win.open('', VOTE_TAB_NAME);
  } catch {
    tab = null;
  }
  if (tab === null || tab === undefined) return 'blocked';
  try {
    tab.opener = null;
  } catch {
    // a tab of an earlier page found by its name, already on GTOP100 (another site's page): it has no opener of ours
  }
  try {
    tab.location.href = url;
  } catch {
    return 'blocked';
  }
  voteTab = { tab, url };
  focus(tab);
  return 'opened';
}

/** Tests: forget the kept tab. */
export function forgetVoteTab(): void {
  voteTab = null;
}
