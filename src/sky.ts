import * as THREE from 'three';
import { blinkBulbs, lightWindows } from './kit';
import { U, NOISE, uNoise } from './look';
import { fogFar, fogNear, Grass, Life, mistMat, ridgeMats } from './nature';
import { addEye, blink, propGeo } from './models';
import type { Route } from './routes';

export const WEATHERS = ['sunny', 'cloudy', 'rain', 'snow'] as const;
export const TIMES = ['day', 'evening', 'night'] as const;
export type Weather = (typeof WEATHERS)[number];
export type DayTime = (typeof TIMES)[number];

/** Светильники и цвета для дня, вечера и ночи; промежутки плавно смешиваются. */
const MOODS = [
  { top: 0x4fb4ee, low: 0, hemi: 0xffffff, hemiI: 2.0, sun: 0xfff2d0, sunI: 2.2, cloud: 0xffffff, grey: 0xb9c6d0 },
  { top: 0x7a86d6, low: 0xffbe8c, hemi: 0xf3dcf5, hemiI: 1.75, sun: 0xffc79a, sunI: 1.9, cloud: 0xffc9b0, grey: 0xb59aa4 },
  { top: 0x15204e, low: 0x4c62ad, hemi: 0x9db0f0, hemiI: 1.25, sun: 0xb9caff, sunI: 0.9, cloud: 0x7484b8, grey: 0x3c4870 },
];
const A = new THREE.Color(), B = new THREE.Color();
const mixMood = (out: THREE.Color, k: 'top' | 'low' | 'hemi' | 'sun' | 'cloud' | 'grey', t: number, day?: number) => {
  const i = Math.min(1, Math.floor(t)), c = (n: number) => (n === 0 && day !== undefined ? day : MOODS[n][k]);
  return out.set(c(i)).lerp(A.set(c(i + 1)), t - i);
};
const mixNum = (k: 'hemiI' | 'sunI', t: number) => { const i = Math.min(1, Math.floor(t)); return THREE.MathUtils.lerp(MOODS[i][k], MOODS[i + 1][k], t - i); };

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return new THREE.CanvasTexture(c);
}
const dotTex = canvasTex(32, 32, g => { g.fillStyle = '#fff'; g.arc(16, 16, 14, 0, 7); g.fill(); });
const glowTex = canvasTex(128, 128, g => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
});
const rayTex = canvasTex(256, 256, g => {
  g.translate(128, 128);
  for (let i = 0; i < 14; i++) {
    const w = 0.05 + (i % 3) * 0.035, r = 92 + (i * 37) % 34, f = g.createRadialGradient(0, 0, 20, 0, 0, r);
    f.addColorStop(0, 'rgba(255,255,255,.5)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, i * 0.4488 - w, i * 0.4488 + w); g.fill();
  }
});
const dropTex = canvasTex(32, 64, g => {
  const r = g.createLinearGradient(0, 0, 0, 64);
  r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,1)');
  g.strokeStyle = r; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(16, 4); g.lineTo(16, 58); g.stroke();
});

