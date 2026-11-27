// 2026-11-28 (graphics-presets, custom; docs/superpowers/specs/2026-11-28-graphics-presets-design.md): the Video page's
// Detail, V15's Object Detail (`m_nObjectDetail`) a step lighter so that High keeps today's look. `CMover::Render`
// (MoverRender.cpp:363-384) draws the active mover at full detail and another at level `(int)(m_fDistCamera / fDist)`, at
// most 2, with fDist 20 / 10 / 5 m for High / Middle / Low. Here High draws every character at full detail (custom),
// Middle is V15's High and Low is V15's Middle (its default).

import type { CharacterLevel } from '@flyffweb/scene';
import type { DetailLevel } from '../options/gameOptions';

/** The distance a level lasts, by Detail: High none (always full detail), Middle 20 m, Low 10 m. */
export const DETAIL_STEP_M: readonly [null, 20, 10] = [null, 20, 10];

/** The level a character `cameraDistance` m from the camera is drawn at, with Detail `detail`. */
export function detailLevelOf(cameraDistance: number, detail: DetailLevel): CharacterLevel {
  const step = DETAIL_STEP_M[detail];
  if (step === null) return 0;
  return Math.min(2, Math.max(0, Math.floor(cameraDistance / step))) as CharacterLevel;
}
