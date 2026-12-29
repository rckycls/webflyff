// The Option window (APP_OPTIONEX, "Option", ResData.inc:13196): `CWndTotalOption` (Source/_Interface/WndOption.cpp:31-89),
// a tab control (WIDC_TABCTRL1 10,6-506,376) with two pages, "Video" (APP_OPTEX_AV12) and "Game / Audio"
// (APP_OPTEX_GAME12, ResData.inc:20544), whose class is `CWndOptionGame` (Source/_Interface/WndOptionGame.cpp).
// 2026-11-17 (view-equip-options): the whole Game / Audio page (docs/2026-11-17-view-equip-options.md); before, only its
// Sound Option sliders (Piece 6 M2). The Video page's graphics settings are not the browser's: its tab is greyed.
//
// The page as `OnInitialUpdate` leaves it (:56-197): __CSC_VER9_REMOVE_PKSETTING hides "Automatic P.K Mode" and moves
// "Duel Requests" up into its place. Each pair of radios is one group; what each sets (`OnChildNotify`, :271-396):
//
//   Trading                 RADIO1/2      g_Option.m_bTrade           the browser's storage (options/gameOptions.ts)
//   Whispers & Messages     RADIO3/4      m_bSay                      friends/messenger.ts's options
//   Friend Invites          MESSENGER_*   m_bMessenger                friends/messenger.ts's options
//   Duel Requests           ACCEPTPVP_*   SendChangePKPVPMode( PVPCONFIRM_MODE, 3 / 2 ); shown from the own m_dwMode
//   Party Invites           RADIO5/6      m_bParty                    options/gameOptions.ts
//   Automatic Attack        RADIO14/15    m_bAutoAttack               options/gameOptions.ts
//   Allow Inventory View    RADIO12/13    SendQueryEquipSetting( TRUE / FALSE ); shown from EQUIP_DENIAL_MODE
//   Message Alarm           RADIO7/8      m_bMessengerJoin            friends/messenger.ts's options
//   Help Option             CHECK1/2      m_nInstantHelp, m_pGuide    greyed: the browser has neither the instant help nor
//                                                                     the guide (Info Pang)
//   Window Effects          CHECK3        m_nWindowAlpha 128 / 255    the windows' pictures at that alpha (style.css)
//   Sound Option            CUSTOM1/2     the BGM and effect volumes  audio/soundSettings.ts
//                           BATTLE_BGM    m_bBattleBGM                options/gameOptions.ts
//
// The sliders (:29-52, :225-468): WndVolumeBar.tga stretched over the control, ButtSpin.tga 16 x 16 at `left + step *
// trunc( width / 11 )`; a press on the knob drags it one step per move toward the pointer, kept to 0..10
// (GetRangeSlider); a press elsewhere on the bar moves it one step toward the press (GetSliderStep). A focused bar also
// takes the arrow keys (Piece 6 M2's ruling 2). Each change applies at once.
//
// The phone (the compact V15 panels, docs/2026-11-14-phone-panels.md): the same controls, the groups in four columns, the
// window at its content's size. 2026-11-20 (phone-camera-invert, docs/2026-11-20-phone-camera-invert.md): one more
// group, "Invert Camera" (not Neuz's), its two checks side by side as a pair of radios: "Up/Down" and "Left/Right" turn
// the camera drag the other way (options/gameOptions.ts `invertCameraUp`, `invertCameraTurn`). On the phone under
// Automatic Attack; 2026-11-21 (desktop-camera-invert) on the desktop too, read by the mouse's drag, in the left
// column's free place between Duel Requests and Party Invites (where Automatic P.K Mode's radios stood before
// `OnInitialUpdate` moved Duel Requests up).
//
// 2026-11-27 (display-options, docs/2026-11-27-display-options.md): the Video page (APP_OPTEX_AV12, ResData.inc:20199,
// `CWndOptVideo`, WndOption.cpp:616-1270), for the weaker PCs and phones; its tab is no longer greyed, and the tabs
// switch the pages (the window opens on Game / Audio, then on the page last chosen). Each change applies at once
// (`OptionHost.display`) and is kept (options/gameOptions.ts). What V15's page has, and what the browser does with it:
//
//   Field Detail     TERRAIN_LOD_*      m_nViewArea          left out (the browser's ground has one detail); its row
//                                                            holds Resolution (CUSTOM: the 3D view's pixels)
//   Object Range     OBJECT_DISTANT_*   m_nObjectDistant     kept: how far the world's objects are drawn (`fDistant`)
//   Object Detail    OBJECT_LOD_*       m_nObjectDetail      left out (the movers have one detail); its row holds
//                                                            Characters (CUSTOM: how many of a crowd are drawn)
//   Shadow Detail    SHADOW_*           m_nShadow            left out (no shadows are drawn)
//   Item effect      CUSTOM2            m_nSfxLevel 0-5      made two checks (CUSTOM): My Items, Others' Items (the
//                                                            weapons' glow and the wing cape cards' wisps); the second
//                                                            in BG effect's row
//   BG effect        CUSTOM3            m_bSFXRenderOff      left out (20 of mdlObj.inc's 1,207 models are affected)
//   Gamma, Brightness, Shade  CUSTOM1/4/5                    left out (the browser cannot set the screen's)
//   Expand Camera Viewpoint  CHECK1     !m_bZoomLimit        kept (the wheel and the pinch zoom out to 15, not 7)
//   Show NPC Name    CHECK8             m_nMonName           kept as Show Monster Name (CUSTOM: the NPCs keep theirs)
//   Display Damage   CHECK2             m_bDamageRender      left out
//   Show My Name     CHECK6             m_nPlayerName        kept
//   Show Others Name CHECK7             m_nOtherPlayerName   kept: the whole tag and the party HP bar
//   (Show Pet Name)                                          CUSTOM: the pets' tags
//   Weather          CHECK3             m_bWeather           CUSTOM since 2026-12-14: Off, Low, Normal (the snowfall)
//   Window Mode, View Mask  CHECK4, VIEWMASK                 left out (the browser's window; a server mode)
//   Camera Fix       CHECK5             m_bCameraLock        kept
//
// The desktop: the radio groups at V15's rows (8,28 / 8,48 / 8,70), High / Middle / Low at V15's radios' rects; the
// checks in V15's order down its right column (288, 26 px apart), the ones left out closed up. The phone: four columns,
// as the Game / Audio page's.
//
// Custom (owner 2026-11-30, "Add Controls option to use F1-F9 by default or 1-9 controls"): a third tab, "Controls" (not
// Neuz's), with one pair of radios, Task Bar Keys: F1-F9 (the default) or 1-9 use the task bar's slots, the other keys
// switching the bar (hud/slotKeys.ts; options/gameOptions.ts `slotKeys`), applied at once (`OptionHost.display`) and kept.
// Its line under the radios says what the keys then do. The desktop: the Game / Audio page's first group's rects; the
// phone: its first column.
//
// Custom (owner 2026-12-01, "Make an option to hide it or change position"): under Task Bar Keys, two more pairs for the
// Nearby items list (options/gameOptions.ts `nearbyItems`, `nearbyItemsSide`): Nearby Items, Show (the default) or Hide on
// every device; Nearby Items Place, Left (the default) or Right, with a line saying it is a phone's or tablet's place.
// Applied at once (`OptionHost.display`) and kept. The desktop: 46 px a group down from Task Bar Keys' line; the phone:
// the same first column.
//
// Custom (owner 2026-12-14, "Add option to show which icons only to show on top button shortcuts and change their
// order"; "add the other icons like awaken, party finder etc as options, only show max of 12"): a fourth tab, "Top Icons"
// (not Neuz's), for the top shortcuts (mobileTools.ts `ALL_SHORTCUTS`; options/gameOptions.ts `shortcuts`), applied at
// once and kept. The shown ones (at most 12) stand first, two columns of six (the screen's two rows of six), each with a
// tick (unticked, it leaves the screen) and two arrows that move it one place. The other windows follow with a tick each:
// ticked, one comes last on the screen; with 12 shown they are greyed. Reset puts the first choice back. Stats and the
// full screen button stay where they are. The desktop: the others under the shown, four columns; the phone: beside them,
// two columns, in a box that scrolls.
//
// Custom (owner 2026-12-02, "character on T dont have animation (make this an option)", "Character Animation on inventory
// not working (make this an option as well)"): the Video page's Animation row, two checks, both on by default: Status (T)
// and Inventory, the own character playing its standing motion in the status window's face and the bag's body
// (options/gameOptions.ts `statusAnimation`, `inventoryAnimation`; render/livePortrait.ts). The desktop: under the
// Graphics slider, laid out as Item effect's row; the phone: under the names' checks.

import type { GameAudio } from '../../audio/gameAudio';
import type { FriendOptions } from '../friends/messenger';
import { GRAPHICS_STEP_NAMES, PRESET_OPTIONS, applyPreset } from '../options/gameOptions';
import type { GameOptions, GraphicsStep, LevelOption } from '../options/gameOptions';
import type { SlotKeys } from './slotKeys';
import { EQUIP_DENIAL_MODE, PVPCONFIRM_MODE } from '@flyffweb/protocol';
import type { UiArt } from './art';
import { themeKey } from './art';
import { place } from './button';
import type { ControlRect } from './button';
import { WindowFrame } from './frame';
import { radioButton, sixFrameButton } from './radio';
import { ALL_SHORTCUTS, DEFAULT_SHORTCUTS, appletIconUrl } from './mobileTools';
import type { TaskBarWindow } from './taskBar';
import { MAX_SHORTCUTS, moveShortcut, shownShortcuts, toggleShortcut } from './shortcutOrder';
import type { RadioButton } from './radio';
import { stepSlider } from './stepSlider';
import type { StepSlider } from './stepSlider';
import { TAB_TILE, TAB_TILE_HEIGHT, editTiles, tabStrip } from './tiles';

