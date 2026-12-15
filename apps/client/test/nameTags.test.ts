import { describe, expect, it } from 'vitest';
import type { WebMover } from '@flyffweb/formats';
import { Scene } from 'three';
import type { SpriteMaterial } from 'three';
import { readFileSync } from 'node:fs';
import { BANNER_SIZE, NameTagLayer, VIP_SHIFT_PX, bannerPlace, guildLayout, trophyPlace, vipPlace } from '../src/world/render/NameTagLayer';
import { badgeKey, legendMark, nameShown, nameTagOf, tagOpacity, vipKey, vipTier } from '../src/world/render/nameTags';
import type { GuildLine } from '../src/world/render/nameTags';
import { addedNpc, addedPlayer, gameDataOf, moverFrom, webMoverOf } from './helpers/movers';

// The colours of PKSetting.inc are not all the code has: a different set shows the tag takes them from `nameColors`
const colors = { general: 0xfff0f0f0, chaotic: 0xff010203, ready: 0xff040506 };
const titles = new Map([[3, 'Hero of Flaris']]);

const mover = (index: number, name: string): WebMover => webMoverOf({ index, name });
const data = gameDataOf({
  movers: new Map([[21, mover(21, 'Aibatt')], [40, mover(40, 'Clerk')]]),
  npcs: new Map([['mafl_mikyel', { key: 'MaFl_Mikyel', name: 'Mikyel' }]]),
  nameColors: colors,
});

const auth = (letter: string): number => letter.charCodeAt(0);
const BELLI_PEACEFUL = 1; // Resource/defineAttribute.h:203
const TRANSPARENT_MODE = 0x2; // _Common/authorization.h

const tagOfPlayer = (player: Parameters<typeof addedPlayer>[1]) =>
  nameTagOf(moverFrom(addedPlayer(1, { name: 'Rocky', ...player }), data), undefined, colors, titles);
const tagOfNpc = (index: number, npc: Parameters<typeof addedNpc>[2], extra: Parameters<typeof addedNpc>[3] = {}) =>
  nameTagOf(moverFrom(addedNpc(2, index, npc, extra), data), undefined, colors, titles);

