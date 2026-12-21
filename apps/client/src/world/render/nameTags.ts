import { VIP_AUTHORITIES } from '@flyffweb/protocol';
import type { AddedPlayer } from '@flyffweb/protocol';
import type { WebNameColors } from '@flyffweb/formats';
import { isEventGm } from '../authorization';
import { isInvisible } from '../gmModes';
import { guildTier } from '../guild/guildTier'; // custom (owner 2026-12-15, guild-buffs)
import { Belli } from '../sim/constants';
import type { Mover } from '../WorldState';
import type { TagBadge } from '../hud/worldBossMarksFeed'; // custom (owner 2026-12-21)
import { OPENG_TAG_RANGE, isOpengKey } from '../hideSeek/hideSeekData'; // custom (owner 2026-12-07): Hide and Seek

/** What a mover's name tag says. `color` is 0xAARRGGBB, as Neuz's `D3DCOLOR` and `PKSetting.inc` give it. */
export interface NameTag {
  text: string;
  color: number;
  /** How far from the camera the tag is shown, in metres (`fDistLimit`). */
  maxDistance: number;
  /** 2026-11-09: the Master or Hero mark after the name (`legendMark`): its picture's key, or none. */
  mark?: string | null;
  /** 2026-11-10: the guild line above the name (`guildLine`): its text, colour and logo picture's key. */
  guild?: GuildLine;
  /** 2026-11-15 (Guild Siege): the winner's or the MVP's picture left of the guild logo (`trophyKey`), or none. */
  trophy?: 'winner' | 'best' | null;
  /** 2026-11-15 (C1, the owner's custom mark): the weekly champion's or the weekly MVP's banner, over the name (2026-11-17). */
  badge?: TagBadge | null;
  /** 2026-11-17 (owner): a VIP player's tier, 1 to 4, whose star shows beside the name (`vipKey`), or none. */
  vip?: VipTier | null;
  /**
   * custom (owner 2026-12-07, Hide and Seek): shown only while the own player is within this many metres of the mover
   * (Openg: `OPENG_TAG_RANGE`), whatever the camera's distance; none for every other tag (`tagOpacityFor`).
   */
  selfRange?: number;
}

/** 2026-11-17: a VIP tier, VIP1 to VIP4 (the authority letters A, B, C, E: `Authority.VIP1`... in the protocol). */
export type VipTier = 1 | 2 | 3 | 4;

/** 2026-11-17: the tier of an authority letter (ADD_OBJ's char code), or null for one that is no VIP's. */
export function vipTier(authorization: number): VipTier | null {
  const index = VIP_AUTHORITIES.findIndex((letter) => letter.charCodeAt(0) === authorization);
  return index < 0 ? null : ((index + 1) as VipTier);
}

/**
 * 2026-11-17 (owner, "like the mvp medal but smaller", "make it a star"): a VIP tier's star, FlyffWeb's own picture
 * (hud/ownIcons.ts, drawn in the frame of the siege MVP medal by scripts/drawWindowIcons.ts).
 */
export const vipKey = (tier: VipTier): string => `ui/vipstar${tier}.png`;

/** The guild line of a player's tag (guild research §5). */
export interface GuildLine {
  text: string;
  color: number;
  /** The logo's picture key (`Icon_CloakSLogoNN.jpg`), or null for a guild with none. */
  logo: string | null;
  /** custom (owner 2026-12-15, guild-buffs): the outline's colour (a tier's white), or absent for the tag's usual one. */
  outline?: number;
}

/** What the tag reads of a player's guild: its name and logo (0 none), and whether the player is its master. */
export interface TagGuild {
  name: string;
  logo: number;
  master: boolean;
  /** custom (owner 2026-12-15, guild-buffs): its level, for its tier's colour; absent: no tier. */
  level?: number;
}

/** 2026-11-15: a trophy's picture key (`TexGuildCombatWinner.bmp`, `TexGuildCombatBest.bmp`, `CWndWorld::m_TexGuildWinner / m_TexGuildBest`). */
export const trophyKey = (trophy: 'winner' | 'best'): string => `ui/texguildcombat${trophy === 'winner' ? 'winner' : 'best'}.png`;

/**
 * 2026-11-15 (C1): a weekly badge's picture key. 2026-11-17 (owner, "should be a longer icon on top of the name", "something
 * like this and not too much text", a few rounds, then 2026-11-18 "go back to these but instead of text in the middle just
 * use aibatt eyes", "make the eye fiery"): FlyffWeb's own winged crests, a gold crown (champion) or star (MVP) over a plaque
 * holding Aibatt's fiery eye
 * (hud/ownIcons.ts), in the place of the gold trophies the converter makes (`ui/texguildcombatweekly*.png`, no longer drawn).
 */
