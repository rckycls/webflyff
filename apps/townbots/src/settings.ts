// The town bots' settings file: the gateway, the assets, the log, the regions (each with its places and role targets),
// the bots (each living in one region) and what they use. The
// install script writes it on the server; nothing in this repository names the bots. Every check names the path of
// what it refused, so a broken file says where it is broken.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chatBytes, isGameText, validateCharacterName } from '@flyffweb/protocol';
import type { Vec3 } from '@flyffweb/protocol';
import { MotId, motionProp } from '@flyffweb/client/src/world/motion/motionTable';
import type { NameWords } from './names';
import { townNodes } from './townGraph';
import type { VendorPlay } from './roles/vendorPlay';

export type Group = 'rookie' | 'first' | 'veteran' | 'hero';
export type Role = 'farming' | 'wandering' | 'upgrading' | 'shop' | 'afk' | 'giants';
export const ROLES: readonly Role[] = ['farming', 'wandering', 'upgrading', 'shop', 'afk', 'giants'];
/**
 * The language a bot now and then talks in: Vietnamese, Thai (in Latin letters), Brazilian Portuguese, American English;
 * 2026-11-29 (owner): and Tagalog (Taglish, as PH players type).
 */
export type Lang = 'vi' | 'th' | 'pt' | 'en' | 'tl';
const LANGS: readonly Lang[] = ['vi', 'th', 'pt', 'en', 'tl'];
/**
 * A bot's own role for good (2026-11-24, 120 bots: the owner gives each place so many of each): standing about town
 * (`idle`), walking round it (`patrol`), hunting its `spots` (`hunter`) or keeping its shop (`vendor`). A bot with none
 * takes turns at the region's roles (`Region.roleTargets`), as before.
 */
export type BotRole = 'idle' | 'patrol' | 'hunter' | 'vendor' | 'giants';
/** 2026-12-09 (part 2): the NPCs a bot stops at in town (a shop, the buff NPC, any other). */
export type NpcKind = 'shop' | 'buff' | 'other';
export const NPC_KINDS: readonly NpcKind[] = ['shop', 'buff', 'other'];
export const BOT_ROLES: readonly BotRole[] = ['idle', 'patrol', 'hunter', 'vendor', 'giants'];
const GROUPS: readonly Group[] = ['rookie', 'first', 'veteran', 'hero'];
/** Each group's levels and job ids: [min level, max level, min job, max job]. */
const GROUP_RANGES: Record<Group, [number, number, number, number]> = {
  rookie: [1, 15, 0, 0], first: [16, 60, 1, 5], veteran: [61, 150, 6, 15], hero: [121, 129, 24, 31],
};

/** The look the create screen offers: the hair's colour follows the style there. */
export interface BotLook { sex: 0 | 1; hair: number; face: number }

export interface BotSpec {
  account: string; password: string; bankPin: string; name: string;
  /** The region (in `TownBotsSettings.regions`) the bot lives in. */
  home: string;
  group: Group;
  level: number; job: number; look: BotLook;
  /** Renames itself within its first 30 minutes in the world (an old-style name), not only every 5-7 hours. */
  renameSoon: boolean;
  /** False: it never renames itself (a vendor players know by name). */
  rename: boolean;
  /** Its own role; none: it takes turns at the region's roles. */
  role?: BotRole;
  /** A hunter's spots (ids in its region's `places.spots`): it hunts one of them at a time. */
  spots?: string[];
  /** A vendor's shop spot (an index into its region's `places.shopSpots`), its title and its stock list's name. */
  shopSpot?: number;
  title?: string;
  stock?: string;
  /** Its party (bots with the same id hunt together) and whether it is the party's support. */
  party?: string;
  support: boolean;
  /** The language it now and then says a line in (`TalkPlan.viLines`, or `TalkPlan.langs[lang]`). */
  lang?: Lang;
  /** It is one of the bots that shout. */
  shout: boolean;
}

export interface Spot {
  id: string; center: Vec3; radius: number;
  /** The monster kinds (`added.index`) the bots fight there. */
  kinds: number[];
  minLevel: number; maxLevel: number;
  /** The route (in `Places.routes`) from the town square out to the spot. */
  route: string;
  /** How many bots hunt there at once (2 when not given). */
  max: number;
}

export interface Places {
  /** Points in town the bots walk between and stand at. */
  town: Vec3[];
  lodestar: Vec3;
  /** Where the bots upgrade, if the region has an upgrade NPC (no upgrading where it has none). */
  upgradeNpc?: { pos: Vec3; npcId: string };
  shopSpots: Vec3[];
  spots: Spot[];
  /** Way points from the town square out to a spot, by name. */
  routes: Record<string, Vec3[]>;
  /** The town walks known to be clear, by place name (`townGraph.ts`): a bot crosses town along them. */
  townLinks?: Array<[string, string]>;
  /**
   * 2026-11-24 (the first live run): where the game revives a bot (REVIVAL_TO_LODESTAR) and a Blinkwing lands, and the
   * points that lead out of there to the town (`revival[i]` in `townLinks`): nodes of the town graph a bot walks out
   * along, never a place it goes to. Without them a bot revived in a spot no straight walk leaves stayed there.
   */
  revival?: Vec3[];
  /** Boxes (world x/z) a bot leaving the place on foot may stand in at the end of its walk: the place's exits. */
  exits?: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  /**
   * 2026-12-09 (part 2): the parts of a town players see at once (its plaza, a shop street...), boxes in world x/z by
   * name: the habit book's areas (`habits/areas.ts`; one bot per habit in an area). None: fields and 64 m cells only.
   */
  areas?: Array<{ name: string; minX: number; maxX: number; minZ: number; maxZ: number }>;
  /** 2026-12-09 (part 2): the NPCs a bot stops at in town (a town trip, a start in town). */
  npcs?: Array<{ pos: Vec3; kind: NpcKind }>;
  /** 2026-12-09 (part 2): other ways out along a route, by its name (`routes`): each from the town to its fields. */
  routeVariants?: Record<string, Vec3[][]>;
}

export interface ItemPlan {
  potions: number[];
  /** MP and FP potions, best first, for the hunters' skills (2026-11-24; none when not given). */
  mpPotions: number[];
  fpPotions: number[];
  upgrade: { materials: number[]; spares: number[] };
  /** What a shop may sell, at the NPC's price. */
  shop: Array<{ itemId: number; price: number }>;
  shopTitles: string[];
  /** The bots' gear: any of these in a bot's bag and not worn is put on as it enters (never a shop item). */
  gear: number[];
  /** The Scroll of Name Change a bot renames itself with; no renames without it. */
  renameScroll?: number;
  /**
   * 2026-11-24: the vendors' own stock lists, by name (a vendor's `stock`): what it sells, how many it holds when full
   * (the install's sends and restocks), and its price. A vendor never wears what it sells. None when not given.
   */
  vendorStock: Record<string, Array<{ itemId: number; count: number; price: number }>>;
  /**
   * 2026-12-09 (owner: "vendors vend expensive and change their position sometimes"): how the vendors play their shops,
   * their markup over their lists and the odds they change title or spot (`roles/vendorPlay.ts`); none: as before.
   */
  vendorPlay?: VendorPlay;
  /** 2026-12-09: more titles for the vendors of each stock list (by its name), beside a vendor's own; none when not given. */
  vendorTitles: Record<string, string[]>;
}

