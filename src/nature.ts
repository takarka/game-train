import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GUST, look, NOISE, U, uNoise } from './look';
import { LENGTH, RIVER } from './track';

const TRACK_GLSL = `
float trackZ(float x) { float k = smoothstep(25.0, 70.0, x) * (1.0 - smoothstep(${(LENGTH - 85).toFixed(1)}, ${(LENGTH - 35).toFixed(1)}, x)); return sin(x * 0.045) * 4.0 * k; }
`;

// ---------- Трава: один ковёр едет вместе с камерой, поэтому лугу нет конца ----------
const GW = 96, GD = 52, GZ = -34;
function tuft() {
  const pos: number[] = [], nor: number[] = [], tip: number[] = [], idx: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, r = 0.05 + (i % 3) * 0.07, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.6, h = 0.62 + (i * 0.37) % 0.38, w = 0.052, lean = Math.cos(a) * 0.16;
    const p = [[x - w, 0, z], [x + w, 0, z], [x + lean * 0.4 - w * 0.75, h * 0.55, z], [x + lean * 0.4 + w * 0.75, h * 0.55, z], [x + lean, h, z]];
    for (const k of [0, 1, 2, 1, 3, 2, 2, 3, 4]) idx.push(i * 5 + k);
    for (const q of p) { pos.push(...q); nor.push(0, 1, 0); tip.push(q[1]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
  g.setIndex(idx);
  return g;
}
/** На телефоне экран меньше: травы нужно меньше, а выглядит так же густо. */
const GRASS_N = Math.min(screen.width, screen.height) < 600 ? 8000 : 11500;
export class Grass {
  readonly mesh: THREE.InstancedMesh;
  private u = { uGrassH: { value: 1 }, uBeach: { value: 0 }, uTint: { value: new THREE.Color() } };
  private mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  constructor() {
    this.mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u, { uTime: U.time, uMid: U.mid, uWave: U.wave, uStorm: U.storm, uNoise });
      s.vertexShader = s.vertexShader
        .replace('void main() {', `attribute float tip; varying float vTip; varying vec3 vW;
          uniform float uTime, uMid, uGrassH, uBeach, uStorm; ${NOISE}${GUST}${TRACK_GLSL}\nvoid main() {`)
        .replace('#include <project_vertex>', `
          vec3 o = instanceMatrix[3].xyz;
          float wx = uMid + mod(o.x - uMid, ${GW}.0) - ${GW / 2}.0;
          vec2 g = vec2(wx, o.z);
          float lush = vnoise(g * 0.13 + 3.0), h = uGrassH * mix(0.35, 1.05, smoothstep(0.25, 0.8, lush)) * (0.7 + 0.6 * hash2(o.xz));
          // Не растёт на рельсах, в реке, на перронах и у самого края ковра
          h *= smoothstep(1.75, 2.5, abs(g.y - trackZ(wx)));
          h *= smoothstep(8.0, 9.0, abs(wx - ${RIVER}.0));
          float st = min(abs(wx), abs(wx - ${LENGTH}.0));
          h *= max(step(14.4, st), max(step(6.4, g.y), step(g.y, -7.6)));
          h *= smoothstep(${GW / 2}.0, ${GW / 2 - 9}.0, abs(wx - uMid)) * smoothstep(${GZ}.0, ${GZ + 9}.0, g.y);
          if (uBeach > 0.5) h *= step(0.62, lush) * step(-18.0, g.y);
          float puff = gust(g, uTime);
          vec3 q = (mat3(instanceMatrix) * transformed) * vec3(1.0, h, 1.0);
          float b = tip * tip * h;
          q.x += b * (0.12 + puff * 0.75 + 0.1 * sin(uTime * 3.0 + wx * 1.7 + g.y)) * (1.0 + uStorm * 0.7);
          q.z += b * 0.1 * sin(uTime * 2.1 + wx);
          q.y -= b * puff * 0.18;
          if (h < 0.05) q = vec3(0.0, -5.0, 0.0);
          vec3 wpos = vec3(wx, 0.0, g.y) + q;
          vTip = tip; vW = wpos;
          vec4 mvPosition = viewMatrix * vec4(wpos, 1.0);
          gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(wpos, 1.0);');
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `varying float vTip; varying vec3 vW; uniform float uTime; uniform vec3 uWave, uTint; ${NOISE}${GUST}\nvoid main() {`)
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', `
          float a = vnoise(vW.xz * 0.045), b = vnoise(vW.xz * 0.19 + 7.0);
          diffuseColor.rgb *= 1.0 + ((a - 0.5) * 0.75 + (b - 0.5) * 0.4) * 0.5;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.03, 0.72), smoothstep(0.5, 0.85, b) * 0.45);
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.86, diffuseColor.rgb * uTint, smoothstep(0.0, 0.8, vTip));
          diffuseColor.rgb *= 1.0 + gust(vW.xz, uTime) * 0.3 * vTip;
          float d = uWave.z - 7.0 - distance(vW.xz, uWave.xy) + (vnoise(vW.xz * 0.35) - 0.5) * 12.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.95, 1.0), smoothstep(0.0, 5.0, d) * (0.9 + 0.1 * vTip));`);
    };
    this.mesh = new THREE.InstancedMesh(tuft(), this.mat, GRASS_N);
    const d = new THREE.Object3D();
    for (let i = 0; i < GRASS_N; i++) {
      // Последовательность с равномерным покрытием: без проплешин и сгустков
      d.position.set(((i * 0.7548776662) % 1) * GW, 0, GZ + ((i * 0.5698402910) % 1) * GD);
      d.rotation.y = ((i * 0.618034) % 1 - 0.5) * 1.6;
      d.scale.setScalar(0.95 + ((i * 0.381966) % 1) * 0.55);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.raycast = () => {};
  }
  /** Цвет корней совпадает с землёй, поэтому трава из неё «растёт». */
  set(color: number, tint: number, height: number, beach: boolean) {
    this.mat.color.set(color);
    this.u.uTint.value.set(tint).multiplyScalar(1.5);
    this.u.uGrassH.value = height;
    this.u.uBeach.value = beach ? 1 : 0;
    this.mesh.visible = height > 0;
  }
  thin() { this.mesh.count = Math.floor(GRASS_N / 2.5); }
}

// ---------- Вода ----------
const mirrors = new Set<Reflector>();
const useMirror = { value: 1 };
export function mirrorOff() { useMirror.value = 0; for (const m of mirrors) m.onBeforeRender = () => {}; }
/** kind: река (два берега, отражает поезд) или море (один берег, отражает небо). */
export function water(kind: 'river' | 'sea', color: number, w: number, d: number, x: number, y: number, z: number) {
  const shader = {
    name: 'water',
    uniforms: { tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
      void main() { vUv = textureMatrix * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 color, uLow, uTop, uSunDir, uSunColor, uFog; uniform float uTime, uLevel, uMirror, uNear, uFar, uStorm;
      varying vec4 vUv; varying vec3 vW; ${NOISE}
      float swell(vec2 p) { return vnoise(p * vec2(0.55, 1.1) + vec2(uTime * 0.35, uTime * 0.5)) + 0.5 * vnoise(p * vec2(1.7, 2.6) - vec2(uTime * 0.5, uTime * 0.2)); }
      void main() {
        vec2 p = vW.xz; float e = 0.25, h = swell(p), dist = distance(cameraPosition, vW);
        float calm = 1.0 / (1.0 + dist * 0.02);
        vec3 n = normalize(vec3((h - swell(p + vec2(e, 0.0))) * (0.55 + uStorm * 0.3) * calm, 1.0, (h - swell(p + vec2(0.0, e))) * (0.55 + uStorm * 0.3) * calm));
        vec3 v = normalize(cameraPosition - vW);
        float shore = ${kind === 'river' ? `7.5 - abs(p.x - ${RIVER}.0)` : '-20.5 - p.y'};
        float ripple = (vnoise(p * 0.8) - 0.5) * 0.7;
        float deep = smoothstep(0.0, ${kind === 'river' ? '5.0' : '26.0'}, shore + ripple);
        vec3 c = mix(color * 1.25 + vec3(0.06, 0.14, 0.1), color * vec3(0.62, 0.74, 0.86), deep) * uLevel;
        c *= 0.93 + 0.14 * smoothstep(0.55, 1.1, h);
        vec3 sky = mix(uLow, uTop, 0.55);
        ${kind === 'river' ? 'vec3 seen = texture2DProj(tDiffuse, vUv + vec4(n.x, n.z, 0.0, 0.0) * vUv.w * 0.09).rgb; sky = mix(sky, seen, uMirror);' : ''}
        float fres = ${kind === 'river' ? '0.24 + 0.62' : '0.12 + 0.6'} * pow(1.0 - max(dot(v, n), 0.0), 2.5);
        c = mix(c, sky, clamp(fres, 0.0, 0.85));
        vec3 r = reflect(-v, n);
        float spark = pow(max(dot(normalize(vec3(r.x, r.y, r.z)), uSunDir), 0.0), 90.0);
        c += uSunColor * smoothstep(0.25, 0.5, spark) * 0.75;
        // Пена у берега: полоса дышит и рвётся
        float edge = shore - 0.35 - 0.3 * sin(uTime * 0.9 + p.${kind === 'river' ? 'y' : 'x'} * 0.35) - ripple;
        float foam = (1.0 - smoothstep(0.0, 0.18, edge)) + 0.55 * (1.0 - smoothstep(0.0, 0.12, abs(edge - 0.85 - ripple)));
        c = mix(c, vec3(0.95, 0.98, 1.0) * uLevel, clamp(foam, 0.0, 1.0) * 0.85);
        gl_FragColor = vec4(mix(c, uFog, smoothstep(uNear, uFar, dist)), 1.0);
        #include <colorspace_fragment>
      }`,
  };
  const geo = new THREE.PlaneGeometry(w, d);
  const river = kind === 'river';
  const m = river ? new Reflector(geo, { color, shader, textureWidth: 512, textureHeight: 512, multisample: 0 })
    : new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...shader, uniforms: { color: { value: new THREE.Color(color) } } }));
  Object.assign((m.material as THREE.ShaderMaterial).uniforms, {
    uNoise, uTime: U.time, uLow: U.low, uTop: U.top, uFog: U.low, uSunDir: U.sunDir, uSunColor: U.sunColor, uLevel: U.level, uStorm: U.storm, uMirror: useMirror, uNear: fogNear, uFar: fogFar,
  });
  if (m instanceof Reflector) {
    mirrors.add(m);
    if (!useMirror.value) m.onBeforeRender = () => {};
    const render = m.onBeforeRender;
    // Далёкую реку не отражаем: незаметно, а кадр дешевле
    if (useMirror.value) m.onBeforeRender = (...a) => { near.value = Math.abs(U.mid.value - RIVER) < 75; if (near.value) render.apply(m, a); };
  }
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}
const near = { value: false };
export const fogNear = { value: 60 }, fogFar = { value: 190 };
export function disposeWater(m: THREE.Mesh) {
  m.geometry.dispose();
  if (m instanceof Reflector) { mirrors.delete(m); m.dispose(); } else (m.material as THREE.Material).dispose();
}

