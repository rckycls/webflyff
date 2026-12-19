import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { gameText, loadSettings, parseSettings } from '../src/settings';
import { BEHAVIOUR, behaviour } from './fakeBehaviour';
import { SCHEDULE } from './fakeSchedule';

/** A small valid settings object with made-up data (the real roster is private): two regions, a field and a shop one. */
function valid(): Record<string, any> {
  return {
    gatewayConfig: 'C:/game/gateway.config.json',
    assetsDir: 'C:/game/dist/assets',
    logFile: 'C:/game/logs/bots.log',
    regions: {
      a: {
        roleTargets: { farming: 1, wandering: 1, upgrading: 0, shop: 0, afk: 0 },
        places: {
          town: [[10, 0, 10], [20, 0, 20]],
          lodestar: [0, 0, 0],
          upgradeNpc: { pos: [5, 0, 5], npcId: 'MaFl_Upgrade' },
          shopSpots: [],
          spots: [{ id: 'north', center: [100, 0, 100], radius: 15, kinds: [20], minLevel: 1, maxLevel: 14, route: 'north' }],
          routes: { north: [[10, 0, 10], [100, 0, 100]] },
        },
      },
      b: {
        roleTargets: { farming: 0, wandering: 0, upgrading: 0, shop: 1, afk: 0 },
        places: { town: [[500, 0, 500]], lodestar: [510, 0, 510], shopSpots: [[520, 0, 520]], spots: [], routes: {} },
      },
    },
    bots: [
      { account: 'testbot01', password: 'pw-one-1', bankPin: '1234', name: 'Abcd', home: 'a', group: 'rookie', level: 9, job: 0, look: { sex: 0, hair: 1, face: 2 } },
      { account: 'testbot02', password: 'pw-two-2', bankPin: '4321', name: 'Efgh', home: 'a', group: 'first', level: 16, job: 1, look: { sex: 1, hair: 0, face: 0 } },
      { account: 'testbot03', password: 'pw-three', bankPin: '1111', name: 'Ijkl', home: 'b', group: 'veteran', level: 65, job: 6, look: { sex: 0, hair: 3, face: 1 } },
    ],
    replies: ['hello!', 'hi there'],
    items: { potions: [2000], upgrade: { materials: [3000], spares: [4000] }, shop: [{ itemId: 2000, price: 100 }], shopTitles: ['Potions here'] },
  };
}

describe('parseSettings', () => {
  it('takes a valid object, with the default port', () => {
    const s = parseSettings(valid());
    expect(s.bots).toHaveLength(3);
    expect(s.bots[2]!.home).toBe('b');
    expect(s.listenPort).toBe(8095);
    expect(s.regions.a!.places.spots[0]!.route).toBe('north');
    expect(s.regions.b!.places.upgradeNpc).toBeUndefined();
    expect(s.regions.b!.roleTargets.shop).toBe(1);
    expect(s.items.shop[0]).toEqual({ itemId: 2000, price: 100 });
  });

  it('takes a hero at 129 with a hero job', () => {
    const v = valid();
    Object.assign(v.bots[2], { group: 'hero', level: 129, job: 24 });
    expect(parseSettings(v).bots[2]!.group).toBe('hero');
  });

  const broken: Array<[string, (v: Record<string, any>) => void, RegExp]> = [
    ['no bots', (v) => { v.bots = []; }, /bots/],
    ['one account twice', (v) => { v.bots[1].account = 'TESTBOT01'; }, /bots\[1\]\.account/],
    ['a name the game refuses', (v) => { v.bots[0].name = 'ab'; }, /bots\[0\]\.name/],
    ['a veteran below 61', (v) => { v.bots[2].level = 60; }, /bots\[2\]\.level/],
    ['a first job at 15 (the game makes it a Vagrant)', (v) => { v.bots[1].level = 15; }, /bots\[1\]\.level/],
    ['a rookie with a job', (v) => { v.bots[0].job = 1; }, /bots\[0\]\.job/],
    ['a veteran with a first job', (v) => { v.bots[2].job = 3; }, /bots\[2\]\.job/],
    ['a hero at level 120', (v) => { Object.assign(v.bots[2], { group: 'hero', level: 120, job: 24 }); }, /bots\[2\]\.level/],
    ['a hero with a second job', (v) => { Object.assign(v.bots[2], { group: 'hero', level: 129, job: 6 }); }, /bots\[2\]\.job/],
    ['a bot whose home is no region', (v) => { v.bots[0].home = 'c'; }, /bots\[0\]\.home/],
    ['no regions', (v) => { v.regions = {}; }, /regions/],
    ["a region's targets over its bots", (v) => { v.regions.b.roleTargets.afk = 1; }, /regions\.b\.roleTargets/],
    ['a shop target where there are no shop spots', (v) => { Object.assign(v.regions.a.roleTargets, { wandering: 0, shop: 1 }); }, /regions\.a\.roleTargets\.shop/],
    ['a farming target where there are no field spots', (v) => { Object.assign(v.regions.b.roleTargets, { shop: 0, farming: 1 }); }, /regions\.b\.roleTargets\.farming/],
    ['an upgrading target where there is no upgrade NPC', (v) => { Object.assign(v.regions.b.roleTargets, { shop: 0, upgrading: 1 }); }, /regions\.b\.roleTargets\.upgrading/],
    ['a gear item also in the shop', (v) => { v.items.gear = [2000]; }, /items\.gear/],
    ['no replies', (v) => { v.replies = []; }, /replies/],
    ['a spot whose route is missing', (v) => { v.regions.a.places.spots[0].route = 'south'; }, /regions\.a\.places\.spots\[0\]\.route/],
    ['a shop price of 0', (v) => { v.items.shop[0].price = 0; }, /items\.shop\[0\]\.price/],
  ];
  for (const [what, breakIt, path] of broken) {
    it(`refuses ${what}, naming the place`, () => {
      const v = valid();
      breakIt(v);
      expect(() => parseSettings(v)).toThrow(path);
    });
  }
});