describe('nameTagOf: players', () => {
  it('a player is white-ish general colour from nameColors', () => {
    expect(tagOfPlayer({})).toEqual({ text: 'Rocky', color: 0xfff0f0f0, maxDistance: 100 });
  });

  it('a GM gets " [GM]" and COLOR_GAMEMASTER, an Event GM too (K, 2026-12-10)', () => {
    for (const letter of ['K', 'L', 'M', 'N', 'O']) {
      expect(tagOfPlayer({ authorization: auth(letter) })).toEqual({ text: 'Rocky [GM]', color: 0xff2d7cae, maxDistance: 100 });
    }
  });

  it('an administrator gets " [Admin]" and COLOR_ADMINISTRATOR', () => {
    expect(tagOfPlayer({ authorization: auth('P') })).toEqual({ text: 'Rocky [Admin]', color: 0xffae2d2d, maxDistance: 100 });
  });

  it('a VIP gets the cornsilk colour and no tag; the lower ranks are ordinary', () => {
    for (const letter of ['1', '2', '3']) expect(tagOfPlayer({ authorization: auth(letter) })?.color).toBe(0xfffff8dc);
    for (const letter of ['D', 'F', 'G', 'H', 'J']) {
      expect(tagOfPlayer({ authorization: auth(letter) })).toEqual({ text: 'Rocky', color: 0xfff0f0f0, maxDistance: 100 });
    }
  });

  it('a title is in brackets', () => {
    expect(tagOfPlayer({ honor: 3 })?.text).toBe('[Hero of Flaris] Rocky');
    expect(tagOfPlayer({ honor: 3, authorization: auth('L') })?.text).toBe('[Hero of Flaris] Rocky [GM]');
  });

  it('shows no brackets for no title, a title the table lacks, or the private shop title', () => {
    expect(tagOfPlayer({ honor: -1 })?.text).toBe('Rocky');
    expect(tagOfPlayer({ honor: 77 })?.text).toBe('Rocky');
    expect(tagOfPlayer({ shopTitle: 'Cheap swords' })?.text).toBe('Rocky');
  });

  it('a chaotic player gets the chaotic colour', () => {
    expect(tagOfPlayer({ pkPropensity: 1 })?.color).toBe(0xff010203);
  });

  it('a player in pink state gets the ready colour, and chaos wins over pink', () => {
    expect(tagOfPlayer({ pkTime: 5000 })?.color).toBe(0xff040506);
    expect(tagOfPlayer({ pkTime: 5000, pkPropensity: 2 })?.color).toBe(0xff010203);
  });

  it('the PK colours win over the staff colours, and the staff tag stays', () => {
    expect(tagOfPlayer({ authorization: auth('P'), pkPropensity: 1 })).toEqual({
      text: 'Rocky [Admin]', color: 0xff010203, maxDistance: 100,
    });
    expect(tagOfPlayer({ authorization: auth('L'), pkTime: 1 })?.color).toBe(0xff040506);
  });

  it('a transparent mover has no tag', () => {
    expect(tagOfPlayer({ mode: TRANSPARENT_MODE })).toBeNull();
    expect(tagOfPlayer({ mode: 0x1 | TRANSPARENT_MODE | 0x100 })).toBeNull();
    // 2026-11-10, the owner's request: the own name and mark stay, whatever the authority and mode (Neuz hides the own
    // one too, World3D.cpp:1282); the others' still go
    expect(tagOfPlayer({ self: true, mode: TRANSPARENT_MODE, authorization: auth('P') })).toEqual({
      text: 'Rocky [Admin]', color: 0xffae2d2d, maxDistance: 100,
    });
    expect(tagOfPlayer({ mode: 0x1 | 0x100 })).not.toBeNull(); // other modes (invincible, no community) still show
  });

  it("2026-12-03 (skill-states): a player under Dark Illusion (CHS_INVISIBILITY) has no tag, but for the own one", () => {
    const acrobat = moverFrom(addedPlayer(1, { name: 'Rocky' }), data);
    acrobat.act.chrState = 0x400;
    expect(nameTagOf(acrobat, undefined, colors, titles)).toBeNull();
    const own = moverFrom(addedPlayer(1, { name: 'Rocky', self: true }), data);
    own.act.chrState = 0x400;
    expect(nameTagOf(own, undefined, colors, titles)?.text).toBe('Rocky');
  });

  it('does not depend on the viewer: RenderName is not given one', () => {
    const other = moverFrom(addedPlayer(1, { name: 'Rocky', authorization: auth('P') }), data);
    const gm = moverFrom(addedPlayer(3, { name: 'Watcher', authorization: auth('P') }), data);
    expect(nameTagOf(other, gm, colors, titles)).toEqual(nameTagOf(other, undefined, colors, titles));
  });
});

describe('nameTagOf: monsters and NPCs', () => {
  it("a monster's limit is 40, a peaceful NPC's and a player's 100", () => {
    expect(tagOfNpc(21, {})?.maxDistance).toBe(40);
    expect(tagOfNpc(40, { characterKey: 'MaFl_Mikyel' }, { belligerence: BELLI_PEACEFUL })?.maxDistance).toBe(100);
    expect(tagOfPlayer({})?.maxDistance).toBe(100);
  });

  it('a monster shows its name in the monster colour', () => {
    expect(tagOfNpc(21, {})).toEqual({ text: 'Aibatt', color: 0xffffffa0, maxDistance: 40 });
  });

  it('an aggressive monster shows its name in red', () => {
    expect(tagOfNpc(21, { activeAttack: 1 })).toEqual({ text: 'Aibatt', color: 0xffff0000, maxDistance: 40 });
  });

  it('a peaceful NPC shows its name in the NPC colour', () => {
    expect(tagOfNpc(40, { characterKey: 'MaFl_Mikyel' }, { belligerence: BELLI_PEACEFUL })).toEqual({
      text: 'Mikyel', color: 0xffa0a0ff, maxDistance: 100,
    });
  });

  it("an NPC that is not peaceful is a monster's tag: 40 m", () => {
    for (const belligerence of [0, 2, 3]) {
      expect(tagOfNpc(40, { characterKey: 'MaFl_Mikyel' }, { belligerence })).toEqual({
        text: 'Mikyel', color: 0xffffffa0, maxDistance: 40,
      });
    }
  });

  it('a peaceful monster is treated like a peaceful NPC', () => {
    // CWorld::Render asks IsNPC (not a player) && IsPeaceful, which a monster can be
    expect(tagOfNpc(21, {}, { belligerence: BELLI_PEACEFUL })).toEqual({ text: 'Aibatt', color: 0xffa0a0ff, maxDistance: 100 });
  });
});

