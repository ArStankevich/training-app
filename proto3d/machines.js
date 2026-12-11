/* Тренажёры из примитивов. Каждый: { group, update(t), anchors(t) } — t∈[0,1] между ключевыми позами.
   Размеры подгоняются под пропорции модели (dim): у процедурной и реалистичной они немного разные. */
import * as THREE from 'three';
import { DIM } from './model.js';

const D = Math.PI / 180, V3 = THREE.Vector3, YAX = new V3(0, 1, 0);
const M = {
  frame: new THREE.MeshStandardMaterial({ color: 0x6a727e, roughness: 0.55, metalness: 0.35 }),
  pad: new THREE.MeshStandardMaterial({ color: 0x39404d, roughness: 0.9 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc3c8cf, roughness: 0.35, metalness: 0.6 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.7, metalness: 0.2 }),
  grip: new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.95 }),
};
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function box(w, h, d, m, p, parent) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); if (p) o.position.set(p[0], p[1], p[2]); parent?.add(o); return o; }
// балка/стержень между двумя точками
function between(o, a, b) {
  const A = new V3(...a), B = new V3(...b);
  o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(YAX, B.clone().sub(A).normalize()); return o;
}
function beam(a, b, th, m, parent, w = th) { const o = between(box(w, new V3(...a).distanceTo(new V3(...b)), th, m), a, b); parent?.add(o); return o; }
function rod(a, b, r, m, parent, seg = 12) {
  const o = between(new THREE.Mesh(new THREE.CylinderGeometry(r, r, new V3(...a).distanceTo(new V3(...b)), seg), m), a, b); parent?.add(o); return o;
}
function roller(a, b, r, m, parent) {
  const len = new V3(...a).distanceTo(new V3(...b));
  const o = between(new THREE.Mesh(new THREE.CapsuleGeometry(r, len - 2 * r, 6, 16), m), a, b); parent?.add(o); return o;
}

