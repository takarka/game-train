import * as THREE from 'three';
import { add, bake, ball, ballGeo, boxGeo, cylGeo, group, lowBallGeo, mat, plainBoxGeo, tinyBallGeo } from './kit';

export const LENGTH = 420;   // путь от станции А (x = 0) до станции Б
const X0 = -80, X1 = LENGTH + 90;

/** Плавные изгибы дороги; у станций путь прямой. */
export function trackZ(x: number) {
  const k = THREE.MathUtils.smoothstep(x, 25, 70) * (1 - THREE.MathUtils.smoothstep(x, LENGTH - 85, LENGTH - 35));
  return Math.sin(x * 0.045) * 4 * k;
}
export const trackYaw = (x: number) => -Math.atan2(trackZ(x + 0.2) - trackZ(x - 0.2), 0.4);

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Item = { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry?: number; c?: number };
function instances(scene: THREE.Scene, geo: THREE.BufferGeometry, color: number, items: Item[], shadow = true) {
  // Делим по участкам, чтобы видеокарта рисовала только видимые
  const chunks = new Map<number, Item[]>();
  for (const it of items) {
    const k = Math.floor(it.x / 60);
    if (!chunks.has(k)) chunks.set(k, []);
    chunks.get(k)!.push(it);
  }
  const d = new THREE.Object3D(), c = new THREE.Color();
  for (const list of chunks.values()) {
    const im = new THREE.InstancedMesh(geo, mat(color), list.length);
    list.forEach((it, i) => {
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, it.ry ?? 0, 0);
      d.scale.set(it.sx, it.sy, it.sz);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      if (it.c !== undefined) im.setColorAt(i, c.set(it.c));
    });
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    scene.add(im);
  }
}

function station(scene: THREE.Scene, x: number, color: number) {
  const g = group(scene, x);
  add(g, boxGeo(28, 0.5, 4), 0xe9d3ab, [0, 0.25, 4.1]);
  add(g, boxGeo(28, 0.52, 0.3), 0xffffff, [0, 0.26, 2.2]);
  add(g, boxGeo(28, 0.5, 5), 0xe9d3ab, [0, 0.25, -4.700]);
  add(g, boxGeo(8, 3.4, 3), 0xfff3d6, [0, 2.2, -5.5]);
  add(g, boxGeo(9, 0.5, 4.2), color, [0, 4.1, -5.5]);
  add(g, boxGeo(6, 0.5, 2.6), color, [0, 4.6, -5.5]);
  add(g, cylGeo(0.75, 0.75, 0.2, 32), 0xffffff, [0, 3.2, -3.95], [1, 1, 1], [Math.PI / 2, 0, 0]);
  add(g, boxGeo(0.09, 0.5, 0.05, 0.02), 0x333333, [0, 3.4, -3.82]);
  add(g, boxGeo(0.38, 0.09, 0.05, 0.02), 0x333333, [0.15, 3.2, -3.82]);
  for (const s of [-1, 1]) {
    add(g, boxGeo(1.3, 1.3, 0.1), 0x9adcf5, [s * 2.4, 2.4, -3.97]);
    for (let i = 0; i < 7; i++) // флажки
      add(g, cylGeo(0.28, 0.01, 0.5, 4), [0xe2452f, 0xffc928, 0x4fb45a][i % 3], [s * (5 + i * 1.3), 4 - Math.sin((i / 6) * Math.PI) * 0.7, -4], [1, 1, 0.2]);
    for (const px of [4.5, 13.3]) add(g, cylGeo(0.1, 0.1, 4), 0xffffff, [s * px, 2.2, -4]);
  }
  bake(g, `station${x}`);
}

export interface World {
  clouds: THREE.Group[]; signal: { red: THREE.Mesh; green: THREE.Mesh }; mills: THREE.Object3D[];
  sun: THREE.DirectionalLight;
}

