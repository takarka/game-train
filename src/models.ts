import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ballGeo, glossy, group } from './kit';
import { look } from './look';
import bin from './models/models.bin?url&inline';
import info from './models/models.json';

// Модели лепит scripts/build-models.mjs; файл встроен в код и доступен сразу.
export type PropId = keyof typeof info.props;
interface Part { v: number; n: number; at: number }
export interface EyeSpec { p: number[]; n: number[]; r: number }

const data = Uint8Array.from(atob(bin.slice(bin.indexOf(',') + 1)), c => c.charCodeAt(0));
const LINEAR = Array.from({ length: 256 }, (_, i) => Math.round(new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r * 65535));
const cache = new Map<Part, THREE.BufferGeometry>();

/** Распаковывает сетку при первом обращении. */
function geometry(p: Part) {
  let g = cache.get(p);
  if (g) return g;
  let at = p.at, prev = 0;
  const next = () => {
    let d = 0, shift = 0, b: number;
    do { b = data[at++]; d |= (b & 127) << shift; shift += 7; } while (b > 127);
    return prev += d & 1 ? -(d + 1) / 2 : d / 2;
  };
  const pos = new Float32Array(p.v * 3), col = new Uint16Array(p.v * 3), idx = new Uint16Array(p.n), k = info.range / 32767;
  for (let j = 0; j < 3; j++) for (let i = 0; i < p.v; i++) pos[i * 3 + j] = next() * k;
  for (let j = 0; j < 3; j++) for (let i = 0; i < p.v; i++) col[i * 3 + j] = LINEAR[next()];
  for (let i = 0; i < p.n; i++) idx[i] = next();
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  cache.set(p, g);
  return g;
}
export const propGeo = (id: PropId) => geometry(info.props[id]);

// Гладкий «виниловый» материал с мягкими отражениями
const skin = look(new THREE.MeshStandardMaterial({ color: 0xf7f6f6, vertexColors: true, roughness: 0.52, envMapIntensity: 0.22 }), { rim: 0.6 });
const gloss = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.08, envMapIntensity: 0.6 });
const eyeWhite = gloss(0xffffff), eyeDark = gloss(0x21130f), eyeIris = gloss(0x7a4526);
const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
/** Для подарков, Деда Мороза и леденцов: снег на них не ложится. */
export const toyMat = look(new THREE.MeshLambertMaterial({ vertexColors: true }), { rim: 0.4 });
/** Предметы пейзажа: их много, поэтому материал проще. */
export const propMat = look(new THREE.MeshLambertMaterial({ vertexColors: true }), { snow: true, rim: 0.4 });
/** Деревья и цветы: то же, но качаются на ветру. */
export const leafMat = look(new THREE.MeshLambertMaterial({ vertexColors: true }), { snow: true, rim: 0.5, sway: true });

/** Один раз до первой отрисовки: отражения для материалов. */
export function initModels(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  for (const m of [skin, eyeWhite, eyeDark, eyeIris]) m.envMap = env;
  glossy.env = env;
  pmrem.dispose();
}

export function addPart(parent: THREE.Object3D, p: Part) {
  const m = new THREE.Mesh(geometry(p), skin);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
export function addEye(parent: THREE.Object3D, e: EyeSpec) {
  const g = group(parent, e.p[0], e.p[1], e.p[2]), side = Math.sign(e.p[0]);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(e.n[0] * 0.6, e.n[1] * 0.5, 1).normalize());
  g.scale.setScalar(e.r);
  const dot = (m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const b = new THREE.Mesh(ballGeo(), m);
    b.position.set(x, y, z);
    b.scale.set(sx, sy, sz);
    g.add(b);
  };
  dot(eyeWhite, 0, 0, 0, 1, 1.18, 0.42);
  dot(eyeDark, -side * 0.08, 0, 0.14, 0.84, 1.0, 0.36);
  dot(eyeIris, -side * 0.08, -0.3, 0.29, 0.52, 0.5, 0.2);
  dot(eyeDark, -side * 0.08, -0.08, 0.36, 0.46, 0.52, 0.16);
  dot(shine, 0.2, 0.42, 0.42, 0.27, 0.3, 0.1);
  dot(shine, -0.34, -0.36, 0.4, 0.13, 0.14, 0.08);
  return g;
}
/** Моргание: раз в несколько секунд, у каждого в своё время. */
export function blink(eyes: THREE.Object3D[], time: number, seed: number) {
  const t = (time + seed * 1.37) % 3.6, k = t < 0.16 ? Math.abs(t / 0.08 - 1) : 1;
  for (const e of eyes) e.scale.y = e.scale.x * Math.max(0.08, k);
}
export { info };
