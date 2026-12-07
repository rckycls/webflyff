// The skill tree window (spec §3.11, [skills §3.1]): `CWndSkillTreeEx` (APP_SKILL3), where the skill points are spent, and
// the box that asks before they are (`CWndReSkillWarning`, APP_QUEITMWARNING). K, the applet and the Start menu open and
// close it (`CWndMgr::ObjectExecutor`); its skills are carried to the task bar from it (`SkillHand`, the task bar).
//
//   resdata.inc APP_SKILL3             Resource/resdata.inc:6665-6880     "WndTile03.tga" tiled, 256 x 624, titled "Skill Tree"
//                                                                         (IDS_RESDATA_INC_003714, Resource/resData.txt.txt:3715);
//                                                                         its controls, from the client area's top left
//   CWndSkillTreeEx::OnInitialUpdate   _Interface/WndField.cpp:7965-8041  the level digits, at the layout's bottom right
//   CWndSkillTreeEx::InitItem          WndField.cpp:6736-6976             the copy of the skills (SkillPlan), the sections' titles
//                                                                         (a Vagrant's: its job's name, then none), no skill chosen
//   CWndSkillTreeEx::GetSkillPoint     WndField.cpp:6978-7418             where a skill is drawn (skillPlaces.ts), read as a tree's
//                                                                         columns and rows (skillTree.ts)
//   CWndSkillTreeEx::CheckSkill        WndField.cpp:6649-6703             a skill open (SkillPlan.active)
//   CWndSkillTreeEx::OnMouseMove       WndField.cpp:7438-7463             a skill dragged to the task bar
//   CWndSkillTreeEx::Process           WndField.cpp:7465-7568             which of + - Reset Finish are enabled
//   CWndSkillTreeEx::OnMouseWndSurface WndField.cpp:7570-7634             the skill under the mouse, and its tooltip
//   CWndSkillTreeEx::OnDraw            WndField.cpp:7723-7964             the icons and level digits, the points left, the chosen
//                                                                         skill
//   CWndSkillTreeEx::OnChildNotify     WndField.cpp:8047-8120             + - Reset Finish, and the close button (10000)
//   CWndSkillTreeEx::OnLButtonDown     WndField.cpp:8133-8311             a skill chosen
//   CWndSkillTreeEx::OnLButtonDblClk   WndField.cpp:8318-8393             a skill put in the action slot
//   CWndMgr::PutToolTip_Skill          _Interface/WndManager.cpp:4175-4291  a skill's tooltip
//   CWndMgr::ObjectExecutor            WndManager.cpp:2579-2603           toggled with changes: the box asks first
//   CWndReSkillWarning                 WndField.cpp:13667-13749           the box: Yes sends DOUSESKILLPOINT; opened by the
//                                                                         close button or the toggle, it closes the window too
//   resdata.inc APP_QUEITMWARNING      resdata.inc (APP_QUEITMWARNING)    "WndTile00.tga" tiled, 320 x 160, titled "Warning"
//                                                                         (IDS_RESDATA_INC_002922, resData.txt.txt:2923)
//
// The window shows the skills it has a place for (`GetSkillPoint`): for a Vagrant the three of the base section, Clean Hit,
// Flurry and Over Cut, which are slots 0-2 of `m_aJobSkill`; the four event buffs of slots 3-6 have none, so nothing offers
// to raise them (ruling R39; `m_nCount = 3`, :6770, is set but never read). Not copied: the remaining cool-down in the
// tooltip (no Vagrant skill has one, and the client keeps none, [skills §5.4]). Escape closes the window without asking, as
// Neuz's does (`CWndMgr::Process` destroys it, `WndManager.cpp:3383-3420`), the changes with it.
//
// 2026-11-30 (owner: "check whether Master skill and Hero skills are showing in skill window"): a Master's or a Hero's
// window (`m_bLegend`, `GetLegendChar() >= LEGEND_CLASS_MASTER`) shows the Master skill of slot 43 (WIDC_CUSTOM5) and the
// Hero skill of slot 44 (WIDC_CUSTOM6), a Hero's picture of the skill under the latter (`m_strHeroSkilBg`, Back_Hero_*.tga).
// A Master or a Hero skips the level test (`checkSkill`'s job; `PutToolTip_Skill`'s level line is not red).
//
// 2026-12-07 (owner: "make skill window Tab instead of making it all in the same display? Like Vagrant, First Job, Second
// Job Tabs and skills are there? Include Master and/or Hero skills in the Second Job tab. Make use of the space and center
// the skills. Make the arrows for both mobile and desktop for each skill tree place exactly where they need to be"):
// - V15's four sections are three tabs (`tabStrip`) under the header: the Vagrant's, the first job's and the second job's,
//   each titled with its job's name ("First Job" / "Second Job", greyed and not pressable, for a job not reached yet). The
//   window opens on the newest, and moves to it at a job change.
// - A Master's or a Hero's Master and Hero skills stand in a row under the second job's tree, an arrow from the one to the
//   other, the Hero's picture under the Hero skill.
// - The trees are laid out by code (skillTree.ts): V15's columns and rows kept, evenly spaced and centred in one panel, 27 px
//   icons on a PC and 40 on a phone, and the arrows drawn from each skill's needs (`reqSkills`) on both. The job panels
//   (`Back_*.tga`), the Vagrant's picture (ImgSkillVagrant.tga) and the sections' arrows (LvUp.bmp) are no longer drawn:
//   their painted arrows fit V15's fixed places only.
// - The window is as big as the character's biggest tab: switching tabs never resizes it. On a phone the header stands in a
//   column left of the tabs.
// - Every skill's icon is drawn, dimmed while it is closed or at level 0, as the phone's were (V15 drew a closed skill on
//   its job panel's picture, which is gone).

import { NULL_ID } from '@flyffweb/protocol';
import type { SkillSlot, WorldMessage } from '@flyffweb/protocol';
import type { WebSkill } from '@flyffweb/formats';
import type { OwnState } from '../OwnState';
import { SkillPlan, checkSkill, isMasterOrHero, skillPointCost } from '../skills/skillRules';
import { cooltimeArgs } from '../skills/skillCooldowns';
import { cssRgb, themeKey, themeUrl } from './art';
import type { UiArt } from './art';
import { pictureButton, place } from './button';
import type { ControlRect } from './button';
import { formatText } from './format';
import { WindowFrame } from './frame';
import { ModalBackdrop } from './modal';
import { byFinger } from './slotGestures';
import { HERO_PICTURES, isMasterSkill, jobLineOf, sectionOf, skillPlaceOf } from './skillPlaces';
import { PC_TREE, PHONE_TREE, layoutTree } from './skillTree';
import type { TreeLayout, TreeMetrics } from './skillTree';
import { EDIT, TAB_TILE, editTiles, tabStrip } from './tiles';

/** What the window reads of the catalogs: the skills, the texts (with their colours) and the jobs' names. */
export interface SkillWindowData {
  skills: ReadonlyMap<number, WebSkill>;
  texts: ReadonlyMap<string, { text: string; color?: number }>;
  jobs: ReadonlyArray<{ title: string }>;
  /** 2026-12-02: the ms the own skill `skillId` still cools down (`GetReuseDelay`), 0 when ready; none without it. */
  cooldownLeft?: (skillId: number) => number;
}

/**
 * Where the window's skills are carried to: the task bar (`TaskBar`), as Neuz's `m_GlobalShortcut` carries them to
 * `CWndTaskBar::OnDropIcon`.
 */
export interface SkillHand {
  /** A skill dragged with the mouse: `event` is the press on it, the drag begins once the mouse moves. */
  carrySkill(skillIndex: number, event: PointerEvent): void;
  /**
   * A skill picked by a finger, for the next slot of the bar tapped (picked again, it is let go). A press anywhere but in
   * `within` (the window) or on a slot of the bar's item row or action slot lets it go.
   */
  pickSkill(skillIndex: number, within: Element): void;
  /** The skill a finger picked, or null. */
  readonly pickedSkill: number | null;
  /** Lets go of the skill a finger picked. */
  dropPick(): void;
  /** `SetSkillQueue( m_nCurQueueNum, 0, i )`: the skill after the last of the action slot (a double click). */
  queueSkill(skillIndex: number): void;
}

/** `JTYPE_MASTER` and `JTYPE_HERO` (`Resource/defineJob.h:9-10`): the `dwItemKind1` of the skills that points can't raise. */
const JTYPE_MASTER = 5;
const JTYPE_HERO = 6;