// ---------- Дальние горы: плоские силуэты, тонущие в дымке ----------
export const ridgeMats = [0, 1].map(() => new THREE.ShaderMaterial({
  uniforms: { c: { value: new THREE.Color() }, uNoise, low: U.low, snowline: { value: 0.5 }, white: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 p; varying float top; attribute float crest; void main() { p = position; top = crest; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform vec3 c, low, white; uniform float snowline; varying vec3 p; varying float top; ${NOISE}
    void main() { float k = p.y / 34.0; float cap = smoothstep(0.0, 0.8, p.y - (top * 0.72 + 3.0 * vnoise(p.xy * 0.5)) * 1.0 - (1.0 - snowline) * 40.0);
      float side = 0.94 + 0.12 * vnoise(vec2(p.x * 0.16 + p.y * 0.22, p.y * 0.05));
      vec3 o = mix(low, c * side, smoothstep(-0.05, 0.42, k)); gl_FragColor = vec4(mix(o, white, cap * 0.8), 1.0);
      #include <colorspace_fragment>
    }`,
}));
export function ridges(parent: THREE.Object3D, x0: number, x1: number, sharp: number, height: number) {
  ridgeMats.forEach((m, layer) => {
    const pos: number[] = [], crest: number[] = [], idx: number[] = [], step = 2;
    let i = 0;
    for (let x = x0 - 140; x < x1 + 140; x += step, i += 2) {
      const q = x + layer * 71, soft = 0.5 + 0.28 * Math.sin(q * 0.043) + 0.22 * Math.sin(q * 0.097 + 2);
      const peak = Math.abs(((q * 0.021) % 1 + 1) % 1 - 0.5) * 2 * 0.62 + Math.abs(((q * 0.057 + 0.3) % 1 + 1) % 1 - 0.5) * 2 * 0.38;
      const y = (THREE.MathUtils.lerp(soft, peak, sharp) * 0.75 + 0.25) * height * (layer ? 1.25 : 0.85);
      pos.push(x, -4, 0, x, y, 0);
      crest.push(y, y);
      if (i) idx.push(i - 2, i, i - 1, i - 1, i, i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('crest', new THREE.Float32BufferAttribute(crest, 1));
    g.setIndex(idx);
    const o = new THREE.Mesh(g, m);
    o.position.z = layer ? -124 : -104;
    parent.add(o);
  });
}
/** Лес на холмах издалека: простые кроны. */
export const farTreeMat = look(new THREE.MeshLambertMaterial({ color: 0xffffff }), { snow: true });
export const farTree = {
  round: mergeGeometries([[0, 0.75, 0, 0.8], [0.62, 0.55, 0.15, 0.56], [-0.58, 0.5, 0.2, 0.6], [0.1, 1.2, -0.1, 0.55]].map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 2).translate(x, y, z))),
  fir: mergeGeometries([new THREE.ConeGeometry(0.9, 1.5, 8).translate(0, 0.9, 0), new THREE.ConeGeometry(0.65, 1.3, 8).translate(0, 1.8, 0)]),
};

// ---------- Туман и мелкая жизнь ----------
const puffTex = (() => {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  for (const [x, y, r] of [[40, 36, 26], [64, 30, 29], [90, 37, 25], [22, 42, 16], [108, 42, 16]]) {
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,.5)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f; g.fillRect(0, 0, 128, 64);
  }
  return new THREE.CanvasTexture(c);
})();
export const mistMat = new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0, fog: false });
export function mist(parent: THREE.Object3D, x: number, z: number, w: number, h: number) {
  const s = new THREE.Sprite(mistMat);
  s.scale.set(w, h, 1);
  s.position.set(x, h * 0.28, z);
  s.userData.x = x;
  s.raycast = () => {};
  parent.add(s);
  return s;
}

/** Крылатая мелочь: крылья машут в шейдере. */
function wings(n: number, scale: number, colors: number[], flap: number, place: (i: number) => [number, number, number]) {
  const g = new THREE.BufferGeometry(), P = [
    [0, 0, 0.5], [0.09, 0, 0], [-0.09, 0, 0], [0.09, 0, 0], [0, 0, -0.55], [-0.09, 0, 0],            // тело
    [0.05, 0, 0.22], [1.1, 0, -0.12], [0.05, 0, -0.2], [-0.05, 0, 0.22], [-0.05, 0, -0.2], [-1.1, 0, -0.12], // крылья
    [0.05, 0, 0.22], [0.62, 0, 0.26], [1.1, 0, -0.12], [-0.05, 0, 0.22], [-1.1, 0, -0.12], [-0.62, 0, 0.26]];
  if (flap > 10) { // у бабочки четыре округлых крыла
    P.length = 6;
    for (const k of [-1, 1]) for (const [cx, cz, rx, rz] of [[0.62, 0.32, 0.6, 0.46], [0.46, -0.38, 0.44, 0.38]])
      for (let i = 0; i < 10; i++) {
        const a = i * 0.6283, b = a + 0.6283;
        P.push([k * cx, 0, cz], [k * (cx + Math.cos(a) * rx), 0, cz + Math.sin(a) * rz], [k * (cx + Math.cos(b) * rx), 0, cz + Math.sin(b) * rz]);
      }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
  const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = U.time;
    s.vertexShader = s.vertexShader.replace('void main() {', 'uniform float uTime;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3, beat = uTime * ${flap.toFixed(1)} + ph;
        float glide = ${flap < 10 ? 'smoothstep(-0.2, 0.5, sin(uTime * 0.7 + ph * 0.3))' : '1.0'};
        transformed.y += abs(position.x) * (sin(beat) * 0.75 * glide + 0.18);`);
  };
  m.customProgramCacheKey = () => `wings${flap}`;
  const im = new THREE.InstancedMesh(g, m, n), d = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    d.position.set(...place(i));
    d.rotation.set(flap < 10 ? 0 : 0.9, flap < 10 ? Math.PI / 2 : (i % 5 - 2) * 0.35, 0, 'YXZ');
    d.scale.setScalar(scale * (0.85 + (i % 4) * 0.1));
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
    im.setColorAt(i, c.set(colors[i % colors.length]));
  }
  im.frustumCulled = false;
  im.raycast = () => {};
  return im;
}
export class Life {
  readonly flock = wings(9, 1.0, [0x4a5a78], 6, i => { const r = Math.ceil(i / 2), k = i % 2 ? 1 : -1; return [-r * 2.1 - (k > 0 ? 0.5 : 0), k * r * 0.62 + (i % 3) * 0.12, k * r * 0.8]; });
  readonly butterflies = wings(11, 0.3, [0xffd23c, 0xff8fb8, 0x7cc4ff, 0xffffff, 0xffa04a], 15, i => [(i * 7.3) % 44 - 22, 1.3 + (i % 5) * 0.3, i % 3 ? 3.6 + (i % 7) * 1.1 : -5 - (i % 4)]);
  private bf = this.butterflies.material as THREE.MeshBasicMaterial;
  private fl = this.flock.material as THREE.MeshBasicMaterial;
  constructor(scene: THREE.Scene) { scene.add(this.flock, this.butterflies); }
  update(now: number, mid: number, calm: number, warm: number, low: THREE.Color) {
    const k = ((now * 0.022 + 0.25) % 1) * 2 - 1;
    this.flock.position.set(mid - 14 + k * 62, 13.5 + Math.sin(now * 0.4) * 0.8, -40);
    this.fl.opacity = calm; this.flock.visible = calm > 0.02;
    this.fl.color.set(0xffffff).lerp(low, 0.25);
    this.bf.opacity = warm; this.butterflies.visible = warm > 0.02;
    // Бабочки остаются у поезда, но дрожат и кружат
    this.butterflies.position.set(mid + Math.sin(now * 0.7) * 1.6, Math.sin(now * 1.9) * 0.25, Math.cos(now * 0.9) * 0.9);
  }
}
