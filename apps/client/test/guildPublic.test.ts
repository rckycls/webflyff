// @vitest-environment jsdom
// custom (owner 2026-11-30): the guild master's "Public guild" check box on the guild window's Information tab
// (docs/superpowers/specs/2026-11-30-guild-finder-design.md). The flag is PF_PUBLIC_GUILD in the Rookie rank's rights;
// the World's patch sets it (PACKETTYPE_GUILD_PUBLIC) and V15's rights update brings it back to every member.

import { afterEach, describe, expect, it } from 'vitest';
import { GuildPacket, decodeWorldPacket } from '@flyffweb/protocol';
import type { GuildWhole } from '@flyffweb/protocol';
import type { Texts } from '../src/world/gameData';
import type { UiArt } from '../src/world/hud/art';
import { GuildBook } from '../src/world/guild/guildBook';
import type { GuildContext } from '../src/world/guild/guildBook';
import { GuildHud } from '../src/world/guild/guildHud';
import { PF_PUBLIC_GUILD, isPublicGuild } from '../src/world/guild/guildRules';
import { GuildWindow } from '../src/world/hud/guild/guildWindow';
import type { GuildView } from '../src/world/hud/guild/guildWindow';
import type { PlayerData } from '../src/world/party/playerData';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const OWN = 500, LEAD = 70002, GUILD = 77, OWN_OBJECT = 9000;
const texts = new Map([
  ['TID_GAME_SECRETROOM_ISNOTGUILDMASTER', { text: 'Only a Guild master can do it.', color: 0xffffffff, textId: 1 }],
  ['TID_GAME_GUILDCHGWARRANT', { text: 'Authority for each title has been changed.', color: 0xffffffff, textId: 2 }],
]) as unknown as Texts;

const whole = (power: number[], masterId = OWN): GuildWhole => ({
  guildId: GUILD, masterId, level: 1, name: 'Hunters', logo: 0, gold: 0, win: 0, lose: 0, surrender: 0,
  power, penya: [0, 0, 0, 0, 0], notice: '', contributionPxp: 0, enemyGuildId: 0,
  members: [OWN, LEAD].map((playerId) => ({
    playerId, pay: 0, giveGold: 0, givePxp: 0, win: 0, lose: 0, rank: playerId === masterId ? 0 : 4, selectedVote: 0,
    surrender: 0, rankClass: 0, alias: '',
  })),
  votes: [], quests: [],
});

const ctx: GuildContext = {
  ownObjectId: OWN_OBJECT, ownPlayerId: OWN, moverGuild: () => 0, setMoverGuild: () => {}, setMoverWar: () => {},
  playerInView: () => undefined, playerName: () => '',
};

function bookWith(guild: GuildWhole | null): GuildBook {
  const book = new GuildBook();
  if (guild !== null) {
    book.setOwn(GUILD, 0);
    book.apply(OWN_OBJECT, { type: 'guildWhole', guild }, ctx);
  }
  return book;
}

const made: Array<{ dispose(): void }> = [];
afterEach(() => {
  for (const one of made.splice(0)) one.dispose();
  document.body.replaceChildren();
});

describe('the Public flag in the guild\'s rights (custom, owner 2026-11-30)', () => {
  it('is the Rookie rank\'s 0x10000 bit', () => {
    expect(PF_PUBLIC_GUILD).toBe(0x10000);
    expect(isPublicGuild([0xff, 0, 0, 0, 0x10000])).toBe(true);
    expect(isPublicGuild([0xff, 0, 0, 0, 0x10004])).toBe(true);
    expect(isPublicGuild([0xff, 0x10000, 0, 0, 0])).toBe(false);
    expect(isPublicGuild([0xff, 0, 0, 0, 0])).toBe(false);
    expect(isPublicGuild([])).toBe(false);
  });
});