/**
 * A town and its fields, or a hunting ground: where its bots go, and about how many of the bots with no role of their
 * own do what at a time (all 0 when not given). `world`: the world it is in (1, Madrigal, when not given);
 * `arriveItem`: the Blinkwing that brings a bot back there (after a death sends it to another town or world);
 * `homeItem`: the Blinkwing to its town (2026-11-24: a hunter that cannot hunt goes home with it; `arriveItem` when none).
 */
export interface Region {
  roleTargets: Record<Role, number>; places: Places; world: number; arriveItem?: number; homeItem?: number;
  /** How a bot gets in on foot after it arrives: the way points (world 1, at least one) and the tower floor it starts on. */
  entry?: { walk: Vec3[]; towerFloor?: 1 | 2 | 3 | 4 | 5 };
}

/** Setup's job changes and skill lines, by the bot's final job id. */
export interface SetupPlan { jobChains: Record<string, number[]>; skillLines: Record<string, string[]> }

/** From the first to the second, low end first. */
export type Range = [number, number];

/**
 * 2026-12-09 (bot service part 2): how the bots hunt, rest and walk (the values are private: deploy/townbots/
 * behaviour.json). Each bot takes its own value in each range (`traits.ts`). Without it, the bots play as in part 1.
 */
export interface Behaviour {
  hunt: {
    /** HP % a bot drinks at, and below which it backs off when two or more monsters hit it. */
    potionAt: Range; backOffAt: Range;
    /** The share of its attacks that are plain hits between its skills. */
    plainHits: Range;
    /** The skills (`SI_*` ids) that hit an area: used to gather, never as single attacks. */
    areaSkills: number[];
    /** The level from which a bot with an area skill gathers monsters, and how many. */
    gatherFrom: number; gather: Range;
    /** Minutes of one hunt before a town trip; the odds that a hunt goes to the bot's favourite field. */
    runMin: Range; favourite: number;
  };
  traits: {
    /** The share of bots that hop while running, and how often (a minute); breaks an hour; social odds; stops a minute on a walk. */
    hopper: number; hopsPerMin: Range; breaksPerHour: Range; social: Range; pausesPerMin: Range;
  };
  /** A session's mood, picked by weight: it scales the bot's breaks and social odds. */
  moods: Array<{ name: string; weight: number; breaks: number; social: number }>;
  habits: {
    /** Minutes of a stand break and of an AFK. */
    stand: Range; afk: Range;
    /** HP % below which a hunter with no potion sits to heal. */
    sitBelow: number;
    /** Stops of a town trip; seconds at an NPC; shops looked at on a browse and seconds before each; seconds of watching a fight. */
    tripStops: Range; npcSec: Range; browseShops: Range; browseSec: Range; watchSec: Range;
    /** The motions (`MOT_BASE_*`) played after a level-up or a big kill. */
    emote: number[];
  };
}

export interface TownBotsSettings {
  /** The public gateway's `gateway.config.json`: the bots' own gateway takes its routes. */
  gatewayConfig: string;
  /** The bots' own gateway's port, on 127.0.0.1 only. */
  listenPort: number;
  assetsDir: string;
  logFile: string;
  /** Where the bots write what they hold of their supplies (for a refill), if anywhere. */
  stockFile?: string;
  /** By name: every bot's `home` is one of them. */
  regions: Record<string, Region>;
  bots: BotSpec[];
  replies: string[];
  items: ItemPlan;
  setup: SetupPlan;
  /** The words the bots' new names are made of; no renames without them. */
  names?: NameWords;
  /** 2026-11-24: what the bots shout and say (`talk.ts`); no shouts or small talk without it. */
  talk?: TalkPlan;
  /** 2026-12-09 (bot service): the regions of each worker thread, every region in one group; none: one worker, every region. */
  workerGroups?: string[][];
  /** 2026-12-09: when the bots play (the manager's sessions); none: every bot always on, logins spaced. */
  schedule?: Schedule;
  /** 2026-12-09: the manager's control API on 127.0.0.1 (the admin panel's Bots tab); none: no API. */
  control?: { port: number; secret: string };
  /** 2026-12-09: where the manager keeps its day (played minutes, deaths, holds, pause, targets) across restarts. */
  stateFile?: string;
  /** 2026-12-09 (part 2): how the bots hunt, rest and walk; none: as in part 1 (Auto Play hunting, no habit book). */
  behaviour?: Behaviour;
}

/** 2026-12-09: a bot's play habit: how long it plays a day and a session, and how many days a week it takes off. */
export type PlayHabit = 'casual' | 'regular' | 'heavy';
export const PLAY_HABITS: readonly PlayHabit[] = ['casual', 'regular', 'heavy'];

export interface HabitPlan {
  /** Its weight among the bots that are not vendors. */
  share: number;
  dailyMinutes: [number, number];
  sessionMinutes: [number, number];
  daysOffPerWeek: [number, number];
}

/** 2026-12-09: the day's online targets (vendors counted), its curve by Philippine hour, the login pace and the habits. */
export interface Schedule {
  peak: number;
  night: number;
  /** 24 numbers from 0 to 1, Philippine hours 0..23: 0 = the night target, 1 = the peak. */
  curve: number[];
  loginsPerMinute: number;
  /** After a start or a resume, the target climbs to its value over this long. */
  rampMinutes: number;
  habits: Record<PlayHabit, HabitPlan>;
  /** The usual hours a bot plays in (one picked per bot by share), Philippine hours; wraps past midnight when to <= from. */
  windows: Array<{ share: number; from: number; to: number }>;
}

/** What the shouters shout, the Vietnamese speakers' own shouts and small talk, and the Full Shout item shouters keep on. */
export interface TalkPlan {
  shouts: string[];
  viShouts: string[];
  viLines: string[];
  fullShout?: number;
  /** How often a shout comes across all the bots, from and to (seconds; 2026-11-24; 180-300 when not given). */
  shoutEverySeconds?: [number, number];
  /**
   * 2026-12-02 (owner: fewer buy/sell shouts): the buying and selling shouts, apart, and the share of shouts taken from
   * them (0-1; 0.1 when not given). A language's own `tradeShouts` go with its `shouts` the same way.
   */
  tradeShouts?: string[];
  tradeShare?: number;
  /**
   * 2026-12-02 (owner: more talk between the bots close by): the languages a bot with no language of its own talks in
   * with the bots near it (their `scripts`), one per bot from its account (a language listed twice is picked twice as
   * often); none: such a bot takes no part, as before. Its shouts, small talk and replies stay as they were.
   */
  chatLangs?: Array<Exclude<Lang, 'vi'>>;
  /** How long a bot waits after a talk before it starts another, from and to (seconds; 600-1200 when not given). */
  scriptWaitSeconds?: [number, number];
  /**
   * 2026-12-02 (owner: "lessen bot dialogs"): the share (0-1) of the bots with no language of their own that talk in one
   * of `chatLangs`, picked by account (the same ones every time); 1 when not given (all of them).
   */
  chatShare?: number;
  /** 2026-12-02: how long a bot waits between two of its small-talk lines, from and to (seconds; 480-1200 when not given). */
  lineWaitSeconds?: [number, number];
  /** 2026-12-02: the chance (0-1) that a bot says a line on its death or on a captain/boss kill (1 when not given). */
  reactChance?: number;
  /**
   * 2026-12-20 (owner: reduce the bot scripts by 90%): the share (0-1) of the shouts, scripted talks and small-talk lines
   * that still happen; 1 when not given (all of them). The rest are skipped and waited out. Replies to players stay.
   */
  talkShare?: number;
  /**
   * 2026-12-02 (owner: "make bot parties high level and actively using party skills"): a roster party's advanced-party
   * name, by its `party` id: 4-16 letters and digits, a letter first (the party window's own rule), no two alike. Its
   * leader in the game makes the party advanced with it; a party with none stays a plain party.
   */
  partyNames?: Record<string, string>;
  /**
   * 2026-12-02: what a party's leader whispers to a player who joined its party from the Party Finder, before it takes
   * them out of it (a language's own `partyNo` first; the bot's replies when there are none).
   */
  partyNo?: string[];
  /** The other languages' own talk, by language (not Vietnamese: it has its own lists above). */
  langs?: Partial<Record<Exclude<Lang, 'vi'>, LangTalk>>;
}

