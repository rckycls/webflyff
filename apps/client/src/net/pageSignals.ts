// What the page says about its connection (2026-12-12, lag and reconnect batch 1): whether it is shown, whether the
// browser has a network, and when either comes back. The dead-link watch and the automatic reconnect take it, so they
// can be tested without a DOM.

export interface PageSignals {
  /** The page is shown (not a background tab, the screen not locked). */
  visible(): boolean;
  /** The browser says it has a network. */
  online(): boolean;
  /** Calls back when the page is shown again or the network returns; returns the unsubscribe. */
  onBack(callback: () => void): () => void;
}

/** A page that is always shown and online, and never says it came back. */
export const STILL_PAGE: PageSignals = { visible: () => true, online: () => true, onBack: () => () => {} };

/** The browser's: `visibilitychange`, `pageshow` (a page taken out of the back-forward cache) and `online`. */
export function browserSignals(view: Window, doc: Document): PageSignals {
  const visible = (): boolean => doc.visibilityState !== 'hidden';
  const online = (): boolean => view.navigator.onLine !== false;
  return {
    visible,
    online,
    onBack(callback) {
      const back = (): void => { if (visible()) callback(); };
      doc.addEventListener('visibilitychange', back);
      view.addEventListener('pageshow', back);
      view.addEventListener('online', back);
      return () => {
        doc.removeEventListener('visibilitychange', back);
        view.removeEventListener('pageshow', back);
        view.removeEventListener('online', back);
      };
    },
  };
}