describe('tagOpacity', () => {
  it('is 1 up to ten metres before the limit, then fades linearly to 0 at the limit', () => {
    expect(tagOpacity(30, 40)).toBe(1);
    expect(tagOpacity(0, 40)).toBe(1);
    expect(tagOpacity(35, 40)).toBe(0.5);
    expect(tagOpacity(40, 40)).toBe(0);
    expect(tagOpacity(95, 100)).toBe(0.5);
  });

  it('stays within 0 and 1 beyond both ends', () => {
    expect(tagOpacity(55, 40)).toBe(0);
    expect(tagOpacity(-5, 40)).toBe(1);
  });
});

describe('nameTagOf: the party (MoverRender.cpp:1403-1407)', () => {
  const PARTY = 0xff70f070;
  const tagInParty = (player: Parameters<typeof addedPlayer>[1], members: number[]) =>
    nameTagOf(moverFrom(addedPlayer(1, { name: 'Rocky', playerId: 501, ...player }), data), undefined, colors, titles, (id) => members.includes(id));

  it("a party member's name is 0xff70f070 unless another colour came first", () => {
    expect(tagInParty({}, [501])?.color).toBe(PARTY);
    // the own player too
    expect(tagInParty({ self: true }, [501])?.color).toBe(PARTY);
    expect(tagInParty({}, [777])?.color).toBe(0xfff0f0f0);
    expect(tagInParty({ pkPropensity: 1 }, [501])?.color).toBe(0xff010203);
    expect(tagInParty({ pkTime: 5000 }, [501])?.color).toBe(0xff040506);
    expect(tagInParty({ authorization: auth('L') }, [501])?.color).toBe(0xff2d7cae);
    // out of a party, as before
    expect(nameTagOf(moverFrom(addedPlayer(1, { playerId: 501 }), data), undefined, colors, titles)?.color).toBe(0xfff0f0f0);
  });

  it('recolor changes the tags in place', () => {
    const fills: string[] = [];
    const context = {
      font: '', textBaseline: '', lineJoin: '', lineWidth: 0, strokeStyle: '',
      set fillStyle(value: string) { fills.push(value); },
      measureText: (text: string) => ({ width: text.length * 7 }),
      scale: () => {}, strokeText: () => {}, fillText: () => {},
    };
    const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => ({ width: 0, height: 0, getContext: () => context }) } as unknown as Document;
    const scene = new Scene();
    const layer = new NameTagLayer(scene, doc);
    const rocky = moverFrom(addedPlayer(1, { name: 'Rocky', playerId: 501 }), data);
    const webby = moverFrom(addedPlayer(2, { name: 'Webby', playerId: 502 }), data);
    const movers = new Map([[1, rocky], [2, webby]]);
    let party: number[] = [];
    const tagOf = (mover: typeof rocky) => nameTagOf(mover, undefined, colors, titles, (id) => party.includes(id));
    layer.sync({ added: [rocky, webby], removed: [], combat: [], own: [], dropped: 0 }, movers, tagOf);
    expect(fills).toEqual(['rgb(240, 240, 240)', 'rgb(240, 240, 240)']);
    const before = scene.children.find((child) => child.name === 'name tag 2');
    party = [502];
    layer.recolor(movers, tagOf);
    // only Webby's tag is drawn again, green; nothing else changes
    expect(fills).toEqual(['rgb(240, 240, 240)', 'rgb(240, 240, 240)', 'rgb(112, 240, 112)']);
    expect(layer.count()).toBe(2);
    expect(scene.children.filter((child) => child.name === 'name tag 2')).toHaveLength(1);
    const after = scene.children.find((child) => child.name === 'name tag 2');
    expect(after).not.toBeUndefined();
    expect(((before as unknown as { material: SpriteMaterial }).material).map).not.toBe((after as unknown as { material: SpriteMaterial }).material.map);
    layer.recolor(movers, tagOf);
    expect(fills).toHaveLength(3);
    layer.dispose();
  });

  it('recolor gives a tag to a mover that had none, and takes it from one that goes invisible (2026-11-10, MODIFYMODE)', () => {
    const context = {
      font: '', textBaseline: '', lineJoin: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
      measureText: (text: string) => ({ width: text.length * 7 }),
      scale: () => {}, strokeText: () => {}, fillText: () => {},
    };
    const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => ({ width: 0, height: 0, getContext: () => context }) } as unknown as Document;
    const layer = new NameTagLayer(new Scene(), doc);
    // a game master who came in view invisible (/invisible), then is seen again (/noinvisible)
    const gm = moverFrom(addedPlayer(3, { name: 'Poreotix', authorization: auth('P'), mode: TRANSPARENT_MODE }), data);
    const movers = new Map([[3, gm]]);
    const tagOf = (mover: typeof gm) => nameTagOf(mover, undefined, colors, titles);
    layer.sync({ added: [gm], removed: [], combat: [], own: [], dropped: 0 }, movers, tagOf);
    expect(layer.count()).toBe(0);
    gm.added.player!.mode = 0;
    layer.recolor(movers, tagOf);
    expect(layer.count()).toBe(1);
    gm.added.player!.mode = TRANSPARENT_MODE;
    layer.recolor(movers, tagOf);
    expect(layer.count()).toBe(0);
    layer.dispose();
  });

  it('custom (owner 2026-12-15, guild-buffs): the guild line goes under the name with its own outline, and is drawn again when only that changes', () => {
    const drawn: string[] = [];
    const context = {
      font: '', textBaseline: '', lineJoin: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
      measureText: (text: string) => ({ width: text.length * 7 }), scale: () => {},
      strokeText: (text: string) => { drawn.push(`stroke ${text} ${context.strokeStyle}`); },
      fillText: (text: string) => { drawn.push(`fill ${text} ${context.fillStyle}`); },
    };
    const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => ({ width: 0, height: 0, getContext: () => context }) } as unknown as Document;
    const layer = new NameTagLayer(new Scene(), doc);
    const lira = moverFrom(addedPlayer(1, { name: 'Lira' }), data);
    const movers = new Map([[1, lira]]);
    let guild: GuildLine = { text: 'Bakers', color: 0xff1f55d8, logo: null, outline: 0xffffffff };
    const tagOf = (mover: typeof lira) => nameTagOf(mover, undefined, colors, titles, () => false, [], () => guild);
    layer.sync({ added: [lira], removed: [], combat: [], own: [], dropped: 0 }, movers, tagOf);
    expect(drawn[0]).toBe('stroke Bakers rgb(255, 255, 255)');
    expect(drawn[1]).toBe('fill Bakers rgb(31, 85, 216)');
    expect(drawn[2]).toMatch(/^stroke Lira /);
    const usual = drawn[2]!.slice('stroke Lira '.length);
    expect(usual).not.toBe('rgb(255, 255, 255)');
    layer.recolor(movers, tagOf);
    expect(drawn).toHaveLength(4);
    guild = { text: 'Bakers', color: 0xff1f55d8, logo: null };
    layer.recolor(movers, tagOf);
    expect(drawn).toHaveLength(8);
    expect(drawn[4]).toBe(`stroke Bakers ${usual}`);
    layer.dispose();
  });

  it('custom (owner 2026-12-16): the guild name is 1.1 times the player name, its outline half as thick, with a small gap above the name, and the canvas holds it all', () => {
    interface Call { kind: string; text: string; font: string; lineWidth: number; y: number }
    const calls: Call[] = [];
    const canvas = { width: 0, height: 0, getContext: () => context };
    const context = {
      font: '', textBaseline: '', lineJoin: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
      // the width follows the font, as a real canvas's does
      measureText: (text: string) => ({ width: text.length * 7 * (Number.parseFloat(context.font) / 12) }), scale: () => {},
      strokeText: (text: string, _x: number, y: number) => { calls.push({ kind: 'stroke', text, font: context.font, lineWidth: context.lineWidth, y }); },
      fillText: (text: string, _x: number, y: number) => { calls.push({ kind: 'fill', text, font: context.font, lineWidth: context.lineWidth, y }); },
    };
    const doc = { defaultView: { devicePixelRatio: 2 }, createElement: () => canvas } as unknown as Document;
    const layer = new NameTagLayer(new Scene(), doc);
    const lira = moverFrom(addedPlayer(1, { name: 'Lira' }), data);
    const guild: GuildLine = { text: 'Bakers', color: 0xff1f55d8, logo: null, outline: 0xffffffff };
    layer.sync({ added: [lira], removed: [], combat: [], own: [], dropped: 0 }, new Map([[1, lira]]),
      (mover) => nameTagOf(mover, undefined, colors, titles, () => false, [], () => guild));
    const guildStroke = calls.find((c) => c.kind === 'stroke' && c.text === 'Bakers')!;
    const nameStroke = calls.find((c) => c.kind === 'stroke' && c.text === 'Lira')!;
    const guildFill = calls.find((c) => c.kind === 'fill' && c.text === 'Bakers')!;
    const nameFill = calls.find((c) => c.kind === 'fill' && c.text === 'Lira')!;
    // the name keeps its 12 px and its 2 px outline (4 px line); the guild's font is exactly 1.1 times it, its outline half
    expect(Number.parseFloat(nameFill.font)).toBe(12);
    expect(nameStroke.lineWidth).toBe(4);
    expect(Number.parseFloat(guildFill.font) / Number.parseFloat(nameFill.font)).toBeCloseTo(1.1, 10);
    expect(guildStroke.font).toBe(guildFill.font);
    expect(guildStroke.lineWidth).toBe(nameStroke.lineWidth / 2);
    // a gap of 2 to 3 px between the guild line's box and the name's box
    const layout = guildLayout();
    expect(layout.gap).toBeGreaterThanOrEqual(2);
    expect(layout.gap).toBeLessThanOrEqual(3);
    expect(layout.above - 20).toBe(guildFill.y < nameFill.y ? nameFill.y - guildFill.y : -1);
    // the canvas (at the pixel ratio 2) is tall enough: from the guild line's top and outline to the name's bottom and outline
    const guildTop = -layout.above - layout.outline;
    const nameBottom = -20 + 15 + 2;
    expect(canvas.height).toBe(Math.ceil((nameBottom - guildTop) * 2));
    // and wide enough for the bigger guild text (6 letters at 7 px a letter, 1.1 times)
    expect(canvas.width).toBeGreaterThanOrEqual(Math.ceil(6 * 7 * 1.1) * 2);
    layer.dispose();
  });
});

