// custom (owner 2026-12-15, the dungeon grade): the grade's art, drawn on a 2D canvas by the screen (gradeScreen.ts) and by
// the share picture (gradePicture.ts) alike: the letters C, B, A, S, SS, SSS with their metal fill and glow, the rays behind
// them, the magic ring on the floor and the sparkles.
//
// The letters are outlines, so no font has to load for the screen: Gelasio Bold Italic (Open Font License, fonts/Gelasio-OFL.txt),
// 1000 units an em, y down, the baseline at 0.
//
// No `ctx.filter`: Safari has none. The glows are canvas shadows, and the rays are soft from being drawn small.

import type { DungeonGradeLetter } from '@flyffweb/protocol';

type Glyph = 'C' | 'B' | 'A' | 'S';

/** Each glyph's outline, how far the next one starts, and the sides of its ink. */
const GLYPHS: Readonly<Record<Glyph, { path: string; advance: number; left: number; right: number }>> = {
  C: {
    advance: 715, left: 57, right: 720,
    path: 'M388 13Q270 13 197-30Q124-72 90-145Q57-217 57-307Q57-379 78-440Q99-502 138-551Q177-601 230-635Q284-670 349-689Q414-708 486-708Q551-708 597-700Q644-692 674-682Q704-672 720-665L701-518Q701-511 693-506Q684-502 675-500Q665-498 661-498Q644-498 637-506Q631-514 631-527Q631-594 592-627Q553-661 478-661Q434-661 391-639Q349-617 314-572Q280-528 259-461Q239-394 239-303Q239-213 260-153Q281-92 317-62Q352-32 395-32Q450-32 484-47Q519-62 542-96Q566-129 591-182Q599-198 618-198Q622-198 632-197Q641-195 649-192Q658-188 658-183L638-48Q636-43 615-33Q594-23 559-12Q523-1 479 6Q436 13 388 13Z',
  },
  B: {
    advance: 759, left: 15, right: 708,
    path: 'M15-22Q15-42 33-43Q61-45 84-51Q108-58 111-74L190-603Q193-623 182-632Q171-642 154-645Q136-648 118-650Q103-651 103-660Q103-673 110-683Q116-693 124-693L403-693Q514-693 577-675Q641-658 668-624Q695-591 695-543Q695-501 674-462Q653-422 614-396Q574-369 516-365Q566-362 610-345Q654-327 681-294Q708-262 708-213Q707-147 669-99Q632-51 552-26Q472 0 342 0L28 0Q20 0 17-8Q15-16 15-22ZM353-344L318-344L279-67Q278-61 285-57Q292-54 302-52Q313-50 323-49Q333-49 339-49Q369-49 401-54Q433-59 461-76Q490-93 508-128Q526-164 527-224Q528-267 513-292Q498-316 473-327Q447-338 416-341Q385-344 353-344ZM361-650L324-386L388-386Q426-386 453-396Q480-406 497-426Q513-446 521-478Q528-510 528-553Q528-606 490-628Q452-650 378-650Z',
  },
  A: {
    advance: 758, left: -59, right: 751,
    path: 'M494-69L466-207L179-207L119-98Q116-93 113-85Q110-77 110-71Q110-59 131-52Q152-46 182-42Q195-41 198-37Q201-33 201-25Q201-17 198-9Q194 0 184 0L-45 0Q-52 0-55-8Q-59-15-59-21Q-59-34-52-38Q-45-42-40-43Q-19-47-2-53Q14-59 26-68Q38-77 46-91L406-708L520-708L668-90Q672-77 680-66Q688-56 700-49Q713-43 730-43Q742-43 747-39Q751-36 751-26Q751-17 746-8Q741 0 732 0L432 0Q424 0 421-9Q417-18 417-23Q417-42 435-43Q468-45 481-46Q495-47 495-60Q495-62 494-69ZM204-251L457-251L391-583Z',
  },
  S: {
    advance: 653, left: 41, right: 615,
    path: 'M42-35Q49-70 56-108Q63-146 69-178Q74-210 75-230Q75-245 84-249Q94-254 102-254Q114-254 124-248Q133-242 133-233Q133-225 134-197Q134-169 145-135Q163-79 204-54Q244-29 297-29Q342-29 373-44Q403-59 419-84Q436-109 436-140Q436-179 411-207Q386-234 347-258Q309-281 266-308Q229-332 194-360Q160-388 139-426Q118-464 118-515Q118-578 154-621Q189-664 250-686Q310-708 382-708Q438-708 470-698Q502-687 531-676Q538-674 542-673Q546-672 548-672Q559-672 563-679Q567-686 572-693Q577-699 589-699Q596-699 606-696Q616-693 615-686Q611-648 609-630Q607-611 606-600Q604-588 604-574Q603-560 601-531Q601-516 595-509Q590-502 577-502Q567-502 558-505Q548-509 545-517Q543-523 540-541Q536-558 528-580Q520-602 503-622Q487-642 459-656Q431-669 389-669Q352-669 324-658Q295-648 280-626Q264-604 264-570Q264-533 285-505Q306-477 339-455Q373-433 409-412Q436-397 467-378Q498-358 526-333Q553-309 571-276Q588-244 588-203Q588-151 559-101Q529-51 466-18Q403 15 302 15Q264 15 235 9Q207 3 180-9Q153-21 119-38Q114-41 111-38Q107-35 103-30Q90-17 82-13Q75-10 68-10Q53-10 47-19Q40-28 42-35Z',
  },
};
const EM = 1000;
/** The capitals' top, over the baseline. */
const CAP = 708;
/** Three letters stand closer (they overlap a little). */
const TRIPLE_PULL = 110;

