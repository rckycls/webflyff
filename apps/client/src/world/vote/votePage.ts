// custom (owner 2026-11-26, GTOP100 daily vote): the GTOP100 page, opened in the player's own browser (a new tab or
// window), never inside the game. The listing is https://gtop100.com/Flyff/server-107338; GTOP100's pingback reads the
// vote's reference from `?vote=1&pingUsername=<token>` on it (gtop100.com/test/pingback), so a vote that can earn the
// reward opens it with the account's open token, and any other press opens the listing as it is.
//
// One named tab: every press reuses it (a GTOP100 tab still open is brought back to the front and reloaded), so presses
// never pile up windows. The new tab is opened empty and then sent to GTOP100, so the game can cut its `opener` first:
// a page with ads could otherwise move the game's own tab (reverse tabnabbing). `blocked` when the browser opened
// nothing (a pop-up blocker): the window then shows a plain link the player can tap.

export const GTOP100_LISTING = 'https://gtop100.com/Flyff/server-107338';
export const VOTE_TAB_NAME = 'osflyff_gtop100';

/** The listing, with the vote's token when it has one (A-Z and 0-9 only, as GTOP100 asks). */
export function voteUrl(token: string | null): string {
  return token !== null && /^[A-Z0-9]{16}$/.test(token) ? `${GTOP100_LISTING}?vote=1&pingUsername=${token}` : GTOP100_LISTING;
}

/** Opens (or reuses) the vote tab at `url`. Must run inside the press itself: browsers allow a new tab only then. */
export function openVotePage(win: Pick<Window, 'open'>, url: string): 'opened' | 'blocked' {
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
    // the tab from an earlier press, already on GTOP100 (another site's page): its opener was cut when it was opened
  }
  try {
    tab.location.href = url;
  } catch {
    return 'blocked';
  }
  try {
    tab.focus();
  } catch {
    // some browsers refuse focus(); the tab is open all the same
  }
  return 'opened';
}