/**
 * One language's talk: shouts, small talk, replies, a line on dying and on a kill, and scripted talks between bots;
 * 2026-12-02: its buying and selling shouts apart (`TalkPlan.tradeShare`), and its Party Finder whispers.
 */
export interface LangTalk {
  shouts: string[]; lines: string[]; replies: string[]; deaths: string[]; kills: string[]; scripts: Script[];
  tradeShouts?: string[]; partyNo?: string[];
}

/** A talk between 2 or 3 bots: 3 to 8 lines, `who` being the speaker's number. */
export interface Script { speakers: 2 | 3; lines: Array<{ who: 0 | 1 | 2; text: string }> }

const DEFAULT_PORT = 8095;
const MAX_REPLY = 100;
/** A private shop's title, at most (the game's own field is longer). */
const MAX_TITLE = 30;

type Json = Record<string, unknown>;

function fail(path: string, why: string): never {
  throw new Error(`${path} ${why}`);
}

function obj(value: unknown, path: string): Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'must be an object');
  return value as Json;
}

function arr(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, 'must be a list');
  return value;
}

function str(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') fail(path, 'must be some text');
  return value;
}

function int(value: unknown, path: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) fail(path, `must be a whole number from ${min} to ${max}`);
  return value;
}

/**
 * 2026-12-10 (final review): the Motion window's motions that are no emote for a bot: a toggle, a teleport, or one that
 * needs a focused player (a bot has none: Cheer did nothing).
 */
const NOT_EMOTES: ReadonlySet<number> = new Set([MotId.BATTLE, MotId.SIT, MotId.PICKUP, MotId.ESCAPE, MotId.CHEER, MotId.AUTOATTACK, MotId.COUPLE]);

function emoteId(value: unknown, path: string): number {
  const id = int(value, path, 1, 100);
  if (motionProp(id) === undefined || NOT_EMOTES.has(id)) {
    fail(path, `${id} is not a plain motion of the Motion window (not Combat Stance, Sit, Pickup, Escape, Cheer, Auto Attack or Propose)`);
  }
  return id;
}

function num(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'must be a number');
  return value;
}

function vec(value: unknown, path: string): Vec3 {
  const list = arr(value, path);
  if (list.length !== 3) fail(path, 'must be [x, y, z]');
  return [num(list[0], `${path}[0]`), num(list[1], `${path}[1]`), num(list[2], `${path}[2]`)];
}

const ints = (value: unknown, path: string): number[] => arr(value, path).map((v, i) => int(v, `${path}[${i}]`, 0));
const vecs = (value: unknown, path: string): Vec3[] => arr(value, path).map((v, i) => vec(v, `${path}[${i}]`));

function bot(value: unknown, path: string): BotSpec {
  const b = obj(value, path);
  const name = str(b.name, `${path}.name`);
  const refused = validateCharacterName(name);
  if (refused !== undefined) fail(`${path}.name`, `is refused by the game: ${refused}`);
  const group = b.group as Group;
  if (!GROUPS.includes(group)) fail(`${path}.group`, `must be one of ${GROUPS.join(', ')}`);
  // the GM /level command's own ranges (FuncTextCmd.cpp TextCmd_Level): up to 15 is a Vagrant, 16-60 a first job
  // (JOB_MERCENARY..JOB_PUPPETEER), 61 and up a second job (JOB_KNIGHT..JOB_DOPPLER); a hero is a second job's hero
  // (JOB_KNIGHT_HERO..JOB_ELEMENTOR_HERO, 24-31) at 121-129 (MAX_LEGEND_LEVEL), set with `/level <job> <level> 2`
  const [minLevel, maxLevel, minJob, maxJob] = GROUP_RANGES[group];
  const level = int(b.level, `${path}.level`, minLevel, maxLevel);
  const job = int(b.job, `${path}.job`, minJob, maxJob);
  const pin = str(b.bankPin, `${path}.bankPin`);
  if (!/^\d{4}$/.test(pin)) fail(`${path}.bankPin`, 'must be 4 digits');
  const look = obj(b.look, `${path}.look`);
  const flag = (key: string): boolean => {
    if (b[key] !== undefined && typeof b[key] !== 'boolean') fail(`${path}.${key}`, 'must be true or false');
    return b[key] === true;
  };
  const role = b.role === undefined ? undefined : b.role as BotRole;
  if (role !== undefined && !BOT_ROLES.includes(role)) fail(`${path}.role`, `must be one of ${BOT_ROLES.join(', ')}`);
  if (b.lang !== undefined && !LANGS.includes(b.lang as Lang)) fail(`${path}.lang`, `must be one of ${LANGS.join(', ')}`);
  const title = b.title === undefined ? undefined : str(b.title, `${path}.title`);
  if (title !== undefined && title.length > MAX_TITLE) fail(`${path}.title`, `is longer than ${MAX_TITLE} characters`);
  if (title !== undefined && !gameText(title)) fail(`${path}.title`, 'has a character the game cannot show (windows-1252 only)');
  return {
    account: str(b.account, `${path}.account`).trim().toLowerCase(),
    password: str(b.password, `${path}.password`),
    bankPin: pin, name, home: str(b.home, `${path}.home`), group, level, job,
    look: { sex: int(look.sex, `${path}.look.sex`, 0, 1) as 0 | 1, hair: int(look.hair, `${path}.look.hair`, 0), face: int(look.face, `${path}.look.face`, 0) },
    renameSoon: flag('renameSoon'),
    rename: b.rename === undefined ? true : flag('rename'),
    ...(role === undefined ? {} : { role }),
    ...(b.spots === undefined ? {} : { spots: arr(b.spots, `${path}.spots`).map((v, i) => str(v, `${path}.spots[${i}]`)) }),
    ...(b.shopSpot === undefined ? {} : { shopSpot: int(b.shopSpot, `${path}.shopSpot`, 0) }),
    ...(title === undefined ? {} : { title }),
    ...(b.stock === undefined ? {} : { stock: str(b.stock, `${path}.stock`) }),
    ...(b.party === undefined ? {} : { party: str(b.party, `${path}.party`) }),
    support: flag('support'),
    ...(b.lang === undefined ? {} : { lang: b.lang as Lang }),
    shout: flag('shout'),
  };
}

