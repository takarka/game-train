import * as THREE from 'three';
import { add, bake, ball, ballGeo, boxGeo, bulbs, cylGeo, dryMat, group, LAMP, plainBoxGeo, mat } from './kit';
import { leafMat, propGeo, propMat, toyMat, type PropId } from './models';
import { ROUTES, type RouteId } from './routes';
import { look } from './look';
import { disposeWater, farTree, farTreeMat, mist, ridges, water } from './nature';
import { LENGTH, RIVER, SIGNAL_X, trackYaw, trackZ } from './track';

const X0 = -80, X1 = LENGTH + 90;

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Item { x: number; y?: number; z: number; s?: number | [number, number, number]; ry?: number; c?: number }
function instances(root: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, items: Item[], shadow = true) {
  // Делим по участкам, чтобы видеокарта рисовала только видимые
  const chunks = new Map<number, Item[]>();
  for (const it of items) {
    const k = Math.floor(it.x / 40);
    if (!chunks.has(k)) chunks.set(k, []);
    chunks.get(k)!.push(it);
  }
  const d = new THREE.Object3D(), c = new THREE.Color();
  for (const list of chunks.values()) {
    const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((it, i) => {
      d.position.set(it.x, it.y ?? 0, it.z);
      d.rotation.set(0, it.ry ?? 0, 0);
      if (Array.isArray(it.s)) d.scale.set(...it.s); else d.scale.setScalar(it.s ?? 1);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      im.setColorAt(i, c.set(it.c ?? 0xffffff));
    });
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    root.add(im);
  }
}
function prop(root: THREE.Object3D, id: PropId, x: number, z: number, s = 1, ry = 0, m0: THREE.Material = propMat) {
  const m = new THREE.Mesh(propGeo(id), m0);
  m.position.set(x, 0, z);
  m.scale.setScalar(s);
  m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true;
  root.add(m);
  return m;
}

const SWAYS = /^(tree|fir|palm|flower|fern|bush)/;
const groundMat = look(new THREE.MeshLambertMaterial(), { snow: true, ground: 0.5 });
const hillMat = look(new THREE.MeshLambertMaterial(), { snow: true, ground: 0.45 });

