import * as THREE from 'three';

/** Общие для всех шейдеров величины: время, ветер, снег, цвет неба. Обновляет sky.ts. */
export const U = {
  time: { value: 0 },
  mid: { value: 0 },                              // середина поезда по x
  wave: { value: new THREE.Vector3(0, 0, 0) },    // откуда расходится снег (x, z) и докуда дошёл
  rimColor: { value: new THREE.Color() },         // контровой свет от неба
  low: { value: new THREE.Color() },
  top: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  sunColor: { value: new THREE.Color() },
  level: { value: 1 },                            // общая яркость: ночью меньше
  winter: { value: 0 },
  storm: { value: 0 },                            // ветер сильнее в непогоду
};
/** Шум заранее записан в картинку: одно чтение вместо десятков вычислений на точку. */
const noiseTex = (() => {
  const d = new Uint16Array(256 * 256);
  let a = 9;
  for (let i = 0; i < d.length; i++) {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    d[i] = THREE.DataUtils.toHalfFloat((a >>> 8) / 16777216);
  }
  const t = new THREE.DataTexture(d, 256, 256, THREE.RedFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
export const uNoise = { value: noiseTex };
export const NOISE = `
float hash2(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
uniform highp sampler2D uNoise;
float vnoise(vec2 p) { vec2 i = floor(p), f = p - i; return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0).r; }
`;
/** Порыв ветра: пологие волны бегут по лугу. Трава и земля берут одну и ту же волну. */
export const GUST = `
float gust(vec2 p, float t) { return smoothstep(0.45, 0.95, vnoise(vec2(p.x * 0.07 + t * 0.32, p.y * 0.035 + t * 0.06))); }
`;
interface Look {
  snow?: boolean;   // белеет сверху
  sway?: boolean;   // крона качается
  ground?: number;  // неровный цвет земли; число — сила пятен
  rim?: number;     // сила контрового света
}
export function look<T extends THREE.Material>(m: T, o: Look): T {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uTime: U.time, uWave: U.wave, uRim: U.rimColor, uStorm: U.storm, uNoise });
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'varying vec3 vW;\nuniform float uTime, uStorm;\nvoid main() {')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = vec3(0.0);
        #ifdef USE_INSTANCING
          root = instanceMatrix[3].xyz;
        #endif
        ${o.sway ? `float bend = max(0.0, transformed.y - 0.4);
        float blow = sin(uTime * 1.5 + root.x * 0.35 + root.z * 0.2) + 0.45 * sin(uTime * 3.7 + root.x);
        transformed.xz += vec2(0.014, 0.007) * blow * bend * bend * (1.0 + uStorm) * 0.55;` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vW = (modelMatrix * wp).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `varying vec3 vW;\nuniform vec3 uWave, uRim;\nuniform float uTime;\n${NOISE}${GUST}\nvoid main() {\nfloat frost = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.ground ? `{
          float a = vnoise(vW.xz * 0.045), b = vnoise(vW.xz * 0.19 + 7.0), c = vnoise(vW.xz * 1.3);
          float tone = (a - 0.5) * 0.75 + (b - 0.5) * 0.4 + (c - 0.5) * 0.14;
          diffuseColor.rgb *= 1.0 + tone * ${o.ground.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.03, 0.72), smoothstep(0.5, 0.85, b) * ${(o.ground * 0.9).toFixed(2)});
          diffuseColor.rgb *= 1.0 + gust(vW.xz, uTime) * ${(o.ground * 0.16).toFixed(3)};
        }` : ''}
        ${o.snow ? `{
          vec3 n = normalize(vNormal);
          float up = dot(n, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float d = uWave.z - 7.0 - distance(vW.xz, uWave.xy) + (vnoise(vW.xz * 0.35) - 0.5) * 12.0;
          float cover = smoothstep(0.0, 5.0, d);
          frost = (1.0 - smoothstep(0.0, 4.0, abs(d - 2.0))) * step(0.5, uWave.z) * step(uWave.z, 500.0);
          float drift = smoothstep(0.3, 0.75, vnoise(vW.xz * vec2(0.13, 0.3)) * 0.75 + vnoise(vW.xz * 0.6) * 0.25);
          vec3 white = mix(vec3(0.72, 0.83, 1.0), vec3(0.98, 0.99, 1.0), drift);
          vec2 cell = vW.xz * 11.0;
          float gem = hash2(floor(cell));
          white += step(0.985, gem) * smoothstep(0.45, 0.1, distance(fract(cell), vec2(0.5))) * pow(0.5 + 0.5 * sin(uTime * 2.0 + gem * 900.0), 6.0) * 0.6 * smoothstep(60.0, 20.0, length(vViewPosition));
          diffuseColor.rgb = mix(diffuseColor.rgb, white, smoothstep(0.25, 0.7, up) * cover);
        }` : ''}`)
      .replace('#include <opaque_fragment>', `
        ${o.rim ? `{
          vec3 n = normalize(vNormal), v = normalize(vViewPosition);
          float up = dot(n, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          float r = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6) * smoothstep(-0.5, 0.7, up);
          outgoingLight += uRim * r * ${o.rim.toFixed(2)} * (0.35 + diffuseColor.rgb);
        }` : ''}
        outgoingLight += vec3(0.35, 0.7, 1.0) * frost * 0.8;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `look${JSON.stringify(o)}`;
  return m;
}
