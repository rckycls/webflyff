// @vitest-environment jsdom
// custom (owner 2026-12-15, the dungeon grade): what Facebook, X and Download do with the picture (world/dungeon/gradeShare.ts)
// and the picture's small texts (world/dungeon/gradePicture.ts).

import { describe, expect, it } from 'vitest';
import { nameLines, pictureDate, pictureFileName, postText, runTime } from '../src/world/dungeon/gradePicture';
import { shareGrade } from '../src/world/dungeon/gradeShare';
import type { ShareEnv, SharedPicture } from '../src/world/dungeon/gradeShare';

const PNG = new Blob(['png'], { type: 'image/png' });
const shared = (picture: Promise<Blob> = Promise.resolve(PNG)): SharedPicture => ({ picture, name: 'oldskool-dark-ivillis-s.png', text: 'S on Dark Ivillis' });
function make(over: Partial<ShareEnv> = {}): { env: ShareEnv; did: unknown[] } {
  const did: unknown[] = [];
  const env: ShareEnv = {
    phone: false, canShare: () => true, canSave: true, pasteKeys: 'Ctrl+V',
    share: async (data) => { did.push(['share', data.files[0]!.name, data.files[0]!.type, data.text]); },
    copy: async (picture) => { await picture; did.push(['copy']); },
    open: (url) => { did.push(['open', url]); return true; },
    save: (_picture, name) => { did.push(['save', name]); },
    ...over,
  };
  return { env, did };
}
const refuse = (name: string) => async () => { throw new DOMException('no', name); };

describe('shareGrade', () => {
  it('Download saves the picture, on a PC and a phone', async () => {
    for (const phone of [false, true]) {
      const { env, did } = make({ phone });
      expect(await shareGrade('download', shared(), env)).toBe('Picture saved.');
      expect(did).toEqual([['save', 'oldskool-dark-ivillis-s.png']]);
    }
  });

  it('PC: the picture is copied before the site opens (the new tab takes the focus the copy needs)', async () => {
    const { env, did } = make();
    expect(await shareGrade('facebook', shared(), env)).toBe('Picture copied. Press Ctrl+V in your post.');
    expect(did).toEqual([['copy'], ['open', 'https://www.facebook.com/']]);
  });

  it('PC: X opens with the text ready', async () => {
    const { env, did } = make();
    await shareGrade('x', shared(), env);
    expect(did[1]).toEqual(['open', 'https://x.com/intent/post?text=S%20on%20Dark%20Ivillis']);
  });

  it('PC: a refused copy saves the picture instead, and says so', async () => {
    const { env, did } = make({ copy: refuse('NotAllowedError') });
    expect(await shareGrade('x', shared(), env)).toBe('Picture saved. Add it to your post.');
    expect(did.map((one) => (one as string[])[0])).toEqual(['save', 'open']);
  });

  it('PC: a stopped new tab: the line says to open the site', async () => {
    const { env } = make({ open: () => false });
    expect(await shareGrade('facebook', shared(), env)).toBe('Picture copied. Open Facebook and press Ctrl+V in your post.');
    expect(await shareGrade('x', shared(), { ...env, copy: refuse('NotAllowedError') })).toBe('Picture saved. Open X and add it to your post.');
  });

  it('phone: the share menu; Facebook gets the picture alone, X the text too', async () => {
    const { env, did } = make({ phone: true });
    expect(await shareGrade('facebook', shared(), env)).toBe('');
    expect(await shareGrade('x', shared(), env)).toBe('');
    expect(did).toEqual([
      ['share', 'oldskool-dark-ivillis-s.png', 'image/png', undefined], ['share', 'oldskool-dark-ivillis-s.png', 'image/png', 'S on Dark Ivillis'],
    ]);
  });

  it('phone: closing the share menu says nothing; a press too long ago asks for another', async () => {
    const closed = make({ phone: true, share: refuse('AbortError') });
    expect(await shareGrade('facebook', shared(), closed.env)).toBe('');
    const late = make({ phone: true, share: refuse('NotAllowedError') });
    expect(await shareGrade('facebook', shared(), late.env)).toBe('Your picture is ready. Press Facebook again.');
    expect([...closed.did, ...late.did]).toEqual([]);
  });

  it('phone without a share menu for pictures, or one that fails: the picture is saved', async () => {
    for (const over of [{ canShare: () => false }, { share: refuse('DataError') }]) {
      const { env, did } = make({ phone: true, ...over });
      expect(await shareGrade('facebook', shared(), env)).toBe('Picture saved. Add it to your post.');
      expect(did).toEqual([['save', 'oldskool-dark-ivillis-s.png']]);
    }
  });

  it('an app\'s own browser, where a save does nothing: the share menu, or the line to open another browser', async () => {
    const menu = make({ phone: true, canSave: false });
    expect(await shareGrade('download', shared(), menu.env)).toBe('');
    expect(menu.did).toEqual([['share', 'oldskool-dark-ivillis-s.png', 'image/png', undefined]]);
    const none = make({ phone: true, canSave: false, canShare: () => false });
    for (const target of ['download', 'facebook', 'x'] as const) {
      expect(await shareGrade(target, shared(), none.env)).toBe('This browser cannot save pictures. Please open the game in Chrome or Safari.');
    }
    expect(none.did).toEqual([]);
  });

  it('no longer wanted when the picture is ready: nothing is saved, shared or opened', async () => {
    for (const phone of [false, true]) {
      const { env, did } = make({ phone });
      for (const target of ['download', 'facebook', 'x'] as const) expect(await shareGrade(target, shared(), env, () => false)).toBe('');
      expect(did.filter((one) => (one as string[])[0] !== 'copy')).toEqual([]);
    }
  });

  it('a picture that could not be made: the line, and nothing opens', async () => {
    const { env, did } = make();
    expect(await shareGrade('x', shared(Promise.reject(new Error('no canvas'))), env)).toBe('The picture could not be made. Please try again.');
    expect(did).toEqual([]);
  });
});

describe('the picture\'s texts', () => {
  it('the time, with hours only when there are any', () => {
    expect([0, 59, 754, 3599, 3600, 3723].map(runTime)).toEqual(['00:00', '00:59', '12:34', '59:59', '1:00:00', '1:02:03']);
  });

  it('the date, the file name and the post', () => {
    expect(pictureDate(new Date(2026, 11, 15))).toBe('Dec 15, 2026');
    expect(pictureFileName({ dungeon: 'Dark Ivillis', grade: 'SSS' })).toBe('oldskool-dark-ivillis-sss.png');
    expect(pictureFileName({ dungeon: '**', grade: 'C' })).toBe('oldskool-dungeon-c.png');
    expect(postText({ dungeon: 'Dark Ivillis', grade: 'SS', difficultyName: 'Hard', seconds: 754 })).toBe('SS on Dark Ivillis (Hard) in 12:34. osflyff.online');
    expect(postText({ dungeon: 'Ivillis', grade: 'B', difficultyName: '', seconds: 60 })).toBe('B on Ivillis in 01:00. osflyff.online');
  });

  it('the names go on a second line only when one is too wide', () => {
    const names = ['Kaizen', 'Lumi', 'Ravyn', 'Zeke'];
    expect(nameLines(names, () => true)).toEqual(['Kaizen, Lumi, Ravyn, Zeke']);
    expect(nameLines(names, () => false)).toEqual(['Kaizen, Lumi,', 'Ravyn, Zeke']);
    expect(nameLines(['Averyverylongname'], () => false)).toEqual(['Averyverylongname']);
  });
});