/** `IDS_RESDATA_INC_001290`, the Option window's title. */
const TITLE = 'Option';
/** APP_OPTIONEX's size, and WIDC_TABCTRL1 in its client area. */
const WIDTH = 512;
const HEIGHT = 416;
const TABS: ControlRect = { left: 10, top: 6, width: 496, height: 370 };
/** The page's place in the tab control: `rect.left = 5; rect.top = 0` (WndOption.cpp:39-41). */
const PAGE = { x: TABS.left + 5, y: TABS.top };
/** `rect.right -= 15`: the tab control's tiles and strip stop 15 px short of its right (WndControl.cpp:4326, :4223). */
const SHORT = 15;
/** The tabs (`TID_TOOLTIP_OPT_VIDEOAUDIO`, `TID_TOOLTIP_OPT_GAME`, WndOption.cpp:57-66); custom (2026-11-30) Controls. */
const TAB_TITLES = ['Video', 'Game / Audio', 'Controls', 'Top Icons'] as const;
type Tab = 0 | 1 | 2 | 3;
/** MAX_SLIDER (WndOptionGame.cpp:9). */
const MAX_STEP = 10;
/** The custom controls' width: 458 - 348. */
const BAR_WIDTH = 110;
const BAR_HEIGHT = 18;
const KNOB = 16;
/** `GetStepPos`: `nStep * ( nWidth / ( MAX_SLIDER + 1 ) )`, integer division. */
const STEP_PX = Math.trunc(BAR_WIDTH / (MAX_STEP + 1));

type Volume = 'music' | 'effects';
type Rect = readonly [left: number, top: number, right: number, bottom: number];

/** A pair of radios (one option), the first one "on". */
export type PairId = 'trade' | 'say' | 'messenger' | 'duel' | 'party' | 'autoAttack' | 'equip' | 'join' | 'slotKeys'
  | 'nearbyItems' | 'nearbyItemsSide' | 'autoSaver';
type CheckId = 'instantHelp' | 'guide' | 'translucent' | 'battleMusic' | CameraCheck;
/** 2026-11-20 (phone-camera-invert): the "Invert Camera" checks, named as the options they set. */
type CameraCheck = 'invertCameraUp' | 'invertCameraTurn';

interface PairSpec {
  id: PairId;
  title: string;
  labels: readonly [string, string];
  tips?: readonly [string, string];
  /** The static's rect and the radios', in the page (resdata.inc, after `OnInitialUpdate`'s moves). */
  header: Rect;
  radios: readonly [Rect, Rect];
}

const PAIRS: readonly PairSpec[] = [
  {
    id: 'trade', title: 'Trading', labels: ['Allow', 'Refuse'],
    tips: ['Allow trade requests from players.', 'Refuse trade requests from players.'],
    header: [8, 24, 222, 42], radios: [[8, 44, 108, 60], [104, 44, 204, 60]],
  },
  {
    id: 'say', title: 'Whispers & Messages', labels: ['Allow', 'Disapprove'],
    tips: ['Accept Whispers & Messages from players.', 'Ignore incoming Whispers and Messages'],
    header: [8, 70, 222, 88], radios: [[8, 90, 108, 106], [104, 90, 204, 106]],
  },
  {
    id: 'messenger', title: 'Friend Invites', labels: ['Approve', 'Disapprove'],
    tips: ['Show Friends List Invitations', 'Filter out Friends List Invitations'],
    header: [8, 116, 222, 134], radios: [[8, 136, 108, 152], [104, 136, 204, 152]],
  },
  {
    // WIDC_STATIC9 and the ACCEPTPVP radios moved to WIDC_STATIC8's and the AUTOPK radios' places (:145-160)
    id: 'duel', title: 'Duel Requests', labels: ['ON', 'OFF'], tips: ['Approve PvP request', 'Disapprove PvP request'],
    header: [8, 162, 222, 180], radios: [[8, 182, 108, 198], [104, 182, 204, 198]],
  },
  {
    id: 'party', title: 'Party Invites', labels: ['Allow', 'Disapprove'], tips: ['Show Party Invitations', 'Ignore Party Invitations'],
    header: [8, 254, 222, 272], radios: [[8, 274, 108, 290], [104, 274, 204, 290]],
  },
  {
    id: 'autoAttack', title: 'Automatic Attack', labels: ['ON', 'OFF'],
    header: [8, 300, 222, 316], radios: [[8, 318, 108, 334], [104, 318, 200, 334]],
  },
  {
    id: 'equip', title: 'Allow Inventory View', labels: ['Approve', 'Refuse'],
    header: [240, 24, 470, 42], radios: [[240, 44, 336, 60], [332, 44, 428, 60]],
  },
  {
    id: 'join', title: 'Message Alarm', labels: ['ON', 'OFF'],
    header: [240, 70, 470, 86], radios: [[240, 90, 336, 106], [332, 90, 428, 106]],
  },
];

/**
 * Custom (owner 2026-11-30): the Controls page's pair, Task Bar Keys (its first radio F1-F9), at the Game / Audio page's
 * first group's rects, and its statics: the page's heading and the line under the radios (`SLOT_KEYS_NOTES`). 2026-12-01:
 * and the Nearby items list's two pairs under it (first radios Show and Left), with Nearby Items Place's line.
 */
const CONTROL_PAIRS: readonly PairSpec[] = [
  {
    id: 'slotKeys', title: 'Task Bar Keys', labels: ['F1-F9', '1-9'],
    tips: ['F1-F9 use the task bar\'s slots; 1-8 switch the bar.', '1-9 use the task bar\'s slots; F1-F8 switch the bar.'],
    header: [8, 24, 222, 42], radios: [[8, 44, 108, 60], [104, 44, 204, 60]],
  },
  // custom (owner 2026-12-01): the Nearby items list, 46 px a group as the Game / Audio page's, from Task Bar Keys' line
  {
    id: 'nearbyItems', title: 'Nearby Items', labels: ['Show', 'Hide'],
    tips: ['Show the list of items lying near you.', 'Never show the list of items lying near you.'],
    header: [8, 92, 222, 110], radios: [[8, 112, 108, 128], [104, 112, 204, 128]],
  },
  {
    id: 'nearbyItemsSide', title: 'Nearby Items Place', labels: ['Left', 'Right'],
    tips: ['On a phone or tablet, the list at the left over the chat.', 'On a phone or tablet, the list on the right.'],
    header: [8, 138, 222, 156], radios: [[8, 158, 108, 174], [104, 158, 204, 174]],
  },
  // custom (owner 2026-12-19): whether Auto Play's battery saver opens by itself (its button opens it either way)
  {
    id: 'autoSaver', title: 'Auto Battery Saver', labels: ['ON', 'OFF'],
    tips: ['Auto Play darkens a phone\'s screen by itself.', 'The screen stays on until you press Battery saver.'],
    header: [8, 206, 222, 224], radios: [[8, 226, 108, 242], [104, 226, 204, 242]],
  },
];
/** Custom (owner 2026-12-19): the line under Auto Battery Saver. */
const AUTO_SAVER_NOTE = 'On a phone, Auto Play darkens the screen after 2 minutes with no touch.';
/** Custom (owner 2026-12-01): the line under Nearby Items Place. */
const NEARBY_SIDE_NOTE = 'Where the list sits on a phone or tablet; a PC keeps it on the right.';
const CONTROL_STATICS: ReadonlyArray<{ id: string; title: string; rect: Rect }> = [
  { id: 'controlsHeading', title: 'Control Options', rect: [8, 0, 128, 18] },
  { id: 'slotKeysNote', title: '', rect: [8, 66, 470, 84] },
  { id: 'nearbyItemsSideNote', title: NEARBY_SIDE_NOTE, rect: [8, 180, 470, 198] },
  { id: 'autoSaverNote', title: AUTO_SAVER_NOTE, rect: [8, 248, 470, 266] },
];
const SLOT_KEYS_NOTES: Readonly<Record<SlotKeys, string>> = {
  f: 'F1-F9 use the slots of the bar shown; 1-8 switch the bar.',
  digits: '1-9 use the slots of the bar shown; F1-F8 switch the bar.',
};

/** The statics with no radios under them. */
const STATICS: ReadonlyArray<{ id: string; title: string; rect: Rect }> = [
  { id: 'heading', title: 'Game Options', rect: [8, 0, 108, 18] },
  { id: 'help', title: 'Help Option', rect: [240, 116, 470, 132] },
  { id: 'effects', title: 'Window Effects', rect: [240, 180, 470, 196] },
  { id: 'sound', title: 'Sound Option', rect: [240, 224, 336, 240] },
  { id: 'bgm', title: 'BGM', rect: [240, 244, 342, 264] },
  { id: 'soundEffect', title: 'Sound Effect', rect: [240, 266, 342, 286] },
];

