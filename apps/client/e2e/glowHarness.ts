// custom (owner 2026-12-26, element glow revamp): a page to look at the element glow without the servers
// (`/e2e/glowHarness.html` on the dev server; `vite build` does not ship it). It holds the game's own weapon models still
// and runs the real rules and drawing on them (render/elementGlowRules.ts, render/elementGlow.ts).
//
//   (no sheet)         one of each Angel weapon; the bar below picks the element, its level, the upgrade, Ultimate, a swing
//   ?sheet=steps       the sword: a column an element, a row an element level (2, 5, 8, 10)
//   ?sheet=sheen       the sword at element level 1: a column an upgrade (+0, +6, +8, +10, Ultimate), a row an element
//   ?sheet=weapons     a column an element, a row a weapon kind
//   &element= &level= &upgrade= &ultimate=1 &swing=1 &model=   the bar's values, and the sheets' weapon
//   &still=2&freeze=1  runs 2 s of frames at once, draws, and stops: for pictures (`window.__glowReady`)

import { Box3, Color, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Material, Object3D } from 'three';
import { AssetStore, createLoaders, loadGltf, loadKtx2 } from '@flyffweb/scene';
import { ElementGlows } from '../src/world/render/elementGlow';
import type { ElementWeapon } from '../src/world/render/elementGlow';
import { ELEMENT_COLOURS, elementLook } from '../src/world/render/elementGlowRules';

const ELEMENTS = ['', 'Fire', 'Water', 'Electricity', 'Wind', 'Earth'];
const KINDS: ReadonlyArray<[key: string, name: string]> = [['swo', 'Sword'], ['axe', 'Axe'], ['bow', 'Bow'], ['sta', 'Staff'], ['knu', 'Knuckle'], ['yoy', 'Yoyo']];
const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => (params.has(name) ? Number(params.get(name)) : fallback);
const state = {
  element: number('element', 1), level: number('level', 10), upgrade: number('upgrade', 10),
  ultimate: params.get('ultimate') === '1', swing: params.get('swing') === '1',
};
const sheet = params.get('sheet');
/** A cell of the grid (m): taller where a row holds the staff. */
const CELL_W = 1.25, CELL_H = sheet === 'steps' || sheet === 'sheen' ? 1.45 : 1.85;
const model = params.get('model') ?? 'swo';

interface Cell {
  kind: string;
  label: string;
  /** What the cell shows; the bar's values when it gives none. */
  fixed?: { element: number; level: number; upgrade: number; ultimate: boolean };
  holder?: Group;
  weapon?: Object3D;
}

function cellsOf(): { cols: number; cells: Cell[] } {
  if (sheet === 'steps') {
    const cells: Cell[] = [];
    for (const level of [2, 5, 8, 10]) {
      for (let element = 1; element <= 5; element++) {
        cells.push({ kind: model, label: `${ELEMENTS[element]} level ${level}`, fixed: { element, level, upgrade: state.upgrade, ultimate: state.ultimate } });
      }
    }
    return { cols: 5, cells };
  }
  if (sheet === 'sheen') {
    const cells: Cell[] = [];
    for (let element = 1; element <= 5; element++) {
      for (const [upgrade, ultimate] of [[0, false], [6, false], [8, false], [10, false], [10, true]] as const) {
        cells.push({ kind: model, label: `${ELEMENTS[element]} ${ultimate ? 'Ultimate' : `+${upgrade}`}`, fixed: { element, level: 1, upgrade, ultimate } });
      }
    }
    return { cols: 5, cells };
  }
  if (sheet === 'weapons') {
    const cells: Cell[] = [];
    for (const [kind, name] of KINDS) {
      for (let element = 1; element <= 5; element++) {
        cells.push({ kind, label: `${name}, ${ELEMENTS[element]}`, fixed: { element, level: state.level, upgrade: state.upgrade, ultimate: state.ultimate } });
      }
    }
    return { cols: 5, cells };
  }
  return { cols: KINDS.length, cells: KINDS.map(([kind, name]) => ({ kind, label: name })) };
}

const { cols, cells } = cellsOf();
const rows = Math.ceil(cells.length / cols);

const stageElement = document.getElementById('stage')!;
const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
stageElement.append(renderer.domElement);
const scene = new Scene();
scene.background = new Color(0x0e1017);
const camera = new PerspectiveCamera(14, 1, 0.1, 500);

/** The grid fills the window: the camera far enough for the taller of the two fits. */
function fit(): void {
  const width = stageElement.clientWidth, height = stageElement.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const half = Math.tan((camera.fov * Math.PI) / 360);
  const distance = Math.max((rows * CELL_H) / 2 / half, (cols * CELL_W) / 2 / half / camera.aspect);
  camera.position.set(0, 0, distance);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  // the labels: each cell's top left corner, where the grid lands in the window
  const shownH = 2 * distance * half, shownW = shownH * camera.aspect;
  const labels = document.getElementById('labels')!;
  labels.replaceChildren(...cells.map((cell, i) => {
    const x = (i % cols) * CELL_W - (cols * CELL_W) / 2, y = (rows * CELL_H) / 2 - Math.floor(i / cols) * CELL_H;
    const div = document.createElement('div');
    div.textContent = cell.label;
    div.style.left = `${(0.5 + x / shownW) * 100}%`;
    div.style.top = `${(0.5 - y / shownH) * 100}%`;
    return div;
  }));
}

