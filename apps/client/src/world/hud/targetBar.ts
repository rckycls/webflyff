// The target bar (spec §3.9, [combat §6], [stats §5.2]): the name, level and HP of the mover the player targets, top
// centre, as `CWndWorld::RenderSelectObj` draws it.
//
//   CWndWorld::RenderSelectObj  Source/_Interface/WndWorld.cpp:2716-2931
//     :2720-2723  the mover drawn is m_pRenderTargetObj when there is one, else the focus (its caller, :1058)
//     :2729       only a valid mover that is not peaceful, or a player
//     :2741-2753  a game master's target is not shown, unless the player is a game master too
//     :2768-2784  a 200 px gauge at ( ( width - 200 ) / 2, 30 ): the empty one in ARGB( 200, 255, 255, 255 ), then
//                 ARGB( 128, 255, 15, 15 ) over (int)( (__int64)200 * HP / MaxHP ) of it, both GauEmptyNormal.bmp
//     :2790-2847  "%s <Lvl %d>" (a player's level as ?? 20 levels up, -H or -M for a hero or a master; a monster with
//                 dwHideLevel 1 its name alone)
//     :2848-2872  at ( x + 50, 30 - 18 ), a player's centred by 3 px a character under 16, COLOR_PLAYER or COLOR_MONSTER
//                 (Mover.h:34,38), an aggressive monster (m_bActiveAttack) red
//     :2874-2903  a monster's level arrow at ( x + 30, 30 - 20 ): LvUp2 above 5, LvUp above 0, LvDn2 below -5, LvDn below -1
//     :2905-2917  a monster's element (eElementType, 0 for none): Icon_MonElemantkind.inc frame eElementType - 1 at
//                 ( x, 30 - 25 ), 1.5 times its 16 px
//     :2913-2927  to a game master, "Health: %d/%d" (TID_GAME_SELECT_OBJECT_INFORMATION_MONSTER) at ( x, 30 + 12 )
//
// Ruling R21, a deliberate departure from Neuz: the HP numbers are shown to every viewer, as "value / max" (spec §3.9,
// the owner's decision), where :2913-2927 put the game master's line. The game master rules of the level (<Lvl ??>) and
// of a game master's target stay Neuz's.

import type { WebMover } from '@flyffweb/formats';
import { isGameMaster } from '../authorization';
import type { Texts } from '../gameData';
import { Belli } from '../sim/constants';
import type { Mover } from '../WorldState';
import { cssRgb, themeUrl } from './art';
import type { UiArt } from './art';
import { Gauge } from './gauge';

/** The gauge's width (`nWidthClient = 200`) and where it stands from the top (`rect.top = 30`). */
const GAUGE_WIDTH = 200;
const GAUGE_TOP = 30;
const EMPTY_COLOR = 0xc8ffffff; // D3DCOLOR_ARGB( 200, 255, 255, 255 )
const FILL_COLOR = 0x80ff0f0f; // D3DCOLOR_ARGB( 128, 255, 15, 15 )
/** `COLOR_PLAYER`, `COLOR_MONSTER` (`_Common/Mover.h:34,38`) and the aggressive monster's red (`:2868`). */
const COLOR_PLAYER = 0xffffffff;
const COLOR_MONSTER = 0xffffffa0;
const COLOR_AGGRESSIVE = 0xffff0000;
/** `JOB_KNIGHT_MASTER` to `JOB_ELEMENTOR_MASTER`, `JOB_KNIGHT_HERO` to `JOB_ELEMENTOR_HERO` (`Resource/defineJob.h:66-84`). */
const MASTER_JOBS = { from: 16, to: 23 } as const;
const HERO_JOBS = { from: 24, to: 31 } as const;
/**
 * The element strip (`Icon/Icon_MonElemantkind.inc`: five 16 px frames, fire, water, electricity, wind, earth) and its
 * place: `m_texAttrIcon.Render( p2DRender, point, eElementType - 1, 255, 1.5f, 1.5f )` with `point.y -= 25` (:2913-2916).
 * Owner 2026-12-08: "Remove elements onside of the names ... Only show on their name on top when they are clicked".
 */