const CHECKS: ReadonlyArray<{ id: CheckId; label: string; rect: Rect; tip?: string }> = [
  { id: 'instantHelp', label: 'Beginner Guide', rect: [240, 134, 470, 150], tip: 'Not in this client.' },
  { id: 'guide', label: 'Info Pang', rect: [240, 154, 470, 170], tip: 'Not in this client.' },
  { id: 'translucent', label: 'Translucency', rect: [240, 198, 470, 214] },
  { id: 'battleMusic', label: 'Battle Music', rect: [240, 288, 470, 304] },
];

/**
 * 2026-11-20 (phone-camera-invert): the "Invert Camera" group, its checks in the order they stand; 2026-11-21
 * (desktop-camera-invert): the desktop's rects, as a pair of radios stands (Duel Requests' spacing, 46 px a group).
 */
const CAMERA_TITLE = 'Invert Camera';
const CAMERA_HEADER: Rect = [8, 208, 222, 226];
const CAMERA_CHECKS: ReadonlyArray<{ id: CameraCheck; label: string; tip: string; rect: Rect }> = [
  { id: 'invertCameraUp', label: 'Up/Down', tip: 'Drag up to tilt the camera down.', rect: [8, 228, 108, 244] },
  { id: 'invertCameraTurn', label: 'Left/Right', tip: 'Drag right to turn the camera left.', rect: [104, 228, 204, 244] },
];

const BARS: Readonly<Record<Volume, readonly [number, number]>> = { music: [348, 244], effects: [348, 266] };

/** 2026-11-27 (display-options): the Video page's checks, named as the options they set ('zoomExpand' is `!zoomLimit`). */
type VideoCheck = 'zoomExpand' | 'cameraLock' | 'showMyName' | 'showOthersName' | 'showMonsterName' | 'showPetName'
  | 'myItemGlow' | 'othersItemGlow' | 'antiAliasing' | 'statusAnimation' | 'inventoryAnimation' | 'dayNight';

/** The radios of a level group: `IDS_RESDATA_INC_001232`... "High", "Middle", "Low". */
const LEVEL_LABELS = ['High', 'Middle', 'Low'] as const;

interface LevelSpec {
  id: LevelOption;
  title: string;
  /** The radios' labels, by value; High, Middle, Low unless given. */
  labels?: readonly string[];
  tips: readonly string[];
  /** The static's rect and the radios', in the desktop's page; none, a group of the phone's page only. */
  header?: Rect;
  radios?: readonly Rect[];
}

/**
 * 2026-11-27 (display-options): the Video page's radio groups at V15's rows (STATIC1 / 3 / 4 and their radios);
 * 2026-11-28 (graphics-presets, CUSTOM) Resolution's Auto, Detail in Shadow Detail's row, Effects and Frame Rate under
 * Item effect.
 */
const LEVELS: readonly LevelSpec[] = [
  {
    // CUSTOM, in Field Detail's row (STATIC1, WIDC_TERRAIN_LOD_*); 2026-11-28 a fourth radio, Auto
    id: 'resolution', title: 'Resolution', labels: ['High', 'Middle', 'Low', 'Auto'],
    tips: [
      'The 3D view at the screen\'s sharpness.', 'The 3D view a little softer: fewer pixels to draw.',
      'The 3D view soft: a quarter of the pixels to draw.', 'Sharp, made softer only while the game runs slow.',
    ],
    // the four start under the end of its title, not V15's 108, to fit before the right column
    header: [8, 28, 84, 46], radios: [[84, 30, 132, 46], [132, 30, 192, 46], [192, 30, 236, 46], [236, 30, 284, 46]],
  },
  {
    // STATIC3, WIDC_OBJECT_DISTANT_*
    id: 'objectRange', title: 'Object Range',
    tips: ['Trees and buildings drawn far.', 'Trees and buildings drawn at the usual distance.', 'Trees and buildings drawn near only.'],
    header: [8, 48, 108, 66], radios: [[108, 52, 158, 68], [170, 52, 236, 68], [234, 52, 284, 68]],
  },
  {
    // CUSTOM, in Object Detail's row (STATIC4, WIDC_OBJECT_LOD_*)
    id: 'crowd', title: 'Characters',
    tips: ['The nearest 60 characters on screen drawn (30 on a phone).', 'The nearest 30 drawn (20 on a phone).', 'The nearest 15 drawn (10 on a phone).'],
    header: [8, 70, 108, 88], radios: [[108, 74, 158, 90], [170, 74, 236, 90], [234, 74, 284, 90]],
  },
  {
    // 2026-11-28 (graphics-presets, CUSTOM): V15's Object Detail a step lighter, in Shadow Detail's row (STATIC5)
    id: 'detail', title: 'Detail',
    tips: [
      'Every character at full detail.', 'Characters far away drawn lighter (from 20 m).', 'Characters drawn lighter sooner (from 10 m).',
    ],
    header: [8, 96, 104, 114], radios: [[108, 100, 158, 116], [170, 100, 236, 116], [234, 100, 284, 116]],
  },
  {
    // 2026-11-28 (graphics-presets, CUSTOM)
    id: 'effects', title: 'Effects',
    tips: [
      'Every skill and hit effect.', 'Others\' effects only near you; yours, your pet\'s and your party\'s everywhere.',
      'Only your, your pet\'s and your party\'s effects.',
    ],
    header: [8, 184, 104, 202], radios: [[108, 188, 158, 204], [170, 188, 236, 204], [234, 188, 284, 204]],
  },
  {
    // 2026-11-28 (graphics-presets, CUSTOM): Dota's "Maximum frames per second"
    id: 'frameRate', title: 'Frame Rate', labels: ['30', '60', 'Max'],
    tips: [
      'At most 30 frames a second: cooler, longer battery.', 'At most 60 frames a second.', 'As many frames as the screen shows.',
    ],
    header: [8, 210, 104, 228], radios: [[108, 214, 158, 230], [170, 214, 236, 230], [234, 214, 284, 230]],
  },
  {
    // custom (owner 2026-12-14, "add graphic options to weather off, low, normal"): under Animation
    id: 'weather', title: 'Weather', labels: ['Off', 'Low', 'Normal'],
    tips: ['No falling snow.', 'A light snowfall: easier on a slow device.', 'The full snowfall of the Christmas season.'],
    header: [8, 328, 104, 344], radios: [[108, 328, 158, 344], [170, 328, 236, 344], [234, 328, 298, 344]],
  },
  {
    // custom (owner 2026-12-02, "add these 3 as options and make B default"): a phone's or tablet's windows' size
    // (hud/phoneWindows.ts); the phone's page only, a PC keeping Neuz's sizes
    id: 'windowSize', title: 'Window Size', labels: ['Small', 'Medium', 'Large'],
    tips: ['Windows drawn smaller: more of the game in view.', 'Windows at the usual size.', 'Windows drawn larger: easier to read and tap.'],
  },
];

const VIDEO_STATICS: ReadonlyArray<{ id: string; title: string; rect: Rect }> = [
  { id: 'videoHeading', title: 'Video Option', rect: [2, 4, 122, 22] }, // STATIC2
  { id: 'itemEffect', title: 'Item effect', rect: [8, 128, 104, 144] }, // STATIC6
  // 2026-11-28 (graphics-presets, CUSTOM): the reload line by Anti-Aliasing, and the Graphics slider's labels
  { id: 'reloadNote', title: 'Applies after a reload.', rect: [288, 204, 490, 222] },
  { id: 'graphics', title: 'Graphics', rect: [8, 256, 80, 274] },
  { id: 'graphicsFastest', title: 'Fastest', rect: [84, 256, 140, 274] },
  { id: 'graphicsBest', title: 'Best Looking', rect: [346, 256, 446, 274] },
  { id: 'graphicsStep', title: '', rect: [140, 278, 340, 296] },
  // custom (owner 2026-12-02): the characters' animation, under the Graphics slider, as Item effect's row
  { id: 'animation', title: 'Animation', rect: [8, 306, 104, 322] },
];
/** 2026-11-28 (graphics-presets): the Graphics slider's bar, between Fastest and Best Looking. */
const GRAPHICS_BAR: Rect = [142, 256, 342, 274];

/** The phone's headings of the Video page's checks (CUSTOM: V15's right column has none). */
const VIDEO_PHONE_TITLES: Readonly<Record<string, string>> = { videoNames: 'Names', videoCamera: 'Camera', videoPicture: 'Picture' };

