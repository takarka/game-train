import * as THREE from 'three';
import { add, bake, ball, boxGeo, cylGeo, eyes, group } from './kit';
import { makeAnimal, type Animal, type AnimalId } from './animals';

export const WAGON_GAP = 3.7;
export const HAY_TOP = 2.05;
export const HIDE_Z = -0.45; // чтобы нос не торчал сквозь стенку вагона
const WAGON_COLORS = [0x3b8fd9, 0x4fb45a, 0xf2902a, 0x9a63c9, 0x23a8a0];

export interface Car { root: THREE.Group; tilt: THREE.Group; wheels: THREE.Object3D[]; offset: number }
export interface Wagon extends Car {
  animal: Animal; index: number;
  state: 'hidden' | 'heard' | 'found';
  heardAt: number; hideY: number; busy: boolean;
}

function wheel(p: THREE.Object3D, wheels: THREE.Object3D[], x: number, r: number, color: number) {
  for (const s of [-1, 1]) {
    const w = group(p, x, r + 0.12, s * 0.78);
    add(w, cylGeo(r, r, 0.16), color, [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) add(w, boxGeo(r * 1.6, 0.09, 0.05, 0.02), 0xffe28a, [0, 0, s * 0.09], [1, 1, 1], [0, 0, (i * Math.PI) / 3]);
    ball(w, 0xffe28a, [0, 0, s * 0.1], 0.11);
    bake(w, `wheel${r},${s}`);
    w.userData.r = r;
    wheels.push(w);
  }
}

export function makeLoco(): Car & { chimney: THREE.Object3D } {
  const root = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const RED = 0xe2452f, DARK = 0x2f3b4c, YEL = 0xffc928;
  wheel(root, wheels, -1.15, 0.58, DARK);
  wheel(root, wheels, 0.25, 0.42, DARK);
  wheel(root, wheels, 1.25, 0.42, DARK);
  const t = group(root);
  add(t, boxGeo(4, 0.3, 1.5), DARK, [0, 0.85, 0]);
  add(t, cylGeo(0.75, 0.75, 2.4, 32), RED, [0.65, 1.72, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  for (const x of [-0.1, 0.9]) add(t, cylGeo(0.78, 0.78, 0.12, 32), YEL, [x, 1.72, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  add(t, cylGeo(0.7, 0.7, 0.14, 32), YEL, [1.88, 1.72, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
  // Мордочка спереди
  const face = group(t, 1.94, 1.72, 0);
  face.rotation.y = Math.PI / 2;
  eyes(face, 0.18, 0.03, 0.26, 0.2);
  ball(face, RED, [0, -0.06, 0.08], 0.12);
  add(face, smileGeo, DARK, [0, -0.15, 0.05], [1, 1, 1], [0, 0, Math.PI]);
  // Кабина
  add(t, boxGeo(1.35, 1.9, 1.7), 0x3b8fd9, [-1.2, 1.95, 0]);
  add(t, boxGeo(0.8, 0.75, 1.76), 0xd6f3ff, [-1.2, 2.3, 0]);
  add(t, boxGeo(1.75, 0.2, 2.0), YEL, [-1.2, 2.98, 0]);
  // Труба, купол, отбойник
  add(t, cylGeo(0.2, 0.24, 0.8), DARK, [1.3, 2.75, 0]);
  add(t, cylGeo(0.38, 0.22, 0.32), YEL, [1.3, 3.2, 0]);
  ball(t, YEL, [0.4, 2.5, 0], [0.28, 0.3, 0.28]);
  add(t, boxGeo(0.35, 0.4, 1.6), YEL, [2.1, 0.55, 0], [1, 1, 1], [0, 0, 0.4]);
  bake(face, 'face');
  bake(t, 'loco');
  const chimney = group(t, 1.3, 3.4, 0);
  return { root, tilt: t, wheels, chimney, offset: 0 };
}
const smileGeo = new THREE.TorusGeometry(0.28, 0.045, 8, 20, Math.PI);

export function makeWagon(index: number, id: AnimalId, peek: number): Wagon {
  const root = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const color = WAGON_COLORS[index % WAGON_COLORS.length], DARK = 0x2f3b4c;
  wheel(root, wheels, -0.9, 0.38, DARK);
  wheel(root, wheels, 0.9, 0.38, DARK);
  add(root, boxGeo(0.9, 0.14, 0.2), DARK, [1.75, 0.72, 0]);
  const t = group(root);
  add(t, boxGeo(3, 0.2, 1.8), DARK, [0, 0.75, 0]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) add(t, boxGeo(3, 0.35, 0.12, 0.05), color, [0, 1.03 + i * 0.37, s * 0.86]);
    for (const x of [-1.25, 1.25]) add(t, boxGeo(0.16, 1.2, 0.08, 0.03), 0xfff3d6, [x, 1.4, s * 0.94]);
    add(t, boxGeo(0.12, 1.1, 1.7, 0.05), color, [s * 1.45, 1.4, 0]);
  }
  // Сено закрывает животное сверху
  add(t, boxGeo(2.8, 0.9, 1.6, 0.2), 0xf0c64a, [0, 1.42, 0]);
  for (let i = 0; i < 9; i++)
    ball(t, i % 2 ? 0xf7d568 : 0xe8b93c, [-1.1 + (i % 5) * 0.55, 1.8, i < 5 ? 0.42 : -0.4], [0.42, 0.24, 0.42]);
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4;
    add(t, boxGeo(0.5, 0.04, 0.05, 0.02), 0xffe38a, [Math.cos(a) * 1.05, 1.98, Math.sin(a) * 0.55], [1, 1, 1], [0, a * 1.7, Math.sin(i) * 0.5]);
  }
  bake(root, 'wagon-frame');
  bake(t, `wagon${index % WAGON_COLORS.length}`);
  const animal = makeAnimal(id);
  const hideY = HAY_TOP - animal.headTop - (1 - peek) * 0.5;
  animal.root.position.set(0, hideY, HIDE_Z);
  animal.body.visible = false;
  t.add(animal.root);
  return {
    root, tilt: t, wheels, animal, index, hideY, state: 'hidden', heardAt: 0, busy: false,
    offset: 4.0 + index * WAGON_GAP,
  };
}
