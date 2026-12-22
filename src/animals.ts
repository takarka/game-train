import * as THREE from 'three';
import { group } from './kit';
import { addEye, addPart, info, propGeo, toyMat } from './models';

export type AnimalId = keyof typeof info.animals;
export const isAnimal = (id: unknown): id is AnimalId => typeof id === 'string' && Object.hasOwn(info.animals, id);

export interface Animal {
  id: AnimalId;
  root: THREE.Group;   // ноги на y = 0, смотрит в +z
  head: THREE.Group;
  body: THREE.Group;   // пока животное прячется, тело выключено
  eyes: THREE.Group[];
  hat?: THREE.Object3D; // колпак Деда Мороза; у некоторых уже есть своя шапка
  headTop: number;     // макушка: всё выше (уши, рога, гребень) торчит из вагона
}
const OWN_HAT: AnimalId[] = ['penguin', 'seagull', 'whale'];
const SIZE = 1.2; // рост относительно вагона

export function makeAnimal(id: AnimalId): Animal {
  const a = info.animals[id], root = new THREE.Group(), figure = group(root), body = group(figure);
  figure.scale.setScalar(SIZE);
  const head = group(figure, info.head[0], info.head[1], info.head[2]);
  addPart(body, a.body);
  addPart(head, a.head);
  addPart(head, a.face);
  let hat: THREE.Mesh | undefined;
  if (!OWN_HAT.includes(id)) {
    hat = new THREE.Mesh(propGeo('santahat'), toyMat);
    hat.position.set(0, a.top - 0.07, 0);
    hat.scale.setScalar(1.25);
    hat.rotation.set(-0.08, 0, -0.1);
    hat.castShadow = true;
    hat.visible = false;
    head.add(hat);
  }
  return { id, root, head, body, hat, eyes: a.eyes.map(e => addEye(head, e)), headTop: (head.position.y + a.top) * SIZE };
}

/** Портрет для альбома рисуется из той же модели на основном холсте; размер холста вернёт вызывающий. */
const pics = new Map<AnimalId, string>();
export function portrait(renderer: THREE.WebGLRenderer, id: AnimalId) {
  let url = pics.get(id);
  if (url) return url;
  renderer.setPixelRatio(1);
  renderer.setSize(320, 320, false);
  renderer.setClearColor(0, 0);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  cam.position.set(1.6, 1.85, 5.5);
  cam.lookAt(0, 1.16, 0);
  const s = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff2d0, 1.8), { root } = makeAnimal(id);
  sun.position.set(2, 4, 5);
  root.scale.setScalar(1 / SIZE);
  s.add(new THREE.HemisphereLight(0xffffff, 0xe8d5b0, 2), sun, root);
  renderer.render(s, cam);
  pics.set(id, url = renderer.domElement.toDataURL());
  return url;
}