// ---- APP_SKILL3 (resdata.inc:6665): the window and its controls, in its client area ----------------------------------

/** `APP_SKILL3 "WndTile03.tga" 1 256 624`: its width (2026-12-07: its height is the tabs', `layoutSkills`). */
const WIDTH = 256;
/**
 * The frame round the client area (`CWndBase::SetWndRect`, `WndBase.cpp:1846-1853`, frame.ts): 4 px in on the left and 8
 * on the right; the caption's 18 and 4 px above, 10 below.
 */
const FRAME = { x: 4 + 8, y: 18 + 4 + 10 } as const;
/** `IDS_RESDATA_INC_003714` (resData.txt.txt:3715): the applet's title (`CWndNeuz::OnInitialUpdate`, WndNeuz.cpp:210-216). */
const TITLE = 'Skill Tree';
/** WIDC_CUSTOM1 (20, 26, 52, 58): the chosen skill, its icon at its own 32 px and its level digit at its top left (:7866-7881). */
const CHOSEN = { left: 20, top: 26 } as const;
/** WIDC_STATIC10 "WndEditTile200.tga" (8, 2, 80, 18), titled "Skill Point" (IDS_RESDATA_INC_003744, resData.txt.txt:3745). */
const POINTS_LABEL: ControlRect = { left: 8, top: 2, width: 72, height: 16 };
const POINTS_LABEL_TEXT = 'Skill Point';
/** Its tooltip, IDS_RESDATA_INC_003745 (resData.txt.txt:3746). */
const POINTS_LABEL_TIP = 'Available Skill Point';
/** WIDC_STATIC9 (92, 4, 170, 20): the points left (`m_nCurrSkillPoint`, :7847-7850), in a plain static's ARGB(255, 46, 112, 169). */
const POINTS: ControlRect = { left: 92, top: 4, width: 78, height: 16 };
const POINTS_COLOR = 0xff2e70a9;
/**
 * The buttons (WIDC_BUTTON1-4), with their tooltips (IDS_RESDATA_INC_003769, 003771, 003773, 003775: resData.txt.txt:3770,
 * :3772, :3774, :3776): + and - (ButItemPlus.bmp and ButItemMinus.bmp, 56 x 16, four states of 14), Reset and Finish
 * (ButtReset.bmp and ButtFinish.bmp, 288 x 20, four of 72). + and - are 15 px wide in resdata.inc; their picture's 14 is
 * what is drawn (`RenderWndButton_4Texture`).
 */
const BUTTONS = {
  plus: {
    rect: { left: 56, top: 22, width: 14, height: 16 }, picture: 'ButItemPlus.bmp', quarter: 14, tip: 'Upgrade Skill Level',
  },
  minus: {
    rect: { left: 56, top: 44, width: 14, height: 16 }, picture: 'ButItemMinus.bmp', quarter: 14, tip: 'Downgrade Skill Level',
  },
  reset: {
    rect: { left: 80, top: 30, width: 72, height: 20 }, picture: 'ButtReset.bmp', quarter: 72,
    tip: 'Redistribute skill point (Skill Point used is unavailable.)',
  },
  finish: {
    rect: { left: 160, top: 30, width: 72, height: 20 }, picture: 'ButtFinish.bmp', quarter: 72,
    tip: 'Skill Point is distributed by pressing + or – button.',
  },
} as const;
type ButtonName = keyof typeof BUTTONS;
/** A group box's title, at (4, 4) in white, drawn twice a pixel apart (`CWndStatic::OnDraw`, WndControl.cpp:56-120). */
const GROUP_TITLE = { left: 4, top: 4 } as const;

/** 2026-12-07: the tabs: the Vagrant's, the first job's, the second job's; the titles of a job not reached yet. */
const TAB_COUNT = 3;
const UNREACHED: readonly string[] = ['', 'First Job', 'Second Job'];
/** The second job's tab, where the Master and Hero skills stand in a row under the tree. */
const SECOND_TAB = 2;
/** The Master and Hero skills' section (`sectionOf`, V15's fourth). */
const HERO_SECTION = 3;
/**
 * The PC's tab strip under the header (as wide as V15's sections' titles), and the panel under it, "WndEditTile00.tga",
 * that the chosen tab's tree stands in, centred, at least `padX` px in from its sides and `padY` from its top and foot;
 * `foot`: the room under it.
 */
const PC_STRIP = { left: 6, top: 64, width: 232 } as const;
const PC_PANEL = { left: 6, top: 84, width: 232, padX: 6, padY: 10, foot: 6 } as const;
/**
 * The phone's: the header in a column on the left (the points, + and -, the Task bar button, Reset, Finish; `column` its
 * foot), the strip drawn 1.5 times on the right and the panel under it, at least `least` px wide and as wide as the widest
 * tree; `margin` round the right and the foot.
 */
const PHONE = {
  label: { left: 8, top: 8, width: 108, height: 24 },
  points: { left: 120, top: 8, width: 48, height: 24 },
  plus: { left: 46, top: 44 },
  minus: { left: 108, top: 44 },
  stepScale: 1.6,
  taskBar: { left: 8, top: 88, width: 160, height: 30 },
  reset: { left: 36, top: 130 },
  finish: { left: 36, top: 168 },
  wideScale: 1.45,
  column: 168 + 20 * 1.45,
  strip: { left: 184, top: 8, scale: 1.5 },
  panel: { left: 184, top: 38, padX: 16, padY: 14, least: 300 },
  margin: 8,
} as const;
/** The room between a second job's tree and the Master and Hero skills' row under it: a row's, and 8 px more. */
const rowGap = (metrics: TreeMetrics): number => metrics.rowStep - metrics.icon + 8;
/**
 * The arrows' grey, as the Vagrant's picture draws its two (ImgSkillVagrant.tga): a light shaft and head in a darker rim;
 * its sizes at a phone's 40 px icon, scaled with the icons.
 */
const LINK = { rim: '#8c8c8c', fill: '#e8e8e8', rimWidth: 5, fillWidth: 2.5, head: 9, headHalf: 6, tipRim: 1.5 } as const;
const SVG = 'http://www.w3.org/2000/svg';

/** A tab laid out: its tree, the Master and Hero skills' row under it (the second job's tab), their size together. */
interface TabLayout {
  tree: TreeLayout;
  row: TreeLayout | null;
  width: number;
  height: number;
}

/**
 * The three tabs of the skills `ids` laid out (`layoutTree`), each tree as wide as `room` allows: the second job's with the
 * Master skill (WIDC_CUSTOM5) and the Hero skill (WIDC_CUSTOM6) in a row under it, their columns the tree's apart.
 */
function layoutTabs(ids: readonly number[], needs: (id: number) => readonly number[], metrics: TreeMetrics, room: number): TabLayout[] {
  return Array.from({ length: TAB_COUNT }, (_, tab): TabLayout => {
    const tree = layoutTree(ids.filter((id) => sectionOf(id) === tab), needs, metrics, room);
    const legend = tab === SECOND_TAB ? ids.filter((id) => sectionOf(id) === HERO_SECTION) : [];
    if (legend.length === 0) return { tree, row: null, width: tree.width, height: tree.height };
    const master = legend.find(isMasterSkill);
    const row = layoutTree(legend, (id) => (master !== undefined && id !== master ? [master] : []), metrics, tree.step + metrics.icon);
    const height = tree.height === 0 ? row.height : tree.height + rowGap(metrics) + row.height;
    return { tree, row, width: Math.max(tree.width, row.width), height };
  });
}

/**
 * The arrow along `points` (its tip the last), moved by `dx`, `dy`, `LINK`'s sizes times `scale`: its rim in `rims`, its
 * shaft (named `name`, `data-link`) and head in `fills`, so that every rim lies under every shaft.
 */