/* ---------- Жим ногами 45° ---------- */
export function legPress(dim = DIM) {
  const g = new THREE.Group();
  const P = [0, 0.40 + dim.seat - 0.125, 0], REC = 55; // таз и наклон спинки от вертикали
  const u = [0, Math.SQRT1_2, Math.SQRT1_2], n = [0, Math.SQRT1_2, -Math.SQRT1_2]; // вдоль рельс / поперёк
  const hz = dim.hip[2] || 0, hipY = P[1] + dim.hip[1] * Math.cos(REC * D) + hz * Math.sin(REC * D), hipZ = -dim.hip[1] * Math.sin(REC * D) + hz * Math.cos(REC * D);
  const reach = f => Math.sqrt(dim.thigh ** 2 + dim.shin ** 2 + 2 * dim.thigh * dim.shin * Math.cos(f * D)); // бедро—голеностоп при сгибе колена f°
  const C = 0.02, S0 = reach(17), S1 = reach(87), FX = dim.hip[0] + 0.048; // линия голеностопа и ход платформы
  const O = [0, hipY + C * n[1], hipZ + C * n[2]];
  const along = (s, k = 0) => [0, O[1] + s * u[1] + k * n[1], O[2] + s * u[2] + k * n[2]];
  const sole = t => along(S0 + (S1 - S0) * t + dim.sole);

  // спинка и сиденье
  const body = new THREE.Group(); body.position.set(...P); body.rotation.x = -REC * D; g.add(body);
  box(0.44, 0.90, 0.07, M.pad, [0, 0.37, -dim.back - 0.035], body);
  box(0.30, 0.86, 0.04, M.frame, [0, 0.37, -dim.back - 0.09], body);
  const seat = new THREE.Group(); seat.position.set(0, P[1] - dim.seat - 0.037, -0.005); seat.rotation.x = -15 * D; g.add(seat);
  box(0.44, 0.07, 0.38, M.pad, [0, -0.035, 0.12], seat);
  box(0.30, 0.04, 0.36, M.frame, [0, -0.09, 0.12], seat);
  // рукоятки у сиденья
  const HG = [dim.hip[0] + 0.178, P[1] - 0.07, 0.04];
  for (const s of [1, -1]) {
    rod([s * HG[0], HG[1], HG[2] - 0.075], [s * HG[0], HG[1], HG[2] + 0.075], 0.016, M.grip, g);
    rod([s * HG[0], HG[1], HG[2] - 0.075], [s * 0.2, 0.2, -0.02], 0.012, M.steel, g, 8);
  }
  // рама
  const RX = 0.40, RK = -0.27, r0 = along(0.05, RK), r1 = along(1.55, RK);
  for (const s of [1, -1]) {
    beam([s * RX, r0[1], r0[2]], [s * RX, r1[1], r1[2]], 0.05, M.steel, g);
    beam([s * RX, 0.03, -0.95], [s * RX, 0.03, r1[2] + 0.05], 0.06, M.frame, g);
    beam([s * RX, 0.03, r1[2]], [s * RX, r1[1], r1[2]], 0.06, M.frame, g);
    beam([s * RX, 0.03, r0[2] - 0.02], [s * RX, r0[1], r0[2] - 0.02], 0.06, M.frame, g);
    const m = along(0.85, RK); beam([s * RX, 0.03, m[2] - 0.25], [s * RX, m[1], m[2]], 0.05, M.frame, g);
  }
  beam([-RX, 0.03, -0.95], [RX, 0.03, -0.95], 0.06, M.frame, g);
  beam([-RX, 0.03, r1[2]], [RX, 0.03, r1[2]], 0.06, M.frame, g);
  beam([-RX, 0.03, 0.12], [RX, 0.03, 0.12], 0.06, M.frame, g);
  beam([0, 0.03, 0.12], [0, 0.2, 0.1], 0.06, M.frame, g);
  beam([0, 0.03, -0.95], [0, 0.82, -0.74], 0.06, M.frame, g); // опора спинки
  beam([-RX, 0.03, -0.55], [RX, 0.03, -0.55], 0.06, M.frame, g);
  beam([0, 0.03, -0.55], [0, 0.42, -0.36], 0.06, M.frame, g);

  // каретка с платформой: локальная Y смотрит на человека, Z — вверх вдоль платформы
  const sled = new THREE.Group(); sled.rotation.x = -135 * D; g.add(sled);
  box(0.62, 0.03, 0.52, M.iron, [0, -0.015, 0.09], sled);
  box(0.5, 0.05, 0.06, M.frame, [0, -0.055, 0.2], sled);
  box(0.9, 0.06, 0.06, M.frame, [0, -0.06, RK + 0.035], sled);
  for (const s of [1, -1]) {
    box(0.05, 0.05, 0.3, M.frame, [s * 0.22, -0.055, -0.1], sled);
    box(0.1, 0.12, 0.1, M.iron, [s * RX, -0.03, RK + 0.035], sled); // ползун на рельсе
    // рог с блинами — за платформой, чтобы не закрывать ноги
    rod([s * 0.43, -0.17, RK + 0.06], [s * 0.6, -0.17, RK + 0.06], 0.02, M.steel, sled, 10);
    beam([s * 0.42, -0.06, RK + 0.035], [s * 0.42, -0.19, RK + 0.06], 0.045, M.frame, sled);
    for (const k of [0.47, 0.515]) rod([s * (k - 0.018), -0.17, RK + 0.06], [s * (k + 0.018), -0.17, RK + 0.06], 0.15, M.iron, sled, 28);
  }
  const update = t => { const p = sole(t); sled.position.set(p[0], p[1], p[2]); };
  update(0);
  return {
    group: g, update, P, REC, HG,
    anchors: t => { const p = sole(t); return { footL: [FX, p[1], p[2]], footR: [-FX, p[1], p[2]], handL: HG, handR: [-HG[0], HG[1], HG[2]] }; },
  };
}

