// Лепит животных из гладко сливающихся форм (SDF) и сохраняет готовые сетки
// в src/models. Запуск после правок: npm run animals
import { writeFileSync } from 'node:fs';

// ---------- Вектора и формы ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hex = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function invRot([x, y, z]) { // мир → локальные координаты формы, повороты X·Y·Z
  const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  const m = [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
  return p => [m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]];
}
const ellipsoid = (q, r) => {
  const k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]);
  const k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** Эллипсоид. o: k — плавность слияния, sym — отразить по x, rot, cut — вырезать, paint — только красить */
const E = (c, r, color, o = {}) => {
  const rr = typeof r === 'number' ? [r, r, r] : r, R = o.rot && invRot(o.rot);
  return { ...o, color: hex(color), f: p => { const q = sub(p, c); return ellipsoid(R ? R(q) : q, rr); } };
};
/** Капсула-конус от a до b */
const C = (a, b, ra, rb, color, o = {}) => {
  const ab = sub(b, a), l2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  return { ...o, color: hex(color), f: p => {
    const q = sub(p, a), t = clamp((q[0] * ab[0] + q[1] * ab[1] + q[2] * ab[2]) / l2);
    return Math.hypot(q[0] - ab[0] * t, q[1] - ab[1] * t, q[2] - ab[2] * t) - (ra + (rb - ra) * t);
  } };
};
/** Плавная линия через точки */
const spline = pts => { // Катмулл — Ром: без углов на стыках
  const g = i => pts[clamp(i, 0, pts.length - 1)], out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 1; j <= 5; j++) {
    const t = j / 5, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    out.push(b.map((_, n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)));
  }
  return out;
};
const path = (raw, ra, rb, color, o = {}) => (raw.length > 2 && raw.length < 6 ? spline(raw) : raw).slice(1).map((p, i, rest) => {
  const pts = [raw[0], ...rest], n = rest.length;
  return C(pts[i], p, ra + ((rb - ra) * i) / n, ra + ((rb - ra) * (i + 1)) / n, color, { k: 0.02, ...o });
});
const ring = (c, R, r, color, o = {}) => ({ ...o, color: hex(color), f: p => {
  const q = sub(p, c);
  return Math.hypot(Math.hypot(q[0], q[2] / (o.sz ?? 1)) - R, q[1] / (o.h ?? 1)) * 0.8 - r;
} });
const paint = (c, r, color, o = {}) => E(c, r, color, { soft: 0.05, ...o, paint: true });

function field(ops) {
  return (p, wantColor) => {
    const m = [Math.abs(p[0]), p[1], p[2]];
    let d = 1e3, col = [255, 255, 255];
    for (const o of ops) {
      if (o.paint && !wantColor) continue;
      const e = o.f(o.sym ? m : p);
      if (o.paint) { col = mix(col, o.color, clamp(0.5 - e / o.soft) * (o.amount ?? 1)); continue; }
      const k = o.k ?? 0.06;
      if (o.cut) {
        const h = Math.max(k - Math.abs(-e - d), 0) / k;
        if (wantColor) col = mix(col, o.color, clamp(0.5 + (-e - d) / 0.03));
        d = Math.max(d, -e) + (h * h * k) / 4;
        continue;
      }
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      if (wantColor) col = mix(col, o.color, clamp(0.5 + (d - e) / (o.blend ?? 0.03)));
      d = Math.min(d, e) - (h * h * k) / 4;
    }
    return wantColor ? col : d;
  };
}
const gradient = (f, p, e = 0.004) => [
  f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
  f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
  f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])].map(v => v / (2 * e));

