// custom (owner 2026-12-15, the dungeon grade): what Facebook, X and Download do with the picture.
//
// Neither site lets a web page attach a picture to a post, so:
//   phone   Facebook and X open the phone's own share menu with the picture, and the player picks the app
//   PC      the picture is copied and the site opens in a new tab: the player pastes it. A browser that refuses the copy saves
//           the picture instead
//   Download, or a phone without a share menu for pictures: the picture is saved. Facebook's and Messenger's own browsers save
//           nothing and say nothing: the share menu where they have one, else a line to open the game in another browser

export type ShareTarget = 'facebook' | 'x' | 'download';

/** What the browser can do (faked by the tests). */
export interface ShareEnv {
  /** A phone or a tablet: the share menu rather than the clipboard. */
  phone: boolean;
  /** The phone's share menu with `file`; absent or `canShare` false: none for pictures. */
  canShare(file: File): boolean;
  share(data: { files: File[]; text?: string }): Promise<void>;
  /** Puts the picture, once it is made, on the clipboard. */
  copy(picture: Promise<Blob>): Promise<void>;
  /** Opens `url` in a new tab; false when the browser stopped it. */
  open(url: string): boolean;
  /** False in an app's own browser, where a save does nothing. */
  canSave: boolean;
  save(picture: Blob, name: string): void;
  /** `Ctrl+V`, or `Cmd+V` on a Mac. */
  pasteKeys: string;
}

export interface SharedPicture {
  picture: Promise<Blob>;
  name: string;
  /** The post's text. */
  text: string;
}

export const SHARE_LINE = {
  making: 'Making your picture...',
  failed: 'The picture could not be made. Please try again.',
  saved: 'Picture saved.',
  savedForPost: 'Picture saved. Add it to your post.',
  otherBrowser: 'This browser cannot save pictures. Please open the game in Chrome or Safari.',
} as const;
const SITE_NAME = { facebook: 'Facebook', x: 'X', download: 'Download' } as const;

const postUrl = (target: 'facebook' | 'x', text: string): string => (target === 'x'
  ? `https://x.com/intent/post?text=${encodeURIComponent(text)}` : 'https://www.facebook.com/');

const errorName = (error: unknown): string => (error instanceof Error || error instanceof DOMException ? error.name : '');

/**
 * Shares and gives the line to tell the player ('' for none: the player closed the share menu). Never rejects. Nothing more
 * is done once `wanted` says no (the screen was closed while the picture was made).
 */
export async function shareGrade(
  target: ShareTarget, shared: SharedPicture, env: ShareEnv, wanted: () => boolean = () => true,
): Promise<string> {
  // the copy is asked for at once, while the press still counts for the browser; the picture may still be on its way
  const copied = target !== 'download' && !env.phone
    ? env.copy(shared.picture).then(() => true, () => false) : Promise.resolve(false);
  let picture: Blob;
  try {
    picture = await shared.picture;
  } catch (error) {
    console.warn('The grade picture:', error);
    await copied;
    return SHARE_LINE.failed;
  }
  if (!wanted()) return '';
  const save = (line: string): string => {
    if (!env.canSave) return SHARE_LINE.otherBrowser;
    env.save(picture, shared.name);
    return line;
  };
  if (target === 'download' && env.canSave) return save(SHARE_LINE.saved);
  if (env.phone || target === 'download') {
    const file = new File([picture], shared.name, { type: 'image/png' });
    if (env.canShare(file)) {
      try {
        // Facebook drops a picture that comes with a text
        await env.share(target === 'x' ? { files: [file], text: shared.text } : { files: [file] });
        return '';
      } catch (error) {
        if (errorName(error) === 'AbortError') return '';
        // the press was too long ago for the browser: the picture is ready now
        if (errorName(error) === 'NotAllowedError') return `Your picture is ready. Press ${SITE_NAME[target]} again.`;
      }
    }
    return save(SHARE_LINE.savedForPost);
  }
  const onClipboard = await copied;
  if (!wanted()) return '';
  if (!onClipboard) env.save(picture, shared.name);
  const opened = env.open(postUrl(target, shared.text));
  if (!onClipboard) return opened ? SHARE_LINE.savedForPost : `Picture saved. Open ${SITE_NAME[target]} and add it to your post.`;
  return opened
    ? `Picture copied. Press ${env.pasteKeys} in your post.`
    : `Picture copied. Open ${SITE_NAME[target]} and press ${env.pasteKeys} in your post.`;
}

/** The page's own browser. */
export function browserShareEnv(view: Window & typeof globalThis): ShareEnv {
  const { navigator, document: doc } = view;
  return {
    phone: view.matchMedia('(pointer: coarse)').matches,
    canShare: (file) => typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }),
    share: (data) => navigator.share(data),
    copy: async (picture) => {
      if (typeof view.ClipboardItem !== 'function' || navigator.clipboard === undefined) throw new Error('no clipboard for pictures');
      await navigator.clipboard.write([new view.ClipboardItem({ 'image/png': picture })]);
    },
    open: (url) => {
      const tab = view.open(url, '_blank');
      if (tab === null) return false;
      tab.opener = null;
      return true;
    },
    // the in-app browsers of Facebook, Messenger, Instagram and TikTok
    canSave: !/FBAN|FBAV|FB_IAB|Instagram|BytedanceWebview|musical_ly/i.test(navigator.userAgent),
    save: (picture, name) => {
      const href = view.URL.createObjectURL(picture);
      const link = doc.createElement('a');
      link.href = href;
      link.download = name;
      doc.body.append(link);
      link.click();
      link.remove();
      view.setTimeout(() => view.URL.revokeObjectURL(href), 60_000);
    },
    pasteKeys: /mac/i.test(navigator.platform) ? 'Cmd+V' : 'Ctrl+V',
  };
}
