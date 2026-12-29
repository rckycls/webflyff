// 2026-11-17 (view-equip-options): the game options Neuz keeps in `g_Option` beside the three of the messenger
// (friends/messenger.ts), and what each does (docs/2026-11-17-view-equip-options.md):
//
//   m_bTrade        HwOption.cpp:187, neuz.ini "Trade"       a trade request answered BLOCK 3 when off (OnConfirmTrade,
//                                                            DPClient.cpp:2508-2512); /ta /tr (FuncTextCmd.cpp:3764-3775)
//   m_bParty        :189, "Party"                            a party invite answered PARTYMEMBERCANCEL mode 3 when off
//                                                            (OnPartyRequest, DPClient.cpp:4526-4530); /ga /gr (:3800-3811)
//   m_bAutoAttack   :246, "AutoAttack"                       a skill begun, or the target pressed again, starts the
//                                                            auto-attack only when on (DPClient.cpp:3891, WndWorld.cpp:6295,
//                                                            :6912)
//   m_nWindowAlpha  :173, "WindowAlpha"                      255, or 128 with Translucency: the windows' pictures drawn at
//                                                            that alpha (`CWndBase::m_nAlpha`, WndBase.cpp:661-690)
//   m_bBattleBGM    :194, "BattleBGM"                        off: no battle music when the own player attacks
//                                                            (`CMover::PlayCombatMusic`, MoverMove.cpp:31-61)
//   m_bCameraLock   :245, "CameraLock"                       2026-11-20 (mouse-drag): on, W/A/S/D held (the right
//                                                            button not) turn the camera behind the character
//                                                            (WndWorld.cpp:8011-8015); the Video page's, not shown yet
//   m_bZoomLimit    :261, "ZOOMLIMIT"                        2026-11-20: on, the wheel zooms out to 7, else 15
//                                                            (WndWorld.cpp:7389-7399); the Video page's, not shown yet
//   invertCameraUp  (not Neuz's)                             2026-11-20 (phone-camera-invert): the phone's finger drag
//   invertCameraTurn                                         tilts the camera the other way up and down / turns it the
//                                                            other way round (the phone Option window's "Invert
//                                                            Camera"; docs/2026-11-20-phone-camera-invert.md)
//
// 2026-11-27 (display-options, docs/2026-11-27-display-options.md): the Video page's (APP_OPTEX_AV12, `CWndOptVideo`,
// WndOption.cpp:731-1270), for the weaker PCs and phones:
//
//   showMyName      :247, "PRenderName"   m_nPlayerName       off: no tag over the own character (`RenderName`,
//                                                            MoverRender.cpp:1224-1225)
//   showOthersName  :248, "OPRenderName"  m_nOtherPlayerName  off: none over another player (:1227-1228), name, title,
//                                                            guild line and logo, marks and stars all being one tag
//                                                            here; nor its party HP bar (`RenderHP`, :1743-1744)
//   showMonsterName :203, "NRenderName"   m_nMonName          off: none over a monster (:1419). V15's "Show NPC Name"
//                                                            hid the NPCs' too; the owner asked for the monsters', and
//                                                            the NPCs' stay (CUSTOM split)
//   objectRange     :170, "distant"       m_nObjectDistant    0 High, 1 Middle, 2 Low: `fDistant`'s row, how far the
//                                                            world's objects are drawn (World3D.cpp:672-683)
//   myItemGlow      :230, "SFXLEVEL"      m_nSfxLevel         V15's Item effect slider (0 to 5, 0 none: ModelObject.cpp:
//   othersItemGlow                                            1252) made two checks (CUSTOM): the own items' glow and
//                                                            other players' (the weapons' upgrade and element glow, and
//                                                            the wing cape cards' wisps, which are custom)
//   showPetName     (not Neuz's)                             off: no tag over a pet (a raised pet, a pick-up or buff pet)
//   crowd           (not Neuz's)                             0 High, 1 Middle, 2 Low: how many movers of a crowd a frame
//                                                            draws (`CROWD_LIMITS`, WorldScreen's `drawnLimit`), and
//                                                            how many others' weapons glow (`GLOW_LIMITS`, 2026-11-27)
//   resolution      (not Neuz's)                             0 High, 1 Middle, 2 Low: the 3D view's pixels, a share of
//                                                            the screen's (`RESOLUTION_SCALES`, scene's `setRenderScale`);
//                                                            2026-11-28 3 Auto (lowered only while frames are slow)
//
// 2026-11-28 (graphics-presets, docs/superpowers/specs/2026-11-28-graphics-presets-design.md), all CUSTOM: the Video
// page's Graphics slider, Fastest (0) to Best Looking (4), and the settings it sets with the ones above (`PRESET_OPTIONS`,
// `presetValues`); changing one of them by hand makes the slider "Custom". Names and camera settings are never its.
//
//   graphics        the slider's step, or 'custom'
//   detail          V15's Object Detail (`m_nObjectDetail`, MoverRender.cpp:363-384) made one step lighter: 0 every
//                   character at full detail (as before), 1 V15's High (lod1 from 20 m, lod2 from 40 m), 2 V15's Middle
//                   (10 m, 20 m)
//   effects         the combat effects drawn: 0 all, 1 others' within 25 m, 2 only those from or onto the own character,
//                   pet or party
//   frameRate       0 at most 30 frames a second, 1 at most 60, 2 the screen's own rate (`FRAME_RATE_CAPS`)
//   antiAliasing    the renderer's antialias, read when the page makes its renderer (a reload applies it)
//
// The first visit after 2026-11-28 (no `graphics` kept): a phone gets Balanced, a PC Best Looking; a browser whose kept
// Resolution, Object Range, Characters or Item effect differ from last week's defaults (`LAST_WEEK_VIDEO_DEFAULTS`)
// keeps them, and the slider says Custom.
//
// Custom (owner 2026-11-30, "Add Controls option to use F1-F9 by default or 1-9 controls"): the Option window's Controls
// page:
//
//   slotKeys        'f' F1-F9 use the task bar's slots and 1-8 switch the bar (Neuz's, the default); 'digits' 1-9 use
//                   the slots and F1-F8 switch the bar (hud/slotKeys.ts)
//
// Custom (owner 2026-12-02, "character on T dont have animation (make this an option)", "Character Animation on inventory
// not working (make this an option as well)"): the Video page's Animation checks (render/livePortrait.ts), both on by
// default, applied at once:
//
//   statusAnimation     the status window's face (T) plays the standing motion (V15's stands still, WndField.cpp:10742);
//                       off, the one still picture
//   inventoryAnimation  the bag's body plays it, as V15's does (`CWndInventory::Process`, WndField.cpp:1626-1630); off,
//                       the one still picture
//
// Custom (owner 2026-12-01, "Make an option to hide it or change position"): the Nearby items list (items/nearbyItems.ts),
// on the Controls page under Task Bar Keys, applied at once as the world layer's `data-nearby-items` and
// `data-nearby-side` (style.css):
//
//   nearbyItems     true the list shown when items lie near (the default); false never shown, on every device
//   nearbyItemsSide 'left' a phone's or tablet's list at the far left over the docked chat (the default, the owner's
//                   place of 2026-12-01); 'right' on the right, under the shortcut icons and left of the round buttons.
//                   A PC keeps its list on the right either way
//
// 2026-12-02 (owner: "Can't double click buffs for vertical like it was for original v15 flyff"):
//
//   buffsVertical   :257, "BUFFSTATUSMODE" m_BuffStatusMode  true: the own buffs' icons in columns of 7 down
//                                                            (m_BuffIconViewOpt 1), flipped by a double-click on an icon
//                                                            (hud/buffStatus.ts); false rows of 7 across (the default)
//
// Custom (owner 2026-12-28, "Make Buff Section collapsible"):
//
//   buffsFolded     true: the own buffs' icons folded away behind their + button (hud/buffStatus.ts); false shown
//                   (the default)
//
// Custom (owner 2026-12-02, "add these 3 as options and make B default"): the Video page's Window Size, a phone's or
// tablet's only (a PC keeps Neuz's sizes), applied at once (hud/phoneWindows.ts):
//
//   windowSize      0 Small, 1 Medium (the default), 2 Large: the scale a phone draws its windows at, 0.7, 0.8 or 0.9
//
// Custom (owner 2026-12-14, "Add option to show which icons only to show on top button shortcuts and change their
// order"; "only show max of 12"): the Option window's Top Icons page (hud/shortcutOrder.ts), applied at once:
//
//   shortcuts        the top shortcuts shown, in their order, by their window's name; null (the default) the first choice
//
// Neuz writes them to neuz.ini when it closes (HwOption.cpp:1069-1126); the browser keeps them in its storage at once, one
// set for every character, as neuz.ini is one per client.

