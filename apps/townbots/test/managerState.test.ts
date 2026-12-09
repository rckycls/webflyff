// 2026-12-09 (bot service): the manager's state file.
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadState, saveState } from '../src/manager/state';
import type { SavedState } from '../src/manager/state';

let dir = '';
afterEach(() => { if (dir !== '') rmSync(dir, { recursive: true, force: true }); dir = ''; });

const STATE: SavedState = {
  day: '2026-12-09', played: { acc1: 30 }, deaths: { acc1: 2 }, held: ['acc2'], paused: true, vendorsToo: false,
  targets: { peak: 50, night: 30 }, events: [{ at: '2026-12-09T12:00:00.000Z', name: 'Name1', kind: 'died', detail: 'x' }],
  samples: [{ hour: 20, online: 40 }],
};

describe('the state file', () => {
  it('saves and loads the state, with no temporary file left', () => {
    dir = mkdtempSync(join(tmpdir(), 'state-'));
    const file = join(dir, 'manager-state.json');
    saveState(file, STATE);
    saveState(file, { ...STATE, paused: false });
    expect(loadState(file, () => {})).toEqual({ ...STATE, paused: false });
    expect(readdirSync(dir)).toEqual(['manager-state.json']);
  });

  it('gives undefined for a missing file, quietly', () => {
    dir = mkdtempSync(join(tmpdir(), 'state-'));
    const lines: string[] = [];
    expect(loadState(join(dir, 'none.json'), (l) => lines.push(l))).toBeUndefined();
    expect(lines).toEqual([]);
  });

  it('gives undefined for broken JSON or a wrong shape, saying why', () => {
    dir = mkdtempSync(join(tmpdir(), 'state-'));
    const lines: string[] = [];
    writeFileSync(join(dir, 'a.json'), '{"day": "2026-12');
    writeFileSync(join(dir, 'b.json'), '[1, 2]');
    expect(loadState(join(dir, 'a.json'), (l) => lines.push(l))).toBeUndefined();
    expect(loadState(join(dir, 'b.json'), (l) => lines.push(l))).toBeUndefined();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/a\.json/);
  });

  it('fills what an older file lacks', () => {
    dir = mkdtempSync(join(tmpdir(), 'state-'));
    writeFileSync(join(dir, 'c.json'), '{"day": "2026-12-09", "paused": true}');
    expect(loadState(join(dir, 'c.json'), () => {})).toEqual({
      day: '2026-12-09', played: {}, deaths: {}, held: [], paused: true, vendorsToo: false, events: [], samples: [],
    });
  });
});