/** Loads a weapon's model once, unlit with its texture, as the game's own files. */
const store = await AssetStore.load();
const loaders = createLoaders(renderer);
const models = new Map<string, Promise<Object3D>>();
function modelOf(kind: string): Promise<Object3D> {
  let loading = models.get(kind);
  if (loading === undefined) {
    loading = (async () => {
      const { scene: root } = await loadGltf(store, loaders.gltf, `models/item_wea${kind}angel.glb`);
      const meshes: Mesh[] = [];
      root.traverse((object) => { if ((object as Mesh).isMesh) meshes.push(object as Mesh); });
      for (const mesh of meshes) {
        if (/^lod[1-9]/.test(mesh.name) || /^lod[1-9]/.test(mesh.parent?.name ?? '')) { mesh.visible = false; continue; }
        const source = mesh.material as Material;
        const key = source.userData.texture as string | undefined;
        const url = key === undefined ? null : store.url(key);
        mesh.material = new MeshBasicMaterial({ map: url === null ? null : await loadKtx2(loaders.ktx2, url), alphaTest: source.alphaTest, side: DoubleSide });
      }
      return root;
    })();
    models.set(kind, loading);
  }
  return loading;
}

// each cell: a holder at its place (it swings), the weapon in it laid up and to the right, facing the camera
const lay = new Matrix4().makeBasis(
  new Vector3(Math.cos(1.08), Math.sin(1.08), 0), new Vector3(0, 0, 1), new Vector3(Math.sin(1.08), -Math.cos(1.08), 0));
await Promise.all(cells.map(async (cell, i) => {
  const source = await modelOf(cell.kind);
  // a copy that shares the model's geometry and materials, as two players holding the same weapon do
  const weapon = source.clone();
  const hand = new Group();
  hand.quaternion.setFromRotationMatrix(lay);
  hand.rotateX(0.3);
  hand.add(weapon);
  const holder = new Group();
  holder.add(hand);
  holder.updateMatrixWorld(true);
  const middle = new Box3().setFromObject(hand).getCenter(new Vector3());
  hand.position.sub(middle);
  holder.position.set((i % cols + 0.5) * CELL_W - (cols * CELL_W) / 2, (rows * CELL_H) / 2 - (Math.floor(i / cols) + 0.5) * CELL_H - 0.06, 0);
  scene.add(holder);
  cell.holder = holder;
  cell.weapon = weapon;
}));

const glows = new ElementGlows(scene);
let time = 0;
function frame(dt: number): void {
  time += dt;
  const weapons: ElementWeapon[] = [];
  for (const cell of cells) {
    if (cell.holder === undefined || cell.weapon === undefined) continue;
    cell.holder.rotation.z = state.swing ? Math.sin(time * 2.6) * 0.85 : 0;
    const of = cell.fixed ?? state;
    const look = elementLook({ referStat1: of.ultimate ? 2 : 0 }, { upgrade: of.upgrade, element: of.element, elementLevel: of.level });
    if (look !== null) weapons.push({ object: cell.weapon, look });
  }
  scene.updateMatrixWorld(true);
  glows.update(weapons, dt, camera);
}

// the bar: the element by its colour, the level, the upgrade, Ultimate, the swing
const bar = document.getElementById('bar')!;
const count = document.createElement('span');
count.id = 'count';
if (sheet !== null && params.get('freeze') === '1') bar.classList.add('hidden');
{
  const picks: HTMLButtonElement[] = [];
  for (let element = 0; element <= 5; element++) {
    const pick = document.createElement('button');
    pick.className = 'pick';
    const dot = document.createElement('i'), name = document.createElement('b');
    const c = ELEMENT_COLOURS[element]!;
    dot.style.background = element === 0 ? '#3a4050' : `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;
    name.textContent = element === 0 ? 'None' : ELEMENTS[element]!;
    pick.append(dot, name);
    pick.addEventListener('click', () => { state.element = element; picks.forEach((p, i) => p.setAttribute('aria-pressed', String(i === element))); });
    pick.setAttribute('aria-pressed', String(element === state.element));
    picks.push(pick);
    bar.append(pick);
  }
  const slider = (text: string, key: 'level' | 'upgrade', min: number, max: number, sign: string): void => {
    const label = document.createElement('label'), input = document.createElement('input'), out = document.createElement('output');
    input.type = 'range'; input.min = String(min); input.max = String(max); input.step = '1'; input.value = String(state[key]);
    out.textContent = sign + state[key];
    input.addEventListener('input', () => { state[key] = Number(input.value); out.textContent = sign + input.value; });
    label.append(text, input, out);
    bar.append(label);
  };
  slider('Element level', 'level', 1, 10, '');
  slider('Upgrade', 'upgrade', 0, 10, '+');
  const check = (text: string, key: 'ultimate' | 'swing'): void => {
    const label = document.createElement('label'), input = document.createElement('input');
    input.type = 'checkbox'; input.checked = state[key];
    input.addEventListener('change', () => { state[key] = input.checked; });
    label.append(input, text);
    bar.append(label);
  };
  check('Ultimate', 'ultimate');
  check('Swing', 'swing');
  bar.append(count);
}

fit();
window.addEventListener('resize', fit);

const still = number('still', 0);
for (let t = 0; t < still; t += 1 / 60) frame(1 / 60);
renderer.render(scene, camera);
const ready = window as Window & { __glowReady?: boolean; __glowDrawn?: { points: number; ribbons: number; calls: number } };
ready.__glowDrawn = { ...glows.drawn, calls: renderer.info.render.calls };
ready.__glowReady = true;

if (params.get('freeze') !== '1') {
  let last = performance.now();
  const loop = (now: number): void => {
    frame(Math.min(0.1, (now - last) / 1000));
    last = now;
    renderer.render(scene, camera);
    count.textContent = `${glows.drawn.points} points, ${glows.drawn.ribbons} ribbons, ${renderer.info.render.calls} draws`;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
