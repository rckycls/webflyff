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
