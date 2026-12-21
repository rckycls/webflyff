// custom (owner 2026-12-02): Advance Assist: the skills the Assist may cast (no attack, no Blinkpool) and the lines the
// World's ASSIST_STATE notes give (the event in the low byte, the place in the high byte).
import { describe, expect, it } from 'vitest';
import { PENYA_EVENTS, PENYA_LOGOUT_EVENTS, assistCostLine, assistCostText, assistNoteText } from '../src/world/assist/advanceAssist';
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
    // custom (owner 2026-12-12): the main could not pay EX Floor 1's fee for its Assist
    expect(assistNoteText(21 | (12 << 8))).toBe('Your Assist was left behind (EX Floor 1 costs you another 10,000,000 penya for your Assist (EX Floor 2: 20,000,000)).');
    expect(assistNoteText(22)).toBe('Your Assist died and went back to town. Summon it when ready.');
    expect(assistNoteText(0)).toBeNull();
    expect(assistNoteText(99)).toBeNull();
  });

  // custom (owner 2026-12-08, "Advance assist cost: Non vip 100k per minute / Vip 1 80k / Vip 2 60k / Vip 3 40k / Vip 4
  // free"; "Add the designated error messages when using this on their limits"; "Do not include the amounts or limits for
  // other vips. Just specify the limit for the current status of user"): the main's own minute price, Summon 1,000,000
  it('says the main\'s own minute price in the cost box and line, free for VIP 4', () => {
    expect(assistCostText('Hero', 0)).toBe('Advance Assist costs 100,000 penya a minute while your Assist is with you, taken from Hero. '
      + 'Summon costs 1,000,000 penya (2 minute cooldown). If you run out of penya, your Assist logs out. Log in?');
    expect(assistCostText('Hero', 1)).toBe('Advance Assist costs 80,000 penya a minute (VIP 1) while your Assist is with you, taken from Hero. '
      + 'Summon costs 1,000,000 penya (2 minute cooldown). If you run out of penya, your Assist logs out. Log in?');
    expect(assistCostText('Hero', 4)).toBe('Advance Assist is free for VIP 4: no penya a minute while your Assist is with you. '
      + 'Summon costs 1,000,000 penya (2 minute cooldown), taken from Hero. Log in?');
    expect(assistCostLine(0)).toBe('Costs 100,000 penya a minute while your Assist is with you; Summon 1,000,000 penya.');
    expect(assistCostLine(2)).toBe('Costs 60,000 penya a minute (VIP 2) while your Assist is with you; Summon 1,000,000 penya.');
    expect(assistCostLine(3)).toBe('Costs 40,000 penya a minute (VIP 3) while your Assist is with you; Summon 1,000,000 penya.');
    expect(assistCostLine(4)).toBe('Free for VIP 4: no penya a minute while your Assist is with you; Summon 1,000,000 penya.');
    // never another level's price
    for (const level of [0, 1, 2, 3, 4]) {
      const others = [100_000, 80_000, 60_000, 40_000].filter((_, i) => i !== level).map((n) => n.toLocaleString('en-US'));
      for (const text of [assistCostText('Hero', level), assistCostLine(level)]) {
        for (const other of others) expect(text, `${level}: ${other}`).not.toContain(`${other} penya`);
      }
    }
  });

  it('says why the Assist was refused or logged out for penya, with the main\'s own price (the support: no price)', () => {
    expect(assistNoteText(9, 0)).toBe('Your Assist could not be paired. You need 100,000 penya for a minute of Advance Assist.');
    expect(assistNoteText(9, 1)).toBe('Your Assist could not be paired. You need 80,000 penya (VIP 1) for a minute of Advance Assist.');
    expect(assistNoteText(9, 2)).toBe('Your Assist could not be paired. You need 60,000 penya (VIP 2) for a minute of Advance Assist.');
    expect(assistNoteText(9, 4)).toBe('Your Assist could not be paired: not enough penya.');
    expect(assistNoteText(9)).toBe('Your Assist could not be paired: your main did not have enough penya.');
    expect(assistNoteText(10)).toBe('Your Assist was summoned (1,000,000 penya).');
    expect(assistNoteText(16, 3)).toBe('Summon refused: you need 1,000,000 penya to summon your Assist.');
    expect(assistNoteText(16)).toBe('Summon refused: you need 1,000,000 penya to summon your Assist.');
    expect(assistNoteText(32, 0)).toBe('Your Assist logged out: you ran out of penya. You need 100,000 penya for a minute of Advance Assist.');
    expect(assistNoteText(32, 3)).toBe('Your Assist logged out: you ran out of penya. You need 40,000 penya (VIP 3) for a minute of Advance Assist.');
    expect(assistNoteText(32, 4)).toBe('Your Assist logged out: you ran out of penya.');
    expect(assistNoteText(32)).toBe('Your Assist logged out: your main did not have enough penya for the next minute.');
    expect([...PENYA_LOGOUT_EVENTS].sort((a, b) => a - b)).toEqual([9, 32]);
    expect([...PENYA_EVENTS].sort((a, b) => a - b)).toEqual([9, 16, 32]);
  });
});
