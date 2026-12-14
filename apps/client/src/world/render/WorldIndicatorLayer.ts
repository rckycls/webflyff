import type { Vec3, WebUiSheets, WebUiSheet } from '@flyffweb/formats';
import { chatEmoticonKey } from '@flyffweb/formats';
import type { PerspectiveCamera, Scene } from 'three';
import { CanvasTexture, LinearFilter, SRGBColorSpace, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { Mover } from '../WorldState';
import type { QuestMarker } from '../quests/questMarkers';
import { isInvisible } from '../gmModes';
import { Chs } from '../sim/chrState';

const EMOTE_MS = 5000;
const QUEST_FRAMES: Record<QuestMarker, number> = { available: 1, inProgress: 2, ready: 3, future: 4 };
/** 2026-12-03 (skill-states): `DLGEMOT_STUN` (`_Common/DialogMsg.h:10`), the dialog sheet's frame over a stunned player. */
const DLGEMOT_STUN = 6;
/** `RenderTexture( point, pTexture, 220 )` (`MoverRender.cpp:1202`): the stun mark's alpha. */
const STUN_ALPHA = 220 / 255;

/**
 * Who has the stun mark: a stunned player (`CMover::RenderChrState`) and, 2026-12-15 (owner), a stunned monster, which
 * Neuz leaves bare: a Stone Hand stun showed nothing. Not an NPC, a dead mover or an invisible one.
 */
export function stunMarked(mover: Mover): boolean {
  return mover.kind !== 'npc' && mover.hp !== 0 && !mover.act.isDie() && (mover.act.chrState & Chs.STUN) !== 0 &&
    !isInvisible(mover);
}

interface Indicator {
  quest: QuestMarker | null;
  questSprite: Sprite | null;
  emoteUntil: number;
  emoteSprite: Sprite | null;
  /** 2026-11-14: the emote's texture: 'attack' (the monsters' !0) or 'chat:<index>' (a player's emoticon). */
  emote: string;
  /** 2026-12-03 (skill-states): the stun mark (`DLGEMOT_STUN`) while the mover is stunned, or null. */
  stunSprite: Sprite | null;
}

const at = new Vector3();

/**
 * Billboarded v15 quest markers and the short `DLGEMOT_ATTACK` reaction above movers; 2026-12-03 (skill-states) the
 * `DLGEMOT_STUN` mark over a stunned player (`CMover::RenderChrState`, `MoverRender.cpp:1151-1206`).
 */
export class WorldIndicatorLayer {
  private readonly indicators = new Map<number, Indicator>();
  private readonly textures = new Map<string, CanvasTexture>();
  /** 2026-11-14: the emoticons' pictures being loaded. */
  private readonly loading = new Set<string>();

  private disposed = false;

  constructor(private readonly scene: Scene, private readonly doc: Document) {}

  /** Crop the original client atlas pixels using its .inc frame indices; no replacement artwork. */
  async loadArtwork(sheets: WebUiSheets, urlOf: (key: string) => string | null): Promise<void> {
    const load = async (sheet: WebUiSheet | undefined, frames: Record<string, number>): Promise<void> => {
      if (sheet === undefined) throw new Error('Original FlyFF indicator sheet is missing; rebuild UI assets');
      const url = urlOf(sheet.image);
      if (url === null) throw new Error(sheet.image + ' is not in the asset index');
      const image = this.doc.createElement('img');
      image.src = url;
      await image.decode();
      if (this.disposed) return;
      for (const [name, index] of Object.entries(frames)) {
        const frame = sheet.frames[index];
        if (!frame || frame.x + frame.w > image.naturalWidth || frame.y + frame.h > image.naturalHeight) {
          throw new Error(sheet.image + ': indicator frame ' + index + ' is outside the image');
        }
        const canvas = this.doc.createElement('canvas');
        canvas.width = frame.w;
        canvas.height = frame.h;
        const context = canvas.getContext('2d');
        if (context === null) throw new Error('Cannot create indicator texture');
        context.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.minFilter = LinearFilter;
        texture.generateMipmaps = false;
        this.textures.set(name, texture);
      }
    };
    // 2026-12-03 (skill-states): the stun mark, where the sheet has its frame (a sheet cut short has none: no mark)
    const dialog: Record<string, number> = { attack: 0 };
    if ((sheets.dialogEmoticons?.frames.length ?? 0) > DLGEMOT_STUN) dialog.stun = DLGEMOT_STUN;
    await Promise.all([load(sheets.questEmoticons, QUEST_FRAMES), load(sheets.dialogEmoticons, dialog)]);
  }

  /**
   * Synchronizes per-character quest markers and drops indicators for movers that left view. 2026-12-03 (skill-states):
   * `stunned` says which movers have the stun mark (`stunMarked`).
   */
  sync(
    movers: ReadonlyMap<number, Mover>, markerOf: (mover: Mover) => QuestMarker | null, now: number,
    stunned: (mover: Mover) => boolean = () => false,
  ): void {
    for (const [id, indicator] of this.indicators) {
      if (!movers.has(id)) {
        this.remove(indicator.questSprite);
        this.remove(indicator.emoteSprite);
        this.remove(indicator.stunSprite);
        this.indicators.delete(id);
      }
    }
    for (const mover of movers.values()) {
      const marker = mover.kind === 'npc' ? markerOf(mover) : null;
      let indicator = this.indicators.get(mover.objectId);
      if (marker === null && indicator?.questSprite) {
        this.remove(indicator.questSprite);
        indicator.questSprite = null;
        indicator.quest = null;
      }
      if (marker !== null && this.textures.has(marker)) {
        indicator ??= this.make(mover.objectId);
        if (indicator.quest !== marker) {
          this.remove(indicator.questSprite);
          indicator.questSprite = this.sprite(this.textures.get(marker)!, `quest marker ${mover.objectId}`);
          indicator.quest = marker;
        }
      }
      if (indicator && indicator.emoteUntil > now && indicator.emoteSprite === null && this.textures.has(indicator.emote)) {
        indicator.emoteSprite = this.sprite(this.textures.get(indicator.emote)!, `${indicator.emote} emote ${mover.objectId}`);
      }
      if (indicator?.emoteSprite && indicator.emoteUntil <= now) {
        this.remove(indicator.emoteSprite);
        indicator.emoteSprite = null;
        indicator.emoteUntil = 0;
      }
      // 2026-12-03 (skill-states): the stun mark while the mover is stunned
      const stun = this.textures.get('stun');
      if (stun !== undefined && stunned(mover)) {
        indicator ??= this.make(mover.objectId);
        indicator.stunSprite ??= this.sprite(stun, `stun mark ${mover.objectId}`);
      } else if (indicator?.stunSprite) {
        this.remove(indicator.stunSprite);
        indicator.stunSprite = null;
      }
      if (indicator && indicator.questSprite === null && indicator.emoteSprite === null && indicator.emoteUntil <= now &&
        indicator.stunSprite === null) this.indicators.delete(mover.objectId);
    }
  }

  /** A v15 `!0` from an aggressive monster, shown for the native five-second dialog-emoticon lifetime. */
  attack(objectId: number, now: number): void {
    let indicator = this.indicators.get(objectId);
    if (indicator === undefined) {
      indicator = this.make(objectId);
    }
    if (indicator.emote !== 'attack') {
      this.remove(indicator.emoteSprite);
      indicator.emoteSprite = null;
      indicator.emote = 'attack';
    }
    if (indicator.emoteSprite === null && this.textures.has('attack')) indicator.emoteSprite = this.sprite(this.textures.get('attack')!, `attack emote ${objectId}`);
    indicator.emoteUntil = now + EMOTE_MS;
  }

  update(
    camera: PerspectiveCamera,
    heightPx: number,
    placeOf: (objectId: number) => { at: Vec3; head: Vec3 } | null,
    now: number,
  ): void {
    const pixel = 2 / (camera.projectionMatrix.elements[5]! * Math.max(1, heightPx));
    this.indicators.forEach((indicator, objectId) => {
      const place = placeOf(objectId);
      if (place === null) {
        if (indicator.questSprite) indicator.questSprite.visible = false;
        if (indicator.emoteSprite) indicator.emoteSprite.visible = false;
        if (indicator.stunSprite) indicator.stunSprite.visible = false;
        return;
      }
      const distance = camera.position.distanceTo(at.set(place.at[0], place.at[1], place.at[2]));
      const alpha = Math.min(1, Math.max(0, (100 - distance) / 10));
      const set = (sprite: Sprite | null, centerY: number, visible: boolean, scale = 1, opacity = 1): void => {
        if (sprite === null) return;
        sprite.visible = visible && alpha > 0;
        sprite.position.set(place.head[0], place.head[1], place.head[2]);
        sprite.center.set(0.5, centerY);
        (sprite.material as SpriteMaterial).opacity = alpha * opacity;
        const size = 32 * scale;
        sprite.scale.set(size * pixel, size * pixel, 1);
      };
      // Native pulse: 1.0 to 1.2, 0.01 per 60 Hz tick (WndWorld.cpp:7981).
      const pulse = 1 + 0.2 * (1 - Math.abs((now % (2000 / 3)) / (1000 / 3) - 1));
      set(indicator.questSprite, 0.5 - 50 / (32 * pulse), true, pulse);
      set(indicator.emoteSprite, 0, indicator.emoteUntil > now);
      // 2026-12-03 (skill-states): 32 px above the top of the head, at alpha 220 (RenderChrState, MoverRender.cpp:1189-1202)
      set(indicator.stunSprite, 0, true, 1, STUN_ALPHA);
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const indicator of this.indicators.values()) {
      this.remove(indicator.questSprite);
      this.remove(indicator.emoteSprite);
      this.remove(indicator.stunSprite);
    }
    this.indicators.clear();
    for (const texture of this.textures.values()) texture.dispose();
    this.textures.clear();
  }

  /**
   * 2026-11-14 (motion window): a player's emoticon over its head for 5 s (`CDialogMsg::AddEmoticonUser`, `AddTexture`'s
   * `m_timer.Set( 5000 )`, DialogMsg.cpp:779-808), in place of its attack mark or another emoticon. Its picture is loaded
   * the first time (`chatEmoticonKey`); `urlOf` gives its URL.
   */
  emoticon(objectId: number, index: number, now: number, urlOf: (key: string) => string | null): void {
    const name = `chat:${index}`;
    if (!this.textures.has(name) && !this.loading.has(name)) {
      const url = urlOf(chatEmoticonKey(index));
      if (url !== null) {
        this.loading.add(name);
        const image = this.doc.createElement('img');
        image.src = url;
        image.decode().then(() => {
          if (this.disposed) return;
          const canvas = this.doc.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          canvas.getContext('2d')?.drawImage(image, 0, 0);
          this.textures.set(name, textureOf(canvas));
        }).catch(() => { /* a picture not converted yet: no face */ }).finally(() => this.loading.delete(name));
      }
    }
    const indicator = this.indicators.get(objectId) ?? this.make(objectId);
    if (indicator.emote !== name) {
      this.remove(indicator.emoteSprite);
      indicator.emoteSprite = null;
      indicator.emote = name;
    }
    indicator.emoteUntil = now + EMOTE_MS;
  }

  /** 2026-11-14: the face over `objectId` gone, a line of chat in its place (`AddMessage` removes it, DialogMsg.cpp:843-851). */
  clearEmoticon(objectId: number): void {
    const indicator = this.indicators.get(objectId);
    if (indicator === undefined || indicator.emoteUntil === 0) return;
    this.remove(indicator.emoteSprite);
    indicator.emoteSprite = null;
    indicator.emoteUntil = 0;
  }

  private make(id: number): Indicator {
    const indicator: Indicator = { quest: null, questSprite: null, emoteUntil: 0, emoteSprite: null, emote: 'attack', stunSprite: null };
    this.indicators.set(id, indicator);
    return indicator;
  }

  private sprite(texture: CanvasTexture, name: string): Sprite {
    const sprite = new Sprite(new SpriteMaterial({
      map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false,
    }));
    sprite.name = name;
    sprite.center.set(0.5, 0.5);
    sprite.renderOrder = 2;
    sprite.visible = false;
    this.scene.add(sprite);
    return sprite;
  }

  private remove(sprite: Sprite | null): void {
    if (sprite === null) return;
    sprite.removeFromParent();
    (sprite.material as SpriteMaterial).dispose();
  }

}

/** A sprite's texture of `canvas`, drawn as the sheets' are (no mipmaps, linear). */
function textureOf(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}
