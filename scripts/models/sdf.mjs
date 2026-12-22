// Формы, их плавное слияние и построение сетки
// ---------- Вектора и формы ----------
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const hex = c => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function invRot([x, y, z]) { // мир → локальные координаты формы, повороты X·Y·Z
  const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  const m = [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
  return p => [m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]];
}
export const ellipsoid = (q, r) => {
  const k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]);
  const k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
/** Эллипсоид. o: k — плавность слияния, sym — отразить по x, rot, cut — вырезать, paint — только красить */
export const E = (c, r, color, o = {}) => {
  const rr = typeof r === 'number' ? [r, r, r] : r, R = o.rot && invRot(o.rot);
  return { ...o, color: hex(color), f: p => { const q = sub(p, c); return ellipsoid(R ? R(q) : q, rr); } };
};
/** Капсула-конус от a до b */
export const C = (a, b, ra, rb, color, o = {}) => {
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
export const path = (raw, ra, rb, color, o = {}) => (raw.length > 2 && raw.length < 6 ? spline(raw) : raw).slice(1).map((p, i, rest) => {
  const pts = [raw[0], ...rest], n = rest.length;
  return C(pts[i], p, ra + ((rb - ra) * i) / n, ra + ((rb - ra) * (i + 1)) / n, color, { k: 0.02, ...o });
});
export const ring = (c, R, r, color, o = {}) => ({ ...o, color: hex(color), f: p => {
  const q = sub(p, c);
  return Math.hypot(Math.hypot(q[0], q[2] / (o.sz ?? 1)) - R, q[1] / (o.h ?? 1)) * 0.8 - r;
} });
export const paint = (c, r, color, o = {}) => E(c, r, color, { soft: 0.05, ...o, paint: true });

export function field(ops) {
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
export const gradient = (f, p, e = 0.004) => [
  f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
  f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
  f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])].map(v => v / (2 * e));

// ---------- Сетка (surface nets) ----------
export function mesh(f, lo, hi, cell) {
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

/** Скруглённый ящик: h — полуразмеры, r — радиус углов */
export const B = (c, h, r, color, o = {}) => {
  const R = o.rot && invRot(o.rot);
  return { ...o, color: hex(color), f: p => {
    let q = sub(p, c);
    if (R) q = R(q);
    const d = q.map((v, i) => Math.abs(v) - h[i] + r);
    return Math.hypot(Math.max(d[0], 0), Math.max(d[1], 0), Math.max(d[2], 0)) + Math.min(Math.max(...d), 0) - r;
  } };
};
/** Скруглённый цилиндр вдоль оси axis (0 — x, 1 — y, 2 — z) */
export const D = (c, axis, R, half, r, color, o = {}) => ({ ...o, color: hex(color), f: p => {
  const q = sub(p, c), u = axis === 0 ? 1 : 0, w = axis === 2 ? 1 : 2;
  const a = Math.hypot(q[u], q[w]) - R + r, b = Math.abs(q[axis]) - half + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
} });
