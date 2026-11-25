import { describe, expect, it } from 'vitest';
import { OwnMover } from '@flyffweb/client/src/world/ownMover';
import { ActMsg, ObjSta, ObjStaF } from '@flyffweb/client/src/world/sim/constants';
import { addedPlayer, moverFrom } from '@flyffweb/client/test/helpers/movers';
import { botWalkTo, letterRefusal, ownMoverSends, renameMover, rulesStep, heardWhileJoining } from '../src/body';

describe('ownMoverSends (2026-11-26, live with 270: sitting hunters never stood up)', () => {
  it('a walk asked of a sitting bot sends STANDUP first, then the DESTPOS', () => {
    const sent: string[] = [];
    const session = {
      sendMoved: () => sent.push('moved'),
      sendBehavior: () => sent.push('behavior'),
      sendDestPos: (pos: number[]) => sent.push(`destPos ${pos.join(',')}`),
      sendCorr: () => sent.push('corr'),
      sendMotion: (message: number) => sent.push(`motion ${message}`),
    };
    const own = moverFrom(addedPlayer(1, { self: true }, { pos: [100, 0, 100], angle: 0, state: ObjSta.SIT, stateFlag: ObjStaF.SIT }));
    const mover = new OwnMover(ownMoverSends(session as never), { tick: () => 1n }, { show: () => {} });
    botWalkTo(mover, own, [120, 0, 100]);
    expect(sent).toEqual([`motion ${ActMsg.STANDUP}`, 'destPos 120,0,100']);
  });

  it('a standing bot just walks', () => {
    const sent: string[] = [];
    const session = { sendMoved: () => {}, sendBehavior: () => {}, sendCorr: () => {}, sendDestPos: () => sent.push('destPos'), sendMotion: () => sent.push('motion') };
    const own = moverFrom(addedPlayer(1, { self: true }, { pos: [100, 0, 100], angle: 0, state: ObjSta.STAND, stateFlag: 0 }));
    botWalkTo(new OwnMover(ownMoverSends(session as never), { tick: () => 1n }, { show: () => {} }), own, [120, 0, 100]);
    expect(sent).toEqual(['destPos']);
  });
});

describe('heardWhileJoining (2026-11-24 review)', () => {
  it("passes on the join bundle's party and SM modes (its party, its Full Shout); nothing else", () => {
    expect(['partyMember', 'smMode', 'smModeAll'].every(heardWhileJoining)).toBe(true);
    expect(heardWhileJoining('chat')).toBe(false);
    expect(heardWhileJoining('moverDeath')).toBe(false);
  });
});

describe('renameMover', () => {
  it("gives a renamed player's mover its new name, as WorldScreen.renamePlayer does", () => {
    const player = { kind: 'player', name: 'Abcd', added: { player: { playerId: 7, name: 'Abcd' } } };
    const world = { moverByPlayerId: (id: number) => (id === 7 ? player : undefined) };
    renameMover(world as never, 7, 'ZorbyTrel');
    expect(player.name).toBe('ZorbyTrel');
    expect(player.added.player.name).toBe('ZorbyTrel');
    expect(() => renameMover(world as never, 8, 'Nobody')).not.toThrow();
  });
});

describe('rulesStep', () => {
  it('runs as WorldScreen.step: the role (Auto Play) before the attack loop, which gets the clock (a wand\'s shot)', () => {
    const calls: string[] = [];
    const own = { objectId: 1 };
    rulesStep({
      world: { self: () => own, movers: new Map(), step: () => calls.push('world.step') },
      ownMover: { control: () => calls.push('control'), corrected: () => calls.push('corrected') },
      attack: { onReleased: () => calls.push('onReleased'), step: (branch: boolean, now?: number) => { calls.push(`attack.step ${branch} ${now}`); return true; } },
      skillUse: { step: () => { calls.push('skillUse.step'); return false; } },
      take: () => calls.push('take'),
      views: { step: () => calls.push('views.step') },
    } as never, 123, () => calls.push('role'));
    expect(calls).toEqual(['onReleased', 'role', 'skillUse.step', 'attack.step false 123', 'control', 'world.step', 'corrected', 'take', 'views.step']);
  });

  it('presses the jump key in that step when a jump was asked for (2026-11-24, owner: jump when stuck)', () => {
    const jumps: boolean[] = [];
    const own = { objectId: 1 };
    const parts = {
      world: { self: () => own, movers: new Map(), step: () => {} },
      ownMover: { control: (_o: unknown, _i: unknown, _t: unknown, _w?: boolean, jump?: boolean) => jumps.push(jump === true), corrected: () => {} },
      attack: { onReleased: () => {}, step: () => true },
      skillUse: { step: () => false },
      take: () => {},
      views: { step: () => {} },
    };
    rulesStep(parts as never, 0, undefined, true);
    rulesStep(parts as never, 0);
    expect(jumps).toEqual([true, false]);
  });
});

describe('letterRefusal', () => {
  it('lets a bot play with a player letter (A-F: the VIP ones, the bot letter D, a plain F), a GM (P) only in the setup', () => {
    for (const letter of 'ABCDEF') expect(letterRefusal(letter.charCodeAt(0), false)).toBeUndefined();
    expect(letterRefusal(0x50, true)).toBeUndefined();
    expect(letterRefusal(0x50, false)).toMatch(/letter P/);
    for (const letter of 'GHLOZ') expect(letterRefusal(letter.charCodeAt(0), false)).toMatch(new RegExp(`letter ${letter}`));
    expect(letterRefusal(0x44, true)).toMatch(/setup/);
    expect(letterRefusal(0x45, true)).toMatch(/setup/);
  });

  it('says the bot tries again, not to install again (2026-11-24: a P a setup left on a VIP character; -Maintenance sets the letters again)', () => {
    expect(letterRefusal(0x50, false)).not.toMatch(/Install-TownBots/);
    expect(letterRefusal(0x50, false)).toMatch(/tries again/);
  });
});