export interface GradeStyle {
  /** Near white, the bright tone, the deeper tone and the glow. */
  light: string;
  mid: string;
  deep: string;
  glow: string;
  /** The letters' fill: its stops, down the letter, or across it (the rainbow). */
  fill: ReadonlyArray<readonly [number, string]>;
  across?: true;
  /** The two lights on a character's edges in the picture. */
  rims: readonly [number, number];
}

export const GRADE_STYLE: Readonly<Record<DungeonGradeLetter, GradeStyle>> = {
  C: {
    light: '#ffffff', mid: '#b9c2d0', deep: '#8792a6', glow: '#b4c0d4', rims: [0xdfe8ff, 0xb4c0d4],
    fill: [[0.12, '#ffffff'], [0.42, '#c9d1dd'], [0.58, '#7d889b'], [0.88, '#e9edf3']],
  },
  B: {
    light: '#e9ffe9', mid: '#62e59a', deep: '#2fc476', glow: '#2fe08a', rims: [0x7affd0, 0x62e59a],
    fill: [[0.12, '#f2fff2'], [0.4, '#8ff0b6'], [0.58, '#17a35c'], [0.88, '#c9ffdc']],
  },
  A: {
    light: '#e8f5ff', mid: '#69b7ff', deep: '#58a8ff', glow: '#3c9bff', rims: [0x8fd0ff, 0x6f9bff],
    fill: [[0.12, '#f5fbff'], [0.4, '#93cdff'], [0.58, '#1c6fe8'], [0.88, '#cfe9ff']],
  },
  S: {
    light: '#fffbe0', mid: '#ffcf4a', deep: '#ffc233', glow: '#ffb52e', rims: [0xffd27a, 0xffffff],
    fill: [[0.12, '#fffdf0'], [0.4, '#ffe07a'], [0.58, '#e08a00'], [0.88, '#fff0b0']],
  },
  SS: {
    light: '#fff0dc', mid: '#ff8a4a', deep: '#ff6a3d', glow: '#ff4a2b', rims: [0xff8a4a, 0xffd27a],
    fill: [[0.1, '#fff6e6'], [0.36, '#ffb26b'], [0.6, '#e8281c'], [0.9, '#ffc59a']],
  },
  SSS: {
    light: '#ffffff', mid: '#f6a6ff', deep: '#ff9be8', glow: '#c45cff', rims: [0xff5fd0, 0x6f9bff], across: true,
    fill: [
      [0.04, '#ff8fb8'], [0.22, '#ffd88a'], [0.32, '#fffbe0'], [0.46, '#9dffd0'], [0.6, '#8fd6ff'], [0.76, '#b79bff'],
      [0.94, '#ff9be8'],
    ],
  },
};