function station(root: THREE.Object3D, x: number, roof: number, key: string) {
  const g = group(root, x);
  add(g, boxGeo(28, 0.5, 4, 0.15), 0xe9d3ab, [0, 0.25, 4.1]);
  add(g, boxGeo(28, 0.52, 0.3), 0xffffff, [0, 0.26, 2.2]);
  add(g, boxGeo(28, 0.5, 5, 0.15), 0xe9d3ab, [0, 0.25, -4.7]);
  add(g, boxGeo(8, 3.4, 3, 0.3), 0xfff3d6, [0, 2.2, -5.5]);
  add(g, boxGeo(9.2, 0.7, 4.4, 0.34), roof, [0, 4.1, -5.5]);
  add(g, boxGeo(6.2, 0.8, 3, 0.38), roof, [0, 4.6, -5.5]);
  add(g, cylGeo(0.85, 0.85, 0.2, 32), roof, [0, 3.0, -4.0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  add(g, cylGeo(0.7, 0.7, 0.24, 32), 0xffffff, [0, 3.0, -3.97], [1, 1, 1], [Math.PI / 2, 0, 0]);
  add(g, boxGeo(0.09, 0.46, 0.05, 0.02), 0x333333, [0, 3.18, -3.82]);
  add(g, boxGeo(0.36, 0.09, 0.05, 0.02), 0x333333, [0.14, 3.0, -3.82]);
  add(g, boxGeo(1.3, 1.7, 0.12, 0.05), 0x9a6a42, [0, 1.3, -3.97]);
  for (const s of [-1, 1]) {
    add(g, boxGeo(1.6, 1.6, 0.12, 0.05), 0xffffff, [s * 2.4, 2.1, -3.98]);
    add(g, boxGeo(1.3, 1.3, 0.14, 0.05), 0x9adcf5, [s * 2.4, 2.1, -3.96]);
    for (let i = 0; i < 7; i++) // флажки
      add(g, cylGeo(0.28, 0.01, 0.5, 4), [0xe2452f, 0xffc928, 0x4fb45a][i % 3], [s * (5 + i * 1.3), 4 - Math.sin((i / 6) * Math.PI) * 0.7, -4], [1, 1, 0.2]);
    for (const px of [4.6, 13.3]) {
      add(g, cylGeo(0.12, 0.12, 4), 0xffffff, [s * px, 2.2, -4]);
      ball(g, LAMP, [s * px, 4.3, -4], 0.3);
    }
    add(g, boxGeo(2.4, 0.16, 0.7, 0.07), 0xc98d5e, [s * 8.5, 1.0, -4.6]); // скамейки
    add(g, boxGeo(2.4, 0.6, 0.14, 0.06), 0xc98d5e, [s * 8.5, 1.5, -4.95]);
    for (const dx of [-0.9, 0.9]) add(g, boxGeo(0.14, 0.5, 0.5, 0.05), 0x2f3b55, [s * 8.5 + dx, 0.75, -4.6]);
  }
  bake(g, key);
}

function bridge(root: THREE.Object3D, key: string) {
  const g = group(root, RIVER, 0, trackZ(RIVER));
  g.rotation.y = trackYaw(RIVER);
  const RED = 0xec4531;
  add(g, boxGeo(20, 0.14, 4.6, 0.05), 0xc98d5e, [0, 0.05, 0]);
  for (const s of [-1, 1]) for (const z of [-2.2, 2.2]) {
    add(g, boxGeo(0.8, 1.1, 0.8, 0.2), 0xb9c3ce, [s * 9.8, 0.5, z]);
    ball(g, LAMP, [s * 9.8, 1.25, z], 0.34);
  }
  add(g, boxGeo(19, 0.18, 0.18, 0.07), RED, [0, 0.75, 2.2]); // спереди низко, чтобы не закрывать вагоны
  for (let i = 0; i <= 12; i++) add(g, boxGeo(0.14, 0.75, 0.14, 0.05), RED, [-9 + i * 1.5, 0.4, 2.2]);
  for (let i = 0; i < 16; i++) { // сзади арка
    const a = (x: number) => 0.8 + 3.4 * (1 - (x / 9.4) ** 2), x0 = -9.4 + i * 1.175, x1 = x0 + 1.175, dy = a(x1) - a(x0);
    add(g, boxGeo(1, 0.34, 0.34, 0.12), RED, [(x0 + x1) / 2, (a(x0) + a(x1)) / 2, -2.2], [Math.hypot(1.175, dy) + 0.1, 1, 1], [0, 0, Math.atan2(dy, 1.175)]);
    if (i) add(g, boxGeo(0.12, 1, 0.12, 0.04), 0xffffff, [x0, a(x0) / 2, -2.2], [1, a(x0), 1]);
  }
  bake(g, key);
}

type Landmark = (root: THREE.Object3D, x: number, w: World) => void;
const barn: Landmark = (root, x) => {
  const b = group(root, x, 0, -17);
  add(b, boxGeo(7, 4.4, 5, 0.2), 0xe04c33, [0, 2.2, 0]);
  add(b, cylGeo(3.1, 3.1, 7.6, 6), 0x8a4b32, [0, 4.4, 0], [0.6, 1, 1], [0, 0, Math.PI / 2]);
  add(b, boxGeo(2.6, 3, 0.14, 0.06), 0xffffff, [0, 1.5, 2.52]);
  add(b, boxGeo(2.1, 2.6, 0.16, 0.06), 0xb03a24, [0, 1.35, 2.56]);
  for (const s of [-1, 1]) add(b, boxGeo(0.2, 3.1, 0.1, 0.04), 0xffffff, [0, 1.35, 2.66], [1, 1, 1], [0, 0, s * 0.68]);
  add(b, cylGeo(1.3, 1.3, 7), 0xe6ebf0, [5.6, 3.5, 0]);
  for (const y of [2, 4, 6]) add(b, cylGeo(1.36, 1.36, 0.16), 0xb9c3ce, [5.6, y, 0]);
  ball(b, 0x5f9fd0, [5.6, 7, 0], [1.4, 1, 1.4]);
  bake(b, 'barn');
};
const mill: Landmark = (root, x, w) => {
  const m = group(root, x, 0, -18);
  add(m, cylGeo(1.2, 1.9, 6.5), 0xfff3d6, [0, 3.25, 0]);
  add(m, cylGeo(0.1, 1.6, 1.7), 0x3b8fd9, [0, 7.2, 0]);
  add(m, boxGeo(1, 1.7, 0.3), 0x9a6a42, [0, 0.85, 1.75]);
  add(m, boxGeo(0.8, 0.8, 0.3), 0x9adcf5, [0, 3.6, 1.45]);
  bake(m, 'mill');
  const fan = group(m, 0, 6, 1.6);
  for (let k = 0; k < 4; k++) {
    const blade = group(fan);
    blade.rotation.z = (k * Math.PI) / 2;
    add(blade, boxGeo(0.8, 3.4, 0.12, 0.05), k % 2 ? 0xffc928 : 0xe2452f, [0.2, 2, 0]);
  }
  ball(fan, 0x8a4b32, [0, 0, 0.1], 0.35);
  w.spin.push(fan);
};
const cabin: Landmark = (root, x) => {
  const g = group(root, x, 0, -14.5);
  for (let i = 0; i < 7; i++) for (const z of [-2, 2]) add(g, cylGeo(0.27, 0.27, 6.4, 12), i % 2 ? 0xa8713f : 0xb98048, [0, 0.27 + i * 0.5, z], [1, 1, 1], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) {
    add(g, boxGeo(0.4, 3.6, 4), 0xa8713f, [s * 2.7, 1.8, 0]);
    add(g, boxGeo(7.4, 0.35, 3.6, 0.15), 0x2f8f5a, [0, 4.35, s * 1.35], [1, 1, 1], [s * 0.72, 0, 0]);
  }
  add(g, boxGeo(1.3, 2.3, 0.3), 0x6e4023, [0.2, 1.15, 2.3]);
  ball(g, 0xffc62e, [0.6, 1.15, 2.5], 0.1);
  for (const dx of [-1.8, 2]) { add(g, boxGeo(1.2, 1.1, 0.3), 0xffffff, [dx, 2, 2.3]); add(g, boxGeo(0.95, 0.85, 0.34), 0xffe28a, [dx, 2, 2.3]); }
  add(g, boxGeo(0.9, 2.4, 0.9, 0.12), 0x9aa7b5, [-1.8, 5, -0.8]);
  bake(g, 'cabin');
};
const giants: Landmark = (root, x) => { prop(root, 'mushroom', x, -13, 5.5); prop(root, 'mushroom', x + 4, -11, 3, 1); prop(root, 'mushroom', x - 3.6, -11.5, 2.4, 2); };
const hut: Landmark = (root, x) => {
  const g = group(root, x, 0, -14);
  add(g, cylGeo(2.2, 2.2, 2.8), 0xe8c07a, [0, 1.4, 0]);
  for (const y of [0.6, 1.6, 2.6]) add(g, cylGeo(2.26, 2.26, 0.16), 0xb98048, [0, y, 0]);
  add(g, cylGeo(0.15, 3.3, 2.6), 0xd9a441, [0, 4, 0]);
  add(g, cylGeo(0.1, 2, 1.7), 0xe8bb5a, [0, 5, 0]);
  add(g, boxGeo(1.2, 2, 0.4, 0.15), 0x6e4023, [0, 1, 2.1]);
  bake(g, 'hut');
};
const pyramid: Landmark = (root, x) => {
  const g = group(root, x, 0, -19);
  for (let i = 0; i < 5; i++) add(g, boxGeo(12 - i * 2.2, 1.5, 9 - i * 1.6, 0.2), i % 2 ? 0xd9c08a : 0xc9ad74, [0, 0.75 + i * 1.45, 0]);
  for (let i = 0; i < 9; i++) add(g, boxGeo(2, 0.82, 0.7, 0.08), 0xe9d6a6, [0, 0.4 + i * 0.75, 4.9 - i * 0.44]);
  add(g, boxGeo(2.4, 1.8, 1.6, 0.15), 0xc9ad74, [0, 8, 0]);
  add(g, boxGeo(1, 1.2, 0.3), 0x4c9f52, [0, 7.8, 0.75]);
  bake(g, 'pyramid');
};
const igloos: Landmark = (root, x) => { prop(root, 'igloo', x, -13, 1.3, 0.2); prop(root, 'igloo', x + 6.5, -16, 1, -0.3); prop(root, 'snowman', x - 4.5, -11, 1.3, 0.3); };
const bigFir: Landmark = (root, x) => {
  prop(root, 'firSnow', x, -13, 2.3);
  const g = group(root, x, 0, -13);
  for (let i = 0; i < 26; i++) { // гирлянда по спирали
    const y = 1.8 + i * 0.235, r = 2.55 * (1 - (y - 1) / 8.2), a = i * 0.9;
    ball(g, [0xe2452f, 0xffc62e, 0x3b93e0, 0xb57bee][i % 4], [Math.cos(a) * r, y, Math.sin(a) * r], 0.2);
  }
  add(g, cylGeo(0.7, 0.7, 0.25, 5), 0xffc62e, [0, 9, 0], [1, 1, 1], [Math.PI / 2, 0.3, 0]);
  bake(g, 'garland');
};
const lighthouse: Landmark = (root, x, w) => {
  const g = group(root, x, 0, -17);
  ball(g, 0x9aa7b5, [0, 0, 0], [4, 1.3, 3]);
  for (let i = 0; i < 5; i++) add(g, cylGeo(1.55 - i * 0.17, 1.72 - i * 0.17, 1.7), i % 2 ? 0xffffff : 0xe8402f, [0, 1.8 + i * 1.7, 0]);
  add(g, cylGeo(1.25, 1.25, 0.25), 0x2f3b55, [0, 9.6, 0]);
  add(g, cylGeo(0.7, 0.7, 1.2), 0xffe98a, [0, 10.3, 0]);
  add(g, cylGeo(0.1, 1.05, 0.9), 0xe8402f, [0, 11.3, 0]);
  bake(g, 'lighthouse');
  const beam = group(g, 0, 10.3, 0);
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(cylGeo(0.4, 1.3, 7), beamMat);
    m.rotation.z = (s * Math.PI) / 2;
    m.position.x = s * 4;
    beam.add(m);
  }
  w.turn.push(beam);
};
const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.35, depthWrite: false });
const castles: Landmark = (root, x) => { prop(root, 'castle', x, -11.5, 2.2, 0.2); prop(root, 'umbrella', x + 6, -10.5, 1.4); prop(root, 'umbrella', x - 5.5, -11, 1.3, 1); };
const LANDMARKS: Record<RouteId, [number, Landmark][]> = {
  farm: [[70, barn], [150, mill], [290, barn], [355, mill]],
  forest: [[75, cabin], [150, giants], [285, cabin], [352, giants]],
  jungle: [[72, hut], [80, hut], [150, pyramid], [285, hut], [350, pyramid]],
  north: [[72, igloos], [150, bigFir], [285, igloos], [352, bigFir]],
  sea: [[72, castles], [150, lighthouse], [285, castles], [352, lighthouse]],
};