/** A fixed role's needs, checked once the bot's region is known (the bots' paths: `bots[i]`). */
function checkRole(b: BotSpec, path: string, home: Region, vendorSpots: Map<number, string>): void {
  const p = home.places;
  if ((b.role === 'idle' || b.role === 'patrol') && p.town.length === 0) fail(`${path}.role`, `needs town points: ${b.home} has none`);
  if (b.role === 'hunter') {
    if (b.spots === undefined || b.spots.length === 0) fail(`${path}.spots`, 'must name at least one of its region\'s spots');
    b.spots.forEach((id, i) => { if (!p.spots.some((s) => s.id === id)) fail(`${path}.spots[${i}]`, `names no spot in ${b.home}`); });
  }
  if (b.role === 'giants') {
    if (p.spots.length === 0) fail(`${path}.role`, `needs spots: ${b.home} has none`);
    b.spots?.forEach((id, i) => { if (!p.spots.some((s) => s.id === id)) fail(`${path}.spots[${i}]`, `names no spot in ${b.home}`); });
  }
  if (b.role === 'vendor') {
    if (b.shopSpot === undefined) fail(`${path}.shopSpot`, 'must be given for a vendor');
    if (b.shopSpot >= p.shopSpots.length) fail(`${path}.shopSpot`, `must be below ${p.shopSpots.length} (${b.home}'s shop spots)`);
    const key = b.shopSpot;
    if (vendorSpots.has(key)) fail(`${path}.shopSpot`, `is ${vendorSpots.get(key)}'s already`);
    vendorSpots.set(key, path);
  }
}

function places(value: unknown, path: string): Places {
  const p = obj(value, path);
  const routesJson = obj(p.routes, `${path}.routes`);
  const routes: Record<string, Vec3[]> = {};
  for (const [name, points] of Object.entries(routesJson)) {
    routes[name] = vecs(points, `${path}.routes.${name}`);
    if (routes[name].length === 0) fail(`${path}.routes.${name}`, 'must have at least one point');
  }
  // a hunting ground may have none (nobody stands about there): the roles that need them say so
  const town = vecs(p.town, `${path}.town`);
  const spots = arr(p.spots, `${path}.spots`).map((value, i): Spot => {
    const at = `${path}.spots[${i}]`;
    const s = obj(value, at);
    const route = str(s.route, `${at}.route`);
    if (!Object.hasOwn(routes, route)) fail(`${at}.route`, `names no route in ${path}.routes`);
    const minLevel = int(s.minLevel, `${at}.minLevel`, 1, 150);
    return {
      id: str(s.id, `${at}.id`), center: vec(s.center, `${at}.center`), radius: int(s.radius, `${at}.radius`, 1, 100),
      kinds: ints(s.kinds, `${at}.kinds`), minLevel, maxLevel: int(s.maxLevel, `${at}.maxLevel`, minLevel, 150), route,
      max: s.max === undefined ? 2 : int(s.max, `${at}.max`, 1, 20),
    };
  });
  const parsed: Places = {
    town, lodestar: vec(p.lodestar, `${path}.lodestar`),
    shopSpots: vecs(p.shopSpots, `${path}.shopSpots`), spots, routes,
  };
  if (p.upgradeNpc !== undefined) {
    const npc = obj(p.upgradeNpc, `${path}.upgradeNpc`);
    parsed.upgradeNpc = { pos: vec(npc.pos, `${path}.upgradeNpc.pos`), npcId: str(npc.npcId, `${path}.upgradeNpc.npcId`) };
  }
  if (p.exits !== undefined) {
    parsed.exits = arr(p.exits, `${path}.exits`).map((value, i) => {
      const at = `${path}.exits[${i}]`, e = obj(value, at);
      const box = { minX: num(e.minX, `${at}.minX`), maxX: num(e.maxX, `${at}.maxX`), minZ: num(e.minZ, `${at}.minZ`), maxZ: num(e.maxZ, `${at}.maxZ`) };
      if (box.minX > box.maxX) fail(at, 'must have minX at most maxX');
      if (box.minZ > box.maxZ) fail(at, 'must have minZ at most maxZ');
      return box;
    });
  }
  if (p.revival !== undefined) parsed.revival = vecs(p.revival, `${path}.revival`);
  if (p.areas !== undefined) {
    const names = new Set<string>();
    parsed.areas = arr(p.areas, `${path}.areas`).map((value, i) => {
      const at = `${path}.areas[${i}]`, a = obj(value, at);
      const name = str(a.name, `${at}.name`);
      if (names.has(name)) fail(`${at}.name`, 'is the name of another area');
      names.add(name);
      const box = { name, minX: num(a.minX, `${at}.minX`), maxX: num(a.maxX, `${at}.maxX`), minZ: num(a.minZ, `${at}.minZ`), maxZ: num(a.maxZ, `${at}.maxZ`) };
      if (box.minX >= box.maxX) fail(at, 'must have minX below maxX');
      if (box.minZ >= box.maxZ) fail(at, 'must have minZ below maxZ');
      return box;
    });
  }
  if (p.npcs !== undefined) {
    parsed.npcs = arr(p.npcs, `${path}.npcs`).map((value, i) => {
      const at = `${path}.npcs[${i}]`, n = obj(value, at);
      const kind = str(n.kind, `${at}.kind`) as NpcKind;
      if (!NPC_KINDS.includes(kind)) fail(`${at}.kind`, `must be one of ${NPC_KINDS.join(', ')}`);
      return { pos: vec(n.pos, `${at}.pos`), kind };
    });
  }
  if (p.routeVariants !== undefined) {
    const variants: Record<string, Vec3[][]> = {};
    for (const [name, list] of Object.entries(obj(p.routeVariants, `${path}.routeVariants`))) {
      const at = `${path}.routeVariants.${name}`;
      if (!Object.hasOwn(routes, name)) fail(at, `names no route in ${path}.routes`);
      variants[name] = arr(list, at).map((points, i) => {
        const way = vecs(points, `${at}[${i}]`);
        if (way.length < 2) fail(`${at}[${i}]`, 'must have at least two points');
        return way;
      });
    }
    parsed.routeVariants = variants;
  }
  if (p.townLinks !== undefined) {
    const names = townNodes(parsed);
    parsed.townLinks = arr(p.townLinks, `${path}.townLinks`).map((value, i) => {
      const pair = arr(value, `${path}.townLinks[${i}]`);
      if (pair.length !== 2 || !names.has(String(pair[0])) || !names.has(String(pair[1]))) fail(`${path}.townLinks[${i}]`, "must be two names of the region's town places (town[i], lodestar, upgradeNpc, shopSpots[i], routes.<name>[0], revival[i])");
      return [String(pair[0]), String(pair[1])];
    });
  }
  return parsed;
}

