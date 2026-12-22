import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Геометрии и материалы общие: новые поездки не копят память видеокарты.
const mats = new Map<number, THREE.MeshLambertMaterial>();
const geos = new Map<string, THREE.BufferGeometry>();

/** Сколько снега лежит на мире: 0 — лето, 1 — зима. Белит всё, что смотрит вверх. */
export const snowCover = { value: 0 };
export function snowy<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = s => {
    s.uniforms.snowCover = snowCover;
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform float snowCover;\nvoid main() {')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float up = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.94, 1.0), smoothstep(0.25, 0.7, up) * snowCover);`);
  };
  m.customProgramCacheKey = () => 'snowy';
  return m;
}
const plainMats = new Map<number, THREE.MeshLambertMaterial>();
/** Материал, на который снег не ложится: рельсы, вода. */
export function dryMat(color: number) {
  let m = plainMats.get(color);
  if (!m) plainMats.set(color, m = new THREE.MeshLambertMaterial({ color }));
  return m;
}
const BULBS = [0xff3b30, 0xffc928, 0x3fd65a, 0x4aa8ff];
export const bulbMats = BULBS.map(color => new THREE.MeshBasicMaterial({ color }));
/** Огоньки мигают по очереди. */
export function blinkBulbs(time: number) {
  bulbMats.forEach((m, i) => m.color.set(BULBS[i]).multiplyScalar(0.55 + 0.75 * Math.max(0, Math.sin(time * 3 + i * Math.PI / 2))));
}
export function bulbs(parent: THREE.Object3D, key: string, points: [number, number, number][], r = 0.11) {
  bulbMats.forEach((m, c) => {
    const own = points.filter((_, i) => i % 4 === c);
    if (own.length) parent.add(new THREE.Mesh(geo(`bulbs:${key}:${c}`, () =>
      mergeGeometries(own.map(p => new THREE.SphereGeometry(r, 8, 6).translate(...p)))), m));
  });
}
export function mat(color: number) {
  let m = mats.get(color);
  if (!m) mats.set(color, m = snowy(new THREE.MeshLambertMaterial({ color })));
  return m;
}
/** Окна и фонари: ночью светятся тёплым. */
export const LAMP = 0xffc929;
export function lightWindows(k: number) {
  for (const c of [0x9adcf5, 0xffe28a, LAMP]) mat(c).emissive.set(0xffb640).multiplyScalar(k * 0.9);
  glossMat(0xbfeaff).emissive.set(0xffb640).multiplyScalar(k * 0.9);
}
// Блестящий вариант тех же цветов: поезд сделан из «винила», как и животные
export const glossy = { env: null as THREE.Texture | null };
const glossMats = new Map<number, THREE.MeshStandardMaterial>();
function glossMat(color: number) {
  let m = glossMats.get(color);
  if (!m) glossMats.set(color, m = new THREE.MeshStandardMaterial({ color, roughness: 0.4, envMap: glossy.env, envMapIntensity: 0.22 }));
  return m;
}
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) geos.set(key, g = make());
  return g;
}
export const ballGeo = () => geo('ball', () => new THREE.SphereGeometry(1, 24, 16));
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
export function bake(g: THREE.Object3D, key: string, gloss = false) {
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
      }))), gloss ? glossMat((m as THREE.MeshLambertMaterial).color.getHex()) : m);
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
// ---------- Анимации ----------
interface Tween { t: number; dur: number; fn: (k: number) => void; done?: () => void }
let tweens: Tween[] = [];
export function tween(dur: number, fn: (k: number) => void, delay = 0, done?: () => void) {
  tweens.push({ t: -delay, dur, fn, done });
}
export const clearTweens = () => { tweens = []; };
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
