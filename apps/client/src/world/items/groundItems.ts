import type { GroundItem, Vec3 } from '@flyffweb/protocol';
import type { Camera } from 'three';
import { Vector3 } from 'three';
import { toWebPosition } from '@flyffweb/formats';
import type { GameData } from '../gameData';
import type { UiArt } from '../hud/art';
import type { GroundModels } from './groundModels';
import { COMMON_DROP, DROP_RANGE, isCommonDrop } from './commonDrops';
import { itemIconOf } from '../pets/petStatus';

/** Accessible pickup targets follow world models; icons remain as a fallback for missing assets. */
export class GroundItems {
  readonly element: HTMLElement;
  private readonly buttons = new Map<number, HTMLButtonElement>();
  constructor(private readonly data: GameData, private readonly art: UiArt, private readonly pick: (id: number) => void,
    private readonly doc: Document = document, private readonly models?: GroundModels) {
    this.element = doc.createElement('div'); this.element.className = 'world-ground-items';
  }
  /** `center`: the own character in web space (custom 2026-12-11: how near a common drop must be); the camera when not given. */
  update(items: ReadonlyMap<number, GroundItem>, camera: Camera, tick = 0, center?: Vec3): void {
    const mobile = this.doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    this.models?.update(items, camera, tick, mobile, center);
    const around = center ? new Vector3(...center) : camera.position;
    for (const [id, button] of this.buttons) if (!items.has(id)) { button.remove(); this.buttons.delete(id); }
    for (const [id, drop] of items) {
      let button = this.buttons.get(id);
      if (!button) {
        const prop = this.data.itemProps.get(drop.item.itemId);
        button = this.doc.createElement('button'); button.type = 'button'; button.dataset.groundItem = String(id); button.dataset.silent = '';
        button.title = `${prop?.name ?? 'Item'} ×${drop.item.count}`; button.setAttribute('aria-label', `Pick up ${button.title}`);
        const icon = itemIconOf(drop.item, prop); // custom (owner 2026-12-15): Frozen Kebaras: a raised pet's goes by its level
        if (icon) { const img = this.doc.createElement('img'); img.src = this.art.url(icon); img.alt = ''; button.append(img); }
        else button.textContent = '◆';
        let touch: { id: number; x: number; y: number } | null = null, suppressClick = false;
        button.addEventListener('pointerdown', (event) => {
          if (event.pointerType !== 'touch') return;
          touch = { id: event.pointerId, x: event.clientX, y: event.clientY };
          button!.setPointerCapture?.(event.pointerId);
        });
        button.addEventListener('pointerup', (event) => {
          if (touch?.id !== event.pointerId) return;
          suppressClick = true;
          if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 8) this.pick(id);
          touch = null;
        });
        button.addEventListener('pointercancel', () => { touch = null; });
        button.addEventListener('click', () => {
          if (suppressClick) { suppressClick = false; return; } this.pick(id);
        });
        this.buttons.set(id, button); this.element.append(button);
      }
      const view = this.models?.views.get(id);
      button.classList.toggle('has-drop-model', view?.model !== undefined);
      const pos = view ? view.root.position.clone() : new Vector3(...toWebPosition(drop.pos)); pos.y += 0.25;
      const distance = pos.distanceTo(camera.position);
      // custom (owner 2026-12-11, commonDrops.ts): a common drop only near the own character
      const common = view?.common ?? isCommonDrop(this.data.itemProps.get(drop.item.itemId));
      const near = distance < DROP_RANGE && (!common || new Vector3(...toWebPosition(drop.pos)).distanceTo(around) < COMMON_DROP.range);
      // Perspective-like apparent size, separate from the invisible touch target.
      const size = Math.max(8, Math.min(28, 128 / Math.max(1, distance))) * (mobile ? .5 : 1);
      button.style.setProperty('--drop-icon-size', `${size}px`);
      pos.project(camera);
      button.hidden = !near || view?.waiting === true || pos.z < -1 || pos.z > 1 || Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1;
      button.style.left = `${(pos.x + 1) * 50}%`; button.style.top = `${(1 - pos.y) * 50}%`;
    }
  }
  dispose(): void { this.models?.dispose(); this.buttons.clear(); this.element.remove(); }
}