/** A role a region cannot give: its target must be 0. */
const CANNOT: Array<[Role, (p: Places) => boolean, string]> = [
  ['farming', (p) => p.spots.length === 0, 'no field spots'],
  ['shop', (p) => p.shopSpots.length === 0, 'no shop spots'],
  ['upgrading', (p) => p.upgradeNpc === undefined, 'no upgrade NPC'],
  ['wandering', (p) => p.town.length === 0, 'no town points'],
  ['afk', (p) => p.town.length === 0, 'no town points'],
  ['giants', (p) => p.spots.length === 0, 'no field spots'],
];

function region(value: unknown, path: string): Region {
  const r = obj(value, path);
  const parsed = places(r.places, `${path}.places`);
  const targetsJson = r.roleTargets === undefined ? {} : obj(r.roleTargets, `${path}.roleTargets`);
  const roleTargets = Object.fromEntries(ROLES.map((role) => [role, targetsJson[role] === undefined && (r.roleTargets === undefined || role === 'giants') ? 0 : int(targetsJson[role], `${path}.roleTargets.${role}`, 0)])) as Record<Role, number>;
  for (const [role, missing, what] of CANNOT) {
    if (roleTargets[role] > 0 && missing(parsed)) fail(`${path}.roleTargets.${role}`, `must be 0: the region has ${what}`);
  }
  let entry: Region['entry'];
  if (r.entry !== undefined) {
    const e = obj(r.entry, `${path}.entry`);
    const walk = vecs(e.walk, `${path}.entry.walk`);
    if (walk.length === 0) fail(`${path}.entry.walk`, 'must have at least one point');
    entry = { walk, ...(e.towerFloor === undefined ? {} : { towerFloor: int(e.towerFloor, `${path}.entry.towerFloor`, 1, 5) as 1 | 2 | 3 | 4 | 5 }) };
  }
  return {
    roleTargets, places: parsed,
    ...(entry === undefined ? {} : { entry }),
    world: r.world === undefined ? 1 : int(r.world, `${path}.world`, 1, 9999),
    ...(r.arriveItem === undefined ? {} : { arriveItem: int(r.arriveItem, `${path}.arriveItem`, 1) }),
    ...(r.homeItem === undefined ? {} : { homeItem: int(r.homeItem, `${path}.homeItem`, 1) }),
  };
}

function items(value: unknown, path: string): ItemPlan {
  const it = obj(value, path);
  const upgrade = obj(it.upgrade, `${path}.upgrade`);
  const shop = arr(it.shop, `${path}.shop`).map((value, i) => {
    const s = obj(value, `${path}.shop[${i}]`);
    return { itemId: int(s.itemId, `${path}.shop[${i}].itemId`, 1), price: int(s.price, `${path}.shop[${i}].price`, 1) };
  });
  const gear = it.gear === undefined ? [] : ints(it.gear, `${path}.gear`);
  const spares = ints(upgrade.spares, `${path}.upgrade.spares`);
  // a worn shop item or upgrade spare would be sold or broken off the bot
  gear.forEach((id, i) => {
    if (shop.some((s) => s.itemId === id) || spares.includes(id)) fail(`${path}.gear[${i}]`, 'is also a shop item or an upgrade spare');
  });
  const vendorStock: ItemPlan['vendorStock'] = {};
  for (const [name, list] of Object.entries(it.vendorStock === undefined ? {} : obj(it.vendorStock, `${path}.vendorStock`))) {
    vendorStock[name] = arr(list, `${path}.vendorStock.${name}`).map((value, i) => {
      const p = `${path}.vendorStock.${name}[${i}]`, s = obj(value, p);
      return { itemId: int(s.itemId, `${p}.itemId`, 1), count: int(s.count, `${p}.count`, 1), price: int(s.price, `${p}.price`, 1) };
    });
  }
  const vendorTitles: ItemPlan['vendorTitles'] = {};
  for (const [name, list] of Object.entries(it.vendorTitles === undefined ? {} : obj(it.vendorTitles, `${path}.vendorTitles`))) {
    if (!Object.hasOwn(vendorStock, name)) fail(`${path}.vendorTitles.${name}`, 'names no list in items.vendorStock');
    vendorTitles[name] = arr(list, `${path}.vendorTitles.${name}`).map((v, i) => shopTitle(v, `${path}.vendorTitles.${name}[${i}]`));
  }
  const vendorPlay = it.vendorPlay === undefined ? undefined : playOf(it.vendorPlay, `${path}.vendorPlay`);
  const renameScroll = it.renameScroll === undefined ? undefined : int(it.renameScroll, `${path}.renameScroll`, 1);
  if (renameScroll !== undefined && gear.includes(renameScroll)) fail(`${path}.renameScroll`, 'is also a gear item');
  return {
    potions: ints(it.potions, `${path}.potions`),
    mpPotions: it.mpPotions === undefined ? [] : ints(it.mpPotions, `${path}.mpPotions`),
    fpPotions: it.fpPotions === undefined ? [] : ints(it.fpPotions, `${path}.fpPotions`),
    upgrade: { materials: ints(upgrade.materials, `${path}.upgrade.materials`), spares },
    shop,
    shopTitles: arr(it.shopTitles, `${path}.shopTitles`).map((v, i) => str(v, `${path}.shopTitles[${i}]`)),
    gear,
    ...(renameScroll === undefined ? {} : { renameScroll }),
    vendorStock,
    ...(vendorPlay === undefined ? {} : { vendorPlay }),
    vendorTitles,
  };
}

/** A shop title: some text the game can show (windows-1252), at most 30 characters. */
function shopTitle(value: unknown, path: string): string {
  const title = str(value, path);
  if (title.length > MAX_TITLE) fail(path, `is longer than ${MAX_TITLE} characters`);
  if (!gameText(title)) fail(path, 'has a character the game cannot show (windows-1252 only)');
  return title;
}

/** The odds of something, from 0 (never) to 1 (every time). */
function odds(value: unknown, path: string): number {
  const v = num(value, path);
  if (v < 0 || v > 1) fail(path, 'must be from 0 to 1');
  return v;
}

/** `items.vendorPlay`: a markup range above 0 (low end first, at most 100) and the retitle and move odds. */
function playOf(value: unknown, path: string): VendorPlay {
  const p = obj(value, path);
  const range = arr(p.markup, `${path}.markup`);
  if (range.length !== 2) fail(`${path}.markup`, 'must be two numbers, low end first');
  const low = num(range[0], `${path}.markup`), high = num(range[1], `${path}.markup`);
  if (!(low > 0) || high < low || high > 100) fail(`${path}.markup`, 'must be two numbers above 0 and at most 100, low end first');
  return { markup: [low, high], retitle: odds(p.retitle, `${path}.retitle`), move: odds(p.move, `${path}.move`) };
}

/** A word of a name: letters only, `min` to 12 (a name that stands alone is 4 at least: the game takes 4 to 16). */
function words(value: unknown, path: string, min = 2): string[] {
  const list = arr(value, path).map((v, i) => {
    const word = str(v, `${path}[${i}]`);
    if (!new RegExp(`^[A-Za-z]{${min},12}$`).test(word)) fail(`${path}[${i}]`, `must be ${min} to 12 letters`);
    return word;
  });
  if (list.length === 0) fail(path, 'must hold at least one word');
  return list;
}