import type { Hardware } from './hardware';
import { DEFAULT_SLOT_KEYS, slotKeysOf } from '../hud/slotKeys';
import type { SlotKeys } from '../hud/slotKeys';

/** The options this module keeps. */
export interface GameOptions {
  trade: boolean;
  party: boolean;
  autoAttack: boolean;
  /** `m_nWindowAlpha == 128`. */
  translucent: boolean;
  battleMusic: boolean;
  /** 2026-11-20 (mouse-drag): `m_bCameraLock`. */
  cameraLock: boolean;
  /** 2026-11-20 (mouse-drag): `m_bZoomLimit`. */
  zoomLimit: boolean;
  /** 2026-11-20 (phone-camera-invert): a finger dragged up tilts the camera down (as before 2026-11-20), not up. */
  invertCameraUp: boolean;
  /** 2026-11-20 (phone-camera-invert): a finger dragged right turns the camera left, not right. */
  invertCameraTurn: boolean;
  /** 2026-11-27 (display-options): `m_nPlayerName`. */
  showMyName: boolean;
  /** 2026-11-27 (display-options): `m_nOtherPlayerName`. */
  showOthersName: boolean;
  /** 2026-11-27 (display-options): `m_nMonName`, the monsters' only (custom). */
  showMonsterName: boolean;
  /** 2026-11-27 (display-options, custom): the pets' tags. */
  showPetName: boolean;
  /** 2026-11-27 (display-options): `m_nSfxLevel` above 0, for the own items (custom split). */
  myItemGlow: boolean;
  /** 2026-11-27 (display-options): `m_nSfxLevel` above 0, for other players' items (custom split). */
  othersItemGlow: boolean;
  /** 2026-11-27 (display-options): `m_nObjectDistant`. */
  objectRange: DetailLevel;
  /** 2026-11-27 (display-options, custom): the crowd drawn. */
  crowd: DetailLevel;
  /** 2026-11-27 (display-options, custom): the 3D view's resolution; 2026-11-28 3 Auto. */
  resolution: ResolutionLevel;
  /** 2026-11-28 (graphics-presets, custom): the Graphics slider's step, or 'custom'. */
  graphics: GraphicsStep | 'custom';
  /** 2026-11-28 (graphics-presets, custom): the other characters' detail by distance. */
  detail: DetailLevel;
  /** 2026-11-28 (graphics-presets, custom): the combat effects drawn. */
  effects: DetailLevel;
  /** 2026-11-28 (graphics-presets, custom): the most frames a second (`FRAME_RATE_CAPS`). */
  frameRate: FrameRateChoice;
  /** 2026-11-28 (graphics-presets, custom): the renderer's antialias (after a reload). */
  antiAliasing: boolean;
  /** Custom (owner 2026-11-30): the keys that use the task bar's slots, F1-F9 or 1-9 (hud/slotKeys.ts). */
  slotKeys: SlotKeys;
  /** Custom (owner 2026-12-01): the Nearby items list shown when items lie near; false, never. */
  nearbyItems: boolean;
  /** Custom (owner 2026-12-01): where a phone's or tablet's Nearby items list sits (a PC's stays on the right). */
  nearbyItemsSide: NearbyItemsSide;
  /** Custom (owner 2026-12-19): Auto Play's battery saver opens by itself on a phone (hud/autoPlay/saverScreen.ts). */
  autoSaver: boolean;
  /** Custom (owner 2026-12-02): the status window's face (T) animated; false, the still picture. */
  statusAnimation: boolean;
  /** Custom (owner 2026-12-02): the inventory's body animated; false, the still picture. */
  inventoryAnimation: boolean;
  /** Custom (owner 2026-12-14): the weather drawn (Christmas Madrigal's snowfall, winter/christmas.ts). */
  weather: WeatherChoice;
  /** 2026-12-02: `m_BuffStatusMode` 1: the own buffs' icons in columns down, flipped by a double-click on one. */
  buffsVertical: boolean;
  /** Custom (owner 2026-12-28): the own buffs' icons folded away behind their + button. */
  buffsFolded: boolean;
  /** Custom (owner 2026-12-02): a phone's windows Small, Medium or Large (hud/phoneWindows.ts). */
  windowSize: WindowSize;
  /** Custom (owner 2026-12-14): the top shortcuts shown, in order (hud/shortcutOrder.ts); null, the first choice. */
  shortcuts: readonly string[] | null;
  /**
   * Custom (owner 2026-12-30): Madrigal's and Azria's light and sky follow the time in the Philippines
   * (dayNight/dayNightRules.ts); false, always noon as before. Not the Graphics slider's: it costs nothing to draw.
   */
  dayNight: boolean;
}