describe('loadSettings', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("reads each region's places, the items and the replies from files beside it", () => {
    dir = mkdtempSync(join(tmpdir(), 'bots-'));
    const v = valid();
    writeFileSync(join(dir, 'a.json'), JSON.stringify(v.regions.a.places));
    writeFileSync(join(dir, 'items.json'), JSON.stringify(v.items));
    writeFileSync(join(dir, 'replies.txt'), 'hello!\r\n\r\nhi there\n');
    v.regions.a.places = 'a.json';
    v.items = 'items.json';
    v.replies = 'replies.txt';
    writeFileSync(join(dir, 'bots.json'), JSON.stringify(v));
    const s = loadSettings(join(dir, 'bots.json'));
    expect(s.regions.a!.places.town).toHaveLength(2);
    expect(s.regions.b!.places.town).toHaveLength(1);
    expect(s.items.potions).toEqual([2000]);
    expect(s.replies).toEqual(['hello!', 'hi there']);
  });

  it('takes MP and FP potion lists for the hunters\' skills (none when not given)', () => {
    const v = valid();
    v.items.mpPotions = [2535, 2531];
    v.items.fpPotions = [2548];
    const s = parseSettings(v);
    expect(s.items.mpPotions).toEqual([2535, 2531]);
    expect(s.items.fpPotions).toEqual([2548]);
    expect(parseSettings(valid()).items.mpPotions).toEqual([]);
  });
});