function names(value: unknown, path: string): NameWords {
  const n = obj(value, path);
  return {
    names: words(n.names, `${path}.names`, 4),
    words: words(n.words, `${path}.words`, 4),
    first: words(n.first, `${path}.first`),
    second: words(n.second, `${path}.second`),
  };
}

function setup(value: unknown, path: string): SetupPlan {
  if (value === undefined) return { jobChains: {}, skillLines: {} };
  const s = obj(value, path);
  const chains = obj(s.jobChains ?? {}, `${path}.jobChains`);
  const lines = obj(s.skillLines ?? {}, `${path}.skillLines`);
  const jobChains: Record<string, number[]> = {};
  const skillLines: Record<string, string[]> = {};
  for (const [job, chain] of Object.entries(chains)) jobChains[job] = ints(chain, `${path}.jobChains.${job}`);
  for (const [job, list] of Object.entries(lines)) skillLines[job] = arr(list, `${path}.skillLines.${job}`).map((v, i) => str(v, `${path}.skillLines.${job}[${i}]`));
  return { jobChains, skillLines };
}

/** Checks a settings object; throws an `Error` that names the path of the first thing it refuses. */
export function parseSettings(json: unknown): TownBotsSettings {
  const root = obj(json, 'settings');
  const bots = arr(root.bots, 'bots').map((value, i) => bot(value, `bots[${i}]`));
  if (bots.length === 0) fail('bots', 'must list at least one bot');
  const seen = new Set<string>();
  bots.forEach((b, i) => {
    if (seen.has(b.account)) fail(`bots[${i}].account`, 'is listed twice');
    seen.add(b.account);
  });
  const regionsJson = obj(root.regions, 'regions');
  const regions: Record<string, Region> = {};
  for (const [name, value] of Object.entries(regionsJson)) regions[name] = region(value, `regions.${name}`);
  if (Object.keys(regions).length === 0) fail('regions', 'must name at least one region');
  bots.forEach((b, i) => { if (!Object.hasOwn(regions, b.home)) fail(`bots[${i}].home`, 'names no region in regions'); });
  const vendorSpots = new Map<string, Map<number, string>>();
  bots.forEach((b, i) => {
    if (!vendorSpots.has(b.home)) vendorSpots.set(b.home, new Map());
    checkRole(b, `bots[${i}]`, regions[b.home]!, vendorSpots.get(b.home)!);
  });
  for (const [name, r] of Object.entries(regions)) {
    // the targets are for the bots with no role of their own
    const living = bots.filter((b) => b.home === name && b.role === undefined).length;
    const total = ROLES.reduce((sum, role) => sum + r.roleTargets[role], 0);
    if (total > living) fail(`regions.${name}.roleTargets`, `add up to ${total}, more than the ${living} bots living there with no role of their own`);
  }
  const itemPlan = items(root.items, 'items');
  bots.forEach((b, i) => {
    if (b.stock !== undefined && !Object.hasOwn(itemPlan.vendorStock, b.stock)) fail(`bots[${i}].stock`, 'names no list in items.vendorStock');
  });
  const replies = arr(root.replies, 'replies').map((v, i) => str(v, `replies[${i}]`));
  if (replies.length === 0) fail('replies', 'must hold at least one line');
  replies.forEach((text, i) => {
    if (text.length > MAX_REPLY) fail(`replies[${i}]`, `is longer than ${MAX_REPLY} characters`);
    if (!gameText(text)) fail(`replies[${i}]`, 'has a character the game cannot show (windows-1252 only)');
  });
  const talkPlan = root.talk === undefined ? undefined : talk(root.talk, 'talk');
  // 2026-12-02: a party name is for a party of the roster (a mistyped id would leave a party plain)
  const parties = new Set(bots.map((b) => b.party).filter((p): p is string => p !== undefined));
  for (const party of Object.keys(talkPlan?.partyNames ?? {})) {
    if (!parties.has(party)) fail(`talk.partyNames.${party}`, 'names no party of the bots');
  }
  return {
    gatewayConfig: str(root.gatewayConfig, 'gatewayConfig'),
    listenPort: root.listenPort === undefined ? DEFAULT_PORT : int(root.listenPort, 'listenPort', 1, 65535),
    assetsDir: str(root.assetsDir, 'assetsDir'),
    logFile: str(root.logFile, 'logFile'),
    ...(root.stockFile === undefined ? {} : { stockFile: str(root.stockFile, 'stockFile') }),
    regions, bots, replies,
    items: itemPlan,
    setup: setup(root.setup, 'setup'),
    ...(root.names === undefined ? {} : { names: names(root.names, 'names') }),
    ...(talkPlan === undefined ? {} : { talk: talkPlan }),
    ...(root.workerGroups === undefined ? {} : { workerGroups: workerGroups(root.workerGroups, 'workerGroups', Object.keys(regions)) }),
    ...(root.schedule === undefined ? {} : { schedule: schedule(root.schedule, 'schedule') }),
    ...(root.control === undefined ? {} : { control: control(root.control, 'control') }),
    ...(root.stateFile === undefined ? {} : { stateFile: str(root.stateFile, 'stateFile') }),
    ...(root.behaviour === undefined ? {} : { behaviour: behaviourOf(root.behaviour, 'behaviour') }),
  };
}

/** Two numbers from `lo` to `hi`, low end first (`whole`: whole numbers). */
function range(value: unknown, path: string, lo: number, hi: number, whole = false): Range {
  const list = arr(value, path);
  if (list.length !== 2) fail(path, 'must be two numbers, low end first');
  const a = num(list[0], path), b = num(list[1], path);
  if (whole && (!Number.isInteger(a) || !Number.isInteger(b))) fail(path, 'must be two whole numbers, low end first');
  if (a < lo || b > hi) fail(path, `must be two numbers from ${lo} to ${hi}, low end first`);
  if (b < a) fail(path, 'must be two numbers, low end first');
  return [a, b];
}

/** A range above 0, to at most `hi`. */
function above0(value: unknown, path: string, hi: number): Range {
  const r = range(value, path, 0, hi);
  if (!(r[0] > 0)) fail(path, `must be two numbers above 0 and at most ${hi}, low end first`);
  return r;
}