describe('legendMark (2026-11-09, RenderName MoverRender.cpp:1495-1563)', () => {
  const jobs = Array.from({ length: 32 }, (_, i) => ({ name: i >= 24 ? 'JOB_KNIGHT_HERO' : i >= 16 ? 'JOB_KNIGHT_MASTER' : 'JOB_KNIGHT' }));
  it("a Master's icon_Expert1 to 6 by its ten levels from 60 to 120, a Hero's icon_Hero, none for the others", () => {
    expect(legendMark(16, 59, jobs)).toBeNull();
    expect(legendMark(16, 60, jobs)).toBe('ui/icon_expert1.png');
    expect(legendMark(16, 79, jobs)).toBe('ui/icon_expert2.png');
    expect(legendMark(16, 110, jobs)).toBe('ui/icon_expert6.png');
    expect(legendMark(16, 120, jobs)).toBe('ui/icon_expert6.png');
    expect(legendMark(16, 121, jobs)).toBeNull();
    expect(legendMark(24, 125, jobs)).toBe('ui/icon_hero.png');
    expect(legendMark(8, 100, jobs)).toBeNull();
  });
});

describe('the siege trophy (RenderName, MoverRender.cpp:1645-1688)', () => {
  it('is drawn one logo width + 2 left of the logo, or 30 px left of the wider line without a logo', () => {
    // the logo is 24 px wide, 2 px left of the wider line's left half; the trophy a logo width + 2 further
    expect(trophyPlace(80, true)).toEqual({ left: -40 - 26 - 26, top: -29, size: 25 });
    expect(trophyPlace(81, true).left).toBe(-40 - 52);
    // no logo: 30 px left of the wider line's left half, 30 px above the head point
    expect(trophyPlace(80, false)).toEqual({ left: -40 - 30, top: -30, size: 25 });
  });

  it('nameTagOf carries the trophy the screen gives', () => {
    const player = moverFrom(addedPlayer(1, { name: 'Rocky' }), data);
    expect(nameTagOf(player, undefined, colors, titles, () => false, [], () => undefined, () => 'best')?.trophy).toBe('best');
    expect(nameTagOf(player, undefined, colors, titles)?.trophy).toBeUndefined();
  });
  it('the weekly badge is a crest over the name (2026-11-17, owner: "on top of the name"), centred like it, 1 px over the rest', () => {
    // the name is written 3 px left of centred; the crest's bottom 1 px above the top of everything else
    expect(bannerPlace('weeklyChampion', -22)).toEqual({ left: -36 - 3, top: -22 - 1 - 36, width: 72, height: 36 });
    expect(bannerPlace('weeklyMvp', -34)).toEqual({ left: -36 - 3, top: -34 - 1 - 36, width: 72, height: 36 });
  });

  it('the crests are drawn at twice the size the tag draws them', () => {
    // a PNG's width and height are the big-endian words at bytes 16 and 20
    for (const [badge, file] of [['weeklyChampion', 'weeklychampion'], ['weeklyMvp', 'weeklymvp']] as const) {
      const png = readFileSync(new URL(`../src/icons/${file}.png`, import.meta.url));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([BANNER_SIZE[badge].width * 2, BANNER_SIZE[badge].height * 2]);
    }
  });

  it('nameTagOf carries the weekly badge the screen gives, and the keys are the own banners', () => {
    const player = moverFrom(addedPlayer(1, { name: 'Rocky' }), data);
    const tag = nameTagOf(player, undefined, colors, titles, () => false, [], () => undefined, () => null, () => null, () => 'weeklyMvp');
    expect(tag?.badge).toBe('weeklyMvp');
    expect(nameTagOf(player, undefined, colors, titles)?.badge).toBeUndefined();
    expect(badgeKey('weeklyChampion')).toBe('ui/weeklychampion.png');
    expect(badgeKey('weeklyMvp')).toBe('ui/weeklymvp.png');
  });
});

