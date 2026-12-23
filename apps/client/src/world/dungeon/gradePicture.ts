// custom (owner 2026-12-15, the dungeon grade): the picture a player shares, 1080 x 1350, drawn on a canvas in the player's own
// browser when it is asked for (nothing is sent to a server). Two looks, the owner's picks of the mockups:
//
//   solo    "Crystal": a cave of crystals, the grade's letters behind the player's own character in its gear, its name, job
//           and level, the time, the deaths and the party's size
//   party   "Party photo": the members in view together on the ring, their names under "Party clear", the player's own grade,
//           time and deaths. A member who was not in view is in the names only
//
// The cave is a loading screen's picture (its upper part: the lower has the game's sign). The texts use the fonts in fonts/
// (Open Font License), which load with the first picture.

import type { DungeonGrade } from '@flyffweb/protocol';
import type { Hero } from '../render/heroPicture';
import { GRADE_STYLE, drawGradeGlow, drawGradeLetter, drawRays, drawRing, drawSparkles, gradeLayout, withAlpha } from './gradeArt';

export type PictureKind = 'solo' | 'party';

export const PICTURE_WIDTH = 1080;
export const PICTURE_HEIGHT = 1350;
/** The picture behind, by its theme file name. */
export const PICTURE_CAVE = 'MapLoading_DreadfulCave.tga';
/** The name on the picture, two-toned, and the address the post's text links to (the domain keeps its old spelling). */
const NAME = ['Old', 'Skool'] as const;
const ADDRESS = 'osflyff.online';

const SERIF = "'OSF Picture Serif', Georgia, 'Times New Roman', serif";
const SANS = "'OSF Picture Sans', 'Open Sans', 'Segoe UI', Roboto, Arial, sans-serif";
const FONTS = [
  ['OSF Picture Serif', '700', new URL('./fonts/Gelasio-Bold.woff2', import.meta.url).href],
  ['OSF Picture Sans', '400', new URL('./fonts/OpenSans-Regular.woff2', import.meta.url).href],
  ['OSF Picture Sans', '700', new URL('./fonts/OpenSans-Bold.woff2', import.meta.url).href],
] as const;

let fonts: Promise<void> | undefined;
/** The picture's fonts, loaded once for the page; one that cannot be had leaves the device's own in its place. */
export function loadPictureFonts(doc: Document): Promise<void> {
  fonts ??= Promise.all(FONTS.map(async ([family, weight, href]) => {
    try {
      const face = await new FontFace(family, `url("${href}")`, { weight }).load();
      (doc.fonts as FontFaceSet & { add(face: FontFace): void }).add(face);
    } catch (error) {
      console.warn(`The picture's font ${family} ${weight}:`, error);
    }
  })).then(() => undefined);
  return fonts;
}

