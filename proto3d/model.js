/* Процедурная 3D-модель человека: скелет из суставов, позы в градусах, подсветка мышц.
   Уровни детализации: 'lo' (манекен), 'hi' (отдельные мышцы), 'real' (тело с ригом из assets/body.glb, см. real.js)
   и 'muscle' (экорше: мышцы, сухожилия и кости из assets/muscles*.glb, см. muscle.js). Без личных данных. */
import * as THREE from 'three';

const D = Math.PI / 180;
const V3 = THREE.Vector3, Q = THREE.Quaternion;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const band = (lo, hi, x, e = 0.02) => sm(lo - e, lo + e, x) * (1 - sm(hi - e, hi + e, x));
const spow = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);

export const COLORS = { skin: 0xd9cec1, under: 0xc6baab, muscle: 0xe0d5c8, red: 0xe2353f };

/* Группы мышц: детальные и соответствие простым */
export const GROUPS_LO = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'quads', 'hams'];
export const HI_TO_LO = {
  pecs: 'chest', deltFront: 'shoulders', deltMid: 'shoulders', deltRear: 'shoulders',
  biceps: 'arms', triceps: 'arms', forearms: 'arms', traps: 'back', lats: 'back', rhomboids: 'back',
  erectors: 'back', abs: 'core', obliques: 'core', gluteMax: 'glutes', gluteMed: 'glutes',
  quads: 'quads', hams: 'hams', adductors: null, calves: null,
};
export const GROUPS_HI = Object.keys(HI_TO_LO);

/* Размеры скелета, м (рост ~1.84) */
export const DIM = {
  pelvisY: 0.98, spine: 0.12, chest: 0.18, neck: [0, 0.255, -0.005], head: [0, 0.095, 0.015],
  clav: [0.025, 0.215, 0.02], shoulder: [0.175, -0.005, -0.02], upperArm: 0.30, forearm: 0.265,
  hip: [0.092, -0.03, 0], thigh: 0.45, shin: 0.42, sole: 0.078,
  grip: [-0.03, -0.074, 0], // центр хвата относительно запястья (левая рука)
  shoulderY: 0.515,         // плечевой сустав над тазом
  back: 0.15, seat: 0.125, thighTop: 0.057, // до подушек: спина за линией таза, сиденье под тазом, валик над бедром
};

/* ---------- геометрия: «лофт» из сечений-суперэллипсов ---------- */
// ключ сечения: [t, cx, cz, r(+x), r(-x), r(+z), r(-z), n]
function K(t, rx, rf, rb = rf, cx = 0, cz = 0, n = 2) {
  const [ro, ri] = Array.isArray(rx) ? rx : [rx, rx];
  return [t, cx, cz, ro, ri, rf, rb, n];
}
function cr(keys, i, f) {
  const N = keys.length, p0 = keys[Math.max(i - 1, 0)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(i + 2, N - 1)];
  return p1.map((b, k) => {
    const a = p0[k], c = p2[k], d = p3[k];
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  });
}
// гладкая функция u∈[0,1] из числа / массива опорных значений
function cv(x) {
  if (typeof x === 'function') return x;
  if (typeof x === 'number') return () => x;
  const n = x.length - 1, keys = x.map(v => [v]);
  return u => { const s = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(s)); return cr(keys, i, s - i)[0]; };
}