describe('the weekly badge in the layer', () => {
  it('requests the badge picture, and a trophy beside it; a changed badge redraws the tag', () => {
    const context = {
      font: '', textBaseline: '', lineJoin: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
      measureText: (text: string) => ({ width: text.length * 7 }),
      scale: () => {}, strokeText: () => {}, fillText: () => {},
    };
    const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => ({ width: 0, height: 0, getContext: () => context }) } as unknown as Document;
    const keys: string[] = [];
    const layer = new NameTagLayer(new Scene(), doc, (key) => { keys.push(key); return ''; });
    const rocky = moverFrom(addedPlayer(1, { name: 'Rocky', playerId: 501 }), data);
    const movers = new Map([[1, rocky]]);
    let badge: 'weeklyChampion' | 'weeklyMvp' | null = 'weeklyMvp';
    const tagOf = (mover: typeof rocky) => nameTagOf(mover, undefined, colors, titles, () => false, [], () => undefined, () => 'winner', () => null, () => badge);
    layer.sync({ added: [rocky], removed: [], combat: [], own: [], dropped: 0 }, movers, tagOf);
    expect(keys).toContain(badgeKey('weeklyMvp'));
    expect(keys).toContain('ui/texguildcombatwinner.png');
    keys.length = 0;
    badge = 'weeklyChampion';
    layer.recolor(movers, tagOf);
    expect(keys).toContain(badgeKey('weeklyChampion'));
  });
});

