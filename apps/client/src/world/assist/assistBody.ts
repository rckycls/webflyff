// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, sections 1 and
// 9). The support character in the world, inside the main's tab and without a screen: the town bots' `BotBody`
// (apps/townbots/src/body.ts) in the browser. The world session, the world and its rules, the own mover, the focus, the
// skill use and the item use, as the world screen wires them; nothing drawn. What differs from a bot:
//   - no land of its own: it stands on the main's (`ground`), only while it is in the main's world; elsewhere no land is
//     loaded and its mover stays where the World put it;
//   - its views load the page's motions (so a cast ends on its motion's end frame, as the main's do) on a box with no
//     model, and nothing is added to a drawn scene;
//   - it steps only itself, the main, its party, its target and the monsters (`stepsAlso`).

import { AnimationMixer, Group, Scene } from 'three';
import type { AddedMover, BundleMessage, WorldMessage } from '@flyffweb/protocol';
import type { AssembledCharacter, LoopedMotion, MoveIntent } from '@flyffweb/scene';
import type { WorldEntry } from '../../lobby/LoginFlow';
import type { OpenChannel } from '../../net/PacketChannel';
import { AttackLoop } from '../combat/attackLoop';
import type { AttackLoopSession } from '../combat/attackLoop';
import { Focus } from '../combat/focus';
import type { GameData } from '../gameData';
import { ItemUse } from '../items/itemUse';
import { OwnState } from '../OwnState';
import { OwnMover } from '../ownMover';
import type { OwnMoverSession } from '../ownMover';
import { MoverViews } from '../render/MoverViews';
import { lookOf } from '../render/looks';
import { HAttr } from '../sim/collision';
import type { Ground } from '../sim/collision';
import { SkillUse } from '../skills/skillUse';
import type { SkillUseSession } from '../skills/skillUse';
import { WorldSession } from '../WorldSession';
import type { WorldEvent } from '../WorldSession';
import { WorldState, isLive } from '../WorldState';
import type { Mover, WorldChanges } from '../WorldState';

const STAND: MoveIntent = { forward: 0, turn: 0, run: false };
/** The JOIN must put the Assist in within this long (BotBody's). */
const ENTER_WAIT_MS = 40_000;
const NO_OBJECTS: ReturnType<Ground['objectsNear']> = Object.freeze([]);
/** A player's box (D3D metres), for the radii the rules measure: the Assist never attacks, so close is enough. */
const PLAYER_BOX = { min: [-0.35, 0, -0.35] as [number, number, number], max: [0.35, 1.8, 0.35] as [number, number, number] };

export interface AssistBodyDeps {
  data: GameData;
  /** The main's land, when the Assist is in the main's world (`WorldScreen.ground`); undefined elsewhere. */
  ground: (worldId: number) => Ground | undefined;
  /** The page's motion loader (`WorldScreen`'s `loadMotion`). */
  loadMotion: (key: string) => Promise<LoopedMotion>;
  log: (line: string) => void;
}

/** A model with a box and nothing to draw (`headlessModel`'s browser twin). */
function boxModel(): Promise<AssembledCharacter> {
  const root = new Group();
  return Promise.resolve({
    root,
    mixer: new AnimationMixer(root),
    setLevel: () => false,
    grips: null,
    box: () => ({ min: [...PLAYER_BOX.min], max: [...PLAYER_BOX.max] }),
    addBox: () => {},
    release: () => {},
  });
}

export class AssistBody {
  playing = false;
  session: WorldSession | undefined;
  /** Other movers the rules step besides itself, its target and the monsters: the main and the party. */
  stepsAlso: (m: Mover) => boolean = () => false;
  endedWith: string | undefined;

  /** A bundle's message, after the world applied it. */
  onMessage: ((objectId: number, message: WorldMessage) => void) | undefined;
  /** A USESKILL the server confirmed for the Assist itself. */
  onOwnSkill: ((skill: number) => void) | undefined;
  /**
   * custom (owner 2026-12-08): the Assist's USESKILL sent (its skill slot), and the skill use's own refusals (`SkillUse
   * onText`, a TID name, and `onRefused`), which went nowhere: nothing of the Assist is drawn.
   */
  onSkillSent: ((skillIndex: number) => void) | undefined;
  onSkillText: ((id: string) => void) | undefined;
  onSkillRefused: ((skillIndex: number) => void) | undefined;
  /** The session ended (the Assist is out of the world). */
  onEnded: ((message: string) => void) | undefined;
  /** In a world and stepping (the first entry, or after a world change). */
  onEntered: (() => void) | undefined;
  /** Changing worlds: nothing steps until `onEntered`. */
  onTransition: (() => void) | undefined;