class Loft {
  constructor(keys, { sub = 3, seg = 24, cap0, cap1, swap = false } = {}) {
    const N = keys.length, R = [];
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < sub; j++) R.push(cr(keys, i, j / sub));
    R.push(keys[N - 1].slice());
    const dir = Math.sign(keys[N - 1][0] - keys[0][0]);
    const mean = k => (k[3] + k[4] + k[5] + k[6]) / 4;
    const c0 = cap0 ?? mean(keys[0]) * 0.9, c1 = cap1 ?? mean(keys[N - 1]) * 0.9;
    const cap = (k, len, s) => [18, 36, 54, 72].map(f => {
      const q = k.slice(), c = Math.cos(f * D); q[0] = k[0] + s * len * Math.sin(f * D);
      for (let i = 3; i < 7; i++) q[i] *= c; return q;
    });
    const pole = (k, len, s) => { const q = k.slice(); q[0] = k[0] + s * len; q[3] = q[4] = q[5] = q[6] = 0; return q; };
    this.rings = [pole(keys[0], c0, -dir), ...cap(keys[0], c0, -dir).reverse(), ...R,
      ...cap(keys[N - 1], c1, dir), pole(keys[N - 1], c1, dir)];
    this.seg = seg; this.swap = swap; this.dir = dir;
  }
  ringAt(t) {
    const R = this.rings, d = this.dir; let i = 0;
    while (i < R.length - 2 && (R[i + 1][0] - t) * d < 0) i++;
    const a = R[i], b = R[i + 1], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
    return a.map((v, k) => v + (b[k] - v) * f);
  }
  static pt(r, th, o) {
    const c = Math.cos(th), s = Math.sin(th), e = 2 / r[7];
    return o.set(r[1] + (c >= 0 ? r[3] : r[4]) * spow(c, e), r[0], r[2] + (s >= 0 ? r[5] : r[6]) * spow(s, e));
  }
  point(t, th, o) { return Loft.pt(this.ringAt(t), th, o); }
  normal(t, th, o) {
    const p = this.point(t, th, new V3()), a = this.point(t + 1e-3, th, new V3()).sub(p), b = this.point(t, th + 0.02, new V3()).sub(p);
    return o.crossVectors(a, b).normalize();
  }
  // paint(t, thDeg) → {группа: вес} для простого уровня
  geometry(paint) {
    const R = this.rings, S = this.seg, n = R.length, pos = [], idx = [], par = [], v = new V3();
    const push = (r, th) => { Loft.pt(r, th, v); this.swap ? pos.push(v.x, v.z, v.y) : pos.push(v.x, v.y, v.z); par.push(r[0], th / D); };
    push(R[0], 0);
    for (let i = 1; i < n - 1; i++) for (let j = 0; j < S; j++) push(R[i], j / S * 2 * Math.PI);
    push(R[n - 1], 0);
    const last = pos.length / 3 - 1, at = (i, j) => 1 + (i - 1) * S + (j % S);
    for (let j = 0; j < S; j++) idx.push(0, at(1, j), at(1, j + 1));
    for (let i = 1; i < n - 2; i++) for (let j = 0; j < S; j++) {
      const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
    for (let j = 0; j < S; j++) idx.push(last, at(n - 2, j + 1), at(n - 2, j));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); fixWinding(g); g.computeVertexNormals();
    if (paint) {
      const w = {}, nv = pos.length / 3;
      for (let i = 0; i < nv; i++) {
        const o = paint(par[i * 2], par[i * 2 + 1]);
        for (const k in o) if (o[k] > 0.003) (w[k] ??= new Float32Array(nv))[i] = o[k];
      }
      g.userData.w = w;
    }
    return g;
  }
}
function fixWinding(g) {
  const p = g.attributes.position, ix = g.index.array, a = new V3(), b = new V3(), c = new V3(); let vol = 0;
  g.computeBoundingBox(); const ctr = g.boundingBox.getCenter(new V3());
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]).sub(ctr); b.fromBufferAttribute(p, ix[i + 1]).sub(ctr); c.fromBufferAttribute(p, ix[i + 2]).sub(ctr);
    vol += a.dot(b.cross(c));
  }
  if (vol < 0) flip(g);
}
function flip(g) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
function mirror(g0) {
  const g = g0.clone(); g.userData = g0.userData;
  for (const n of ['position', 'normal']) { const a = g.attributes[n]; if (a) for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); }
  flip(g); return g;
}
function merge(list) {
  const names = Object.keys(list[0].attributes), out = new THREE.BufferGeometry(), idx = []; let off = 0;
  for (const g of list) { for (const i of g.index.array) idx.push(i + off); off += g.attributes.position.count; }
  for (const n of names) {
    const sz = list[0].attributes[n].itemSize, arr = new (list[0].attributes[n].array.constructor)(off * sz); let o = 0;
    for (const g of list) { arr.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(arr, sz));
  }
  out.setIndex(idx); return out;
}

/* Мышца-накладка на поверхности лофта: пласт (a0..a1) или брюшко (c ± hw) */
function patch(L, o) {
  const nu = o.nu || 16, nv = o.nv || 10, sink = o.sink ?? 0.006;
  let fa0, fa1, fh;
  if (o.c != null) {
    const g = Math.log(0.5) / Math.log(o.pk ?? 0.45), tend = o.tend ?? 0.4, c = cv(o.c);
    const B = u => Math.pow(Math.sin(Math.PI * Math.pow(u, g)), 0.75);
    const W = u => o.hw * (tend + (1 - tend) * Math.pow(B(u), 0.6));
    fa0 = u => c(u) - W(u); fa1 = u => c(u) + W(u); fh = u => o.h * Math.pow(B(u), 0.9);
  } else { fa0 = cv(o.a0); fa1 = cv(o.a1); fh = cv(o.h); }
  const ku = o.ku ?? 0.32, kv = o.kv ?? 0.32, edge = (x, k) => Math.sin(0.5 * Math.PI * clamp(Math.min(x, 1 - x) / k, 0, 1));
  const pos = [], idx = [], P = new V3(), Nn = new V3(), lift = o.lift ?? 0.0015; let flipIt = false;
  // сетка с «юбкой»: крайний ряд уходит под поверхность, чтобы край мышцы был чётким
  for (let i = -1; i <= nu + 1; i++) {
    const u = clamp(i / nu, 0, 1), t = o.t0 + (o.t1 - o.t0) * u, A0 = fa0(u), A1 = fa1(u);
    for (let j = -1; j <= nv + 1; j++) {
      const v = clamp(j / nv, 0, 1), th = (A0 + (A1 - A0) * v) * D, skirt = i < 0 || i > nu || j < 0 || j > nv;
      const hh = o.c != null ? fh(u) * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)) : fh(u) * edge(u, ku) * edge(v, kv);
      L.point(t, th, P); L.normal(t, th, Nn); P.addScaledVector(Nn, skirt ? -sink : hh + lift); pos.push(P.x, P.y, P.z);
    }
    if (i === 0) flipIt = ((o.t1 - o.t0) * (A1 - A0)) < 0;
  }
  const at = (i, j) => (i + 1) * (nv + 3) + j + 1;
  for (let i = -1; i <= nu; i++) for (let j = -1; j <= nv; j++) {
    const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j), d = at(i + 1, j + 1);
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); if (flipIt) flip(g); g.computeVertexNormals(); return g;
}