/** Custom (owner 2026-12-02): Window Size's choice: 0 Small, 1 Medium, 2 Large. */
export type WindowSize = 0 | 1 | 2;

/** Custom (owner 2026-12-01): the Nearby items list's side on a phone or tablet. */
export type NearbyItemsSide = 'left' | 'right';

/** 2026-11-27 (display-options): a Video page radio group's choice: 0 High, 1 Middle, 2 Low (`WIDC_*_HIGH`, `_MID`, `_LOW`). */
export type DetailLevel = 0 | 1 | 2;
/** 2026-11-28 (graphics-presets): Resolution's choice, 3 being Auto. */
export type ResolutionLevel = DetailLevel | 3;
/** 2026-11-28 (graphics-presets): Frame Rate's choice: 0 at most 30, 1 at most 60, 2 the screen's own rate. */
export type FrameRateChoice = 0 | 1 | 2;
/** Custom (owner 2026-12-14): Weather's choice: 0 Off, 1 Low, 2 Normal. */
export type WeatherChoice = 0 | 1 | 2;
/** 2026-11-28 (graphics-presets): the Graphics slider's steps, 0 Fastest to 4 Best Looking. */
export type GraphicsStep = 0 | 1 | 2 | 3 | 4;

/** 2026-11-28 (graphics-presets): the slider's steps' names. */
export const GRAPHICS_STEP_NAMES = ['Fastest', 'Fast', 'Balanced', 'Good', 'Best Looking'] as const;
/** 2026-11-28 (graphics-presets): the most frames a second by `frameRate`; null, no cap. */
export const FRAME_RATE_CAPS: readonly [30, 60, null] = [30, 60, null];