function drawArrow(doc: Document, name: string, points: ReadonlyArray<readonly [number, number]>, dx: number, dy: number,
  scale: number, rims: Element, fills: Element): void {
  const moved: Array<readonly [number, number]> = [];
  for (const [x, y] of points) {
    const last = moved[moved.length - 1];
    if (last === undefined || last[0] !== x + dx || last[1] !== y + dy) moved.push([x + dx, y + dy]);
  }
  if (moved.length < 2) return;
  // the head: its tip at the last point, as long as the last stretch allows
  const [ex, ey] = moved[moved.length - 1]!, [px, py] = moved[moved.length - 2]!;
  const length = Math.hypot(ex - px, ey - py);
  const ux = (ex - px) / length, uy = (ey - py) / length;
  const head = Math.max(4 * scale, Math.min(LINK.head * scale, length));
  const base = [ex - ux * head, ey - uy * head] as const;
  const text = (list: ReadonlyArray<readonly [number, number]>): string =>
    list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const shaft = text([...moved.slice(0, -1), base]);
  const line = (stroke: string, width: number): Element => {
    const path = doc.createElementNS(SVG, 'polyline');
    path.setAttribute('points', shaft);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', stroke);
    path.setAttribute('stroke-width', (width * scale).toFixed(2));
    path.setAttribute('stroke-linejoin', 'round');
    return path;
  };
  rims.append(line(LINK.rim, LINK.rimWidth));
  const fill = line(LINK.fill, LINK.fillWidth);
  fill.setAttribute('data-link', name);
  const tip = doc.createElementNS(SVG, 'polygon');
  const w = LINK.headHalf * scale;
  tip.setAttribute('points', text([[ex, ey], [base[0] - uy * w, base[1] + ux * w], [base[0] + uy * w, base[1] - ux * w]]));
  tip.setAttribute('fill', LINK.fill);
  tip.setAttribute('stroke', LINK.rim);
  tip.setAttribute('stroke-width', (LINK.tipRim * scale).toFixed(2));
  tip.setAttribute('stroke-linejoin', 'round');
  fills.append(fill, tip);
}

/** The chosen skill's icon, at its own size (`Render( p2DRender, lpWndCtrl->rect.TopLeft() )`, :7869). */
const ICON = 32;
/**
 * The level digits, `Icon/icon_IconSkillLevel.inc`: 40 frames of 28 x 28, `serialize 20 28 28 1 1` and `... 1 29`: frame
 * `level - 1` (19 for the maximum level), 20 on for a level changed and not yet sent (:7824-7832), drawn 2 px up and left
 * of the icon (`rect.TopLeft()-CPoint(2,2)`).
 */
const DIGIT = 28;
const DIGITS = 'icon_IconSkillLevel.tga';
const DIGIT_MAX = 19;
const DIGIT_CHANGED = 20;
const DIGIT_SHIFT = 2;
/** `JOB_VAGRANT` (`Resource/defineJob.h:41`): whose name the first tab bears (`prj.m_aJob[JOB_VAGRANT].szName`, :6771). */
const JOB_VAGRANT = 0;
/** `PutToolTip_Skill`'s colours: the name `#cff2fbe6d`, an unmet requirement `#cffff0000`. */
const TIP_NAME = 0xff2fbe6d;
const TIP_RED = 0xffff0000;
const WHITE = 0xffffffff;
/** `nReqMp`, `nReqFp` of a level that needs none (0xffffffff, read as an int). */
const NONE = -1;

/** Whether an event's target is, or is inside, an element `selector` names. */
const within = (target: EventTarget | null, selector: string): boolean =>
  ((target as Element | null)?.closest?.(selector) ?? null) !== null;

/** A line of a skill's tooltip, in its colour, bold for the name. */
export interface TooltipLine {
  text: string;
  color: number;
  bold?: boolean;
}

/**
 * `CWndMgr::PutToolTip_Skill( dwSkill, dwLevel, ..., bActive )` (`WndManager.cpp:4175-4291`): what `skill` at `level` says,
 * `active` when the window counts it open (`CheckSkill( i )`), `own` being the player (`g_pPlayer`):
 * - the name, bold in `ff2fbe6d`, with "   Lv n" when active;
 * - "MP : n" and "FP : n" for a cost of the level's row (`GetAddSkillProp`, a level 0 read as 1), as `GetReqMp` / `GetReqFp`
 *   give it (less `DST_MP_DEC_RATE` / `DST_FP_DEC_RATE`, which nothing the browser knows of gives);
 * - each prerequisite the player has (`GetSkill( dwReSkill1 )`): `TID_GAME_SKILLDIS` with its name and level, red if the
 *   player's own level of it is short;
 * - `TID_GAME_BASESKILLLEVEL` with the character level it needs, red if the player's is lower, unless the player is a Master
 *   or a Hero (`!IsMaster() && !IsHero()`, `__LEGEND`; 2026-11-30, `own.job`);
 * - the description, unless it is "=";
 * - 2026-12-02: while the skill cools down (`GetReuseDelay`, `cooldownLeftMs` above 0), `TID_TOOLTIP_COOLTIME` with its
 *   minutes and seconds (:4274-4286).
 * None for a level the catalog has no row for (`pAddSkillProp == NULL`, :4192-4196).
 */
export function skillTooltip(
  skill: WebSkill, level: number, active: boolean, own: Pick<OwnState, 'level' | 'skills'> & { job?: number },
  catalog: ReadonlyMap<number, WebSkill>, texts: ReadonlyMap<string, { text: string }>, cooldownLeftMs = 0,
): TooltipLine[] {
  const row = skill.levels[Math.max(level, 1) - 1];
  if (row === undefined) return [];
  const text = (id: string): string => texts.get(id)?.text ?? '';
  const lines: TooltipLine[] = [{ text: active ? `${skill.name}   Lv ${level}` : skill.name, color: TIP_NAME, bold: true }];
  if (row.reqMp !== NONE) lines.push({ text: `MP : ${row.reqMp}`, color: WHITE });
  if (row.reqFp !== NONE) lines.push({ text: `FP : ${row.reqFp}`, color: WHITE });
  for (const required of skill.reqSkills) {
    const owned = own.skills.find((slot) => slot.skill === required.skill);
    const prop = catalog.get(required.skill);
    if (owned === undefined || prop === undefined) continue;
    const line = formatText(text('TID_GAME_SKILLDIS'), [prop.name, required.level]);
    lines.push({ text: line, color: owned.level < required.level ? TIP_RED : WHITE });
  }
  const levelLine = formatText(text('TID_GAME_BASESKILLLEVEL'), [skill.reqLevel]);
  lines.push({ text: levelLine, color: own.level < skill.reqLevel && !isMasterOrHero(own.job ?? 0) ? TIP_RED : WHITE });
  if (skill.description !== '=' && skill.description !== '') lines.push({ text: skill.description, color: WHITE });
  const cooltime = text('TID_TOOLTIP_COOLTIME');
  // `%.2d`: two digits at least (formatText leaves a number's precision out, so they come padded)
  const two = (n: number): string => String(n).padStart(2, '0');
  if (cooldownLeftMs > 0 && cooltime !== '') {
    lines.push({ text: formatText(cooltime, cooltimeArgs(cooldownLeftMs).map(two)), color: WHITE });
  }
  return lines;
}

/** A skill the window shows: its slot of `m_aJobSkill`, its tab, element and place, its icon and digit, what it shows. */
interface ShownSkill {
  skillId: number;
  index: number;
  tab: number;
  at: { left: number; top: number };
  element: HTMLElement;
  icon: HTMLElement;
  digit: HTMLElement;
  shown: string;
}

/**
 * The skill tree window. Its `frame` and its box's (`warning.element`, a modal backdrop) go in the windows' layer;
 * `toggle` opens it at the bottom right of the room above the task bar, or closes it (asking first when points were placed);
 * `update` is given the own numbers each frame and draws them; `onMessage` hears the messages that make Neuz load the skills
 * anew (`InitItem`, which drops the points being placed). Finish's Yes calls `onFinish` with the 45 slots, the player's
 * skill IDs with the placed levels (DOUSESKILLPOINT, `SkillUse.spendSkillPoints`, which also ends a request the server
 * leaves unanswered: the window waits on nothing).
 */
