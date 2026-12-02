// custom (owner 2026-11-24, the Item Directory): the respawn rows and the titled regions of a world's `.rgn` file, as the
// World reads them: CWorld::LoadRegion, ReadRespawn and ReadRegion (Source/_Common/WorldFile.cpp:413-809). A plain text
// file read word by word (CScript):
//
//   respawnN type index x y z count time attackCount left top right bottom              (respawn .. respawn7)
//            [dayMin dayMax hourMin hourMax itemMin itemMax]       version 2 and up
//            [aiState angle]                                       4 and up
//            [patrol] [patrolCycle]                                5, 6 and up
//            [control ...]                                         3 and up: 0, or 1 / 2 and the chest's CCtrlElem
//   region3 ... title 0|1 [{ IDS }] desc 0|1 [{ IDS }]             the rows readRegions reads (regions.ts)
//
// The row types are the OT_* object types: OT_CTRL 2 (a chest), OT_ITEM 4 (an item on the ground), OT_MOVER 5.

import { ScriptReader } from '../script/cscript';

/** MAX_CTRLDROPITEM, MAX_CTRLDROPMOB, MAX_TRAP (Source/_Common/CommonCtrl.h:9-11). */
const CTRL_DROP_ITEMS = 4;
const CTRL_DROP_MOBS = 3;
const TRAPS = 3;

/** A chest's drop settings (CCtrlElem's m_dwMinItemNum, m_dwMaxiItemNum, m_dwInsideItemKind[4], m_dwInsideItemPer[4]). */
export interface CtrlDrops {
  minItems: number;
  maxItems: number;
  items: number[];
  /** Each slot's chance out of 3,000,000,000 (`m_dwInsideItemPer >= xRandom( 3000000000 )`), unsigned. */
  chances: number[];
  /**
   * custom (owner 2026-12-02): the monsters opening it lets out (CCommonCtrl::DropNPC): each slot's mover
   * (`m_dwMonResKind[3]`) and how many (`m_dwMonResNum[3]`), as written.
   */
  mobKinds?: number[];
  mobCounts?: number[];
}

export interface RespawnRow {
  /** OT_CTRL 2, OT_ITEM 4, OT_MOVER 5. */
  type: number;
  index: number;
  x: number;
  z: number;
  /** `m_nMaxcb`. */
  count: number;
  /** The rectangle, left top right bottom (x, z). */
  rect: [number, number, number, number];
  /** A chest's settings, when the row has a control block. */
  ctrl?: CtrlDrops;
}

/** A region row that has a title (`title 1 { ... }`): its rectangle and the title's text. */
export interface TitledRegion {
  rect: [number, number, number, number];
  title: string;
}

/**
 * Reads a `.rgn` file's respawn rows and titled regions. `strings` is the world's string table (`<World>.txt.txt`), which
 * turns a title's `IDS_*` into its text; a title the table lacks stays its key.
 */
export function readRespawns(text: string, strings: ReadonlyMap<string, string>, file: string): {
  respawns: RespawnRow[];
  regions: TitledRegion[];
} {
  const r = new ScriptReader(text, new Map(), strings, {
    file, reader: 'readRespawns', cppRef: 'Source/_Common/WorldFile.cpp:555 CWorld::ReadRespawn',
  });
  const respawns: RespawnRow[] = [];
  const regions: TitledRegion[] = [];
  const n = (what: string): number => r.number(what);
  for (let tok = r.tokenOrEnd(); tok !== undefined; tok = r.tokenOrEnd()) {
    const word = tok.text;
    const respawn = /^respawn([2-7]?)$/.exec(word);
    if (respawn !== null) {
      const version = respawn[1] === '' ? 1 : Number(respawn[1]);
      const type = n('the type');
      const index = n('the index');
      const x = r.float('x');
      r.float('y');
      const z = r.float('z');
      const count = n('the count');
      n('the time');
      n('the attack count');
      const rect: [number, number, number, number] = [n('left'), n('top'), n('right'), n('bottom')];
      if (version >= 2) for (let i = 0; i < 6; i++) n('a day, hour or item limit');
      if (version >= 4) { n('the AI state'); r.float('the angle'); }
      if (version >= 5) n('the patrol');
      if (version >= 6) n('the patrol cycle');
      const row: RespawnRow = { type, index, x, z, count, rect };
      if (version >= 3) {
        const control = n('the control');
        if (control !== 0) {
          n('set'); n('set item');
          if (control === 2) n('set item count');
          n('set level'); n('quest'); n('flag');
          if (control === 2) { n('quest 1'); n('flag 1'); n('quest 2'); n('flag 2'); }
          n('gender');
          const jobs = version <= 6 ? 16 : 32;
          for (let i = 0; i < jobs; i++) n('a job');
          n('endurance');
          const minItems = n('min items') >>> 0;
          const maxItems = n('max items') >>> 0;
          const items = Array.from({ length: CTRL_DROP_ITEMS }, () => n('an inside item') >>> 0);
          const chances = Array.from({ length: CTRL_DROP_ITEMS }, () => n('an inside chance') >>> 0);
          const mobKinds = Array.from({ length: CTRL_DROP_MOBS }, () => n('a monster kind') >>> 0);
          const mobCounts = Array.from({ length: CTRL_DROP_MOBS }, () => n('a monster count') >>> 0);
          for (let i = 0; i < CTRL_DROP_MOBS; i++) n('an aggressive monster count');
          n('trap type'); n('trap chance'); n('trap delay');
          for (let i = 0; i < TRAPS * 2; i++) n('a trap');
          if (control === 2) { n('tele world'); n('tele x'); n('tele y'); n('tele z'); }
          row.ctrl = { minItems, maxItems, items, chances, mobKinds, mobCounts };
        }
      }
      respawns.push(row);
      continue;
    }
    if (word === 'region' || word === 'region2' || word === 'region3') {
      const newFormat = word !== 'region';
      n('type'); n('index');
      r.float('x'); r.float('y'); r.float('z');
      n('attribute'); n('music'); n('direct music');
      r.token('script'); r.token('sound');
      n('teleport world'); r.float('teleport x'); r.float('teleport y'); r.float('teleport z');
      const rect: [number, number, number, number] = [n('left'), n('top'), n('right'), n('bottom')];
      r.token('key');
      n('target key');
      if (word === 'region3') for (let i = 0; i < 11; i++) n('a region3 condition');
      const block = (what: string): string | null => {
        if (n(what) === 0) return null;
        r.token("'{'");
        const value = r.token(`the ${what} text`).text;
        r.token("'}'");
        return value;
      };
      if (newFormat) {
        r.token('title');
        const title = block('title');
        r.token('desc');
        block('desc');
        if (title !== null && title.trim() !== '') regions.push({ rect, title });
      } else {
        block('description');
      }
    }
  }
  return { respawns, regions };
}