/** `behaviour` (2026-12-09, part 2). */
function behaviourOf(value: unknown, path: string): Behaviour {
  const b = obj(value, path);
  const h = obj(b.hunt, `${path}.hunt`), t = obj(b.traits, `${path}.traits`), k = obj(b.habits, `${path}.habits`);
  const p = `${path}.hunt`, q = `${path}.traits`, r = `${path}.habits`;
  const moods = arr(b.moods, `${path}.moods`).map((m, i) => {
    const o = obj(m, `${path}.moods[${i}]`), at = `${path}.moods[${i}]`;
    const weight = num(o.weight, `${at}.weight`), breaks = num(o.breaks, `${at}.breaks`), social = num(o.social, `${at}.social`);
    if (!(weight > 0)) fail(`${at}.weight`, 'must be above 0');
    if (breaks < 0 || breaks > 10) fail(`${at}.breaks`, 'must be from 0 to 10');
    if (social < 0 || social > 10) fail(`${at}.social`, 'must be from 0 to 10');
    return { name: str(o.name, `${at}.name`), weight, breaks, social };
  });
  if (moods.length === 0) fail(`${path}.moods`, 'must hold at least one mood');
  return {
    hunt: {
      potionAt: range(h.potionAt, `${p}.potionAt`, 1, 99), backOffAt: range(h.backOffAt, `${p}.backOffAt`, 1, 99),
      plainHits: range(h.plainHits, `${p}.plainHits`, 0, 1),
      areaSkills: arr(h.areaSkills, `${p}.areaSkills`).map((v, i) => int(v, `${p}.areaSkills[${i}]`, 1)),
      gatherFrom: int(h.gatherFrom, `${p}.gatherFrom`, 1, 200), gather: range(h.gather, `${p}.gather`, 2, 10, true),
      runMin: above0(h.runMin, `${p}.runMin`, 24 * 60), favourite: odds(h.favourite, `${p}.favourite`),
    },
    traits: {
      hopper: odds(t.hopper, `${q}.hopper`), hopsPerMin: range(t.hopsPerMin, `${q}.hopsPerMin`, 0, 60),
      breaksPerHour: range(t.breaksPerHour, `${q}.breaksPerHour`, 0, 60), social: range(t.social, `${q}.social`, 0, 1),
      pausesPerMin: range(t.pausesPerMin, `${q}.pausesPerMin`, 0, 60),
    },
    moods,
    habits: {
      stand: above0(k.stand, `${r}.stand`, 120), afk: above0(k.afk, `${r}.afk`, 120), sitBelow: int(k.sitBelow, `${r}.sitBelow`, 1, 99),
      tripStops: range(k.tripStops, `${r}.tripStops`, 1, 10, true), npcSec: above0(k.npcSec, `${r}.npcSec`, 600),
      browseShops: range(k.browseShops, `${r}.browseShops`, 1, 10, true), browseSec: above0(k.browseSec, `${r}.browseSec`, 600),
      watchSec: above0(k.watchSec, `${r}.watchSec`, 600),
      emote: arr(k.emote, `${r}.emote`).map((v, i) => emoteId(v, `${r}.emote[${i}]`)),
    },
  };
}

/** Every region in exactly one group, no group empty. */
function workerGroups(value: unknown, path: string, regionNames: string[]): string[][] {
  const groups = arr(value, path).map((g, i) => arr(g, `${path}[${i}]`).map((n, j) => str(n, `${path}[${i}][${j}]`)));
  const seen = new Set<string>();
  groups.forEach((g, i) => {
    if (g.length === 0) fail(`${path}[${i}]`, 'must name at least one region');
    for (const name of g) {
      if (!regionNames.includes(name)) fail(path, `name ${name}, which is not in regions`);
      if (seen.has(name)) fail(path, `name ${name} twice`);
      seen.add(name);
    }
  });
  const missing = regionNames.filter((n) => !seen.has(n));
  if (missing.length > 0) fail(path, `leave out ${missing.join(', ')}: every region must be in a group`);
  return groups;
}

/** Two whole numbers from 0 to `max`, the smaller first. */
function wholeRange(value: unknown, path: string, max: number): [number, number] {
  const pair = arr(value, path);
  if (pair.length !== 2) fail(path, 'must be two numbers, from and to');
  const min = int(pair[0], `${path}[0]`, 0, max), top = int(pair[1], `${path}[1]`, 0, max);
  if (min > top) fail(path, 'must go from the smaller to the larger');
  return [min, top];
}

function weight(value: unknown, path: string): number {
  const n = num(value, path);
  if (n <= 0) fail(path, 'must be more than 0');
  return n;
}

function schedule(value: unknown, path: string): Schedule {
  const s = obj(value, path);
  const peak = int(s.peak, `${path}.peak`, 0, 10_000);
  const night = int(s.night, `${path}.night`, 0, 10_000);
  if (night > peak) fail(`${path}.night`, 'must not be above the peak');
  const curve = arr(s.curve, `${path}.curve`);
  if (curve.length !== 24) fail(`${path}.curve`, 'must be 24 numbers, one an hour');
  const habitsJson = obj(s.habits, `${path}.habits`);
  const habits = Object.fromEntries(PLAY_HABITS.map((name) => {
    const p = `${path}.habits.${name}`;
    const h = obj(habitsJson[name], p);
    return [name, {
      share: weight(h.share, `${p}.share`),
      dailyMinutes: wholeRange(h.dailyMinutes, `${p}.dailyMinutes`, 1440),
      sessionMinutes: wholeRange(h.sessionMinutes, `${p}.sessionMinutes`, 1440),
      daysOffPerWeek: wholeRange(h.daysOffPerWeek, `${p}.daysOffPerWeek`, 7),
    }];
  })) as Record<PlayHabit, HabitPlan>;
  const windows = arr(s.windows, `${path}.windows`).map((w, i) => {
    const p = `${path}.windows[${i}]`;
    const o = obj(w, p);
    return { share: weight(o.share, `${p}.share`), from: int(o.from, `${p}.from`, 0, 23), to: int(o.to, `${p}.to`, 0, 23) };
  });
  if (windows.length === 0) fail(`${path}.windows`, 'must hold at least one window');
  return {
    peak, night,
    curve: curve.map((c, i) => share(c, `${path}.curve[${i}]`)),
    loginsPerMinute: int(s.loginsPerMinute, `${path}.loginsPerMinute`, 1, 20),
    rampMinutes: int(s.rampMinutes, `${path}.rampMinutes`, 0, 240),
    habits, windows,
  };
}

/** The control API's port and its shared secret (24 characters at least). */
function control(value: unknown, path: string): { port: number; secret: string } {
  const c = obj(value, path);
  const secret = str(c.secret, `${path}.secret`);
  if (secret.length < 24) fail(`${path}.secret`, 'must be 24 characters or more');
  return { port: int(c.port, `${path}.port`, 1, 65535), secret };
}

/** Whether every character of `text` is a printable windows-1252 one (the game's own code page: no Thai script, no emoji). */
export function gameText(text: string): boolean {
  return isGameText(text);
}

/** One line of talk: at most 100 characters, windows-1252 only, sendable by the chat. */
function line(value: unknown, path: string): string {
  const text = str(value, path);
  if (text.length > MAX_REPLY) fail(path, `is longer than ${MAX_REPLY} characters`);
  if (!gameText(text)) fail(path, 'has a character the game cannot show (windows-1252 only)');
  try { chatBytes(text); } catch { fail(path, 'has a character the game\'s chat cannot send'); }
  return text;
}

/** A talk list: lines the game's chat can send, at most 100 characters each. */
function lines(value: unknown, path: string): string[] {
  return arr(value, path).map((v, i) => line(v, `${path}[${i}]`));
}

