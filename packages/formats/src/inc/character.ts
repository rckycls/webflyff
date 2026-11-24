// NPC definitions (`character.inc`, `character-etc.inc`, `character-school.inc`), copying
// CProject::LoadCharacter (Source/_Common/Project.cpp:2886). Each file is a list of
//
//   Key
//   {
//       setting { AddMenu( MMI_DIALOG ); SetImage ( IDS_CHARACTER_INC_000000 ); m_szDialog= "Key.txt"; ... }
//       SetName ( IDS_CHARACTER_INC_000001 );
//   }
//
// read token by token (CScript, so an `IDS_*` name gives the string-table text and `MMI_*`, `LANG_*` ... are
// #defines). The loader only looks at the words it knows, whatever the nesting (`{` and `}` anywhere count),
// and each known statement reads exactly the tokens its arguments take; everything else is skipped one token at
// a time. This keeps the key and the name and reads (and drops) the rest the way the C++ does, so a statement
// that spells a word of another statement in a string still reads right.
//
// Build flags of the client (Neuz/VersionCommon.h): `__VER` 15, `__RULE_0615`, `__NPC_BUFF`, `__CHIPI_DYO`,
// `__TELEPORTER` on; the language tests (`::GetLanguage()`) only decide what the C++ stores, which is dropped here.

import { ScriptReader } from '../script/cscript';

export interface CharacterDef {
  menus?: number[];
  dialogFile?: string;
  vendorTabs?: Record<number, string>;
  vendorType?: number;
  /** AddTeleport order is the server's destination index; V15 targets Madrigal. */
  teleports?: Array<{ x: number; z: number }>;
  /** `SetMusic( bgm )`: `m_dwMusicId`, the track its dialog plays (WndDialog.cpp:290-297), when it names one. */
  music?: number;
  /**
   * `SetImage( image );` or `m_szChar = ( image );`: `m_szChar`, the picture of `Client/Char` the dialogue shows
   * (Project.cpp:2995-3021, WndDialog.cpp:294), the last one in the block; none when the text is empty.
   */
  image?: string;
  /** The first token of the block as written (`CHARACTER::m_szKey`; the C++ looks characters up in lower case). */
  key: string;
  /**
   * 2026-11-24 (item directory), only with `vendor`: `AddVendorItem` (and `AddVendorItemLang` for the World's language)
   * rows, `m_venderItemAry[ slot ]`: the items of a kind, job and `dwItemRare` range the shop tab sells.
   */
  vendorItems?: Array<{ slot: number; kind3: number; job: number; min: number; max: number }>;
  /** 2026-11-24, only with `vendor`: `AddVendorItem2( slot, item )`, `m_venderItemAry2` (a chip vendor's own list). */
  vendorItems2?: Array<{ slot: number; item: number }>;
  /** `m_strName`: the text of `SetName ( IDS_... )` or `m_szName = ...`, the last one in the block; '' if none. */
  name: string;
}

const READER = 'readCharacterInc';
const CPP_REF = 'Source/_Common/Project.cpp:2886 CProject::LoadCharacter';

/**
 * What each statement reads after its name, one letter per read of the C++ (Project.cpp:2925-3195):
 * t = GetToken, n = GetNumber, f = GetFloat, l = CProject::GetLangScript (ProjectCmn.cpp:593: a token, then the
 * two tokens `)` and `;`). The statements that set the name, SetEquip, SetLang and randomItem are in the loop.
 */