/** `#rrggbb` at `alpha`. */
export function withAlpha(color: string, alpha: number): string {
  const rgb = Number.parseInt(color.slice(1), 16);
  return `rgba(${rgb >> 16}, ${(rgb >> 8) & 0xff}, ${rgb & 0xff}, ${alpha})`;
}

/** Where each letter starts and what the whole grade covers, in ems from the first letter's start. */
export interface GradeLayout {
  starts: readonly number[];
  left: number;
  right: number;
  /** The capitals' height. */
  cap: number;
}

export function gradeLayout(grade: DungeonGradeLetter): GradeLayout {
  const letters = [...grade] as Glyph[];
  const starts: number[] = [];
  let x = 0;
  for (const letter of letters) {
    starts.push(x / EM);
    x += GLYPHS[letter].advance - (letters.length === 3 ? TRIPLE_PULL : 0);
  }
  const last = letters.length - 1;
  return {
    starts, cap: CAP / EM, left: GLYPHS[letters[0]!].left / EM, right: starts[last]! + GLYPHS[letters[last]!].right / EM,
  };
}

const outlines = new Map<Glyph, Path2D>();
function outline(letter: Glyph): Path2D {
  let path = outlines.get(letter);
  if (path === undefined) outlines.set(letter, path = new Path2D(GLYPHS[letter].path));
  return path;
}

/** Runs `draw` in the glyph units of letter `index` of `grade`, the grade's middle at `cx` and its baseline at `baseline`. */
function inLetter(
  ctx: CanvasRenderingContext2D, grade: DungeonGradeLetter, index: number, cx: number, baseline: number, size: number,
  draw: (path: Path2D, letter: Glyph) => void,
): void {
  const layout = gradeLayout(grade);
  const letter = grade[index] as Glyph;
  ctx.save();
  ctx.translate(cx + (layout.starts[index]! - (layout.left + layout.right) / 2) * size, baseline);
  ctx.scale(size / EM, size / EM);
  draw(outline(letter), letter);
  ctx.restore();
}

/** The glow behind the whole grade: the colour wide, white close by. `size` is the em in pixels. */
export function drawGradeGlow(ctx: CanvasRenderingContext2D, grade: DungeonGradeLetter, cx: number, baseline: number, size: number): void {
  const { glow, light, deep } = GRADE_STYLE[grade];
  for (const [color, blur, alpha] of [[glow, size * 0.16, 0.9], [glow, size * 0.07, 0.8], [light, size * 0.025, 0.75]] as const) {
    for (let i = 0; i < grade.length; i++) {
      inLetter(ctx, grade, i, cx, baseline, size, (path) => {
        ctx.globalAlpha = alpha;
        ctx.shadowColor = color;
        ctx.shadowBlur = blur;
        ctx.fillStyle = deep;
        ctx.fill(path);
      });
    }
  }
}

/** One letter of the grade: its dark edge, the metal fill and the bright line around it. */
export function drawGradeLetter(
  ctx: CanvasRenderingContext2D, grade: DungeonGradeLetter, index: number, cx: number, baseline: number, size: number,
): void {
  const style = GRADE_STYLE[grade];
  inLetter(ctx, grade, index, cx, baseline, size, (path) => {
    ctx.save();
    ctx.translate(22, 26);
    ctx.globalAlpha *= 0.62;
    ctx.fillStyle = '#14062a';
    ctx.fill(path);
    ctx.restore();
    // down the letter with a slight slant, or across it
    const fill = style.across === true
      ? ctx.createLinearGradient(-165, -452, 897, -168)
      : ctx.createLinearGradient(290, -850, 440, 230);
    for (const [at, color] of style.fill) fill.addColorStop(at, color);
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 11;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.stroke(path);
  });
}