// ---------- Сетка (surface nets) ----------
function mesh(f, lo, hi, cell) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1);
  const at = (x, y, z) => x + n[0] * (y + n[1] * z);
  const v = new Float32Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++)
    v[at(x, y, z)] = f([lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell]);
  const id = new Int32Array(v.length).fill(-1), verts = [], tris = [];
  for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0; x < n[0] - 1; x++) {
    let cnt = 0; const s = [0, 0, 0];
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
      if (c & bit) continue;
      const g = k => v[at(x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2))];
      const a = g(c), b = g(c | bit);
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      s[0] += (c & 1) + (bit === 1 ? t : 0); s[1] += ((c >> 1) & 1) + (bit === 2 ? t : 0); s[2] += (c >> 2) + (bit === 4 ? t : 0);
      cnt++;
    }
    if (!cnt) continue;
    let p = [lo[0] + (x + s[0] / cnt) * cell, lo[1] + (y + s[1] / cnt) * cell, lo[2] + (z + s[2] / cnt) * cell];
    for (let i = 0; i < 2; i++) { // прижать точку к поверхности
      const g = gradient(f, p), l2 = Math.max(0.2, g[0] ** 2 + g[1] ** 2 + g[2] ** 2), d = clamp(f(p), -cell / 2, cell / 2);
      p = p.map((q, j) => q - (g[j] * d) / l2);
    }
    id[at(x, y, z)] = verts.push(p) - 1;
  }
  for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) {
    const a = v[at(x, y, z)] < 0;
    const quad = (i, j, k, l, flip) => flip ? tris.push(i, k, j, i, l, k) : tris.push(i, j, k, i, k, l);
    if (a !== v[at(x + 1, y, z)] < 0) quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !a);
    if (a !== v[at(x, y + 1, z)] < 0) quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !a);
    if (a !== v[at(x, y, z + 1)] < 0) quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !a);
  }
  return { verts, tris };
}

// ---------- Животные ----------
// Голова описана относительно своего центра HEAD, тело — от земли. Взгляд в +z.
const HEAD = [0, 1.36, 0.3];
const DARK = 0x3a2723, PINK = 0xf79bab, BLUSH = 0xff8f9c;
const legs = (color, hoof, r = 0.16, x = 0.24) => [
  ...[-0.26, 0.24].flatMap(z => [
    C([x, 0.5, z], [x + 0.02, 0.15, z], r * 0.95, r, color, { sym: true, k: 0.1 }),
    paint([x + 0.02, 0.02, z], [0.3, 0.15, 0.3], hoof, { sym: true, soft: 0.02 })]),
  { cut: true, k: 0.05, color: hex(hoof), f: p => p[1] }, // ровные подошвы
];
const smile = (S, y, w, drop, color = DARK, r = 0.018) =>
  path(Array.from({ length: 9 }, (_, i) => { const t = i / 4 - 1; return S(t * w, y - drop * (1 - t * t), -0.004); }), r, r, color);
/** Открытый улыбающийся рот с язычком */
const mouth = (S, y, w, h) => {
  const c = S(0, y - h * 0.4, -0.035);
  return [
    { ...E(c, [w, h, 0.06], 0x8c2f3a), k: 0.01, f: p => Math.max(ellipsoid(sub(p, c), [w, h, 0.06]), p[1] - y - (p[0] / w) ** 2 * h * 0.35) },
    { ...E([c[0], c[1] - h * 0.55, c[2] + 0.02], [w * 0.6, h * 0.45, 0.05], 0xff7f93), k: 0.01 },
  ];
};
const brows = (S, x, y, color, r = 0.026) => [-1, 1].flatMap(s =>
  path([S(s * (x - 0.07), y + 0.03, 0), S(s * x, y + 0.045, 0), S(s * (x + 0.08), y, 0)], r, r * 0.8, color));
const cheeks = (x, y, z, r = 0.15) => paint([x, y, z], [r, r * 0.8, 0.3], BLUSH, { sym: true, soft: 0.16, amount: 0.75 });

