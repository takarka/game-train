import * as THREE from 'three';
import { isAnimal, portrait, type AnimalId } from './animals';
import { add, after, ballGeo, boxGeo, clearTweens, cylGeo, easeOutBack, tween, updateTweens } from './kit';
import { blink, initModels } from './models';
import { ROUTE_IDS, ROUTES, type RouteId } from './routes';
import { planTrip, Sky, TIMES, WEATHERS, type DayTime, type Weather } from './sky';
import { ICONS } from './icons';
import * as sound from './sound';
import { read, write } from './storage';
import { HAY_TOP, HIDE_Z, makeLoco, makeWagon, WAGON_GAP, type Car, type Wagon } from './train';
import { mirrorOff } from './nature';
import { LENGTH, SIGNAL_X, trackYaw, trackZ } from './track';
import { buildWorld, disposeWorld, updateWorld, type World } from './world';

const BASE_SPEED = 4.6, BRAKE = 3;
const PLATFORM_Y = 0.5;
const HINT_AFTER = 7;          // секунд без касаний до подсказки
const GUESS_PAUSE = 0.7;       // защита от случайного двойного нажатия

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
initModels(renderer);
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 400);
let world: World;

// ---------- Сохранение ----------
interface Save { route: RouteId; trips: Partial<Record<RouteId, number>>; album: AnimalId[] }
function load(): Save {
  const out: Save = { route: 'farm', trips: {}, album: [] };
  try {
    const s = JSON.parse(read('train.save') ?? 'null');
    if (Array.isArray(s?.album)) out.album = s.album.filter(isAnimal);
    if (typeof s?.trips === 'number') out.trips.farm = s.trips; // первая версия игры знала только ферму
    else for (const id of ROUTE_IDS) if (Number(s?.trips?.[id]) > 0) out.trips[id] = Number(s.trips[id]);
    if (ROUTE_IDS.includes(s?.route)) out.route = s.route;
  } catch { /* повреждённое сохранение: начинаем заново */ }
  return out;
}
const save = load();
const store = () => write('train.save', JSON.stringify(save));

// ---------- Состояние ----------
let phase: 'ready' | 'ride' | 'arrived' = 'ready';
let time = 0, s = 0, v = 0, lastTouch = 0, chugDist = 0, smokeIn = 0;
const loco = makeLoco();
scene.add(loco.root);
const sky = new Sky(scene, loco.root);
let wagons: Wagon[] = [];
let shownRoute: RouteId | null = null;
let passengers: THREE.Object3D[] = [];
const cars = (): Car[] => [loco, ...wagons];
const complete = (r: RouteId) => ROUTES[r].animals.every(a => save.album.includes(a));
const trainLen = () => 4 + (wagons.length - 1) * WAGON_GAP;
const allFound = () => wagons.every(w => w.state === 'found');

const shuffle = <T,>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

function newTrip() {
  clearTweens();
  loco.tilt.scale.setScalar(1);
  loco.tilt.position.y = 0;
  arrowOn = null;
  for (const w of wagons) scene.remove(w.root);
  for (const p of passengers) scene.remove(p);
  passengers = [];
  const route = ROUTES[save.route], trips = save.trips[save.route] ?? 0;
  if (shownRoute !== save.route) {
    if (world) disposeWorld(world);
    world = buildWorld(scene, save.route, sky.cloudMat);
    shownRoute = save.route;
    sound.setMusicKey(route.music);
  }
  // 3 → 4 → 5 вагонов; с четвёртой поездки по маршруту звери прячутся глубже
  const count = Math.min(route.animals.length, 3 + trips);
  const fresh = shuffle(route.animals.filter(a => !save.album.includes(a)));
  const known = shuffle(route.animals.filter(a => save.album.includes(a)));
  const ids = shuffle([...fresh, ...known].slice(0, count));
  wagons = ids.map((id, i) => makeWagon(i, id, trips < 3 ? 1 : 0.35, route.fill));
  for (const w of wagons) scene.add(w.root);
  world.santa.position.x = LENGTH + trainLen() / 2 - 0.4;
  // У каждой поездки своя погода и время суток
  sky.setRoute(route, save.route === 'north');
  [sky.weather, sky.time] = planTrip(save.route, trips, Object.values(save.trips).reduce((a, b) => a + b, 0));
  chosen = turned = false;
  sky.settle();
  drawSkies();
  s = trainLen() / 2;
  v = lag = slowV = 0;
  closeUp = 1;
  phase = 'ready';
  $('stars').innerHTML = wagons.map(() =>
    '<svg viewBox="0 0 24 24"><path d="m12 2.500 3 6.200 6.800.9-5 4.700 1.300 6.700L12 17.700 5.900 21l1.300-6.700-5-4.700 6.800-.9z"/></svg>').join('');
  fitCamera();
  placeTrain();
}