describe('names and renames', () => {
  const WORDS = { names: ['Zorbin', 'plimo'], words: ['Trelk', 'mubo'], first: ['Yoff', 'dree'], second: ['Vask', 'kesh'] };

  it('are optional: no word lists, no rename scroll, no early rename', () => {
    const s = parseSettings(valid());
    expect(s.names).toBeUndefined();
    expect(s.items.renameScroll).toBeUndefined();
    expect(s.bots[0]!.renameSoon).toBe(false);
  });

  it('takes word lists, a rename scroll and bots that rename soon', () => {
    const v = valid();
    v.names = WORDS;
    v.items.renameScroll = 5000;
    v.bots[0].renameSoon = true;
    const s = parseSettings(v);
    expect(s.names!.words).toEqual(['Trelk', 'mubo']);
    expect(s.items.renameScroll).toBe(5000);
    expect(s.bots[0]!.renameSoon).toBe(true);
  });

  const broken: Array<[string, (v: Record<string, any>) => void, RegExp]> = [
    ['a word with a digit', (v) => { v.names = { ...WORDS, words: ['Trel9'] }; }, /names\.words\[0\]/],
    ['a word with a space', (v) => { v.names = { ...WORDS, first: ['Yoff Dree'] }; }, /names\.first\[0\]/],
    ['a name under 4 letters (the game takes 4 to 16)', (v) => { v.names = { ...WORDS, names: ['Zor'] }; }, /names\.names\[0\]/],
    ['no words', (v) => { v.names = { ...WORDS, words: [] }; }, /names\.words/],
    ['no second words', (v) => { v.names = { ...WORDS, second: [] }; }, /names\.second/],
    ['the old word lists', (v) => { v.names = { adjectives: ['Zorby'], nouns: ['Trel'], titles: ['Yoff'] }; }, /names\.names/],
    ['a rename scroll that is gear', (v) => { v.items.renameScroll = 6000; v.items.gear = [6000]; }, /items\.renameScroll/],
    ['renameSoon that is not true or false', (v) => { v.bots[0].renameSoon = 'yes'; }, /bots\[0\]\.renameSoon/],
  ];
  for (const [what, breakIt, path] of broken) {
    it(`refuses ${what}, naming the place`, () => {
      const v = valid();
      breakIt(v);
      expect(() => parseSettings(v)).toThrow(path);
    });
  }

  it('reads the word lists from a file beside it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bots-'));
    try {
      const v = valid();
      writeFileSync(join(dir, 'words.json'), JSON.stringify(WORDS));
      v.names = 'words.json';
      writeFileSync(join(dir, 'bots.json'), JSON.stringify(v));
      expect(loadSettings(join(dir, 'bots.json')).names!.first).toEqual(['Yoff', 'dree']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the stock file', () => {
  it('is optional, and a path when given', () => {
    const v = valid();
    expect(parseSettings(v).stockFile).toBeUndefined();
    v.stockFile = 'C:/game/stock.json';
    expect(parseSettings(v).stockFile).toBe('C:/game/stock.json');
  });
});

describe('areas, NPC stops and route variants (2026-12-09, part 2)', () => {
  it('takes areas, NPC stops and route variants', () => {
    const v = valid();
    expect(parseSettings(v).regions.a!.places.areas).toBeUndefined();
    Object.assign(v.regions.a.places, {
      areas: [{ name: 'plaza', minX: 0, maxX: 50, minZ: -10, maxZ: 40 }],
      npcs: [{ pos: [5, 0, 6], kind: 'buff' }, { pos: [7, 0, 8], kind: 'shop' }, { pos: [9, 0, 9], kind: 'other' }],
      routeVariants: { north: [[[10, 0, 10], [50, 0, 70], [100, 0, 100]], [[10, 0, 10], [100, 0, 100]]] },
    });
    const p = parseSettings(v).regions.a!.places;
    expect(p.areas).toEqual([{ name: 'plaza', minX: 0, maxX: 50, minZ: -10, maxZ: 40 }]);
    expect(p.npcs).toEqual([{ pos: [5, 0, 6], kind: 'buff' }, { pos: [7, 0, 8], kind: 'shop' }, { pos: [9, 0, 9], kind: 'other' }]);
    expect(p.routeVariants?.north).toHaveLength(2);
  });

  const box = (name: string, minX = 0, maxX = 10) => ({ name, minX, maxX, minZ: 0, maxZ: 10 });
  const broken: Array<[string, (p: Record<string, any>) => void, string]> = [
    ['an area with minX at maxX or above', (p) => { p.areas = [box('x', 10, 10)]; }, 'places.areas[0]'],
    ['an area with minZ above maxZ', (p) => { p.areas = [{ ...box('x'), minZ: 5, maxZ: 1 }]; }, 'places.areas[0]'],
    ['two areas of one name', (p) => { p.areas = [box('x'), box('x', 20, 30)]; }, 'places.areas[1].name'],
    ['an NPC stop of an unknown kind', (p) => { p.npcs = [{ pos: [1, 0, 1], kind: 'inn' }]; }, 'places.npcs[0].kind'],
    ['a route variant of fewer than 2 points', (p) => { p.routeVariants = { north: [[[1, 0, 1]]] }; }, 'places.routeVariants.north[0]'],
    ['variants of a route not in routes', (p) => { p.routeVariants = { south: [[[1, 0, 1], [2, 0, 2]]] }; }, 'places.routeVariants.south'],
  ];
  for (const [what, breakIt, where] of broken) {
    it(`refuses ${what}, naming the place`, () => {
      const v = valid();
      breakIt(v.regions.a.places);
      expect(() => parseSettings(v)).toThrow(where);
    });
  }
});

describe('town links', () => {
  it('must name places the town has', () => {
    const v = valid();
    v.regions.a.places.townLinks = [['town[0]', 'town[1]']];
    expect(parseSettings(v).regions.a!.places.townLinks).toEqual([['town[0]', 'town[1]']]);
    v.regions.a.places.townLinks = [['town[0]', 'town[9]']];
    expect(() => parseSettings(v)).toThrow(/regions\.a\.places\.townLinks\[0\]/);
  });

  it('may name the revival points (2026-11-24), which must be points', () => {
    const v = valid();
    v.regions.a.places.revival = [[1, 2, 3], [4, 5, 6]];
    v.regions.a.places.townLinks = [['revival[0]', 'revival[1]'], ['revival[1]', 'town[0]']];
    const places = parseSettings(v).regions.a!.places;
    expect(places.revival).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect(places.townLinks).toEqual([['revival[0]', 'revival[1]'], ['revival[1]', 'town[0]']]);
    v.regions.a.places.revival = [[1, 2]];
    expect(() => parseSettings(v)).toThrow(/regions.a.places.revival/);
  });

  it('cannot name an upgrade NPC a region has not', () => {
    const v = valid();
    v.regions.b.places.townLinks = [['town[0]', 'upgradeNpc']];
    expect(() => parseSettings(v)).toThrow(/regions\.b\.places\.townLinks\[0\]/);
  });
});

describe('fixed roles (2026-11-24: 120 bots, each with its own role)', () => {
  const fixed = (): Record<string, any> => {
    const v = valid();
    Object.assign(v.bots[0], { role: 'hunter', spots: ['north'] });
    Object.assign(v.bots[1], { role: 'patrol' });
    Object.assign(v.bots[2], { role: 'vendor', shopSpot: 0, title: 'test shop', rename: false, stock: 'mats' });
    v.items.vendorStock = { mats: [{ itemId: 9001, count: 50, price: 1000 }] };
    delete v.regions.a.roleTargets;
    delete v.regions.b.roleTargets;
    return v;
  };

  it("takes a fixed role for each bot, with a hunter's spots and a vendor's spot, title and stock", () => {
    const s = parseSettings(fixed());
    expect(s.bots.map((b) => b.role)).toEqual(['hunter', 'patrol', 'vendor']);
    expect(s.bots[0]!.spots).toEqual(['north']);
    expect(s.bots[2]).toMatchObject({ shopSpot: 0, title: 'test shop', rename: false, stock: 'mats' });
    expect(s.bots[0]!.rename).toBe(true);
    expect(s.regions.a!.roleTargets).toEqual({ farming: 0, wandering: 0, upgrading: 0, shop: 0, afk: 0, giants: 0 });
  });

  it("takes the vendors' own stock lists (2026-11-24): item, count and price; none when not given", () => {
    expect(parseSettings(fixed()).items.vendorStock).toEqual({ mats: [{ itemId: 9001, count: 50, price: 1000 }] });
    expect(parseSettings(valid()).items.vendorStock).toEqual({});
  });

  it("takes how the vendors play their shops (2026-12-09): markup, retitle and move odds, titles by stock list; none when not given", () => {
    const v = fixed();
    v.items.vendorPlay = { markup: [1.5, 2.5], retitle: 0.3, move: 0.2 };
    v.items.vendorTitles = { mats: ['made up one', 'made up two'] };
    const s = parseSettings(v);
    expect(s.items.vendorPlay).toEqual({ markup: [1.5, 2.5], retitle: 0.3, move: 0.2 });
    expect(s.items.vendorTitles).toEqual({ mats: ['made up one', 'made up two'] });
    expect(parseSettings(fixed()).items.vendorPlay).toBeUndefined();
    expect(parseSettings(fixed()).items.vendorTitles).toEqual({});
  });

  it('takes what the bots say (2026-11-24): shouts, Vietnamese shouts and small talk, the Full Shout item; none when not given', () => {
    const v = fixed();
    v.talk = { shouts: ['shout one'], viShouts: ['shout two'], viLines: ['line three'], fullShout: 9002 };
    expect(parseSettings(v).talk).toEqual({ shouts: ['shout one'], viShouts: ['shout two'], viLines: ['line three'], fullShout: 9002 });
    expect(parseSettings(fixed()).talk).toBeUndefined();
    // 2026-11-24: how often a shout comes, in seconds, when given
    v.talk = { shouts: ['shout one'], viShouts: [], viLines: [], shoutEverySeconds: [40, 100] };
    expect(parseSettings(v).talk!.shoutEverySeconds).toEqual([40, 100]);
    v.talk = { shouts: ['shout one'], viShouts: [], viLines: [], shoutEverySeconds: [100, 40] };
    expect(() => parseSettings(v)).toThrow(/talk.shoutEverySeconds/);
  });

  it('takes the rest of a bot: its party, support, language and shouts', () => {
    const v = fixed();
    Object.assign(v.bots[0], { party: 'p1', support: true, lang: 'vi', shout: true });
    expect(parseSettings(v).bots[0]).toMatchObject({ party: 'p1', support: true, lang: 'vi', shout: true });
    expect(parseSettings(fixed()).bots[1]).toMatchObject({ support: false, shout: false });
  });

  it("takes a region's world, the Blinkwing back to it, and how many bots a spot holds", () => {
    const v = fixed();
    Object.assign(v.regions.a, { world: 203, arriveItem: 4811 });
    v.regions.a.places.spots[0].max = 5;
    const s = parseSettings(v);
    expect(s.regions.a).toMatchObject({ world: 203, arriveItem: 4811 });
    expect(s.regions.a!.places.spots[0]!.max).toBe(5);
    expect(s.regions.b!.world).toBe(1);
    expect(parseSettings(valid()).regions.a!.places.spots[0]!.max).toBe(2);
  });

  it('a region where nobody stands in town may have no town points', () => {
    const v = fixed();
    Object.assign(v.bots[1], { role: 'hunter', spots: ['north'] });
    v.regions.a.places.town = [];
    expect(() => parseSettings(v)).not.toThrow();
  });

  const broken: Array<[string, (v: Record<string, any>) => void, RegExp]> = [
    ['an unknown role', (v) => { v.bots[1].role = 'dancer'; }, /bots\[1\]\.role/],
    ['a hunter with no spots', (v) => { delete v.bots[0].spots; }, /bots\[0\]\.spots/],
    ["a hunter's spot from another region", (v) => { v.bots[0].spots = ['south']; }, /bots\[0\]\.spots\[0\]/],
    ['a vendor with no shop spot', (v) => { delete v.bots[2].shopSpot; }, /bots\[2\]\.shopSpot/],
    ['a vendor shop spot out of range', (v) => { v.bots[2].shopSpot = 5; }, /bots\[2\]\.shopSpot/],
    ['two vendors on one shop spot', (v) => { v.bots.push({ ...v.bots[2], account: 'testbot04', name: 'Mnop' }); }, /bots\[3\]\.shopSpot/],
    ['a patrol bot where there are no town points', (v) => { v.regions.a.places.town = []; }, /bots\[1\]\.role/],
    ['a language other than vi', (v) => { v.bots[0].lang = 'fr'; }, /bots\[0\]\.lang/],
    ['role targets beyond the bots without a fixed role', (v) => { v.regions.a.roleTargets = { farming: 1, wandering: 0, upgrading: 0, shop: 0, afk: 0 }; }, /regions\.a\.roleTargets/],
    ['a world that is not a whole number', (v) => { v.regions.a.world = 'x'; }, /regions\.a\.world/],
    ['a shop title over 30 characters', (v) => { v.bots[2].title = 'x'.repeat(31); }, /bots\[2\]\.title/],
    ['a stock list that items.vendorStock does not have', (v) => { v.bots[2].stock = 'cards'; }, /bots\[2\]\.stock/],
    ['a stock price of 0', (v) => { v.items.vendorStock.mats[0].price = 0; }, /items\.vendorStock\.mats\[0\]\.price/],
    ['a stock count of 0', (v) => { v.items.vendorStock.mats[0].count = 0; }, /items\.vendorStock\.mats\[0\]\.count/],
    ['a markup whose low end is above its high end', (v) => { v.items.vendorPlay = { markup: [3, 2], retitle: 0, move: 0 }; }, /items\.vendorPlay\.markup/],
    ['a markup of 0', (v) => { v.items.vendorPlay = { markup: [0, 2], retitle: 0, move: 0 }; }, /items\.vendorPlay\.markup/],
    ['retitle odds above 1', (v) => { v.items.vendorPlay = { markup: [1, 2], retitle: 1.5, move: 0 }; }, /items\.vendorPlay\.retitle/],
    ['move odds below 0', (v) => { v.items.vendorPlay = { markup: [1, 2], retitle: 0, move: -0.1 }; }, /items\.vendorPlay\.move/],
    ['titles for a stock list items.vendorStock does not have', (v) => { v.items.vendorTitles = { cards: ['made up'] }; }, /items\.vendorTitles\.cards/],
    ['a vendor title over 30 characters', (v) => { v.items.vendorTitles = { mats: ['x'.repeat(31)] }; }, /items\.vendorTitles\.mats\[0\]/],
    ['a vendor title the game cannot show', (v) => { v.items.vendorTitles = { mats: ['\u0103n c\u01a1m'] }; }, /items\.vendorTitles\.mats\[0\]/],
    ['a line the game cannot send', (v) => { v.talk = { shouts: ['\u0103n c\u01a1m'], viShouts: [], viLines: [] }; }, /talk\.shouts\[0\]/],
    ['a shout over 100 characters', (v) => { v.talk = { shouts: ['x'.repeat(101)], viShouts: [], viLines: [] }; }, /talk\.shouts\[0\]/],
  ];
  for (const [what, breakIt, path] of broken) {
    it(`refuses ${what}, naming the place`, () => {
      const v = fixed();
      breakIt(v);
      expect(() => parseSettings(v)).toThrow(path);
    });
  }
});

describe('the kinds of bots added with the 150 (neutral test data)', () => {
  const lt = (): Record<string, any> => ({ shouts: ['hey all'], lines: ['hello'], replies: ['hi'], deaths: ['ouch'], kills: ['got it'], scripts: [] });
  const script = (): Record<string, any> => ({ speakers: 2, lines: [{ who: 0, text: 'a' }, { who: 1, text: 'b' }, { who: 0, text: 'c' }] });
  const withTalk = (v: Record<string, any>, langs: Record<string, any>): void => {
    v.talk = { shouts: ['s'], viShouts: ['v'], viLines: ['w'], langs };
  };

  it("takes lang th, pt and en, and refuses 'xx'", () => {
    for (const lang of ['th', 'pt', 'en']) {
      const v = valid();
      v.bots[0].lang = lang;
      expect(parseSettings(v).bots[0]!.lang).toBe(lang);
    }
    const v = valid();
    v.bots[0].lang = 'xx';
    expect(() => parseSettings(v)).toThrow(/bots\[0\]\.lang/);
  });

  it("takes role 'giants' for a region with spots, and refuses it for one without", () => {
    const v = valid();
    v.bots[0].role = 'giants';
    v.regions.a.roleTargets.wandering = 0;
    expect(parseSettings(v).bots[0]!.role).toBe('giants');
    const w = valid();
    w.bots[2].role = 'giants';
    expect(() => parseSettings(w)).toThrow(/bots\[2\]\.role/);
  });

  it('parses an entry; refuses an empty walk and tower floor 6', () => {
    const v = valid();
    v.regions.a.entry = { walk: [[1, 2, 3], [4, 5, 6]], towerFloor: 5 };
    expect(parseSettings(v).regions.a!.entry).toEqual({ walk: [[1, 2, 3], [4, 5, 6]], towerFloor: 5 });
    v.regions.a.entry = { walk: [[1, 2, 3]] };
    expect(parseSettings(v).regions.a!.entry).toEqual({ walk: [[1, 2, 3]] });
    v.regions.a.entry = { walk: [] };
    expect(() => parseSettings(v)).toThrow(/regions\.a\.entry\.walk/);
    v.regions.a.entry = { walk: [[1, 2, 3]], towerFloor: 6 };
    expect(() => parseSettings(v)).toThrow(/regions\.a\.entry\.towerFloor/);
  });

  it('parses exits; refuses minX above maxX', () => {
    const v = valid();
    v.regions.a.places.exits = [{ minX: 0, maxX: 5, minZ: 1, maxZ: 2 }];
    expect(parseSettings(v).regions.a!.places.exits).toEqual([{ minX: 0, maxX: 5, minZ: 1, maxZ: 2 }]);
    v.regions.a.places.exits = [{ minX: 6, maxX: 5, minZ: 1, maxZ: 2 }];
    expect(() => parseSettings(v)).toThrow(/regions\.a\.places\.exits\[0\]/);
  });

  it('parses per-language talk with scripts', () => {
    const v = valid();
    withTalk(v, { th: { ...lt(), scripts: [script(), { speakers: 3, lines: [{ who: 0, text: 'a' }, { who: 1, text: 'b' }, { who: 2, text: 'c' }] }] } });
    const t = parseSettings(v).talk!.langs!.th!;
    expect(t.scripts).toHaveLength(2);
    expect(t.kills).toEqual(['got it']);
  });

  it('refuses a script with 2 lines, who 2 in a 2-speaker script, and a silent speaker', () => {
    const v = valid();
    withTalk(v, { th: { ...lt(), scripts: [{ speakers: 2, lines: [{ who: 0, text: 'a' }, { who: 1, text: 'b' }] }] } });
    expect(() => parseSettings(v)).toThrow(/talk\.langs\.th\.scripts\[0\]\.lines/);
    const w = valid();
    const s = script();
    s.lines[1].who = 2;
    withTalk(w, { th: { ...lt(), scripts: [s] } });
    expect(() => parseSettings(w)).toThrow(/talk\.langs\.th\.scripts\[0\]\.lines\[1\]\.who/);
    const x = valid();
    withTalk(x, { pt: { ...lt(), scripts: [{ speakers: 3, lines: [{ who: 0, text: 'a' }, { who: 1, text: 'b' }, { who: 0, text: 'c' }] }] } });
    expect(() => parseSettings(x)).toThrow(/talk\.langs\.pt\.scripts\[0\]\.lines/);
  });

  it('refuses Thai script in a line, naming the line; and an emoji title', () => {
    const v = valid();
    const t = lt();
    t.lines = ['สวัสดี'];
    withTalk(v, { th: t });
    expect(() => parseSettings(v)).toThrow('talk.langs.th.lines[0]');
    const w = valid();
    w.bots[0].title = 'Shop \u{1F600}';
    expect(() => parseSettings(w)).toThrow(/bots\[0\]\.title/);
  });

  it('accepts accented Latin text and refuses controls', () => {
    expect(gameText('não, á é ç')).toBe(true);
    expect(gameText('plain ’ text')).toBe(true);
    expect(gameText('tab\t')).toBe(false);
    expect(gameText('ส')).toBe(false);
    const v = valid();
    v.replies = ['não, á é ç'];
    expect(parseSettings(v).replies).toEqual(['não, á é ç']);
    v.replies = ['ส'];
    expect(() => parseSettings(v)).toThrow(/replies\[0\]/);
  });
});

describe('giants role target', () => {
  it('must be 0 where a region has no spots', () => {
    const v = valid();
    v.regions.b.roleTargets.giants = 1;
    expect(() => parseSettings(v)).toThrow(/regions\.b\.roleTargets\.giants/);
  });
});

describe('talk settings of 2026-12-02 (fewer buy/sell shouts, more talk close by, Party Finder whispers)', () => {
  const lt = (): Record<string, any> => ({ shouts: ['lf party'], lines: ['hello'], replies: ['hi'], deaths: ['ouch'], kills: ['got it'], scripts: [] });

  it('takes trade shouts, their share, chat languages, the wait after a talk and Party Finder whispers', () => {
    const v = valid();
    v.talk = {
      shouts: ['s'], viShouts: [], viLines: [], tradeShouts: ['S> sun'], tradeShare: 0.05, chatLangs: ['tl', 'tl', 'en'],
      scriptWaitSeconds: [240, 480], partyNo: ['sorry, full'],
      langs: { tl: { ...lt(), tradeShouts: ['WTS'], partyNo: ['pasensya'] }, en: lt() },
    };
    const t = parseSettings(v).talk!;
    expect(t.tradeShouts).toEqual(['S> sun']);
    expect(t.tradeShare).toBe(0.05);
    expect(t.chatLangs).toEqual(['tl', 'tl', 'en']);
    expect(t.scriptWaitSeconds).toEqual([240, 480]);
    expect(t.partyNo).toEqual(['sorry, full']);
    expect(t.langs!.tl!.tradeShouts).toEqual(['WTS']);
    expect(t.langs!.tl!.partyNo).toEqual(['pasensya']);
    expect(t.langs!.en!.tradeShouts).toBeUndefined();
  });

  it('none of them is needed: a file of before reads as before', () => {
    const v = valid();
    v.talk = { shouts: ['s'], viShouts: [], viLines: [], langs: { en: lt() } };
    const t = parseSettings(v).talk!;
    expect(t).toEqual({ shouts: ['s'], viShouts: [], viLines: [], langs: { en: { ...lt() } } });
  });

  it('refuses a share above 1, vi or a language without talk in chatLangs, and a wait from more to less', () => {
    const base = () => { const v = valid(); v.talk = { shouts: ['s'], viShouts: [], viLines: [], langs: { en: lt() } }; return v; };
    const a = base(); a.talk.tradeShare = 1.5;
    expect(() => parseSettings(a)).toThrow(/talk\.tradeShare/);
    const b = base(); b.talk.chatLangs = ['vi'];
    expect(() => parseSettings(b)).toThrow(/talk\.chatLangs\[0\]/);
    const c = base(); c.talk.chatLangs = ['en', 'th'];
    expect(() => parseSettings(c)).toThrow(/talk\.chatLangs\[1\]/);
    const d = base(); d.talk.scriptWaitSeconds = [600, 300];
    expect(() => parseSettings(d)).toThrow(/talk\.scriptWaitSeconds/);
    const e = base(); e.talk.langs.en.tradeShouts = ['x'.repeat(101)];
    expect(() => parseSettings(e)).toThrow(/talk\.langs\.en\.tradeShouts\[0\]/);
  });
});

describe('talk settings of 2026-12-02, round 2 (fewer dialogs, advanced bot parties)', () => {
  const lt = (): Record<string, any> => ({ shouts: ['lf party'], lines: ['hello'], replies: ['hi'], deaths: ['ouch'], kills: ['got it'], scripts: [] });
  const base = () => {
    const v = valid();
    v.bots[0].party = 'p1';
    v.bots[1].party = 'p1';
    v.talk = { shouts: ['s'], viShouts: [], viLines: [], chatLangs: ['en'], langs: { en: lt() } };
    return v;
  };

  it('takes the chat share, the small-talk wait, the reaction chance and the party names', () => {
    const v = base();
    Object.assign(v.talk, { chatShare: 0.4, lineWaitSeconds: [1200, 2400], reactChance: 0.5, partyNames: { p1: 'WildCards7' } });
    const t = parseSettings(v).talk!;
    expect(t.chatShare).toBe(0.4);
    expect(t.lineWaitSeconds).toEqual([1200, 2400]);
    expect(t.reactChance).toBe(0.5);
    expect(t.partyNames).toEqual({ p1: 'WildCards7' });
    expect(parseSettings(base()).talk!.partyNames).toBeUndefined();
  });

  it('takes talkShare from 0 to 1 (2026-12-20)', () => {
    const v = base();
    Object.assign(v.talk, { talkShare: 0.1 });
    expect(parseSettings(v).talk!.talkShare).toBe(0.1);
    Object.assign(v.talk, { talkShare: 2 });
    expect(() => parseSettings(v)).toThrow(/talk\.talkShare/);
  });

  it('refuses shares out of 0-1, a party name the party window would refuse, one twice, and one for no party', () => {
    const broken: Array<[(t: Record<string, any>) => void, RegExp]> = [
      [(t) => { t.chatShare = -0.1; }, /talk\.chatShare/],
      [(t) => { t.reactChance = 2; }, /talk\.reactChance/],
      [(t) => { t.lineWaitSeconds = [2400, 1200]; }, /talk\.lineWaitSeconds/],
      [(t) => { t.partyNames = { p1: 'Wild Cards' }; }, /talk\.partyNames\.p1/],
      [(t) => { t.partyNames = { p1: '7Cards' }; }, /talk\.partyNames\.p1/],
      [(t) => { t.partyNames = { p1: 'abc' }; }, /talk\.partyNames\.p1/],
      [(t) => { t.partyNames = { p1: 'x'.repeat(17) }; }, /talk\.partyNames\.p1/],
      [(t) => { t.partyNames = { p1: 'WildCards', p2: 'wildcards' }; }, /talk\.partyNames\.p2/],
      [(t) => { t.partyNames = { p9: 'WildCards' }; }, /talk\.partyNames\.p9.*no party/],
    ];
    for (const [breakIt, error] of broken) {
      const v = base();
      breakIt(v.talk);
      expect(() => parseSettings(v)).toThrow(error);
    }
  });
});

// 2026-12-09 (bot service): the manager's worker groups, play schedule, control API and state file. Made-up values.
describe('the bot service settings', () => {
  it("takes the bots' behaviour (2026-12-09 part 2); none when not given", () => {
    expect(parseSettings({ ...valid(), behaviour: behaviour() }).behaviour).toEqual(BEHAVIOUR);
    expect(parseSettings(valid()).behaviour).toBeUndefined();
    const broken = (path: RegExp, change: (b: ReturnType<typeof behaviour>) => void): void => {
      const b = behaviour();
      change(b);
      expect(() => parseSettings({ ...valid(), behaviour: b }), String(path)).toThrow(path);
    };
    broken(/behaviour\.hunt\.potionAt.*low end first/, (b) => { b.hunt.potionAt = [70, 50]; });
    broken(/behaviour\.hunt\.potionAt/, (b) => { b.hunt.potionAt = [0, 50]; });
    broken(/behaviour\.hunt\.potionAt/, (b) => { b.hunt.potionAt = [50, 100]; });
    broken(/behaviour\.traits\.hopper/, (b) => { b.traits.hopper = 1.2; });
    broken(/behaviour\.moods/, (b) => { b.moods = []; });
    broken(/behaviour\.moods\[0\]\.weight/, (b) => { b.moods[0]!.weight = 0; });
    broken(/behaviour\.hunt\.areaSkills\[0\]/, (b) => { (b.hunt.areaSkills as unknown[]) = ['x']; });
    broken(/behaviour\.habits\.afk/, (b) => { b.habits.afk = [0, 5]; });
    broken(/behaviour\.hunt\.gather/, (b) => { b.hunt.gather = [2.5, 4]; });
    // final review: Cheer (26) needs a focused player, Sit (2) toggles, 24 is no motion
    broken(/behaviour\.habits\.emote\[0\].*plain motion/, (b) => { b.habits.emote = [26, 10]; });
    broken(/behaviour\.habits\.emote\[1\].*plain motion/, (b) => { b.habits.emote = [10, 2]; });
    broken(/behaviour\.habits\.emote\[0\].*plain motion/, (b) => { b.habits.emote = [24]; });
  });

  it('reads worker groups that hold every region once', () => {
    expect(parseSettings({ ...valid(), workerGroups: [['a'], ['b']] }).workerGroups).toEqual([['a'], ['b']]);
    expect(parseSettings(valid()).workerGroups).toBeUndefined();
    expect(() => parseSettings({ ...valid(), workerGroups: [['a']] })).toThrow(/workerGroups.*b/);
    expect(() => parseSettings({ ...valid(), workerGroups: [['a', 'b'], ['b']] })).toThrow(/workerGroups.*twice/);
    expect(() => parseSettings({ ...valid(), workerGroups: [['a', 'b', 'c']] })).toThrow(/workerGroups.*c/);
    expect(() => parseSettings({ ...valid(), workerGroups: [['a', 'b'], []] })).toThrow(/workerGroups\[1\]/);
  });

  it('reads a schedule and refuses a bad one', () => {
    const s = parseSettings({ ...valid(), schedule: SCHEDULE });
    expect(s.schedule?.peak).toBe(3);
    expect(s.schedule?.habits.heavy.sessionMinutes).toEqual([150, 400]);
    expect(s.schedule?.windows[0]).toEqual({ share: 55, from: 19, to: 1 });
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, curve: [1] } })).toThrow(/schedule.curve/);
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, curve: SCHEDULE.curve.map(() => 2) } })).toThrow(/schedule.curve/);
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, night: SCHEDULE.peak + 1 } })).toThrow(/schedule.night/);
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, loginsPerMinute: 0 } })).toThrow(/loginsPerMinute/);
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, rampMinutes: 241 } })).toThrow(/rampMinutes/);
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, windows: [] } })).toThrow(/schedule.windows/);
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, windows: [{ share: 1, from: 24, to: 2 }] } })).toThrow(/windows\[0\].from/);
    const badRange = { ...SCHEDULE, habits: { ...SCHEDULE.habits, casual: { ...SCHEDULE.habits.casual, dailyMinutes: [120, 60] } } };
    expect(() => parseSettings({ ...valid(), schedule: badRange })).toThrow(/casual.dailyMinutes/);
    const noShare = { ...SCHEDULE, habits: { ...SCHEDULE.habits, heavy: { ...SCHEDULE.habits.heavy, share: 0 } } };
    expect(() => parseSettings({ ...valid(), schedule: noShare })).toThrow(/heavy.share/);
    const { heavy: _h, ...twoHabits } = SCHEDULE.habits;
    expect(() => parseSettings({ ...valid(), schedule: { ...SCHEDULE, habits: twoHabits } })).toThrow(/habits.heavy/);
  });

  it('reads the control port and a secret of 24 characters or more', () => {
    const s = parseSettings({ ...valid(), control: { port: 8094, secret: 'x'.repeat(24) } });
    expect(s.control).toEqual({ port: 8094, secret: 'x'.repeat(24) });
    expect(() => parseSettings({ ...valid(), control: { port: 8094, secret: 'short' } })).toThrow(/control.secret/);
    expect(() => parseSettings({ ...valid(), control: { port: 0, secret: 'x'.repeat(24) } })).toThrow(/control.port/);
  });

  it('reads the state file path', () => {
    expect(parseSettings({ ...valid(), stateFile: 'C:/game/state.json' }).stateFile).toBe('C:/game/state.json');
  });

  it('loads the schedule from a file beside the settings', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bots-'));
    try {
      writeFileSync(join(dir, 'schedule.json'), JSON.stringify(SCHEDULE));
      writeFileSync(join(dir, 'bots.json'), JSON.stringify({ ...valid(), schedule: 'schedule.json' }));
      expect(loadSettings(join(dir, 'bots.json')).schedule?.loginsPerMinute).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