const animals = {
  cow: {
    top: 0.46, eye: [0.235, 0.1, 0.125],
    head: [
      E([0, 0.02, 0], [0.55, 0.52, 0.46], 0xfffaf3),
      paint([0.33, 0.2, 0.25], [0.29, 0.34, 0.42], 0x4b3a38, { soft: 0.05 }),
      paint([-0.42, 0.42, -0.2], [0.26, 0.22, 0.3], 0x4b3a38, { soft: 0.05 }),
      cheeks(0.43, -0.1, 0.25, 0.12),
      E([0, -0.23, 0.27], [0.4, 0.25, 0.27], 0xffb9b8, { k: 0.12 }),
      E([0.15, -0.15, 0.53], [0.05, 0.065, 0.06], 0xb8646c, { sym: true, cut: true, k: 0.03 }),
      E([0.6, 0.27, -0.02], [0.27, 0.14, 0.08], 0x4b3a38, { sym: true, rot: [0, -0.25, 0.35], k: 0.06 }),
      paint([0.62, 0.27, 0.07], [0.19, 0.08, 0.07], PINK, { sym: true, rot: [0, -0.25, 0.35], soft: 0.03 }),
      ...path([[0.27, 0.42, 0], [0.36, 0.6, 0.01], [0.35, 0.78, 0.04]], 0.1, 0.045, 0xf2d9a6, { sym: true, k: 0.03 }),
      paint([0.35, 0.8, 0.04], 0.1, 0xb98d5e, { sym: true, soft: 0.08 }),
      E([0, 0.52, 0.1], [0.15, 0.13, 0.17], 0xfff1dc, { k: 0.08 }),
      E([0.1, 0.48, 0.2], [0.1, 0.08, 0.13], 0xfff1dc, { k: 0.05 }),
      E([-0.09, 0.46, 0.22], [0.1, 0.09, 0.13], 0xfff1dc, { k: 0.05 }),
    ],
    face: S => [...mouth(S, -0.27, 0.15, 0.12)],
    body: [
      E([0, 0.68, -0.04], [0.46, 0.43, 0.5], 0xfffaf3), ...legs(0xfffaf3, 0x5c4644),
      paint([0.42, 0.82, -0.12], [0.24, 0.26, 0.26], 0x4b3a38, { soft: 0.05 }),
      paint([-0.4, 0.62, -0.32], [0.24, 0.26, 0.22], 0x4b3a38, { soft: 0.05 }),
      paint([-0.36, 0.95, 0.12], [0.14, 0.14, 0.16], 0x4b3a38, { soft: 0.05 }),
      E([0, 0.34, -0.06], [0.16, 0.1, 0.16], PINK, { k: 0.05 }),
      ...path([[0, 0.85, -0.5], [0.08, 0.8, -0.66], [0.13, 0.62, -0.72], [0.1, 0.5, -0.76]], 0.045, 0.035, 0xfffaf3, { k: 0.04 }),
      E([0.1, 0.44, -0.77], [0.08, 0.12, 0.08], 0x4b3a38, { k: 0.04 }),
      ring([0, 0.96, 0.12], 0.4, 0.045, 0xe2452f, { k: 0.01, h: 1.2 }),
      E([0, 0.82, 0.5], [0.12, 0.12, 0.1], 0xffc62e, { k: 0.01 }),
      C([-0.12, 0.74, 0.5], [0.12, 0.74, 0.5], 0.035, 0.035, 0xf0a818, { k: 0.02 }),
    ],
  },
  pig: {
    top: 0.46, eye: [0.25, 0.13, 0.12],
    head: [
      E([0, 0, 0], [0.57, 0.52, 0.47], 0xffb3c0),
      paint([0, 0.5, -0.1], [0.5, 0.3, 0.5], 0xffc6cf, { soft: 0.3, amount: 0.8 }),
      cheeks(0.42, -0.12, 0.28, 0.15),
      C([0, -0.07, 0.4], [0, -0.07, 0.52], 0.19, 0.185, 0xff93a8, { k: 0.07 }),
      { cut: true, k: 0.06, color: hex(0xff93a8), f: p => 0.62 - p[2] },
      E([0.075, -0.07, 0.63], [0.038, 0.07, 0.05], 0xb04a63, { sym: true, cut: true, k: 0.02 }),
      ...path([[0.33, 0.36, 0], [0.42, 0.6, 0.02], [0.45, 0.72, 0.1]], 0.17, 0.05, 0xff9fb1, { sym: true, k: 0.06 }),
      paint([0.41, 0.56, 0.15], [0.1, 0.17, 0.09], 0xf0748e, { sym: true, soft: 0.04, rot: [0.2, 0, -0.25] }),
      E([0, 0.52, 0.06], [0.06, 0.12, 0.06], 0xff93a8, { k: 0.05, rot: [0, 0, 0.4] }),
    ],
    face: S => [...mouth(S, -0.27, 0.12, 0.1)],
    body: [
      E([0, 0.68, -0.04], [0.5, 0.46, 0.5], 0xffb3c0), ...legs(0xffb3c0, 0xd9718a),
      paint([0, 0.6, 0.42], [0.32, 0.32, 0.25], 0xffd0d6, { soft: 0.12 }),
      ...path(Array.from({ length: 22 }, (_, i) => { const a = i * 0.5; return [Math.sin(a) * 0.085, 0.82 + Math.cos(a) * 0.085, -0.5 - i * 0.012]; }), 0.038, 0.026, 0xff93a8, { k: 0.01 }),
    ],
  },
  sheep: {
    top: 0.38, eye: [0.2, 0.02, 0.12],
    head: [
      E([0, -0.05, 0.04], [0.45, 0.47, 0.42], 0xffe0c7),
      cheeks(0.33, -0.16, 0.3, 0.13),
      E([0, -0.17, 0.36], [0.2, 0.14, 0.12], 0xffebda, { k: 0.12 }),
      E([0.55, 0.12, 0], [0.24, 0.11, 0.08], 0xffd3b8, { sym: true, rot: [0, -0.2, -0.25], k: 0.05 }),
      paint([0.57, 0.11, 0.08], [0.17, 0.06, 0.06], PINK, { sym: true, rot: [0, -0.2, -0.25], soft: 0.03 }),
      ...[[0, 0.48, 0.12, 0.25], [0.27, 0.42, 0.12, 0.2], [-0.27, 0.42, 0.12, 0.2], [0.13, 0.36, 0.3, 0.15], [-0.14, 0.37, 0.3, 0.15],
        [0.4, 0.22, -0.03, 0.17], [-0.4, 0.22, -0.03, 0.17], [0, 0.4, -0.2, 0.28], [0.27, 0.25, -0.24, 0.24], [-0.27, 0.25, -0.24, 0.24],
        [0, 0.05, -0.32, 0.27], [0.28, -0.05, -0.24, 0.22], [-0.28, -0.05, -0.24, 0.22], [0.1, 0.64, 0.05, 0.15], [-0.11, 0.62, 0, 0.15]]
        .map(([x, y, z, r]) => E([x, y, z], r, 0xfffcf5, { k: 0.035 })),
    ],
    face: S => [
      E(S(0, -0.1, 0), [0.065, 0.042, 0.035], 0xd9808a, { k: 0.01 }),
      ...path([S(0, -0.13, -0.004), S(0, -0.18, -0.004)], 0.014, 0.014, DARK),
      ...smile(S, -0.175, 0.1, 0.045, DARK, 0.015),
    ],
    body: [
      E([0, 0.72, -0.04], [0.46, 0.4, 0.5], 0xfffcf5),
      ...Array.from({ length: 34 }, (_, i) => {
        const y = 1 - ((i + 0.5) / 34) * 1.75, a = i * 2.39996, r = Math.sqrt(1 - y * y);
        return E([Math.cos(a) * r * 0.42, 0.74 + y * 0.35, -0.04 + Math.sin(a) * r * 0.47], 0.17, 0xfffcf5, { k: 0.035 });
      }),
      ...legs(0xffd9bd, 0x8a6a5c, 0.14),
      E([0, 0.8, -0.58], 0.15, 0xfffcf5, { k: 0.03 }),
    ],
  },
  dog: {
    top: 0.44, eye: [0.215, 0.1, 0.125],
    head: [
      E([0, 0.02, 0], [0.53, 0.5, 0.45], 0xe9a65c),
      paint([0, 0.4, 0.35], [0.09, 0.5, 0.4], 0xfff3e0, { soft: 0.06 }),
      cheeks(0.41, -0.12, 0.26, 0.12),
      E([0.11, -0.19, 0.33], [0.19, 0.17, 0.18], 0xfff3e0, { sym: true, k: 0.1 }),
      E([0, -0.3, 0.28], [0.19, 0.12, 0.16], 0xfff3e0, { k: 0.07 }),
      ...path([[0.33, 0.38, -0.03], [0.44, 0.62, 0], [0.55, 0.66, 0.06], [0.63, 0.5, 0.12]], 0.13, 0.1, 0x9a5a2c, { sym: true, k: 0.05 }),
      paint([0.42, 0.52, 0.13], [0.08, 0.14, 0.07], 0xf0b48a, { sym: true, soft: 0.04, rot: [0, 0, -0.35] }),
      E([0.05, 0.5, 0.1], [0.08, 0.12, 0.1], 0xe9a65c, { k: 0.08, rot: [0, 0, -0.5] }),
      E([-0.06, 0.5, 0.08], [0.08, 0.12, 0.1], 0xe9a65c, { k: 0.08, rot: [0, 0, 0.4] }),
    ],
    face: S => [
      E(S(0, -0.08, 0.02), [0.105, 0.075, 0.07], 0x33221f, { k: 0.01 }),
      ...mouth(S, -0.26, 0.11, 0.12),
      ...brows(S, 0.215, 0.32, 0x9a5a2c),
    ],
    body: [
      E([0, 0.66, -0.04], [0.42, 0.42, 0.46], 0xe9a65c), ...legs(0xe9a65c, 0xfff3e0, 0.155, 0.22),
      paint([0, 0.66, 0.42], [0.27, 0.36, 0.3], 0xfff3e0, { soft: 0.05 }),
      paint([-0.2, 0.95, -0.35], [0.28, 0.26, 0.26], 0x9a5a2c, { soft: 0.04 }),
      ...path([[0, 0.82, -0.42], [0, 1.0, -0.6], [0.02, 1.2, -0.62], [0.04, 1.33, -0.53]], 0.1, 0.07, 0xe9a65c, { k: 0.06 }),
      paint([0.04, 1.36, -0.52], [0.15, 0.16, 0.17], 0xfff3e0, { soft: 0.04 }),
      ring([0, 0.95, 0.1], 0.37, 0.05, 0x2f8fe0, { k: 0.01, h: 1.2 }),
      E([0, 0.82, 0.46], [0.09, 0.09, 0.045], 0xffc62e, { k: 0.01 }),
    ],
  },
  rooster: {
    top: 0.4, eye: [0.2, 0.08, 0.115],
    head: [
      E([0, 0, 0], [0.44, 0.45, 0.4], 0xfff6e2),
      E([0, -0.32, -0.05], [0.42, 0.25, 0.38], 0xffd98c, { k: 0.12, blend: 0.2 }),
      cheeks(0.33, -0.08, 0.24, 0.11),
      E([0, 0.45, 0.2], [0.1, 0.17, 0.14], 0xee3b36, { k: 0.04 }),
      E([0, 0.56, 0.02], [0.11, 0.24, 0.16], 0xee3b36, { k: 0.04 }),
      E([0, 0.47, -0.2], [0.1, 0.2, 0.15], 0xee3b36, { k: 0.04 }),
      E([0.11, 0.48, 0.05], [0.12, 0.17, 0.12], 0xee3b36, { k: 0.04, sym: true, rot: [0, 0, -0.35] }),
      E([0.075, -0.27, 0.36], [0.075, 0.13, 0.065], 0xee3b36, { sym: true, k: 0.03 }),
    ],
    face: () => [
      C([0, -0.02, 0.34], [0, -0.06, 0.56], 0.125, 0.028, 0xffa62b, { k: 0.01 }),
      C([0, -0.12, 0.32], [0, -0.13, 0.47], 0.085, 0.025, 0xf08a1c, { k: 0.01 }),
    ],
    body: [
      E([0, 0.66, 0], [0.44, 0.42, 0.46], 0xfff6e2),
      paint([0, 1.05, 0.05], [0.5, 0.3, 0.5], 0xffd98c, { soft: 0.25 }),
      ...[[-2, 0x1f9e8a], [-1, 0x2f7fd6], [0, 0x17786c], [1, 0x2f7fd6], [2, 0x1f9e8a]].flatMap(([i, c]) =>
        path([[i * 0.07, 0.72, -0.34], [i * 0.13, 1.05, -0.56], [i * 0.19, 1.3 - Math.abs(i) * 0.09, -0.72], [i * 0.24, 1.32 - Math.abs(i) * 0.14, -0.9]], 0.11, 0.085, c, { k: 0.03 })),
      E([0.44, 0.68, -0.05], [0.1, 0.24, 0.32], 0xf28a3c, { sym: true, rot: [0.5, 0, 0.15], k: 0.03 }),
      E([0.47, 0.6, -0.2], [0.08, 0.17, 0.24], 0xd9622b, { sym: true, rot: [0.6, 0, 0.15], k: 0.03 }),
      C([0.18, 0.35, 0.02], [0.18, 0.06, 0.04], 0.05, 0.05, 0xffa62b, { sym: true, k: 0.05 }),
      ...[-0.11, 0, 0.11].map(dx => C([0.18, 0.055, 0.04], [0.18 + dx, 0.045, 0.24], 0.05, 0.045, 0xffa62b, { sym: true, k: 0.03 })),
      { cut: true, k: 0.03, color: hex(0xffa62b), f: p => p[1] },
    ],
  },
};