/* ---------- Тяга верхнего блока ---------- */
export function latPulldown(dim = DIM) {
  const g = new THREE.Group();
  const P = [0, dim.shin + dim.sole + 0.117, 0], SH = P[1] + dim.shoulderY, ARM = dim.upperArm + dim.forearm - dim.grip[1];
  const G0 = [0, SH + ARM + 0.006, 0.12], G1 = [0, SH + 0.02, 0.10], GX = 0.075; // центр рукояти: верх (руки почти прямые) / низ (у верха груди)
  const TOP = 2.22, PZ = 0.10, CZ = 0.95;                         // высота блока, ось троса, колонна
  // сиденье
  box(0.36, 0.06, 0.36, M.pad, [0, P[1] - dim.seat - 0.03, 0.03], g);
  beam([0, 0.03, 0.03], [0, P[1] - dim.seat - 0.06, 0.03], 0.07, M.frame, g);
  // валики для бёдер
  const RY = P[1] + dim.thighTop, RZ = 0.30;
  for (const s of [1, -1]) roller([s * 0.03, RY, RZ], [s * 0.26, RY, RZ], 0.05, M.pad, g);
  rod([-0.26, RY, RZ], [0.26, RY, RZ], 0.014, M.steel, g, 8);
  beam([0, RY, RZ], [0, RY + 0.06, CZ], 0.045, M.frame, g);
  // рама: основание, колонна, верхняя балка
  beam([0, 0.03, -0.25], [0, 0.03, CZ + 0.45], 0.07, M.frame, g);
  beam([-0.35, 0.03, -0.25], [0.35, 0.03, -0.25], 0.07, M.frame, g);
  beam([-0.35, 0.03, CZ + 0.45], [0.35, 0.03, CZ + 0.45], 0.07, M.frame, g);
  beam([0, 0.03, CZ], [0, TOP + 0.1, CZ], 0.09, M.frame, g);
  beam([0, TOP + 0.1, PZ - 0.1], [0, TOP + 0.1, CZ + 0.4], 0.07, M.frame, g);
  // блоки
  const pulley = (z, y = TOP) => rod([-0.018, y, z], [0.018, y, z], 0.065, M.iron, g, 20);
  pulley(PZ + 0.065); pulley(CZ + 0.3 - 0.065);
  // грузовой стек: направляющие, неподвижные и подвижные плиты
  const SZ = CZ + 0.3, SY0 = 0.12, PL = 0.045, NP = 10, NM = 4, travel = G0[1] - G1[1];
  for (const s of [1, -1]) rod([s * 0.1, 0.05, SZ], [s * 0.1, TOP + 0.07, SZ], 0.012, M.steel, g, 8);
  for (let i = 0; i < NP - NM; i++) box(0.3, PL - 0.006, 0.12, M.iron, [0, SY0 + i * PL, SZ], g);
  const stack = new THREE.Group(); g.add(stack);
  for (let i = 0; i < NM; i++) box(0.3, PL - 0.006, 0.12, M.iron, [0, i * PL, 0], stack);
  rod([0, NM * PL - 0.02, 0], [0, NM * PL + 0.1, 0], 0.012, M.steel, stack, 8);
  // рукоять «V»: два хвата вдоль Z
  const handle = new THREE.Group(); g.add(handle);
  for (const s of [1, -1]) {
    rod([s * GX, 0, -0.065], [s * GX, 0, 0.065], 0.015, M.grip, handle, 12);
    for (const z of [-0.07, 0.07]) rod([s * GX, 0, z], [0, 0.11, 0], 0.008, M.steel, handle, 6);
  }
  rod([0, 0.1, 0], [0, 0.15, 0], 0.012, M.steel, handle, 8);
  // трос: три участка
  const cab = () => new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 6), M.grip);
  const c1 = cab(), c2 = cab(), c3 = cab(); g.add(c1, c2, c3);
  const span = (c, a, b) => { between(c, a, b); c.scale.y = new V3(...a).distanceTo(new V3(...b)); };
  span(c2, [0, TOP + 0.065, PZ + 0.065], [0, TOP + 0.065, SZ - 0.065]);
  const update = t => {
    const h = lerp3(G0, G1, t); handle.position.set(h[0], h[1], h[2]);
    span(c1, [0, h[1] + 0.15, h[2]], [0, TOP, PZ]);
    const sy = SY0 + (NP - NM) * PL + travel * t; stack.position.set(0, sy, SZ);
    span(c3, [0, sy + NM * PL + 0.1, SZ], [0, TOP, SZ]);
  };
  update(0);
  return {
    group: g, update, P,
    anchors: t => { const h = lerp3(G0, G1, t); return { handL: [GX, h[1], h[2]], handR: [-GX, h[1], h[2]], footL: [0.12, 0, dim.thigh - 0.01], footR: [-0.12, 0, dim.thigh - 0.01] }; },
  };
}

/* Без тренажёра */
export function noMachine() { return { group: new THREE.Group(), update() {}, anchors: () => ({}) }; }