// ---------- Слабые устройства: снижаем чёткость, затем убираем отражение, часть травы и тени ----------
let tier = 0, maxRatio = 2, slowFrames = 0, frames = 0;
function adaptQuality(ms: number) {
  if (ms > 250) return; // вкладка была скрыта или строился новый маршрут
  frames++;
  if (ms > 30) slowFrames++;
  if (frames < 60) return;
  if (slowFrames > 35) {
    if (maxRatio > 1 && devicePixelRatio > 1) { maxRatio = Math.max(1, Math.min(devicePixelRatio, maxRatio) - 0.5); fitCamera(); }
    else if (tier++ === 0) mirrorOff();
    else if (tier === 2) sky.grass.thin();
    else sky.shadows = false;
  }
  frames = slowFrames = 0;
}

// ---------- Камера: весь поезд всегда в кадре ----------
const camOffset = new THREE.Vector3(), camTarget = new THREE.Vector3(), heroAt = new THREE.Vector3(), lookAt = new THREE.Vector3();
let closeUp = 1, lag = 0, slowV = 0; // 1 — паровоз крупно, 0 — весь поезд
const easeInOut = (k: number) => k * k * (3 - 2 * k);
let lookY = 2;
function fitCamera() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // На вертикальном экране смотрим вдоль поезда, иначе вагоны слишком мелкие
  const k = THREE.MathUtils.clamp((1.5 - camera.aspect) / 0.9, 0, 1);
  const az = THREE.MathUtils.lerp(0.5, 0.98, k), el = THREE.MathUtils.lerp(0.22, 0.46, k);
  camera.fov = THREE.MathUtils.lerp(35, 46, k);
  // Сдвигаем кадр вверх: поезд ниже середины, над ним видно небо
  camera.setViewOffset(w, h, 0, -h * THREE.MathUtils.lerp(0.11, 0.17, k), w, h);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const half = trainLen() / 2 + 2, p = new THREE.Vector3(), target = new THREE.Vector3(0, lookY = THREE.MathUtils.lerp(3.1, 2, k), 0);
  let lo = 8, hi = 140;
  for (let i = 0; i < 24; i++) {
    const d = (lo + hi) / 2;
    camera.position.copy(dir).multiplyScalar(d).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let ok = true;
    for (const x of [-half, half]) for (const y of [0, 4.4]) for (const z of [-1.2, 1.2]) {
      p.set(x, y, z).project(camera);
      if (Math.abs(p.x) > THREE.MathUtils.lerp(0.93, 0.86, k) || p.y > 0.72 || p.y < -0.86) ok = false;
    }
    if (ok) hi = d; else lo = d;
  }
  camOffset.copy(dir).multiplyScalar(hi);
  const fog = scene.fog as THREE.Fog;
  fog.near = hi + 30;
  fog.far = hi + 160;
}
addEventListener('resize', fitCamera);

function placeTrain() {
  for (const c of cars()) {
    const x = s - c.offset;
    c.root.position.set(x, 0, trackZ(x));
    c.root.rotation.y = trackYaw(x);
  }
  const mid = s - trainLen() / 2;
  camTarget.set(mid, lookY, trackZ(mid) * 0.8);
  // Камера как у живого оператора: крупный план вначале, отставание при разгоне, лёгкое дыхание
  const near = easeInOut(closeUp), k = 1 - near * 0.52;
  heroAt.copy(loco.root.position).setY(lookY);
  lookAt.copy(camTarget).lerp(heroAt, near);
  lookAt.x -= lag;
  lookAt.y += Math.sin(time * 0.6) * 0.05;
  camera.position.copy(camOffset).multiplyScalar(k);
  camera.position.x += Math.sin(time * 0.37) * 0.22 + near * 3;
  camera.position.y += Math.sin(time * 0.53) * 0.1 - near * 0.8;
  camera.position.add(lookAt);
  camera.lookAt(lookAt);
  camera.updateMatrixWorld();
}