export const TARGET_ELEMENT_ICONS = 'ui/icon_monelemantkind.png';
const ELEMENT_FRAMES = 5;
const ELEMENT_SCALE = 1.5;
export const TARGET_ELEMENT_PX = 16 * ELEMENT_SCALE;
/**
 * 2026-12-09 (owner, "Element icon on monsters names are distorted"): the picture is 128 x 16, the five frames and 48 px
 * of nothing after them (Icon_MonElemantkind.dds). Sized as five frames (120 px) it was squeezed to 15 px a frame, so the
 * 24 px box showed a narrow icon and 9 px of the next one. At 1.5 times the whole picture, a frame is the box.
 */
const ELEMENT_STRIP_WIDTH = 128;
export const TARGET_ELEMENT_STRIP_SIZE = `${ELEMENT_STRIP_WIDTH * ELEMENT_SCALE}px ${TARGET_ELEMENT_PX}px`;
const ELEMENT_TOP = GAUGE_TOP - 25;

/** The strip frame of a monster's `eElementType` (1 fire to 5 earth), or null for none or a value out of range. */
export function targetElementFrame(target: Mover, moverProps: ReadonlyMap<number, Pick<WebMover, 'element'>>): number | null {
  if (target.added.isPlayer) return null;
  const element = moverProps.get(target.added.index)?.element ?? 0;
  return Number.isInteger(element) && element >= 1 && element <= ELEMENT_FRAMES ? element - 1 : null;
}

/** The arrow of a level difference (`monster - player`), or none for -1 to 0. */
export function levelArrow(difference: number): 'LvUp2' | 'LvUp' | 'LvDn' | 'LvDn2' | null {
  if (difference > 0) return difference > 5 ? 'LvUp2' : 'LvUp';
  if (difference < -1) return difference < -5 ? 'LvDn2' : 'LvDn';
  return null;
}

/** What `RenderSelectObj` writes over the bar for `target`, the player being of `ownLevel` (`:2790-2847`). */
export function targetText(
  target: Mover, ownLevel: number, moverProps: ReadonlyMap<number, Pick<WebMover, 'hideLevel'>>, gameMaster: boolean,
): string {
  const { name, level } = target;
  if (target.added.isPlayer) {
    if (!gameMaster && ownLevel + 20 <= level) return `${name} <Lvl ??>`;
    const job = target.added.player?.job ?? 0;
    if (job >= HERO_JOBS.from && job <= HERO_JOBS.to) return `${name} <Lvl ${level}-H>`;
    if (job >= MASTER_JOBS.from && job <= MASTER_JOBS.to) return `${name} <Lvl ${level}-M>`;
    return `${name} <Lvl ${level}>`;
  }
  if (moverProps.get(target.added.index)?.hideLevel === 1) return name;
  return `${name} <Lvl ${level}>`;
}

/**
 * The gauge's width for `hp` of `max`: `(int)( (__int64)200 * HP / MaxHP )` (:2768), none with no maximum, and at most the
 * bar. Neuz needs no limit (its client clamps HP to the maximum it computes with the mover's items and buffs), but the
 * browser's maximum of another player leaves those out (`WorldState`), so the HP an ADD_OBJ gives can pass it, and the fill
 * would run past the white bar.
 */
export function targetFillWidth(hp: number, max: number | null): number {
  if (max === null || max <= 0) return 0;
  return Math.min(GAUGE_WIDTH, Math.trunc((GAUGE_WIDTH * hp) / max));
}

/**
 * The HP line under the gauge (ruling R21): "value / max" as the status window writes it, the HP as it came and the
 * maximum as the browser has it, for every viewer; none for a mover with no maximum. Another player's maximum is near,
 * not exact: it leaves out the player's items and buffs, so the HP can read above it ("350 / 230").
 */
export function targetHpText(hp: number, max: number | null): string {
  return max === null ? '' : `${hp} / ${max}`;
}

/**
 * 2026-11-11, layered boss HP (a server addition): "x3" beside the gauge for a monster of more than one bar, the bars
 * left with the current one ("x1": the last bar), as the rebuilt Neuz draws it (`RenderSelectObj`, `x%d` at
 * `( x + 200 + 6, 30 - 2 )`); none for any other mover.
 */
/** 2026-11-20 (owner): the last bar's white, a little more opaque than `EMPTY_COLOR`, and the grey behind it. */
const LAST_SHADE_ALPHA = 230;
const BEHIND_LAST = 0xc8404040; // ARGB( 200, 64, 64, 64 )

