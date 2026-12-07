import { describe, expect, it } from 'vitest';
import { ContextRecovery } from '../src/overlay/contextRecovery';

function setup() {
  const canvas = new EventTarget();
  const errors: string[] = [];
  const recovery = new ContextRecovery(canvas, { error: (message) => errors.push(message) });
  const lose = () => canvas.dispatchEvent(new Event('webglcontextlost'));
  const restore = () => canvas.dispatchEvent(new Event('webglcontextrestored'));
  return { recovery, errors, lose, restore };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('ContextRecovery (2026-12-07 white screen)', () => {
  it('is ready before any loss, not while the context is gone', () => {
    const { recovery, lose } = setup();
    expect(recovery.ready()).toBe(true);
    lose();
    expect(recovery.isLost()).toBe(true);
    expect(recovery.ready()).toBe(false);
  });

  it('runs every part again when the context comes back and is ready only once all are over', async () => {
    const { recovery, lose, restore } = setup();
    let finish!: () => void;
    const order: string[] = [];
    recovery.add(() => { order.push('textures'); });
    recovery.add(() => new Promise<void>((resolve) => { order.push('tiles'); finish = resolve; }));
    lose();
    restore();
    expect(order).toEqual(['textures', 'tiles']);
    expect(recovery.isLost()).toBe(false);
    expect(recovery.ready()).toBe(false); // the tiles are still loading
    finish();
    await tick();
    expect(recovery.ready()).toBe(true);
    expect(recovery.restoredCount).toBe(1);
  });

  it('says a failed part on the overlay and is ready again anyway', async () => {
    const { recovery, errors, lose, restore } = setup();
    recovery.add(() => Promise.reject(new Error('tile 3 failed')));
    lose();
    restore();
    await tick();
    expect(errors).toEqual(['after the lost WebGL context: tile 3 failed']);
    expect(recovery.ready()).toBe(true);
  });

  it('does not run a part taken away', async () => {
    const { recovery, lose, restore } = setup();
    let runs = 0;
    const remove = recovery.add(() => { runs++; });
    remove();
    lose();
    restore();
    await tick();
    expect(runs).toBe(0);
  });
});