export class SkillWindow {
  readonly frame: WindowFrame;
  readonly warning: ReSkillWarning;
  /** `m_apSkill` and `m_nCurrSkillPoint`, from `InitItem`; null while the window is closed. */
  private plan: SkillPlan | null = null;
  /** `g_nSkillCurSelect` / `m_pFocusItem`: the chosen skill's slot, or null. */
  private focus: number | null = null;
  /** `m_dwMouseSkill`: the skill under the mouse (its slot), whose tooltip shows; or the one a finger tapped. */
  private hovered: number | null = null;
  /** `m_nSkillPoint` as the last `InitItem` found it: SETEXPERIENCE loads the skills anew when it changed (`nSP != nSkillPoint`). */
  private seenPoints = 0;
  private own: OwnState | undefined;
  private readonly doc: Document;
  private readonly skills: ShownSkill[] = [];
  private readonly buttons: Record<ButtonName, HTMLButtonElement>;
  /** 2026-11-12: the phone's Task bar button (`pickChosen`); none on a desktop, which drags. */
  private readonly taskBarButton: HTMLButtonElement | null;
  private readonly points: HTMLElement;
  private readonly chosenIcon: HTMLElement;
  private readonly chosenDigit: HTMLElement;
  private readonly tooltip: HTMLElement;
  private tooltipShown = '';
  private readonly mobile: boolean;
  /** 2026-12-07: the panel the chosen tab's tree stands in, the strip over it, and each tab's arrows. */
  private readonly panel: HTMLElement;
  private panelWidth = 0;
  private strip: HTMLElement;
  private readonly trees: SVGSVGElement[] = [];
  /** The chosen tab, the tabs' titles, and which of them a press opens (a job reached). */
  private tab = 0;
  private titles: string[] = [];
  private reached: boolean[] = [true, false, false];
  /** The job and skill IDs the window is laid out for, and its size as they made it. */
  private laidOut = '';
  private width = 0;
  private height = 0;
  /** A Hero's picture of the Hero skill (`m_strHeroSkilBg`), under it; where that skill stands, if it is shown. */
  private readonly heroPicture: HTMLImageElement;
  private heroAt: { left: number; top: number } | null = null;
  /** The skill icons asked for already (`layoutSkills`). */
  private readonly fetched = new Set<string>();

