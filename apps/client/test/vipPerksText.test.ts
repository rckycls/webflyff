// 2026-11-19 (VIP perks): what the VIP page's tier cards and "Your VIP" line say (src/site/vipPerks.ts).
import { describe, expect, it } from 'vitest';
import { giftLine, tierPerks } from '../src/site/vipPerks';

describe('tierPerks', () => {
  it('lists the star, the Auto Play hours, the gift box, the shop discount and the death rule', () => {
    expect(tierPerks(1, 24)).toEqual([
      'Bronze star by your name', 'Auto Play 24 h a week', 'Gift box every month', '5% off NPC shops', 'Half EXP lost on death',
      'Stat pets get hungry 2x slower, eat feed from the bag by themselves, 4 HP a feed',
      'Dark Ivillis 3 runs a day, Coral Isle 1 a day, Frozen Kebaras and Saint Morning Circus 2 runs a week each',
      'Look into 1 closed dungeon chest before you pick', 'Vendor Stall with 4 items, open 10 h a day', 'Mounts with no cast time',
      'Teleport for 80,000 penya', 'Bag Sort and Penya to Perin 10 uses a day each', 'Advance Assist for 80,000 penya a minute',
    ]);
    const four = tierPerks(4, null).join(' | ');
    expect(four).toContain('20% off NPC shops');
    expect(four).toContain('No EXP lost on death');
    expect(four).toContain('no weekly limit');
    expect(tierPerks(3, 48)).toContain('No EXP lost on death');
  });

  // owner 2026-12-08: the tier's own teleport price, bag button uses and Advance Assist minute price
  it('gives each tier its own teleport price, bag button uses and Advance Assist price', () => {
    expect(tierPerks(2, 36).slice(-3)).toEqual([
      'Teleport for 80,000 penya', 'Bag Sort and Penya to Perin 20 uses a day each', 'Advance Assist for 60,000 penya a minute',
    ]);
    expect(tierPerks(3, 48).slice(-3)).toEqual([
      'Teleport for 50,000 penya', 'Bag Sort and Penya to Perin with no daily limit', 'Advance Assist for 40,000 penya a minute',
    ]);
    expect(tierPerks(4, null).slice(-3)).toEqual([
      'Teleport for 50,000 penya', 'Bag Sort and Penya to Perin with no daily limit', 'Advance Assist for free',
    ]);
  });

  // owner 2026-12-08 ... 12-19: the dungeon runs, the chest peeks, the Vendor Stall and the mounts' cast time
  it('gives each tier its dungeon runs, chest peeks and Vendor Stall, and every VIP mounts with no cast time', () => {
    expect(tierPerks(3, 48)).toEqual(expect.arrayContaining([
      'Dark Ivillis 4 runs a day, Coral Isle 2 a day, Frozen Kebaras and Saint Morning Circus 2 runs a week each',
      'Look into 1 closed dungeon chest before you pick, and see the other chests after', 'Vendor Stall with 12 items, open 18 h a day',
    ]));
    expect(tierPerks(4, null)).toEqual(expect.arrayContaining([
      'Dark Ivillis 4 runs a day, Coral Isle 2 a day, Frozen Kebaras and Saint Morning Circus 3 runs a week each',
      'Look into 2 closed dungeon chests before you pick, and see the other chests after',
      'Vendor Stall with 20 items, open until you close it', 'Mounts with no cast time',
    ]));
    expect(tierPerks(2, 36)).toContain('Vendor Stall with 8 items, open 14 h a day');
  });
});

describe('giftLine', () => {
  it('says where the latest box went (and that mail is kept 15 days), or that it is waiting', () => {
    expect(giftLine(null)).toBeNull();
    const sent = giftLine({ level: 2, createdAt: '2026-11-19T12:00:00Z', sentAt: '2026-11-19T12:03:00Z', characterName: 'Main' })!;
    expect(sent).toMatch(/^Your VIP 2 gift box was sent to Main on /);
    expect(sent).toMatch(/collect it from your in-game mail within 15 days\.$/);
    expect(giftLine({ level: 2, createdAt: '2026-11-19T12:00:00Z', sentAt: null, characterName: null }))
      .toBe('Your VIP 2 gift box is waiting: it goes by in-game mail to your character within 5 minutes once you have one.');
    expect(giftLine({ level: 2, createdAt: '2026-11-19T12:00:00Z', sentAt: '2026-11-19T12:03:00Z', characterName: null, cancelled: true }))
      .toBe('Your VIP 2 gift box was cancelled.');
  });
});
