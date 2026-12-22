import * as THREE from 'three';
import { add, bake, ball, boxGeo, bulbs, cylGeo, group } from './kit';
import { addEye, addPart, info, propGeo, toyMat } from './models';
import { makeAnimal, type Animal, type AnimalId } from './animals';

export const WAGON_GAP = 3.7;
export const HAY_TOP = 2.05;
export const HIDE_Z = -0.45; // чтобы нос не торчал сквозь стенку вагона
const WAGON_COLORS = [0x3b8fd9, 0x4fb45a, 0xf2902a, 0x9a63c9, 0x23a8a0];

export interface Car { root: THREE.Group; tilt: THREE.Group; wheels: THREE.Object3D[]; offset: number; decor: THREE.Group }
/** Чем наполнены вагоны: цвет и торчащие травинки. */
export interface Fill { color: number; straw?: number }
const heaps = new Map<number, THREE.MeshStandardMaterial>();
function heapMat(color: number) {
  let m = heaps.get(color);
  if (!m) heaps.set(color, m = new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.6 }));
  return m;
}

export interface Wagon extends Car {
  animal: Animal; index: number;
  state: 'hidden' | 'heard' | 'found';
  heardAt: number; hideY: number; busy: boolean;
}

function wheel(p: THREE.Object3D, wheels: THREE.Object3D[], x: number, r: number, color: number, side = 0.82) {
  for (const s of [-1, 1]) {
    const w = group(p, x, r + 0.12, s * side);
    add(w, cylGeo(r, r, 0.16), color, [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) add(w, boxGeo(r * 1.6, 0.09, 0.05, 0.02), 0xffe28a, [0, 0, s * 0.09], [1, 1, 1], [0, 0, (i * Math.PI) / 3]);
    ball(w, 0xffe28a, [0, 0, s * 0.1], 0.11);
    bake(w, `wheel${r},${s}`, true);
    w.userData.r = r;
    wheels.push(w);
  }
}

export function makeLoco(): Car & { chimney: THREE.Object3D; eyes: THREE.Object3D[] } {
  const root = new THREE.Group(), wheels: THREE.Object3D[] = [], INK = 0x2f3b55;
  wheel(root, wheels, -1.2, 0.58, INK, 0.94);
  wheel(root, wheels, 0.2, 0.42, INK);
  wheel(root, wheels, 1.2, 0.42, INK);
  const tilt = group(root), t = group(tilt);
  t.rotation.y = Math.PI / 2; // модель смотрит в +z, а едет поезд в +x
  addPart(t, info.loco.head);
  addPart(t, info.loco.face);
  const eyes = info.loco.eyes.map(e => addEye(t, e));
  const glass = group(t);
  for (const s of [-1, 1]) {
    add(glass, boxGeo(0.08, 0.86, 0.96, 0.04), 0xfff6e2, [s * 0.86, 2.27, -1.2]);
    add(glass, boxGeo(0.1, 0.66, 0.76, 0.04), 0xbfeaff, [s * 0.87, 2.27, -1.2]);
  }
  for (const z of [-0.15, 0.8]) add(glass, cylGeo(0.84, 0.84, 0.15, 40), 0xffc62e, [0, 1.72, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
  bake(glass, 'loco-trim', true);
  // Новогодний наряд: гирлянда на котле и колпак на кабине
  const decor = group(t), pts: [number, number, number][] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    const a = 0.42 - Math.abs(Math.sin((i / 8) * Math.PI * 2)) * 0.3;
    pts.push([s * Math.cos(a) * 0.9, 1.72 + Math.sin(a) * 0.9, -0.45 + i * 0.21]);
  }
  bulbs(decor, 'loco', pts, 0.085);
  const hat = new THREE.Mesh(propGeo('santahat'), toyMat);
  hat.position.set(0, 2.98, -1.2);
  hat.scale.setScalar(2.3);
  hat.castShadow = true;
  decor.add(hat);
  return { root, tilt, wheels, eyes, decor, chimney: group(t, 0, 3.4, 1.15), offset: 0 };
}

export function makeWagon(index: number, id: AnimalId, peek: number, fill: Fill): Wagon {
  const root = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const color = WAGON_COLORS[index % WAGON_COLORS.length], DARK = 0x2f3b4c;
  wheel(root, wheels, -0.9, 0.38, DARK);
  wheel(root, wheels, 0.9, 0.38, DARK);
  add(root, boxGeo(0.9, 0.14, 0.2), DARK, [1.75, 0.72, 0]);
  const t = group(root);
  add(t, boxGeo(3, 0.2, 1.8), DARK, [0, 0.75, 0]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) add(t, boxGeo(3, 0.35, 0.14, 0.07), color, [0, 1.03 + i * 0.37, s * 0.86]);
    for (const x of [-1.25, 1.25]) add(t, boxGeo(0.2, 1.22, 0.12, 0.05), 0xfff3d6, [x, 1.4, s * 0.94]);
    add(t, boxGeo(0.12, 1.1, 1.7, 0.05), color, [s * 1.45, 1.4, 0]);
  }
  // Сено, листья, снег или вода закрывают животное сверху
  const heap = new THREE.Mesh(propGeo('heap'), heapMat(fill.color));
  heap.receiveShadow = true;
  if (fill.straw) for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    add(t, boxGeo(0.5, 0.05, 0.06, 0.02), fill.straw, [Math.cos(a) * 1.05, 1.99, Math.sin(a) * 0.55], [1, 1, 1], [0, a * 1.7, Math.sin(i) * 0.5]);
  }
  bake(root, 'wagon-frame', true);
  bake(t, `wagon${index % WAGON_COLORS.length}${fill.straw ?? ''}`, true);
  t.add(heap);
  const animal = makeAnimal(id);
  const hideY = HAY_TOP - animal.headTop - (1 - peek) * 0.5;
  animal.root.position.set(0, hideY, HIDE_Z);
  animal.body.visible = false;
  t.add(animal.root);
  const decor = group(t), pts: [number, number, number][] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 12; i++) pts.push([-1.35 + i * 0.245, 1.93 - Math.abs(Math.sin((i / 11) * Math.PI * 2)) * 0.26, s * 1.02]);
  bulbs(decor, 'wagon', pts, 0.085);
  return {
    root, tilt: t, wheels, decor, animal, index, hideY, state: 'hidden', heardAt: 0, busy: false,
    offset: 4.0 + index * WAGON_GAP,
  };
}