const STATEMENTS: ReadonlyMap<string, string> = new Map([
  ['SetFigure', 'tntntntn'], // ( mover , hair mesh , hair colour , head mesh
  ['SetMusic', 'tn'], // ( bgm
  ['m_nStructure', 'tn'], // = structure
  ['m_szDialog', 'tt'], // = "file"
  ['m_szDlgQuest', 'tt'], // = "file"
  ['AddMenuLang', 'tntntnt'], // ( lang , sublang , menu )
  ['AddMenu', 'tnt'], // ( menu )
  ['AddVenderSlot', 'tnttt'], // ( slot , "name" )
  ['AddVendorSlot', 'tntl'], // ( slot , name ) ;
  ['AddVendorSlotLang', 'tntntntl'], // __RULE_0615: ( lang , sublang , slot , name ) ;
  // __RULE_0615: ( lang , sublang , slot , kind3 , job , min , max , total )
  ['AddVendorItemLang', 'tntntntntntntntnt'],
  ['AddVenderItem', 'tntntntntntnt'], // ( slot , kind3 , job , min , max , total )
  ['AddVendorItem', 'tntntntntntnt'],
  ['AddVenderItem2', 'tntnt'], // __VER >= 11: ( slot , item )
  ['AddVendorItem2', 'tntnt'],
  ['SetVenderType', 'tnt'], // ( type )
  ['SetBuffSkill', 'tntntntntnt'], // __NPC_BUFF: ( skill , level , min level , max level , ms )
  ['SetOutput', 'ttt'], // __CHIPI_DYO: ( TRUE | FALSE )
  ['AddTeleport', 'tftft'], // __VER >= 15: ( x , z )
]);

/**
 * Reads the text of a character script (see `decodeScript`), characters in file order. `strings` is the merged
 * string table (see `readStringTable`) that turns an `IDS_*` name into text.
 *
 * A key that appears twice is returned twice; the C++ keeps the later one (m_mapCharacter.SetAt, keyed by the
 * lower-cased key). `SetName` with an empty text gives ' ' (GetLangScript). A block the script ends inside
 * throws a FormatError (the C++ stops reading and keeps the half-read character), as does a name that is not
 * defined, or a statement that stops early.
 */