  constructor(
    private readonly art: UiArt,
    private readonly data: SkillWindowData,
    private readonly onFinish: (skills: SkillSlot[]) => void,
    private readonly hand: SkillHand,
    doc: Document = document,
  ) {
    this.doc = doc;
    this.mobile = doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    // sized by the tabs once the skills are laid out (`layoutSkills`)
    const frame = new WindowFrame(TITLE, art, this.mobile
      ? { width: 504, height: 240, mobileScale: 1, fitWhole: true }
      : { width: WIDTH, height: 170 }, doc);
    frame.element.classList.add('hud-skills');
    // 2026-11-20 (mouse-drag-ui): its place kept for the next time (regInfo.dat, frame.ts `rememberAs`)
    frame.rememberAs = 'APP_SKILL3';
    frame.element.classList.toggle('hud-skills-landscape', this.mobile);
    frame.onClose = () => this.closed();
    this.frame = frame;
    this.warning = new ReSkillWarning(art, data.texts, () => this.sendPlan(), (closeWindow) => {
      if (closeWindow) this.frame.close();
    }, doc);
    // the close button (10000) with points placed asks first (OnChildNotify, :8100-8117): taken before the frame's own
    frame.element.addEventListener('click', (event) => {
      if (!within(event.target, '.hud-window-close') || this.plan?.changed !== true) return;
      event.stopPropagation();
      if (!this.warning.isOpen) this.warning.open(true);
    }, true);
    const body = frame.body;

    // the panel (the frame's skin: the tiles under everything drawn), each tab's arrows over it and under the skills, and
    // the strip, drawn by `showTab`
    this.panel = doc.createElement('div');
    this.panel.className = 'hud-skills-box';
    this.panel.classList.add('hud-skills-panel');
    body.append(this.panel);
    for (let tab = 0; tab < TAB_COUNT; tab++) {
      const tree = doc.createElementNS(SVG, 'svg') as SVGSVGElement;
      tree.setAttribute('class', 'hud-skills-tree');
      tree.setAttribute('data-tab', String(tab));
      tree.setAttribute('aria-hidden', 'true');
      this.trees.push(tree);
      body.append(tree);
    }
    this.strip = doc.createElement('div');
    body.append(this.strip);
    // 2026-11-30: a Hero's picture of the Hero skill, under the skills (they are put before the tooltip, after it)
    this.heroPicture = doc.createElement('img');
    this.heroPicture.className = 'hud-skills-hero-picture';
    this.heroPicture.alt = '';
    this.heroPicture.draggable = false;
    this.heroPicture.hidden = true;
    body.append(this.heroPicture);
    const label = doc.createElement('div');
    label.className = 'hud-skills-box';
    const pointsLabel = this.mobile ? PHONE.label : POINTS_LABEL;
    place(label, pointsLabel);
    label.title = POINTS_LABEL_TIP;
    const columns = Math.trunc(pointsLabel.width / EDIT);
    label.append(editTiles(doc, art, columns, Math.ceil(pointsLabel.height / EDIT), 'WndEditTile200.tga'));
    const labelText = this.groupTitle(doc);
    labelText.textContent = POINTS_LABEL_TEXT;
    label.append(labelText);
    this.points = doc.createElement('div');
    this.points.className = 'hud-skills-points';
    place(this.points, this.mobile ? PHONE.points : POINTS);
    this.points.style.color = cssRgb(POINTS_COLOR);
    body.append(label, this.points);

    // the chosen skill (WIDC_CUSTOM1)
    this.chosenIcon = doc.createElement('div');
    this.chosenIcon.className = 'hud-skills-chosen';
    place(this.chosenIcon, { ...CHOSEN, width: ICON, height: ICON });
    this.chosenDigit = this.digitElement(doc);
    place(this.chosenDigit, { ...CHOSEN, width: DIGIT, height: DIGIT });
    body.append(this.chosenIcon, this.chosenDigit);

    const button = (name: ButtonName, press: () => void): HTMLButtonElement => {
      const { rect, picture, quarter, tip } = BUTTONS[name];
      const element = pictureButton(doc, art, picture, rect, quarter, press);
      element.dataset.button = name;
      element.title = tip;
      element.setAttribute('aria-label', tip);
      body.append(element);
      return element;
    };
    this.buttons = {
      plus: button('plus', () => this.step(1)),
      minus: button('minus', () => this.step(-1)),
      reset: button('reset', () => this.reset()),
      finish: button('finish', () => this.finish()),
    };
    if (this.mobile) {
      // 2026-12-07: the header in the column left of the tabs, the buttons drawn bigger for a finger
      const moved = [
        ['plus', PHONE.plus, PHONE.stepScale], ['minus', PHONE.minus, PHONE.stepScale],
        ['reset', PHONE.reset, PHONE.wideScale], ['finish', PHONE.finish, PHONE.wideScale],
      ] as const;
      for (const [name, at, scale] of moved) {
        const element = this.buttons[name];
        element.style.left = `${at.left}px`;
        element.style.top = `${at.top}px`;
        element.style.transform = `scale(${scale})`;
        element.style.transformOrigin = 'top left';
      }
      this.chosenIcon.hidden = true;
      this.chosenDigit.style.display = 'none';
      // 2026-11-12: the desktop's drag onto the bar, for a finger, as the bag's Task bar button: the chosen skill picked,
      // for the next slot of the bar tapped (a tap on a skill picks it too; the button says so, pressed while it is)
      const taskBar = doc.createElement('button');
      taskBar.type = 'button';
      taskBar.className = 'hud-skills-taskbar';
      taskBar.dataset.button = 'taskbar';
      taskBar.textContent = 'Task bar';
      taskBar.setAttribute('aria-pressed', 'false');
      taskBar.disabled = true;
      place(taskBar, PHONE.taskBar);
      taskBar.addEventListener('click', () => this.pickChosen());
      body.append(taskBar);
      this.taskBarButton = taskBar;
    } else {
      this.taskBarButton = null;
    }

    this.tooltip = doc.createElement('div');
    this.tooltip.className = 'hud-skill-tooltip';
    this.tooltip.setAttribute('role', 'tooltip');
    this.tooltip.hidden = true;
    body.append(this.tooltip);
    // a finger's press elsewhere in the window puts the tooltip away
    body.addEventListener('pointerdown', (event) => {
      if (byFinger(event) && !within(event.target, '.hud-skill')) this.hovered = null;
    });
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** The window's copy of the skills (`m_apSkill`), or null while it is closed. */
  get skillPlan(): SkillPlan | null {
    return this.plan;
  }

  /** The chosen skill's slot (`g_nSkillCurSelect`), or null. */
  get chosen(): number | null {
    return this.focus;
  }

  /** 2026-12-07: the tab shown: 0 the Vagrant's, 1 the first job's, 2 the second job's. */
  get currentTab(): number {
    return this.tab;
  }

  /**
   * 2026-11-10: the chosen skill's ID while the window is open (`GetSkill( GetCurSelect() )->dwSkill`, /skilllevel's,
   * FuncTextCmd.cpp:1365-1384); null when it is closed or none is chosen.
   */
  get chosenSkill(): number | null {
    if (!this.frame.isOpen || this.focus === null || this.plan === null) return null;
    const slot = this.plan.result()[this.focus];
    return slot === undefined || slot.skill === NULL_ID ? null : slot.skill;
  }

  /**
   * K, the applet and the Start menu (`CWndMgr::ObjectExecutor`, `WndManager.cpp:2579-2603`): closed, the window opens at the
   * bottom right of the room above the task bar (`OnInitialUpdate`, :8034-8040), with the own skills (`InitItem`), on the
   * newest job's tab; open, it closes, unless points were placed, when the box asks first and closes it after
   * (`InitItem( TRUE )`); with the box open, nothing.
   */
  toggle(own: OwnState): void {
    if (this.frame.isOpen) {
      if (this.warning.isOpen) return;
      if (this.plan?.changed === true) this.warning.open(true);
      else this.frame.close();
      return;
    }
    this.layoutSkills(own); // its size first: the biggest tab's
    this.showTab(this.newestTab());
    this.openAtHome();
    this.initItem(own);
    this.update(own);
  }

  /**
   * 2026-12-07: shows tab `tab` (a job reached): its skills and arrows, the others' hidden, the strip drawn with it chosen.
   * The skills' copy and the chosen skill stay; a tooltip of the tab left goes.
   */
  showTab(tab: number): void {
    if (tab < 0 || tab >= TAB_COUNT || this.reached[tab] !== true) return;
    this.tab = tab;
    for (const skill of this.skills) skill.element.hidden = skill.tab !== tab;
    this.trees.forEach((tree, i) => { tree.style.display = i === tab ? '' : 'none'; });
    this.heroPicture.hidden = tab !== SECOND_TAB || this.heroAt === null || !this.heroPicture.hasAttribute('src');
    const width = this.mobile ? Math.trunc(this.panelWidth / PHONE.strip.scale / TAB_TILE) * TAB_TILE : PC_STRIP.width;
    const strip = tabStrip(this.doc, this.art, width, this.titles, tab, (chosen) => this.choose(chosen));
    strip.classList.add('hud-skills-tabs');
    const at = this.mobile ? PHONE.strip : PC_STRIP;
    strip.style.left = `${at.left}px`;
    strip.style.top = `${at.top}px`;
    if (this.mobile) {
      strip.style.transform = `scale(${PHONE.strip.scale})`;
      strip.style.transformOrigin = 'top left';
    }
    strip.setAttribute('role', 'tablist');
    strip.querySelectorAll<HTMLButtonElement>('.hud-tab-title').forEach((title, i) => {
      title.setAttribute('role', 'tab');
      title.setAttribute('aria-selected', String(i === tab));
      title.disabled = this.reached[i] !== true;
    });
    this.strip.replaceWith(strip);
    this.strip = strip;
  }

  /** A press on a tab's title: it is shown, and the tooltip of a skill of another tab put away. */
  private choose(tab: number): void {
    this.showTab(tab);
    const hovered = this.skills.find((skill) => skill.index >= 0 && skill.index === this.hovered);
    if (hovered !== undefined && hovered.tab !== this.tab) this.hovered = null;
    if (this.own !== undefined) this.update(this.own);
  }

  /** The newest job's tab: the second job's, the first job's, or the Vagrant's. */
  private newestTab(): number {
    return this.reached.lastIndexOf(true);
  }

  /** Opens (or moves) the window to its first place: the phone's middle, the PC's bottom right, clear of AUTO. */
  private openAtHome(): void {
    this.frame.open(this.mobile ? 'center' : this.bottomRight());
    if (!this.mobile) this.clearAutoButton();
  }

  /**
   * 2026-12-07: Auto Play's AUTO button stands at the screen's bottom right, drawn over the windows (style.css
   * `.hud-auto-button`): the PC window opened under it goes left of it, so that the button hides no skill (as the bag,
   * inventoryWindow.ts `clearAutoButton`).
   */
  private clearAutoButton(): void {
    const layer = this.frame.element.parentElement;
    const button = layer?.querySelector<HTMLElement>(':scope > .hud-auto-button');
    if (!layer || !button || this.doc.defaultView?.getComputedStyle(button).visibility === 'hidden') return;
    const auto = button.getBoundingClientRect(), tree = this.frame.element.getBoundingClientRect();
    if (auto.width === 0 || auto.height === 0) return;
    if (tree.left >= auto.right || tree.right <= auto.left || tree.top >= auto.bottom || tree.bottom <= auto.top) return;
    const at = layer.getBoundingClientRect();
    this.frame.open({ x: Math.max(0, auto.left - at.left - tree.width - 4), y: this.frame.position.y });
  }

  /** The window's top left at the bottom right of its layer (`OnInitialUpdate`, and `Process` when its size changed). */
  private bottomRight(): { x: number; y: number } {
    const layer = this.frame.element.parentElement;
    return { x: (layer?.clientWidth ?? 0) - this.width, y: (layer?.clientHeight ?? 0) - this.height };
  }

  /** The panel placed at `rect` and tiled with "WndEditTile00.tga" to its size. */
  private tilePanel(box: HTMLElement, rect: ControlRect): void {
    place(box, rect);
    box.replaceChildren(editTiles(this.doc, this.art, Math.trunc(rect.width / EDIT), Math.trunc(rect.height / EDIT)));
  }

  /**
   * The messages after which Neuz loads the skills anew in the open window (`InitItem`, dropping the points being placed):
   * DOUSESKILLPOINT (`OnDoUseSkillPoint`, `DPClient.cpp:14740-14747`), INITSKILLPOINT (`OnInitSkillPoint`, :14719-14725) and
   * the own SETEXPERIENCE that changed the skill points (`OnSetExperience`, :3419-3427, `nSP != nSkillPoint`). `own` is the
   * own state after the message. Piece 7 M2: the job change's SET_JOB_SKILL too (:3623-3630), which lays the skills out
   * anew for the job. (A game master's skill level, `OnCmdSetSkillLevel`, :13544-13551, is a message the browser does not
   * read.)
   */
  onMessage(objectId: number, message: WorldMessage, own: OwnState | undefined): void {
    if (!this.frame.isOpen || own === undefined) return;
    switch (message.type) {
      case 'doUseSkillPoint':
      case 'initSkillPoint':
      case 'cmdSetSkillLevel': // 2026-11-10: InitItem again (OnCmdSetSkillLevel, DPClient.cpp:13551-13556)
        break;
      case 'setJobSkill':
        if (objectId !== own.objectId) return;
        break;
      case 'setExperience':
        if (objectId !== own.objectId || own.skillPoint === this.seenPoints) return;
        break;
      default:
        return;
    }
    this.initItem(own);
    this.update(own);
  }

  /** One frame (`Process` then `OnDraw`): the buttons enabled, the skills, the points left, the chosen skill, the tooltip. */
  update(own: OwnState): void {
    this.own = own;
    const plan = this.plan;
    if (plan === null) return;
    this.process(own, plan);
    const levels = plan.result();
    const points = String(plan.points);
    if (this.points.textContent !== points) this.points.textContent = points;
    for (const skill of this.skills) this.drawSkill(skill, plan, levels, own);
    this.drawChosen(levels, own);
    this.drawTooltip(plan, levels, own);
  }

  /** Closes the window and its box. */
  dispose(): void {
    this.warning.dispose();
    this.frame.close();
  }

  /**
   * `InitItem( nJob, g_pPlayer->m_aJobSkill )` (`WndField.cpp:6736-6976`): the copy of the skills and the points (none
   * while the player has none), no skill chosen (`g_nSkillCurSelect = -1`, `__IMPROVE_SYSTEM_VER15`), and each skill the
   * window has a place for found in the copy (the first slot with it).
   */
  private initItem(own: OwnState): void {
    this.plan = new SkillPlan(own.skills, own.skillPoint, this.data.skills, own.level, own.job);
    this.seenPoints = own.skillPoint;
    this.focus = null;
    this.layoutSkills(own);
    for (const skill of this.skills) {
      skill.index = own.skills.findIndex((slot) => slot.skill === skill.skillId);
      skill.shown = '';
    }
    this.own = own;
  }

  /**
   * 2026-12-07: the skills of the player's slots that `GetSkillPoint` has a place for, each once (`skillPlaceOf`), laid out
   * anew when they or the job change (a job change): each tab's tree centred in the panel (`layoutTabs`), its arrows, the
   * tabs' titles, the window sized to the biggest tab (put at the bottom right again, or the phone's spot, when that
   * changed while it was open), and the newest job's tab shown.
   */
  private layoutSkills(own: OwnState): void {
    const ids = own.skills.map((slot) => slot.skill)
      .filter((id, i, all) => skillPlaceOf(id) !== undefined && all.indexOf(id) === i);
    const key = `${own.job}|${ids.join(',')}`;
    if (key === this.laidOut) return;
    this.laidOut = key;
    // InitItem's titles (:6769-6776, :6801-6905): the Vagrant's name; the first job's name; the second job's name
    const line = jobLineOf(own.job);
    const jobs = [JOB_VAGRANT, line.first, line.second];
    this.reached = jobs.map((job) => job !== null);
    this.titles = jobs.map((job, i) => (job === null ? UNREACHED[i]! : this.data.jobs[job]?.title ?? UNREACHED[i]!));

    for (const skill of this.skills.splice(0)) skill.element.remove();
    const metrics = this.mobile ? PHONE_TREE : PC_TREE;
    const needs = (id: number): number[] => this.data.skills.get(id)?.reqSkills.map((need) => need.skill) ?? [];
    const pad = this.mobile ? PHONE.panel : PC_PANEL;
    // the PC's panel is V15's sections' width; the phone's as wide as its widest tree at its least spacing
    const room = this.mobile
      ? Math.max(PHONE.panel.least - 2 * pad.padX, ...layoutTabs(ids, needs, metrics, 0).map((laid) => laid.width))
      : PC_PANEL.width - 2 * pad.padX;
    const tabs = layoutTabs(ids, needs, metrics, room);
    const panel: ControlRect = {
      left: pad.left, top: pad.top,
      width: this.mobile ? Math.ceil((room + 2 * pad.padX) / EDIT) * EDIT : PC_PANEL.width,
      height: Math.ceil((Math.max(...tabs.map((laid) => laid.height)) + 2 * pad.padY) / EDIT) * EDIT,
    };
    this.panelWidth = panel.width;
    this.tilePanel(this.panel, panel);
    const scale = metrics.icon / 40;
    tabs.forEach((laid, tab) => {
      const left = panel.left + Math.round((panel.width - laid.width) / 2);
      const top = panel.top + Math.round((panel.height - laid.height) / 2);
      const parts: Array<{ tree: TreeLayout; left: number; top: number }> = [
        { tree: laid.tree, left: left + Math.round((laid.width - laid.tree.width) / 2), top },
      ];
      if (laid.row !== null) {
        parts.push({ tree: laid.row, left: left + Math.round((laid.width - laid.row.width) / 2), top: top + laid.height - laid.row.height });
      }
      // the arrows in the panel's pixels, under its skills
      const tree = this.trees[tab]!;
      tree.setAttribute('width', String(panel.width));
      tree.setAttribute('height', String(panel.height));
      tree.setAttribute('viewBox', `0 0 ${panel.width} ${panel.height}`);
      tree.style.left = `${panel.left}px`;
      tree.style.top = `${panel.top}px`;
      const rims = this.doc.createElementNS(SVG, 'g'), fills = this.doc.createElementNS(SVG, 'g');
      for (const part of parts) {
        for (const [skillId, at] of part.tree.places) {
          this.skills.push(this.skillElement(skillId, { left: part.left + at.left, top: part.top + at.top }, tab, metrics.icon));
        }
        for (const link of part.tree.links) {
          drawArrow(this.doc, `${link.from}>${link.to}`, link.points, part.left - panel.left, part.top - panel.top, scale, rims, fills);
        }
      }
      tree.replaceChildren(rims, fills);
    });

    // every tab's icons fetched now: a hidden tab's are not, and its first press showed it bare for a moment
    for (const skill of this.skills) {
      const icon = this.data.skills.get(skill.skillId)?.icon;
      const url = icon === null || icon === undefined ? null : this.art.url(icon);
      if (url === null || this.fetched.has(url)) continue;
      this.fetched.add(url);
      this.doc.createElement('img').src = url;
    }

    // a Hero's picture of the Hero skill (the job's), under it
    const hero =this.skills.find((skill) => sectionOf(skill.skillId) === HERO_SECTION && !isMasterSkill(skill.skillId));
    const picture = HERO_PICTURES[own.job];
    this.heroAt = hero === undefined || picture === undefined ? null : hero.at;
    if (this.heroAt === null) this.heroPicture.removeAttribute('src');
    else {
      this.heroPicture.src = this.art.url(themeKey(picture!));
      place(this.heroPicture, { ...this.heroAt, width: metrics.icon, height: metrics.icon });
    }

    // the window as big as the biggest tab
    const bodyWidth = this.mobile ? panel.left + panel.width + PHONE.margin : WIDTH - FRAME.x;
    const bodyHeight = this.mobile
      ? Math.ceil(Math.max(panel.top + panel.height, PHONE.column)) + PHONE.margin
      : panel.top + panel.height + PC_PANEL.foot;
    const width = bodyWidth + FRAME.x, height = bodyHeight + FRAME.y;
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.frame.setSize(width, height);
      if (this.frame.isOpen) this.openAtHome();
    }
    this.showTab(this.newestTab());
  }