export interface World {
  root: THREE.Group;
  clouds: THREE.Object3D[]; signal: { red: THREE.Mesh; green: THREE.Mesh };
  spin: THREE.Object3D[]; turn: THREE.Object3D[]; bob: THREE.Object3D[];
  extra: THREE.Object3D[]; // тучи пасмурной погоды
  water: THREE.Mesh[]; mist: THREE.Sprite[]; ridge: THREE.Group;
  decor: THREE.Group; santa: THREE.Object3D; // новогоднее, видно только зимой
}

export function disposeWorld(w: World) {
  w.root.removeFromParent();
  for (const m of w.water) disposeWater(m);
  for (const m of w.ridge.children) (m as THREE.Mesh).geometry.dispose();
  w.root.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
}

export function buildWorld(scene: THREE.Scene, id: RouteId, cloudMat: THREE.Material): World {
  const R = ROUTES[id], root = group(scene);
  const w: World = { root, clouds: [], signal: null!, spin: [], turn: [], bob: [], extra: [], water: [], mist: [], ridge: group(root), decor: group(root), santa: null! };

  const r = rng(7), between = (a: number, b: number) => a + r() * (b - a), any = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const cx = (X0 + X1) / 2, len = X1 - X0;
  const flat = (width: number, depth: number, color: number, x: number, y: number, z: number, m0: THREE.Material = mat(color)) => {
    const m = new THREE.Mesh(planeGeo, m0);
    m.scale.set(width, depth, 1);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.receiveShadow = true;
    root.add(m);
  };
  groundMat.color.set(R.ground);
  flat(len + 500, 600, R.ground, cx, 0, 0, groundMat);
  const sea = id === 'sea';
  if (sea) {
    w.water.push(water('sea', R.water, len + 500, 280, cx, 0.04, -160.5));
  }
  // Река и мост
  w.water.push(water('river', R.water, 15, sea ? 100 : 160, RIVER, 0.03, sea ? 29.5 : 20));
  root.add(...w.water);
  for (let i = 0; i < 7; i++) w.mist.push(mist(root, RIVER + between(-6, 6), 10 - i * 9, between(15, 22), between(2.6, 4)));
  if (!sea) {
    ridges(w.ridge, X0, X1, R.peaks, R.peakH);
    for (let x = X0; x < X1; x += 24) w.mist.push(mist(root, x + between(-6, 6), between(-44, -38), between(30, 44), between(4, 6)));
  }
  bridge(root, `bridge`);

  // Рельсы и шпалы
  const ties: Item[] = [], rails: Item[] = [], bed: Item[] = [];
  for (let x = X0; x < X1; x += 1) {
    const z = trackZ(x), ry = trackYaw(x);
    ties.push({ x, y: 0.13, z, ry });
    if (Math.abs(x - RIVER) > 10) bed.push({ x, y: 0.05, z, ry });
    for (const s of [-0.82, 0.82]) rails.push({ x: x + Math.sin(ry) * s, y: 0.21, z: z + Math.cos(ry) * s, ry });
  }
  instances(root, plainBoxGeo(1.2, 0.08, 3), mat(R.bed), bed, false);
  instances(root, plainBoxGeo(0.4, 0.12, 2.3), dryMat(0x9a6a42), ties, false);
  instances(root, plainBoxGeo(1.08, 0.1, 0.12), dryMat(0x8b97a3), rails, false);

  // Пейзаж
  const nearStation = (x: number) => Math.abs(x) < 19 || Math.abs(x - LENGTH) < 19;
  const inRiver = (x: number, pad = 9.5) => Math.abs(x - RIVER) < pad;
  const nearLandmark = (x: number) => LANDMARKS[id].some(([lx]) => Math.abs(lx - x) < 8);
  const byProp = new Map<PropId, Item[]>();
  const put = (p: PropId, it: Item) => { if (!byProp.has(p)) byProp.set(p, []); byProp.get(p)!.push(it); };

  const hills: Item[] = [];
  for (let x = X0 - 60; x < X1 + 60; x += sea ? 55 : 16)
    hills.push({ x: x + between(-6, 6), y: -4, z: between(-75, -48) - (sea ? 25 : 0), s: [between(16, 28), between(8, 12.5) * (sea ? 1.05 : 1), 15], c: any(R.hills) });
  instances(root, ballGeo(), hillMat, hills, false);
  // Лес на холмах: сразу видно, какие они большие
  const wood: Item[] = [], fir = R.trees[0].startsWith('fir');
  for (const h of hills) {
    const [a, b, c] = h.s as [number, number, number];
    for (let i = 0; i < (sea ? 5 : 11); i++) {
      const u = between(-0.8, 0.8), q = between(0.05, 0.75), top = 1 - u * u - q * q;
      if (top < 0.12) continue;
      const size = between(0.8, 1.5);
      wood.push({ x: h.x + u * a, y: h.y! + Math.sqrt(top) * b - 0.3, z: h.z + q * c, s: [size, size * between(0.95, 1.25), size], c: any(R.woods) });
    }
  }
  instances(root, fir ? farTree.fir : farTree.round, farTreeMat, wood, false);

  for (let x = X0; x < X1; x += R.treeStep) {
    const z = between(...R.treeZ), px = x + between(-1, 1);
    if ((nearStation(px) && z > -14) || inRiver(px) || (nearLandmark(px) && z > -24)) continue;
    put(any(R.trees), { x: px, z, s: between(0.85, 1.5), ry: between(0, 6.3) });
  }
  for (const k of R.small) for (let i = 0; i < k.count; i++) {
    const x = between(X0, X1), front = r() < 0.65;
    if (nearStation(x) || inRiver(x)) continue;
    // Цветы растут семейками
    if (k.id === 'flower') for (let j = 0; j < 2; j++) put(k.id, { x: x + between(-1.1, 1.1), z: trackZ(x) + (front ? between(3.6, 13) : -between(3.4, 7)), s: (k.size ?? 1) * between(0.55, 0.95), ry: between(0, 6.3), c: any(k.tints!) });
    put(k.id, { x, z: trackZ(x) + (front ? between(3.3, 14) : -between(3, 7)), s: (k.size ?? 1) * between(0.7, 1.25), ry: between(0, 6.3), c: k.tints && any(k.tints) });
  }
  for (let x = 24; x < LENGTH - 24; x += between(4, 9)) {
    if (inRiver(x) || Math.abs(x - SIGNAL_X) < 4) continue;
    const p = any(R.low), tall = p === 'umbrella' || p === 'snowman' || p === 'castle';
    put(p, { x, z: trackZ(x) - between(tall ? 6.5 : 4.8, 9), s: between(0.8, 1.2), ry: between(-0.5, 0.5) });
  }
  const NO_SHADOW: PropId[] = ['flower', 'starfish', 'shell', 'fern'];
  for (const [p, items] of byProp) instances(root, propGeo(p), SWAYS.test(p) ? leafMat : propMat, items, !NO_SHADOW.includes(p));

  if (id === 'farm') {
    const posts: Item[] = [], bars: Item[] = [];
    for (let x = 30; x < LENGTH - 45; x += 2) {
      if (Math.floor(x / 40) % 2 || inRiver(x, 12)) continue;
      posts.push({ x, y: 0.5, z: -9.6 });
      for (const y of [0.4, 0.8]) bars.push({ x: x + 1, y, z: -9.6 });
    }
    instances(root, plainBoxGeo(0.2, 1.1, 0.2), mat(0xffffff), posts);
    instances(root, plainBoxGeo(2, 0.14, 0.08), mat(0xffffff), bars);
  }
  if (sea) for (let x = -20; x < LENGTH + 40; x += 34) {
    const b = prop(root, 'boat', x + between(-8, 8), between(-42, -27), between(1.3, 1.9), between(-0.4, 0.4));
    w.bob.push(b);
  }
  for (const [x, make] of LANDMARKS[id]) make(root, x, w);
  station(root, 0, R.roofs[0], `stationA-${id}`);
  station(root, LENGTH, R.roofs[1], `stationB-${id}`);

  // Семафор: зелёный загорится, когда все найдены
  const sg = group(root, SIGNAL_X, 0, -2.6);
  add(sg, cylGeo(0.12, 0.16, 4.6), 0xf4f4f4, [0, 2.3, 0]);
  add(sg, boxGeo(0.95, 2, 0.6, 0.2), 0x2f3b4c, [0, 5, 0]);
  const lamp = (y: number, color: number) => {
    const m = new THREE.Mesh(ballGeo(), new THREE.MeshBasicMaterial({ color }));
    m.position.set(0, y, 0.25);
    m.scale.setScalar(0.34);
    sg.add(m);
    return m;
  };
  w.signal = { red: lamp(5.45, 0xff3b30), green: lamp(4.55, 0x37e05a) };

  for (let x = X0; x < X1 + 40; x += 17) {
    const c = prop(root, 'cloud', x, between(-32, -24), between(0.8, 1.15));
    c.position.y = between(9.5, 13);
    c.material = cloudMat;
    c.castShadow = c.receiveShadow = false;
    w.clouds.push(c);
    const d = prop(root, 'cloud', x + 8, between(-36, -27), 1, 0, cloudMat);
    d.position.y = between(10, 12.5);
    d.userData.size = between(1.3, 1.7);
    d.castShadow = d.receiveShadow = false;
    w.extra.push(d);
  }
  decorate(w, R.trees.includes('firSnow'));
  return w;
}
const planeGeo = new THREE.PlaneGeometry(1, 1);

