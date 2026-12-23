import { describe, expect, it } from 'vitest';
import { CLIENT_HALVES, runClientHalf } from '../src/world/gmCommands';
import type { ClientHalfContext } from '../src/world/gmCommands';
import { EVENT_GM_COMMANDS, isEventGm, isGameMaster } from '../src/world/authorization';
import { lineAction, suggest } from '../src/world/hud/chatCommands';
import { CHAT_COMMANDS, EMOTICONS } from '../src/world/hud/chatCommandTable';

const TEXTS: Record<string, { text: string; color: number }> = {
  TID_GAME_NOWPOSITION: { text: 'Position : x = %f, y = %f, z = %f', color: 0xffccffcc },
  TID_GAME_CHOICESKILL: { text: 'Please select from the skills in your skill window.', color: 0xff990000 },
  TID_GAME_SKILLLEVELLIMIT: { text: "Set %s' skill level: 1 ~ %d.", color: 0xff990000 },
  TID_GAME_GAMETEXT001: { text: '/slv %d %d', color: 0xff990000 },
};
const JOBS = ['Vagrant', 'Mercenary', 'Acrobat', 'Assist', 'Magician', 'Puppeteer', 'Knight', 'Blade', 'Jester', 'Ranger',
  'Ringmaster', 'Billposter', 'Psykeeper', 'Elementor', 'Gatekeeper', 'Doppler', 'Knight'].map((title) => ({ title }));
const RED = 0xffff0000;

function ctx(over: Partial<ClientHalfContext> = {}): ClientHalfContext {
  return {
    focus: null, chosenSkill: null, foodMillOpen: false, jobs: JOBS, pos: [6968, 100.5, 3328],
    now: new Date(2026, 10, 10, 9, 5, 7), text: (id) => TEXTS[id], ...over,
  };
}

