// custom (owner 2026-12-16, vendor-stall): the stall figures. They are drawn like players and monsters are, from a list of
// their own that the world's rules and picking never see: nothing targets, follows, attacks or bumps into a stall.

import { toWebPosition } from '@flyffweb/formats';
import type { AddedMover, StallFigure, Vec3 } from '@flyffweb/protocol';
import type { AssembledCharacter, LoopedMotion, Overlay } from '@flyffweb/scene';
import type { Object3D, PerspectiveCamera, Scene } from 'three';
import { Sex } from '../../lobby/appearance';
import { ServerClock } from '../../net/serverClock';
import type { GameData } from '../gameData';
import type { DetailLevel } from '../options/gameOptions';
import { lookOf, MI_FEMALE, MI_MALE } from '../render/looks';
import type { MoverLook } from '../render/looks';
import type { HeldItem } from '../render/moverModels';
import { MoverViews } from '../render/MoverViews';
import { pickMoverAt } from '../render/picking';
import type { VendorSignLayer } from '../render/VendorSignLayer';
import { terrainGround } from '../sim/collision';
import { WorldState } from '../WorldState';

/** The most figures a phone draws; the stalls farther than these are their signs alone. */
const PHONE_FIGURES = 30;
/** A figure drawn already counts as this much nearer (of the distance squared), so two about as far do not take turns. */
const DRAWN_KEEPS = 0.8;
/** Where the sign of a stall with no figure drawn hangs: a player's head (metres). */
const HEAD_HEIGHT = 1.8;

export interface StallLayerDeps {
  data: GameData;
  scene: Scene;
  signs: VendorSignLayer;
  phone: boolean;
  overlay: Pick<Overlay, 'error' | 'addGpuBytes'>;
  loadModel: (look: MoverLook, report: (message: string) => void) => Promise<AssembledCharacter | Object3D>;
  loadMotion: (key: string) => Promise<LoopedMotion>;
  loadHeld: (look: MoverLook, report: (message: string) => void) => Promise<HeldItem[]>;
}

interface Shown {
  figure: StallFigure;
  /** Drawn as a figure, else its sign alone. */
  drawn: boolean;
}

/** The ADD_OBJ a stall's figure is made from: a monster of the avatar's kind, else a player who looks like the owner. */
function addedOf(figure: StallFigure): AddedMover {
  const base = {
    objectId: figure.stallId, pos: figure.pos, angle: figure.angle, scale: 1, motion: 0, hitPoint: 1, state: 0,
    stateFlag: 0, belligerence: 0, sfxId: 0,
  };
  if (figure.avatar !== 0) {
    return {
      ...base, index: figure.avatar, isPlayer: false,
      npc: {
        hairMesh: 0, hairColor: 0, headMesh: 0, characterKey: '', worn: [], activeAttack: 0, movePattern: 0, moveEvent: 0,
        moveEventCount: 0, speedFactor: 1,
      },
    };
  }
  const { sex, hairMesh, headMesh, hairColor, worn } = figure.look;
  return {
    ...base, index: sex === Sex.MALE ? MI_MALE : MI_FEMALE, isPlayer: true,
    player: {
      self: false, name: figure.owner, sex, skinSet: 0, hairMesh, hairColor, headMesh, playerId: 0, job: 0, sta: 15,
      dex: 15, level: 1, authorization: 0x46, mode: 0, stateMode: 0, pkTime: 0, pkValue: 0, pkPropensity: 0, honor: -1,
      worn, equipmentObjectIds: [], own: null, shopTitle: '',
    },
  };
}

export class StallLayer {
  /** The figures' own movers, by stall id: never stepped. */
  private readonly world: WorldState;
  private readonly views: MoverViews;
  private readonly shown = new Map<number, Shown>();
  private camera: PerspectiveCamera | null = null;
  private canvas: DOMRect | null = null;

  constructor(private readonly deps: StallLayerDeps) {
    const { data } = deps;
    this.world = new WorldState(data, new ServerClock(() => 0), terrainGround(() => 0));
    this.views = new MoverViews(
      deps.scene, deps.loadModel, deps.overlay, (mover) => lookOf(mover, data), deps.loadMotion, deps.loadHeld,
      data.itemProps, { moverProps: data.movers },
    );
  }