describe('the guild window\'s "Public guild" check box', () => {
  function windowWith(guild: GuildWhole | null) {
    const window = new GuildWindow(art, (_id, english) => english, () => '');
    document.body.append(window.frame.element);
    const book = bookWith(guild);
    const own = book.own(OWN);
    const view: GuildView = {
      guild: own, ownPlayerId: OWN, masterName: 'Webby', rows: [], draft: own?.power ?? [0, 0, 0, 0, 0], powerChanged: false,
      enemyName: '', enemyLogo: 0, warLeft: '', tipOf: () => '',
    };
    window.frame.open('center');
    window.update(view);
    const check = window.frame.element.querySelector<HTMLButtonElement>('.hud-guild-page[data-page="info"] [data-check="public-guild"]')!;
    return { window, check };
  }

  it('sits on the Information tab under the buttons, V15\'s check picture, labelled "Public guild"', () => {
    const { check } = windowWith(whole([0xff, 0, 0, 0, 0]));
    expect(check).not.toBeNull();
    expect(check.getAttribute('role')).toBe('checkbox');
    expect(check.textContent).toBe('Public guild');
    expect([check.style.left, check.style.top, check.style.width, check.style.height]).toEqual(['12px', '283px', '130px', '16px']);
    expect(check.querySelector<HTMLElement>('.hud-six-frame-picture')!.style.backgroundImage).toContain('ui/buttcheck.png');
  });

  it('shows the Rookie rank\'s bit, and is hidden without a guild', () => {
    expect(windowWith(whole([0xff, 0, 0, 0, 0x10000])).check.getAttribute('aria-checked')).toBe('true');
    expect(windowWith(whole([0xff, 0, 0, 0, 0])).check.getAttribute('aria-checked')).toBe('false');
    expect(windowWith(null).check.hidden).toBe(true);
  });

  it('a press asks for the other state', () => {
    const { window, check } = windowWith(whole([0xff, 0, 0, 0, 0]));
    const asked: boolean[] = [];
    window.onPublic = (isPublic) => asked.push(isPublic);
    check.click();
    expect(asked).toEqual([true]);
  });
});

describe('the check box in the guild HUD', () => {
  function hudWith(guild: GuildWhole) {
    const sent: Uint8Array[] = [];
    const lines: string[] = [];
    const book = bookWith(guild);
    const data = (playerId: number): PlayerData => ({ name: playerId === OWN ? 'Webby' : 'Lead', job: 1, level: 20, sex: 0, version: 1, login: 1 });
    const hud = new GuildHud(art, texts, {
      send: (bytes) => { sent.push(bytes); }, ownPlayerId: () => OWN, say: (text) => { lines.push(text); },
      playerData: data, playerVersion: () => 0, recolorTags: () => {}, setChatGuild: () => {}, playMusic: () => {},
      nameCatalog: () => ({ invalidNames: [], letters: '' }), openMessage: () => {}, now: () => 0, ownGold: () => 0,
    }, book, () => '');
    document.body.append(...hud.elements);
    made.push(hud);
    hud.toggle();
    const check = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-check="public-guild"]')!;
    return { hud, book, sent, lines, check };
  }

  it('the master\'s press sends GUILD_PUBLIC; the box follows V15\'s rights update, with no "titles changed" line', () => {
    const { hud, book, sent, lines, check } = hudWith(whole([0xff, 0, 0, 0, 0]));
    check().click();
    expect(sent.map((bytes) => decodeWorldPacket(bytes))).toEqual([{ type: 'guildPublicSet', isPublic: true }]);
    expect(check().getAttribute('aria-checked')).toBe('false');
    for (const event of book.apply(OWN_OBJECT, { type: 'guildAuthority', power: [0xff, 0, 0, 0, 0x10000] }, ctx)) {
      if (event.kind === 'line') lines.push(event.english);
    }
    hud.update();
    expect(check().getAttribute('aria-checked')).toBe('true');
    expect(lines).toEqual([]);
  });

  it('a member\'s press gets V15\'s master-only line and sends nothing', () => {
    const { sent, lines, check } = hudWith(whole([0xff, 0, 0, 0, 0], LEAD));
    check().click();
    expect(sent).toEqual([]);
    expect(lines).toEqual(['Only a Guild master can do it.']);
  });

  it('the Title tab\'s Apply keeps the Public bit in the rights it sends', () => {
    const { sent, check } = hudWith(whole([0xff, 0, 0, 0, 0x10000]));
    expect(check().getAttribute('aria-checked')).toBe('true');
    document.querySelector<HTMLElement>('.hud-guild-page[data-page="title"] [data-control="WIDC_OK"]')!.click();
    const authority = sent.find((bytes) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true) === GuildPacket.GUILD_AUTHORITY);
    expect(authority).toBeDefined();
    const decoded = decodeWorldPacket(authority!) as { power: number[] };
    expect(decoded.power[4]! & 0x10000).toBe(0x10000);
  });
});

