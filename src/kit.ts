import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Геометрии и материалы общие: новые поездки не копят память видеокарты.
const mats = new Map<number, THREE.MeshLambertMaterial>();
const geos = new Map<string, THREE.BufferGeometry>();
export function mat(color: number) {
  let m = mats.get(color);
  if (!m) mats.set(color, m = new THREE.MeshLambertMaterial({ color }));
  return m;
}
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) geos.set(key, g = make());
  return g;
}
export const ballGeo = () => geo('ball', () => new THREE.SphereGeometry(1, 24, 16));
export const lowBallGeo = () => geo('lowball', () => new THREE.SphereGeometry(1, 14, 9));
export const tinyBallGeo = () => geo('tinyball', () => new THREE.SphereGeometry(1, 7, 5));
export const plainBoxGeo = (w: number, h: number, d: number) => geo(`pbox${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const boxGeo = (w: number, h: number, d: number, r = 0.08) =>
  geo(`box${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r));
export const cylGeo = (a: number, b: number, h: number, seg = 24) =>
  geo(`cyl${a},${b},${h},${seg}`, () => new THREE.CylinderGeometry(a, b, h, seg));

type V3 = [number, number, number];
export function add(parent: THREE.Object3D, g: THREE.BufferGeometry, color: number, pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) {
  const m = new THREE.Mesh(g, mat(color));
  m.position.set(...pos);
  m.scale.set(...scale);
  m.rotation.set(...rot);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
/** Склеивает детали одного цвета внутри группы: вместо десятков отрисовок — несколько. */
export function bake(g: THREE.Object3D, key: string) {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of g.children) if (c instanceof THREE.Mesh) {
    const list = byMat.get(c.material);
    if (list) list.push(c); else byMat.set(c.material, [c]);
  }
  for (const [m, list] of byMat) {
    const merged = new THREE.Mesh(geo(`bake:${key}:${(m as THREE.MeshLambertMaterial).color.getHex()}`, () =>
      mergeGeometries(list.map(c => {
        c.updateMatrix();
        const n = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
        return n.applyMatrix4(c.matrix);
      }))), m);
    merged.castShadow = list.some(c => c.castShadow);
    merged.receiveShadow = true;
    g.remove(...list);
    g.add(merged);
  }
}
export const ball = (p: THREE.Object3D, color: number, pos: V3, r: V3 | number, rot?: V3) =>
  add(p, ballGeo(), color, pos, typeof r === 'number' ? [r, r, r] : r, rot);
export function group(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
export function eyes(p: THREE.Object3D, y: number, z: number, dx: number, r: number) {
  for (const s of [-1, 1]) {
    ball(p, 0xffffff, [s * dx, y, z], [r, r * 1.15, r * 0.6]);
    ball(p, 0x222222, [s * dx * 0.93, y, z + r * 0.4], [r * 0.6, r * 0.72, r * 0.35]);
    ball(p, 0xffffff, [s * dx * 0.93 + r * 0.2, y + r * 0.3, z + r * 0.7], r * 0.18);
  }
}

// ---------- Анимации ----------
interface Tween { t: number; dur: number; fn: (k: number) => void; done?: () => void }
let tweens: Tween[] = [];
export function tween(dur: number, fn: (k: number) => void, delay = 0, done?: () => void) {
  tweens.push({ t: -delay, dur, fn, done });
}
export const after = (sec: number, fn: () => void) => tween(0.001, () => {}, sec, fn);
export function updateTweens(dt: number) {
  const now = tweens;
  tweens = [];
  const alive = now.filter(w => {
    w.t += dt;
    if (w.t < 0) return true;
    const k = Math.min(1, w.t / w.dur);
    w.fn(k);
    if (k === 1) w.done?.();
    return k < 1;
  });
  tweens = alive.concat(tweens); // новые могли появиться внутри done()
}
export const easeOutBack = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
