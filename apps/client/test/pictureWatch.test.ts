// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { PictureLostBox } from '../src/world/hud/pictureLostBox';
import { PICTURE_LOST_MS, PICTURE_LOST_TEXT, PictureWatch } from '../src/world/pictureWatch';

function watch() {
  const calls: string[] = [];
  const picture = new PictureWatch({ show: () => calls.push('show'), hide: () => calls.push('hide') });
  return { picture, calls };
}

describe('PictureWatch (2026-12-09 white screen: Reload when the world stays undrawn)', () => {
  it('shows nothing while the world is drawn', () => {
    const { picture, calls } = watch();
    for (let t = 0; t <= 60_000; t += 1000) picture.frame(t, 'drawn');
    expect(calls).toEqual([]);
  });

  it('shows the box once the context has been lost for PICTURE_LOST_MS, not before', () => {
    const { picture, calls } = watch();
    picture.frame(0, 'drawn');
    picture.frame(1000, 'lost');
    picture.frame(1000 + PICTURE_LOST_MS - 1, 'lost');
    expect(calls).toEqual([]);
    picture.frame(1000 + PICTURE_LOST_MS, 'lost');
    expect(calls).toEqual(['show']);
    expect(picture.isShown).toBe(true);
    picture.frame(1000 + PICTURE_LOST_MS + 5000, 'lost');
    expect(calls).toEqual(['show']); // once
  });

  it('shows nothing for a loss the browser gives back in time (the 12-08 recovery)', () => {
    const { picture, calls } = watch();
    picture.frame(0, 'lost');
    picture.frame(3000, 'loading');
    picture.frame(5000, 'drawn');
    picture.frame(5000 + PICTURE_LOST_MS - 1, 'lost');
    expect(calls).toEqual([]);
  });

  it('counts a draw that throws every frame, and textures that never come back, as a lost picture', () => {
    const failing = watch();
    failing.picture.frame(0, 'failed');
    failing.picture.frame(PICTURE_LOST_MS, 'failed');
    expect(failing.calls).toEqual(['show']);
    const loading = watch();
    loading.picture.frame(0, 'lost');
    loading.picture.frame(2000, 'loading');
    loading.picture.frame(PICTURE_LOST_MS, 'loading');
    expect(loading.calls).toEqual(['show']);
  });

  it('closes the box by itself once the world is drawn again', () => {
    const { picture, calls } = watch();
    picture.frame(0, 'lost');
    picture.frame(PICTURE_LOST_MS, 'lost');
    picture.frame(PICTURE_LOST_MS + 100, 'drawn');
    expect(calls).toEqual(['show', 'hide']);
    expect(picture.isShown).toBe(false);
  });

  it('after Later, stays away until the world is drawn and lost again', () => {
    const { picture, calls } = watch();
    picture.frame(0, 'lost');
    picture.frame(PICTURE_LOST_MS, 'lost');
    picture.dismiss();
    picture.frame(PICTURE_LOST_MS * 5, 'lost');
    expect(calls).toEqual(['show', 'hide']);
    picture.frame(PICTURE_LOST_MS * 6, 'drawn');
    picture.frame(PICTURE_LOST_MS * 7, 'lost');
    picture.frame(PICTURE_LOST_MS * 8, 'lost');
    expect(calls).toEqual(['show', 'hide', 'show']);
  });
});

describe('PictureLostBox', () => {
  const ART = { url: (key: string) => key, sheets: null };
  let box: PictureLostBox | undefined;
  afterEach(() => {
    box?.dispose();
    box = undefined;
    document.body.replaceChildren();
  });

  it('says why, with Reload and Later, and no close button', () => {
    box = new PictureLostBox(ART, PICTURE_LOST_TEXT, document);
    document.body.append(box.element);
    const calls: string[] = [];
    box.onReload = () => calls.push('reload');
    box.onLater = () => calls.push('later');
    box.show(800);
    expect(box.isOpen).toBe(true);
    expect(box.element.querySelector('[role="alert"]')!.textContent).toBe(PICTURE_LOST_TEXT);
    const button = (name: string) => box!.element.querySelector<HTMLButtonElement>(`[data-button="${name}"]`)!;
    expect(button('reload').textContent).toBe('Reload');
    expect(button('later').textContent).toBe('Later');
    button('reload').click();
    button('later').click();
    expect(calls).toEqual(['reload', 'later']);
    box.hide();
    expect(box.isOpen).toBe(false);
  });
});

describe('PictureWatch: the line while the picture recovers (2026-12-12, lag batch 1)', () => {
  const notice = (log: string[], name: string) => ({ show: () => { log.push(name + ' on'); }, hide: () => { log.push(name + ' off'); } });

  it('shows the line at the first undrawn frame, hands over to the box, and clears it once drawn', () => {
    const log: string[] = [];
    const watch = new PictureWatch(notice(log, 'box'), PICTURE_LOST_MS, notice(log, 'line'));
    watch.frame(0, 'drawn');
    watch.frame(16, 'lost');
    watch.frame(32, 'lost');
    expect(log).toEqual(['line on']);
    watch.frame(48, 'drawn');
    expect(log).toEqual(['line on', 'line off']);
    log.length = 0;
    watch.frame(100, 'lost');
    watch.frame(100 + PICTURE_LOST_MS, 'loading');
    expect(log).toEqual(['line on', 'line off', 'box on']);
  });
});
