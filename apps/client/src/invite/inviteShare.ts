// Invite Friends (2026-12-25): the invite link and the share buttons, for the game's window and the site's panel. Each
// button opens the network's own share page with the link (the player posts it there, or not: nobody checks). TikTok has
// no share page for a link, so its button copies the link with a caption to paste in a post.

export type ShareNetwork = 'facebook' | 'x' | 'threads' | 'tiktok';

export const SHARE_NETWORKS: ReadonlyArray<{ id: ShareNetwork; name: string }> = [
  { id: 'facebook', name: 'Facebook' }, { id: 'x', name: 'X' }, { id: 'threads', name: 'Threads' }, { id: 'tiktok', name: 'TikTok' },
];

export const SHARE_CAPTION = 'Come play OldSkool Flyff with me, free in your browser!';

/** The account's invite link: the site's home page with its code. */
export function inviteLink(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/?ref=${encodeURIComponent(code)}`;
}

/** The network's own share page for the link; null for TikTok, which has none. */
export function shareUrl(network: ShareNetwork, link: string): string | null {
  const url = encodeURIComponent(link);
  if (network === 'facebook') return `https://www.facebook.com/sharer/sharer.php?u=${url}`;
  if (network === 'x') return `https://x.com/intent/post?text=${encodeURIComponent(SHARE_CAPTION)}&url=${url}`;
  if (network === 'threads') return `https://www.threads.net/intent/post?text=${encodeURIComponent(`${SHARE_CAPTION} ${link}`)}`;
  return null;
}

/** What the TikTok button (with the caption) and the Copy button (the link alone) put on the clipboard. */
export function copyText(link: string, withCaption: boolean): string {
  return withCaption ? `${SHARE_CAPTION} ${link}` : link;
}

/**
 * Opens a share page in a new tab; false when the browser opened nothing (a pop-up blocker). Must run inside the press
 * itself. The tab is opened empty, its `opener` cut, and only then sent to the network, so that page can never move the
 * game's or the site's own tab; `noopener` in window.open's features would do the same but always answers null, so a
 * blocked tab could not be told from an opened one.
 */
export function openSharePage(win: Pick<Window, 'open'>, url: string): boolean {
  if (!/^https:\/\//.test(url)) return false;
  try {
    const tab = win.open('', '_blank');
    if (tab === null || tab === undefined) return false;
    tab.opener = null;
    tab.location.replace(url);
    return true;
  } catch {
    return false;
  }
}