export function buildWorld(scene: THREE.Scene, stationB: number, signalX: number): World {
  const SKY = 0xa9e2fa;
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 60, 190);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb6d98a, 2.0));
  const sun = new THREE.DirectionalLight(0xfff2d0, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 20, bottom: -20, near: 1, far: 80 });
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  const r = rng(7), between = (a: number, b: number) => a + r() * (b - a);
  const cx = (X0 + X1) / 2, len = X1 - X0;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(len + 500, 600), mat(0x86cf5a));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, 0, 0);
  ground.receiveShadow = true;
  scene.add(ground);

  // Рельсы и шпалы
  const ties: Item[] = [], rails: Item[] = [], bed: Item[] = [];
  for (let x = X0; x < X1; x += 1) {
    const z = trackZ(x), ry = trackYaw(x);
    ties.push({ x, y: 0.09, z, sx: 1, sy: 1, sz: 1, ry });
    bed.push({ x, y: 0.02, z, sx: 1, sy: 1, sz: 1, ry });
    for (const s of [-0.78, 0.78]) rails.push({ x: x + Math.sin(ry) * s, y: 0.17, z: z + Math.cos(ry) * s, sx: 1, sy: 1, sz: 1, ry });
  }
  instances(scene, plainBoxGeo(1.2, 0.08, 3), 0xd9c39a, bed, false);
  instances(scene, plainBoxGeo(0.4, 0.12, 2.3), 0x9a6a42, ties, false);
  instances(scene, plainBoxGeo(1.08, 0.1, 0.12), 0x8b97a3, rails, false);

  // Холмы, деревья, кусты, цветы, стога
  const hills: Item[] = [], trunks: Item[] = [], crowns: Item[] = [], bushes: Item[] = [], flowers: Item[] = [], stems: Item[] = [], hay: Item[] = [], fence: Item[] = [], bars: Item[] = [];
  const nearStation = (x: number) => Math.abs(x) < 19 || Math.abs(x - stationB) < 19;
  for (let x = X0 - 60; x < X1 + 60; x += 16)
    hills.push({ x: x + between(-6, 6), y: -4, z: between(-75, -48), sx: between(16, 28), sy: between(9, 17), sz: 15, c: [0x74c04c, 0x8fd365, 0x66b446][Math.floor(r() * 3)] });
  for (let x = X0; x < X1; x += 3.2) {
    const z = between(-34, -10), s = between(0.8, 1.5);
    if (nearStation(x) && z > -14) continue;
    trunks.push({ x, y: 0.9 * s, z, sx: s, sy: s, sz: s });
    const c = [0x4aa546, 0x5cb850, 0x3f9650, 0xf08fb0][Math.floor(r() * 3.35)];
    crowns.push({ x, y: 2.7 * s, z, sx: 1.4 * s, sy: 1.5 * s, sz: 1.4 * s, c });
    crowns.push({ x: x + 0.8 * s, y: 2.1 * s, z: z + 0.3, sx: 0.9 * s, sy: 0.9 * s, sz: 0.9 * s, c });
  }
  for (let i = 0; i < 520; i++) {
    const x = between(X0, X1), side = r() < 0.6 ? 1 : -1;
    if (nearStation(x)) continue;
    const z = trackZ(x) + side * between(3.2, side > 0 ? 13 : 7);
    flowers.push({ x, y: 0.42, z, sx: 0.2, sy: 0.14, sz: 0.2, c: [0xff6f91, 0xffd23f, 0xffffff, 0xb57bee, 0xff8a3d][Math.floor(r() * 5)] });
    stems.push({ x, y: 0.2, z, sx: 1, sy: 1, sz: 1 });
  }
  for (let i = 0; i < 60; i++) {
    const x = between(X0, X1);
    if (!nearStation(x)) bushes.push({ x, y: 0.3, z: trackZ(x) - between(4.5, 9), sx: between(0.6, 1.1), sy: 0.6, sz: 0.7, c: r() < 0.5 ? 0x57b04a : 0x6cc257 });
  }
  for (let x = 40; x < LENGTH - 40; x += between(22, 40)) hay.push({ x, y: 0.8, z: -between(9, 14), sx: 1, sy: 1, sz: 1, ry: between(0, 3) });
  for (let x = 30; x < LENGTH - 45; x += 2) {
    if (Math.floor(x / 40) % 2) continue;
    fence.push({ x, y: 0.5, z: -8.2, sx: 1, sy: 1, sz: 1 });
    for (const y of [0.4, 0.8]) bars.push({ x: x + 1, y, z: -8.2, sx: 1, sy: 1, sz: 1 });
  }
  instances(scene, ballGeo(), 0xfffffe, hills, false);
  instances(scene, cylGeo(0.2, 0.28, 1.8, 10), 0x94633c, trunks);
  instances(scene, lowBallGeo(), 0xfffffe, crowns);
  instances(scene, lowBallGeo(), 0xfffffe, bushes);
  instances(scene, tinyBallGeo(), 0xfffffe, flowers, false);
  instances(scene, cylGeo(0.03, 0.03, 0.4, 5), 0x4f9e3c, stems, false);
  instances(scene, boxGeo(1.8, 1.6, 1.5, 0.3), 0xf0c64a, hay);
  instances(scene, plainBoxGeo(0.2, 1.1, 0.2), 0xffffff, fence);
  instances(scene, plainBoxGeo(2, 0.14, 0.08), 0xffffff, bars);

  // Амбары, мельницы, пруды
  const mills: THREE.Object3D[] = [];
  [70, 150, 235, 310, 370].forEach((x, i) => {
    if (i % 2 === 0) {
      const b = group(scene, x, 0, -17);
      add(b, boxGeo(7, 4.4, 5), 0xd9482f, [0, 2.2, 0]);
      add(b, cylGeo(3.1, 3.1, 7.4, 6), 0x8a4b32, [0, 4.4, 0], [0.6, 1, 1], [0, 0, Math.PI / 2]);
      add(b, boxGeo(2.4, 2.8, 0.1), 0xffffff, [0, 1.4, 2.52]);
      add(b, boxGeo(2, 2.5, 0.1), 0xa8341f, [0, 1.3, 2.58]);
      ball(b, 0xfff3d6, [0, 4.2, 2.4], [0.6, 0.6, 0.2]);
      add(b, cylGeo(1.3, 1.3, 7), 0xdfe5ea, [5.4, 3.5, 0]);
      ball(b, 0x5f9fd0, [5.4, 7, 0], [1.35, 0.9, 1.35]);
      bake(b, 'barn');
    } else {
      const m = group(scene, x, 0, -18);
      add(m, cylGeo(1.2, 1.9, 6.5), 0xfff3d6, [0, 3.25, 0]);
      add(m, cylGeo(0.1, 1.5, 1.6), 0x3b8fd9, [0, 7.2, 0]);
      const fan = group(m, 0, 6, 1.6);
      for (let k = 0; k < 4; k++) {
        const blade = group(fan);
        blade.rotation.z = (k * Math.PI) / 2;
        add(blade, boxGeo(0.8, 3.4, 0.1), k % 2 ? 0xffc928 : 0xe2452f, [0.2, 2, 0]);
      }
      ball(fan, 0x8a4b32, [0, 0, 0.1], 0.35);
      bake(m, 'mill');
      mills.push(fan);
      add(scene, cylGeo(1, 1, 0.06, 40), 0x6cc5ec, [x + 18, 0.03, -13], [6, 1, 2.8]).castShadow = false;
    }
  });

  station(scene, 0, 0xe2452f);
  station(scene, stationB, 0x3b8fd9);

  // Семафор: зелёный загорится, когда все найдены
  const sg = group(scene, signalX, 0, -2.6);
  add(sg, cylGeo(0.12, 0.16, 4.6), 0xf4f4f4, [0, 2.3, 0]);
  add(sg, boxGeo(0.95, 2, 0.6, 0.2), 0x2f3b4c, [0, 5, 0]);
  const lamp = (y: number, color: number) => {
    const m = new THREE.Mesh(ballGeo(), new THREE.MeshBasicMaterial({ color }));
    m.position.set(0, y, 0.25);
    m.scale.setScalar(0.34);
    sg.add(m);
    return m;
  };
  const signal = { red: lamp(5.45, 0xff3b30), green: lamp(4.55, 0x37e05a) };

  const clouds: THREE.Group[] = [];
  for (let x = X0; x < X1 + 40; x += 17) {
    const c = group(scene, x, between(8.5, 12), between(-30, -22));
    for (const [dx, dy, s] of [[0, 0, 1.6], [-1.7, -0.3, 1.1], [1.7, -0.3, 1.2], [0.6, 0.7, 1.1]]) {
      const m = ball(c, 0xffffff, [dx, dy, 0], [s * 1.2, s * 0.85, s]);
      m.castShadow = m.receiveShadow = false;
    }
    bake(c, 'cloud');
    c.children.forEach(m => { m.receiveShadow = false; });
    clouds.push(c);
  }
  return { clouds, signal, mills, sun };
}