// ---------- Частицы ----------
interface Bit { m: THREE.Mesh | THREE.Sprite; v: THREE.Vector3; life: number; max: number; g: number; size: number }
const bits: Bit[] = [];
/** Клуб пара: белый верх, голубая тень снизу, мягкий край. */
function steamTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const blob = (x: number, y: number, r: number, color: string) => {
    const f = g.createRadialGradient(x, y, r * 0.45, x, y, r);
    f.addColorStop(0, `rgba(${color},1)`); f.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
  };
  const lumps = [[44, 70, 34], [84, 72, 34], [64, 50, 38], [36, 54, 26], [92, 52, 27], [64, 84, 32]];
  for (const [x, y, r] of lumps) blob(x, y, r, '196,214,234');
  for (const [x, y, r] of lumps) blob(x - 3, y - 8, r * 0.82, '255,255,255');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const confettiGeo = boxGeo(1, 0.15, 0.6, 0.05), smokeMat = new THREE.SpriteMaterial({ map: steamTexture(), transparent: true, depthWrite: false });
const bitMats = [0xe2452f, 0xffc928, 0x4fb45a, 0x3b8fd9, 0xb57bee, 0xf0c64a].map(color => new THREE.MeshLambertMaterial({ color }));
function burst(at: THREE.Vector3, n: number, hay = false, power = 5) {
  bitMats[5].color.set(ROUTES[save.route].fill.color);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(confettiGeo, hay ? bitMats[5] : bitMats[i % 5]);
    m.position.copy(at);
    const a = Math.random() * Math.PI * 2, r = Math.random() * power * 0.6;
    spawn({ m, v: new THREE.Vector3(Math.cos(a) * r + v, power * (0.6 + Math.random() * 0.8), Math.sin(a) * r), life: 0, max: 1.8, g: 9, size: hay ? 0.28 : 0.32 });
  }
}
function spawn(b: Bit) { b.m.scale.setScalar(b.size); scene.add(b.m); bits.push(b); }
function puff() {
  const m = new THREE.Sprite(smokeMat.clone());
  m.material.color.copy(sky.cloudMat.color).multiplyScalar(1.38);
  m.material.rotation = Math.random() * 0.8 - 0.4;
  m.userData.spin = Math.random() - 0.5;
  m.raycast = () => {};
  loco.chimney.getWorldPosition(m.position);
  spawn({ m, v: new THREE.Vector3(v * 0.3, 1.9, -0.4), life: 0, max: 2.4, g: 0.35, size: 0.7 });
}
function updateBits(dt: number) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i];
    b.life += dt;
    if (b.life > b.max) { scene.remove(b.m); if (b.m instanceof THREE.Sprite) b.m.material.dispose(); bits.splice(i, 1); continue; }
    b.v.y -= b.g * dt;
    b.m.position.addScaledVector(b.v, dt);
    const k = b.life / b.max;
    if (b.m instanceof THREE.Sprite) {
      b.m.scale.setScalar(b.size + (1 - (1 - k) ** 2) * 2.4);
      b.m.material.opacity = Math.min(1, k * 8) * (1 - k) ** 0.8 * 0.95;
      b.m.material.rotation += b.m.userData.spin * dt;
    }
    else { b.m.rotation.x += dt * 9; b.m.rotation.z += dt * 7; b.m.scale.setScalar(b.size * Math.min(1, (1 - k) * 3)); }
  }
}

// ---------- Салют ----------
const sparkMats = [0xff5a5a, 0xffd23c, 0x5fe07a, 0x6ab8ff, 0xd08bff].map(color => new THREE.MeshBasicMaterial({ color, fog: false }));
function firework() {
  sound.firework();
  const at = new THREE.Vector3(camTarget.x + (Math.random() - 0.5) * 20, 10 + Math.random() * 3, -13), m = sparkMats[Math.floor(Math.random() * 5)];
  for (let i = 0; i < 34; i++) { // точки равномерно по шару
    const y = 1 - (i / 33) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4;
    const b = new THREE.Mesh(ballGeo(), m);
    b.position.copy(at);
    spawn({ m: b, v: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(4.5), life: 0, max: 1.5, g: 1.8, size: 0.17 });
  }
}

