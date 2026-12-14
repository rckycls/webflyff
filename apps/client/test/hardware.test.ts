import { describe, expect, it } from 'vitest';
import { loadGameOptions } from '../src/world/options/gameOptions';
import { isWeakPc } from '../src/world/options/hardware';

const angle = (gpu: string): string => `ANGLE (Vendor, ${gpu} (0x1) Direct3D11 vs_5_0 ps_5_0, D3D11)`;

describe('the first visit\'s graphics by the machine (2026-12-12, lag batch 1)', () => {
  it('takes processor graphics, few cores and little memory for a weak PC', () => {
    for (const gpu of ['Intel(R) UHD Graphics 620', 'Intel(R) Iris(R) Xe Graphics', 'AMD Radeon(TM) Graphics',
      'AMD Radeon(TM) Vega 8 Graphics', 'AMD Radeon R5 Graphics']) expect(isWeakPc(angle(gpu), 16, 8)).toBe(true);
    for (const gpu of ['NVIDIA GeForce RTX 3060', 'AMD Radeon RX 6600', 'AMD Radeon RX Vega 64', 'Intel(R) Arc(TM) A770 Graphics']) {
      expect(isWeakPc(angle(gpu), 16, 8)).toBe(false);
    }
    expect(isWeakPc('', 4, 8)).toBe(true);
    expect(isWeakPc('', 8, 4)).toBe(true);
    expect(isWeakPc('', 8, undefined)).toBe(false);
  });

  it('starts a weak PC at Balanced and a dense screen without anti-aliasing, but keeps what was chosen', () => {
    expect(loadGameOptions(null, false, { weak: true, pixelRatio: 1 })).toMatchObject({ graphics: 2, antiAliasing: false });
    expect(loadGameOptions(null, false, { weak: false, pixelRatio: 1 })).toMatchObject({ graphics: 4, antiAliasing: true });
    expect(loadGameOptions(null, false, { weak: false, pixelRatio: 2 })).toMatchObject({ graphics: 4, antiAliasing: false });
    const storage = { getItem: () => JSON.stringify({ graphics: 4, antiAliasing: true }) };
    expect(loadGameOptions(storage, false, { weak: true, pixelRatio: 2 })).toMatchObject({ graphics: 4, antiAliasing: true });
  });
});
