import type { WorldManifest } from '@flyffweb/formats';
import type { Vec3 } from '@flyffweb/protocol';
import type { UiArt } from './art';
import { themeUrl } from './art';
import { pictureButton } from './button';
import { WindowFrame } from './frame';

export type NavigatorKind = 'player' | 'party' | 'npc' | 'monster';
/**
 * custom (owner 2026-12-08, "Add giant indicator on navigation"): a big monster's own mark on the Navigator, which V15 has
 * not (CWndNavigator draws every monster as ImgNavObj.bmp's sprite 2, WndField.cpp:9349-9350): 'giant', a `RANK_BOSS`
 * (the "Giant ..." monsters); 'boss', a `RANK_MIDBOSS` or `RANK_SUPER` (Big Muscle, Clockworks, ...). Its look is
 * style.css's `.navigator-marker[data-big]`: a giant a gold diamond, a boss a red skull (owner 2026-12-09).
 */
export type NavigatorBig = 'giant' | 'boss';
/** `MoverProp::dwClass` `RANK_BOSS` 4, `RANK_MIDBOSS` 5 and `RANK_SUPER` 7 (Resource/defineAttribute.h:162-165). */
const RANK_BOSS = 4, RANK_MIDBOSS = 5, RANK_SUPER = 7;
/** custom (owner 2026-12-08): the mark a monster of `rank` (its mover prop's `dwClass`) has on the Navigator, if any. */
export function navigatorBig(rank: number | undefined): NavigatorBig | undefined {
  if (rank === RANK_BOSS) return 'giant';
  return rank === RANK_MIDBOSS || rank === RANK_SUPER ? 'boss' : undefined;
}
/**
 * custom (owner 2026-12-02): `goal`, a monster the dungeon's goal list still asks for (marked on the dungeon map).
 * custom (owner 2026-12-08): `big`, a giant's or a boss's own mark (`navigatorBig`); a monster's only.
 */
export interface NavigatorMarker { id: number; kind: NavigatorKind; name: string; pos: Vec3; goal?: boolean; big?: NavigatorBig }
/** custom (owner 2026-12-02): a dungeon run's own map (dungeon/dungeonMap.ts): a picture and the world square it covers. */
export interface NavigatorMap { element: HTMLElement; x0: number; z0: number; x1: number; z1: number }
/** custom (owner 2026-12-23): an enemy the Arena's Scout shows (`setPings`). */
export interface NavigatorPing { id: number; pos: Vec3 }
const WIDTH = 132, HEIGHT = 128;
/** Room a ping at the map's edge keeps from it: its own half, and at the left the buttons there. */
const PING_EDGE = 7, PING_EDGE_LEFT = 17;
/** The window's size (resdata.inc APP_NAVIGATOR 144 x 160); its client area is 12 narrower and 32 lower (frame.ts). */
const FRAME_WIDTH = 144, FRAME_HEIGHT = 160;
/**
 * 2026-11-20 (mouse-drag-ui): WBS_THICKFRAME: its edges drag from 96 x 112 to 192 x 208 (`CWndNavigator::SetWndRect`,
 * WndField.cpp:10085-10090); desktop only.
 */
const LEAST = { width: 16 * 6, height: 16 * 7 };
const MOST = { width: 16 * 12, height: 16 * 13 };
/** The zoom buttons' tops at the first size; they keep to the bottom as it changes (`OnSize`, WndField.cpp:10091-10097). */
const ZOOM_IN_TOP = 54, ZOOM_OUT_TOP = 70;
/** CWndNavigator::OnEraseBkgnd: native positive-z north, with the own player at the center. */
export function navigatorPoint(pos: Vec3, center: Vec3, zoom: number, tileMeters: number, width = WIDTH, height = HEIGHT): { x: number; y: number } {
  return pointInto({ x: 0, y: 0 }, pos, center, zoom, tileMeters, width, height);
}
/** `navigatorPoint` into `out`, on a map `width` x `height`. */
function pointInto(out: { x: number; y: number }, pos: Vec3, center: Vec3, zoom: number, tileMeters: number, width: number, height: number): { x: number; y: number } {
  out.x = width / 2 + (pos[0] - center[0]) * zoom / tileMeters;
  out.y = height / 2 - (pos[2] - center[2]) * zoom / tileMeters;
  return out;
}