// ---------- Стрелка-подсказка ----------
const arrow = new THREE.Group();
const arrowMat = new THREE.MeshBasicMaterial({ color: 0xff5a36 });
add(arrow, cylGeo(0.55, 0.02, 0.8, 4), 0, [0, 0.4, 0]).material = arrowMat as never;
add(arrow, boxGeo(0.4, 0.8, 0.4), 0, [0, 1.1, 0]).material = arrowMat as never;
arrow.visible = false;
scene.add(arrow);
let arrowOn: Car | null = null;

// ---------- Действия ----------
function squash(c: Car, power = 1) {
  tween(0.55, k => {
    const q = Math.sin(k * Math.PI * 3) * (1 - k) * 0.16 * power;
    c.tilt.scale.set(1 + q, 1 - q, 1 + q);
    c.tilt.position.y = Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * 0.4 * power;
  });
}
function toot() {
  sound.whistle();
  squash(loco, 0.7);
  for (let i = 0; i < 4; i++) after(i * 0.12, puff);
}
function hop(o: THREE.Object3D, base: number, h = 1) {
  tween(0.5, k => { o.position.y = base + Math.sin(k * Math.PI) * h; });
}
function wiggle(w: Wagon) {
  tween(1, k => {
    if (w.state === 'found') return;
    w.animal.root.position.y = w.hideY + Math.sin(k * Math.PI) * 0.14;
    w.animal.head.rotation.z = Math.sin(k * Math.PI * 6) * 0.14 * (1 - k);
  });
}

let whoN = 0;
function tapWagon(w: Wagon) {
  if (w.state === 'hidden') {
    w.state = 'heard';
    w.heardAt = time;
    const d = sound.animalSound(w.animal.id);
    squash(w);
    wiggle(w);
    sound.say((['who1', 'who2', 'who3'] as const)[whoN++ % 3], d + 0.15);
  } else if (w.state === 'heard') {
    if (time - w.heardAt > GUESS_PAUSE) reveal(w);
  } else if (!w.busy) {
    sound.animalSound(w.animal.id);
    squash(w, 0.5);
    w.busy = true;
    tween(0.5, k => { w.animal.root.position.y = STAND + Math.sin(k * Math.PI) * 0.9; }, 0, () => { w.busy = false; });
  }
}
const STAND = HAY_TOP - 0.12;
function reveal(w: Wagon) {
  w.state = 'found';
  w.busy = true;
  const a = w.animal, from = a.root.position.y;
  a.body.visible = true;
  a.head.rotation.z = 0;
  if (a.hat) a.hat.visible = winterOn;
  sound.pop();
  squash(w, 1.2);
  burst(w.root.position.clone().setY(HAY_TOP), 26, true);
  tween(0.75, k => {
    a.root.position.y = THREE.MathUtils.lerp(from, STAND, Math.min(1, k * 2)) + Math.sin(k * Math.PI) * 1.4;
    a.root.position.z = HIDE_Z * (1 - k);
    a.root.rotation.y = k * Math.PI * 2;
    a.root.scale.setScalar(0.5 + 0.5 * easeOutBack(k));
  }, 0, () => { a.root.rotation.y = 0; w.busy = false; });
  after(0.35, () => {
    const d = sound.animalSound(a.id);
    sound.say(a.id, d + 0.1);
  });
  $('stars').children[wagons.filter(x => x.state === 'found').length - 1]?.classList.add('got');
  if (!save.album.includes(a.id)) { save.album.push(a.id); store(); }
  if (allFound()) after(3.4, () => {
    if (phase !== 'ride') return;
    sound.fanfare();
    sound.say('all', 0.9);
    toot();
    for (const x of wagons) burst(x.root.position.clone().setY(4), 10);
  });
}