export const badgeKey = (badge: TagBadge): string => `ui/${BADGE_FILES[badge]}.png`;
/** custom (owner 2026-12-21): the World Boss's two badges beside the siege's. */
const BADGE_FILES: Readonly<Record<TagBadge, string>> = { weeklyChampion: 'weeklychampion', weeklyMvp: 'weeklymvp', bossSlayer: 'worldbossslayer', bossHunter: 'worldbosshunter' };

/** `0xFFFFFF99`: the guild line of the guild's master (`MoverRender.cpp:1586-1588`); everyone else's is white. */
const COLOR_GUILD_MASTER = 0xffffff99;
const COLOR_GUILD = 0xffffffff;

/**
 * 2026-11-15: the Guild Siege's colours of a tag (combat/siege.ts): the name's in world 202 (`siegeNameColor`), and a
 * defender's guild line (`siegeDefenderLine`); null where the siege has none.
 */
export interface SiegeColors { name: number | null; defender: number | null }

/**
 * 2026-11-10: the guild line (`RenderName`, `MoverRender.cpp:1484-1660`): the guild's name, no brackets, white, the
 * master's light yellow; the 24 x 24 logo when it has one. 2026-11-15 (`:1580-1596`): in the siege's world the siege
 * colour in place of the white (the master's stays yellow), and a defender's pink over both. custom (owner 2026-12-15, guild-buffs):
 * where the siege has no colour, a guild of level 10 and more has its tier's (guild/guildTier.ts), the master's line too.
 */
export function guildLine(guild: TagGuild, logoKey: (logo: number) => string, siege?: SiegeColors): GuildLine {
  const inSiege = (siege?.defender ?? siege?.name ?? null) !== null;
  const tier = inSiege ? null : guildTier(guild.level ?? 0);
  const color = siege?.defender ?? tier?.color ?? (guild.master ? COLOR_GUILD_MASTER : siege?.name ?? COLOR_GUILD);
  return {
    text: guild.name, color, logo: guild.logo === 0 ? null : logoKey(guild.logo), ...(tier?.whiteOutline ? { outline: 0xffffffff } : {}),
  };
}

/**
 * 2026-11-09: the mark after a player's name (`RenderName`, MoverRender.cpp:1495-1563, `__VER >= 10`): a Master's
 * (`GetLegendChar`, the job's `dwJobType` JTYPE_MASTER) at levels 60 to 120, icon_Expert1 to 6 by its ten levels; a
 * Hero's icon_Hero at any level. The job catalog names the type: `JOB_*_MASTER`, `JOB_*_HERO`.
 */
export function legendMark(job: number, level: number, jobs: ReadonlyArray<{ name: string }>): string | null {
  const name = jobs[job]?.name ?? '';
  if (name.endsWith('_HERO')) return 'ui/icon_hero.png';
  if (!name.endsWith('_MASTER') || level < 60 || level > 120) return null;
  return `ui/icon_expert${Math.min(6, Math.floor((level - 60) / 10) + 1)}.png`;
}

// `COLOR_*` (`Source/_Common/Mover.h:34-38`)
const COLOR_GAMEMASTER = 0xff2d7cae;
const COLOR_ADMINISTRATOR = 0xffae2d2d;
const COLOR_NPC = 0xffa0a0ff;
const COLOR_MONSTER = 0xffffffa0;
/** `COLOR_PARTY` (`Mover.h:39`): a party member's name still in the general colour (`MoverRender.cpp:1403-1407`). */
const COLOR_PARTY = 0xff70f070;
/** `0xfffff8dc`, the VIP colour (`MoverRender.cpp:1257-1258`, under `__BB_VIP_TITLES`, on in `Neuz/VersionCommon.h:209`). */
const COLOR_VIP = 0xfffff8dc;
/** The colour of an aggressive monster's name: `0xffff0000` (`MoverRender.cpp:1453`). */
const COLOR_AGGRESSIVE = 0xffff0000;

// `AUTH_*` (`Source/_Common/authorization.h:6-27`) are letters; `RenderName` compares them as numbers.
const AUTH_GAMEMASTER = 0x4c; // 'L'
const AUTH_ADMINISTRATOR = 0x50; // 'P'
const AUTH_GENERAL_VIP = [0x31, 0x32, 0x33]; // '1' to '3': `IsAuthVip` (`__BB_VIP_AUTH_LEVELS`, on in `Neuz/VersionCommon.h:208`)