describe('the VIP star (2026-11-17, owner: "like the mvp medal but smaller", "make it a star")', () => {
  it('VIP1 to VIP4 are the letters A, B, C and E; no other letter has a star', () => {
    expect(['A', 'B', 'C', 'E'].map((letter) => vipTier(auth(letter)))).toEqual([1, 2, 3, 4]);
    for (const letter of ['D', 'F', 'J', 'L', 'P', '1', '2', '3']) expect(vipTier(auth(letter))).toBeNull();
    expect(tagOfPlayer({ authorization: auth('C') })?.vip).toBe(3);
    expect(tagOfPlayer({ authorization: auth('E') })?.vip).toBe(4);
    expect(tagOfPlayer({})?.vip).toBeUndefined();
    expect([1, 2, 3, 4].map((tier) => vipKey(tier as 1 | 2 | 3 | 4))).toEqual(['ui/vipstar1.png', 'ui/vipstar2.png', 'ui/vipstar3.png', 'ui/vipstar4.png']);
  });

  it('is 18 x 18 just left of the name, its middle on the capitals\' middle (owner: "center it to name")', () => {
    // the name is written from 3 px left of centred and 20 px above the head point, outlined 2 px; the star's middle (8.5)
    // on the capitals' middle: 5 px below the text's top by default (Verdana 12 px), or what the font gives
    expect(vipPlace(80)).toEqual({ left: -40 - 3 - 2 - 18, top: Math.round(-20 + 5 - 8.5), size: 18 });
    expect(vipPlace(80, 4.95).top).toBe(Math.round(-20 + 4.95 - 8.5));
    expect(vipPlace(80, 6).top).toBe(-23 + 1);
    expect(vipPlace(81).left).toBe(-40 - 3 - 2 - 18);
    // the logo, the trophy and the badge make room: one star and 2 px further left
    expect(VIP_SHIFT_PX).toBe(20);
  });

  it('the layer requests the star of the tier and draws the tag again when the tier changes', () => {
    const context = {
      font: '', textBaseline: '', lineJoin: '', lineWidth: 0, strokeStyle: '', fillStyle: '',
      measureText: (text: string) => ({ width: text.length * 7 }),
      scale: () => {}, strokeText: () => {}, fillText: () => {},
    };
    const doc = { defaultView: { devicePixelRatio: 1 }, createElement: () => ({ width: 0, height: 0, getContext: () => context }) } as unknown as Document;
    const keys: string[] = [];
    const layer = new NameTagLayer(new Scene(), doc, (key) => { keys.push(key); return ''; });
    const rocky = moverFrom(addedPlayer(1, { name: 'Rocky', playerId: 501, authorization: auth('B') }), data);
    const movers = new Map([[1, rocky]]);
    const tagOf = (mover: typeof rocky) => nameTagOf(mover, undefined, colors, titles);
    layer.sync({ added: [rocky], removed: [], combat: [], own: [], dropped: 0 }, movers, tagOf);
    expect(keys).toContain('ui/vipstar2.png');
    keys.length = 0;
    rocky.added.player!.authorization = auth('E');
    layer.recolor(movers, tagOf);
    expect(keys).toContain('ui/vipstar4.png');
  });
});