function arrive() {
  phase = 'arrived';
  save.trips[save.route] = (save.trips[save.route] ?? 0) + 1;
  store();
  sound.whistle();
  wagons.forEach((w, i) => after(1 + i * 0.55, () => {
    const o = w.animal.root, from = new THREE.Vector3();
    o.getWorldPosition(from);
    scene.attach(o);
    passengers.push(o);
    sound.boing();
    tween(0.7, k => {
      o.position.set(from.x, THREE.MathUtils.lerp(from.y, PLATFORM_Y, k) + Math.sin(k * Math.PI) * 1.6, THREE.MathUtils.lerp(from.z, 3.9, k));
    });
  }));
  const t = 1.6 + wagons.length * 0.55;
  after(t, () => {
    sound.fanfare();
    sound.say(winterOn ? 'newyear' : 'finish', 1.1);
    if (winterOn || sky.time === 'night') for (let i = 0; i < 7; i++) after(i * 0.5, firework);
    for (let i = 0; i < 4; i++) after(i * 0.45, () => {
      for (const w of wagons) burst(w.root.position.clone().add(new THREE.Vector3(0, 2, 2)), 9, false, 8);
    });
    passengers.forEach((o, i) => { for (let j = 0; j < 5; j++) after(i * 0.08 + j * 0.62, () => hop(o, PLATFORM_Y, 0.8)); });
  });
  after(t + 4.2, () => { if (phase === 'arrived' && !albumOpen()) openAlbum(true); });
}

// ---------- Погода и время суток ----------
let winterOn = false;   // Новый год: гирлянды, колпаки, Дед Мороз
let chosen = false;     // ребёнок выбрал сам: больше не меняем до конца поездки
let turned = false;     // перемена в середине пути уже была
let skiesTimer = 0;
const SKY_TINT: Record<DayTime, string> = { day: '#b9e4fa', evening: '#ffcfa8', night: '#2b3a78' };
function drawSkies() {
  const w = $('weather');
  w.innerHTML = ICONS[sky.weather === 'sunny' ? sky.time : sky.weather];
  w.style.background = SKY_TINT[sky.time];
  const row = <T extends Weather | DayTime>(ids: readonly T[], now: T, line: (id: T) => sound.VoiceId, set: (id: T) => void) => {
    const div = document.createElement('div');
    div.append(...ids.map(id => {
      const b = document.createElement('button');
      b.className = 'sky' + (id === now ? ' active' : '');
      b.innerHTML = ICONS[id];
      b.style.background = SKY_TINT[id as DayTime] ?? SKY_TINT.day;
      b.setAttribute('aria-label', sound.lineOf(line(id)));
      b.setAttribute('aria-pressed', String(id === now));
      b.onclick = () => { sound.unlock(); set(id); };
      return b;
    }));
    return div;
  };
  $('skies').replaceChildren(
    row(WEATHERS, sky.weather, id => `w-${id}`, id => changeSky(id, sky.time)),
    row(TIMES, sky.time, id => `t-${id}`, id => changeSky(sky.weather, id)));
}
function changeSky(w: Weather, t: DayTime, byChild = true) {
  const rainbow = sky.weather === 'rain' && w === 'sunny' && t !== 'night';
  const line: sound.VoiceId = rainbow ? 'rainbow' : t !== sky.time ? `t-${t}` : `w-${w}`;
  if (byChild) { chosen = true; lastTouch = time; }
  sky.setWeather(w);
  sky.time = t;
  drawSkies();
  sound.pop();
  if (byChild || rainbow) sound.say(line, 0.2);
  if (!$('skies').hidden) showSkies(true, 4);
}
/** Панель сама закрывается, чтобы не мешать играть. */
function showSkies(on: boolean, sec = 6) {
  clearTimeout(skiesTimer);
  $('skies').hidden = !on;
  $('weather').setAttribute('aria-expanded', on ? 'true' : 'false');
  if (on) skiesTimer = window.setTimeout(() => showSkies(false), sec * 1000);
}
$('weather').onclick = () => { sound.unlock(); sound.pop(); showSkies(!!$('skies').hidden); };
/** В пути: дождь кончается радугой, иначе день переходит в вечер, вечер — в ночь, ночь — в утро. */
function turnSky() {
  if (turned || chosen || s < 215) return;
  turned = true;
  if (sky.weather === 'rain') changeSky('sunny', sky.time === 'night' ? 'day' : sky.time, false);
  else changeSky(sky.weather, TIMES[(TIMES.indexOf(sky.time) + 1) % 3], false);
}
function updateWinter() {
  const on = sky.winter > 0.4;
  world.decor.visible = on;
  for (const c of cars()) c.decor.visible = on;
  if (on === winterOn) return;
  winterOn = on;
  sound.setWinterMusic(on);
  for (const w of wagons) if (w.animal.hat) w.animal.hat.visible = on && w.state === 'found';
}

