// A browser's kind, as one word for a log line (2026-12-25, diagnostics): `<system>-<browser>`, each from a fixed list,
// worked out from the `User-Agent` header. The header itself is never written to a log (a browser may send anything in
// it, a space or a line break included); a word from these lists cannot break a line. The gateway's open line and the
// web service's client reports use it, so a drop can be told by the kind of device it happened on.

export const DEVICE_SYSTEMS = ['android', 'ios', 'windows', 'mac', 'cros', 'linux', 'other'] as const;
export const DEVICE_BROWSERS = ['inapp', 'samsung', 'edge', 'opera', 'firefox', 'chrome', 'safari', 'other'] as const;

function systemOf(agent: string): typeof DEVICE_SYSTEMS[number] {
  if (/Android/i.test(agent)) return 'android';
  // an iPad may say "Macintosh" (desktop site), which only its touch screen tells apart: it counts as a Mac here
  if (/iPhone|iPad|iPod/i.test(agent)) return 'ios';
  if (/Windows/i.test(agent)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(agent)) return 'mac';
  if (/CrOS/i.test(agent)) return 'cros';
  if (/Linux|X11/i.test(agent)) return 'linux';
  return 'other';
}

function browserOf(agent: string): typeof DEVICE_BROWSERS[number] {
  // a page opened inside another app (Facebook, Messenger, Instagram, Line, TikTok, an Android WebView): its own engine
  // and limits, and where a shared link most often opens
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|TikTok|musical_ly|; wv\)/i.test(agent)) return 'inapp';
  if (/SamsungBrowser/i.test(agent)) return 'samsung';
  if (/Edg(e|A|iOS)?\//i.test(agent)) return 'edge';
  if (/OPR\/|OPiOS|Opera/i.test(agent)) return 'opera';
  if (/Firefox|FxiOS/i.test(agent)) return 'firefox';
  if (/Chrome|CriOS|Chromium/i.test(agent)) return 'chrome';
  if (/Safari/i.test(agent)) return 'safari';
  return 'other';
}

/** `<system>-<browser>` for a `User-Agent` header, or undefined when the request sent none. */
export function deviceClass(userAgent: string | string[] | undefined): string | undefined {
  const agent = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (agent === undefined || agent === '') return undefined;
  // only the start is looked at: the header is the browser's to fill, and a long one must not cost time
  const head = agent.slice(0, 512);
  return `${systemOf(head)}-${browserOf(head)}`;
}