  private entry: WorldEntry | undefined;
  private world_: WorldState | undefined;
  private own_: OwnState | undefined;
  private worldId_ = 0;
  private ownMover_: OwnMover | undefined;
  private focus_: Focus | undefined;
  private attack_: AttackLoop | undefined;
  private skillUse_: SkillUse | undefined;
  private itemUse_: ItemUse | undefined;
  private views: MoverViews | undefined;
  private finishEntering: { resolve: () => void; reject: (error: Error) => void } | undefined;
  /** Stands on the main's land while in its world, on no land elsewhere. */
  private readonly ground: Ground = {
    terrainHeight: (x, z) => this.deps.ground(this.worldId_)?.terrainHeight(x, z) ?? null,
    landAttr: (x, z) => this.deps.ground(this.worldId_)?.landAttr(x, z) ?? HAttr.NONE,
    objectsNear: (x, z, range) => this.deps.ground(this.worldId_)?.objectsNear(x, z, range) ?? NO_OBJECTS,
    landTri: (x, z, out) => this.deps.ground(this.worldId_)?.landTri?.(x, z, out) ?? false,
    waterTexture: (x, z) => this.deps.ground(this.worldId_)?.waterTexture?.(x, z) ?? null,
  };

  constructor(private readonly deps: AssistBodyDeps) {}

  get data(): GameData { return this.deps.data; }
  worldId(): number { return this.worldId_; }
  world(): WorldState | undefined { return this.world_; }
  own(): OwnState | undefined { return this.own_; }
  self(): Mover | undefined { return this.world_?.self(); }
  focus(): Focus | undefined { return this.focus_; }
  ownMover(): OwnMover | undefined { return this.ownMover_; }
  skillUse(): SkillUse | undefined { return this.skillUse_; }
  itemUse(): ItemUse | undefined { return this.itemUse_; }
  clockTick(): bigint { return this.entry?.clock.tick() ?? 0n; }
  /** The server clock (`WorldEntry.clock`), for the skill and item cooldowns. */
  serverClock(): WorldEntry['clock'] | undefined { return this.entry?.clock; }

  /** A click on the ground at `pos`: DESTPOS set and sent, standing up first, sliding along what it meets (`botWalkTo`). */
  walkTo(pos: [number, number, number]): void {
    const self = this.self();
    if (self === undefined || this.ownMover_ === undefined) return;
    this.ownMover_.walkTo(self, pos, true);
    self.nCorr = 0;
  }

  /** Enters the world with `entry` (from `LoginFlow.handOver`). Throws what went wrong, with the session left. */
  async start(entry: WorldEntry, open: OpenChannel): Promise<void> {
    this.endedWith = undefined;
    const entering = new Promise<void>((resolve, reject) => { this.finishEntering = { resolve, reject }; });
    entering.catch(() => {});
    this.entry = entry;
    const session = new WorldSession(open, entry, (event) => this.onWorldEvent(event, entry));
    this.session = session;
    const safetyNet = setTimeout(() => this.finishEntering?.reject(new Error('Your Assist could not enter the world.')), ENTER_WAIT_MS);
    try {
      await session.start();
      await entering;
    } catch (error) {
      this.leave();
      throw error;
    } finally {
      clearTimeout(safetyNet);
      this.finishEntering = undefined;
    }
  }

  /** Leaves the world as the Leave button does. */
  leave(): void {
    this.playing = false;
    this.views?.dispose();
    this.views = undefined;
    const session = this.session;
    this.session = undefined;
    session?.leave();
  }

  /** One rules step, as `WorldScreen.step` takes it with no key held (`rulesStep`), with `role` where Auto Play steps. */
  step(role?: () => void): void {
    const world = this.world_, ownMover = this.ownMover_, attack = this.attack_, skillUse = this.skillUse_, views = this.views;
    if (!this.playing || world === undefined || ownMover === undefined || attack === undefined || skillUse === undefined || views === undefined) return;
    const own = world.self();
    attack.onReleased();
    role?.();
    if (own !== undefined) {
      const skillBranch = skillUse.step(own, (objectId) => world.movers.get(objectId));
      if (attack.step(skillBranch, performance.now())) ownMover.control(own, STAND, null, false, false);
    }
    world.step();
    ownMover.corrected(own);
    this.take(world);
    views.step(world.movers, (m) => world.stepsMover(m));
  }

  private onWorldEvent(event: WorldEvent, entry: WorldEntry): void {
    try {
      if (event.type === 'ended') {
        const was = this.playing;
        this.endedWith = event.message;
        this.playing = false;
        this.finishEntering?.reject(new Error(event.message));
        if (was) this.onEnded?.(event.message);
      } else if (event.type === 'entered') {
        this.begin(event.worldId, event.messages, entry);
        this.finishEntering?.resolve();
        this.onEntered?.();
      } else if (event.type === 'transition') {
        this.playing = false;
        this.worldId_ = event.worldId;
        this.onTransition?.();
      } else if (event.type === 'messages') {
        this.apply(event.messages);
      }
    } catch (error) {
      this.deps.log(`Advance Assist: handling the world's messages failed: ${(error as Error).message}`);
      this.finishEntering?.reject(error as Error);
    }
  }