/** The Video page's High / Middle / Low radio groups; custom (owner 2026-12-02) Window Size's Small / Medium / Large. */
export const LEVEL_OPTIONS = ['objectRange', 'crowd', 'resolution', 'detail', 'effects', 'frameRate', 'windowSize', 'weather'] as const;
export type LevelOption = typeof LEVEL_OPTIONS[number];

/** 2026-11-28 (graphics-presets): what the Graphics slider sets, in this order. */
export const PRESET_OPTIONS = [
  'resolution', 'objectRange', 'crowd', 'detail', 'effects', 'myItemGlow', 'othersItemGlow', 'frameRate', 'antiAliasing',
  'weather', // custom (owner 2026-12-14)
] as const;
export type PresetOption = typeof PRESET_OPTIONS[number];
type PresetValues = Pick<GameOptions, PresetOption>;

/**
 * 2026-11-28 (graphics-presets): the steps table (the spec's "The steps"), Fastest first. Frame Rate differs by device:
 * a phone never gets the screen's own rate from a step (a 90/120 Hz phone heats up), a PC keeps it at Good and Best Looking.
 */
const STEPS: ReadonlyArray<Omit<PresetValues, 'frameRate'> & { frameRate: { touch: FrameRateChoice; desktop: FrameRateChoice } }> = [
  {
    resolution: 2, objectRange: 2, crowd: 2, detail: 2, effects: 2, myItemGlow: true, othersItemGlow: false,
    frameRate: { touch: 0, desktop: 0 }, antiAliasing: false, weather: 0,
  },
  {
    resolution: 1, objectRange: 2, crowd: 2, detail: 2, effects: 1, myItemGlow: true, othersItemGlow: false,
    frameRate: { touch: 0, desktop: 1 }, antiAliasing: false, weather: 1,
  },
  {
    resolution: 3, objectRange: 1, crowd: 1, detail: 1, effects: 1, myItemGlow: true, othersItemGlow: true,
    frameRate: { touch: 1, desktop: 1 }, antiAliasing: false, weather: 2,
  },
  {
    resolution: 0, objectRange: 1, crowd: 0, detail: 0, effects: 0, myItemGlow: true, othersItemGlow: true,
    frameRate: { touch: 1, desktop: 2 }, antiAliasing: true, weather: 2,
  },
  {
    resolution: 0, objectRange: 0, crowd: 0, detail: 0, effects: 0, myItemGlow: true, othersItemGlow: true,
    frameRate: { touch: 1, desktop: 2 }, antiAliasing: true, weather: 2,
  },
];