/** Numbers 0 to 1 that are the same for the same seed, so a picture looks the same each time it is made. */
export function seeded(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** Rays around (`cx`, `cy`), nothing close to it, strongest at a quarter of `radius` and gone at two thirds. */
export function drawRays(ctx: CanvasRenderingContext2D, grade: DungeonGradeLetter, cx: number, cy: number, radius: number): void {
  const { light, glow } = GRADE_STYLE[grade];
  const random = seeded(11);
  const fade = (color: string, alpha: number): CanvasGradient => {
    const fill = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    for (const [at, share] of [[0, 0], [0.1, 0], [0.26, 1], [0.45, 0.45], [0.68, 0], [1, 0]] as const) {
      fill.addColorStop(at, withAlpha(color, alpha * share));
    }
    return fill;
  };
  const bright = fade(light, 0.2), colored = fade(glow, 0.24);
  const ray = (degrees: number, half: number, fill: CanvasGradient): void => {
    // three wedges, one in the other, for a soft edge
    for (const width of [half, half * 0.62, half * 0.28]) {
      const from = ((degrees - width) * Math.PI) / 180, to = ((degrees + width) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(from) * radius, cy + Math.sin(from) * radius);
      ctx.lineTo(cx + Math.cos(to) * radius, cy + Math.sin(to) * radius);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
  };
  for (let degrees = 4; degrees < 364; degrees += 20) {
    ray(degrees + random() * 4, 1.6 + random() * 1.6, bright);
    ray(degrees + 10 + random() * 4, 2.6 + random() * 2.2, colored);
  }
}

/** The magic ring the characters stand on: an ellipse `rx` by `ry` with a dashed one, a six-pointed star and a small one. */
export function drawRing(ctx: CanvasRenderingContext2D, grade: DungeonGradeLetter, cx: number, cy: number, rx: number, ry: number): void {
  const { mid, glow } = GRADE_STYLE[grade];
  ctx.save();
  const ellipse = (share: number, width: number, dash: number[] = []): void => {
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * share, ry * share, 0, 0, Math.PI * 2);
    ctx.stroke();
  };
  ctx.strokeStyle = mid;
  ctx.shadowColor = glow;
  for (const [blur, wide] of [[rx * 0.045, 2.2], [rx * 0.015, 1]] as const) {
    ctx.shadowBlur = blur;
    const line = (rx / 170) * wide;
    ellipse(1, line);
    ellipse(0.92, line * 3.2, [rx * 0.007, rx * 0.03]);
    ellipse(0.77, line);
    ctx.setLineDash([]);
    for (const turn of [30, 90]) {
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const angle = ((i * 120 + turn) * Math.PI) / 180;
        ctx.lineTo(cx + rx * 0.77 * Math.cos(angle), cy + ry * 0.77 * Math.sin(angle));
      }
      ctx.closePath();
      ctx.stroke();
    }
    ellipse(0.39, line);
  }
  ctx.restore();
}

/** Dust and a few four-pointed sparkles in `box`, `scale` 1 for the picture's 1080 pixels. */
export function drawSparkles(
  ctx: CanvasRenderingContext2D, grade: DungeonGradeLetter, box: { x: number; y: number; width: number; height: number },
  count: number, seed: number, scale = 1,
): void {
  const { mid } = GRADE_STYLE[grade];
  const random = seeded(seed);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = box.x + random() * box.width, y = box.y + random() * box.height;
    const big = random();
    const radius = (1 + big * big * 5) * scale;
    ctx.globalAlpha = 0.25 + random() * 0.75;
    const dot = ctx.createRadialGradient(x, y, 0, x, y, radius * 3);
    dot.addColorStop(0, '#ffffff');
    dot.addColorStop(0.3, withAlpha(mid, 0.9));
    dot.addColorStop(1, withAlpha(mid, 0));
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(x, y, radius * 3, 0, Math.PI * 2);
    ctx.fill();
    if (big <= 0.86) continue;
    const arm = radius * 9;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 2 * scale;
    for (const [dx, dy] of [[arm, 0], [0, arm]] as const) {
      const line = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
      line.addColorStop(0, 'rgba(255, 255, 255, 0)');
      line.addColorStop(0.5, '#ffffff');
      line.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
  }
  ctx.restore();
}
