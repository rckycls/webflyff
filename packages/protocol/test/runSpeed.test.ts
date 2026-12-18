// custom (owner 2026-12-19): another player's run, as CUser::AddRunSpeed writes it (`src/world/runSpeed.ts`).
import { describe, expect, it } from 'vitest';
import { ArReader, ArWriter, RUN_SPEED_READERS, RunSpeedMessageType, readRunSpeed } from '../src/index';

describe('runSpeed', () => {
  it('reads int GetSpeed x 1000000, under the server\'s snapshot type 0x9A24', () => {
    const bytes = new ArWriter().i32(350_000).toBytes();
    expect(readRunSpeed(new ArReader(bytes))).toEqual({ type: 'runSpeed', speed: 0.35 });
    expect(RunSpeedMessageType.RUN_SPEED).toBe(0x9a24);
    expect(RUN_SPEED_READERS).toEqual([[0x9a24, readRunSpeed]]);
  });
});