  /** A skill's element of tab `tab` at `at`, `size` px square, before the tooltip so that it stays under it. */
  private skillElement(skillId: number, at: { left: number; top: number }, tab: number, size: number): ShownSkill {
    const doc = this.doc;
    const element = doc.createElement('div');
    element.className = 'hud-skill';
    element.setAttribute('role', 'button');
    element.dataset.skill = String(skillId);
    element.dataset.tab = String(tab);
    place(element, { ...at, width: size, height: size });
    const icon = doc.createElement('span');
    icon.className = 'hud-skill-icon';
    const digit = this.digitElement(doc);
    place(digit, { left: -DIGIT_SHIFT, top: -DIGIT_SHIFT, width: DIGIT, height: DIGIT });
    element.append(icon, digit);
    const shown: ShownSkill = { skillId, index: -1, tab, at, element, icon, digit, shown: '' };
    this.listen(shown);
    this.frame.body.insertBefore(element, this.tooltip);
    return shown;
  }

  /** `Destroy`: the copy, the chosen skill and the skill a finger picked go; the box with them. */
  private closed(): void {
    this.plan = null;
    this.focus = null;
    this.hovered = null;
    this.hand.dropPick();
    this.tooltip.hidden = true;
    this.tooltipShown = '';
    if (this.warning.isOpen) this.warning.close();
  }

  /**
   * `Process` (:7529-7566): every button off, then with a skill chosen and points to spend (the player's `m_nSkillPoint`),
   * and the player having that skill: + while the chosen skill is below its maximum level and its cost is left (and it is
   * still open: `SkillPlan.plus` refuses one whose prerequisite was lowered, which Neuz would raise, the server not
   * checking), - while its level is above the player's, Reset and Finish while the points left differ from the player's.
   * On a master's or hero's skill (`dwItemKind1` JTYPE_MASTER or JTYPE_HERO) all four stay off (`__CSC_VER9_1`,
   * :7516-7525): those are learnt from an NPC, and the World refuses them in a plan (TID_RESKILLPOINT_ERROR, 2026-11-17).
   */
  private process(own: OwnState, plan: SkillPlan): void {
    let plus = false;
    let minus = false;
    let changed = false;
    const index = this.focus;
    if (index !== null && own.skillPoint > 0) {
      const slot = plan.result()[index];
      const skill = slot === undefined ? undefined : this.data.skills.get(slot.skill);
      const mine = slot === undefined ? undefined : own.skills.find((s) => s.skill === slot.skill);
      if (slot !== undefined && skill !== undefined && mine !== undefined
        && skill.jobType !== JTYPE_MASTER && skill.jobType !== JTYPE_HERO) {
        plus = slot.level < skill.maxLevel && skillPointCost(skill) <= plan.points && plan.active(index);
        minus = slot.level !== mine.level;
        changed = plan.changed;
      }
    }
    this.buttons.plus.disabled = !plus;
    this.buttons.minus.disabled = !minus;
    this.buttons.reset.disabled = !changed;
    this.buttons.finish.disabled = !changed;
    const taskBar = this.taskBarButton;
    if (taskBar !== null) {
      // the skills a drag may carry (an open one, `listen`), the chosen one; pressed while it is the one picked
      const off = index === null || !plan.active(index);
      const pressed = String(!off && this.hand.pickedSkill === index);
      if (taskBar.disabled !== off) taskBar.disabled = off;
      if (taskBar.getAttribute('aria-pressed') !== pressed) taskBar.setAttribute('aria-pressed', pressed);
    }
  }

