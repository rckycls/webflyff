// 2026-11-27 (owner: "a lot of players are experiencing lags, glitchings and total fps drops"): the page's style sheet asks
// `.world:has(.hud-x:not([hidden]))` of some 49 windows (a phone's sticks hide while one is open). Chromium checks those
// again after every write of `hidden` inside the world, of the same value too, and the screen writes it every frame on its
// gauges, buff rows, sellers' balloons and minimap: in a town crowd, with a phone's CPU (4x slower), the frame's style
// work came to 90 ms of the 130. A write of what `hidden` already is changes nothing, so the setter skips it: once, for
// every element of the page and every writer.

const GUARDED = Symbol.for('flyffweb.sameHiddenSkipped');

/** Makes `element.hidden = value` do nothing when `hidden` is that value already, on `proto`'s elements (once). */
export function skipSameHiddenWrites(proto: HTMLElement = HTMLElement.prototype): void {
  const marked = proto as HTMLElement & { [GUARDED]?: true };
  if (marked[GUARDED] === true) return;
  const own = Object.getOwnPropertyDescriptor(proto, 'hidden');
  const get = own?.get, set = own?.set;
  if (own === undefined || get === undefined || set === undefined) return; // not a browser's element: left alone
  Object.defineProperty(proto, 'hidden', {
    configurable: true,
    enumerable: own.enumerable ?? true,
    get,
    set(this: HTMLElement, value: unknown) {
      const now: unknown = get.call(this);
      // `hidden` reads true, false or 'until-found'; a value the setter turns into what it reads is the same value
      const wanted = value === 'until-found' ? value : Boolean(value);
      if (now === wanted) return;
      set.call(this, value);
    },
  });
  Object.defineProperty(proto, GUARDED, { value: true });
}