/** 2026-11-28 (graphics-presets): what step `step` sets, on a touch screen or a PC. */
export function presetValues(step: GraphicsStep, touch: boolean): PresetValues {
  const row = STEPS[step]!;
  return { ...row, frameRate: touch ? row.frameRate.touch : row.frameRate.desktop };
}

/**
 * 2026-11-28 (graphics-presets): the slider moved to `step`: `options` takes the step and its values; the keys whose value
 * changed, in `PRESET_OPTIONS` order (what the page then applies).
 */
export function applyPreset(options: GameOptions, step: GraphicsStep, touch: boolean): PresetOption[] {
  const values = presetValues(step, touch);
  const changed = PRESET_OPTIONS.filter((key) => options[key] !== values[key]);
  Object.assign(options, values);
  options.graphics = step;
  return changed;
}

/**
 * 2026-11-28 (graphics-presets): last week's defaults of the settings the slider covers that existed then: a kept value
 * different from these is a player's own choice, which the first visit keeps (Custom).
 */
export const LAST_WEEK_VIDEO_DEFAULTS: Readonly<Pick<GameOptions, 'resolution' | 'objectRange' | 'crowd' | 'myItemGlow' | 'othersItemGlow'>> = {
  resolution: 0, objectRange: 1, crowd: 0, myItemGlow: true, othersItemGlow: true,
};

/**
 * `CHwOption::Init`'s values (HwOption.cpp:170-261), the two camera inverts off; 2026-11-27 (display-options) every name
 * shown, every glow drawn; 2026-11-28 (graphics-presets) the Video settings at a PC's first step, Best Looking (the objects
 * at `m_nObjectDistant` 0, High).
 */
export const DEFAULT_GAME_OPTIONS: Readonly<GameOptions> = {
  trade: true, party: true, autoAttack: true, translucent: false, battleMusic: false, cameraLock: true, zoomLimit: true,
  invertCameraUp: false, invertCameraTurn: false, slotKeys: DEFAULT_SLOT_KEYS, nearbyItems: true, nearbyItemsSide: 'left', autoSaver: true,
  buffsVertical: false, buffsFolded: false, windowSize: 1, shortcuts: null,
  dayNight: true, // custom (owner 2026-12-30)
  showMyName: true, showOthersName: true, showMonsterName: true, showPetName: true,
  statusAnimation: true, inventoryAnimation: true, // custom (owner 2026-12-02)
  ...presetValues(4, false), graphics: 4,
};

/**
 * 2026-11-27 (display-options, custom): the most movers of a crowd a frame draws (`MoverViews.cull`) by `crowd`, on a
 * desktop and on a touch screen. High is what bcd43c0 drew (60, 30).
 */
export const CROWD_LIMITS: Readonly<Record<'desktop' | 'touch', readonly [number, number, number]>> = {
  desktop: [60, 30, 15],
  touch: [30, 20, 10],
};

/**
 * 2026-11-27 (weapon glow, custom): with it, the most other players whose weapons' upgrade glow is drawn, the nearest
 * (the own always glows). A glowing weapon is 28 effects (44 with an element), about 0.26 ms a frame on the owner's laptop
 * and four times that on a phone; a town of bots with +10 weapons has dozens in view.
 */