describe('the client halves of FuncTextCmd.cpp (2026-11-10)', () => {
  it('/position and /Time print in the System window (TextCmd_Position :3568-3578, TextCmd_Time :170-183)', () => {
    expect(runClientHalf('position', '', '/pos', ctx()).lines).toEqual([
      { text: 'Position : x = 6968.000000, y = 100.500000, z = 3328.000000', color: 0xffccffcc },
    ]);
    expect(runClientHalf('Time', '', '/ti', ctx()).lines).toEqual([{ text: 'Real Time - 09:05:07', color: 0xffffffff }]);
  });

  it('/jobname prints the four red lines of TextCmd_JobName (:3723-3760), V15 defineJob.h ranges', () => {
    expect(runClientHalf('jobname', '', '/jn', ctx()).lines).toEqual([
      { text: 'Expert Job : Mercenary, Acrobat, Assist, Magician, Puppeteer', color: RED },
      { text: 'Expert Level : 16 ~ 60', color: RED },
      { text: 'Professional Job : Knight, Blade, Jester, Ranger, Ringmaster, Billposter, Psykeeper, Elementor, Gatekeeper, Doppler', color: RED },
      { text: 'Professional Level : 60 ~~~ ', color: RED },
    ]);
  });

  it('/ip asks for the focused player by name, else goes as typed (TextCmd_ip :3610-3630)', () => {
    expect(runClientHalf('ip', '', '/ip', ctx({ focus: { isPlayer: true, name: 'Rocky' } })).send).toBe('/ip Rocky');
    expect(runClientHalf('ip', 'Bob', '/ip Bob', ctx({ focus: { isPlayer: false, name: 'Aibatt' } })).send).toBe('/ip Bob');
    expect(runClientHalf('ip', 'Bob', '/ip Bob', ctx()).send).toBe('/ip Bob');
  });

  it('/skilllevel takes the skill window\'s chosen skill and sends "/slv skill level" (TextCmd_SkillLevel :1356-1404)', () => {
    expect(runClientHalf('skilllevel', '5', '/slv 5', ctx())).toEqual({
      lines: [{ text: 'Please select from the skills in your skill window.', color: RED }],
    });
    const chosen = { skill: 3, name: 'Clean Hit', expertMax: 20 };
    expect(runClientHalf('skilllevel', '5', '/slv 5', ctx({ chosenSkill: chosen }))).toEqual({ send: '/slv 3 5', lines: [] });
    expect(runClientHalf('skilllevel', '21', '/slv 21', ctx({ chosenSkill: chosen }))).toEqual({
      lines: [{ text: "Set Clean Hit' skill level: 1 ~ 20.", color: RED }],
    });
    expect(runClientHalf('skilllevel', '1', '/slv 1', ctx({ chosenSkill: { ...chosen, expertMax: 0 } })).send).toBeUndefined();
  });

  it('/createitem and /indirect with no words open a window Neuz has and send nothing; with words they go as typed', () => {
    expect(runClientHalf('createitem', '', '/ci', ctx())).toEqual({ lines: [] });
    expect(runClientHalf('createitem', '2800 5', '/ci 2800 5', ctx()).send).toBe('/ci 2800 5');
    expect(runClientHalf('indirect', '', '/id', ctx())).toEqual({ lines: [] });
    expect(runClientHalf('indirect', '9002 Hello', '/id 9002 Hello', ctx()).send).toBe('/id 9002 Hello');
  });

  it('/makepetfeed opens the food mill first, then goes as typed; /ClearPetName sends its packet', () => {
    expect(runClientHalf('makepetfeed', '', '/mpf', ctx())).toEqual({ lines: [], openFoodMill: true });
    expect(runClientHalf('makepetfeed', '', '/mpf', ctx({ foodMillOpen: true })).send).toBe('/mpf');
    expect(runClientHalf('ClearPetName', '', '/cpn', ctx())).toEqual({ lines: [], clearPetName: true });
  });

  it('/Piercing needs the item of its window: nothing sent', () => {
    expect(runClientHalf('Piercing', '3', '/pier 3', ctx())).toEqual({ lines: [] });
  });

  it('2026-11-11: /ResistItem opens its window first; open, "/ritem objid element rao ao" (FuncTextCmd.cpp:1612-1661)', () => {
    expect(runClientHalf('ResistItem', '1 10 5', '/ritem 1 10 5', ctx())).toEqual({ lines: [], openResistItem: true });
    const open = (slot: number | null) => ctx({ resistItemSlot: slot });
    expect(runClientHalf('ResistItem', '1 10 5', '/ritem 1 10 5', open(7))).toEqual({ lines: [], send: '/ritem 7 1 10 5' });
    // element 0 makes the element upgrade 0; a missing word reads 0
    expect(runClientHalf('ResistItem', '0 10 5', '/ritem 0 10 5', open(7))).toEqual({ lines: [], send: '/ritem 7 0 0 5' });
    expect(runClientHalf('ResistItem', '3', '/ritem 3', open(7))).toEqual({ lines: [], send: '/ritem 7 3 0 0' });
    // out of range, or an empty slot: nothing
    for (const args of ['6 1 1', '1 21 1', '1 1 11', '1 -1 0']) expect(runClientHalf('ResistItem', args, '', open(7))).toEqual({ lines: [] });
    expect(runClientHalf('ResistItem', '1 10 5', '', open(null))).toEqual({ lines: [] });
  });

  it('lineAction runs these TCM_BOTH commands here, with the line as typed', () => {
    const ADMIN = 'P'.charCodeAt(0);
    for (const name of CLIENT_HALVES) expect(CHAT_COMMANDS.some((c) => c.names[0] === name && c.route === 'both')).toBe(true);
    expect(lineAction('/ci 2800 5', ADMIN, CHAT_COMMANDS, EMOTICONS))
      .toEqual({ kind: 'client', command: 'createitem', args: '2800 5', line: '/ci 2800 5' });
    expect(lineAction('/ud', ADMIN, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'send' });
    expect(lineAction('/ci 2800', 'F'.charCodeAt(0), CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'drop' });
  });

  it('2026-12-10: an Event GM (K) has its twelve commands and no other GM command', () => {
    const K = 'K'.charCodeAt(0);
    const names = CHAT_COMMANDS.filter((c) => c.auth > 'K'.charCodeAt(0)).map((c) => c.names[0]!);
    for (const name of EVENT_GM_COMMANDS) expect(CHAT_COMMANDS.some((c) => c.names[0] === name)).toBe(true);
    expect(EVENT_GM_COMMANDS.size).toBe(12); // 2026-12-23: and gmstat, the GM Panel's
    expect(names.filter((name) => lineAction(`/${name} 1`, K, CHAT_COMMANDS, EMOTICONS).kind !== 'drop').sort())
      .toEqual([...EVENT_GM_COMMANDS].filter((name) => name !== 'system').sort());
    // /ci and /sro are TCM_BOTH: /ci runs its client half, which sends the line as typed
    expect(lineAction('/ci 500 1', K, CHAT_COMMANDS, EMOTICONS))
      .toEqual({ kind: 'client', command: 'createitem', args: '500 1', line: '/ci 500 1' });
    expect(lineAction('/sro 1 5', K, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'send' });
    expect(lineAction('/sys Hello', K, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'send' });
    for (const line of ['/getgold 1', '/aroundkill', '/undying2']) {
      expect(lineAction(line, K, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'drop' });
    }
    const shown = suggest('/c', K, CHAT_COMMANDS).rows.map((row) => row.name);
    expect(shown).toContain('createitem');
    expect(shown).toContain('createnpc');
    expect(shown).not.toContain('changejob');
    // a helper (J) below it and a player get none of them
    expect(lineAction('/ci 500 1', 'J'.charCodeAt(0), CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'drop' });
    expect(isEventGm(K)).toBe(true);
    expect(isEventGm('L'.charCodeAt(0))).toBe(false);
    expect(isGameMaster(K)).toBe(false); // no GM extras
  });

  it("2026-12-08: the World's custom commands go to the server, by their names and authorization (FuncTextCmd.cpp)", () => {
    const ADMIN = 'P'.charCodeAt(0), GM3 = 'N'.charCodeAt(0), PLAYER = 'F'.charCodeAt(0);
    for (const line of ['/hns start', '/hideseek reload', '/dungeonreload', '/assistcooldown 5', '/dungeonresetall 245']) {
      expect(lineAction(line, ADMIN, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'send' });
      expect(lineAction(line, GM3, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'drop' });
    }
    for (const line of ['/dungeonreset Someone', '/assistcdclear']) {
      expect(lineAction(line, GM3, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'send' });
      expect(lineAction(line, PLAYER, CHAT_COMMANDS, EMOTICONS)).toEqual({ kind: 'drop' });
    }
    expect(suggest('/hid', ADMIN, CHAT_COMMANDS).rows.some((row) => row.name === 'hideseek')).toBe(true);
    expect(suggest('/hns ', ADMIN, CHAT_COMMANDS).rows[0]?.command.usage).toBe('start | stop | spots | add | del | reload');
    // 2026-12-08 (Dark Ivillis 2): /dungeonresetall (admin) and the dungeon id after /dungeonreset's name
    expect(suggest('/dungeonresetall ', ADMIN, CHAT_COMMANDS).rows[0]?.command.usage).toBe('[dungeon id]');
    expect(suggest('/dungeonreset ', GM3, CHAT_COMMANDS).rows[0]?.command.usage).toBe('<character name> [dungeon id]');
  });
});