const VIDEO_CHECKS: ReadonlyArray<{ id: VideoCheck; label: string; rect: Rect; tip?: string }> = [
  // CUSTOM: V15's Item effect slider (CUSTOM2 104,128-196,144) as two checks, the second in BG effect's row (CUSTOM3)
  { id: 'myItemGlow', label: 'My Items', rect: [104, 128, 200, 144], tip: 'The glow of your weapons, of a full armor set (+3 and up) and of your wing cape\'s cards.' },
  { id: 'othersItemGlow', label: 'Others\' Items', rect: [104, 154, 200, 170], tip: 'The glow of other players\' weapons, armor sets and wing cape cards.' },
  // the right column, V15's order (CHECK1, CHECK8, CHECK6, CHECK7, then CHECK5), 26 px apart
  { id: 'zoomExpand', label: 'Expand Camera Viewpoint', rect: [288, 28, 478, 44], tip: 'Zoom the camera out further.' },
  { id: 'showMonsterName', label: 'Show Monster Name', rect: [288, 54, 478, 70] },
  { id: 'showMyName', label: 'Show My Name', rect: [288, 80, 478, 96] },
  { id: 'showOthersName', label: 'Show Others Name', rect: [288, 106, 478, 122], tip: 'Other players\' names, titles, guilds and icons.' },
  { id: 'showPetName', label: 'Show Pet Name', rect: [288, 132, 478, 148] }, // CUSTOM
  { id: 'cameraLock', label: 'Camera Fix', rect: [288, 158, 478, 174], tip: 'The camera turns behind you as you walk.' },
  // 2026-11-28 (graphics-presets, CUSTOM): under Camera Fix, 26 px on
  { id: 'antiAliasing', label: 'Anti-Aliasing', rect: [288, 184, 478, 200], tip: 'Smooth edges. Applies after a reload.' },
  // custom (owner 2026-12-02): the status window's face (T) and the inventory's body play their standing motion
  { id: 'statusAnimation', label: 'Status (T)', rect: [104, 306, 230, 322], tip: 'Your character moves in the status window (T).' },
  { id: 'inventoryAnimation', label: 'Inventory', rect: [230, 306, 356, 322], tip: 'Your character moves in the inventory.' },
  // custom (owner 2026-12-30): in Weather's row, to the right of its radios (the page has no row left under it)
  {
    id: 'dayNight', label: 'Day and night', rect: [316, 328, 486, 344],
    tip: 'The light and the sky follow the time in the Philippines. Off: always noon.',
  },
];

interface VideoPlacement {
  statics: Map<string, ControlRect>;
  levels: Map<LevelOption, ControlRect[]>;
  checks: Map<VideoCheck, ControlRect>;
  /** 2026-11-28 (graphics-presets): the Graphics slider's bar. */
  slider: ControlRect;
  height: number;
}

/** The desktop's Video page: every control at its rect above, in the window's client area. */
function desktopVideoPlacement(): VideoPlacement {
  const statics = new Map<string, ControlRect>(VIDEO_STATICS.map((s) => [s.id, rectOf(s.rect)] as const));
  const levels = new Map<LevelOption, ControlRect[]>();
  for (const level of LEVELS) {
    if (level.header === undefined || level.radios === undefined) continue; // the phone's only
    statics.set(level.id, rectOf(level.header));
    levels.set(level.id, level.radios.map(rectOf));
  }
  const checks = new Map(VIDEO_CHECKS.map((c) => [c.id, rectOf(c.rect)] as const));
  const bar = rectOf(GRAPHICS_BAR);
  return { statics, levels, checks, slider: { ...bar, height: BAR_HEIGHT }, height: TABS.height };
}

type PhoneGroup = LevelOption | 'itemEffect' | 'videoNames' | 'videoCamera' | 'videoPicture' | 'animation';

/**
 * The phone's Video page, in the Game / Audio page's four columns: the radio groups, their radios side by side (four in
 * two rows of two); Item effect's two checks; the name checks; the camera checks; 2026-11-28 (graphics-presets) the
 * Graphics slider's row across the top, and Anti-Aliasing with its reload line.
 */
function phoneVideoPlacement(at: { x: number; y: number }): VideoPlacement {
  const statics = new Map<string, ControlRect>();
  const levels = new Map<LevelOption, ControlRect[]>();
  const checks = new Map<VideoCheck, ControlRect>();
  const columns: PhoneGroup[][] = [
    ['resolution', 'objectRange', 'crowd', 'detail'], ['effects', 'frameRate', 'itemEffect'], ['videoNames', 'animation', 'weather'],
    ['videoCamera', 'videoPicture', 'windowSize'], // custom (owner 2026-12-02): Window Size under Picture
  ];
  const groupChecks: Record<Exclude<PhoneGroup, LevelOption>, VideoCheck[]> = {
    itemEffect: ['myItemGlow', 'othersItemGlow'], videoNames: ['showMyName', 'showOthersName', 'showMonsterName', 'showPetName'],
    videoCamera: ['zoomExpand', 'cameraLock'], videoPicture: ['dayNight', 'antiAliasing'], // custom (owner 2026-12-30): Day and night, above Anti-Aliasing and its reload line
    animation: ['statusAnimation', 'inventoryAnimation'], // custom (owner 2026-12-02), under the names
  };
  // the slider's row: Graphics, Fastest, the bar, Best Looking, then the step's name
  const top = at.y + PHONE_PAD;
  const left = at.x + PHONE_PAD;
  const label = (id: string, dx: number, width: number): void => void statics.set(id, { left: left + dx, top, width, height: PHONE_HEADER });
  label('graphics', 0, 70);
  label('graphicsFastest', 72, 56);
  const slider: ControlRect = { left: left + 130, top, width: 200, height: BAR_HEIGHT };
  label('graphicsBest', 336, 90);
  label('graphicsStep', 460, 120);
  let height = 0;
  columns.forEach((groups, column) => {
    const x = left + column * (PHONE_COLUMN + PHONE_GAP);
    let y = top + PHONE_HEADER + 8;
    const row = (width: number = PHONE_COLUMN, dx = 0): ControlRect => ({ left: x + dx, top: y, width, height: PHONE_HEADER });
    for (const group of groups) {
      statics.set(group, row());
      y += PHONE_HEADER + 2;
      if (group === 'itemEffect' || group === 'videoNames' || group === 'videoCamera' || group === 'videoPicture' || group === 'animation') {
        for (const check of groupChecks[group]) {
          checks.set(check, row());
          y += PHONE_ROW;
        }
        if (group === 'videoPicture') {
          statics.set('reloadNote', row());
          y += PHONE_ROW;
        }
      } else if ((LEVELS.find((spec) => spec.id === group)!.labels ?? LEVEL_LABELS).length === 4) {
        const half = Math.floor(PHONE_COLUMN / 2);
        const first = [row(half - 2), row(half - 2, half)];
        y += PHONE_ROW;
        levels.set(group, [...first, row(half - 2), row(half - 2, half)]);
        y += PHONE_ROW;
      } else {
        const third = Math.floor(PHONE_COLUMN / 3);
        levels.set(group, [row(third - 2), row(third - 2, third), row(third - 2, 2 * third)]);
        y += PHONE_ROW;
      }
      y += PHONE_GROUP_GAP;
    }
    height = Math.max(height, y - at.y);
  });
  return { statics, levels, checks, slider, height: height + TAB_TILE_HEIGHT + 4 };
}

/** The phone's columns: four of groups, each group a heading and then its radios side by side, its checks a row each. */
const PHONE_COLUMN = 176;
const PHONE_GAP = 8;
const PHONE_ROW = 22;
const PHONE_HEADER = 18;
const PHONE_GROUP_GAP = 6;
const PHONE_PAD = 6;

interface Placement {
  statics: Map<string, ControlRect>;
  radios: Map<PairId, [ControlRect, ControlRect]>;
  checks: Map<CheckId, ControlRect>;
  bars: Map<Volume, ControlRect>;
  /** The tab control's size. */
  width: number;
  height: number;
}

const rectOf = ([left, top, right, bottom]: Rect): ControlRect =>
  ({ left: PAGE.x + left, top: PAGE.y + top, width: right - left, height: bottom - top });

/** The desktop: every control at its resdata.inc rect, in the window's client area. */
function desktopPlacement(): Placement {
  const statics = new Map<string, ControlRect>();
  const radios = new Map<PairId, [ControlRect, ControlRect]>();
  for (const pair of PAIRS) {
    statics.set(pair.id, rectOf(pair.header));
    radios.set(pair.id, [rectOf(pair.radios[0]), rectOf(pair.radios[1])]);
  }
  for (const s of STATICS) statics.set(s.id, rectOf(s.rect));
  statics.set('camera', rectOf(CAMERA_HEADER));
  const checks = new Map([...CHECKS, ...CAMERA_CHECKS].map((c) => [c.id, rectOf(c.rect)] as const));
  const bars = new Map((Object.keys(BARS) as Volume[]).map((v) => {
    const [x, y] = BARS[v];
    return [v, { left: PAGE.x + x, top: PAGE.y + y, width: BAR_WIDTH, height: BAR_HEIGHT }] as const;
  }));
  return { statics, radios, checks, bars, width: TABS.width, height: TABS.height };
}

/**
 * The phone: the groups in Neuz's order (its left column top to bottom, then its right) in four columns, from the tab
 * control's top left (`at`). "Game Options" is left out: the page's own heading, which the columns have no room for.
 */