/** `12:34`, or `1:02:03` from an hour on. */
export function runTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number): string => String(n).padStart(2, '0');
  const hours = Math.floor(s / 3600);
  return hours > 0 ? `${hours}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

/** `Dec 15, 2026`. */
export function pictureDate(when: Date): string {
  return when.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** `oldskool-dark-ivillis-sss.png`. */
export function pictureFileName(grade: Pick<DungeonGrade, 'dungeon' | 'grade'>): string {
  const dungeon = grade.dungeon.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'dungeon';
  return `oldskool-${dungeon}-${grade.grade.toLowerCase()}.png`;
}

/** The post's text: `SSS on Dark Ivillis (Hard) in 12:34. osflyff.online`. */
export function postText(grade: Pick<DungeonGrade, 'dungeon' | 'grade' | 'difficultyName' | 'seconds'>): string {
  const difficulty = grade.difficultyName === '' ? '' : ` (${grade.difficultyName})`;
  return `${grade.grade} on ${grade.dungeon}${difficulty} in ${runTime(grade.seconds)}. ${ADDRESS}`;
}

/** The names of a party photo, in one line or, when that is too wide, two. */
export function nameLines(names: readonly string[], fits: (line: string) => boolean): string[] {
  const line = names.join(', ');
  if (names.length < 2 || fits(line)) return [line];
  const half = Math.ceil(names.length / 2);
  return [`${names.slice(0, half).join(', ')},`, names.slice(half).join(', ')];
}

/** Where a hero stands: its feet, and how many pixels a world unit is there. */
interface Place { x: number; y: number; unit: number }
/** The places by how many are drawn, the farthest first (they are drawn in this order); the last is the player's own. */
const PARTY_PLACES: Readonly<Record<number, readonly Place[]>> = {
  1: [{ x: 540, y: 1046, unit: 430 }],
  2: [{ x: 350, y: 1030, unit: 405 }, { x: 725, y: 1062, unit: 430 }],
  3: [{ x: 235, y: 1004, unit: 355 }, { x: 845, y: 1004, unit: 355 }, { x: 540, y: 1068, unit: 430 }],
  4: [{ x: 205, y: 974, unit: 325 }, { x: 875, y: 974, unit: 325 }, { x: 385, y: 1058, unit: 400 }, { x: 705, y: 1070, unit: 418 }],
};
const SOLO_PLACE: Place = { x: 540, y: 1050, unit: 452 };

export interface PictureParts {
  grade: DungeonGrade;
  kind: PictureKind;
  /** The player's own line in `grade.members`. */
  own: { name: string; jobName: string; level: number };
  /** Who is drawn: the own character last. Solo: it alone. */
  heroes: readonly Hero[];
  /** The cave, or null when it could not be had (a plain dark ground then). */
  cave: CanvasImageSource | null;
  date: Date;
}

type Draw = CanvasRenderingContext2D;

function drawCave(ctx: Draw, parts: PictureParts): void {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = '#0a0616';
  ctx.fillRect(0, 0, width, height);
  if (parts.cave !== null) {
    // the picture's upper part alone, 1024 x 480 of its 1024 x 768, made brighter by adding a share of it once more
    const place = [0, 12, 1000, 478, -60, -84, 2207, 1055] as const;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(parts.cave, ...place);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.28;
    ctx.drawImage(parts.cave, ...place);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const fade = ctx.createLinearGradient(0, 700, 0, 968);
    fade.addColorStop(0, 'rgba(10, 6, 22, 0)');
    fade.addColorStop(1, '#0a0616');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 700, width, height - 700);
  }
  const { glow } = GRADE_STYLE[parts.grade.grade];
  ctx.save();
  ctx.translate(540, 513);
  ctx.scale(1, 520 / 640);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 640);
  light.addColorStop(0, withAlpha(glow, 0.5));
  light.addColorStop(0.74, withAlpha(glow, 0));
  ctx.fillStyle = light;
  ctx.fillRect(-640, -640, 1280, 1280);
  ctx.restore();
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  for (const [at, alpha] of [[0, 0.5], [0.2, 0], [0.58, 0], [0.82, 1], [1, 1]] as const) shade.addColorStop(at, `rgba(8, 5, 22, ${alpha})`);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
}

/** The rays drawn small and stretched, for soft edges; added to what is behind them. */
function drawSoftRays(ctx: Draw, parts: PictureParts, cx: number, cy: number, radius: number): void {
  const small = ctx.canvas.ownerDocument.createElement('canvas');
  const share = 4;
  small.width = small.height = (radius * 2) / share;
  const rays = small.getContext('2d');
  if (rays === null) return;
  drawRays(rays, parts.grade.grade, small.width / 2, small.height / 2, small.width / 2);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawLetters(ctx: Draw, parts: PictureParts): void {
  const { grade } = parts.grade;
  const layout = gradeLayout(grade);
  // the party's grade is lower in size, so that it is seen over the heads
  const widest = parts.kind === 'party' ? 900 : 1010;
  const size = Math.min(widest / (layout.right - layout.left), (parts.kind === 'party' ? 470 : 560) / layout.cap);
  const baseline = (parts.kind === 'party' ? 148 : 152) + layout.cap * size;
  drawGradeGlow(ctx, grade, 540, baseline, size);
  for (let i = 0; i < grade.length; i++) drawGradeLetter(ctx, grade, i, 540, baseline, size);
}

function drawHeroes(ctx: Draw, parts: PictureParts): void {
  const places = parts.kind === 'solo' ? [SOLO_PLACE] : PARTY_PLACES[parts.heroes.length] ?? [];
  parts.heroes.forEach((hero, i) => {
    const place = places[i];
    if (place === undefined) return;
    const scale = place.unit / hero.unit;
    const at = [
      place.x - hero.footX * scale, place.y - hero.footY * scale, hero.canvas.width * scale, hero.canvas.height * scale,
    ] as const;
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.shadowColor = 'rgba(4, 0, 14, 0.75)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 18;
    ctx.drawImage(hero.canvas, ...at);
    // a thin light edge, so that a dark suit stays clear of the dark behind it
    ctx.shadowColor = 'rgba(255, 255, 255, 0.55)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(hero.canvas, ...at);
    ctx.restore();
  });
}

interface TextStyle { font: string; color: string; align?: CanvasTextAlign; spacing?: number; shadow?: number }

/** One line of text; `spacing` pixels between its letters. Gives its width. */
function drawText(ctx: Draw, text: string, x: number, y: number, style: TextStyle): number {
  ctx.save();
  ctx.font = style.font;
  ctx.fillStyle = style.color;
  ctx.textBaseline = 'alphabetic';
  if (style.shadow !== undefined) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = style.shadow;
    ctx.shadowOffsetY = 2;
  }
  const spacing = style.spacing ?? 0;
  const letters = spacing === 0 ? [text] : [...text];
  const widths = letters.map((letter) => ctx.measureText(letter).width);
  const width = widths.reduce((sum, one) => sum + one, 0) + spacing * (letters.length - 1);
  let at = style.align === 'right' ? x - width : style.align === 'center' ? x - width / 2 : x;
  letters.forEach((letter, i) => {
    ctx.fillText(letter, at, y);
    at += widths[i]! + spacing;
  });
  ctx.restore();
  return width;
}

/** The largest size of `size` and down at which `text` is at most `width` wide. */
function fitted(ctx: Draw, text: string, font: (size: number) => string, size: number, width: number): string {
  ctx.save();
  ctx.font = font(size);
  const wide = ctx.measureText(text).width;
  ctx.restore();
  return font(wide <= width ? size : Math.floor((size * width) / wide));
}

function drawWords(ctx: Draw, parts: PictureParts): void {
  const { grade, own, kind } = parts;
  const style = GRADE_STYLE[grade.grade];
  const soft = '#b9acd6', pale = '#d9cff0';
  const foot = ctx.createLinearGradient(0, 930, 0, PICTURE_HEIGHT);
  foot.addColorStop(0, 'rgba(8, 4, 20, 0)');
  foot.addColorStop(0.42, 'rgba(8, 4, 20, 0.86)');
  foot.addColorStop(1, '#080414');
  ctx.fillStyle = foot;
  ctx.fillRect(0, 930, PICTURE_WIDTH, PICTURE_HEIGHT - 930);

  // the top line: the dungeon and the difficulty
  const top: TextStyle = { font: `700 27px ${SANS}`, color: '#ffffff', spacing: 5.4, shadow: 10 };
  ctx.save();
  ctx.translate(70, 74);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = style.mid;
  ctx.shadowColor = style.glow;
  ctx.shadowBlur = 14;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();
  drawText(ctx, grade.dungeon.toUpperCase(), 93, 84, top);
  drawText(ctx, grade.difficultyName.toUpperCase(), 1016, 84, { ...top, align: 'right' });

  // the numbers: to the right of the own name, or to the left of "Party clear"
  const stats: Array<[string, string]> = [[runTime(grade.seconds), 'TIME'], [String(grade.deaths), grade.deaths === 1 ? 'DEATH' : 'DEATHS']];
  if (kind === 'solo') stats.push([String(grade.members.length), 'PARTY']);
  const value = `700 60px ${SANS}`, label = `400 21px ${SANS}`;
  const widthOf = (text: string, font: string, spacing = 0): number => {
    ctx.save();
    ctx.font = font;
    const width = ctx.measureText(text).width + spacing * ([...text].length - 1);
    ctx.restore();
    return width;
  };
  const columns = stats.map(([number, word]) => Math.max(widthOf(number, value), widthOf(word, label, 3.8)));
  const gap = kind === 'solo' ? 44 : 60;
  const wholeWidth = columns.reduce((sum, one) => sum + one, 0) + gap * (columns.length - 1);
  const align = kind === 'solo' ? 'right' as const : 'left' as const;
  let x = kind === 'solo' ? 1016 - wholeWidth : 64;
  stats.forEach(([number, word], i) => {
    const side = align === 'right' ? x + columns[i]! : x;
    drawText(ctx, number, side, 1158, { font: value, color: '#ffffff', align });
    drawText(ctx, word, side, 1192, { font: label, color: soft, spacing: 3.8, align });
    x += columns[i]! + gap;
  });

  const room = 1016 - 64 - wholeWidth - 56;
  if (kind === 'solo') {
    drawText(ctx, own.name, 62, 1142, {
      font: fitted(ctx, own.name, (size) => `700 ${size}px ${SERIF}`, 88, room), color: '#ffffff', shadow: 12,
    });
    const line = own.jobName === '' ? `Lv ${own.level}` : `${own.jobName}, Lv ${own.level}`;
    drawText(ctx, line, 66, 1190, { font: fitted(ctx, line, (size) => `400 ${size}px ${SANS}`, 28, room), color: pale, spacing: 0.6 });
  } else {
    const names = grade.members.map((member) => member.name);
    const font = `400 26px ${SANS}`;
    const lines = nameLines(names, (line) => widthOf(line, font) <= room);
    drawText(ctx, 'Party clear', 1016, lines.length > 1 ? 1124 : 1142, { font: `700 64px ${SERIF}`, color: '#ffffff', align: 'right', shadow: 12 });
    lines.forEach((line, i) => drawText(ctx, line, 1016, (lines.length > 1 ? 1163 : 1190) + i * 32, {
      font: fitted(ctx, line, (size) => `400 ${size}px ${SANS}`, 26, room), color: pale, align: 'right',
    }));
  }

  const rule = ctx.createLinearGradient(64, 0, 1016, 0);
  rule.addColorStop(0, style.mid);
  rule.addColorStop(0.6, 'rgba(255, 255, 255, 0.18)');
  rule.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = rule;
  ctx.fillRect(64, 1229, 952, 2);
  const site = `700 30px ${SANS}`;
  const first = drawText(ctx, NAME[0], 64, 1284, { font: site, color: '#ffffff' });
  drawText(ctx, NAME[1], 64 + first, 1284, { font: site, color: style.deep });
  drawText(ctx, pictureDate(parts.date), 1016, 1283, { font: `400 26px ${SANS}`, color: soft, align: 'right' });
}

/** The finished picture. `loadPictureFonts` first, or it uses the device's fonts. */
export function drawGradePicture(parts: PictureParts, doc: Document): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.width = PICTURE_WIDTH;
  canvas.height = PICTURE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('this browser gives no 2D canvas');
  drawCave(ctx, parts);
  drawSoftRays(ctx, parts, 540, 500, 1000);
  drawLetters(ctx, parts);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawRing(ctx, parts.grade.grade, 540, 1040, 430, 124);
  // behind the heroes everywhere, before them only about the feet: never on a face
  drawSparkles(ctx, parts.grade.grade, { x: 0, y: 120, width: PICTURE_WIDTH, height: 960 }, 150, 77);
  ctx.restore();
  drawHeroes(ctx, parts);
  drawWords(ctx, parts);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawSparkles(ctx, parts.grade.grade, { x: 0, y: 830, width: PICTURE_WIDTH, height: 230 }, 26, 311);
  ctx.restore();
  return canvas;
}

/** The picture as a PNG. */
export function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => { if (blob === null) reject(new Error('the picture could not be written')); else resolve(blob); }, 'image/png');
  });
}
