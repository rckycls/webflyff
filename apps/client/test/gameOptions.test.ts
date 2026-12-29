// 2026-11-17 (view-equip-options): the Option window's other game options (options/gameOptions.ts).

import { describe, expect, it } from 'vitest';
import {
  CROWD_LIMITS, DEFAULT_GAME_OPTIONS, LAST_WEEK_VIDEO_DEFAULTS, RESOLUTION_SCALES, applyPreset, combatMusicOf, gameOptionCommand,
  loadGameOptions, presetValues, saveGameOptions,
} from '../src/world/options/gameOptions';

const memory = (): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } };
};

describe('the game options (HwOption.cpp)', () => {
  it('start as CHwOption::Init sets them: trade, party and the auto-attack on; translucency and battle music off', () => {
    expect(DEFAULT_GAME_OPTIONS).toEqual({
      trade: true, party: true, autoAttack: true, translucent: false, battleMusic: false, cameraLock: true, zoomLimit: true,
      invertCameraUp: false, invertCameraTurn: false,
      // 2026-11-27 (display-options): the Video page's, as the browser drew before (m_nObjectDistant 1)
      showMyName: true, showOthersName: true, showMonsterName: true, showPetName: true, myItemGlow: true, othersItemGlow: true,
      // 2026-11-28 (graphics-presets): the Graphics slider's Best Looking, a PC's first step (Object Range High)
      objectRange: 0, crowd: 0, resolution: 0,
      graphics: 4, detail: 0, effects: 0, frameRate: 2, antiAliasing: true, weather: 2,
      // custom (owner 2026-11-30): the task bar's keys, Neuz's F1-F9
      slotKeys: 'f',
      // custom (owner 2026-12-01): the Nearby items list shown, a phone's at the left
      nearbyItems: true, nearbyItemsSide: 'left', autoSaver: true,
      // custom (owner 2026-12-02): the status window's face and the bag's body animated
      statusAnimation: true, inventoryAnimation: true,
      // 2026-12-02: the buffs across (m_BuffStatusMode 0, HwOption.cpp:257)
      buffsVertical: false,
      // custom (owner 2026-12-28): the buffs shown, not folded away
      buffsFolded: false,
      // custom (owner 2026-12-02, "make B default"): a phone's windows Medium
      windowSize: 1,
      // custom (owner 2026-12-14): the first choice of top shortcuts
      shortcuts: null,
      // custom (owner 2026-12-30): day and night on
      dayNight: true,
    });
    expect(loadGameOptions(null, false)).toEqual(DEFAULT_GAME_OPTIONS);
  });

  it('custom (owner 2026-12-02): the Animation checks are kept; before them, or bad, on; not the Graphics slider\'s', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, statusAnimation: false, inventoryAnimation: false });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, statusAnimation: false, inventoryAnimation: false });
    expect(loadGameOptions(storage, true)).toMatchObject({ statusAnimation: false, inventoryAnimation: false });
    // a browser that kept its options before them
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"graphics":4}');
    expect(loadGameOptions(storage, false)).toMatchObject({ statusAnimation: true, inventoryAnimation: true });
    storage.setItem('flyffweb.gameOptions', '{"graphics":4,"statusAnimation":0,"inventoryAnimation":"off"}');
    expect(loadGameOptions(storage, false)).toMatchObject({ statusAnimation: true, inventoryAnimation: true });
    // a slider step leaves them as they are
    const options = { ...DEFAULT_GAME_OPTIONS, statusAnimation: false };
    applyPreset(options, 0, true);
    expect([options.statusAnimation, options.inventoryAnimation]).toEqual([false, true]);
  });

  it('custom (owner 2026-12-30): Day and night is on for a new player, phone or PC; a kept Off stays; bad, on; not the Graphics slider\'s', () => {
    expect([loadGameOptions(null, false).dayNight, loadGameOptions(null, true).dayNight]).toEqual([true, true]);
    const storage = memory();
    expect([loadGameOptions(storage, false).dayNight, loadGameOptions(storage, true).dayNight]).toEqual([true, true]);
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, dayNight: false });
    expect([loadGameOptions(storage, false).dayNight, loadGameOptions(storage, true).dayNight]).toEqual([false, false]);
    // a browser that kept its options before it, and a value that is not on or off
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"graphics":4}');
    expect(loadGameOptions(storage, false).dayNight).toBe(true);
    storage.setItem('flyffweb.gameOptions', '{"graphics":4,"dayNight":"off"}');
    expect(loadGameOptions(storage, false).dayNight).toBe(true);
    storage.setItem('flyffweb.gameOptions', '{"dayNight":false}'); // a first visit to the slider with it kept
    expect(loadGameOptions(storage, true).dayNight).toBe(false);
    // every slider step leaves it as it is
    for (const touch of [false, true]) {
      for (const step of [0, 1, 2, 3, 4] as const) {
        const options = { ...DEFAULT_GAME_OPTIONS, dayNight: false };
        expect(applyPreset(options, step, touch)).not.toContain('dayNight');
        expect(options.dayNight).toBe(false);
      }
    }
  });

  it('custom (owner 2026-12-02): Window Size is kept as 0, 1 or 2; before it, or bad, Medium; not the Graphics slider\'s', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, windowSize: 2 });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, windowSize: 2 });
    expect(loadGameOptions(storage, true).windowSize).toBe(2);
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"graphics":4}');
    expect(loadGameOptions(storage, true).windowSize).toBe(1);
    for (const bad of ['3', '-1', '"large"', '0.5', 'true']) {
      storage.setItem('flyffweb.gameOptions', `{"graphics":4,"windowSize":${bad}}`);
      expect(loadGameOptions(storage, true).windowSize).toBe(1);
    }
    const options = { ...DEFAULT_GAME_OPTIONS, windowSize: 0 as const };
    applyPreset(options, 4, true);
    expect(options.windowSize).toBe(0);
  });

  it('2026-12-02: the buffs\' layout a double-click chose is kept (BUFFSTATUSMODE); before it, or bad, across', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, buffsVertical: true });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, buffsVertical: true });
    storage.setItem('flyffweb.gameOptions', '{"graphics":4,"buffsVertical":1}');
    expect(loadGameOptions(storage, false).buffsVertical).toBe(false);
  });

  it('custom (owner 2026-12-28): the buffs folded away are kept so; before it, or bad, shown', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, buffsFolded: true });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, buffsFolded: true });
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"graphics":4}');
    expect(loadGameOptions(storage, false).buffsFolded).toBe(false);
    storage.setItem('flyffweb.gameOptions', '{"graphics":4,"buffsFolded":1}');
    expect(loadGameOptions(storage, false).buffsFolded).toBe(false);
  });

  it('2026-11-27 (display-options): the Video page\'s levels are kept as 0, 1 or 2, anything else read as the default', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, crowd: 2, resolution: 1, objectRange: 0, showOthersName: false });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, crowd: 2, resolution: 1, objectRange: 0, showOthersName: false });
    storage.setItem('flyffweb.gameOptions', '{"crowd":3,"resolution":"1","objectRange":true,"showPetName":0,"myItemGlow":false}');
    // 2026-11-28: no slider step kept and My Items changed from last week's: Custom, the rest at the PC's Best Looking
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, myItemGlow: false, graphics: 'custom' });
    // a boolean option never takes a level, nor a level option a boolean
    storage.setItem('flyffweb.gameOptions', '{"trade":1,"crowd":false}');
    expect(loadGameOptions(storage, false)).toEqual(DEFAULT_GAME_OPTIONS);
    expect(CROWD_LIMITS).toEqual({ desktop: [60, 30, 15], touch: [30, 20, 10] });
    expect(RESOLUTION_SCALES).toEqual([1, 0.75, 0.5]);
  });

  it('2026-11-20 (phone-camera-invert): the camera inverts are kept per browser; options kept before them read as off', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, invertCameraUp: true });
    expect(JSON.parse(storage.data.get('flyffweb.gameOptions')!)).toMatchObject({ invertCameraUp: true, invertCameraTurn: false });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, invertCameraUp: true });
    // a browser that kept its options before this change
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"party":true,"autoAttack":true,"translucent":false,"battleMusic":false}');
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, trade: false });
    storage.setItem('flyffweb.gameOptions', '{"invertCameraTurn":true,"invertCameraUp":"yes"}');
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, invertCameraTurn: true });
  });

  it('custom (owner 2026-11-30): the task bar keys are kept; options kept before them, or a bad value, read as F1-F9', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, slotKeys: 'digits' });
    expect(JSON.parse(storage.data.get('flyffweb.gameOptions')!)).toMatchObject({ slotKeys: 'digits' });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, slotKeys: 'digits' });
    expect(loadGameOptions(storage, true).slotKeys).toBe('digits');
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"graphics":4}');
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, trade: false });
    for (const bad of ['"1-9"', 'true', '1', 'null']) {
      storage.setItem('flyffweb.gameOptions', `{"graphics":4,"slotKeys":${bad}}`);
      expect(loadGameOptions(storage, false).slotKeys).toBe('f');
    }
  });

  it('custom (owner 2026-12-01): the Nearby items list\'s Show / Hide and Left / Right are kept; before them, or bad, Show and Left', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, nearbyItems: false, nearbyItemsSide: 'right' });
    expect(JSON.parse(storage.data.get('flyffweb.gameOptions')!)).toMatchObject({ nearbyItems: false, nearbyItemsSide: 'right' });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, nearbyItems: false, nearbyItemsSide: 'right' });
    expect(loadGameOptions(storage, true)).toMatchObject({ nearbyItems: false, nearbyItemsSide: 'right' });
    // a browser that kept its options before them
    storage.setItem('flyffweb.gameOptions', '{"trade":false,"graphics":4,"slotKeys":"digits"}');
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, trade: false, slotKeys: 'digits' });
    // a value either cannot take: its default, the other kept
    for (const bad of ['"hidden"', '0', '1', 'null', '"Right"', '"top"']) {
      storage.setItem('flyffweb.gameOptions', `{"graphics":4,"nearbyItems":${bad},"nearbyItemsSide":${bad}}`);
      expect(loadGameOptions(storage, false)).toMatchObject({ nearbyItems: true, nearbyItemsSide: 'left' });
    }
    storage.setItem('flyffweb.gameOptions', '{"graphics":4,"nearbyItems":"right","nearbyItemsSide":false}');
    expect(loadGameOptions(storage, false)).toMatchObject({ nearbyItems: true, nearbyItemsSide: 'left' });
    storage.setItem('flyffweb.gameOptions', '{"graphics":4,"nearbyItems":false,"nearbyItemsSide":"sideways"}');
    expect(loadGameOptions(storage, false)).toMatchObject({ nearbyItems: false, nearbyItemsSide: 'left' });
  });

  it('are kept and read back; a broken or partial value falls back per option', () => {
    const storage = memory();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, trade: false, battleMusic: true });
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, trade: false, battleMusic: true });
    storage.setItem('flyffweb.gameOptions', '{"party":false,"autoAttack":"no"}');
    expect(loadGameOptions(storage, false)).toEqual({ ...DEFAULT_GAME_OPTIONS, party: false });
    storage.setItem('flyffweb.gameOptions', 'not json');
    expect(loadGameOptions(storage, false)).toEqual(DEFAULT_GAME_OPTIONS);
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(loadGameOptions(throwing, false)).toEqual(DEFAULT_GAME_OPTIONS);
    expect(() => saveGameOptions(throwing, DEFAULT_GAME_OPTIONS)).not.toThrow();
  });

  it('/ta /tr /ga /gr set trade and party (FuncTextCmd.cpp:3764-3811)', () => {
    expect(gameOptionCommand('tradeagree')).toEqual({ option: 'trade', on: true, tid: 'TID_GAME_TRADEAGREE' });
    expect(gameOptionCommand('traderefuse')).toEqual({ option: 'trade', on: false, tid: 'TID_GAME_TRADEREFUSE' });
    expect(gameOptionCommand('stageagree')).toEqual({ option: 'party', on: true, tid: 'TID_GAME_STAGEAGREE' });
    expect(gameOptionCommand('stagerefuse')).toEqual({ option: 'party', on: false, tid: 'TID_GAME_STAGEREFUSE' });
    expect(gameOptionCommand('whisperagree')).toBeNull();
  });

  it('the battle track of PlayCombatMusic (MoverMove.cpp:31-61): by x, Saint Morning\'s rect, none indoors, in 202 or the dungeons', () => {
    expect(combatMusicOf(false, 1, false, 6968, 3328)).toBeNull();
    expect(combatMusicOf(true, 1, false, 4000, 3000)).toBe(51); // BGM_BA_DARKON
    expect(combatMusicOf(true, 1, false, 5000, 3000)).toBe(16); // BGM_BA_CRISIS
    expect(combatMusicOf(true, 1, false, 6968, 3328)).toBe(15); // BGM_BA_FLARIS
    expect(combatMusicOf(true, 1, false, 7600, 2000)).toBe(50); // Saint Morning's rect
    expect(combatMusicOf(true, 1, false, 9000, 5000)).toBe(50); // past 8138
    expect(combatMusicOf(true, 1, true, 6968, 3328)).toBeNull();
    expect(combatMusicOf(true, 202, false, 6968, 3328)).toBeNull();
    expect(combatMusicOf(true, 220, false, 6968, 3328)).toBeNull();
  });

  it('2026-12-15: no battle track in Frozen Kebaras (247, our own world): its own music goes on during fights', () => {
    expect(combatMusicOf(true, 247, false, 6968, 3328)).toBeNull();
    expect(combatMusicOf(true, 247, false, 150, 150)).toBeNull();
  });

  it('2026-12-15: nor in Saint Morning Circus (248, our own world): the town\'s music goes on during fights', () => {
    expect(combatMusicOf(true, 248, false, 6968, 3328)).toBeNull();
    expect(combatMusicOf(true, 248, false, 7600, 2000)).toBeNull();
    expect(combatMusicOf(true, 250, false, 6968, 3328)).toBeNull(); // Coral Isle
    expect(combatMusicOf(true, 249, false, 6968, 3328)).toBe(15);
  });

  describe('2026-11-28 (graphics-presets): the Graphics slider', () => {
    /** What a browser kept on 2026-11-27: last week's options, without the slider's. */
    const LAST_WEEK = {
      trade: true, party: true, autoAttack: true, translucent: false, battleMusic: false, cameraLock: true, zoomLimit: true,
      invertCameraUp: false, invertCameraTurn: false,
      showMyName: true, showOthersName: true, showMonsterName: true, showPetName: true, myItemGlow: true, othersItemGlow: true,
      objectRange: 1, crowd: 0, resolution: 0,
    };

    it('each step sets the table\'s values, phone and PC', () => {
      expect(presetValues(0, true)).toEqual({
        resolution: 2, objectRange: 2, crowd: 2, detail: 2, effects: 2, myItemGlow: true, othersItemGlow: false, frameRate: 0,
        antiAliasing: false, weather: 0,
      });
      expect(presetValues(2, true)).toEqual({
        resolution: 3, objectRange: 1, crowd: 1, detail: 1, effects: 1, myItemGlow: true, othersItemGlow: true, frameRate: 1,
        antiAliasing: false, weather: 2,
      });
      expect(presetValues(4, false)).toEqual({
        resolution: 0, objectRange: 0, crowd: 0, detail: 0, effects: 0, myItemGlow: true, othersItemGlow: true, frameRate: 2,
        antiAliasing: true, weather: 2,
      });
      expect(presetValues(1, true)).toMatchObject({ resolution: 1, effects: 1, othersItemGlow: false, frameRate: 0 });
      expect(presetValues(3, false)).toMatchObject({ resolution: 0, objectRange: 1, crowd: 0, detail: 0, frameRate: 2, antiAliasing: true });
      expect(presetValues(4, true).frameRate).toBe(1);
      expect(presetValues(1, false).frameRate).toBe(1);
      for (const step of [0, 1, 2, 3, 4] as const) expect(presetValues(step, true).frameRate).not.toBe(2);
    });

    it('a first visit with nothing stored: Balanced on a phone, Best Looking on a PC', () => {
      expect(loadGameOptions(null, true)).toMatchObject({ graphics: 2, ...presetValues(2, true) });
      expect(loadGameOptions(null, false)).toMatchObject({ graphics: 4, ...presetValues(4, false) });
    });

    it('a first visit after last week\'s Characters Low: Custom, kept, the new settings from the device\'s step', () => {
      const s = memory();
      s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, crowd: 2 }));
      expect(loadGameOptions(s, true)).toMatchObject({
        graphics: 'custom', crowd: 2, resolution: 0, objectRange: 1, detail: 1, effects: 1, frameRate: 1,
        antiAliasing: false,
      });
    });

    it('a first visit after only names hidden or camera changed: the device\'s step, names still hidden', () => {
      const s = memory();
      s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, showOthersName: false, cameraLock: false }));
      expect(loadGameOptions(s, true)).toMatchObject({ graphics: 2, ...presetValues(2, true), showOthersName: false, cameraLock: false });
      expect(LAST_WEEK_VIDEO_DEFAULTS).toEqual({ resolution: 0, objectRange: 1, crowd: 0, myItemGlow: true, othersItemGlow: true });
    });

    it('a stored step or Custom is kept as stored; bad values read as the device\'s step', () => {
      const s = memory();
      s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, graphics: 'custom', resolution: 3, frameRate: 2 }));
      expect(loadGameOptions(s, true)).toMatchObject({ graphics: 'custom', resolution: 3, frameRate: 2 });
      s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, graphics: 7 }));
      expect(loadGameOptions(s, true)).toMatchObject({ graphics: 2, ...presetValues(2, true) });
      s.data.set('flyffweb.gameOptions', JSON.stringify({ ...LAST_WEEK, graphics: 'custom', frameRate: 5, detail: 9 }));
      expect(loadGameOptions(s, true)).toMatchObject({ graphics: 'custom', frameRate: 1, detail: 1 });
    });

    it('a blocked storage (private window) gives the device\'s step without throwing', () => {
      expect(loadGameOptions({ getItem: () => { throw new Error('blocked'); } }, false)).toMatchObject({ graphics: 4 });
      expect(loadGameOptions({ getItem: () => { throw new Error('blocked'); } }, true)).toMatchObject({ graphics: 2 });
    });

    it('applyPreset sets the step and returns only the keys that changed', () => {
      const o = loadGameOptions(null, false);
      expect(applyPreset(o, 4, false)).toEqual([]);
      expect(applyPreset(o, 0, false)).toEqual([
        'resolution', 'objectRange', 'crowd', 'detail', 'effects', 'othersItemGlow', 'frameRate', 'antiAliasing', 'weather',
      ]);
      expect(o).toMatchObject({ graphics: 0, ...presetValues(0, false), showOthersName: true });
    });
  });
});

describe('custom (owner 2026-12-14): the top shortcuts kept', () => {
  const storageOf = () => {
    let kept: string | null = null;
    return { getItem: () => kept, setItem: (_key: string, value: string) => { kept = value; } };
  };

  it('keeps the shown ones in their order, none of them too', () => {
    const storage = storageOf();
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, shortcuts: ['party', 'skills'] });
    expect(loadGameOptions(storage, false).shortcuts).toEqual(['party', 'skills']);
    saveGameOptions(storage, { ...DEFAULT_GAME_OPTIONS, shortcuts: [] });
    expect(loadGameOptions(storage, false).shortcuts).toEqual([]);
  });

  it('reads a value that is no list of names as the first choice', () => {
    const storage = storageOf();
    for (const shortcuts of ['party', [1, 2], {}]) {
      storage.setItem('k', JSON.stringify({ shortcuts }));
      expect(loadGameOptions(storage, false).shortcuts).toBeNull();
    }
  });
});
