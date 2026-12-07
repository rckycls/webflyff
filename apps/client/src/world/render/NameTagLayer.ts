// The name tags above the movers, the own character's included: the text and colour `nameTagOf` gives, drawn as Neuz
// draws names. Neuz writes them on the screen last, with its world font, over everything (`CWorld::Render` step 5,
// `World3D.cpp:1262-1300`); here each is a sprite of a canvas, the same size in pixels at any distance and drawn
// without the depth test, so it is never hidden behind a wall either. Past its distance it fades (`tagOpacity`).

import type { Vec3 } from '@flyffweb/formats';
import { d3dColor } from '@flyffweb/scene';
import type { PerspectiveCamera, Scene } from 'three';
import { CanvasTexture, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { WeeklyBadge } from '../guildCombat/siegeWebApi';
import type { Mover, WorldChanges } from '../WorldState';
import { badgeKey, tagOpacityFor, trophyKey, vipKey } from './nameTags';
import type { NameTag } from './nameTags';

/**
 * `FontWorld`, the font names are written in (`CTheme`, `_Interface/ITheme.cpp:91-124`, `__LANG_1013`): the English row of
 * `propLang.txt` makes it Verdana at 9 points, which `CD3DFont::CreateGDIFont` makes 12 px at 96 dpi
 * (`-MulDiv( 9, LOGPIXELSY, 72 )`, `_DirectX/d3dfont.cpp:565`), outlined 2 px in ARGB(255, 60, 60, 60) (`MakeOutLine`).
 */
const FONT_PX = 12;
const FONT = `${FONT_PX}px Verdana, sans-serif`;
const OUTLINE_PX = 2;
const OUTLINE_COLOR = 'rgb(60, 60, 60)';
/** The height of a line of the font: `GetTextExtentPoint32( "W" ).cy + 2` (`d3dfont.cpp:618-622`), about 15 px for Verdana 12 px. */
const LINE_PX = 15;
/** `CMover::RenderName` writes the text from 20 px above the projected top of the model and 3 px left of centred (`MoverRender.cpp:1358-1363`). */
const ABOVE_PX = 20;
const LEFT_PX = 3;
/**
 * 2026-11-09: the Master or Hero mark (`RenderName`, MoverRender.cpp:1495-1563): 25 x 25, its left at half the name's
 * width right of the head point (3 px after the name, which is 3 px left of centred), its bottom 5 px above the point.
 */
const MARK_PX = 25;
const MARK_BOTTOM_PX = 5;
/**
 * 2026-11-10 (guild): the guild line 12 px above the name (`vOut.y - 32` against `- 20`), centred the same way, and the
 * 24 x 24 logo left of the wider of the two lines, 2 px off it, its top 29 px above the head point (`RenderName`,
 * `MoverRender.cpp:1569-1646`). The logo is drawn opaque (DESTBLEND ZERO): its black stays black.
 */
const GUILD_ABOVE_PX = 32;
const LOGO_PX = 24;
const LOGO_GAP_PX = 2;
const LOGO_BOTTOM_PX = 5;
/**
 * 2026-11-15 (Guild Siege): the winner's or the MVP's picture (`RenderName`, `MoverRender.cpp:1645-1688`): with a logo, one logo
 * width + 2 further left than the logo, on its line; without, 30 px left of the wider line's left half and 30 px above the
 * head point. 2026-11-15 (controller ruling): drawn at the picture's own size, 25 x 25 (`Render()` at the texture size).
 */
export const TROPHY_PX = 25;
export function trophyPlace(wide: number, hasLogo: boolean): { left: number; top: number; size: number } {
  const logoLeft = -Math.floor(wide / 2) - (LOGO_PX + LOGO_GAP_PX);
  return hasLogo
    ? { left: logoLeft - (LOGO_PX + LOGO_GAP_PX), top: -(LOGO_PX + LOGO_BOTTOM_PX), size: TROPHY_PX }
    : { left: -Math.floor(wide / 2) - 30, top: -30, size: TROPHY_PX };
}

/**
 * 2026-11-15 (C1): the weekly badge. 2026-11-17 (owner, "should be a longer icon on top of the name", "something like this
 * and not too much text", a few rounds, then 2026-11-18 "go back to these [the winged CHAMP / MVP crests] but instead of
 * text in the middle just use aibatt eyes", "make the eye fiery"): a winged crest, a gold crown (champion) or star (MVP)
 * over a plaque holding Aibatt's fiery eye (`badgeKey`, drawn by scripts/drawWindowIcons.ts at twice these sizes), centred over
 * the name like the text, 1 px above `below`: the top of everything else on the tag (the name, the guild line, the marks,
 * the logo, the trophy, the VIP star).
 */
export const BANNER_SIZE: Readonly<Record<WeeklyBadge, { width: number; height: number }>> = {
  weeklyChampion: { width: 72, height: 36 },
  weeklyMvp: { width: 72, height: 36 },
};
export function bannerPlace(badge: WeeklyBadge, below: number): { left: number; top: number; width: number; height: number } {
  const { width, height } = BANNER_SIZE[badge];
  return { left: -Math.floor(width / 2) - LEFT_PX, top: below - 1 - height, width, height };
}

/**
 * 2026-11-17 (owner, "like the mvp medal but smaller ... on the side of the character", "make it a star", "center it to
 * name", "doesn't look like its vertically centered"): the VIP star, 18 x 18, just left of the name's outline, the star's
 * middle on the middle of the name's capitals: `capMiddle` px below the text's top, which the font gives (`capMiddleOf`).
 * The guild logo and the trophy, left of the lines, then move one star (`VIP_SHIFT_PX`) further left.
 */
export const VIP_PX = 18;
export const VIP_SHIFT_PX = VIP_PX + LOGO_GAP_PX;
/** The middle of the star in its picture (its points from row 1.2 to 15.7: scripts/drawWindowIcons.ts). */
const STAR_MIDDLE_PX = 8.5;
/** The capitals' middle below the text's top when the font cannot say: Verdana 12 px's "H" is from 0.5 to 9.5 px (Chromium). */
const CAP_MIDDLE_PX = 5;
export function vipPlace(textWidth: number, capMiddle = CAP_MIDDLE_PX): { left: number; top: number; size: number } {
  const textLeft = -Math.floor(textWidth / 2) - LEFT_PX;
  return { left: textLeft - OUTLINE_PX - VIP_PX, top: Math.round(-ABOVE_PX + capMiddle - STAR_MIDDLE_PX), size: VIP_PX };
}

/**
 * CUSTOM (owner 2026-12-07, "show monster elements next to the name"): a monster's element icon, V15's own strip
 * (`Icon/Icon_MonElemantkind.inc`, five 16 x 16 frames, fire to earth, frame `eElementType - 1`: the target's and the
 * tooltip's, WndWorld.cpp:2912-2917, tooltip.cpp:686) drawn 14 x 14 just left of the name, its middle on the capitals'
 * middle like the VIP star. Without the picture (the converter has not run) a dot of the element's colour stands in.
 */
export const ELEMENT_ICONS = 'ui/icon_monelemantkind.png';
export const ELEMENT_PX = 14;
const ELEMENT_FRAME_PX = 16;
const ELEMENT_GAP_PX = 1;
/** The dot's colours: fire, water, electricity, wind, earth. */
export const ELEMENT_COLORS = ['#ff6a3d', '#4fb4ff', '#ffe04a', '#8af59a', '#c9945a'] as const;
export function elementPlace(textWidth: number, capMiddle = CAP_MIDDLE_PX): { left: number; top: number; size: number } {
  const textLeft = -Math.floor(textWidth / 2) - LEFT_PX;
  return { left: textLeft - OUTLINE_PX - ELEMENT_GAP_PX - ELEMENT_PX, top: Math.round(-ABOVE_PX + capMiddle - ELEMENT_PX / 2), size: ELEMENT_PX };
}

/** How far below the text's top the middle of a capital "H" is in the context's font (text baseline 'top'), or the fallback. */
function capMiddleOf(context: CanvasRenderingContext2D): number {
  context.textBaseline = 'top';
  const { actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = context.measureText('H');
  return Number.isFinite(ascent) && Number.isFinite(descent) ? (descent - ascent) / 2 : CAP_MIDDLE_PX;
}

/** The canvas is drawn at the screen's pixel ratio, as the renderer is (at most 2: `createRenderer`). */
const MAX_PIXEL_RATIO = 2;

interface Tag {
  sprite: Sprite;
  texture: CanvasTexture;
  maxDistance: number;
  /** custom (owner 2026-12-07, Hide and Seek): `NameTag.selfRange` (Openg's 10 m), or none. */
  selfRange?: number;
  /** What it was drawn with, for `recolor`. */
  text: string;
  color: number;
  mark: string | null;
  /** 2026-11-10: the guild line it was drawn with ('' for none), for `recolor` and the tests. */
  guild: string;
  /** 2026-11-15: the trophy it was drawn with ('' for none). */
  trophy: string;
  /** 2026-11-15 (C1): the weekly badge it was drawn with ('' for none). */
  badge: string;
  /** 2026-11-17: the VIP tier it was drawn with (0 for none). */
  vip: number;
  /** CUSTOM (2026-12-07): the monster element it was drawn with (0 for none). */
  element: number;
  /** The canvas in CSS pixels. */
  width: number;
  height: number;
}

const cssColor = (argb: number): string => {
  const [r, g, b] = d3dColor(argb).map((c) => Math.round(c * 255));
  return `rgb(${r}, ${g}, ${b})`;
};

const at = new Vector3();

/** A tag's guild line as one string ('' for none): what `recolor` compares and the tests read. */
const guildKey = (tag: NameTag): string =>
  (tag.guild === undefined ? '' : `${tag.guild.text}|${tag.guild.color.toString(16)}|${tag.guild.logo ?? ''}`);

export class NameTagLayer {

  private readonly tags = new Map<number, Tag>();
  /** CUSTOM (2026-12-07): the element strip, one picture shared by every tag. */
  private readonly strips = new Map<string, HTMLImageElement>();

  constructor(
    private readonly scene: Scene,
    private readonly doc: Document,
    /** 2026-11-09: a picture's URL by its key (the marks'), '' for one the store lacks. */
    private readonly url: (key: string) => string = () => '',
  ) {}

  /** Drops the tags of the movers that left and makes one for each mover that came, unless `tagOf` gives it none. */
  sync(changes: WorldChanges, movers: ReadonlyMap<number, Mover>, tagOf: (mover: Mover) => NameTag | null): void {
    for (const objectId of changes.removed) this.remove(objectId);
    for (const mover of changes.added) {
      if (movers.get(mover.objectId) !== mover || this.tags.has(mover.objectId)) continue;
      const tag = tagOf(mover);
      if (tag !== null && tag.text !== '') this.add(mover.objectId, tag);
    }
  }

  /**
   * Asks `tagOf` again for every mover in view (the party changed: `COLOR_PARTY`; a mode changed: MODIFYMODE): a tag whose
   * text or colour differs is drawn again, one `tagOf` now gives none is dropped, and a mover that had none gets one when
   * `tagOf` now gives it (2026-11-10: a player seen again after /noinvisible). The others stay as they are.
   */
  recolor(movers: ReadonlyMap<number, Mover>, tagOf: (mover: Mover) => NameTag | null): void {
    for (const objectId of [...this.tags.keys()]) if (!movers.has(objectId)) this.remove(objectId);
    movers.forEach((mover, objectId) => {
      const old = this.tags.get(objectId);
      const tag = tagOf(mover);
      if (old === undefined) {
        if (tag !== null && tag.text !== '') this.add(objectId, tag);
        return;
      }
      if (tag !== null && tag.text === old.text && tag.color === old.color && (tag.mark ?? null) === old.mark && guildKey(tag) === old.guild && (tag.trophy ?? '') === old.trophy && (tag.badge ?? '') === old.badge && (tag.vip ?? 0) === old.vip && (tag.element ?? 0) === old.element) return;
      this.remove(objectId);
      if (tag !== null && tag.text !== '') this.add(objectId, tag);
    });
  }

  /**
   * Puts each tag over its mover's head, `placeOf` giving where the mover is drawn and the top of its model (null hides
   * the tag), sized to its pixels for a viewport `heightPx` CSS pixels high and faded by its distance from the camera
   * (`m_fDistCamera`: to the mover's position). custom (owner 2026-12-07, Hide and Seek): `selfAt`, where the own player is
   * drawn (null: not drawn), hides a tag with a `selfRange` (Openg's) while the player is farther than that (`tagOpacityFor`).
   */
  update(camera: PerspectiveCamera, heightPx: number, placeOf: (objectId: number) => { at: Vec3; head: Vec3 } | null, selfAt: Vec3 | null = null): void {
    // A sprite without size attenuation is `scale` times its distance wide in view space, so `scale * P11 / 2` of the
    // viewport's height on screen; this is the scale of one pixel.
    const pixel = 2 / (camera.projectionMatrix.elements[5]! * Math.max(1, heightPx));
    // forEach and no spread: nothing made per tag a frame (Piece 6 M5, part B)
    this.tags.forEach((tag, objectId) => {
      const place = placeOf(objectId);
      const selfDistSq = place === null || selfAt === null ? null
        : (place.at[0] - selfAt[0]) ** 2 + (place.at[1] - selfAt[1]) ** 2 + (place.at[2] - selfAt[2]) ** 2;
      const opacity = place === null ? 0 : tagOpacityFor(tag, camera.position.distanceTo(at.set(place.at[0], place.at[1], place.at[2])), selfDistSq);
      tag.sprite.visible = opacity > 0;
      if (place === null || opacity <= 0) return;
      tag.sprite.position.set(place.head[0], place.head[1], place.head[2]);
      tag.sprite.scale.set(tag.width * pixel, tag.height * pixel, 1);
      (tag.sprite.material as SpriteMaterial).opacity = opacity;
    });
  }

  /** The movers that have a tag. */
  count(): number {
    return this.tags.size;
  }

  /** CUSTOM (2026-12-07): the element the mover's tag shows (1 to 5), 0 for none, null without a tag (the tests' hooks). */
  elementOf(objectId: number): number | null {
    return this.tags.get(objectId)?.element ?? null;
  }

  /** 2026-11-10: the text of the mover's tag, or null when it has none (for the tests' hooks). */
  textOf(objectId: number): string | null {
    return this.tags.get(objectId)?.text ?? null;
  }

  /** 2026-11-10: the guild line of the mover's tag ("name|colour|logo"), '' for none, null without a tag (the tests' hooks). */
  guildOf(objectId: number): string | null {
    return this.tags.get(objectId)?.guild ?? null;
  }

  dispose(): void {
    for (const objectId of [...this.tags.keys()]) this.remove(objectId);
  }

  private add(objectId: number, tag: NameTag): void {
    const ratio = Math.min(this.doc.defaultView?.devicePixelRatio ?? 1, MAX_PIXEL_RATIO);
    const canvas = this.doc.createElement('canvas');
    const context = canvas.getContext('2d');
    if (context === null) return;
    context.font = FONT;
    const textWidth = Math.ceil(context.measureText(tag.text).width);
    // the box round the head point (0, 0), y down: the text's top 20 px above it and 3 px left of centred, the mark after
    const mark = tag.mark ?? null;
    const guild = tag.guild;
    const guildWidth = guild === undefined ? 0 : Math.ceil(context.measureText(guild.text).width);
    // the mark and the logo go by the wider of the two lines (`:1514-1522`, `:1631-1642`)
    const wide = Math.max(textWidth, guildWidth);
    const textLeft = -Math.floor(textWidth / 2) - LEFT_PX, textTop = -ABOVE_PX;
    const guildLeft = -Math.floor(guildWidth / 2) - LEFT_PX, guildTop = -GUILD_ABOVE_PX;
    const logo = guild?.logo ?? null;
    // 2026-11-17: a VIP star beside the name moves the marks left of the lines one star further left
    const vip = tag.vip ?? null;
    // CUSTOM (2026-12-07): a monster's element icon left of the name (a monster has no star, logo or trophy)
    const element = tag.element ?? null;
    const capMiddle = vip === null && element === null ? CAP_MIDDLE_PX : capMiddleOf(context);
    const vipAt = vipPlace(textWidth, capMiddle);
    const elementAt = elementPlace(textWidth, capMiddle);
    const shift = vip === null ? 0 : VIP_SHIFT_PX;
    const logoLeft = -Math.floor(wide / 2) - (LOGO_PX + LOGO_GAP_PX) - shift, logoTop = -(LOGO_PX + LOGO_BOTTOM_PX);
    const trophy = tag.trophy ?? null;
    const trophyPlaced = trophyPlace(wide, logo !== null);
    const trophyAt = { ...trophyPlaced, left: trophyPlaced.left - shift };
    const markLeft = Math.ceil(wide / 2), markTop = -(MARK_PX + MARK_BOTTOM_PX);
    // 2026-11-17 (owner): the weekly banner over all the rest
    const below = Math.min(textTop - OUTLINE_PX, mark === null ? Infinity : markTop, guild === undefined ? Infinity : guildTop - OUTLINE_PX,
      logo === null ? Infinity : logoTop, trophy === null ? Infinity : trophyAt.top, vip === null ? Infinity : vipAt.top,
      element === null ? Infinity : elementAt.top);
    const badge = tag.badge ?? null;
    const bannerAt = badge === null ? null : bannerPlace(badge, below);
    const left = Math.min(textLeft - OUTLINE_PX, guild === undefined ? Infinity : guildLeft - OUTLINE_PX, logo === null ? Infinity : logoLeft,
      trophy === null ? Infinity : trophyAt.left, vip === null ? Infinity : vipAt.left, bannerAt?.left ?? Infinity,
      element === null ? Infinity : elementAt.left);
    const top = Math.min(below, bannerAt?.top ?? Infinity);
    const right = Math.max(textLeft + textWidth + OUTLINE_PX, mark === null ? -Infinity : markLeft + MARK_PX,
      guild === undefined ? -Infinity : guildLeft + guildWidth + OUTLINE_PX, bannerAt === null ? -Infinity : bannerAt.left + bannerAt.width);
    const bottom = textTop + LINE_PX + OUTLINE_PX;
    const width = right - left;
    const height = bottom - top;
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    // resizing the canvas resets its state
    context.scale(ratio, ratio);
    context.font = FONT;
    context.textBaseline = 'top';
    context.lineJoin = 'round';
    context.lineWidth = 2 * OUTLINE_PX;
    context.strokeStyle = OUTLINE_COLOR;
    context.strokeText(tag.text, textLeft - left, textTop - top);
    context.fillStyle = cssColor(tag.color);
    context.fillText(tag.text, textLeft - left, textTop - top);
    if (guild !== undefined) {
      context.strokeText(guild.text, guildLeft - left, guildTop - top);
      context.fillStyle = cssColor(guild.color);
      context.fillText(guild.text, guildLeft - left, guildTop - top);
    }

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.generateMipmaps = false;
    const material = new SpriteMaterial({
      map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false,
    });
    const sprite = new Sprite(material);
    sprite.name = `name tag ${objectId}`;
    // anchored on the head: the text's top 20 px above it (with the outline over that) and 3 px left of centred
    sprite.center.set(-left / width, 1 + top / height);
    // written after the world, as Neuz writes names last
    sprite.renderOrder = 1;
    sprite.visible = false;
    this.scene.add(sprite);
    this.tags.set(objectId, {
      sprite, texture, maxDistance: tag.maxDistance, ...(tag.selfRange !== undefined ? { selfRange: tag.selfRange } : {}), text: tag.text, color: tag.color, mark, guild: guildKey(tag), trophy: trophy ?? '', badge: badge ?? '', vip: vip ?? 0,
      element: element ?? 0, width, height,
    });
    if (element !== null) this.drawElement(objectId, texture, context, element, elementAt.left - left, elementAt.top - top);
    // the mark and the logo are drawn into the tag once their pictures are in
    const picture = (key: string | null, x: number, y: number, size: number, height = size): void => {
      const src = key === null ? '' : this.url(key);
      if (src === '') return;
      const image = new Image();
      image.onload = () => {
        if (this.tags.get(objectId)?.texture !== texture) return; // the tag was drawn again or dropped meanwhile
        context.drawImage(image, x - left, y - top, size, height);
        texture.needsUpdate = true;
      };
      image.src = src;
    };
    picture(mark, markLeft, markTop, MARK_PX);
    picture(logo, logoLeft, logoTop, LOGO_PX);
    // the picture may be missing (the converter has not run): `url` gives '' and nothing is drawn
    picture(trophy === null ? null : trophyKey(trophy), trophyAt.left, trophyAt.top, trophyAt.size);
    if (badge !== null && bannerAt !== null) picture(badgeKey(badge), bannerAt.left, bannerAt.top, bannerAt.width, bannerAt.height);
    picture(vip === null ? null : vipKey(vip), vipAt.left, vipAt.top, vipAt.size); // 2026-11-17
  }

  /**
   * CUSTOM (2026-12-07): the element icon at (`x`, `y`) of the tag's canvas. One strip picture is loaded for every tag
   * (`strips`), not one per monster; without it a dot of the element's colour, outlined as the text is.
   */
  private drawElement(objectId: number, texture: CanvasTexture, context: CanvasRenderingContext2D, element: number, x: number, y: number): void {
    const src = this.url(ELEMENT_ICONS);
    if (src === '') {
      context.beginPath();
      context.arc(x + ELEMENT_PX / 2, y + ELEMENT_PX / 2, ELEMENT_PX / 2 - 2, 0, 2 * Math.PI);
      context.fillStyle = ELEMENT_COLORS[element - 1] ?? '#ffffff';
      context.fill();
      context.lineWidth = 1.5;
      context.strokeStyle = OUTLINE_COLOR;
      context.stroke();
      texture.needsUpdate = true;
      return;
    }
    let strip = this.strips.get(src);
    if (strip === undefined) {
      strip = new Image();
      strip.src = src;
      this.strips.set(src, strip);
    }
    const image = strip;
    const draw = (): void => {
      if (this.tags.get(objectId)?.texture !== texture) return; // the tag was drawn again or dropped meanwhile
      context.drawImage(image, (element - 1) * ELEMENT_FRAME_PX, 0, ELEMENT_FRAME_PX, ELEMENT_FRAME_PX, x, y, ELEMENT_PX, ELEMENT_PX);
      texture.needsUpdate = true;
    };
    if (image.complete && image.naturalWidth > 0) draw();
    else image.addEventListener('load', draw, { once: true });
  }

  private remove(objectId: number): void {
    const tag = this.tags.get(objectId);
    if (tag === undefined) return;
    this.tags.delete(objectId);
    tag.sprite.removeFromParent();
    tag.texture.dispose();
    (tag.sprite.material as SpriteMaterial).dispose();
  }
}