// ---------- Карта и альбом ----------
let picked: RouteId = save.route;     // маршрут, открытый в альбоме
let autoNext = 0;
const albumOpen = () => !$('album').hidden;

function drawAlbum(route: RouteId) {
  picked = route;
  $('album').style.setProperty('--route', ROUTES[route].color);
  $('tabs').replaceChildren(...ROUTE_IDS.map(id => {
    const b = document.createElement('button');
    b.className = 'tab' + (id === route ? ' active' : '') + (complete(id) ? ' done' : '');
    b.style.background = ROUTES[id].color;
    b.setAttribute('aria-label', sound.lineOf(`go-${id}`).split('!')[0]);
    b.setAttribute('aria-pressed', String(id === route));
    b.innerHTML = `<svg viewBox="0 0 48 48">${ROUTES[id].icon}</svg>`;
    b.onclick = () => { sound.unlock(); sound.pop(); drawAlbum(id); };
    return b;
  }));
  $('cards').replaceChildren(...ROUTES[route].animals.map(id => {
    const b = document.createElement('button'), img = new Image(), got = save.album.includes(id);
    img.src = portrait(renderer, id);
    img.alt = '';
    b.className = got ? 'card' : 'card locked';
    b.setAttribute('aria-label', got ? sound.lineOf(id) : (sound.getLang() === 'kk' ? 'Әлі табылған жоқ' : 'Ещё не найден'));
    b.append(img);
    b.onclick = () => {
      clearTimeout(autoNext);
      sound.unlock();
      b.classList.remove('bounce');
      void b.offsetWidth; // перезапуск анимации
      b.classList.add('bounce');
      const d = sound.animalSound(id); // ненайденный только подаёт голос
      if (got) sound.say(id, d + 0.1);
    };
    return b;
  }));
  clearTimeout(autoNext);
  fitCamera(); // портреты рисовались на этом же холсте
  renderer.render(scene, camera);
}
function openAlbum(finished = false) {
  drawAlbum(save.route);
  showSkies(false);
  $('album').hidden = false;
  if (!finished) return;
  if (!complete(save.route)) return sound.say('again', 0.4);
  // Маршрут собран: немного любуемся и предлагаем следующий
  const from = ROUTE_IDS.indexOf(save.route), order = ROUTE_IDS.map((_, i) => ROUTE_IDS[(from + 1 + i) % ROUTE_IDS.length]);
  const next = order.find(r => !complete(r)) ?? order[0];
  sound.say('route-done', 0.4);
  autoNext = window.setTimeout(() => { if (albumOpen()) { sound.pop(); drawAlbum(next); } }, 3500);
}
$('map').onclick = () => {
  sound.unlock();
  sound.pop();
  if (albumOpen()) closeAlbum(); else openAlbum(phase === 'arrived');
};
function closeAlbum() {
  clearTimeout(autoNext);
  $('album').hidden = true;
  lastTouch = time;
  if (phase === 'arrived') { newTrip(); start(); }
}
$('next').onclick = () => {
  sound.unlock();
  if (picked === save.route && phase !== 'arrived') {
    closeAlbum();
    if (phase === 'ready') start();
    return;
  }
  clearTimeout(autoNext);
  $('album').hidden = true;
  save.route = picked;
  store();
  newTrip();
  start();
};
function start() {
  phase = 'ride';
  lastTouch = time;
  toot();
  sound.say(`go-${save.route}`, 1.1);
}

const mute = $('mute');
const drawMute = () => mute.classList.toggle('muted', sound.isMuted());
mute.onclick = () => { sound.setMuted(!sound.isMuted()); drawMute(); };
drawMute();

