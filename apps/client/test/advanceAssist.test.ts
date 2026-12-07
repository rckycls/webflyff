// custom (owner 2026-12-02): Advance Assist: the skills the Assist may cast (no attack, no Blinkpool) and the lines the
// World's ASSIST_STATE notes give (the event in the low byte, the place in the high byte).
import { describe, expect, it } from 'vitest';
import { ASSIST_COST_LINE, PENYA_LOGOUT_EVENTS, assistCostText, assistNoteText } from '../src/world/assist/advanceAssist';
import { assistUses } from '../src/world/assist/assistDriver';

const skill = (exeTarget: number, useChance = 4) => ({ exeTarget, useChance });

describe('Advance Assist (custom, owner 2026-12-02)', () => {
  it('casts heals, buffs and party skills; never an attack or Blinkpool', () => {
    expect(assistUses(skill(9))).toBe(true); // EXT_ANOTHERWITH: Heal, Haste, Protect
    expect(assistUses(skill(8))).toBe(true); // EXT_ANOTHER: Resurrection
    expect(assistUses(skill(13, 1))).toBe(true); // EXT_TROUPE: Circle Healing, Heal Rain
    expect(assistUses(skill(1, 1))).toBe(true); // EXT_SELFCHGPARAMET: Prevention
    for (const attack of [3, 4, 11, 14, 15, 16, 17, 18]) expect(assistUses(skill(attack))).toBe(false); // Power Fist, Merkaba...
    expect(assistUses(skill(9, 12))).toBe(false); // WUI_TARGETCURSORPTZ: Blinkpool
    expect(assistUses(undefined)).toBe(false);
  });

  it('says why a summon was refused, and where', () => {
    expect(assistNoteText(1)).toBe('Your Assist is ready.');
    expect(assistNoteText(11)).toBe('Summon is not ready yet.');
    expect(assistNoteText(15 | (6 << 8))).toBe('Summon is not allowed here (an instance dungeon).');
    expect(assistNoteText(15 | (10 << 8))).toBe('Summon is not allowed here (a PvP area).');
    expect(assistNoteText(21 | (4 << 8))).toBe('Your Assist was left behind (a party quest dungeon).');
    expect(assistNoteText(22)).toBe('Your Assist died and went back to town. Summon it when ready.');
    expect(assistNoteText(0)).toBeNull();
    expect(assistNoteText(99)).toBeNull();
  });

  // custom (owner 2026-12-08): Advance Assist 3: 100,000 penya a minute, Summon 1,000,000
  it('says what the Assist costs, and why it was refused or logged out for penya', () => {
    expect(assistNoteText(9)).toBe('Your Assist could not be paired: you need 100,000 penya for its first minute.');
    expect(assistNoteText(10)).toBe('Your Assist was summoned (1,000,000 penya).');
    expect(assistNoteText(16)).toBe('Summon refused: it costs 1,000,000 penya.');
    expect(assistNoteText(32)).toBe('Your Assist logged out: you ran out of penya (100,000 a minute).');
    expect([...PENYA_LOGOUT_EVENTS].sort((a, b) => a - b)).toEqual([9, 32]);
    expect(assistCostText('Hero')).toBe('Advance Assist costs 100,000 penya a minute while your Assist is with you, taken from Hero. '
      + 'Summon costs 1,000,000 penya (2 minute cooldown). If you run out of penya, your Assist logs out. Log in?');
    expect(ASSIST_COST_LINE).toContain('100,000 penya a minute');
  });
});