/* ---------- форма тела (левая сторона; правая — зеркало) ---------- */
const SHAPE = {
  torso: { seg: 40, sub: 4, cap0: 0.05, cap1: 0.015, keys: [
    K(0.90, 0.160, 0.088, 0.104, 0, 0, 2.3), K(0.95, 0.174, 0.094, 0.117, 0, 0, 2.3), K(1.00, 0.172, 0.099, 0.115, 0, 0, 2.3),
    K(1.06, 0.160, 0.103, 0.104, 0, 0, 2.3), K(1.13, 0.145, 0.100, 0.093, 0, 0, 2.3), K(1.21, 0.150, 0.102, 0.098, 0, 0, 2.4),
    K(1.30, 0.158, 0.106, 0.107, 0, 0, 2.5), K(1.38, 0.167, 0.113, 0.113, 0, 0, 2.5), K(1.45, 0.168, 0.111, 0.115, 0, 0, 2.5),
    K(1.50, 0.158, 0.096, 0.104, 0, 0, 2.4), K(1.535, 0.118, 0.074, 0.087, 0, 0, 2.2), K(1.555, 0.07, 0.06, 0.068, 0, 0, 2)] },
  neck: { seg: 18, sub: 2, keys: [K(-0.06, 0.068, 0.058, 0.066, 0, -0.008), K(0.03, 0.056, 0.054, 0.056), K(0.10, 0.054, 0.053, 0.054, 0, 0.01)] },
  head: { seg: 26, sub: 3, cap0: 0.012, cap1: 0.024, keys: [
    K(-0.03, 0.03, 0.03, 0.028, 0, 0.05), K(-0.008, 0.051, 0.052, 0.046, 0, 0.037, 2.1), K(0.025, 0.066, 0.074, 0.066, 0, 0.023, 2.2), K(0.065, 0.074, 0.09, 0.086, 0, 0.012, 2.1),
    K(0.115, 0.078, 0.098, 0.095, 0, 0.006), K(0.16, 0.075, 0.094, 0.094, 0, 0.002), K(0.19, 0.06, 0.077, 0.08)] },
  uarm: { seg: 22, cap0: 0.055, keys: [
    K(0, [0.054, 0.05], 0.058), K(-0.06, [0.054, 0.048], 0.056), K(-0.13, [0.048, 0.046], 0.054),
    K(-0.20, 0.042, 0.047, 0.048), K(-0.26, 0.038, 0.041), K(-0.30, 0.037, 0.039)] },
  farm: { seg: 20, cap1: 0.014, keys: [
    K(0, 0.034, 0.036), K(-0.05, [0.043, 0.042], 0.043, 0.04), K(-0.11, 0.04, 0.04, 0.037),
    K(-0.19, [0.029, 0.028], 0.033, 0.03), K(-0.25, 0.022, 0.029, 0.027), K(-0.265, 0.021, 0.027, 0.026)] },
  thigh: { seg: 26, cap0: 0.075, keys: [
    K(0.02, [0.088, 0.084], 0.088, 0.096, 0.002, -0.004, 2.1), K(-0.08, [0.089, 0.082], 0.09, 0.093, 0.002, -0.002, 2.1),
    K(-0.18, [0.081, 0.074], 0.086, 0.082), K(-0.28, [0.069, 0.064], 0.075, 0.07), K(-0.37, [0.058, 0.055], 0.064, 0.059),
    K(-0.45, 0.053, 0.057, 0.054)] },
  shin: { seg: 22, keys: [
    K(0, 0.051, 0.055, 0.052), K(-0.07, [0.054, 0.052], 0.05, 0.063), K(-0.15, [0.052, 0.05], 0.045, 0.067),
    K(-0.24, [0.041, 0.039], 0.039, 0.051), K(-0.33, 0.031, 0.034, 0.037), K(-0.40, 0.028, 0.032), K(-0.42, 0.029, 0.033, 0.031)] },
  foot: { seg: 18, sub: 2, swap: true, cap0: 0.02, cap1: 0.025, keys: [
    K(-0.05, 0.028, 0.035, 0.035, 0, -0.045, 2.6), K(0, 0.034, 0.047, 0.04, 0, -0.04, 2.6), K(0.06, 0.04, 0.038, 0.032, 0, -0.048, 2.6),
    K(0.12, [0.046, 0.044], 0.026, 0.026, 0.003, -0.054, 2.6), K(0.165, [0.045, 0.043], 0.018, 0.02, 0.004, -0.06, 2.6),
    K(0.185, 0.039, 0.015, 0.016, 0.004, -0.064, 2.6)] },
  palm: { seg: 14, sub: 2, cap0: 0.012, cap1: 0.008, keys: [K(0.005, 0.017, 0.026, 0.025, 0, 0, 2.4), K(-0.04, 0.016, 0.04, 0.036, 0, 0.002, 2.6), K(-0.09, 0.013, 0.042, 0.04, 0, 0, 2.6)] },
  fing1: { seg: 12, sub: 1, cap0: 0.009, cap1: 0.008, keys: [K(0, 0.012, 0.04, 0.039, 0, 0, 2.5), K(-0.045, 0.0105, 0.037, 0.036, 0, 0, 2.5)] },
  fing2: { seg: 12, sub: 1, cap0: 0.008, cap1: 0.014, keys: [K(0, 0.0105, 0.037, 0.036, 0, 0, 2.5), K(-0.04, 0.009, 0.031, 0.028, 0, 0, 2.3)] },
  thumb: { seg: 10, sub: 1, cap0: 0.01, cap1: 0.01, keys: [K(0, 0.012, 0.012), K(-0.055, 0.0095, 0.0095)] },
};