const langBtn = $('lang');
const UI_TEXT = {
  ru: { title: 'Паровозик и зверята', game: 'Игра: паровозик везёт зверят', map: 'Карта и альбом', weather: 'Погода и время суток', mute: 'Звук', next: 'Поехали ещё', lang: 'Переключить язык на казахский' },
  kk: { title: 'Пойыз бен жануарлар', game: 'Ойын: пойыз жануарларды апара жатыр', map: 'Карта және альбом', weather: 'Ауа райы мен тәулік уақыты', mute: 'Дыбыс', next: 'Тағы барайық', lang: 'Тілді орыс тіліне ауыстыру' },
} as const;
function drawLang() {
  const l = sound.getLang(), t = UI_TEXT[l];
  document.documentElement.lang = l;
  document.title = t.title;
  langBtn.textContent = l === 'kk' ? 'KZ' : 'RU';
  $('game').setAttribute('aria-label', t.game);
  $('map').setAttribute('aria-label', t.map);
  $('weather').setAttribute('aria-label', t.weather);
  $('mute').setAttribute('aria-label', t.mute);
  $('next').setAttribute('aria-label', t.next);
  langBtn.setAttribute('aria-label', t.lang);
}
langBtn.onclick = () => {
  sound.unlock();
  sound.pop();
  sound.setLang(sound.getLang() === 'ru' ? 'kk' : 'ru');
  drawLang();
  drawSkies();
  if (albumOpen()) drawAlbum(save.route);
};
drawLang();

// ---------- Касания ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tmp = new THREE.Vector3();
type Tap = Car | THREE.Mesh | 'sun' | 'moon' | 'santa' | null;
function pick(px: number, py: number): Tap {
  ndc.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2);
  ray.setFromCamera(ndc, camera);
  if (phase === 'arrived' && winterOn && ray.intersectObject(world.santa).length) return 'santa';
  const list = cars();
  const hit = ray.intersectObjects(list.map(c => c.root), true)[0];
  for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) {
    const car = list.find(c => c.root === o);
    if (car) return car;
  }
  // Маленькие пальцы промахиваются: берём ближайший вагон рядом с касанием
  let best: Car | null = null, bestD = Math.max(48, Math.min(innerWidth, innerHeight) * 0.12);
  for (const c of list) {
    tmp.copy(c.root.position).setY(1.8).project(camera);
    const d = Math.hypot(((tmp.x + 1) / 2) * innerWidth - px, ((1 - tmp.y) / 2) * innerHeight - py);
    if (d < bestD) { bestD = d; best = c; }
  }
  if (best) return best;
  for (const [id, face] of [['sun', sky.sunFace], ['moon', sky.moonFace]] as const) {
    if (!face.visible) continue;
    tmp.copy(face.position).project(camera);
    if (Math.hypot(((tmp.x + 1) / 2) * innerWidth - px, ((1 - tmp.y) / 2) * innerHeight - py) < Math.max(44, innerHeight * 0.09)) return id;
  }
  const cloud = ray.intersectObjects(world.clouds, false)[0];
  return cloud ? (cloud.object as THREE.Mesh) : null;
}
canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  sound.unlock();
  if (phase === 'ready') return start();
  lastTouch = time;
  arrowOn = null;
  showSkies(false);
  const t = pick(e.clientX, e.clientY);
  if (!t) return;
  if (t === 'santa') {
    sound.say('santa', sound.hoho() + 0.1);
    burst(world.santa.position.clone().setY(3), 14);
  } else if (t === 'sun' || t === 'moon') {
    const face = t === 'sun' ? sky.sunFace : sky.moonFace;
    tween(0.7, k => { face.userData.poke = Math.sin(k * Math.PI * 3) * (1 - k) * 0.25; });
    after(0.35, () => changeSky(sky.weather, t === 'sun' ? 'night' : 'day'));
  } else
  if (t instanceof THREE.Mesh) {
    sound.boing();
    const base: number = t.userData.s ??= t.scale.x;
    tween(0.6, k => t.scale.setScalar(base * (1 + Math.sin(k * Math.PI * 2) * (1 - k) * 0.4)));
  } else if (t === loco) toot();
  else if (phase === 'ride') tapWagon(t as Wagon);
});
// iOS разрешает звук только после отпускания пальца
canvas.addEventListener('pointerup', () => sound.unlock());
canvas.addEventListener('contextmenu', e => e.preventDefault());

function hint() {
  const left = wagons.filter(w => w.state !== 'found');
  if (!left.length) return;
  const w = left.find(x => x.state === 'heard') ?? left[Math.floor(Math.random() * left.length)];
  arrowOn = w;
  const d = sound.animalSound(w.animal.id);
  squash(w, 0.6);
  wiggle(w);
  sound.say('hint', d + 0.1);
}

