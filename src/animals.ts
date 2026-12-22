import * as THREE from 'three';
import { add, bake, ball, boxGeo, cylGeo, eyes, group } from './kit';

export const ANIMALS = ['cow', 'pig', 'sheep', 'dog', 'rooster'] as const;
export type AnimalId = (typeof ANIMALS)[number];

export interface Animal {
  id: AnimalId;
  root: THREE.Group;   // ноги на y = 0, смотрит в +z
  head: THREE.Group;
  body: THREE.Group;   // пока животное прячется, тело выключено
  headTop: number;     // макушка: всё выше (уши, рога, гребень) торчит из сена
}

function legs(p: THREE.Object3D, color: number, hoof: number) {
  for (const x of [-0.34, 0.34]) for (const z of [-0.35, 0.3]) {
    add(p, cylGeo(0.15, 0.15, 0.5), color, [x, 0.3, z]);
    add(p, cylGeo(0.17, 0.18, 0.14), hoof, [x, 0.07, z]);
  }
}

const builders: Record<AnimalId, (h: THREE.Group, b: THREE.Group) => number> = {
  cow(h, b) {
    legs(b, 0xffffff, 0x4a3b36);
    ball(b, 0xffffff, [0, 0.85, -0.05], [0.62, 0.55, 0.75]);
    ball(b, 0x3b3331, [0.4, 1.0, 0.1], [0.27, 0.27, 0.3]);
    ball(b, 0x3b3331, [-0.42, 0.85, -0.3], [0.24, 0.3, 0.3]);
    ball(h, 0xffffff, [0, 0, 0], [0.56, 0.54, 0.5]);
    ball(h, 0x3b3331, [0.27, 0.17, 0.2], [0.27, 0.29, 0.3]);
    ball(h, 0xf7b3b0, [0, -0.25, 0.34], [0.42, 0.27, 0.26]);
    for (const s of [-1, 1]) {
      ball(h, 0x9b5a5a, [s * 0.16, -0.22, 0.58], [0.06, 0.08, 0.04]);
      add(h, cylGeo(0.03, 0.12, 0.42), 0xf3dfae, [s * 0.3, 0.62, 0], [1, 1, 1], [0, 0, -s * 0.25]);
      ball(h, s > 0 ? 0x3b3331 : 0xffffff, [s * 0.62, 0.38, 0], [0.27, 0.14, 0.1], [0, 0, s * 0.55]);
    }
    eyes(h, 0.13, 0.43, 0.22, 0.13);
    return 0.48;
  },
  pig(h, b) {
    legs(b, 0xf59bb0, 0xc96a80);
    ball(b, 0xf9aabd, [0, 0.82, -0.05], [0.66, 0.58, 0.74]);
    add(b, new THREE.TorusGeometry(0.12, 0.04, 8, 18), 0xf59bb0, [0, 1.0, -0.8]);
    ball(h, 0xf9aabd, [0, 0, 0], [0.58, 0.54, 0.5]);
    add(h, cylGeo(0.23, 0.25, 0.2), 0xf07f9a, [0, -0.1, 0.52], [1, 1, 1], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      ball(h, 0xa8405c, [s * 0.09, -0.1, 0.62], [0.045, 0.07, 0.03]);
      add(h, cylGeo(0.02, 0.24, 0.46), 0xf07f9a, [s * 0.34, 0.56, 0.02], [1, 1, 0.5], [0, 0, -s * 0.3]);
    }
    eyes(h, 0.17, 0.42, 0.24, 0.12);
    return 0.48;
  },
  sheep(h, b) {
    legs(b, 0x5a4a45, 0x3b302d);
    const wool = 0xfffaf0;
    ball(b, wool, [0, 0.9, -0.05], [0.62, 0.55, 0.7]);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, y = 1 - (i / 15) * 1.6, r = Math.sqrt(Math.max(0, 1 - y * y));
      ball(b, wool, [Math.cos(a) * r * 0.55, 0.92 + y * 0.45, -0.05 + Math.sin(a) * r * 0.62], 0.25);
    }
    ball(h, 0x6b5750, [0, -0.05, 0.05], [0.42, 0.5, 0.42]);
    for (const [x, y, z, r] of [[0, 0.55, 0.05, 0.27], [-0.27, 0.42, 0.05, 0.23], [0.27, 0.42, 0.05, 0.23], [0, 0.4, 0.27, 0.21], [0, 0.35, -0.22, 0.32]])
      ball(h, wool, [x, y, z], r);
    for (const s of [-1, 1]) {
      ball(h, 0x6b5750, [s * 0.52, 0.32, 0], [0.26, 0.13, 0.09], [0, 0, s * 0.5]);
      ball(h, 0x3b302d, [s * 0.06, -0.26, 0.45], [0.035, 0.03, 0.02]);
    }
    eyes(h, 0.05, 0.4, 0.18, 0.13);
    return 0.36;
  },
  dog(h, b) {
    legs(b, 0xd99a55, 0xfff1dc);
    ball(b, 0xd99a55, [0, 0.82, -0.05], [0.52, 0.5, 0.68]);
    ball(b, 0xfff1dc, [0, 0.75, 0.3], [0.36, 0.38, 0.36]);
    add(b, cylGeo(0.06, 0.1, 0.55), 0xd99a55, [0, 1.25, -0.72], [1, 1, 1], [-0.5, 0, 0]);
    add(b, cylGeo(0.4, 0.42, 0.12), 0x3b8fd9, [0, 1.12, 0.18]);
    ball(h, 0xd99a55, [0, 0, 0], [0.54, 0.5, 0.48]);
    ball(h, 0xfff1dc, [0, -0.17, 0.34], [0.3, 0.23, 0.26]);
    ball(h, 0x2b2422, [0, -0.06, 0.58], [0.11, 0.08, 0.07]);
    ball(h, 0xf0708a, [0, -0.36, 0.5], [0.09, 0.12, 0.04]);
    for (const s of [-1, 1]) { // ухо стоит, кончик висит
      ball(h, 0x8a5226, [s * 0.38, 0.5, 0], [0.17, 0.32, 0.1], [0, 0, -s * 0.3]);
      ball(h, 0x8a5226, [s * 0.56, 0.68, 0.06], [0.2, 0.13, 0.1], [0, 0, -s * 0.6]);
    }
    eyes(h, 0.14, 0.4, 0.21, 0.12);
    return 0.44;
  },
  rooster(h, b) {
    for (const x of [-0.18, 0.18]) {
      add(b, cylGeo(0.05, 0.05, 0.5), 0xf2a024, [x, 0.27, 0]);
      add(b, boxGeo(0.22, 0.07, 0.34, 0.03), 0xf2a024, [x, 0.04, 0.08]);
    }
    ball(b, 0xe8792b, [0, 0.8, -0.05], [0.48, 0.46, 0.58]);
    ball(b, 0xf6b73c, [0, 1.05, 0.12], [0.38, 0.42, 0.36]);
    for (const s of [-1, 1]) ball(b, 0xb8471f, [s * 0.46, 0.82, -0.08], [0.1, 0.27, 0.4]);
    [0x1f7a5c, 0x2a5fa8, 0x1f7a5c, 0x2a5fa8, 0x1f7a5c].forEach((c, i) =>
      ball(b, c, [(i - 2) * 0.17, 1.3 - Math.abs(i - 2) * 0.09, -0.62], [0.11, 0.48, 0.13], [-0.45, 0, -(i - 2) * 0.28]));
    ball(h, 0xf6b73c, [0, 0, 0], [0.4, 0.42, 0.38]);
    for (const [z, y, r] of [[0.22, 0.42, 0.15], [0, 0.52, 0.19], [-0.22, 0.44, 0.15]]) ball(h, 0xe0322b, [0, y, z], [0.13, r * 1.25, r]);
    ball(h, 0xe0322b, [0, 0.52, 0], [0.32, 0.2, 0.1]); // гребень виден и спереди
    add(h, cylGeo(0.005, 0.15, 0.34), 0xf2902a, [0, -0.02, 0.48], [1, 1, 1], [Math.PI / 2, 0, 0]);
    ball(h, 0xe0322b, [0, -0.27, 0.36], [0.1, 0.16, 0.08]);
    eyes(h, 0.12, 0.3, 0.19, 0.11);
    return 0.36;
  },
};

export function makeAnimal(id: AnimalId): Animal {
  const root = new THREE.Group();
  const body = group(root);
  const head = group(root, 0, 1.42, 0.38);
  const top = builders[id](head, body);
  bake(head, `${id}-head`);
  bake(body, `${id}-body`);
  return { id, root, head, body, headTop: head.position.y + top };
}

/** Портреты для альбома рисуются из тех же моделей. */
export function portraits(): Record<AnimalId, string> {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(256, 256, false);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  cam.position.set(1.4, 1.8, 4.9);
  cam.lookAt(0, 1.08, 0);
  const out = {} as Record<AnimalId, string>;
  for (const id of ANIMALS) {
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight(0xffffff, 0xd9c7a0, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(2, 4, 5);
    s.add(sun, makeAnimal(id).root);
    r.render(s, cam);
    out[id] = r.domElement.toDataURL();
  }
  r.dispose();
  r.forceContextLoss();
  return out;
}