export function readCharacterInc(
  text: string,
  defines: ReadonlyMap<string, number>,
  strings: ReadonlyMap<string, string>,
  file = 'character.inc',
  vendor?: { language: number; subLanguage: number },
): CharacterDef[] {
  const r = new ScriptReader(text, defines, strings, { file, reader: READER, cppRef: CPP_REF });
  const characters: CharacterDef[] = [];

  // CProject::GetLangScript: a token (the text), then `)` and `;`; an empty text becomes a single space
  const langScript = (): string => {
    const value = r.token('a name').text;
    r.token("')'");
    r.token("';'");
    return value === '' ? ' ' : value;
  };

  let keyToken = r.tokenOrEnd(); // script.GetToken(); strName = script.Token
  while (keyToken !== undefined) {
    const character: CharacterDef = { key: keyToken.text, name: '' };
    characters.push(character);
    r.token("'{'"); // the C++ does not check it is one

    let block = 1;
    while (block > 0) {
      const statement = r.tokenOrEnd();
      if (statement === undefined) return r.fail(`the script ends inside the block of "${character.key}"`, keyToken);

      switch (statement.text) {
        case 'AddTeleport': {
          if (r.token().text !== '(') r.fail('expected teleport coordinates', statement);
          const x = r.float('teleport x');
          if (r.lastToken()?.kind !== 'number' || r.token().text !== ',') r.fail('invalid teleport x coordinate', statement);
          const z = r.float('teleport z');
          if (r.lastToken()?.kind !== 'number' || r.token().text !== ')') r.fail('invalid teleport z coordinate', statement);
          if (!Number.isFinite(x) || !Number.isFinite(z) || x < 0 || z < 0) r.fail('invalid teleport destination', statement);
          (character.teleports ??= []).push({ x, z }); break;
        }
        case 'AddMenu':
          r.token(); (character.menus ??= []).push(r.number('a menu')); r.token(); break;
        case 'AddMenuLang': {
          r.token(); const language = r.number('language'); r.token(); const sub = r.number('sub-language'); r.token();
          const menu = r.number('menu'); r.token();
          if (language === (defines.get('LANG_ENG') ?? 9) && (sub === 0 || sub === (defines.get('LANG_SUB_USA') ?? 1))) (character.menus ??= []).push(menu);
          break;
        }
        case 'm_szDialog':
          r.token(); character.dialogFile = r.token('dialogue file').text; break;
        case 'm_szChar': // = ( image ) ;  (the C++ reads GetLangScript after one token)
        case 'SetImage': { // ( image ) ;
          r.token();
          const image = langScript().trim();
          if (image !== '') character.image = image;
          else delete character.image;
          break;
        }
        case 'SetVenderType':
          r.token(); character.vendorType = r.number('vendor type'); r.token(); break;
        case 'SetMusic': { // ( bgm: m_dwMusicId = GetNumber (Project.cpp:2983-2987)
          r.token();
          const music = r.number('music');
          if (music > 0) character.music = music;
          else delete character.music;
          break;
        }
        case 'AddVendorSlot': {
          r.token(); const slot = r.number('vendor tab'); r.token();
          const label = langScript();
          if (slot >= 0 && slot < 4) (character.vendorTabs ??= {})[slot] = label;
          break;
        }
        case 'AddVendorSlotLang': {
          r.token(); const language = r.number('language'); r.token(); const sub = r.number('sub-language'); r.token();
          const slot = r.number('vendor tab'); r.token(); const label = langScript();
          if (slot >= 0 && slot < 4 && language === (defines.get('LANG_ENG') ?? 9) && (sub === 0 || sub === (defines.get('LANG_SUB_USA') ?? 1))) (character.vendorTabs ??= {})[slot] = label;
          break;
        }
        case '{':
          block++;
          break;
        case '}':
          block--;
          break;
        case 'randomItem': {
          // CProject::InterpretRandomItem (Project.cpp:3200): up to the first `}`, which the block count never sees
          // (the C++ also tests for `;`, and reads the next token either way)
          r.token("'{'");
          let item = r.token();
          while (item.text[0] !== '}') item = r.token();
          break;
        }
        case 'SetEquip': {
          let at = r.token("'('");
          while (at.text[0] !== ')') {
            r.number('an equipment item'); // dwEquip
            at = r.token("',' or ')'");
          }
          break;
        }
        case 'm_szName':
          r.token("'='");
          character.name = r.token('a name').text;
          break;
        case 'SetName':
          r.token("'('");
          character.name = langScript();
          break;
        case 'SetLang': {
          r.token("'('");
          r.number('a language'); // wLang
          if (r.token("',' or ')'").text === ',') r.number('a sub-language');
          else r.token("')'");
          break;
        }
        default: {
          // 2026-11-24 (item directory): the shop lists, kept only when asked (Project.cpp:3120-3175)
          if (vendor !== undefined && /^AddVend[oe]rItem(Lang|2)?$/.test(statement.text)) {
            const n = (what: string): number => {
              const value = r.number(what);
              r.token(`the separator after ${what}`);
              return value;
            };
            r.token("'('");
            if (statement.text.endsWith('2')) {
              const slot = n('the vendor tab');
              const item = n('the item');
              (character.vendorItems2 ??= []).push({ slot, item });
            } else {
              const lang = statement.text.endsWith('Lang') ? [n('the language'), n('the sub-language')] : null;
              const slot = n('the vendor tab');
              const kind3 = n('the kind');
              const job = n('the job');
              const min = n('the first unique');
              const max = n('the last unique');
              n('the total');
              if (lang === null || (lang[0] === vendor.language && lang[1] === vendor.subLanguage)) {
                (character.vendorItems ??= []).push({ slot, kind3, job, min, max });
              }
            }
            break;
          }
          const pattern = STATEMENTS.get(statement.text);
          if (pattern !== undefined) {
            const what = `an argument of ${statement.text}`;
            for (const read of pattern) {
              if (read === 't') r.token(what);
              else if (read === 'n') r.number(what);
              else if (read === 'f') r.float(what);
              else langScript();
            }
          }
        }
      }
    }

    keyToken = r.tokenOrEnd(); // the next key, or the end of the script
  }

  return characters;
}