/** `left` kept in 1..`max` (a bad count from the server never makes a bad colour). */
function barsIn(left: number, max: number): number {
  return Number.isFinite(left) ? Math.min(max, Math.max(1, Math.trunc(left))) : max;
}

/**
 * 2026-11-20 (owner): layered boss HP, the colour of the bar `left` of `max`: Neuz's fill (`FILL_COLOR`) on the first, a
 * shade lighter on each next, white on the last; green and blue from 15 to 255 and alpha from 128 to 230, evenly. One bar
 * (a normal monster) keeps the fill.
 */
export function barShade(left: number, max: number): number {
  if (!(max > 1)) return FILL_COLOR;
  const t = (max - barsIn(left, max)) / (max - 1);
  const light = Math.round(15 + 240 * t);
  const alpha = Math.round(128 + (LAST_SHADE_ALPHA - 128) * t);
  return ((alpha << 24) | (0xff << 16) | (light << 8) | light) >>> 0;
}

/** What shows behind the bar `left` of `max`: the next bar's shade, dark grey behind the last; nothing for one bar. */
export function behindShade(left: number, max: number): number | null {
  if (!(max > 1)) return null;
  const bars = barsIn(left, max);
  return bars > 1 ? barShade(bars - 1, max) : BEHIND_LAST;
}

export function targetBarsText(target: Pick<Mover, 'hpBars'>): string {
  return target.hpBars === undefined ? '' : `x${target.hpBars.left}`;
}

/**
 * The target bar. `update` is given, each frame, the mover `RenderSelectObj` would draw (`m_pRenderTargetObj`, else the
 * focus; null for none), the player's level and whether the player is a game master. The gauge needs the mover's maximum
 * HP: one with none (no catalog row) gets the empty gauge alone. Another player's maximum leaves out its items and buffs
 * (`WorldState`), so its gauge is near, not exact, and kept inside its bar.
 */
export class TargetBar {
  readonly element: HTMLElement;
  private readonly name: HTMLElement;
  private readonly arrow: HTMLElement;
  private readonly fill: Gauge;
  private readonly next: Gauge;
  private readonly info: HTMLElement;
  private readonly bars: HTMLElement;
  /** Owner 2026-12-08: the clicked monster's element icon, top left over the gauge (none for no element or a player). */
  private readonly elementIcon: HTMLElement;

  constructor(
    private readonly art: UiArt,
    private readonly moverProps: ReadonlyMap<number, Pick<WebMover, 'hideLevel' | 'level' | 'element'>>,
    doc: Document = document,
  ) {
    const element = doc.createElement('div');
    element.className = 'hud-target';
    element.hidden = true;
    element.style.width = `${GAUGE_WIDTH}px`;

    const empty = new Gauge(art, 'GauEmptyNormal.bmp', EMPTY_COLOR, 'target-empty', doc);
    empty.set(GAUGE_WIDTH);
    empty.element.style.top = `${GAUGE_TOP}px`;
    // 2026-11-20: layered boss HP, the next bar's shade at full width between the empty gauge and the fill
    this.next = new Gauge(art, 'GauEmptyNormal.bmp', BEHIND_LAST, 'target-next', doc);
    this.next.element.style.top = `${GAUGE_TOP}px`;
    this.fill = new Gauge(art, 'GauEmptyNormal.bmp', FILL_COLOR, 'target', doc);
    this.fill.element.style.top = `${GAUGE_TOP}px`;

    this.name = doc.createElement('div');
    this.name.className = 'hud-target-name';
    this.name.style.top = `${GAUGE_TOP - 18}px`;

    this.arrow = doc.createElement('div');
    this.arrow.className = 'hud-target-arrow';
    this.arrow.hidden = true;
    this.arrow.style.left = '30px';
    this.arrow.style.top = `${GAUGE_TOP - 20}px`;

    this.info = doc.createElement('div');
    this.info.className = 'hud-target-info';
    this.info.style.top = `${GAUGE_TOP + 12}px`;

    // layered boss HP: "xN" right of the gauge, its middle on the gauge's
    this.bars = doc.createElement('div');
    this.bars.className = 'hud-target-bars';
    this.bars.hidden = true;
    this.bars.style.left = `${GAUGE_WIDTH + 6}px`;
    this.bars.style.top = `${GAUGE_TOP - 2}px`;

    // the element icon at ( x, 30 - 25 ), 24 px (:2913-2916); the strip scaled with it, one frame showing
    this.elementIcon = doc.createElement('div');
    this.elementIcon.className = 'hud-target-element';
    this.elementIcon.hidden = true;
    this.elementIcon.style.left = '0px';
    this.elementIcon.style.top = `${ELEMENT_TOP}px`;
    this.elementIcon.style.width = `${TARGET_ELEMENT_PX}px`;
    this.elementIcon.style.height = `${TARGET_ELEMENT_PX}px`;
    this.elementIcon.style.backgroundSize = TARGET_ELEMENT_STRIP_SIZE;

    element.append(empty.element, this.next.element, this.fill.element, this.arrow, this.elementIcon, this.name, this.info,
      this.bars);
    this.element = element;
  }