export const GLOW_LIMITS: Readonly<Record<'desktop' | 'touch', readonly [number, number, number]>> = {
  desktop: [16, 10, 6],
  touch: [8, 5, 3],
};

/**
 * 2026-11-27 (display-options, custom): the 3D view's pixel ratio by `resolution`, a share of its highest (the screen's,
 * at most 2, or 1.5 on a touch screen): Middle fills 56% of the pixels, Low a quarter. The windows are not drawn by it.
 */
export const RESOLUTION_SCALES: readonly [number, number, number] = [1, 0.75, 0.5];

const isLevel = (value: unknown): value is DetailLevel => value === 0 || value === 1 || value === 2;

/**
 * 2026-11-28 (graphics-presets): the scale a fixed Resolution draws at; Auto (3) starts at High's, and `AutoResolution`
 * lowers it while frames are slow.
 */
export function fixedResolutionScale(level: ResolutionLevel): number {
  return RESOLUTION_SCALES[level === 3 ? 0 : level];
}

/** 2026-11-28 (graphics-presets): a touch screen (`(pointer: coarse)`), as `highestPixelRatio` and the crowd limits decide it. */
export function isTouchScreen(view: { matchMedia?: Window['matchMedia'] } | undefined): boolean {
  return view?.matchMedia?.('(pointer: coarse)').matches === true;
}

/** The alpha of the windows' pictures with Translucency (`CWndBase::m_nAlpha = g_Option.m_nWindowAlpha = 128`). */
export const TRANSLUCENT_ALPHA = 128;

const KEY = 'flyffweb.gameOptions';

/** The kept value of `key` if it is one `key` can take, else undefined. */
function validValue(key: keyof GameOptions, kept: unknown): GameOptions[keyof GameOptions] | undefined {
  switch (key) {
    case 'objectRange': case 'crowd': case 'detail': case 'effects':
      return isLevel(kept) ? kept : undefined;
    case 'resolution':
      return isLevel(kept) || kept === 3 ? kept : undefined;
    case 'frameRate': case 'windowSize': case 'weather':
      return isLevel(kept) ? kept : undefined;
    case 'graphics':
      return kept === 'custom' || isLevel(kept) || kept === 3 || kept === 4 ? kept : undefined;
    case 'shortcuts':
      return Array.isArray(kept) && kept.every((name) => typeof name === 'string') ? (kept as string[]) : undefined;
    case 'slotKeys':
      return slotKeysOf(kept);
    case 'nearbyItemsSide':
      return kept === 'left' || kept === 'right' ? kept : undefined;
    default:
      return typeof kept === 'boolean' ? kept : undefined;
  }
}

/**
 * The options kept in `storage`, each checked (a value an option cannot take reads as its default); with none, or no
 * storage, the defaults. 2026-11-28 (graphics-presets): the defaults are the device's first step (`touch`: a phone,
 * Balanced; else Best Looking), and a first visit (no slider step kept) applies the first-visit rules (header).
 */
export function loadGameOptions(
  storage: Pick<Storage, 'getItem'> | null, touch: boolean, hardware?: Hardware,
): GameOptions {
  // 2026-12-12 (lag batch 1): a first visit on a weak PC at Balanced, and on a dense screen without anti-aliasing
  const step: GraphicsStep = touch || hardware?.weak === true ? 2 : 4;
  const options: GameOptions = { ...DEFAULT_GAME_OPTIONS, ...presetValues(step, touch), graphics: step };
  if (hardware !== undefined && hardware.pixelRatio >= 1.5) options.antiAliasing = false;
  let value: Partial<Record<keyof GameOptions, unknown>>;
  try {
    const raw = storage?.getItem(KEY);
    if (raw === null || raw === undefined) return options;
    value = JSON.parse(raw) as Partial<Record<keyof GameOptions, unknown>>;
    if (typeof value !== 'object' || value === null) return options;
  } catch {
    return options; // storage blocked or not JSON: the defaults
  }
  const kept = (key: keyof GameOptions): GameOptions[keyof GameOptions] | undefined => validValue(key, value[key]);
  const firstVisit = kept('graphics') === undefined;
  const ownChoice = firstVisit && (Object.keys(LAST_WEEK_VIDEO_DEFAULTS) as Array<keyof typeof LAST_WEEK_VIDEO_DEFAULTS>)
    .some((key) => kept(key) !== undefined && kept(key) !== LAST_WEEK_VIDEO_DEFAULTS[key]);
  for (const key of Object.keys(options) as Array<keyof GameOptions>) {
    if (firstVisit && (PRESET_OPTIONS as readonly string[]).includes(key)) {
      // the first visit: the step's, but last week's own choices kept (the new settings were not there to choose)
      if (!(ownChoice && key in LAST_WEEK_VIDEO_DEFAULTS)) continue;
    }
    const v = kept(key);
    if (v !== undefined) (options as unknown as Record<string, unknown>)[key] = v;
  }
  if (firstVisit) options.graphics = ownChoice ? 'custom' : step;
  // custom (owner 2026-12-14): kept before Weather came: the kept slider step's
  else if (kept('weather') === undefined && options.graphics !== 'custom') options.weather = presetValues(options.graphics, touch).weather;
  return options;
}