function phonePlacement(at: { x: number; y: number }): Placement {
  const statics = new Map<string, ControlRect>();
  const radios = new Map<PairId, [ControlRect, ControlRect]>();
  const checks = new Map<CheckId, ControlRect>();
  const bars = new Map<Volume, ControlRect>();
  // 2026-11-20 (phone-camera-invert): "Invert Camera" under Automatic Attack, where the second column had room (it ends
  // above the fourth's bottom, so the window keeps its height)
  const columns: Array<Array<PairId | 'help' | 'effects' | 'sound' | 'camera'>> = [
    ['trade', 'say', 'messenger'], ['duel', 'party', 'autoAttack', 'camera'], ['equip', 'join', 'effects'], ['help', 'sound'],
  ];
  let height = 0;
  columns.forEach((groups, column) => {
    const x = at.x + PHONE_PAD + column * (PHONE_COLUMN + PHONE_GAP);
    let y = at.y + PHONE_PAD;
    const row = (width: number = PHONE_COLUMN, dx = 0, h = PHONE_HEADER): ControlRect => ({ left: x + dx, top: y, width, height: h });
    for (const group of groups) {
      statics.set(group, row());
      y += PHONE_HEADER + 2;
      if (group === 'help' || group === 'effects') {
        for (const check of group === 'help' ? ['instantHelp', 'guide'] as const : ['translucent'] as const) {
          checks.set(check, row());
          y += PHONE_ROW;
        }
      } else if (group === 'sound') {
        // each slider's word on a row of its own, the bar under it ("Sound Effect" is wider than the room beside a bar)
        for (const [volume, label] of [['music', 'bgm'], ['effects', 'soundEffect']] as const) {
          statics.set(label, row());
          y += PHONE_HEADER;
          bars.set(volume, { left: x, top: y, width: BAR_WIDTH, height: BAR_HEIGHT });
          y += PHONE_ROW;
        }
        checks.set('battleMusic', row());
        y += PHONE_ROW;
      } else if (group === 'camera') {
        // the two checks side by side, as a pair of radios stands
        const half = PHONE_COLUMN / 2;
        checks.set('invertCameraUp', row(half - 2));
        checks.set('invertCameraTurn', row(half - 2, half));
        y += PHONE_ROW;
      } else {
        const half = PHONE_COLUMN / 2;
        radios.set(group, [row(half - 2), row(half - 2, half)]);
        y += PHONE_ROW;
      }
      y += PHONE_GROUP_GAP;
    }
    height = Math.max(height, y - at.y);
  });
  return {
    statics, radios, checks, bars,
    width: PHONE_PAD * 2 + 4 * PHONE_COLUMN + 3 * PHONE_GAP, height: height + TAB_TILE_HEIGHT + 4,
  };
}

/** Custom (owner 2026-11-30): the Controls page's statics and radios. */
interface ControlsPlacement {
  statics: Map<string, ControlRect>;
  radios: Map<PairId, [ControlRect, ControlRect]>;
}

/**
 * Custom (owner 2026-11-30): the Controls page; on the desktop at its rects, on the phone (`at`, the tab control's top
 * left) in the first column as the Game / Audio page's groups, its lines three columns wide, and no heading.
 */
function controlsPlacement(at: { x: number; y: number } | null): ControlsPlacement {
  const statics = new Map<string, ControlRect>();
  const radios = new Map<PairId, [ControlRect, ControlRect]>();
  if (at === null) {
    for (const s of CONTROL_STATICS) statics.set(s.id, rectOf(s.rect));
    for (const pair of CONTROL_PAIRS) {
      statics.set(pair.id, rectOf(pair.header));
      radios.set(pair.id, [rectOf(pair.radios[0]), rectOf(pair.radios[1])]);
    }
    return { statics, radios };
  }
  const x = at.x + PHONE_PAD;
  let y = at.y + PHONE_PAD;
  const half = PHONE_COLUMN / 2;
  /** 2026-12-01: the pairs with a line under them, and that line's static. */
  const notes: Partial<Record<PairId, string>> = { slotKeys: 'slotKeysNote', nearbyItemsSide: 'nearbyItemsSideNote', autoSaver: 'autoSaverNote' };
  for (const pair of CONTROL_PAIRS) {
    statics.set(pair.id, { left: x, top: y, width: PHONE_COLUMN, height: PHONE_HEADER });
    y += PHONE_HEADER + 2;
    radios.set(pair.id, [
      { left: x, top: y, width: half - 2, height: PHONE_HEADER }, { left: x + half, top: y, width: half - 2, height: PHONE_HEADER },
    ]);
    y += PHONE_ROW;
    const note = notes[pair.id];
    if (note !== undefined) {
      // three columns wide (2026-12-01): Nearby Items Place's line is longer than two (the page has nothing beside them)
      statics.set(note, { left: x, top: y, width: 3 * PHONE_COLUMN + 2 * PHONE_GAP, height: PHONE_HEADER });
      y += PHONE_ROW;
    }
    y += PHONE_GROUP_GAP;
  }
  return { statics, radios };
}

/** Custom (owner 2026-12-14): the Top Icons page's shortcuts by their window's name, as listed. */
const SHORTCUT_NAMES = ALL_SHORTCUTS.map((shortcut) => shortcut.window);
const ICONS_NOTE = 'Up to 12 icons, six to a row: the left column is the top row.';
/** A row's height (shown, and the others), a heading's, the arrow buttons' width, Reset's, and the icon's size. */
const ICON_ROW = 21;
const OTHER_ROW = 20;
const ICON_HEAD = 20;
const ARROW = 20;
const RESET_WIDTH = 72;
const ROW_ICON = 16;
/** The rows of a column of shown ones: a row on the screen. */
const SHOWN_ROWS = 6;

/** The page's columns: the shown ones' two, then the others' (under them, or beside them from `beside`). */
interface IconsLayout {
  /** The box that holds the rows, in the window's client area. */
  box: ControlRect;
  note: ControlRect;
  shownWidth: number;
  shownGap: number;
  otherWidth: number;
  otherGap: number;
  otherColumns: number;
  /** One of the others' rows. */
  otherRow: number;
  /** The others' left when beside the shown; null under them. */
  beside: number | null;
}

/** The desktop's page at the other pages' columns, or the phone's (`at`, the tab control's top left, `height` tall). */
function iconsLayout(at: { x: number; y: number; height: number } | null): IconsLayout {
  if (at === null) {
    return {
      note: rectOf([8, 18, 470, 34]), box: { left: PAGE.x + 8, top: PAGE.y + 38, width: 462, height: 308 },
      shownWidth: 222, shownGap: 18, otherWidth: 112, otherGap: 4, otherColumns: 4, beside: null,
      // custom (owner 2026-12-19): 17, not OTHER_ROW: with Cases the others of 6 shown take 8 rows
      otherRow: 17,
    };
  }
  const x = at.x + PHONE_PAD;
  const y = at.y + PHONE_PAD;
  const width = 4 * PHONE_COLUMN + 3 * PHONE_GAP;
  const top = y + PHONE_HEADER + 4;
  return {
    note: { left: x, top: y, width, height: PHONE_HEADER },
    box: { left: x, top, width, height: at.y + at.height - TAB_TILE_HEIGHT - 2 - top },
    shownWidth: PHONE_COLUMN, shownGap: PHONE_GAP, otherWidth: PHONE_COLUMN, otherGap: PHONE_GAP, otherColumns: 2, otherRow: OTHER_ROW,
    beside: 2 * (PHONE_COLUMN + PHONE_GAP),
  };
}

/** A row of the Top Icons page. */
interface ShortcutRow {
  check: RadioButton;
  up: HTMLButtonElement;
  down: HTMLButtonElement;
}

/** What the window reads and changes. */
export interface OptionHost {
  /** The sliders' steps and their setters; null when the page has no sound (the sliders greyed). */
  audio: Pick<GameAudio, 'settings' | 'setEffects' | 'setMusic'> | null;
  /** The options the window changes in place, then keeps (`saveGame`, `saveFriend`). */
  game: GameOptions;
  friend: FriendOptions;
  saveGame(): void;
  saveFriend(): void;
  /** The own player's `m_dwMode`, or null before it is in. */
  ownMode(): number | null;
  /** `SendQueryEquipSetting( bAllow )`. */
  sendEquipSetting(allow: boolean): void;
  /** `SendChangePKPVPMode( PVPCONFIRM_MODE, accept ? 3 : 2 )`. */
  sendDuelRequests(accept: boolean): void;
  /** Translucency changed: the windows' pictures at 128 or 255. */
  translucent(on: boolean): void;
  /**
   * 2026-11-27 (display-options): a Video page option changed (set in `game` and kept): applied at once; custom
   * (2026-11-30) also the Controls page's `slotKeys`; 2026-12-01 `nearbyItems` and `nearbyItemsSide`.
   */
  display(option: keyof GameOptions): void;
  /** 2026-11-28 (graphics-presets): a touch screen, whose Graphics steps differ (Frame Rate). */
  touch(): boolean;
  /** 2026-11-28 (graphics-presets): whether the page's renderer was made antialiased (a change applies after a reload). */
  readonly antialiasActive: boolean;
}

interface Slider {
  bar: HTMLElement;
  knob: HTMLElement;
  step: number;
  dragging: boolean;
}

const clamp = (step: number): number => Math.max(0, Math.min(MAX_STEP, step));