const GIFTS = [0xff5a5a, 0x4aa8ff, 0x59cf6a, 0xc58bff, 0xff9f43];
/** Новый год: гирлянды на станциях, ёлки, подарки, леденцы и Дед Мороз. */
function decorate(w: World, north: boolean) {
  const g = w.decor, gifts: Item[] = [], canes: Item[] = [], trees: Item[] = [], men: Item[] = [];
  const pile = (x: number, y: number, z: number) => {
    for (let i = 0; i < 5; i++) gifts.push({ x: x + Math.cos(i * 1.9) * (0.9 + (i % 2) * 0.5), y, z: z + 0.6 + Math.sin(i * 1.9) * 0.7, s: 0.55 + (i % 3) * 0.2, ry: i, c: GIFTS[i] });
  };
  for (const [x, side] of [[0, -1], [LENGTH, -1]] as const) {
    trees.push({ x: x + side * 11, y: 0.5, z: -6.2, s: 1.15 });
    pile(x + side * 9.4, 0.5, -4.4);
    for (const k of [-1, 1]) canes.push({ x: x + k * 13.3, y: 0.5, z: 5.5, s: 1.25, ry: k > 0 ? Math.PI : 0 });
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 22; i++) pts.push([-4.6 + i * 0.418, 3.82 - Math.abs(Math.sin((i / 22) * Math.PI * 4)) * 0.28, -3.24]);
    for (const k of [-1, 1]) for (let i = 1; i < 16; i++) pts.push([k * (4.6 + i * 0.544), 4.15 - Math.sin((i / 16) * Math.PI) * 0.95, -3.85]);
    bulbs(group(g, x), 'station', pts, 0.13);
  }
  // Вдоль дороги
  for (let x = 34, i = 0; x < LENGTH - 30; x += 17, i++) {
    if (Math.abs(x - RIVER) < 13 || Math.abs(x - SIGNAL_X) < 5) continue;
    const z = trackZ(x);
    if (i % 2) { trees.push({ x, z: z - 7.5, s: 1.2, ry: i }); pile(x + 2, 0, z - 6); }
    else {
      for (const k of [-1, 1]) canes.push({ x: x + k * 1.1, z: z - 4.6, s: 1.15, ry: k > 0 ? Math.PI : 0 });
      if (!north) men.push({ x: x + 6, z: z - 6.5, s: 1.15, ry: 0.3 });
    }
  }
  instances(g, propGeo('gift'), toyMat, gifts);
  instances(g, propGeo('candy'), toyMat, canes);
  instances(g, propGeo('xmas'), toyMat, trees);
  if (men.length) instances(g, propGeo('snowman'), toyMat, men);
  w.santa = prop(g, 'santa', LENGTH, 4.4, 1.15, 0.45, toyMat);
  w.santa.position.y = 0.5;
}

export function updateWorld(w: World, time: number, dt: number, cloud: number) {
  for (const d of w.extra) { d.visible = cloud > 0.02; d.scale.setScalar(d.userData.size * cloud); }
  for (const [i, m] of w.mist.entries()) m.position.x = m.userData.x + Math.sin(time * 0.13 + i * 1.9) * 3;
  for (const m of w.spin) m.rotation.z -= dt * 0.8;
  for (const m of w.turn) m.rotation.y += dt * 0.9;
  w.bob.forEach((b, i) => { b.position.y = Math.sin(time * 1.4 + i) * 0.18; b.rotation.z = Math.sin(time * 1.1 + i * 2) * 0.06; });
  if (w.decor.visible) {
    w.santa.rotation.z = Math.sin(time * 2.4) * 0.06;
    w.santa.position.y = 0.5 + Math.abs(Math.sin(time * 2.4)) * 0.1;
  }
}