// ---------- Запекание ----------
const RANGE = 1.6, chunks = [], meta = {};
let offset = 0;
function put(typed) {
  const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  const at = offset;
  chunks.push(b, pad);
  offset += b.length + pad.length;
  return at;
}
for (const [id, a] of Object.entries(animals)) {
  const headF = field(a.head), bodyF = field(a.body);
  const S = (x, y, out = 0) => { // точка на поверхности мордочки
    let z = 1.2;
    for (let i = 0; i < 200; i++) z -= headF([x, y, z]) * 0.6;
    return [x, y, z + out];
  };
  const faceOps = a.face(S), faceF = field(faceOps);
  const whole = p => Math.min(bodyF(p), headF(sub(p, HEAD)), 1e3);
  const bake = (f, lo, hi, cell, shift) => {
    const { verts, tris } = mesh(f, lo, hi, cell);
    if (verts.length > 65535) throw new Error('слишком много вершин');
    const pos = new Int16Array(verts.length * 4), nor = new Int8Array(verts.length * 4), col = new Uint8Array(verts.length * 4);
    verts.forEach((p, i) => {
      const n = norm(gradient(f, p)), c = f(p, true), w = [p[0] + shift[0], p[1] + shift[1], p[2] + shift[2]];
      let occ = 0; // мягкая тень в складках
      for (const [h, k] of [[0.04, 1.1], [0.1, 0.8], [0.2, 0.5], [0.34, 0.3]])
        occ += clamp(h - whole([w[0] + n[0] * h, w[1] + n[1] * h, w[2] + n[2] * h]), 0, h) / h * k;
      const ao = 1 - clamp(occ * 0.22, 0, 0.5);
      for (let j = 0; j < 3; j++) {
        pos[i * 4 + j] = Math.round((p[j] / RANGE) * 32767);
        nor[i * 4 + j] = Math.round(n[j] * 127);
        // тень слегка тёплая, чтобы цвета не серели
        col[i * 4 + j] = Math.round(clamp(c[j] * ao ** [0.75, 1, 1.05][j], 0, 255));
      }
      col[i * 4 + 3] = 255;
    });
    return { v: verts.length, n: tris.length, pos: put(pos), nor: put(nor), col: put(col), idx: put(new Uint16Array(tris)) };
  };
  const [ex, ey, er] = a.eye, eyes = [-1, 1].map(s => {
    const p = S(s * ex, ey), n = norm(gradient(headF, p));
    return { p: p.map(v => +v.toFixed(4)), n: n.map(v => +v.toFixed(4)), r: er };
  });
  meta[id] = {
    top: a.top, eyes,
    head: bake(headF, [-0.95, -0.7, -0.75], [0.95, 0.95, 0.8], 0.036, HEAD),
    face: bake(faceF, [-0.32, -0.55, 0.1], [0.32, 0.45, 0.75], 0.0165, HEAD),
    body: bake(bodyF, [-0.75, -0.08, -1.1], [0.75, 1.55, 0.75], 0.041, [0, 0, 0]),
  };
  const t = meta[id];
  console.log(id, 'треугольников:', (t.head.n + t.face.n + t.body.n) / 3);
}
const out = new URL('../src/models/', import.meta.url);
writeFileSync(new URL('animals.bin', out), Buffer.concat(chunks));
writeFileSync(new URL('animals.json', out), JSON.stringify({ head: HEAD, range: RANGE, animals: meta }));
console.log('animals.bin', (offset / 1024).toFixed(0), 'КБ');