export class OptionWindow {
  readonly frame: WindowFrame;
  private readonly mobile: boolean;
  private readonly pairs = new Map<PairId, [RadioButton, RadioButton]>();
  private readonly checks = new Map<CheckId, RadioButton>();
  private readonly sliders: Record<Volume, Slider>;
  /** 2026-11-27 (display-options): the Video page's radio groups and checks. */
  private readonly levels = new Map<LevelOption, RadioButton[]>();
  private readonly videoChecks = new Map<VideoCheck, RadioButton>();
  /** 2026-11-28 (final review): whether the Graphics slider's knob has been put at a step yet (Custom keeps it there). */
  private sliderPlaced = false;
  /** 2026-11-28 (graphics-presets): the Graphics slider, the step's name under it and the reload line. */
  private graphicsSlider!: StepSlider;
  private graphicsStep!: HTMLElement;
  private reloadNote!: HTMLElement;
  /** 2026-11-27 (display-options): the pages, the chosen tab (0 Video, 1 Game / Audio, 2026-11-30 2 Controls, 2026-12-14 3 Top Icons) and its strip. */
  private readonly pages: readonly [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  /** Custom (owner 2026-12-14): the Top Icons page's rows by shortcut, its layout, headings and Reset. */
  private readonly shortcutRows = new Map<TaskBarWindow, ShortcutRow>();
  private iconLayout!: IconsLayout;
  private shownHead!: HTMLElement;
  private otherHead!: HTMLElement;
  private tab: Tab = 1;
  /** Custom (owner 2026-11-30): the Controls page's line under Task Bar Keys. */
  private slotKeysNote!: HTMLElement;
  private strip: HTMLElement;
  private readonly tabs: ControlRect;
  private readonly drawn: number;

  constructor(private readonly art: UiArt, private readonly host: OptionHost, private readonly doc: Document = document) {
    this.mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    const phoneTabs = { x: 4, y: 4 };
    const at = this.mobile ? phonePlacement(phoneTabs) : desktopPlacement();
    const videoAt = this.mobile ? phoneVideoPlacement(phoneTabs) : desktopVideoPlacement();
    // the phone's window holds the taller of its two pages
    const tabs: ControlRect = this.mobile
      ? { left: phoneTabs.x, top: phoneTabs.y, width: at.width, height: Math.max(at.height, videoAt.height) } : TABS;
    this.tabs = tabs;
    // the client area is 4 px in and 22 px down, 8 right and 10 under (frame.ts)
    this.frame = new WindowFrame(TITLE, art, this.mobile
      ? { width: tabs.left * 2 + tabs.width + 12, height: tabs.top * 2 + tabs.height + 32, mobileScale: 1, fitWhole: true }
      : { width: WIDTH, height: HEIGHT }, doc);
    this.frame.element.classList.add('hud-option');
    // 2026-11-20 (mouse-drag-ui): its place kept for the next time (regInfo.dat, frame.ts `rememberAs`)
    this.frame.rememberAs = 'APP_OPTIONEX';
    this.frame.element.toggleAttribute('data-phone', this.mobile);
    // 2026-11-16 (owner): above the phone's open bag, as the other windows a Start menu line opens
    this.frame.overBag = true;
    const body = this.frame.body;
    const drawn = this.mobile ? tabs.width : tabs.width - SHORT;
    this.drawn = drawn;
    // the tab control's edit tiles, every 8 px over its whole height (CWndTabCtrl::AdditionalSkinTexture, :4320-4365)
    const tiles = editTiles(doc, art, Math.trunc(drawn / TAB_TILE), Math.trunc(tabs.height / 8));
    tiles.classList.add('hud-option-tiles');
    place(tiles, { ...tabs, width: drawn });
    const pageOf = (name: string, title: string): HTMLElement => {
      const element = doc.createElement('div');
      element.className = 'hud-option-page';
      element.dataset.page = name;
      element.setAttribute('role', 'tabpanel');
      element.setAttribute('aria-label', title);
      return element;
    };
    const page = pageOf('game', TAB_TITLES[1]);
    const video = pageOf('video', TAB_TITLES[0]);
    const controls = pageOf('controls', TAB_TITLES[2]);
    const icons = pageOf('icons', TAB_TITLES[3]);
    this.pages = [video, page, controls, icons];
    body.append(tiles, video, page, controls, icons);
    this.buildIcons(icons, iconsLayout(this.mobile ? { ...phoneTabs, height: tabs.height } : null));
    this.buildVideo(video, videoAt);
    this.buildControls(controls, controlsPlacement(this.mobile ? phoneTabs : null));

    const titles = new Map<string, string>([
      ...PAIRS.map((p) => [p.id, p.title] as const), ...STATICS.map((s) => [s.id, s.title] as const), ['camera', CAMERA_TITLE],
    ]);
    for (const [id, rect] of at.statics) page.append(this.static(titles.get(id) ?? '', rect, id));
    for (const pair of PAIRS) this.addPair(page, pair, at.radios.get(pair.id)!);
    for (const check of [...CHECKS, ...CAMERA_CHECKS]) {
      // every check where the placement has it (both placements have every one since 2026-11-21)
      const rect = at.checks.get(check.id);
      if (rect === undefined) continue;
      const camera = CAMERA_CHECKS.some((c) => c.id === check.id);
      const box = sixFrameButton(doc, art, 'ButtCheck.bmp', 14, rect,
        {
          role: 'checkbox', name: camera ? `${CAMERA_TITLE}: ${check.label}` : check.label, label: check.label,
          ...(check.tip !== undefined ? { tooltip: check.tip } : {}),
        },
        () => this.toggleCheck(check.id));
      box.element.dataset.option = check.id;
      // the instant help and the guide are not the browser's: shown as Neuz has them, greyed
      if (check.id === 'instantHelp' || check.id === 'guide') box.disabled = true;
      this.checks.set(check.id, box);
      page.append(box.element);
    }
    const slider = (which: Volume, name: string): Slider => {
      const bar = doc.createElement('div');
      bar.className = 'hud-option-bar';
      bar.dataset.volume = which;
      bar.tabIndex = 0;
      bar.setAttribute('role', 'slider');
      bar.setAttribute('aria-label', name);
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', String(MAX_STEP));
      place(bar, at.bars.get(which)!);
      bar.style.backgroundImage = `url(${JSON.stringify(art.url(themeKey('WndVolumeBar.tga')))})`;
      const knob = doc.createElement('span');
      knob.className = 'hud-option-knob';
      Object.assign(knob.style, {
        width: `${KNOB}px`, height: `${KNOB}px`, backgroundImage: `url(${JSON.stringify(art.url(themeKey('ButtSpin.tga')))})`,
      });
      bar.append(knob);
      const s: Slider = { bar, knob, step: 0, dragging: false };
      if (this.host.audio === null) bar.setAttribute('aria-disabled', 'true');
      else this.listen(which, s);
      page.append(bar);
      return s;
    };
    this.sliders = { music: slider('music', 'BGM'), effects: slider('effects', 'Sound Effect') };

    // the strip of tabs at the tab control's bottom, Game / Audio chosen first (2026-11-27: Video no longer greyed)
    this.strip = this.makeStrip();
    body.append(this.strip);
    this.pages.forEach((p, i) => { p.hidden = i !== this.tab; });
  }

  /** A pair of radios (`pair`, at `rects`) in `page`, the first one "on". */
  private addPair(page: HTMLElement, pair: PairSpec, rects: readonly [ControlRect, ControlRect]): void {
    const make = (index: 0 | 1): RadioButton => {
      const radio = radioButton(this.doc, this.art, pair.labels[index], rects[index], () => this.choose(pair.id, index === 0));
      radio.element.dataset.option = pair.id;
      radio.element.dataset.value = index === 0 ? 'on' : 'off';
      radio.element.setAttribute('aria-label', `${pair.title}: ${pair.labels[index]}`);
      if (pair.tips !== undefined) radio.element.title = pair.tips[index];
      page.append(radio.element);
      return radio;
    };
    this.pairs.set(pair.id, [make(0), make(1)]);
  }

  /** Custom (owner 2026-11-30): the Controls page's statics and Task Bar Keys' radios at their places. */
  private buildControls(page: HTMLElement, at: ControlsPlacement): void {
    const titles = new Map<string, string>([
      ...CONTROL_STATICS.map((s) => [s.id, s.title] as const), ...CONTROL_PAIRS.map((p) => [p.id, p.title] as const),
    ]);
    for (const [id, rect] of at.statics) {
      const element = this.static(titles.get(id) ?? '', rect, id);
      if (id === 'slotKeysNote') this.slotKeysNote = element;
      page.append(element);
    }
    for (const pair of CONTROL_PAIRS) this.addPair(page, pair, at.radios.get(pair.id)!);
  }

  /** Custom (owner 2026-12-14): the Top Icons page's lines, a row for each shortcut, and Reset. */
  private buildIcons(page: HTMLElement, at: IconsLayout): void {
    this.iconLayout = at;
    const scroll = this.doc.createElement('div');
    scroll.className = 'hud-option-scroll';
    place(scroll, at.box);
    this.shownHead = this.static('', { left: 0, top: 0, width: at.box.width - RESET_WIDTH, height: 18 }, 'shownHead');
    this.otherHead = this.static('', { left: 0, top: 0, width: 1, height: 18 }, 'otherHead');
    scroll.append(this.shownHead, this.otherHead);
    page.append(this.static(ICONS_NOTE, at.note, 'iconsNote'), scroll);
    const check0: ControlRect = { left: 0, top: 0, width: at.shownWidth, height: PHONE_HEADER };
    for (const { window: name, label, applet } of ALL_SHORTCUTS) {
      const check = sixFrameButton(this.doc, this.art, 'ButtCheck.bmp', 14, check0,
        { role: 'checkbox', name: `Show ${label}`, label }, () => this.toggleIcon(name));
      check.element.dataset.shortcut = name;
      // the icon between the check's box and its name
      const icon = this.doc.createElement('span');
      icon.className = 'hud-option-shortcut-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.style.backgroundImage = `url(${JSON.stringify(appletIconUrl(this.art, applet))})`;
      check.element.querySelector<HTMLElement>('.hud-radio-label')!.style.left = `${14 + 4 + ROW_ICON + 2}px`;
      check.element.append(icon);
      const arrow = (way: 'up' | 'down', by: -1 | 1): HTMLButtonElement => {
        const button = this.arrowButton(way === 'up' ? '▲' : '▼', () => this.moveIcon(name, by));
        button.dataset.shortcut = name;
        button.dataset.move = way;
        button.setAttribute('aria-label', `Move ${label} ${way}`);
        return button;
      };
      const row = { check, up: arrow('up', -1), down: arrow('down', 1) };
      this.shortcutRows.set(name, row);
      scroll.append(check.element, row.up, row.down);
    }
    const reset = this.arrowButton('Reset', () => this.keepIcons(null));
    reset.dataset.shortcutsReset = '';
    place(reset, { left: (at.beside === null ? at.box.width : at.beside - at.shownGap) - RESET_WIDTH, top: 0, width: RESET_WIDTH, height: 18 });
    scroll.append(reset);
    this.showIcons();
  }

  /** A small pale button of the Top Icons page, which takes no focus, as the window's others take none. */
  private arrowButton(text: string, press: () => void): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.className = 'hud-option-move';
    button.textContent = text;
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', press);
    return button;
  }