/* Раскраска простого уровня: (t, угол°) → веса групп. Угол: 0 — наружу(+X), 90 — вперёд */
const PAINT = {
  torso: (t, a) => { const F = Math.sin(a * D); return {
    chest: band(1.33, 1.5, t) * sm(0.15, 0.5, F), back: band(1.07, 1.54, t) * sm(0.1, 0.45, -F),
    core: band(0.93, 1.31, t) * sm(-0.15, 0.35, F), glutes: band(0.86, 1.05, t) * sm(0.05, 0.45, -F) }; },
  uarm: t => { const s = sm(-0.15, -0.11, t); return { shoulders: s, arms: 1 - s }; },
  farm: () => ({ arms: 1 }),
  thigh: (t, a) => { const F = Math.sin(a * D); return { quads: band(-0.43, -0.03, t) * sm(-0.05, 0.3, F), hams: band(-0.43, -0.06, t) * sm(-0.05, 0.3, -F) }; },
};

/* Мышцы детального уровня (левая сторона). c/hw — брюшко, a0/a1 — пласт; углы в градусах */
const MUSCLES = {
  torso: [
    { g: 'pecs', t0: 1.335, t1: 1.508, a0: 86.5, a1: [60, 30, 10, 16], h: 0.013, ku: 0.35, kv: 0.35 },
    { g: 'abs', t0: 0.93, t1: 1.066, a0: 88, a1: [79, 70, 68], h: 0.008, nu: 10, nv: 6, ku: 0.3, kv: 0.3 },
    { g: 'abs', t0: 1.073, t1: 1.153, a0: 88, a1: 68, h: 0.010, nu: 8, nv: 6, ku: 0.3, kv: 0.3 },
    { g: 'abs', t0: 1.160, t1: 1.240, a0: 88, a1: 67, h: 0.010, nu: 8, nv: 6, ku: 0.3, kv: 0.3 },
    { g: 'abs', t0: 1.247, t1: 1.326, a0: 88, a1: [67, 71], h: 0.009, nu: 8, nv: 6, ku: 0.3, kv: 0.3 },
    { g: 'obliques', t0: 1.05, t1: 1.315, a0: [63, 63, 61], a1: [-30, -18, -6], h: 0.009 },
    { g: 'lats', t0: 1.11, t1: 1.46, a0: [-71, -69, -62, -26], a1: [-48, -22, 4, 14], h: 0.014 },
    { g: 'erectors', t0: 0.99, t1: 1.30, a0: -88.5, a1: -74, h: 0.010, kv: 0.35 },
    { g: 'traps', t0: 1.27, t1: 1.558, a0: -88.5, a1: [-86, -79, -64, -38, -30], h: 0.011 },
    { g: 'rhomboids', t0: 1.345, t1: 1.475, a0: [-70, -60, -50], a1: [-42, -34, -28], h: 0.010, nu: 10, nv: 8, ku: 0.3, kv: 0.3 },
    { g: 'gluteMax', t0: 0.872, t1: 1.045, a0: -87, a1: [-28, -8, -12, -36], h: 0.016, ku: 0.45, kv: 0.4 },
    { g: 'gluteMed', t0: 1.0, t1: 1.098, a0: [-34, -44], a1: [36, 28], h: 0.009, nu: 10, ku: 0.3 },
  ],
  uarm: [
    { g: 'deltMid', t0: 0.048, t1: -0.165, c: 0, hw: 38, h: 0.013, pk: 0.35, tend: 0.5 },
    { g: 'deltFront', t0: 0.045, t1: -0.155, c: [76, 58, 28], hw: 34, h: 0.012, pk: 0.35, tend: 0.45 },
    { g: 'deltRear', t0: 0.045, t1: -0.155, c: [-76, -58, -28], hw: 34, h: 0.012, pk: 0.35, tend: 0.45 },
    { g: 'biceps', t0: -0.06, t1: -0.30, c: [100, 96, 93], hw: 54, h: 0.013, pk: 0.5 },
    { g: 'triceps', t0: -0.05, t1: -0.275, c: [-128, -120, -108], hw: 40, h: 0.012, pk: 0.4 },
    { g: 'triceps', t0: -0.09, t1: -0.265, c: [-46, -56, -76], hw: 33, h: 0.011, pk: 0.4 },
  ],
  farm: [
    { g: 'forearms', t0: 0.025, t1: -0.2, c: [58, 70, 82], hw: 36, h: 0.009, pk: 0.3 },
    { g: 'forearms', t0: 0, t1: -0.215, c: [174, 168, 162], hw: 54, h: 0.009, pk: 0.3 },
    { g: 'forearms', t0: 0, t1: -0.215, c: [-22, -26, -30], hw: 46, h: 0.008, pk: 0.3 },
  ],
  thigh: [
    { g: 'quads', t0: -0.03, t1: -0.42, c: [86, 90, 92], hw: 30, h: 0.012, pk: 0.45 },
    { g: 'quads', t0: -0.08, t1: -0.43, c: [20, 26, 40], hw: 33, h: 0.012, pk: 0.5 },
    { g: 'quads', t0: -0.19, t1: -0.445, c: [152, 146, 134], hw: 28, h: 0.014, pk: 0.62 },
    { g: 'hams', t0: -0.06, t1: -0.44, c: [-62, -58, -48], hw: 30, h: 0.012, pk: 0.45 },
    { g: 'hams', t0: -0.06, t1: -0.44, c: [-122, -126, -134], hw: 30, h: 0.012, pk: 0.45 },
    { g: 'adductors', t0: -0.01, t1: -0.34, c: [184, 190, 180], hw: 30, h: 0.010, pk: 0.3 },
  ],
  shin: [
    { g: 'calves', t0: 0.02, t1: -0.23, c: [-130, -124, -112], hw: 36, h: 0.012, pk: 0.4 },
    { g: 'calves', t0: 0.02, t1: -0.21, c: [-52, -58, -70], hw: 34, h: 0.011, pk: 0.4 },
  ],
};