function script(value: unknown, path: string): Script {
  const s = obj(value, path);
  const speakers = int(s.speakers, `${path}.speakers`, 2, 3) as 2 | 3;
  const list = arr(s.lines, `${path}.lines`);
  if (list.length < 3 || list.length > 8) fail(`${path}.lines`, 'must have 3 to 8 lines');
  const spoken = new Set<number>();
  const parsed = list.map((value, i) => {
    const at = `${path}.lines[${i}]`, l = obj(value, at);
    const who = int(l.who, `${at}.who`, 0, speakers - 1) as 0 | 1 | 2;
    spoken.add(who);
    return { who, text: line(l.text, `${at}.text`) };
  });
  if (spoken.size < speakers) fail(`${path}.lines`, 'must have every speaker say at least one line');
  return { speakers, lines: parsed };
}

function langTalk(value: unknown, path: string): LangTalk {
  const t = obj(value, path);
  return {
    shouts: lines(t.shouts, `${path}.shouts`), lines: lines(t.lines, `${path}.lines`), replies: lines(t.replies, `${path}.replies`),
    deaths: lines(t.deaths, `${path}.deaths`), kills: lines(t.kills, `${path}.kills`),
    scripts: arr(t.scripts, `${path}.scripts`).map((v, i) => script(v, `${path}.scripts[${i}]`)),
    ...(t.tradeShouts === undefined ? {} : { tradeShouts: lines(t.tradeShouts, `${path}.tradeShouts`) }),
    ...(t.partyNo === undefined ? {} : { partyNo: lines(t.partyNo, `${path}.partyNo`) }),
  };
}

function langs(value: unknown, path: string): NonNullable<TalkPlan['langs']> {
  const out: NonNullable<TalkPlan['langs']> = {};
  for (const [key, v] of Object.entries(obj(value, path))) {
    if (key !== 'th' && key !== 'pt' && key !== 'en' && key !== 'tl') fail(`${path}.${key}`, 'must be th, pt, en or tl');
    out[key] = langTalk(v, `${path}.${key}`);
  }
  return out;
}

function talk(value: unknown, path: string): TalkPlan {
  const t = obj(value, path);
  const parsedLangs = t.langs === undefined ? undefined : langs(t.langs, `${path}.langs`);
  let chatLangs: TalkPlan['chatLangs'];
  if (t.chatLangs !== undefined) {
    chatLangs = arr(t.chatLangs, `${path}.chatLangs`).map((v, i) => {
      if (v !== 'th' && v !== 'pt' && v !== 'en' && v !== 'tl') fail(`${path}.chatLangs[${i}]`, 'must be th, pt, en or tl');
      if (parsedLangs?.[v] === undefined) fail(`${path}.chatLangs[${i}]`, `names a language ${path}.langs does not have`);
      return v;
    });
  }
  const tradeShare = t.tradeShare === undefined ? undefined : share(t.tradeShare, `${path}.tradeShare`);
  const chatShare = t.chatShare === undefined ? undefined : share(t.chatShare, `${path}.chatShare`);
  const reactChance = t.reactChance === undefined ? undefined : share(t.reactChance, `${path}.reactChance`);
  const talkShare = t.talkShare === undefined ? undefined : share(t.talkShare, `${path}.talkShare`);
  return {
    shouts: lines(t.shouts, `${path}.shouts`), viShouts: lines(t.viShouts, `${path}.viShouts`), viLines: lines(t.viLines, `${path}.viLines`),
    ...(t.fullShout === undefined ? {} : { fullShout: int(t.fullShout, `${path}.fullShout`, 1) }),
    ...(t.shoutEverySeconds === undefined ? {} : { shoutEverySeconds: secondsRange(t.shoutEverySeconds, `${path}.shoutEverySeconds`) }),
    ...(t.tradeShouts === undefined ? {} : { tradeShouts: lines(t.tradeShouts, `${path}.tradeShouts`) }),
    ...(tradeShare === undefined ? {} : { tradeShare }),
    ...(chatLangs === undefined ? {} : { chatLangs }),
    ...(t.scriptWaitSeconds === undefined ? {} : { scriptWaitSeconds: secondsRange(t.scriptWaitSeconds, `${path}.scriptWaitSeconds`) }),
    ...(chatShare === undefined ? {} : { chatShare }),
    ...(t.lineWaitSeconds === undefined ? {} : { lineWaitSeconds: secondsRange(t.lineWaitSeconds, `${path}.lineWaitSeconds`) }),
    ...(reactChance === undefined ? {} : { reactChance }),
    ...(talkShare === undefined ? {} : { talkShare }),
    ...(t.partyNames === undefined ? {} : { partyNames: partyNames(t.partyNames, `${path}.partyNames`) }),
    ...(t.partyNo === undefined ? {} : { partyNo: lines(t.partyNo, `${path}.partyNo`) }),
    ...(parsedLangs === undefined ? {} : { langs: parsedLangs }),
  };
}

/** A share or a chance: a number from 0 to 1. */
function share(value: unknown, path: string): number {
  const n = num(value, path);
  if (n < 0 || n > 1) fail(path, 'must be from 0 to 1');
  return n;
}

/** Advanced-party names by party id: the party window's rule (`troupNameCheck`), and no name twice (in any case). */
function partyNames(value: unknown, path: string): Record<string, string> {
  const out: Record<string, string> = {};
  const seen = new Map<string, string>();
  for (const [party, v] of Object.entries(obj(value, path))) {
    const name = str(v, `${path}.${party}`);
    if (!/^[A-Za-z][A-Za-z0-9]{3,15}$/.test(name)) fail(`${path}.${party}`, 'must be 4 to 16 letters and digits, a letter first');
    const lower = name.toLowerCase();
    if (seen.has(lower)) fail(`${path}.${party}`, `is ${path}.${seen.get(lower)!}'s name too`);
    seen.set(lower, party);
    out[party] = name;
  }
  return out;
}

/** From and to, in seconds: 10 to 3600, the first no more than the second. */
function secondsRange(value: unknown, path: string): [number, number] {
  const pair = arr(value, path);
  if (pair.length !== 2) fail(path, 'must be two numbers of seconds, from and to');
  const min = int(pair[0], `${path}[0]`, 10, 3600), max = int(pair[1], `${path}[1]`, 10, 3600);
  if (min > max) fail(path, 'must go from the smaller to the larger');
  return [min, max];
}

/** Reads a part given as a file name beside the settings file: JSON, or a .txt of one line each (blank lines skipped). */
function readPart(value: unknown, base: string): unknown {
  if (typeof value !== 'string') return value;
  const text = readFileSync(resolve(base, value), 'utf8');
  if (value.toLowerCase().endsWith('.txt')) return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
  return JSON.parse(text) as unknown;
}

/** Reads and checks the settings file; `items`, `replies`, `setup`, `names`, `talk`, `schedule`, `behaviour` and each region's `places` may be file names beside it. */
export function loadSettings(path: string): TownBotsSettings {
  const root = obj(JSON.parse(readFileSync(path, 'utf8')) as unknown, 'settings');
  const base = dirname(path);
  for (const key of ['items', 'replies', 'setup', 'names', 'talk', 'schedule', 'behaviour'] as const) root[key] = readPart(root[key], base);
  if (typeof root.regions === 'object' && root.regions !== null) {
    for (const region of Object.values(root.regions as Json)) {
      if (typeof region === 'object' && region !== null) (region as Json).places = readPart((region as Json).places, base);
    }
  }
  return parseSettings(root);
}