/** `fDistLimit` of `CWorld::Render` (`World3D.cpp:1276-1278`): 40 m, and 100 m for players and peaceful NPCs. */
const NEAR_LIMIT = 40;
const FAR_LIMIT = 100;
/** The last metres of the limit over which a tag fades out (Neuz cuts it off; the web client fades). */
const FADE_METRES = 10;

/**
 * `CMover::RenderName` (`Source/_Common/MoverRender.cpp:1219`) with `__VER >= 13` and `__HONORABLE_TITLE` (the branch
 * `:1236-1288`), and the distance and transparency tests of its caller `CWorld::Render` (`World3D.cpp:1265-1300`).
 * Null for a transparent mover (`IsMode( TRANSPARENT_MODE )`, `World3D.cpp:1282`), but for the own one (2026-11-10, the
 * owner's request: "I should be able to see my name and icons whatever I am"; Neuz hides the own one too, and draws the
 * own body faint, `MoverRender.cpp:517-531`, which `bodyAlpha` copies).
 * - A player: the name with the honour title in brackets before it (`CMover::GetTitle`, which is
 *   `CTitleManager::GetTitle( m_nHonor )`) and " [Admin]" or " [GM]" after it for those ranks. The colour is the chaotic
 *   one, else the pink (PK-ready) one, else the administrator's, the game master's, the VIP's, else the general one
 *   (`:1248-1261`); a name still in the general colour of a member of the own party, the own one included, is
 *   `COLOR_PARTY` (`g_Party.FindMember( m_idPlayer )`, `:1403-1407`): `inParty` takes the player's database ID.
 * - A monster or NPC: the name, in the NPC colour when peaceful, red when it attacks first, else the monster colour
 *   (`:1445-1457`).
 *
 * `viewer` changes nothing, as in Neuz: `CWorld::Render` picks a colour by the ranks of the viewer and the mover
 * (`World3D.cpp:1283-1298`), but `RenderName` sets a player's colour in every branch and an NPC's is fixed, so it is never used.
 * 2026-11-15: the Guild Siege's colours of world 202 (`:1238-1245`) come from `siegeColorOf`, and win over every other.
 * Not copied, for want of the data: the structure line above an NPC of `character.inc` (`:1426-1437`). 2026-12-03 (skill-states):
 * the invisibility buff's `CHS_INVISIBILITY` (Dark Illusion, `IsMode`, `Mover.h:1720-1722`) hides the tag too (`isInvisible`).
 */
export function nameTagOf(
  mover: Mover,
  viewer: Mover | undefined,
  colors: WebNameColors,
  honorTitles: ReadonlyMap<number, string>,
  inParty: (playerId: number) => boolean = () => false,
  jobs: ReadonlyArray<{ name: string }> = [],
  /** 2026-11-10: the guild line of a player, or undefined (no guild known for it). */
  guildOf: (mover: Mover) => GuildLine | undefined = () => undefined,
  /** 2026-11-15 (Guild Siege): the trophy of a player (guildCombat/guildCombatRules.ts `trophyOf`), or none. */
  trophyOf: (mover: Mover) => 'winner' | 'best' | null = () => null,
  /** 2026-11-15 (Guild Siege, B5): a player's name colour in world 202 (combat/siege.ts `siegeNameColor`), or none. */
  siegeColorOf: (mover: Mover) => number | null = () => null,
  /** 2026-11-15 (C1): a player's weekly badge from the website (guildCombat/siegeWebApi.ts `badgeOf`), or none. */
  badgeOf: (mover: Mover) => TagBadge | null = () => null,
): NameTag | null {
  const player = mover.added.player;
  if (mover.kind === 'player' && player !== undefined) {
    if (isInvisible(mover) && !mover.isSelf) return null;
    const mark = legendMark(player.job, player.level, jobs);
    const guild = guildOf(mover);
    const trophy = trophyOf(mover);
    const badge = badgeOf(mover);
    const vip = vipTier(player.authorization); // 2026-11-17 (owner): the VIP star
    // 2026-11-15: the siege's colour last, over the PK and party ones (`bOtherColor`, MoverRender.cpp:1405-1406)
    const color = siegeColorOf(mover) ?? playerColor(player, colors, inParty(player.playerId));
    return {
      text: playerText(mover.name, player, honorTitles), color, maxDistance: FAR_LIMIT,
      ...(mark !== null ? { mark } : {}), ...(guild !== undefined ? { guild } : {}),
      ...(trophy !== null ? { trophy } : {}), ...(badge !== null ? { badge } : {}), ...(vip !== null ? { vip } : {}),
    };
  }
  const { belligerence } = mover.added;
  const peaceful = belligerence === Belli.PEACEFUL; // CMover::IsPeaceful
  const aggressive = (mover.added.npc?.activeAttack ?? 0) !== 0;
  return {
    text: mover.name,
    color: peaceful ? COLOR_NPC : aggressive ? COLOR_AGGRESSIVE : COLOR_MONSTER,
    // `pMover->IsPlayer() || (pMover->IsNPC() && pMover->IsPeaceful())`, and IsNPC is `!m_bPlayer`: a monster counts
    maxDistance: peaceful ? FAR_LIMIT : NEAR_LIMIT,
    // custom (owner 2026-12-07): Hide and Seek's Openg shows his name only to a player close to him
    ...(isOpengKey(mover.added.npc?.characterKey) ? { selfRange: OPENG_TAG_RANGE } : {}),
  };
}