  /**
   * Draws `target` for a player of `ownLevel` (`gameMaster`: `g_pPlayer->IsAuthHigher( AUTH_GAMEMASTER )`), or hides the
   * bar: no target, a peaceful mover that is not a player, or a game master's target for a player who is not one.
   * `texts` stays in the brief's interface; no text of the catalog is drawn since R21 replaced the game master's line.
   */
  update(target: Mover | null, ownLevel: number, texts: Texts, gameMaster = false): void {
    void texts;
    const shown = target !== null && (target.added.isPlayer || target.added.belligerence !== Belli.PEACEFUL) &&
      (gameMaster || !isGameMaster(target.added.player?.authorization ?? 0));
    if (this.element.hidden === shown) this.element.hidden = !shown;
    if (!shown) return;

    const max = target.maxHp;
    // layered boss HP: this bar's shade, the next one's behind it (none for one bar)
    const layered = target.hpBars;
    this.fill.setColor(layered === undefined ? FILL_COLOR : barShade(layered.left, layered.max));
    const behind = layered === undefined ? null : behindShade(layered.left, layered.max);
    if (behind !== null) this.next.setColor(behind);
    this.next.set(behind === null ? 0 : GAUGE_WIDTH);
    this.fill.set(targetFillWidth(target.hp, max));

    const text = targetText(target, ownLevel, this.moverProps, gameMaster);
    if (this.name.textContent !== text) this.name.textContent = text;
    const player = target.added.isPlayer;
    // ( 16 - strlen ) * 3 for a player's text of 16 characters at most (`__CSC_VER11_1`, :2852-2857)
    const left = 50 + (player && text.length <= 16 ? (16 - text.length) * 3 : 0);
    this.name.style.left = `${left}px`;
    const color = player ? COLOR_PLAYER : (target.added.npc?.activeAttack ?? 0) !== 0 ? COLOR_AGGRESSIVE : COLOR_MONSTER;
    this.name.style.color = cssRgb(color);

    // a monster's arrow, from its row's dwLevel (the mover's own level when the catalog has no row)
    const arrow = player ? null : levelArrow((this.moverProps.get(target.added.index)?.level ?? target.level) - ownLevel);
    this.arrow.hidden = arrow === null;
    if (arrow !== null && this.arrow.dataset.art !== arrow) {
      this.arrow.dataset.art = arrow;
      this.arrow.style.backgroundImage = themeUrl(this.art, `${arrow}.bmp`);
    }

    // owner 2026-12-08: the element shows here, for the clicked monster only (no longer beside every monster's name)
    const frame = targetElementFrame(target, this.moverProps);
    if (this.elementIcon.hidden !== (frame === null)) this.elementIcon.hidden = frame === null;
    if (frame !== null && this.elementIcon.dataset.frame !== String(frame)) {
      this.elementIcon.dataset.frame = String(frame);
      if (this.elementIcon.style.backgroundImage === '') {
        this.elementIcon.style.backgroundImage = `url(${JSON.stringify(this.art.url(TARGET_ELEMENT_ICONS))})`;
      }
      this.elementIcon.style.backgroundPosition = `${-frame * TARGET_ELEMENT_PX}px 0px`;
    }

    // R21: the HP for every viewer, where Neuz writes a game master's line (:2913-2927)
    const info = targetHpText(target.hp, max);
    if (this.info.textContent !== info) this.info.textContent = info;

    // layered boss HP: the bars left
    const bars = targetBarsText(target);
    if (this.bars.textContent !== bars) this.bars.textContent = bars;
    if (this.bars.hidden !== (bars === '')) this.bars.hidden = bars === '';
  }
}