function points(n: number, place: (i: number) => [number, number, number], m: THREE.PointsMaterialParameters) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set(place(i), i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({ transparent: true, depthWrite: false, opacity: 0, ...m }));
  o.frustumCulled = false;
  return o;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Sky {
  weather: Weather = 'sunny';
  time: DayTime = 'day';
  /** 0..1, плавно догоняют выбранное */
  cloud = 0; rain = 0; snow = 0; winter = 0; clock = 0; // clock: 0 день, 1 вечер, 2 ночь
  readonly sunFace = new THREE.Group();
  readonly moonFace = new THREE.Group();
  readonly cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private route!: Route;
  private alwaysWinter = false;
  private rainbowLeft = 0;
  private rainbowK = 0;
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private lantern = new THREE.PointLight(0xffc27a, 0, 22, 1.2);
  private eyes: THREE.Group[] = [];
  private glow: { sun: THREE.Sprite; moon: THREE.Sprite };
  private stars = points(700, () => {
    const a = rnd(0, Math.PI * 2), h = rnd(0.02, 0.75), r = Math.sqrt(1 - h * h) * 185;
    return [Math.cos(a) * r, h * 185, Math.sin(a) * r];
  }, { size: 2.1, map: dotTex, fog: false, color: 0xfff6d8 });
  private drops = points(1300, () => [rnd(-32, 32), rnd(0, 24), rnd(-24, 8)], { size: 1.3, map: dropTex, color: 0xd9f1ff });
  private flakes = points(800, () => [rnd(-35, 35), rnd(0, 24), rnd(-30, 7)], { size: 0.24, map: dotTex, color: 0xffffff });
  private flies = points(70, () => [rnd(-24, 24), rnd(0.6, 4), rnd(-12, 9)], { size: 0.5, map: glowTex, color: 0xf6ff7a, blending: THREE.AdditiveBlending });
  private rainbow = new THREE.Group();
  private aurora = new THREE.Group();
  private beam: THREE.Mesh;
  private rays: THREE.Sprite;
  readonly grass = new Grass();
  private life: Life;
  private fresh = true;
  private ray = new THREE.Vector3();

  constructor(private scene: THREE.Scene, loco: THREE.Object3D) {
    scene.fog = new THREE.Fog(0xffffff, 60, 190);
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(2048, 2048);
    Object.assign(s.shadow.camera, { left: -24, right: 24, top: 20, bottom: -20, near: 1, far: 80 });
    s.shadow.normalBias = 0.05;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false,
      uniforms: { uNoise, top: U.top, low: U.low, uTime: U.time, wisp: { value: 1 }, wispColor: { value: new THREE.Color() }, glow: U.sunColor, sun: U.sunDir },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Градиент, тёплый ореол у солнца и перистые облака на большой высоте
      fragmentShader: `uniform vec3 top, low, wispColor, glow, sun; uniform float uTime, wisp; varying vec3 d; ${NOISE}
        void main() {
          vec3 n = normalize(d); float y = max(n.y, 0.0);
          vec3 c = mix(low, top, smoothstep(0.0, 0.34, y));
          c = mix(c, low * 1.06, exp(-y * 16.0) * 0.6);
          c += glow * pow(max(dot(n, sun), 0.0), 9.0) * 0.1;
          vec2 p = n.xz / (y + 0.16) * vec2(1.1, 2.6) + vec2(uTime * 0.012, 0.0);
          p.x += p.y * 0.5;
          float f = vnoise(p) * 0.55 + vnoise(p * 2.3 + 4.0) * 0.3 + vnoise(p * 5.1) * 0.15;
          c = mix(c, wispColor, smoothstep(0.5, 0.78, f) * smoothstep(0.02, 0.16, y) * wisp);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;

    // Солнце и луна — персонажи: на них можно нажать
    const face = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const disc = (g: THREE.Group, id: 'sun' | 'moon', color: number, size: number) => {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(size);
      halo.position.z = -1;
      halo.raycast = () => {};
      g.add(halo, new THREE.Mesh(propGeo(id), face));
      scene.add(g);
      return halo;
    };
    this.glow = { sun: disc(this.sunFace, 'sun', 0xffe08a, 8), moon: disc(this.moonFace, 'moon', 0x9fb4ff, 7) };
    // Лучи медленно вращаются за солнцем
    this.rays = new THREE.Sprite(new THREE.SpriteMaterial({ map: rayTex, color: 0xffe9a8, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.rays.scale.setScalar(17);
    this.rays.position.z = -1.2;
    this.rays.raycast = () => {};
    this.sunFace.add(this.rays);
    this.life = new Life(scene);
    scene.add(this.grass.mesh);
    this.eyes = [-1, 1].map(k => addEye(this.sunFace, { p: [k * 0.34, 0.14, 0.52], n: [0, 0, 1], r: 0.2 }));
    for (const e of this.eyes) e.traverse(o => { // глаза солнца не тонут в дымке
      if (o instanceof THREE.Mesh) o.material = new THREE.MeshBasicMaterial({ color: (o.material as THREE.MeshStandardMaterial).color, fog: false });
    });

    [0xff6b6b, 0xffa94d, 0xffe066, 0x69db7c, 0x4dabf7, 0xb197fc].forEach((color, i) =>
      this.rainbow.add(new THREE.Mesh(new THREE.TorusGeometry(30 - i * 1.3, 0.68, 8, 56, Math.PI), new THREE.MeshBasicMaterial({ color, transparent: true, fog: false, depthWrite: false }))));
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(190, 26, 60, 1), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { t: { value: 0 }, k: { value: 0 }, c: { value: new THREE.Color([0x3dffa8, 0x4fd0ff, 0xb77bff][i]) } },
        vertexShader: `uniform float t; varying vec2 u; void main() { u = uv; vec3 p = position; p.y += sin(p.x * 0.05 + t * 0.5 + ${i}.0) * 5.0; p.z += sin(p.x * 0.08 + t * 0.4) * 6.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
        fragmentShader: 'uniform float t, k; uniform vec3 c; varying vec2 u; void main() { float s = 0.6 + 0.4 * sin(u.x * 70.0 + sin(u.x * 23.0 + t) * 3.0); float a = smoothstep(0.0, 0.18, u.y) * pow(1.0 - u.y, 1.6) * smoothstep(0.0, 0.2, u.x) * smoothstep(1.0, 0.8, u.x); gl_FragColor = vec4(c, a * s * k * 0.75); }',
      }));
      m.position.set(i * 14 - 14, 20 + i * 5, -i * 5);
      m.frustumCulled = false;
      this.aurora.add(m);
    }
    // Фонарь паровоза
    const cone = new THREE.CylinderGeometry(0.2, 2.1, 9, 32, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 4.5);
    this.beam = new THREE.Mesh(cone, new THREE.ShaderMaterial({ // к краям и к дальнему концу луч гаснет
      transparent: true, depthWrite: false, side: THREE.FrontSide, uniforms: { k: { value: 0 } },
      vertexShader: 'varying float far, edge; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); far = position.z / 9.0; edge = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float k; varying float far, edge; void main() { gl_FragColor = vec4(1.0, 0.88, 0.55, k * pow(max(0.0, 1.0 - far), 1.4) * pow(edge, 1.5)); }',
    }));
    this.beam.position.set(2.0, 2.62, 0);
    this.beam.rotation.set(0, Math.PI / 2, 0);
    this.beam.rotateX(0.2);
    this.beam.raycast = () => {};
    loco.add(this.beam);
    scene.add(this.dome, this.stars, this.hemi, s, s.target, this.lantern, this.drops, this.flakes, this.flies, this.rainbow, this.aurora);
  }

  set shadows(on: boolean) { this.sun.castShadow = on; }
  get dark() { return THREE.MathUtils.smoothstep(this.clock, 0.7, 1.8); }

  setRoute(r: Route, alwaysWinter: boolean) {
    this.route = r;
    this.alwaysWinter = alwaysWinter;
    this.grass.set(r.ground, r.grass[0], r.grass[1], r.peakH === 0);
  }
  setWeather(w: Weather) {
    if (this.weather === 'rain' && w === 'sunny' && this.time !== 'night') this.rainbowLeft = 16;
    else if (w !== 'sunny') this.rainbowLeft = 0;
    this.weather = w;
  }
  /** Сразу прийти к выбранному состоянию, без плавного перехода. */
  settle() { this.rainbowLeft = 0; this.ease(1e3); this.fresh = true; }

  private ease(dt: number) {
    const to = (from: number, target: number, sec: number) => {
      const step = dt / sec;
      return from < target ? Math.min(target, from + step) : Math.max(target, from - step);
    };
    const w = this.weather;
    this.cloud = to(this.cloud, w === 'sunny' ? 0 : w === 'snow' ? 0.55 : 1, 2.2);
    this.rain = to(this.rain, w === 'rain' ? 1 : 0, 1.8);
    this.snow = to(this.snow, w === 'snow' ? 1 : 0, 1.8);
    this.winter = to(this.winter, w === 'snow' || this.alwaysWinter ? 1 : 0, 2.6);
    this.clock = to(this.clock, TIMES.indexOf(this.time), 1.6);
    this.rainbowLeft = Math.max(0, this.rainbowLeft - dt);
    this.rainbowK = to(this.rainbowK, this.rainbowLeft > 0 ? 1 : 0, 2);
  }

  update(dt: number, now: number, camera: THREE.PerspectiveCamera, mid: number, midZ: number) {
    this.ease(dt);
    const { clock, cloud, winter, dark } = this, u = this.dome.material.uniforms;
    const grey = mixMood(B, 'grey', clock).clone();
    mixMood(u.top.value, 'top', clock).lerp(grey, cloud * 0.75);
    mixMood(u.low.value, 'low', clock, this.route.sky).lerp(grey, cloud * 0.6);
    this.scene.fog!.color.copy(u.low.value);
    this.dome.position.copy(camera.position);
    // Снег расходится кругом от паровоза; весной так же отступает к нему
    if (winter <= 0 || winter >= 1 || this.fresh) U.wave.value.set(mid + 6, midZ, winter >= 1 ? 1e4 : 0);
    else U.wave.value.z = winter * winter * 170;
    this.fresh = false;
    const fog = this.scene.fog as THREE.Fog;
    fogNear.value = fog.near; fogFar.value = fog.far;
    U.time.value = now;
    U.mid.value = mid;
    U.winter.value = winter;
    U.storm.value = this.rain;
    U.level.value = (1 - dark * 0.62) * (1 - cloud * 0.14);

    mixMood(this.hemi.color, 'hemi', clock);
    this.hemi.groundColor.set(0xb6d98a).lerp(A.set(0xd5e2f5), winter).lerp(A.set(0xc9a0b8), Math.min(clock, 1) * 0.6).lerp(A.set(0x51609a), dark);
    this.hemi.intensity = mixNum('hemiI', clock) * (1 - cloud * 0.08 - winter * 0.1 * (1 - dark));
    mixMood(this.sun.color, 'sun', clock);
    this.sun.intensity = mixNum('sunI', clock) * (1 - cloud * 0.55);
    U.rimColor.value.copy(u.low.value).lerp(this.sun.color, 0.45).multiplyScalar(1 - cloud * 0.45);
    U.sunColor.value.copy(this.sun.color).multiplyScalar((1 - cloud * 0.85) * (1 - dark * 0.45));
    mixMood(u.wispColor.value, 'cloud', clock);
    u.wisp.value = (0.75 - dark * 0.45) * (1 - cloud * 0.6);
    ridgeMats.forEach((m, i) => {
      const q = m.uniforms;
      q.c.value.copy(u.low.value).lerp(u.top.value, i ? 0.45 : 0.62).multiplyScalar(i ? 0.92 : 0.8);
      q.white.value.copy(u.low.value).lerp(A.set(0xffffff), 0.6 * (1 - dark));
      q.snowline.value = Math.max(this.route.peakH > 16 ? 1 : 0, winter);
    });
    mistMat.color.copy(u.low.value).lerp(A.set(0xffffff), 0.5 * (1 - dark));
    mistMat.opacity = 0.3 + Math.min(clock, 1) * 0.16 + this.rain * 0.2;
    this.sun.position.set(mid + 14 + Math.min(clock, 1) * 8, 30 - Math.min(clock, 1) * 9, 18);
    this.sun.target.position.set(mid, 0, 0);
    mixMood(this.cloudMat.color, 'cloud', clock).lerp(grey, cloud * 0.55).multiplyScalar(0.72);
    this.cloudMat.emissive.copy(this.cloudMat.color).multiplyScalar(0.5);
    this.lantern.position.set(mid, 7, midZ + 3);
    this.lantern.intensity = dark * 18;
    lightWindows(dark);
    blinkBulbs(now);
    (this.beam.material as THREE.ShaderMaterial).uniforms.k.value = dark * 0.6;
    this.beam.visible = dark > 0.01;

    // Светила: заходят за холмы и поднимаются из-за них
    const place = (g: THREE.Group, rise: number, x: number) => {
      const y = THREE.MathUtils.lerp(-0.1, camera.aspect < 0.8 ? 0.74 : 0.7, rise);
      g.visible = rise > 0.01;
      this.ray.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
      const dist = 175, small = Math.min(1, camera.aspect * 1.1);
      g.position.copy(camera.position).addScaledVector(this.ray, dist);
      g.quaternion.copy(camera.quaternion);
      g.scale.setScalar(dist * Math.tan((camera.fov * Math.PI) / 360) * 0.125 * (0.45 + 0.55 * small) * (1 + (g.userData.poke ?? 0)));
      g.rotateZ(Math.sin(now * 0.8) * 0.06);
    };
    const hide = 1 - cloud * 0.22 - this.rain * 0.6; // за тучами светила прячутся
    const eve = THREE.MathUtils.smoothstep(clock, 0, 1), gone = THREE.MathUtils.smoothstep(clock, 1, 1.6);
    place(this.sunFace, (1 - eve * (camera.aspect < 0.8 ? 0.1 : 0.22)) * (1 - gone) * hide, 0.52);
    place(this.moonFace, THREE.MathUtils.smoothstep(clock, 1.35, 2) * hide, 0.52);
    this.glow.sun.material.opacity = (0.42 + Math.sin(now * 2) * 0.07) * (1 - cloud * 0.8);
    this.glow.moon.material.opacity = 0.65 * (1 - cloud * 0.6);
    this.glow.sun.material.color.set(0xffe08a).lerp(A.set(0xff8a4a), eve);
    blink(this.eyes, now, 0.8);
    this.rays.material.rotation = now * 0.05;
    this.rays.material.opacity = 0.17 * (1 - cloud);
    const lamp = this.sunFace.visible && clock < 1.5 ? this.sunFace : this.moonFace;
    U.sunDir.value.copy(lamp.position).sub(camera.position).normalize();
    this.life.update(now, mid, (1 - dark) * (1 - this.rain) * (1 - this.snow), (1 - dark) * (1 - winter) * (1 - this.rain), u.low.value);

    this.stars.position.copy(camera.position);
    this.fade(this.stars, dark * (1 - cloud * 0.75) * (0.85 + Math.sin(now * 3) * 0.15));
    this.fade(this.drops, this.rain * 0.8);
    this.fall(this.drops, dt, 21, 0, mid, now);
    this.fade(this.flakes, this.snow);
    this.fall(this.flakes, dt, 2, 0.5, mid, now);
    const flies = this.flies.material as THREE.PointsMaterial;
    this.fade(this.flies, dark * (1 - winter) * (1 - this.rain) * (0.65 + 0.35 * Math.sin(now * 2.6)));
    if (flies.opacity > 0.01) {
      this.flies.position.set(mid + Math.sin(now * 0.5) * 1.5, Math.sin(now * 0.9) * 0.4, Math.cos(now * 0.4));
    }
    this.rainbow.visible = this.rainbowK > 0.01;
    // Радуга стоит напротив камеры, поэтому видна и на узком экране
    const dx = camera.position.x - mid, dz = camera.position.z - midZ, len = Math.hypot(dx, dz), size = THREE.MathUtils.clamp(camera.aspect * 0.85, 0.5, 1);
    this.rainbow.position.set(mid - (dx / len) * 52, (-6 - (1 - this.rainbowK) * 8) * size, midZ - (dz / len) * 52);
    this.rainbow.rotation.y = Math.atan2(dx, dz);
    this.rainbow.scale.setScalar(size);
    for (const m of this.rainbow.children) ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = this.rainbowK * 0.75;
    const northern = this.alwaysWinter ? dark * (1 - cloud * 0.9) : 0;
    this.aurora.visible = northern > 0.01;
    this.aurora.position.set(mid, 0, -105);
    for (const m of this.aurora.children) {
      const q = ((m as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
      q.t.value = now; q.k.value = northern;
    }
  }
  private fade(p: THREE.Points, k: number) {
    (p.material as THREE.PointsMaterial).opacity = k;
    p.visible = k > 0.01;
  }
  private fall(p: THREE.Points, dt: number, speed: number, sway: number, mid: number, now: number) {
    if (!p.visible) return;
    p.position.x = mid;
    const a = p.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      const y = a.getY(i) - dt * speed * (0.8 + (i % 5) * 0.1);
      a.setY(i, y < 0 ? y + 24 : y);
      if (sway) a.setX(i, a.getX(i) + Math.sin(now + i) * dt * sway);
    }
    a.needsUpdate = true;
  }
}

/** Погода по маршрутам: первая поездка ясная, дальше чередуется. */
const PLANS: Record<string, Weather[]> = {
  farm: ['sunny', 'rain', 'cloudy', 'snow'], forest: ['sunny', 'cloudy', 'rain', 'snow'], jungle: ['sunny', 'rain', 'sunny', 'cloudy'],
  north: ['snow', 'sunny', 'snow', 'cloudy'], sea: ['sunny', 'cloudy', 'sunny', 'rain'],
};
/** Сам Новый год: с 1 декабря по 14 января зима приходит на все маршруты через раз. */
export const holidays = (d = new Date()) => d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 14);
export function planTrip(route: string, trips: number, total: number, holiday = holidays()): [Weather, DayTime] {
  const w = holiday && total % 2 === 0 ? 'snow' : PLANS[route][trips % 4];
  return [w, TIMES[total % 3]];
}