/** `"[title] name"` and the rank after it (`MoverRender.cpp:1263-1288`). */
function playerText(name: string, player: AddedPlayer, honorTitles: ReadonlyMap<number, string>): string {
  const title = honorTitles.get(player.honor);
  let text = title === undefined || title === '' ? name : `[${title}] ${name}`;
  if (player.authorization >= AUTH_ADMINISTRATOR) text += ' [Admin]';
  else if (player.authorization >= AUTH_GAMEMASTER || isEventGm(player.authorization)) text += ' [GM]';
  return text;
}

/** `IsChaotic` is `m_dwPKPropensity > 0` and `IsPKPink` is `m_dwPKTime > 0` (`Mover.h:1227-1228`). */
function playerColor(player: AddedPlayer, colors: WebNameColors, inParty: boolean): number {
  const rank = player.authorization;
  if (player.pkPropensity > 0) return colors.chaotic;
  if (player.pkTime > 0) return colors.ready;
  if (rank >= AUTH_ADMINISTRATOR) return COLOR_ADMINISTRATOR;
  if (rank >= AUTH_GAMEMASTER || isEventGm(rank)) return COLOR_GAMEMASTER; // an Event GM too (custom, 2026-12-10)
  if (AUTH_GENERAL_VIP.includes(rank)) return COLOR_VIP;
  return inParty ? COLOR_PARTY : colors.general;
}

/** 2026-11-27 (display-options): the Video page's name checks (options/gameOptions.ts). */
export interface NameOptions {
  showMyName: boolean;
  showOthersName: boolean;
  showMonsterName: boolean;
  showPetName: boolean;
}

/**
 * 2026-11-27 (display-options): whether the Video page lets the mover have a tag (`RenderName`, MoverRender.cpp:1224-1228,
 * :1419): the own character by Show My Name, another player by Show Others Name (the whole tag: the name, the title, the
 * guild line and logo, the marks and the stars), a pet (`pet`: a raised pet or a pick-up / buff pet, custom) by Show Pet
 * Name, a monster by Show Monster Name (V15's "Show NPC Name" hid the NPCs too: custom, the NPCs keep theirs). With a
 * check off, `nameTagOf` is not asked and no tag is made: nothing of it is drawn or placed.
 */
export function nameShown(mover: Pick<Mover, 'kind' | 'isSelf'>, pet: boolean, options: NameOptions): boolean {
  if (mover.isSelf) return options.showMyName;
  if (mover.kind === 'player') return options.showOthersName;
  if (pet) return options.showPetName;
  return mover.kind === 'monster' ? options.showMonsterName : true;
}

/**
 * How opaque a tag is at `distance` metres from the camera: 1 up to `FADE_METRES` before `maxDistance`, then falling
 * linearly to 0 at `maxDistance` (Neuz draws it whole to the limit and then not at all).
 */
export function tagOpacity(distance: number, maxDistance: number): number {
  return Math.min(1, Math.max(0, (maxDistance - distance) / FADE_METRES));
}

/**
 * custom (owner 2026-12-07, Hide and Seek): a tag's opacity, `tagOpacity` by the camera's distance, and 0 for a tag with a
 * `selfRange` while the own player (`selfDistSq`, squared metres; null when not drawn) is farther than that range.
 */
export function tagOpacityFor(tag: { maxDistance: number; selfRange?: number }, cameraDistance: number, selfDistSq: number | null): number {
  if (tag.selfRange !== undefined && (selfDistSq === null || selfDistSq > tag.selfRange * tag.selfRange)) return 0;
  return tagOpacity(cameraDistance, tag.maxDistance);
}