  /** The JOIN bundle, as `WorldScreen.enter` takes it. */
  private begin(worldId: number, messages: BundleMessage<WorldMessage>[], entry: WorldEntry): void {
    const session = this.session!;
    this.worldId_ = worldId;
    let added: AddedMover | undefined;
    for (const { value } of messages) {
      if (value.type === 'addMover' && value.mover.player?.self === true) added ??= value.mover;
    }
    if (added === undefined) throw new Error('its own ADD_OBJ did not come');
    this.own_ = new OwnState(this.deps.data, added, entry.character.equipment);
    this.world_ = new WorldState(this.deps.data, entry.clock, this.ground, this.own_);
    const world = this.world_;
    world.stepsOthers = (m) => m.kind === 'monster' || m.objectId === this.focus_?.targetId || this.stepsAlso(m);
    this.views?.dispose();
    this.views = new MoverViews(
      new Scene(), () => boxModel(), { error: () => {}, addGpuBytes: () => {} },
      (mover) => lookOf(mover, this.deps.data, entry.character.equipment), this.deps.loadMotion, () => Promise.resolve([]),
      this.deps.data.itemProps, { moverProps: this.deps.data.movers },
    );
    const sends: Required<OwnMoverSession> = {
      sendMoved: (move) => session.sendMoved(move),
      sendBehavior: (move) => session.sendBehavior(move),
      sendDestPos: (pos, forward) => session.sendDestPos(pos, forward),
      sendCorr: (move) => session.sendCorr(move),
      sendMotion: (message) => session.sendMotion(message),
    };
    this.ownMover_ = new OwnMover(sends, entry.clock, { show: () => {} });
    this.apply(messages, true);
    this.startSkills(session, entry, world);
    this.itemUse_ = new ItemUse(() => this.own_, this.deps.data.itemProps, session);
    this.playing = true;
  }

  private startSkills(session: WorldSession, entry: WorldEntry, world: WorldState): void {
    const focus = new Focus(session, (objectId) => {
      const mover = world.movers.get(objectId);
      return mover === undefined || isLive(mover);
    });
    const sends: AttackLoopSession = {
      sendDestObj: (targetId, range) => session.sendDestObj(targetId, range),
      sendMeleeAttack: (message, targetId, attackSpeed) => session.sendMeleeAttack(message, targetId, attackSpeed),
      sendGetDestObj: (fromId, destId) => session.sendGetDestObj(fromId, destId),
      sendBehavior: (move) => session.sendBehavior(move),
      sendMagicAttack: (targetId, power, id) => session.sendMagicAttack(targetId, power, id),
      sendRangeAttack: (targetId, power, id) => session.sendRangeAttack(targetId, power, id),
    };
    const skillSends: SkillUseSession = {
      sendUseSkill: (index, targetId, useType, control) => {
        session.sendUseSkill(index, targetId, useType, control);
        this.onSkillSent?.(index); // custom (owner 2026-12-08)
      },
      sendDoUseSkillPoint: (skills) => session.sendDoUseSkillPoint(skills),
      sendEndSkillQueue: () => session.sendEndSkillQueue(),
      sendDestObj: (targetId, range) => sends.sendDestObj(targetId, range),
      sendBehavior: (move) => session.sendBehavior(move),
      sendTeleSkill: (pos) => session.sendTeleSkill(pos),
    };
    const skillUse = new SkillUse(skillSends, focus, () => this.own_, () => performance.now(), this.deps.data, {
      tick: () => entry.clock.tick(), ground: () => this.ground,
    });
    const attack = new AttackLoop(sends, focus, world, () => this.own_, entry.clock, this.deps.data.movers, skillUse);
    skillUse.attack = attack;
    skillUse.onText = (id) => this.onSkillText?.(id); // custom (owner 2026-12-08)
    skillUse.onRefused = (skillIndex) => this.onSkillRefused?.(skillIndex);
    world.onUseSkill = (casterId, message, started) => {
      skillUse.onUseSkill(casterId, message, started);
      if (started && casterId === world.self()?.objectId) this.onOwnSkill?.(message.skill);
    };
    this.focus_ = focus;
    this.skillUse_ = skillUse;
    this.attack_ = attack;
  }

  /** A bundle's messages, in order (`BotBody.apply`). */
  private apply(messages: BundleMessage<WorldMessage>[], joining = false): void {
    const world = this.world_;
    if (world === undefined) return;
    for (const { objectId, value } of messages) {
      if (value.type === 'replace') {
        const self = world.self();
        if (self !== undefined) world.apply(self.objectId, { type: 'setPos', pos: value.pos });
        this.onMessage?.(objectId, value);
        continue;
      }
      if (value.type === 'queryGetDestObj') {
        this.attack_?.onQueryGetDestObj(value.fromId);
        continue;
      }
      if (world.movers.has(objectId)) {
        if (value.type === 'moverDeath') this.attack_?.onMoverDeath(objectId, value.attackerId);
        else if (value.type === 'delObj') this.attack_?.onRemoved(objectId);
      }
      world.apply(objectId, value, joining);
      this.skillUse_?.onMessage(objectId, value, world.self());
      if (!joining || value.type === 'partyMember' || value.type === 'assistState') this.onMessage?.(objectId, value);
    }
    this.take(world);
  }

  private take(world: WorldState): void {
    const changes: WorldChanges = world.takeChanges();
    this.views?.sync(changes, world.movers);
  }
}