  /**
   * 2026-11-12: the phone's Task bar button: the chosen skill picked for the bar, and the window closed, which covers the
   * quick slots by Attack (the pick kept: the next slot tapped, of the bar or a quick slot, takes it).
   */
  private pickChosen(): void {
    const { plan, focus } = this;
    if (plan === null || focus === null || !plan.active(focus)) return;
    if (plan.changed) return; // points placed and not sent: the window stays, as its close asks first
    this.frame.close();
    this.hand.pickSkill(focus, this.frame.element);
  }

  /**
   * + and - (`OnChildNotify`, :8057-8082): on the chosen skill, while the player has points to spend. Like Reset and
   * Finish, a press on them is no placing of a skill a finger picked: it is let go, so that a slot tapped next is used.
   */
  private step(step: 1 | -1): void {
    this.hand.dropPick();
    const { plan, focus, own } = this;
    if (plan === null || focus === null || own === undefined || own.skillPoint <= 0) return;
    if (step === 1) plan.plus(focus);
    else plan.minus(focus);
    this.update(own);
  }

  /** Reset (:8083-8089): the own skills anew when points were placed (`InitItem`), and no skill chosen either way. */
  private reset(): void {
    this.hand.dropPick();
    const { plan, focus, own } = this;
    if (plan === null || focus === null || own === undefined || own.skillPoint <= 0) return;
    if (plan.changed) this.initItem(own);
    this.focus = null;
    this.update(own);
  }

  /** Finish (:8090-8098): with points placed, the box (`CWndReSkillWarning`) asks; its Yes sends them. */
  private finish(): void {
    this.hand.dropPick();
    const { plan, focus, own } = this;
    if (plan === null || focus === null || own === undefined || own.skillPoint <= 0 || !plan.changed) return;
    if (!this.warning.isOpen) this.warning.open(false);
  }

  /** The box's Yes (`CWndReSkillWarning::OnChildNotify`, :13728-13741): `SendDoUseSkillPoint( pSkillTree->GetSkill() )`. */
  private sendPlan(): void {
    if (this.plan !== null) this.onFinish(this.plan.result());
  }

  /**
   * A skill's presses: the button down on an open one chooses it (`OnLButtonDown`, :8263-8309), and with the mouse may drag
   * it to the task bar (`OnMouseMove`); a finger's tap picks it for the next slot of the bar tapped, and shows its tooltip;
   * a double click puts it in the action slot (`OnLButtonDblClk`: when `CMover::CheckSkill` lets it, on the player's own
   * levels); the mouse over it shows its tooltip (`OnMouseWndSurface`).
   */
  private listen(skill: ShownSkill): void {
    const { element } = skill;
    let finger = false;
    element.addEventListener('pointerdown', (event) => {
      finger = byFinger(event);
      if (event.button !== 0 || this.plan === null || skill.index < 0) return;
      if (finger) this.hovered = skill.index;
      if (this.plan.active(skill.index)) {
        this.focus = skill.index;
        if (!finger) this.hand.carrySkill(skill.index, event);
      }
      if (this.own !== undefined) this.update(this.own);
    });
    element.addEventListener('click', () => {
      if (!finger || this.plan === null || skill.index < 0 || !this.plan.active(skill.index)) return;
      this.hand.pickSkill(skill.index, this.frame.element);
      if (this.own !== undefined) this.update(this.own);
    });
    element.addEventListener('dblclick', () => {
      const { plan, own } = this;
      if (finger || plan === null || own === undefined || skill.index < 0 || !plan.active(skill.index)) return;
      this.focus = skill.index;
      const prop = this.data.skills.get(skill.skillId);
      const level = (id: number): number | undefined => own.skills.find((slot) => slot.skill === id)?.level;
      if (prop !== undefined && checkSkill(prop, own.level, level, own.job)) this.hand.queueSkill(skill.index);
      this.update(own);
    });
    element.addEventListener('pointerenter', (event) => {
      if (byFinger(event) || skill.index < 0) return;
      this.hovered = skill.index;
      if (this.own !== undefined) this.update(this.own);
    });
    element.addEventListener('pointerleave', (event) => {
      if (byFinger(event) || this.hovered !== skill.index) return;
      this.hovered = null;
      if (this.own !== undefined) this.update(this.own);
    });
  }

  /**
   * A skill as `OnDraw` draws it (:7812-7845): open and of a level, its icon and its level digit. 2026-12-07: every placed
   * skill's icon is drawn, on a PC as on a phone (V15 drew a closed one on its job panel's picture, which is gone), dimmed
   * while it is closed or at level 0. Picked by a finger, it is marked; on a phone the chosen skill (the one + and -
   * change: the chosen box is hidden there) keeps a mark.
   */
  private drawSkill(skill: ShownSkill, plan: SkillPlan, levels: readonly SkillSlot[], own: OwnState): void {
    const slot = skill.index < 0 ? undefined : levels[skill.index];
    const prop = slot === undefined || slot.skill === NULL_ID ? undefined : this.data.skills.get(slot.skill);
    const active = slot !== undefined && plan.active(skill.index);
    const level = slot?.level ?? 0;
    const showIcon = prop !== undefined;
    const dim = prop !== undefined && (!active || level === 0);
    const chosen = skill.index >= 0 && this.focus === skill.index;
    const digit = prop !== undefined && active && level > 0 ? digitFrame(level, prop, own, slot!) : -1;
    const picked = skill.index >= 0 && this.hand.pickedSkill === skill.index;
    const shown = `${showIcon ? prop!.icon ?? '' : ''}|${digit}|${picked}|${active}|${prop?.name ?? ''}|${dim}|${chosen}`;
    if (skill.shown === shown) return;
    skill.shown = shown;
    skill.icon.style.backgroundImage = showIcon && prop!.icon !== null ? `url(${JSON.stringify(this.art.url(prop!.icon))})` : '';
    this.showDigit(skill.digit, digit);
    skill.element.toggleAttribute('data-picked', picked);
    skill.element.toggleAttribute('data-dim', dim);
    skill.element.toggleAttribute('data-chosen', chosen);
    skill.element.toggleAttribute('data-active', active);
    skill.element.dataset.level = String(level);
    if (prop === undefined) skill.element.removeAttribute('aria-label');
    else skill.element.setAttribute('aria-label', prop.name);
  }

  /** The chosen skill in WIDC_CUSTOM1 (:7859-7881): its icon, and its level digit when it has a level. */
  private drawChosen(levels: readonly SkillSlot[], own: OwnState): void {
    const slot = this.focus === null ? undefined : levels[this.focus];
    const prop = slot === undefined ? undefined : this.data.skills.get(slot.skill);
    const icon = prop?.icon ?? null;
    const image = icon === null ? '' : `url(${JSON.stringify(this.art.url(icon))})`;
    if (this.chosenIcon.style.backgroundImage !== image) this.chosenIcon.style.backgroundImage = image;
    this.showDigit(this.chosenDigit, prop !== undefined && slot!.level > 0 ? digitFrame(slot!.level, prop, own, slot!) : -1);
  }

  /** The tooltip of the skill under the mouse (or tapped), under its icon (`OnMouseWndSurface`, `PutToolTip_Skill`). */
  private drawTooltip(plan: SkillPlan, levels: readonly SkillSlot[], own: OwnState): void {
    const skill = this.skills.find((s) => s.index >= 0 && s.index === this.hovered && s.tab === this.tab);
    const slot = skill === undefined ? undefined : levels[skill.index];
    const prop = slot === undefined ? undefined : this.data.skills.get(slot.skill);
    const lines = prop === undefined
      ? []
      : skillTooltip(prop, slot!.level, plan.active(skill!.index), own, this.data.skills, this.data.texts,
        this.data.cooldownLeft?.(slot!.skill) ?? 0);
    const shown = lines.length === 0 ? '' : `${skill!.skillId}|${lines.map((l) => `${l.text}#${l.color}`).join('\n')}`;
    if (shown === this.tooltipShown) return;
    this.tooltipShown = shown;
    this.tooltip.hidden = lines.length === 0;
    this.tooltip.replaceChildren(...lines.map((line) => {
      const element = this.doc.createElement('div');
      element.textContent = line.text;
      element.style.color = cssRgb(line.color);
      if (line.bold === true) element.style.fontWeight = 'bold';
      return element;
    }));
    if (skill !== undefined) {
      // measured at the left edge, where it has the client area's whole width, then moved under the skill as far as it
      // still ends inside the window (a window that scrolls would cut it); 2026-11-30: above the skill when it would end
      // below the window's client area and has the room there (the skills at the panel's foot)
      const at = skill.at;
      this.tooltip.style.left = '0px';
      const below = at.top + (this.mobile ? PHONE_TREE.icon : PC_TREE.icon) + 4;
      const height = this.tooltip.offsetHeight;
      const room = parseFloat(this.frame.body.style.height) || 0;
      const above = at.top - 4 - height;
      this.tooltip.style.top = `${height > 0 && room > 0 && below + height > room && above >= 0 ? above : below}px`;
      const across = parseFloat(this.frame.body.style.width) || 0;
      this.tooltip.style.left = `${Math.max(0, Math.min(at.left, across - this.tooltip.offsetWidth))}px`;
    }
  }

