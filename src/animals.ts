import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ballGeo, group } from './kit';
import info from './models/animals.json';
import bin from './models/animals.bin?url&inline';

export const ANIMALS = ['cow', 'pig', 'sheep', 'dog', 'rooster'] as const;
export type AnimalId = (typeof ANIMALS)[number];

export interface Animal {
  id: AnimalId;
  root: THREE.Group;   // ноги на y = 0, смотрит в +z
  head: THREE.Group;
  body: THREE.Group;   // пока животное прячется, тело выключено
  eyes: THREE.Group[];
  headTop: number;     // макушка: всё выше (уши, рога, гребень) торчит из сена
}

// Модели лепит scripts/build-animals.mjs; файл встроен в код и доступен сразу.
const data = Uint8Array.from(atob(bin.slice(bin.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer;
interface Part { v: number; n: number; pos: number; nor: number; col: number; idx: number }
const cache = new Map<Part, THREE.BufferGeometry>();
function geometry(p: Part) {
  let g = cache.get(p);
  if (g) return g;
  g = new THREE.BufferGeometry();
  // Цвета хранятся в sRGB, а освещение считается в линейном пространстве
  const src = new Uint8Array(data, p.col, p.v * 4), lin = new Uint16Array(p.v * 4);
  for (let i = 0; i < src.length; i++) lin[i] = i % 4 === 3 ? 65535 : LINEAR[src[i]];
  g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(data, p.pos, p.v * 4), 4, true));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, p.nor, p.v * 4), 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(lin, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(data, p.idx, p.n), 1));
  cache.set(p, g);
  return g;
}
const LINEAR = Array.from({ length: 256 }, (_, i) => Math.round(new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r * 65535));

// Гладкий «виниловый» материал с мягкими отражениями
const skin = new THREE.MeshStandardMaterial({ color: 0xf7f6f6, vertexColors: true, roughness: 0.4, envMapIntensity: 0.22 });
const gloss = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.08, envMapIntensity: 0.6 });
const eyeWhite = gloss(0xffffff), eyeDark = gloss(0x21130f), eyeIris = gloss(0x7a4526);
const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });

/** Один раз до первой отрисовки: отражения для материалов. */
export function initAnimals(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  for (const m of [skin, eyeWhite, eyeDark, eyeIris]) m.envMap = env;
  pmrem.dispose();
}

function part(parent: THREE.Object3D, p: Part) {
  const m = new THREE.Mesh(geometry(p), skin);
  m.scale.setScalar(info.range);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
}
function eye(parent: THREE.Object3D, e: { p: number[]; n: number[]; r: number }) {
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

const SIZE = 1.2; // рост относительно вагона

export function makeAnimal(id: AnimalId): Animal {
  const a = info.animals[id], root = new THREE.Group(), figure = group(root), body = group(figure);
  figure.scale.setScalar(SIZE);
  const head = group(figure, info.head[0], info.head[1], info.head[2]);
  part(body, a.body);
  part(head, a.head);
  part(head, a.face);
  return { id, root, head, body, eyes: a.eyes.map(e => eye(head, e)), headTop: (head.position.y + a.top) * SIZE };
}

/** Моргание: закрытие раз в несколько секунд, у каждого в своё время. */
export function blink(a: Animal, time: number, seed: number) {
  const t = (time + seed * 1.37) % 3.6, k = t < 0.16 ? Math.abs(t / 0.08 - 1) : 1;
  for (const e of a.eyes) e.scale.y = e.scale.x * Math.max(0.08, k);
}

/** Портреты для альбома рисуются из тех же моделей. */
export function portraits(renderer: THREE.WebGLRenderer, size = 320): Record<AnimalId, string> {
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.setClearColor(0, 0);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  cam.position.set(1.5, 1.7, 4.9);
  cam.lookAt(0, 1.02, 0);
  const out = {} as Record<AnimalId, string>;
  for (const id of ANIMALS) {
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight(0xffffff, 0xe8d5b0, 2));
    const sun = new THREE.DirectionalLight(0xfff2d0, 1.8);
    sun.position.set(2, 4, 5);
    const { root } = makeAnimal(id);
    root.scale.setScalar(1 / SIZE);
    s.add(sun, root);
    renderer.render(s, cam);
    out[id] = renderer.domElement.toDataURL();
  }
  return out;
}
