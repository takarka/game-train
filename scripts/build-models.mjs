// Лепит все модели игры и складывает готовые сетки в src/models.
// После правок в scripts/models: npm run models
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { animals, HEAD } from './models/animals.mjs';
import { loco, props } from './models/props.mjs';
import { clamp, field, gradient, mesh, norm, sub } from './models/sdf.mjs';

const RANGE = 4;
const jobs = [...Object.keys(animals).map(k => ['animals', k]), ...Object.keys(props).map(k => ['props', k]), ['loco', 'loco']];

function bounds(f, box) { // грубый поиск габаритов, чтобы ничего не обрезать
  const lo = [9, 9, 9], hi = [-9, -9, -9], step = box / 32;
  for (let x = -box; x <= box; x += step) for (let y = -box; y <= box; y += step) for (let z = -box; z <= box; z += step)
    if (f([x, y, z]) < step) [x, y, z].forEach((v, i) => { lo[i] = Math.min(lo[i], v - step); hi[i] = Math.max(hi[i], v + step); });
  return [lo, hi];
}
/** Числа рядом похожи, поэтому храним разности: файл заметно меньше. */
function varints(list) {
  const out = [];
  let prev = 0;
  for (const v of list) {
    let d = v - prev;
    prev = v;
    d = d < 0 ? -d * 2 - 1 : d * 2;
    while (d > 127) { out.push((d & 127) | 128); d >>= 7; }
    out.push(d);
  }
  return Buffer.from(out);
}
function bake(f, cell, box, shift = [0, 0, 0], whole = f) {
  const { verts, tris } = mesh(f, ...bounds(f, box), cell);
  if (verts.length > 65535) throw new Error('слишком много вершин');
  const pos = [[], [], []], col = [[], [], []], s = box / 3.2;
  for (const p of verts) {
    const n = norm(gradient(f, p)), c = f(p, true), w = p.map((v, i) => v + shift[i]);
    let occ = 0; // мягкая тень в складках
    for (const [h0, k] of [[0.04, 1.1], [0.1, 0.8], [0.2, 0.5], [0.34, 0.3]]) {
      const h = h0 * Math.max(1, s);
      occ += clamp(h - whole(w.map((v, i) => v + n[i] * h)), 0, h) / h * k;
    }
    const ao = 1 - clamp(occ * 0.22, 0, 0.5);
    for (let j = 0; j < 3; j++) {
      pos[j].push(Math.round((p[j] / RANGE) * 32767));
      col[j].push(Math.round(clamp(c[j] * ao ** [0.75, 1, 1.05][j], 0, 255)) & 254); // тень слегка тёплая
    }
  }
  return { v: verts.length, n: tris.length, data: varints([...pos.flat(), ...col.flat(), ...tris]) };
}
function build([kind, id]) {
  if (kind === 'props') {
    const p = props[id];
    return { parts: { body: bake(field(p.ops), p.cell, 4.4) } };
  }
  const a = kind === 'loco' ? loco : animals[id], headF = field(a.head);
  const S = (x, y, out = 0) => { // точка на поверхности мордочки
    let z = 2.6;
    for (let i = 0; i < 300; i++) z -= headF([x, y, z]) * 0.6;
    return [x, y, z + out];
  };
  const faceF = field(a.face(S)), [ex, ey, er] = a.eye;
  const eyes = [-1, 1].map(s => {
    const p = S(s * ex, ey);
    return { p: p.map(v => +v.toFixed(4)), n: norm(gradient(headF, p)).map(v => +v.toFixed(4)), r: er };
  });
  if (kind === 'loco') return { eyes, parts: { head: bake(headF, 0.055, 3.4), face: bake(faceF, 0.026, 3.4) } };
  const bodyF = field(a.body), whole = p => Math.min(bodyF(p), headF(sub(p, HEAD)));
  return { eyes, top: a.top, parts: { head: bake(headF, 0.04, 1.6, HEAD, whole), face: bake(faceF, 0.019, 1.6, HEAD, whole), body: bake(bodyF, 0.046, 1.7, [0, 0, 0], whole) } };
}

if (!isMainThread) parentPort.on('message', i => parentPort.postMessage([i, build(jobs[i])]));
else {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(jobs.length, availableParallelism()) }, () => new Promise((ok, fail) => {
    const w = new Worker(new URL(import.meta.url));
    const go = () => next < jobs.length ? w.postMessage(next++) : (w.terminate(), ok());
    w.on('message', ([i, r]) => { results[i] = r; go(); });
    w.on('error', fail);
    go();
  })));
  const info = { head: HEAD, range: RANGE, animals: {}, props: {}, loco: null }, chunks = [];
  let at = 0;
  results.forEach((r, i) => {
    const [kind, id] = jobs[i], parts = {};
    for (const [name, { v, n, data }] of Object.entries(r.parts)) {
      parts[name] = { v, n, at };
      chunks.push(Buffer.from(data));
      at += data.length;
    }
    const m = { ...parts, ...(r.eyes && { eyes: r.eyes }), ...(r.top && { top: r.top }) };
    if (kind === 'loco') info.loco = m; else info[kind][id] = kind === 'props' ? m.body : m;
    console.log(id.padEnd(11), Object.values(r.parts).reduce((s, p) => s + p.n / 3, 0), 'треугольников');
  });
  const out = new URL('../src/models/', import.meta.url);
  writeFileSync(new URL('models.bin', out), Buffer.concat(chunks));
  writeFileSync(new URL('models.json', out), JSON.stringify(info));
  console.log('models.bin', (at / 1024).toFixed(0), 'КБ');
}