  /** Whether anything of a stall is up (what `frame` has to keep placed or take away). */
  get busy(): boolean {
    return this.shown.size > 0;
  }

  /** Makes, redraws and removes figures and signs to match `stalls`. `focus` is the own place (the web's axes). */
  sync(stalls: readonly StallFigure[], focus: Vec3): void {
    const drawn = this.drawnOf(stalls, focus);
    const wanted = new Map(stalls.map((figure) => [figure.stallId, figure]));
    for (const [stallId, was] of this.shown) {
      const now = wanted.get(stallId);
      if (now === was.figure && drawn.has(stallId) === was.drawn) continue;
      if (was.drawn) this.world.apply(stallId, { type: 'delObj' });
      if (now !== was.figure) this.deps.signs.set(stallId, '');
      this.shown.delete(stallId);
    }
    this.syncViews();
    for (const figure of stalls) {
      const { stallId } = figure;
      if (this.shown.has(stallId)) continue;
      const draw = drawn.has(stallId);
      if (draw) this.world.apply(stallId, { type: 'addMover', mover: addedOf(figure) });
      const name = `${figure.owner}'s stall`;
      this.deps.signs.set(stallId, figure.title || name, figure.title ? name : '');
      this.shown.set(stallId, { figure, drawn: draw });
    }
    this.syncViews();
  }

  /** Each frame: `sync`, then the figures culled and posed as players are, and the signs placed. */
  frame(
    stalls: readonly StallFigure[], camera: PerspectiveCamera, canvas: DOMRect, layer: DOMRect, focus: Vec3, dt: number,
    limit: number, detail: DetailLevel = 0,
  ): void {
    this.sync(stalls, focus);
    this.camera = camera;
    this.canvas = canvas;
    this.views.cull(camera, focus, limit, () => false, detail);
    this.views.update(this.world.movers, dt);
    this.deps.signs.update(camera, canvas, layer, (stallId) => this.placeOf(stallId));
  }

  /** The stall whose sign is under the page's point. */
  signAt(clientX: number, clientY: number): number | null {
    return this.deps.signs.at(clientX, clientY);
  }

  /** The stall under a press at (`clientX`, `clientY`): on its sign, else on its figure; null for none. */
  pick(clientX: number, clientY: number): number | null {
    const onSign = this.deps.signs.at(clientX, clientY);
    if (onSign !== null) return onSign;
    const { camera, canvas } = this;
    if (camera === null || canvas === null || canvas.width === 0 || canvas.height === 0) return null;
    return pickMoverAt(
      camera, ((clientX - canvas.left) / canvas.width) * 2 - 1, 1 - ((clientY - canvas.top) / canvas.height) * 2,
      this.views.pickCandidates(undefined),
    );
  }

  dispose(): void {
    this.views.dispose();
    this.deps.signs.clear();
    this.deps.signs.element.remove();
    this.shown.clear();
  }

  private syncViews(): void {
    const changes = this.world.takeChanges();
    if (changes.added.length > 0 || changes.removed.length > 0) this.views.sync(changes, this.world.movers);
  }

  /** The stalls drawn as figures: all of them, on a phone the nearest. */
  private drawnOf(stalls: readonly StallFigure[], focus: Vec3): Set<number> {
    if (!this.deps.phone || stalls.length <= PHONE_FIGURES) return new Set(stalls.map((figure) => figure.stallId));
    const away = (figure: StallFigure): number => {
      const [x, y, z] = toWebPosition(figure.pos);
      const squared = (x - focus[0]) ** 2 + (y - focus[1]) ** 2 + (z - focus[2]) ** 2;
      return this.shown.get(figure.stallId)?.drawn === true ? squared * DRAWN_KEEPS : squared;
    };
    return new Set([...stalls].sort((a, b) => away(a) - away(b)).slice(0, PHONE_FIGURES).map((figure) => figure.stallId));
  }

  private placeOf(stallId: number): { at: Vec3; head: Vec3 } | null {
    const shown = this.shown.get(stallId);
    if (shown === undefined) return null;
    if (shown.drawn) return this.views.placeOf(stallId);
    const at = toWebPosition(shown.figure.pos);
    return { at, head: [at[0], at[1] + HEAD_HEIGHT, at[2]] };
  }
}
