import { describe, expect, it } from 'vitest';
import { BadgeFiles, parseMarks, parsePrefs } from '../src/worldBoss';

const MARKS = [
  'M1\t2\t1000\t11\taccA\tAnn', 'M1\t2\t1001\t12\taccB\tBo',
  'M1\t1\t1002\t21\taccC\tCy', 'M1\t1\t1002\t22\taccD\tDee', 'M1\t1\t1002\t23\taccE\tEd',
  'M1\t1\t1002\t11\taccA\tAnn', // a Slayer is not also a Hunter
  'garbage', 'M1\t9\t1\t5\ta\tX', 'M1\t1\t1\t0\ta\tX', 'M1\t1\t1\t31\ta\t\u0001\u0002', 'M1\t1\t1\t32\ta',
].join('\r\n');

describe('World Boss marks feed', () => {
  it('reads two Slayers and three Hunters, skipping bad lines', () => {
    const r = parseMarks(MARKS);
    expect(r.slayers).toEqual([{ playerId: 11, name: 'Ann' }, { playerId: 12, name: 'Bo' }]);
    expect(r.hunters.map((h) => h.playerId)).toEqual([21, 22, 23]);
  });
  it('keeps control characters out of a name', () => {
    expect(parseMarks('M1\t2\t1\t5\ta\tAn\u0007n\u001b').slayers[0]!.name).toBe('An n');
  });
  it('reads the preferences, a later line winning, "-" as auto', () => {
    const prefs = parsePrefs(['B1\t5\tmvp\t0', 'x', 'B1\t5\thunter\t1', 'B1\t6\t-\t0', 'B1\t7\tnope\t0', 'B1\t8\tslayer\t2'].join('\n'));
    expect(prefs).toEqual([{ playerId: 5, choice: 'hunter', hidden: true }, { playerId: 6, choice: '', hidden: false }]);
  });
  it('gives empty lists for missing files and reads the files once in the ttl', () => {
    let now = 0, reads = 0;
    const files = new BadgeFiles(() => now, 'm', 'p', 10_000, (f) => { reads += 1; return f === 'm' ? MARKS : ''; });
    expect(files.get().slayers).toHaveLength(2);
    expect(files.get().prefs).toEqual([]);
    expect(reads).toBe(2);
    now = 10_001;
    files.get();
    expect(reads).toBe(4);
    expect(new BadgeFiles(() => 0, 'C:\\no\\such\\file', 'C:\\no\\such\\file2').get()).toEqual({ slayers: [], hunters: [], prefs: [] });
  });
});