/* ---------- позы ---------- */
export const REST = {
  shoulderL: [0, 7, 0], shoulderR: [0, 7, 0], elbowL: 8, elbowR: 8, gripL: 0.3, gripR: 0.3,
};
/* Линейная смесь двух поз (числа, массивы, вложенные объекты) */
export function lerpPose(a, b, t) {
  if (a == null) return b; if (b == null) return a;
  if (typeof a === 'number') return typeof b === 'number' ? a + (b - a) * t : a;
  if (Array.isArray(a)) return a.map((v, i) => lerpPose(v, Array.isArray(b) ? b[i] : b, t));
  if (typeof a === 'object') { const o = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) o[k] = lerpPose(a[k], b[k], t); return o; }
  return a;
}
const Z3 = [0, 0, 0];
const A3 = v => v == null ? Z3 : typeof v === 'number' ? [v, 0, 0] : [v[0] || 0, v[1] || 0, v[2] || 0];
const XAXIS = new V3(1, 0, 0);

export class Human {
  constructor() {
    this.group = new THREE.Group();
    this.detail = 'lo'; this.active = new Set();
    this.matBase = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
    this.matHi = {}; this.baseMeshes = []; this.hiMeshes = [];
    this.hi = null; // строится при первом включении детального уровня
    this.real = null; // реалистичное тело — загружается по требованию (loadReal)
    this.muscle = null; // экорше — загружается по требованию (loadMuscle)
    this._bones(); this._body();
    this.proto = { J: this.joints, dim: DIM, grip: (S, s, g) => { const h = this.hands[S]; h.f1.rotation.z = -s * g * 80 * D; h.f2.rotation.z = -s * g * 95 * D; h.th.rotation.set(-40 * D, 0, -s * g * 45 * D); } };
    this.setPose(REST); this._paint();
  }
  get rig() { return this[this.detail]?.mesh ? this[this.detail] : this.proto; }
  get dim() { return this.rig.dim; }