describe('the Guild Finder in the guild HUD (custom, owner 2026-11-30)', () => {
  it('opening asks GUILD_FINDER; Join sends GUILD_FINDER_JOIN; the guild joined closes the Finder', () => {
    const sent: Uint8Array[] = [];
    const book = bookWith(null);
    const data = (playerId: number): PlayerData => ({ name: playerId === OWN ? 'Webby' : 'Lead', job: 1, level: 20, sex: 0, version: 1, login: 1 });
    const hud = new GuildHud(art, texts, {
      send: (bytes) => { sent.push(bytes); }, ownPlayerId: () => OWN, say: () => {}, playerData: data, playerVersion: () => 0,
      recolorTags: () => {}, setChatGuild: () => {}, playMusic: () => {}, nameCatalog: () => ({ invalidNames: [], letters: '' }),
      openMessage: () => {}, now: () => 0, ownGold: () => 0,
    }, book, () => '');
    document.body.append(...hud.elements);
    made.push(hud);
    hud.finder.toggle();
    expect(sent.map((bytes) => decodeWorldPacket(bytes))).toEqual([{ type: 'guildFinderAsk' }]);
    hud.finder.setList([{ guildId: GUILD, name: 'Bakers', level: 1, members: 1, cap: 30, masterName: 'Lead' }]);
    hud.finder.window.element.querySelector<HTMLElement>('[data-guild]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(decodeWorldPacket(sent[1]!)).toEqual({ type: 'guildFinderJoin', guildId: GUILD });
    expect(hud.finder.joinPending).toBe(true);
    book.apply(-1, { type: 'createGuild', masterId: LEAD, guildId: GUILD, masterName: 'Lead', name: 'Bakers' }, ctx);
    book.apply(-1, { type: 'guildMemberAdded', playerId: OWN, multiNo: 100, guildId: GUILD, name: 'Webby' }, ctx);
    hud.handle(book.apply(OWN_OBJECT, { type: 'setGuild', guildId: GUILD }, ctx));
    expect(hud.finder.isOpen).toBe(false);
  });
});

describe('the Guild Duel buttons (final review, 2026-11-30)', () => {
  it('drawn live as in V15; a press says the duel windows are not here yet', () => {
    const lines: string[] = [];
    const book = bookWith(whole([0xff, 0, 0, 0, 0]));
    const data = (playerId: number): PlayerData => ({ name: playerId === OWN ? 'Webby' : 'Lead', job: 1, level: 20, sex: 0, version: 1, login: 1 });
    const hud = new GuildHud(art, texts, {
      send: () => {}, ownPlayerId: () => OWN, say: (text) => { lines.push(text); }, playerData: data, playerVersion: () => 0,
      recolorTags: () => {}, setChatGuild: () => {}, playMusic: () => {}, nameCatalog: () => ({ invalidNames: [], letters: '' }),
      openMessage: () => {}, now: () => 0, ownGold: () => 0,
    }, book, () => '');
    document.body.append(...hud.elements);
    made.push(hud);
    hud.toggle();
    document.querySelector<HTMLButtonElement>('.hud-guild-page[data-page="war"] [data-control="WIDC_BUTTON1"]')!.click();
    expect(lines).toEqual(['Guild Duel is not available yet.']);
  });
});