/** 2026-11-15 (Guild Siege, B5): `m_GuildCombatTextureMask`, `World\WdGuildWar\WdGuildWar_Mask.dds` (WndField.cpp:9903). */
export const SIEGE_MASK_KEY = 'minimaps/wdguildwar/mask.png';
/** The mask CWndNavigator draws over each tile in the world `worldId`: WI_WORLD_GUILDWAR 202's only (WndField.cpp:9214-9218). */
export function minimapMaskKey(worldId: number): string | null {
  return worldId === 202 ? SIEGE_MASK_KEY : null;
}
/** The mask's alpha (`m_GuildCombatTextureMask.Render( p2DRender, point, 200 )`, WndField.cpp:9242-9246). */
const MASK_ALPHA = 200 / 255;

/** APP_NAVIGATOR: resdata.inc:18741; WndField.cpp:9191-10230. Native art and per-landscape DDS tiles. */
export class Minimap {
  readonly frame: WindowFrame;
  private readonly map: HTMLElement;
  private readonly images = new Map<string, HTMLImageElement>();
  /** 2026-11-15: the siege's mask over each tile drawn, by the tile's key, and its picture's URL (null: none). */
  private readonly masks = new Map<string, HTMLImageElement>();
  private readonly maskSrc: string | null;
  private readonly maskLayer: HTMLElement;
  private readonly dots = new Map<number, HTMLElement>();
  private readonly arrow: HTMLElement;
  private readonly filterButton: HTMLButtonElement;
  private readonly filterMenu: HTMLElement;
  private readonly filters = new Set<NavigatorKind>(['player', 'party', 'npc', 'monster']);
  private zoomNow = 256;
  private center: Vec3 | undefined;
  private navigation: { pos: Vec3; expires: number } | undefined;
  private readonly destination: HTMLElement;
  // `update` runs every frame: it keeps what it last wrote and writes an element only when that changes, and makes no
  // set, key or point of its own each time (Piece 6 M5, part B: it allocated 0.4 MB/s standing still)
  private readonly visible = new Set<string>();
  private readonly shown = new Set<number>();
  private readonly point = { x: 0, y: 0 };
  /** A tile's key and its picture's URL, by `tz * width + tx`. */
  private readonly tileSources = new Map<number, { key: string; src: string | null }>();
  /** What an image or a marker was last placed with: left, top and size (an image) or sprite (a marker). */
  private placedAt = new WeakMap<HTMLElement, [number, number, number]>();
  private heading = NaN;
  /** 2026-11-20 (mouse-drag-ui): the map's size, the client area's (its edges drag). */
  private mapWidth = WIDTH;
  private mapHeight = HEIGHT;
  private readonly zoomButtons: HTMLButtonElement[] = [];
  /** custom (owner 2026-12-23): the Arena's Scout: the enemies pinged now, and whether the window was opened for them. */
  private pings: readonly NavigatorPing[] = [];
  private readonly pingDots = new Map<number, HTMLElement>();
  private openedForPings = false;
  /**
   * custom (owner 2026-12-02, "show the navigation inside dungeon"): a dungeon run's own map, drawn in place of the
   * landscape pictures, with the dots (and their filter) even in an indoor world; null: none (`setDungeonMap`).
   */
  private dungeonMap: NavigatorMap | null = null;
  constructor(private readonly art: UiArt, private readonly manifest: WorldManifest,
    /** The world's folder (2026-12-02: the run's map is built for its own world's Navigator alone). */
    readonly folder: string,
    private readonly url: (key: string) => string | null, private readonly doc: Document = document,
    /** 2026-11-15: the mask over each tile (`minimapMaskKey`), or none; a key the index lacks is drawn as nothing. */
    maskKey: string | null = null) {
    // 2026-11-13 (owner): 30% smaller on a phone (0.85 x 0.7)
    this.frame = new WindowFrame('Navigator', art, {
      width: FRAME_WIDTH, height: FRAME_HEIGHT, mobileScale: 0.6, resize: LEAST, resizeMax: MOST, phone: 'hud',
    }, doc);
    this.frame.element.classList.add('hud-navigator'); this.frame.escapeCloses = false;
    // 2026-11-20 (mouse-drag-ui): its place and size kept for the next time (regInfo.dat)
    this.frame.rememberAs = 'APP_NAVIGATOR';
    this.frame.onResize = (width, height) => this.resized(width, height);
    this.map = doc.createElement('div'); this.map.className = 'navigator-map';
    this.map.setAttribute('aria-label', 'Local map');
    this.map.style.backgroundImage = themeUrl(art, 'NavDunFog.tga');
    this.arrow = doc.createElement('span'); this.arrow.className = 'navigator-player'; this.arrow.setAttribute('aria-label', 'Your position and viewing direction');
    this.arrow.style.backgroundImage = themeUrl(art, 'ImgNavArrow.bmp');
    this.destination = doc.createElement('span'); this.destination.className = 'navigator-destination'; this.destination.hidden = true;
    this.destination.style.backgroundImage = themeUrl(art, 'ImgNavPos.tga');
    this.filterMenu = doc.createElement('div'); this.filterMenu.className = 'navigator-filters'; this.filterMenu.hidden = true;
    for (const [kind, label] of [['player', 'Player'], ['party', 'Party'], ['npc', 'NPC'], ['monster', 'Monster']] as const) {
      const button = doc.createElement('button'); button.type = 'button'; button.textContent = label; button.dataset.filter = kind;
      button.setAttribute('aria-pressed', 'true');
      button.addEventListener('click', () => {
        if (this.filters.has(kind)) this.filters.delete(kind); else this.filters.add(kind);
        button.setAttribute('aria-pressed', String(this.filters.has(kind)));
      }); this.filterMenu.append(button);
    }
    const control = (name: string, label: string, texture: string, top: number, press: () => void) => {
      const button = pictureButton(doc, art, texture, { left: 0, top, width: 12, height: 12 }, 12, press);
      button.dataset.nav = name; button.setAttribute('aria-label', label); button.title = label;
      this.frame.body.append(button); return button;
    };
    this.frame.body.append(this.map);
    // over the tiles (prepended to the map) and under the markers (z-index 1)
    this.maskSrc = maskKey === null ? null : url(maskKey);
    this.maskLayer = doc.createElement('div'); this.maskLayer.className = 'navigator-masks';
    this.filterButton = control('filter', 'Navigator filters', 'ButtNavLeft.tga', 1, () => { this.filterMenu.hidden = !this.filterMenu.hidden; });
    this.filterButton.disabled = manifest.indoor === true;
    this.zoomButtons.push(
      control('zoom-in', 'Zoom in', 'ButtNavZoomIn.tga', ZOOM_IN_TOP, () => { this.zoomNow = Math.min(352, this.zoomNow + 32); }),
      control('zoom-out', 'Zoom out', 'ButtNavZoomOut.tga', ZOOM_OUT_TOP, () => { this.zoomNow = Math.max(128, this.zoomNow - 32); }),
    );
    this.frame.body.append(this.filterMenu);
    this.map.append(this.maskLayer, this.destination, this.arrow);
    this.frame.body.addEventListener('pointerdown', event => event.stopPropagation());
    this.map.addEventListener('click', event => {
      if (this.center === undefined) return;
      const rect = this.map.getBoundingClientRect(), scale = rect.width / this.mapWidth;
      const units = manifest.mapSize * manifest.mpu / this.zoom;
      const x = this.center[0] + ((event.clientX - rect.left) / scale - this.mapWidth / 2) * units;
      const z = this.center[2] - ((event.clientY - rect.top) / scale - this.mapHeight / 2) * units;
      if (x < 0 || z < 0 || x >= manifest.size[0] * manifest.mapSize * manifest.mpu || z >= manifest.size[1] * manifest.mapSize * manifest.mpu) return;
      this.navigation = { pos: [x, this.center[1], z], expires: performance.now() + 200 * 1000 / 60 };
    });
  }
  get zoom(): number { return this.zoomNow; }
  /**
   * 2026-11-20 (mouse-drag-ui): an edge dragged (`OnSize`, WndField.cpp:10091-10097): the map fills the new client area,
   * the player still at its middle, and the zoom buttons keep to its bottom (never over the filter's button).
   */
  private resized(width: number, height: number): void {
    this.mapWidth = width - (FRAME_WIDTH - WIDTH);
    this.mapHeight = height - (FRAME_HEIGHT - HEIGHT);
    const zoomIn = Math.max(16, ZOOM_IN_TOP + this.mapHeight - HEIGHT);
    this.zoomButtons[0]!.style.top = `${zoomIn}px`;
    this.zoomButtons[1]!.style.top = `${zoomIn + ZOOM_OUT_TOP - ZOOM_IN_TOP}px`;
    this.placedAt = new WeakMap();
    this.heading = NaN;
  }
  /** custom (owner 2026-12-02): the run's map (null: the world's own pictures again); its look is style.css's `[data-dungeon]`. */
  setDungeonMap(map: NavigatorMap | null): void {
    if (map === this.dungeonMap) return;
    this.dungeonMap?.element.remove();
    this.dungeonMap = map;
    if (map !== null) {
      map.element.classList.add('navigator-dungeon-map');
      this.map.prepend(map.element);
    }
    this.map.toggleAttribute('data-dungeon', map !== null);
    this.frame.element.toggleAttribute('data-dungeon', map !== null);
    this.filterButton.disabled = this.manifest.indoor === true && map === null;
    if (this.filterButton.disabled) this.filterMenu.hidden = true;
  }
  get hasDungeonMap(): boolean { return this.dungeonMap !== null; }
  /**
   * custom (owner 2026-12-23): the Arena's Scout: the enemies to ping, [] for none. Whatever the filters say; one outside
   * the map waits at its edge as an arrow pointing there. A closed Navigator opens for them and closes after.
   */
  setPings(pings: readonly NavigatorPing[]): void {
    const were = this.pings.length;
    this.pings = pings;
    if (were === 0 && pings.length > 0 && !this.frame.isOpen) {
      this.open();
      this.openedForPings = true;
    } else if (pings.length === 0 && this.openedForPings) {
      this.openedForPings = false;
      if (this.frame.isOpen) this.frame.close();
    }
  }
  private drawPings(center: Vec3, meters: number): void {
    if (this.pings.length === 0 && this.pingDots.size === 0) return;
    const midX = this.mapWidth / 2, midY = this.mapHeight / 2;
    for (const { id, pos } of this.pings) {
      const { x, y } = pointInto(this.point, pos, center, this.zoom, meters, this.mapWidth, this.mapHeight);
      const dx = x - midX, dy = y - midY;
      // how far along the line from the own place the map's edge is; under 1: the enemy is past it
      const to = Math.min((dx < 0 ? midX - PING_EDGE_LEFT : midX - PING_EDGE) / Math.abs(dx), (midY - PING_EDGE) / Math.abs(dy));
      const off = to < 1;
      let dot = this.pingDots.get(id);
      if (dot === undefined) {
        dot = this.doc.createElement('span');
        dot.className = 'navigator-ping';
        dot.dataset.ping = String(id);
        this.map.append(dot);
        this.pingDots.set(id, dot);
      }
      dot.style.left = `${Math.round(midX + dx * (off ? to : 1))}px`;
      dot.style.top = `${Math.round(midY + dy * (off ? to : 1))}px`;
      dot.toggleAttribute('data-off', off);
      dot.style.setProperty('--turn', `${Math.round(Math.atan2(dx, -dy) * 180 / Math.PI)}deg`);
    }
    this.pingDots.forEach((dot, id) => {
      if (this.pings.some((ping) => ping.id === id)) return;
      dot.remove();
      this.pingDots.delete(id);
    });
  }
  open(): void { this.frame.open({ x: this.frame.element.parentElement?.clientWidth ?? 0, y: 0 }); }
  toggle(): void { if (this.frame.isOpen) this.frame.close(); else this.open(); }
  update(center: Vec3, heading: number, markers: readonly NavigatorMarker[]): void {
    if (!this.frame.isOpen || !center.every(Number.isFinite)) return;
    this.center = center;
    const meters = this.manifest.mapSize * this.manifest.mpu, ratio = this.zoom / meters;
    const visible = this.visible; visible.clear();
    const dungeon = this.dungeonMap;
    if (dungeon !== null) {
      // custom (owner 2026-12-02): the run's map, placed as a landscape picture is
      const left = this.mapWidth / 2 + (dungeon.x0 - center[0]) * ratio, top = this.mapHeight / 2 - (dungeon.z1 - center[2]) * ratio;
      if (this.moved(dungeon.element, left, top, this.zoom)) {
        dungeon.element.style.cssText = `left:${left}px;top:${top}px;width:${(dungeon.x1 - dungeon.x0) * ratio}px;height:${(dungeon.z1 - dungeon.z0) * ratio}px`;
      }
    } else if (!this.manifest.indoor) {
      const cx = Math.floor(center[0] / meters), cz = Math.floor(center[2] / meters);
      for (let tx = cx - 1; tx <= cx + 1; tx++) for (let tz = cz - 1; tz <= cz + 1; tz++) {
        if (tx < 0 || tz < 0 || tx >= this.manifest.size[0] || tz >= this.manifest.size[1]) continue;
        const { key, src } = this.tileSource(tx, tz);
        if (src === null) continue;
        visible.add(key); let image = this.images.get(key);
        if (image === undefined) {
          image = this.doc.createElement('img'); image.src = src; image.alt = ''; image.draggable = false;
          this.images.set(key, image); this.map.prepend(image);
        }
        const left = this.mapWidth / 2 + (tx * meters - center[0]) * ratio, top = this.mapHeight / 2 - ((tz + 1) * meters - center[2]) * ratio;
        if (this.moved(image, left, top, this.zoom)) {
          image.style.cssText = `left:${left}px;top:${top}px;width:${this.zoom}px;height:${this.zoom}px`;
          // 2026-11-15: the siege's mask over the tile, as big (m_size), at alpha 200 (WndField.cpp:9240-9246)
          if (this.maskSrc !== null) {
            const mask = this.maskOf(key);
            mask.style.cssText = image.style.cssText;
            mask.style.opacity = String(MASK_ALPHA);
          }
        }
      }
    }
    // forEach, not for...of: no [key, value] pair a frame per image and marker
    this.images.forEach((image, key) => { if (!visible.has(key)) { image.remove(); this.images.delete(key); } });
    this.masks.forEach((mask, key) => { if (!visible.has(key)) { mask.remove(); this.masks.delete(key); } });
    const shown = this.shown; shown.clear();
    if (!this.manifest.indoor || dungeon !== null) for (const marker of markers) {
      if (!this.filters.has(marker.kind)) continue;
      const point = pointInto(this.point, marker.pos, center, this.zoom, meters, this.mapWidth, this.mapHeight);
      if (!Number.isFinite(point.x + point.y) || point.x < 2 || point.y < 2 || point.x > this.mapWidth - 2 || point.y > this.mapHeight - 2) continue;
      shown.add(marker.id); let dot = this.dots.get(marker.id);
      if (dot === undefined) {
        dot = this.doc.createElement('span'); dot.className = 'navigator-marker'; dot.dataset.marker = String(marker.id);
        dot.style.backgroundImage = themeUrl(this.art, 'ImgNavObj.bmp'); this.map.append(dot); this.dots.set(marker.id, dot);
      }
      const sprite = marker.kind === 'npc' ? 1 : marker.kind === 'monster' ? 2 : marker.kind === 'party' ? 4 : 0;
      if (dot.title !== marker.name) dot.title = marker.name;
      if (dot.dataset.kind !== marker.kind) dot.dataset.kind = marker.kind;
      if (dot.hasAttribute('data-goal') !== (marker.goal === true)) dot.toggleAttribute('data-goal', marker.goal === true);
      // custom (owner 2026-12-08, "Add giant indicator on navigation"): a giant's or a boss's own mark
      const big = marker.kind === 'monster' ? marker.big : undefined;
      if (dot.dataset.big !== big) { if (big === undefined) delete dot.dataset.big; else dot.dataset.big = big; }
      // 2026-11-27 (owner: fps drops): at whole pixels, so a dot is written only when it moves on the map (a walking
      // mover's fraction of a pixel rewrote every dot of a town's crowd every frame)
      const x = Math.round(point.x), y = Math.round(point.y);
      if (this.moved(dot, x, y, sprite)) {
        dot.style.left = `${x - 2}px`; dot.style.top = `${y - 2}px`;
        dot.style.backgroundPosition = `${-(sprite % 4) * 5}px ${-Math.floor(sprite / 4) * 5}px`;
      }
    }
    this.dots.forEach((dot, id) => { if (!shown.has(id)) { dot.remove(); this.dots.delete(id); } });
    this.drawPings(center, meters); // custom (owner 2026-12-23)
    if (heading !== this.heading) {
      this.heading = heading;
      this.arrow.style.transform = `translate(-50%, -50%) rotate(${heading * 180 / Math.PI}deg)`;
    }
    this.destination.hidden = this.navigation === undefined || this.navigation.expires <= performance.now();
    if (!this.destination.hidden) {
      const point = pointInto(this.point, this.navigation!.pos, center, this.zoom, meters, this.mapWidth, this.mapHeight);
      this.destination.style.left = `${point.x}px`; this.destination.style.top = `${point.y}px`;
      this.destination.style.backgroundPosition = `${-(Math.floor(performance.now() / 120) % 4) * 16}px 0`;
    }
  }
  /** 2026-11-15: the mask over the tile `key`, made once it is drawn. */
  private maskOf(key: string): HTMLImageElement {
    let mask = this.masks.get(key);
    if (mask === undefined) {
      mask = this.doc.createElement('img'); mask.className = 'navigator-mask'; mask.src = this.maskSrc!; mask.alt = ''; mask.draggable = false;
      this.masks.set(key, mask); this.maskLayer.append(mask);
    }
    return mask;
  }
  /** Tile (tx, tz)'s key and picture URL, made once. */
  private tileSource(tx: number, tz: number): { key: string; src: string | null } {
    const index = tz * this.manifest.size[0] + tx;
    let source = this.tileSources.get(index);
    if (source === undefined) {
      const key = `${tx}_${tz}`;
      source = { key, src: this.url(`minimaps/${this.folder}/${key}.png`) };
      this.tileSources.set(index, source);
    }
    return source;
  }
  /** Whether `element` was last placed elsewhere (or never); keeps (a, b, c) as where it is now. */
  private moved(element: HTMLElement, a: number, b: number, c: number): boolean {
    const at = this.placedAt.get(element);
    if (at !== undefined && at[0] === a && at[1] === b && at[2] === c) return false;
    if (at === undefined) this.placedAt.set(element, [a, b, c]); else { at[0] = a; at[1] = b; at[2] = c; }
    return true;
  }
  dispose(): void { this.frame.close(); this.frame.element.remove(); this.images.clear(); this.masks.clear(); this.dots.clear(); this.dungeonMap = null; }
}
