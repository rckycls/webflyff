// Pet Rebirth (owner 2026-12-16, docs/superpowers/specs/2026-12-16-pet-rebirth-design.md in the outer repo): an S pet goes
// back to D once and climbs again. Each step byte holds both climbs, low 4 bits the first, high 4 the second; a pet is
// reborn when its D byte has a second step (PetRebirthRules.h is the server's side).

import type { PetData } from '@flyffweb/protocol';
import type { Texts } from '../gameData';
import { petGradeTid } from './petStatus';

type Steps = Pick<PetData, 'level' | 'availLevels'>;

/** A reborn pet's shade by rank D to S: jade, azure, violet, crimson, royal gold. */
export const REBORN_COLOURS: Record<1 | 2 | 3 | 4 | 5, readonly [number, number, number]> = {
  1: [52, 224, 140], 2: [58, 170, 255], 3: [176, 96, 255], 4: [255, 52, 72], 5: [232, 184, 62],
};

export function isReborn(pet: Pick<PetData, 'availLevels'>): boolean {
  return ((pet.availLevels[0] ?? 0) >> 4) !== 0;
}

/** The step rolled at `level` (D to S) in the climb the pet is on; 0 for none. */
export function climbStep(pet: Pick<PetData, 'availLevels'>, level: number): number {
  const byte = level >= 1 && level <= 5 ? pet.availLevels[level - 1] ?? 0 : 0;
  return isReborn(pet) ? byte >> 4 : byte & 0x0f;
}

/** A climb's steps: the first from D to S (to the pet's level before rebirth), the second from D to the pet's level. */
export function stepsOf(pet: Steps, climb: 1 | 2): number[] {
  const reborn = isReborn(pet);
  const length = climb === 2 ? (reborn ? pet.level : 0) : reborn ? 5 : pet.level;
  return Array.from({ length }, (_, i) => {
    const byte = pet.availLevels[i] ?? 0;
    return climb === 2 ? byte >> 4 : byte & 0x0f;
  });
}

/** A reborn pet's colour at `level` as 0xrrggbb. */
export function rebornColour(level: number): number {
  const [r, g, b] = REBORN_COLOURS[level as 1 | 2 | 3 | 4 | 5] ?? REBORN_COLOURS[1];
  return (r << 16) | (g << 8) | b;
}

/** The grade as the window and tooltips write it: "D Level" ...; a reborn pet "Lv. D (R)". */
export function petGradeLabel(pet: Steps, texts: Texts): string {
  return isReborn(pet) ? `Lv. ${'DCBAS'[pet.level - 1] ?? ''} (R)` : texts.get(petGradeTid(pet.level))?.text ?? '';
}