  /** A level digit (`m_textPackNum`), its frame or none (-1). */
  private showDigit(element: HTMLElement, frame: number): void {
    const value = frame < 0 ? '' : `${-(1 + (frame % 20) * DIGIT)}px ${-(1 + Math.trunc(frame / 20) * DIGIT)}px`;
    if (element.style.backgroundPosition === value && (frame < 0) === element.hidden) return;
    element.hidden = frame < 0;
    element.style.backgroundPosition = value;
    element.dataset.frame = String(frame);
  }

  private digitElement(doc: Document): HTMLElement {
    const element = doc.createElement('span');
    element.className = 'hud-skill-digit';
    element.style.backgroundImage = `url(${JSON.stringify(this.art.url(themeKey(DIGITS)))})`;
    element.hidden = true;
    return element;
  }

  private groupTitle(doc: Document): HTMLElement {
    const element = doc.createElement('span');
    element.className = 'hud-skills-group-title';
    element.style.left = `${GROUP_TITLE.left}px`;
    element.style.top = `${GROUP_TITLE.top}px`;
    return element;
  }
}

/**
 * The digit frame of a skill at `level` (`OnDraw`, :7824-7832): `level - 1`, or 19 at its maximum; 20 on when the level is
 * not the player's own (`g_pPlayer->GetSkill( pSkill->dwSkill )`, the first slot with it).
 */
function digitFrame(level: number, skill: WebSkill, own: Pick<OwnState, 'skills'>, slot: SkillSlot): number {
  const mine = own.skills.find((s) => s.skill === slot.skill);
  const changed = mine !== undefined && mine.level !== level ? DIGIT_CHANGED : 0;
  return (level < skill.maxLevel ? level - 1 : DIGIT_MAX) + changed;
}

// ---- CWndReSkillWarning (APP_QUEITMWARNING) ---------------------------------------------------------------------------

/** `APP_QUEITMWARNING "WndTile00.tga" 1 320 160` and its title, IDS_RESDATA_INC_002922 (resData.txt.txt:2923). */
const WARNING_WIDTH = 320;
const WARNING_HEIGHT = 160;
const WARNING_TITLE = 'Warning';
/**
 * Its controls (resdata.inc:23229-23270): the text WIDC_CONTEXT "WndEditTile00.tga" (72, 8, 300, 88), WIDC_BTN_YES
 * "ButtYes.tga" (72, 96, 144, 116), WIDC_BTN_NO "ButtNo.tga" (164, 96, 236, 116), and its picture, the static WIDC_WARNING
 * "WndQueItmwarning.tga" (8, 18, 72, 82), not tiled, which `CWndBase::AdditionalSkinTexture` paints whole
 * (`WndBase.cpp:2529-2545`) at its own 64 x 64.
 */
const WARNING_TEXT: ControlRect = { left: 72, top: 8, width: 228, height: 80 };
const WARNING_YES: ControlRect = { left: 72, top: 96, width: 72, height: 20 };
const WARNING_NO: ControlRect = { left: 164, top: 96, width: 72, height: 20 };
const WARNING_PICTURE: ControlRect = { left: 8, top: 18, width: 64, height: 64 };
/** ButtYes.tga and ButtNo.tga: 288 x 20, four states of 72 px. */
const YES_NO_QUARTER = 72;
/** A control's client area inside its frame (`CWndBase::SetWndRect`, `WndBase.cpp:1846-1853`): 4 4 8 10 in. */
const INSET = { left: 4, top: 4, right: 8, bottom: 10 } as const;

/**
 * The box that asks before the skill points are spent (`CWndReSkillWarning`, `WndField.cpp:13667-13749`): WBS_MODAL
 * (`Initialize`, :13710-13713), its text `TID_GAME_SKILLLEVEL_CHANGE` (:13693-13708), at the middle of the screen
 * (`MoveParentCenter`). Yes calls `onYes` (DOUSESKILLPOINT) and closes it; No and its close button close it. Closing, it
 * calls `onClosed( closeWindow )`: opened by the window's close button or its toggle (`InitItem( TRUE )`), the skill window
 * goes with it, either way (`OnDestroy`, :13678-13689). (Enter is not copied: `EN_RETURN` comes from its text control,
 * which is disabled, :13700.)
 */
export class ReSkillWarning {
  readonly frame: WindowFrame;
  readonly modal: ModalBackdrop;
  private closeWindow = false;

  constructor(
    art: UiArt, texts: ReadonlyMap<string, { text: string }>, onYes: () => void, onClosed: (closeWindow: boolean) => void,
    doc: Document = document,
  ) {
    const text = (id: string): string => texts.get(id)?.text ?? '';
    // its own size on a phone too, as the stat points' box (2026-11-04 audit)
    const frame = new WindowFrame(WARNING_TITLE, art, { width: WARNING_WIDTH, height: WARNING_HEIGHT, mobileScale: 1, fitWhole: true }, doc);
    frame.element.classList.add('hud-confirm');
    frame.onClose = () => {
      this.modal.hide();
      const closeWindow = this.closeWindow;
      this.closeWindow = false;
      onClosed(closeWindow);
    };
    const picture = doc.createElement('div');
    picture.className = 'hud-skills-picture';
    place(picture, WARNING_PICTURE);
    picture.style.backgroundImage = themeUrl(art, 'WndQueItmwarning.tga');
    const box = doc.createElement('div');
    box.className = 'hud-confirm-box';
    place(box, WARNING_TEXT);
    box.append(editTiles(doc, art, Math.trunc(WARNING_TEXT.width / EDIT), Math.trunc(WARNING_TEXT.height / EDIT)));
    const message = doc.createElement('div');
    message.className = 'hud-confirm-text';
    message.textContent = text('TID_GAME_SKILLLEVEL_CHANGE');
    place(message, {
      left: INSET.left, top: INSET.top,
      width: WARNING_TEXT.width - INSET.left - INSET.right, height: WARNING_TEXT.height - INSET.top - INSET.bottom,
    });
    box.append(message);
    const button = (name: string, picture: string, rect: ControlRect, label: string, press: () => void) => {
      const element = pictureButton(doc, art, picture, rect, YES_NO_QUARTER, press);
      element.dataset.button = name;
      element.setAttribute('aria-label', text(label));
      return element;
    };
    const yes = button('yes', 'ButtYes.tga', WARNING_YES, 'TID_GAME_YES', () => {
      if (!this.isOpen) return;
      onYes();
      this.close();
    });
    const no = button('no', 'ButtNo.tga', WARNING_NO, 'TID_GAME_NO', () => this.close());
    frame.body.append(picture, box, yes, no);
    this.frame = frame;
    this.modal = new ModalBackdrop(frame, doc);
  }

  /** The modal backdrop with the box in it: what goes in the windows' layer. */
  get element(): HTMLElement {
    return this.modal.element;
  }

  get isOpen(): boolean {
    return this.frame.isOpen;
  }

  /** Shows it at the middle of its layer; `closeWindow`: the skill window closes with it (`InitItem( TRUE )`). */
  open(closeWindow: boolean): void {
    this.closeWindow = closeWindow;
    this.modal.show();
    // the frame's own centring, which counts its scale on a phone (2026-11-04 audit: it was 45-50 px off there)
    this.frame.open('center');
  }

  close(): void {
    this.frame.close();
  }

  dispose(): void {
    this.closeWindow = false;
    this.frame.close();
    this.element.remove();
  }
}