export function saveGameOptions(storage: Pick<Storage, 'setItem'> | null, options: GameOptions): void {
  try { storage?.setItem(KEY, JSON.stringify(options)); } catch { /* a private window: kept for this visit only */ }
}

/**
 * The client commands of these options (`FuncTextCmd.cpp:3764-3775`, `:3800-3811`): the option they set and the line they
 * put, in its TID's colour; null for another command. (Neuz's /ga line says TID_GAME_STAGEAGREE, "You joined the party.",
 * for what is only the option.)
 */
export function gameOptionCommand(command: string): { option: 'trade' | 'party'; on: boolean; tid: string } | null {
  switch (command) {
    case 'tradeagree': return { option: 'trade', on: true, tid: 'TID_GAME_TRADEAGREE' };
    case 'traderefuse': return { option: 'trade', on: false, tid: 'TID_GAME_TRADEREFUSE' };
    case 'stageagree': return { option: 'party', on: true, tid: 'TID_GAME_STAGEAGREE' };
    case 'stagerefuse': return { option: 'party', on: false, tid: 'TID_GAME_STAGEREFUSE' };
    default: return null;
  }
}

/**
 * `CMover::PlayCombatMusic` (MoverMove.cpp:31-61): the battle track the own player's attack starts, or null for none: with
 * Battle Music on, not in the guild war's world nor the three dungeons, outdoors; Saint Morning's rect, else by x.
 */
export function combatMusicOf(on: boolean, worldId: number, indoor: boolean, x: number, z: number): number | null {
  if (!on) return null;
  if (worldId === WI_WORLD_GUILDWAR || DUNGEONS.has(worldId) || NO_BATTLE_TRACK.has(worldId) || indoor) return null;
  // CRect rectSaintmorning( 7535, 1846, 9283, 3134 ): left <= x < right, top <= z < bottom
  const ix = Math.trunc(x), iz = Math.trunc(z);
  if (ix >= 7535 && ix < 9283 && iz >= 1846 && iz < 3134) return BGM_BA_SAINTMORNING;
  if (x < 4609) return BGM_BA_DARKON;
  if (x < 6309) return BGM_BA_CRISIS;
  if (x < 8138) return BGM_BA_FLARIS;
  return BGM_BA_SAINTMORNING;
}

/** `Resource/defineWorld.h`: WI_WORLD_GUILDWAR, WI_DUNGEON_MUSCLE, WI_DUNGEON_KRRR, WI_DUNGEON_BEAR. */
const WI_WORLD_GUILDWAR = 202;
const DUNGEONS: ReadonlySet<number> = new Set([210, 220, 230]);
/**
 * custom (owner 2026-12-15): Frozen Kebaras (247), Saint Morning Circus (248) and Coral Isle (250), our own additions (not in V15): no battle
 * track, their own music goes on.
 */
const NO_BATTLE_TRACK: ReadonlySet<number> = new Set([247, 248, 250]);
/** `Resource/defineSound.h`: the battle tracks. */
const BGM_BA_FLARIS = 15;
const BGM_BA_CRISIS = 16;
const BGM_BA_SAINTMORNING = 50;
const BGM_BA_DARKON = 51;