  /* Загрузка реалистичного тела (один раз). После неё доступен setDetail('real') */
  async loadReal(base) {
    if (!this.real) {
      this._loading ??= import('./real.js').then(m => m.loadReal(base));
      this.real = await this._loading; this.real.group.visible = false; this.group.add(this.real.group);
    }
    return this.real;
  }
  /* Загрузка экорше; lod: 'std' | 'hi'. В памяти держится один вариант */
  async loadMuscle(base, lod = 'std') {
    if (this.muscle && this.muscle.lod !== lod) { this.group.remove(this.muscle.group); this.muscle.dispose(); this.muscle = this._loadingM = null; if (this.detail === 'muscle') this.setDetail('hi'); }
    if (!this.muscle) {
      const job = this._loadingM?.lod === lod ? this._loadingM : this._loadingM = Object.assign(import('./muscle.js').then(m => m.loadMuscle(base, lod)), { lod });
      const rig = await job; if (this._loadingM !== job) return null;      // пока грузилось, выбрали другой вариант
      if (!this.muscle) { this.muscle = rig; rig.group.visible = false; this.group.add(rig.group); this.setPose(REST, rig); rig.calibrate(); }   // длины мышц стоя — эталон
    }
    return this.muscle;
  }

  _bones() {
    const J = this.joints = {}, mk = (n, parent, p) => { const b = new THREE.Bone(); b.name = n; b.position.set(p[0], p[1], p[2]); parent.add(b); return J[n] = b; };
    mk('pelvis', this.group, [0, DIM.pelvisY, 0]);
    mk('spine', J.pelvis, [0, DIM.spine, 0]); mk('chest', J.spine, [0, DIM.chest, 0]);
    mk('neck', J.chest, DIM.neck); mk('head', J.neck, DIM.head);
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const mx = p => [p[0] * s, p[1], p[2]];
      mk('clav' + S, J.chest, mx(DIM.clav)); mk('shoulder' + S, J['clav' + S], mx(DIM.shoulder));
      mk('elbow' + S, J['shoulder' + S], [0, -DIM.upperArm, 0]); mk('wrist' + S, J['elbow' + S], [0, -DIM.forearm, 0]);
      mk('hip' + S, J.pelvis, mx(DIM.hip)); mk('knee' + S, J['hip' + S], [0, -DIM.thigh, 0]); mk('ankle' + S, J['knee' + S], [0, -DIM.shin, 0]);
      J['shoulder' + S].rotation.order = J['hip' + S].rotation.order = 'XZY';
    }
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton([J.pelvis, J.spine, J.chest]);
  }

  _skinned(geo, mat) {
    const p = geo.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const y = p.getY(i), w1 = sm(1.03, 1.17, y), w2 = sm(1.21, 1.35, y);
      si.set([0, 1, 2, 0], i * 4); sw.set([1 - w1, w1 * (1 - w2), w2, 0], i * 4);
    }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    const m = new THREE.SkinnedMesh(geo, mat); m.frustumCulled = false; this.group.add(m); m.bind(this.skeleton, new THREE.Matrix4()); return m;
  }

  _base(parent, geo, pos) {
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const m = parent ? new THREE.Mesh(geo, this.matBase) : this._skinned(geo, this.matBase);
    if (parent) { parent.add(m); if (pos) m.position.set(pos[0], pos[1], pos[2]); }
    this.baseMeshes.push(m); return m;
  }

  _body() {
    const J = this.joints, L = this.lofts = {};
    for (const k in SHAPE) L[k] = new Loft(SHAPE[k].keys, SHAPE[k]);
    const G = {}; for (const k in L) G[k] = L[k].geometry(PAINT[k]);
    this._base(null, G.torso); this._base(J.neck, G.neck); this._base(J.head, G.head);
    // нос и уши — ориентир «где лицо»
    const nose = new THREE.SphereGeometry(1, 10, 8); nose.scale(0.013, 0.022, 0.016); nose.translate(0, 0.075, 0.103);
    const ear = new THREE.SphereGeometry(1, 8, 6); ear.scale(0.008, 0.026, 0.016); ear.translate(0.076, 0.085, 0.0);
    this._base(J.head, nose); this._base(J.head, ear); this._base(J.head, mirror(ear));
    this.hands = {};
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const g = k => s > 0 ? G[k] : mirror(G[k]);
      this._base(J['shoulder' + S], g('uarm')); this._base(J['elbow' + S], g('farm'));
      this._base(J['hip' + S], g('thigh')); this._base(J['knee' + S], g('shin')); this._base(J['ankle' + S], g('foot'));
      const w = J['wrist' + S]; this._base(w, g('palm'));
      const f1 = new THREE.Group(); f1.position.set(0, -0.092, 0); w.add(f1); this._base(f1, g('fing1'));
      const f2 = new THREE.Group(); f2.position.set(0, -0.045, 0); f1.add(f2); this._base(f2, g('fing2'));
      const th = new THREE.Group(); th.position.set(-0.004 * s, -0.022, 0.03); w.add(th); this._base(th, g('thumb'));
      this.hands[S] = { f1, f2, th, s };
    }
  }

  _buildHi() {
    const J = this.joints, L = this.lofts, hi = this.hi = [];
    const mat = g => this.matHi[g] ??= new THREE.MeshStandardMaterial({ color: COLORS.muscle, roughness: 0.7, metalness: 0 });
    const byGroup = part => { const o = {}; for (const m of MUSCLES[part]) (o[m.g] ??= []).push(patch(L[part], m)); for (const g in o) o[g] = merge(o[g]); return o; };
    const T = byGroup('torso');
    for (const g in T) { const m = this._skinned(merge([T[g], mirror(T[g])]), mat(g)); hi.push(m); }
    const limb = { uarm: 'shoulder', farm: 'elbow', thigh: 'hip', shin: 'knee' };
    for (const part in limb) {
      const P = byGroup(part);
      for (const g in P) for (const [S, s] of [['L', 1], ['R', -1]]) {
        const m = new THREE.Mesh(s > 0 ? P[g] : mirror(P[g]), mat(g)); J[limb[part] + S].add(m); hi.push(m);
      }
    }
  }

  /* 'lo' — манекен, 'hi' — отдельные мышцы, 'real' — реалистичное тело (после loadReal), 'muscle' — экорше (после loadMuscle) */
  setDetail(d) {
    this.detail = (d === 'real' || d === 'muscle') && this[d] ? d : d === 'hi' ? 'hi' : 'lo';
    const real = this.detail === 'real' || this.detail === 'muscle';
    if (this.detail === 'hi' && !this.hi) this._buildHi();
    if (this.hi) for (const m of this.hi) m.visible = this.detail === 'hi';
    for (const m of this.baseMeshes) m.visible = !real;
    for (const k of ['real', 'muscle']) if (this[k]) this[k].group.visible = this[k].mesh.visible = this.detail === k;
    this._paint(); if (this.pose) this.setPose(this.pose);
  }

  /* groups: массив имён (детальных и/или простых) либо {lo:[...], hi:[...]} */
  highlight(groups) {
    this.hl = groups || []; this._paint();
  }

  _paint() {
    const hl = this.hl || [], lo = new Set(), hi = new Set();
    const src = Array.isArray(hl) ? { lo: hl, hi: hl } : hl;
    for (const g of src.lo || []) { if (GROUPS_LO.includes(g)) lo.add(g); else if (Array.isArray(hl) && HI_TO_LO[g]) lo.add(HI_TO_LO[g]); }
    for (const g of src.hi || []) if (g in HI_TO_LO) hi.add(g);
    for (const k of ['real', 'muscle']) if (this[k]) this[k].highlight(this.detail === k ? [...hi] : []);
    if (this.detail === 'real' || this.detail === 'muscle') return;
    const isHi = this.detail === 'hi', base = new THREE.Color(isHi ? COLORS.under : COLORS.skin), red = new THREE.Color(COLORS.red), c = new THREE.Color();
    for (const m of this.baseMeshes) {
      const col = m.geometry.attributes.color, w = m.geometry.userData.w, act = !isHi && w ? Object.keys(w).filter(k => lo.has(k)) : [];
      for (let i = 0; i < col.count; i++) {
        let x = 0; for (const k of act) x = Math.max(x, w[k][i]);
        c.copy(base).lerp(red, x); col.setXYZ(i, c.r, c.g, c.b);
      }
      col.needsUpdate = true;
    }
    for (const g in this.matHi) {
      const on = hi.has(g), m = this.matHi[g];
      m.color.setHex(on ? COLORS.red : COLORS.muscle); m.emissive.setHex(on ? COLORS.red : 0); m.emissiveIntensity = on ? 0.16 : 0;
    }
  }

  /* Поза: углы в градусах. root:{pos,rot}; spine/chest/neck/head:[наклон вперёд, вбок, поворот];
     shoulder/hip:[сгибание, отведение, ротация]; elbow/knee: сгибание; ankle:[тыльное сгибание];
     clav:[подъём, вперёд]; wrist:[сгибание, отведение, супинация (ладонь вперёд)]; grip: 0..1;
     ik:{handL|handR|footL|footR:{pos, pole?, rot?}} — цель в координатах group */
  setPose(p, R = this.rig) {   // R — другой риг (калибровка длин мышц), текущая поза при этом не запоминается
    if (R === this.rig) this.pose = p;
    const J = R.J, d = R.dim, r = p.root || {}, rp = r.pos || [0, d.pelvisY, 0], rr = r.rot || Z3;
    J.pelvis.position.set(rp[0], rp[1], rp[2]); J.pelvis.rotation.set(rr[0] * D, rr[1] * D, rr[2] * D);
    for (const n of ['spine', 'chest', 'neck', 'head']) {
      const a = A3(p[n]), k = n === 'chest' && J.chest2 ? 0.5 : 1; J[n].rotation.set(a[0] * k * D, a[2] * k * D, -a[1] * k * D);
      if (k < 1) J.chest2.rotation.copy(J.chest.rotation);
    }
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      let a = A3(p['clav' + S]); J['clav' + S].rotation.set(0, -s * a[1] * D, s * a[0] * D);
      a = A3(p['shoulder' + S]); J['shoulder' + S].rotation.set(-a[0] * D, s * a[2] * D, s * a[1] * D);
      a = A3(p['elbow' + S]); J['elbow' + S].rotation.set(-a[0] * D, -s * a[1] * D, 0);
      a = A3(p['wrist' + S]); J['wrist' + S].rotation.set(-a[1] * D, s * a[2] * D, -s * a[0] * D);
      a = A3(p['hip' + S]); J['hip' + S].rotation.set(-a[0] * D, s * a[2] * D, s * a[1] * D);
      a = A3(p['knee' + S]); J['knee' + S].rotation.set(a[0] * D, 0, 0);
      a = A3(p['ankle' + S]); J['ankle' + S].rotation.set(-a[0] * D, s * a[2] * D, s * a[1] * D);
      R.grip(S, s, p['grip' + S] ?? 0.3);
    }
    this.ikFlex = {}; // углы сгиба локтей/коленей после IK, град.
    if (p.ik) {
      this.group.updateMatrixWorld(true);
      for (const [S, s] of [['L', 1], ['R', -1]]) {
        const h = p.ik['hand' + S], f = p.ik['foot' + S];
        if (h) this.ikFlex['elbow' + S] = this._ik(J['shoulder' + S], J['elbow' + S], J['wrist' + S], d.upperArm, d.forearm, 1, h,
          new V3(d.grip[0] * s, d.grip[1], d.grip[2]), -d.grip[1], [0, -0.3, -1]);
        if (f) this.ikFlex['knee' + S] = this._ik(J['hip' + S], J['knee' + S], J['ankle' + S], d.thigh, d.shin, -1, f, new V3(0, -d.sole, 0), 0, [0, 0, 1]);
      }
    }
    R.post?.(p);
  }

  /* Двухзвенная IK. bend: +1 рука (сгиб вперёд), -1 нога. off — точка хвата/подошвы в системе кисти/стопы */
  _ik(up, lo, end, L1, L2, bend, tg, off, ext, defPole) {
    const g = this.group, T = new V3(tg.pos[0], tg.pos[1], tg.pos[2]).applyMatrix4(g.matrixWorld);
    let qEnd = null, L2e = L2 + ext;
    if (tg.rot) {
      qEnd = g.getWorldQuaternion(new Q()).multiply(new Q().setFromEuler(new THREE.Euler(tg.rot[0] * D, tg.rot[1] * D, tg.rot[2] * D)));
      T.sub(off.clone().applyQuaternion(qEnd)); L2e = L2;
    }
    const A = up.getWorldPosition(new V3()), d = T.clone().sub(A), dir = d.clone().normalize();
    const dist = clamp(d.length(), Math.abs(L1 - L2e) + 1e-4, L1 + L2e - 1e-4);
    const pl = tg.pole || defPole, perp = new V3(pl[0], pl[1], pl[2]).transformDirection(g.matrixWorld);
    perp.addScaledVector(dir, -perp.dot(dir)); if (perp.lengthSq() < 1e-8) perp.set(dir.y, dir.z, dir.x).cross(dir); perp.normalize();
    const cosA = clamp((L1 * L1 + dist * dist - L2e * L2e) / (2 * L1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const E = A.clone().addScaledVector(dir, L1 * cosA).addScaledVector(perp, L1 * sinA);
    const y = A.clone().sub(E).normalize(), f = A.clone().addScaledVector(dir, dist).sub(E).normalize();
    const z = f.addScaledVector(y, -f.dot(y)); if (z.lengthSq() < 1e-6) z.copy(perp).negate(); z.normalize().multiplyScalar(bend);
    const x = new V3().crossVectors(y, z), qw = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    up.quaternion.copy(up.parent.getWorldQuaternion(new Q()).invert().multiply(qw));
    const phi = Math.PI - Math.acos(clamp((L1 * L1 + L2e * L2e - dist * dist) / (2 * L1 * L2e), -1, 1));
    lo.rotation.set(-bend * phi, 0, 0);
    if (qEnd) end.quaternion.copy(qw.multiply(new Q().setFromAxisAngle(XAXIS, -bend * phi)).invert().multiply(qEnd));
    return phi / D;
  }

  triangles() {
    let n = 0; this.group.traverse(o => { if (o.isMesh && o.visible && o.parent.visible) n += o.geometry.index.count / 3; }); return n;
  }
  dispose() {
    this.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    this.matBase.dispose(); for (const g in this.matHi) this.matHi[g].dispose(); this.real?.dispose(); this.muscle?.dispose();
  }
}