  private shownIcons(): TaskBarWindow[] {
    return shownShortcuts(SHORTCUT_NAMES, DEFAULT_SHORTCUTS, this.host.game.shortcuts);
  }

  private toggleIcon(name: TaskBarWindow): void {
    this.keepIcons(toggleShortcut(this.shownIcons(), name));
  }

  private moveIcon(name: TaskBarWindow, by: -1 | 1): void {
    this.keepIcons(moveShortcut(this.shownIcons(), name, by));
  }

  /** The shown ones set (null, the first choice), kept and applied, and the page shown as they are now. */
  private keepIcons(shortcuts: readonly string[] | null): void {
    this.host.game.shortcuts = shortcuts;
    this.host.saveGame();
    this.host.display('shortcuts');
    this.showIcons();
  }

  /**
   * The Top Icons page's rows: the shown ones in their order, six to a column, ticked, with their arrows (the ends'
   * greyed); the others unticked, without, greyed once 12 are shown.
   */
  private showIcons(): void {
    const at = this.iconLayout;
    const shown = this.shownIcons();
    const full = shown.length >= MAX_SHORTCUTS;
    const text = (head: HTMLElement, value: string): void => { head.querySelector('.hud-res-static-text')!.textContent = value; };
    text(this.shownHead, `On screen: ${shown.length} of ${MAX_SHORTCUTS}${full && at.beside === null ? '. Untick one to add another.' : ''}`);
    text(this.otherHead, at.beside === null ? 'Other windows: tick to add' : full ? 'Untick one to add another' : 'Tick to add');
    shown.forEach((name, i) => {
      const row = this.shortcutRows.get(name)!;
      const left = Math.trunc(i / SHOWN_ROWS) * (at.shownWidth + at.shownGap);
      const top = ICON_HEAD + (i % SHOWN_ROWS) * ICON_ROW;
      place(row.check.element, { left, top, width: at.shownWidth - 2 * ARROW - 8, height: PHONE_HEADER });
      place(row.up, { left: left + at.shownWidth - 2 * ARROW - 4, top, width: ARROW, height: PHONE_HEADER });
      place(row.down, { left: left + at.shownWidth - ARROW, top, width: ARROW, height: PHONE_HEADER });
      row.check.checked = true;
      row.check.disabled = false;
      row.up.hidden = row.down.hidden = false;
      row.up.disabled = i === 0;
      row.down.disabled = i === shown.length - 1;
    });
    const left = at.beside ?? 0;
    const headTop = at.beside === null ? ICON_HEAD + Math.min(SHOWN_ROWS, shown.length) * ICON_ROW + 2 : 0;
    place(this.otherHead, { left, top: headTop, width: at.box.width - left, height: 18 });
    SHORTCUT_NAMES.filter((name) => !shown.includes(name)).forEach((name, i) => {
      const row = this.shortcutRows.get(name)!;
      place(row.check.element, {
        left: left + (i % at.otherColumns) * (at.otherWidth + at.otherGap),
        top: headTop + ICON_HEAD + Math.trunc(i / at.otherColumns) * at.otherRow,
        width: at.otherWidth, height: Math.min(PHONE_HEADER, at.otherRow),
      });
      row.check.checked = false;
      row.check.disabled = full;
      row.up.hidden = row.down.hidden = true;
    });
  }

  /** Custom (owner 2026-11-30): Task Bar Keys' radios and line as `slotKeys` is now. */
  private showSlotKeys(): void {
    const keys = this.host.game.slotKeys;
    this.showPair('slotKeys', keys === 'f');
    this.slotKeysNote.querySelector('.hud-res-static-text')!.textContent = SLOT_KEYS_NOTES[keys];
  }

  /** 2026-11-27 (display-options): the chosen tab's page shown, the others hidden, the strip drawn with it chosen. */
  showTab(tab: Tab): void {
    this.tab = tab;
    this.pages.forEach((page, i) => { page.hidden = i !== tab; });
    const strip = this.makeStrip();
    this.strip.replaceWith(strip);
    this.strip = strip;
  }