describe('2026-11-27 (display-options): the Video page\'s name checks (RenderName, MoverRender.cpp:1224-1228, :1419)', () => {
  const all = { showMyName: true, showOthersName: true, showMonsterName: true, showPetName: true };
  const self = { kind: 'player' as const, isSelf: true };
  const other = { kind: 'player' as const, isSelf: false };
  const monster = { kind: 'monster' as const, isSelf: false };
  const npc = { kind: 'npc' as const, isSelf: false };

  it('show every tag with every check on', () => {
    for (const m of [self, other, monster, npc]) expect(nameShown(m, false, all)).toBe(true);
    expect(nameShown(npc, true, all)).toBe(true);
  });

  it('each check hides only its own: the own one, other players, monsters (the NPCs keep theirs), pets', () => {
    expect(nameShown(self, false, { ...all, showMyName: false })).toBe(false);
    expect(nameShown(other, false, { ...all, showMyName: false })).toBe(true);
    expect(nameShown(other, false, { ...all, showOthersName: false })).toBe(false);
    expect(nameShown(self, false, { ...all, showOthersName: false })).toBe(true);
    expect(nameShown(monster, false, { ...all, showMonsterName: false })).toBe(false);
    expect(nameShown(npc, false, { ...all, showMonsterName: false })).toBe(true);
    // a raised pet's mover is an NPC, a pick-up pet's a monster: Show Pet Name decides for both, not the others
    expect(nameShown(npc, true, { ...all, showPetName: false })).toBe(false);
    expect(nameShown(monster, true, { ...all, showPetName: false })).toBe(false);
    expect(nameShown(monster, true, { ...all, showMonsterName: false })).toBe(true);
    expect(nameShown(monster, false, { ...all, showPetName: false })).toBe(true);
  });
});
