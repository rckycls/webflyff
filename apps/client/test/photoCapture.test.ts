// custom (owner 2026-12-25, Photo Mode): the picture's name, its watermark's place, and where it is saved.

import { describe, expect, it, vi } from 'vitest';
import { SHARE_LINE } from '../src/world/dungeon/gradeShare';
import type { ShareEnv } from '../src/world/dungeon/gradeShare';
import { PHOTO_LINE, photoName, savePhoto, watermarkPlace } from '../src/world/photo/photoCapture';

const PICTURE = new Blob(['png'], { type: 'image/png' });

function env(over: Partial<ShareEnv> = {}): ShareEnv & { save: ReturnType<typeof vi.fn>; share: ReturnType<typeof vi.fn> } {
  return {
    phone: false,
    canShare: () => false,
    share: vi.fn(async () => {}),
    copy: async () => {},
    open: () => true,
    canSave: true,
    save: vi.fn(),
    pasteKeys: 'Ctrl+V',
    ...over,
  } as ShareEnv & { save: ReturnType<typeof vi.fn>; share: ReturnType<typeof vi.fn> };
}

const named = (name: string): Error => Object.assign(new Error(name), { name });

describe('photoName', () => {
  it('is the game, the day and the time', () => {
    expect(photoName(new Date(2026, 11, 25, 15, 30, 12))).toBe('oldskool-20261225-153012.png');
    expect(photoName(new Date(2027, 0, 5, 7, 4, 9))).toBe('oldskool-20270105-070409.png');
  });
});

describe('watermarkPlace', () => {
  it('is small, at the bottom right edge', () => {
    expect(watermarkPlace(1920, 1080)).toEqual({ size: 24, x: 1920 - 29, y: 1080 - 29 });
  });
  it('stays readable on a small picture', () => {
    expect(watermarkPlace(320, 200)).toEqual({ size: 12, x: 320 - 14, y: 200 - 14 });
  });
});

describe('savePhoto', () => {
  it('downloads on a PC', async () => {
    const pc = env();
    expect(await savePhoto(PICTURE, 'a.png', pc)).toBe(PHOTO_LINE.saved);
    expect(pc.save).toHaveBeenCalledExactlyOnceWith(PICTURE, 'a.png');
    expect(pc.share).not.toHaveBeenCalled();
  });

  it('opens the share menu on a phone that has one for pictures', async () => {
    const phone = env({ phone: true, canShare: () => true });
    expect(await savePhoto(PICTURE, 'a.png', phone)).toBe('');
    expect(phone.share).toHaveBeenCalledOnce();
    const shared = phone.share.mock.calls[0]![0] as { files: File[] };
    expect(shared.files[0]!.name).toBe('a.png');
    expect(shared.files[0]!.type).toBe('image/png');
    expect(phone.save).not.toHaveBeenCalled();
  });

  it('says nothing and saves nothing when the player closes the share menu', async () => {
    const phone = env({ phone: true, canShare: () => true, share: vi.fn(async () => { throw named('AbortError'); }) });
    expect(await savePhoto(PICTURE, 'a.png', phone)).toBe('');
    expect(phone.save).not.toHaveBeenCalled();
  });

  it('saves when the phone refuses the share, or has no share menu for pictures', async () => {
    const refused = env({ phone: true, canShare: () => true, share: vi.fn(async () => { throw named('NotAllowedError'); }) });
    expect(await savePhoto(PICTURE, 'a.png', refused)).toBe(PHOTO_LINE.saved);
    expect(refused.save).toHaveBeenCalledOnce();
    const none = env({ phone: true });
    expect(await savePhoto(PICTURE, 'a.png', none)).toBe(PHOTO_LINE.saved);
    expect(none.save).toHaveBeenCalledOnce();
  });

  it('says so in a browser that can save nothing', async () => {
    const inApp = env({ phone: true, canSave: false });
    expect(await savePhoto(PICTURE, 'a.png', inApp)).toBe(SHARE_LINE.otherBrowser);
    expect(inApp.save).not.toHaveBeenCalled();
  });
});