  private makeStrip(): HTMLElement {
    const strip = tabStrip(this.doc, this.art, this.drawn, TAB_TITLES, this.tab, (tab) => this.showTab(tab === 0 || tab === 2 || tab === 3 ? tab : 1));
    strip.classList.add('hud-option-tabs');
    strip.style.left = `${this.tabs.left}px`;
    strip.style.top = `${this.tabs.top + this.tabs.height - TAB_TILE_HEIGHT}px`;
    strip.setAttribute('role', 'tablist');
    strip.querySelectorAll<HTMLButtonElement>('.hud-tab-title').forEach((tab, i) => {
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(i === this.tab));
    });
    return strip;
  }

  /** 2026-11-27 (display-options): the Video page's statics, radio groups and checks at their places. */
  private buildVideo(page: HTMLElement, at: VideoPlacement): void {
    const titles = new Map<string, string>([
      ...VIDEO_STATICS.map((s) => [s.id, s.title] as const), ...LEVELS.map((l) => [l.id, l.title] as const),
      ...Object.entries(VIDEO_PHONE_TITLES),
    ]);
    for (const [id, rect] of at.statics) {
      const element = this.static(titles.get(id) ?? '', rect, id);
      if (id === 'graphicsStep') this.graphicsStep = element;
      if (id === 'reloadNote') this.reloadNote = element;
      page.append(element);
    }
    for (const spec of LEVELS) {
      const rects = at.levels.get(spec.id);
      if (rects === undefined) continue; // Window Size on a PC (the phone's only)
      const labels = spec.labels ?? LEVEL_LABELS;
      const make = (level: number): RadioButton => {
        const radio = radioButton(this.doc, this.art, labels[level]!, rects[level]!, () => this.chooseLevel(spec.id, level));
        radio.element.dataset.option = spec.id;
        radio.element.dataset.value = String(level);
        radio.element.setAttribute('aria-label', `${spec.title}: ${labels[level]}`);
        radio.element.title = spec.tips[level]!;
        page.append(radio.element);
        return radio;
      };
      this.levels.set(spec.id, labels.map((_, level) => make(level)));
    }
    for (const check of VIDEO_CHECKS) {
      const box = sixFrameButton(this.doc, this.art, 'ButtCheck.bmp', 14, at.checks.get(check.id)!,
        { role: 'checkbox', name: check.label, label: check.label, ...(check.tip !== undefined ? { tooltip: check.tip } : {}) },
        () => this.toggleVideo(check.id));
      box.element.dataset.option = check.id;
      this.videoChecks.set(check.id, box);
      page.append(box.element);
    }
    // 2026-11-28 (graphics-presets): the Graphics slider, Fastest (0) to Best Looking (4)
    this.graphicsSlider = stepSlider(this.doc, this.art, at.slider, {
      name: 'Graphics', max: GRAPHICS_STEP_NAMES.length - 1, option: 'graphics',
      valueText: (step) => GRAPHICS_STEP_NAMES[step as GraphicsStep], onStep: (step) => this.slideGraphics(step as GraphicsStep),
    });
    this.graphicsSlider.element.title = 'Fastest on the left, Best Looking on the right: sets every setting above it.';
    page.append(this.graphicsSlider.element);
  }

  /**
   * 2026-11-28 (graphics-presets): the Graphics slider moved to `step`: every setting it covers set to the step's, kept,
   * the changed ones applied, and the page shown as it now is.
   */
  private slideGraphics(step: GraphicsStep): void {
    const changed = applyPreset(this.host.game, step, this.host.touch());
    this.host.saveGame();
    for (const option of changed) this.host.display(option);
    this.showVideo();
  }

  /** 2026-11-28 (graphics-presets): a setting the slider covers changed by hand: the slider says Custom. */
  private handChanged(option: keyof GameOptions): void {
    if ((PRESET_OPTIONS as readonly string[]).includes(option)) this.host.game.graphics = 'custom';
  }

  /** 2026-11-27 (display-options): a Video page radio pressed: the option set, kept and applied. */
  private chooseLevel(id: LevelOption, level: number): void {
    (this.host.game as unknown as Record<LevelOption, number>)[id] = level;
    this.handChanged(id);
    this.host.saveGame();
    this.host.display(id);
    this.showLevel(id, level);
    this.showGraphics();
  }

  /** 2026-11-27 (display-options): a Video page check pressed: the option set, kept and applied. */
  private toggleVideo(id: VideoCheck): void {
    const box = this.videoChecks.get(id)!;
    const on = !box.checked;
    box.checked = on;
    if (id === 'zoomExpand') {
      this.host.game.zoomLimit = !on;
      this.host.saveGame();
      this.host.display('zoomLimit');
      return;
    }
    this.host.game[id] = on;
    this.handChanged(id);
    this.host.saveGame();
    this.host.display(id);
    this.showGraphics();
  }

  /** 2026-11-28: Resolution may be 3 (Auto), its fourth radio. */
  private showLevel(id: LevelOption, level: number): void {
    this.levels.get(id)?.forEach((radio, i) => { radio.checked = i === level; });
  }

  /** 2026-11-28 (graphics-presets): the Video page's radios and checks as the options are now, and the slider. */
  private showVideo(): void {
    const { game } = this.host;
    for (const { id } of LEVELS) this.showLevel(id, game[id]);
    for (const [id, box] of this.videoChecks) box.checked = id === 'zoomExpand' ? !game.zoomLimit : game[id];
    this.showGraphics();
  }

  /** 2026-11-28 (graphics-presets): the slider at the kept step (where it was for Custom), its name, and the reload line. */
  private showGraphics(): void {
    const { graphics, antiAliasing } = this.host.game;
    // 2026-11-28 (final review): Custom keeps the knob where it was; a first visit's Custom (last week's settings) puts
    // it at the device's first step, Balanced on a phone, Best Looking on a computer
    if (graphics !== 'custom') this.graphicsSlider.show(graphics);
    else this.graphicsSlider.show(this.sliderPlaced ? this.graphicsSlider.step : this.host.touch() ? 2 : 4, true);
    this.sliderPlaced = true;
    this.graphicsStep.querySelector('.hud-res-static-text')!.textContent = graphics === 'custom' ? 'Custom' : GRAPHICS_STEP_NAMES[graphics];
    this.reloadNote.hidden = antiAliasing === this.host.antialiasActive;
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** Opens the window as `OnInitialUpdate` sets it (:56-197): each control from what is kept; or closes it. */
  toggle(): void {
    if (this.frame.isOpen) {
      this.frame.close();
      return;
    }
    this.refresh();
    this.frame.open('center');
  }

  /** Every control as the options, the own mode and the volumes are now. */
  refresh(): void {
    const { game, friend } = this.host;
    const mode = this.host.ownMode() ?? 0;
    const states: Record<Exclude<PairId, 'slotKeys'>, boolean> = {
      trade: game.trade, say: friend.say, messenger: friend.messenger, party: game.party, autoAttack: game.autoAttack,
      join: friend.join,
      // `pWndButton[ g_pPlayer->IsMode( PVPCONFIRM_MODE ) ]` (:170-174); EQUIP_DENIAL_MODE checks Refuse (:176-182)
      duel: (mode & PVPCONFIRM_MODE) === 0, equip: (mode & EQUIP_DENIAL_MODE) === 0,
      // custom (owner 2026-12-01): the Controls page's Nearby items list, Show and Left the first radios
      nearbyItems: game.nearbyItems, nearbyItemsSide: game.nearbyItemsSide === 'left',
      autoSaver: game.autoSaver, // custom (owner 2026-12-19)
    };
    for (const [id, on] of Object.entries(states) as Array<[Exclude<PairId, 'slotKeys'>, boolean]>) this.showPair(id, on);
    this.showSlotKeys(); // custom (owner 2026-11-30): the Controls page
    this.checks.get('translucent')!.checked = game.translucent;
    this.checks.get('battleMusic')!.checked = game.battleMusic;
    for (const { id } of CAMERA_CHECKS) {
      const box = this.checks.get(id);
      if (box !== undefined) box.checked = game[id];
    }
    // 2026-11-27 (display-options): the Video page; 2026-11-28 (graphics-presets) and its Graphics slider
    this.showVideo();
    if (this.host.audio !== null) {
      const { music, effects } = this.host.audio.settings;
      this.show('music', music);
      this.show('effects', effects);
    }
  }

  dispose(): void {
    this.frame.close();
    this.frame.element.remove();
  }

  /** A radio pressed (`OnChildNotify`, :281-393): the option set and kept, or the server told. */
  private choose(id: PairId, on: boolean): void {
    const { game, friend } = this.host;
    switch (id) {
      case 'trade': case 'party': case 'autoAttack':
        game[id] = on;
        this.host.saveGame();
        break;
      case 'say': case 'messenger': case 'join':
        friend[id] = on;
        this.host.saveFriend();
        break;
      case 'duel':
        this.host.sendDuelRequests(on);
        break;
      case 'equip':
        this.host.sendEquipSetting(on);
        break;
      case 'slotKeys': // custom (owner 2026-11-30): F1-F9 or 1-9, applied at once
        game.slotKeys = on ? 'f' : 'digits';
        this.host.saveGame();
        this.host.display('slotKeys');
        this.showSlotKeys();
        return;
      case 'nearbyItems': // custom (owner 2026-12-01): Show or Hide the Nearby items list, applied at once
        game.nearbyItems = on;
        this.host.saveGame();
        this.host.display('nearbyItems');
        break;
      case 'nearbyItemsSide': // custom (owner 2026-12-01): a phone's list at the Left or the Right, applied at once
        game.nearbyItemsSide = on ? 'left' : 'right';
        this.host.saveGame();
        this.host.display('nearbyItemsSide');
        break;
      case 'autoSaver': // custom (owner 2026-12-19): read by the battery saver at its next step
        game.autoSaver = on;
        this.host.saveGame();
        break;
    }
    this.showPair(id, on);
  }

  private toggleCheck(id: CheckId): void {
    const box = this.checks.get(id)!;
    if (box.disabled) return;
    const on = !box.checked;
    box.checked = on;
    if (id === 'translucent') {
      this.host.game.translucent = on;
      this.host.translucent(on);
    } else if (id === 'battleMusic' || id === 'invertCameraUp' || id === 'invertCameraTurn') {
      this.host.game[id] = on;
    }
    this.host.saveGame();
  }

  private showPair(id: PairId, on: boolean): void {
    const [first, second] = this.pairs.get(id)!;
    first.checked = on;
    second.checked = !on;
  }

  /** A plain static (`CWndStatic`): its title blue at (2, 2), as resWindow.ts draws one. */
  private static(title: string, rect: ControlRect, id: string): HTMLElement {
    const element = this.doc.createElement('div');
    element.className = 'hud-res-static hud-option-static';
    element.dataset.static = id;
    place(element, rect);
    const text = this.doc.createElement('span');
    text.className = 'hud-res-static-text';
    text.textContent = title;
    element.append(text);
    return element;
  }

  private listen(which: Volume, s: Slider): void {
    /** The pointer's x in the bar's own pixels, whatever the HUD's scale. */
    const xOf = (event: MouseEvent): number => {
      const rect = s.bar.getBoundingClientRect();
      return (event.clientX - rect.left) * (rect.width > 0 ? BAR_WIDTH / rect.width : 1);
    };
    s.bar.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      const x = xOf(event);
      const at = s.step * STEP_PX;
      if (x >= at && x < at + KNOB) {
        s.dragging = true; // GetSliderStep's -1: the knob is taken
        const pointer = (event as PointerEvent).pointerId;
        if (pointer !== undefined) s.bar.setPointerCapture?.(pointer);
        return;
      }
      if (x >= 0 && x < BAR_WIDTH) this.change(which, s.step + (x > at ? 1 : -1));
    });
    s.bar.addEventListener('pointermove', (event) => {
      if (!s.dragging) return;
      const x = xOf(event);
      let step = s.step;
      if (x > step * STEP_PX) step += 1;
      if (x < step * STEP_PX) step -= 1;
      this.change(which, step);
    });
    const end = (): void => { s.dragging = false; };
    s.bar.addEventListener('pointerup', end);
    s.bar.addEventListener('pointercancel', end);
    s.bar.addEventListener('keydown', (event) => {
      const by = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
      if (by === 0) return;
      event.preventDefault();
      event.stopPropagation();
      this.change(which, s.step + by);
    });
  }

  /** A slider moved: shown, and the page's volume set, if it is another step. */
  private change(which: Volume, step: number): void {
    const next = clamp(step);
    if (next === this.sliders[which].step || this.host.audio === null) return;
    this.show(which, next);
    if (which === 'music') this.host.audio.setMusic(next);
    else this.host.audio.setEffects(next);
  }

  private show(which: Volume, step: number): void {
    const s = this.sliders[which];
    s.step = clamp(step);
    s.knob.style.left = `${s.step * STEP_PX}px`;
    s.bar.setAttribute('aria-valuenow', String(s.step));
  }
}