// ---------- Кадр ----------
function update(dt: number) {
  time += dt;
  if (phase === 'ride') {
    const done = allFound();
    // Без проигрыша: поезд ждёт у семафора, пока не найдут всех
    const stop = done ? LENGTH + trainLen() / 2 : SIGNAL_X + 0.5;
    const left = Math.max(0, stop - s);
    const cruise = done ? THREE.MathUtils.clamp(left / 7, BASE_SPEED, 20) : BASE_SPEED;
    const want = Math.min(cruise, Math.sqrt(2 * BRAKE * left));
    v = v < want ? Math.min(want, v + 2.5 * dt) : want;
    s = Math.min(stop, s + Math.max(v, left > 0 ? 0.05 : 0) * dt);
    if (left < 0.02) { v = 0; if (done) { s = stop; arrive(); } }
    chugDist += v * dt;
    if (chugDist > 2.3) { chugDist = 0; sound.chug(1); }
    if (time - lastTouch > HINT_AFTER) { lastTouch = time; hint(); }
  }
  smokeIn -= dt * (0.4 + v / 4);
  if (smokeIn < 0) { smokeIn = 0.45; puff(); }

  if (phase === 'ride') turnSky();
  if (phase !== 'ready') closeUp = Math.max(0, closeUp - dt / 2.6);
  slowV += (v - slowV) * Math.min(1, dt * 0.9);
  lag = (v - slowV) * 0.35;
  updateTweens(dt);
  placeTrain();
  sky.update(dt, time, camera, camTarget.x, camTarget.z);
  world.ridge.position.x = camTarget.x * 0.55; // далёкие горы почти не сдвигаются
  sound.setRain(sky.rain);
  updateWinter();
  for (const c of cars()) {
    for (const w of c.wheels) w.rotation.z -= (v * dt) / w.userData.r;
    c.tilt.rotation.z = Math.sin(time * 7 + c.offset) * 0.006 * Math.min(v, 5);
  }
  for (const w of wagons) {
    const a = w.animal;
    blink(a.eyes, time, w.index);
    if (w.state === 'found') {
      a.head.rotation.z = Math.sin(time * 4 + w.index) * 0.12;
      const breath = Math.sin(time * 2.6 + w.index * 1.3) * 0.018;
      a.body.scale.set(1 + breath, 1 - breath * 0.6, 1 + breath);
      if (!w.busy && phase === 'ride') a.root.position.y = STAND + Math.abs(Math.sin(time * 4 + w.index)) * 0.16;
    } else if (w.state === 'heard') a.head.rotation.y = Math.sin(time * 2.5) * 0.3;
  }
  const on = phase === 'ready' ? loco : arrowOn && (arrowOn as Wagon).state !== 'found' ? arrowOn : null;
  arrow.visible = !!on;
  if (on) {
    arrow.position.copy(on.root.position).setY((on === loco ? 3.6 : 2.7) + Math.abs(Math.sin(time * 4)) * 0.6);
    arrow.rotation.y = time * 2;
  }
  world.signal.red.visible = !allFound();
  world.signal.green.visible = allFound();
  blink(loco.eyes, time, 0.5);
  updateWorld(world, time, dt, sky.cloud);
  updateBits(dt);
}

let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  adaptQuality(now - last);
  last = now;
  if (!(albumOpen() && phase === 'ride')) update(dt); // открытая карта ставит поездку на паузу
  renderer.render(scene, camera);
});
newTrip();
if (import.meta.env.DEV) Object.assign(window, {
  __game: {
    state: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, phase, s, v, time, weather: sky.weather, day: sky.time, winterOn, wagons: wagons.map(w => ({ id: w.animal.id, state: w.state })), save }),
    sky: (w: Weather, t: DayTime) => { changeSky(w, t); sky.settle(); },
    skip: (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) update(1 / 30); },
    sunAt: () => { tmp.copy((sky.sunFace.visible ? sky.sunFace : sky.moonFace).position).project(camera); return [((tmp.x + 1) / 2) * innerWidth, ((1 - tmp.y) / 2) * innerHeight]; },
    at: (i: number) => { tmp.copy(cars()[i].root.position).setY(1.4).project(camera); return [((tmp.x + 1) / 2) * innerWidth, ((1 - tmp.y) / 2) * innerHeight]; },
  },
});
