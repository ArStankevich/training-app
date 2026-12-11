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

/* ---------- общие детали и кинематика для упражнений ниже ---------- */
const qOf = r => new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * D, r[1] * D, r[2] * D));
// точка p из системы таза root={pos,rot} — в координаты сцены
export const onRoot = (root, p) => new V3(...p).applyQuaternion(qOf(root.rot)).add(new V3(...root.pos)).toArray();
export const dirOnRoot = (root, p) => new V3(...p).applyQuaternion(qOf(root.rot)).toArray();
// плечевой и тазобедренный суставы в системе таза; s=1 левый, -1 правый
export const shoulderOf = (dim, s = 1) => [s * (dim.shoulderX ?? dim.clav[0] + dim.shoulder[0]), dim.shoulderY, dim.shoulderZ ?? dim.clav[2] + dim.shoulder[2]];
export const hipOf = (dim, s = 1) => [s * dim.hip[0], dim.hip[1], dim.hip[2] || 0];
// ориентация кисти для IK: f — куда смотрят пальцы, palm — куда смотрит ладонь. Ось хвата = X×Y
export function handQ(f, palm, s) {
  const Y = new V3(...f).normalize().negate(), X = new V3(...palm).multiplyScalar(-s);
  X.addScaledVector(Y, -X.dot(Y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, new V3().crossVectors(X, Y)));
}
export const eul = q => { const e = new THREE.Euler().setFromQuaternion(q); return [e.x / D, e.y / D, e.z / D]; };
export const handRot = (f, palm, s) => eul(handQ(f, palm, s));
const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const ARM = dim => dim.upperArm + dim.forearm - dim.grip[1];   // плечо — центр хвата

// сиденье со спинкой; P — таз, rec — наклон спинки назад, °. Возвращает высоту верха сиденья
function chair(g, dim, P, rec, o = {}) {
  const sy = P[1] - dim.seat, sz = o.sz ?? 0.11, sd = o.sd ?? 0.4, w = o.w ?? 0.42, bh = o.bh ?? 0.66;
  box(w, 0.07, sd, M.pad, [0, sy - 0.035, sz], g);
  box(0.3, 0.04, sd - 0.04, M.frame, [0, sy - 0.09, sz], g);
  const back = new THREE.Group(); back.position.set(...P); back.rotation.x = -rec * D; g.add(back);
  box(w, bh, 0.07, M.pad, [0, bh / 2 - 0.06, -dim.back - 0.035], back);
  box(0.3, bh - 0.04, 0.04, M.frame, [0, bh / 2 - 0.06, -dim.back - 0.09], back);
  const lb = onRoot({ pos: P, rot: [-rec, 0, 0] }, [0, 0.1, -dim.back - 0.11]);
  beam([0, 0.03, sz], [0, sy - 0.11, sz], 0.07, M.frame, g);            // стойка сиденья
  beam([0, sy - 0.11, sz - 0.1], lb, 0.05, M.frame, g);                  // кронштейн спинки
  if (!o.noBase) {
    beam([0, 0.03, lb[2] - 0.12], [0, 0.03, sz + 0.3], 0.07, M.frame, g);
    beam([-0.3, 0.03, sz], [0.3, 0.03, sz], 0.07, M.frame, g);
  }
  return sy;
}
// боковые рукоятки у сиденья (держаться руками)
function seatHandles(g, dim, y, z) {
  const x = dim.hip[0] + 0.2;
  for (const s of [1, -1]) {
    rod([s * x, y, z - 0.07], [s * x, y, z + 0.07], 0.016, M.grip, g);
    rod([s * x, y, z - 0.07], [s * (x - 0.06), y - 0.08, z - 0.12], 0.012, M.steel, g, 8);
  }
  return [x, y, z];
}
// грузовой стек: направляющие, плиты; подвижные поднимаются на lift(t). Трос — к блоку наверху
function weightStack(g, x, z, top, lift) {
  const SY0 = 0.12, PL = 0.045, NP = 10, NM = 4;
  for (const s of [1, -1]) rod([x + s * 0.1, 0.05, z], [x + s * 0.1, top, z], 0.012, M.steel, g, 8);
  beam([x, 0.03, z - 0.2], [x, 0.03, z + 0.2], 0.07, M.frame, g);
  beam([x - 0.14, top, z], [x + 0.14, top, z], 0.06, M.frame, g);
  for (const s of [1, -1]) beam([x + s * 0.14, 0.03, z], [x + s * 0.14, top, z], 0.05, M.frame, g);
  for (let i = 0; i < NP - NM; i++) box(0.3, PL - 0.006, 0.12, M.iron, [x, SY0 + i * PL, z], g);
  const st = new THREE.Group(); g.add(st);
  for (let i = 0; i < NM; i++) box(0.3, PL - 0.006, 0.12, M.iron, [0, i * PL, 0], st);
  rod([0, NM * PL - 0.02, 0], [0, NM * PL + 0.1, 0], 0.012, M.steel, st, 8);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 6), M.grip); g.add(cab);
  return t => {
    const y = SY0 + (NP - NM) * PL + lift(t); st.position.set(x, y, z);
    between(cab, [x, y + NM * PL + 0.1, z], [x, top - 0.03, z]); cab.scale.y = top - 0.03 - (y + NM * PL + 0.1);
  };
}
// коврик на полу
const MAT = 0.012;
function mat(g, z, len = 1.9) { box(0.64, MAT, len, M.pad, [0, MAT / 2, z], g); }

/* ---------- Жим от груди в тренажёре: рычаги с осью над головой ---------- */
export function chestPress(dim = DIM) {
  const g = new THREE.Group(), REC = 4, P = [0, dim.shin + dim.sole + 0.117, 0], root = { pos: P, rot: [-REC, 0, 0] };
  chair(g, dim, P, REC, { bh: 0.72 });
  const S = onRoot(root, shoulderOf(dim)), A = ARM(dim), GX = S[0] - 0.03;
  // кисть относительно плеча (ex.js): t=0 — у груди, t=1 — руки почти прямые
  const H0 = [S[1] - 0.16 * A, S[2] + 0.45 * A], H1 = [S[1] - 0.095 * A, S[2] + 0.955 * A];
  const PY = S[1] + 0.62, my = (H0[0] + H1[0]) / 2, mz = (H0[1] + H1[1]) / 2;            // ось рычагов — на серединном перпендикуляре
  const PZ = mz - (PY - my) / (H1[1] - H0[1]) * (H1[0] - H0[0]), R = Math.hypot(H0[1] - PZ, PY - H0[0]);
  const a0 = Math.atan2(H0[1] - PZ, PY - H0[0]), a1 = Math.atan2(H1[1] - PZ, PY - H1[0]), ang = t => a0 + (a1 - a0) * t;
  const XO = GX + 0.12, XF = XO + 0.04;
  const levers = [1, -1].map(s => {
    const L = new THREE.Group(); L.position.set(0, PY, PZ); g.add(L);
    rod([s * GX, -R - 0.07, 0], [s * GX, -R + 0.07, 0], 0.017, M.grip, L);
    rod([s * GX, -R + 0.07, 0], [s * XO, -R + 0.1, 0], 0.016, M.steel, L, 10);
    rod([s * GX, -R - 0.07, 0], [s * XO, -R - 0.04, 0], 0.016, M.steel, L, 10);
    beam([s * XO, -R - 0.06, 0], [s * XO, 0.03, 0], 0.045, M.frame, L);
    return L;
  });
  // ось рычагов над головой; рама — колонна за спинкой и балка вперёд
  const CZ = -dim.back - 0.4, TY = PY + 0.07;
  rod([-XF, PY, PZ], [XF, PY, PZ], 0.03, M.steel, g, 12);
  for (const s of [1, -1]) rod([s * (XO - 0.03), PY, PZ], [s * (XO + 0.03), PY, PZ], 0.045, M.iron, g, 16);
  beam([0, 0.03, CZ], [0, TY + 0.04, CZ], 0.09, M.frame, g);
  beam([0, TY, CZ], [0, TY, PZ], 0.07, M.frame, g);
  beam([-XF, TY, PZ], [XF, TY, PZ], 0.06, M.frame, g);
  for (const s of [1, -1]) beam([s * XF, TY, PZ], [s * XF, PY, PZ], 0.04, M.frame, g);
  beam([-0.35, 0.03, CZ], [0.35, 0.03, CZ], 0.07, M.frame, g);
  const stack = weightStack(g, 0, CZ - 0.24, TY, t => 0.2 * t);
  const update = t => { stack(t); for (const L of levers) L.rotation.x = -ang(t); };
  update(0);
  return {
    group: g, update, P, REC, root,
    hand: (t, s) => { const a = ang(t); return { pos: [s * GX, PY - R * Math.cos(a), PZ + R * Math.sin(a)], f: [0, Math.sin(a), Math.cos(a)] }; },
    feet: s => [s * 0.12, 0, dim.thigh - 0.01],
  };
}

/* ---------- Бабочка: рычаги вращаются вокруг вертикалей над плечевыми суставами ---------- */
export function pecDeck(dim = DIM) {
  const g = new THREE.Group(), REC = 4, P = [0, dim.shin + dim.sole + 0.117, 0], root = { pos: P, rot: [-REC, 0, 0] };
  chair(g, dim, P, REC, { bh: 0.74 });
  const UA = dim.upperArm, FA = dim.forearm - dim.grip[1], B = 10 * D;   // плечо и предплечье чуть ниже горизонтали — рукояти на уровне груди
  // ex.js (вид сверху): плечо от 12° впереди линии плеч до 100°, локоть согнут на 20°
  let A1 = 100;   // ex.js: до 100°, но 3D-кисть длиннее схемы — останавливаемся, когда хваты сходятся у середины (±5 см)
  const arm = (t, s) => {
    const S = onRoot(root, shoulderOf(dim, s)), a = (12 + (A1 - 12) * t) * D, b = a + 20 * D;
    const u = [s * Math.cos(a) * Math.cos(B), -Math.sin(B), Math.sin(a) * Math.cos(B)], f = [s * Math.cos(b) * Math.cos(B), -Math.sin(B), Math.sin(b) * Math.cos(B)];
    const E = add3(S, u, UA), H = add3(E, f, FA); return { S, E, H, f };
  };
  while (arm(1, 1).H[0] < 0.05 && A1 > 70) A1 -= 0.5;
  const TOP = onRoot(root, shoulderOf(dim))[1] + 0.42, psi = (t, s) => { const a = arm(t, s); return Math.atan2(a.H[0] - a.S[0], a.H[2] - a.S[2]); };
  const levers = [1, -1].map(s => {
    const a = arm(0, s), L = new THREE.Group(); L.position.set(a.S[0], 0, a.S[2]); g.add(L);
    const h = [a.H[0] - a.S[0], a.H[1], a.H[2] - a.S[2]];
    rod([h[0], h[1] - 0.075, h[2]], [h[0], h[1] + 0.075, h[2]], 0.017, M.grip, L);
    rod([h[0], h[1] + 0.075, h[2]], [h[0], TOP, h[2]], 0.018, M.steel, L, 10);
    beam([h[0], TOP, h[2]], [0, TOP, 0], 0.045, M.frame, L);
    rod([0, TOP - 0.04, 0], [0, TOP + 0.06, 0], 0.035, M.iron, L, 16);
    return L;
  });
  // рама: колонна за спинкой, балка над головой к осям рычагов
  const S0 = onRoot(root, shoulderOf(dim)), CZ = -dim.back - 0.42;
  beam([0, 0.03, CZ], [0, TOP + 0.12, CZ], 0.09, M.frame, g);
  beam([0, TOP + 0.09, CZ], [0, TOP + 0.09, S0[2]], 0.07, M.frame, g);
  beam([-S0[0], TOP + 0.09, S0[2]], [S0[0], TOP + 0.09, S0[2]], 0.07, M.frame, g);
  beam([-0.35, 0.03, CZ], [0.35, 0.03, CZ], 0.07, M.frame, g);
  const stack = weightStack(g, 0, CZ - 0.24, TOP + 0.05, t => 0.18 * t);
  const update = t => { stack(t); levers.forEach((L, i) => { const s = i ? -1 : 1; L.rotation.y = psi(t, s) - psi(0, s); }); };
  update(0);
  return {
    group: g, update, P, REC, root, arm,
    feet: s => [s * 0.12, 0, dim.thigh - 0.01],
  };
}

/* ---------- Сгибание / разгибание ног сидя: ось рычага на оси колена ---------- */
function kneeMachine(dim, curl) {
  const g = new THREE.Group(), REC = 8, P = [0, dim.shin + 0.23, 0], root = { pos: P, rot: [-REC, 0, 0] };
  const sy = chair(g, dim, P, REC, { sz: 0.1, sd: 0.4 });
  const Hp = onRoot(root, hipOf(dim)), K = [0, Hp[1], Hp[2] + dim.thigh];   // ось колена: бедро горизонтально
  const PH = curl ? [18, 112] : [100, 12], phi = t => PH[0] + (PH[1] - PH[0]) * t; // сгиб колена, ° (ex.js)
  const XL = dim.hip[0] + 0.15, PR = 0.05, PO = 0.04 + PR, PL = dim.shin - (curl ? 0.06 : 0.08);
  const lever = new THREE.Group(); lever.position.set(0, K[1], K[2]); g.add(lever);
  const n = curl ? -1 : 1;  // валик под голенью (сгибание) или над ней (разгибание) при прямой ноге
  roller([-0.21, n * PO, PL], [XL - 0.02, n * PO, PL], PR, M.pad, lever);
  beam([XL, 0, 0], [XL, n * PO, PL], 0.04, M.frame, lever);
  rod([XL - 0.03, 0, 0], [XL + 0.06, 0, 0], 0.045, M.iron, lever, 18);
  // стойка с осью, основание
  beam([XL + 0.07, 0.03, K[2]], [XL + 0.07, K[1] + 0.04, K[2]], 0.07, M.frame, g);
  beam([XL + 0.07, 0.03, -0.35], [XL + 0.07, 0.03, K[2] + 0.3], 0.07, M.frame, g);
  beam([-0.3, 0.03, K[2] + 0.3], [XL + 0.07, 0.03, K[2] + 0.3], 0.07, M.frame, g);
  if (curl) {  // валик сверху на бёдра
    const ty = K[1] + dim.thighTop + 0.01 + PR, tz = K[2] - 0.12;
    roller([-0.21, ty, tz], [XL - 0.02, ty, tz], PR, M.pad, g);
    beam([XL + 0.07, K[1] + 0.04, K[2]], [XL + 0.07, ty, tz], 0.05, M.frame, g);
    rod([XL - 0.02, ty, tz], [XL + 0.07, ty, tz], 0.02, M.steel, g, 8);
  }
  const stack = weightStack(g, XL + 0.32, -0.25, K[1] + 0.5, t => 0.16 * Math.abs(phi(t) - PH[0]) / 90);
  const hg = seatHandles(g, dim, sy + 0.04, 0.12);
  const update = t => { lever.rotation.x = phi(t) * D; stack(t); };
  update(0);
  return { group: g, update, P, REC, root, K, phi, hg };
}
export const legCurl = dim => kneeMachine(dim || DIM, true);
export const legExt = dim => kneeMachine(dim || DIM, false);

/* ---------- Отведение ног сидя: рычаги вращаются вокруг вертикалей через тазобедренные суставы ---------- */
export function hipAbductor(dim = DIM) {
  const g = new THREE.Group(), REC = 5, P = [0, dim.shin + dim.sole + 0.2, 0], root = { pos: P, rot: [-REC, 0, 0] };
  const sy = chair(g, dim, P, REC, { sz: 0.12, sd: 0.42, w: 0.4 });
  const ab = t => 6 + 26 * t;   // отведение бедра, ° (ex.js)
  const levers = [1, -1].map(s => {
    const Hp = onRoot(root, hipOf(dim, s)), L = new THREE.Group(); L.position.set(Hp[0], 0, Hp[2]); g.add(L);
    const ky = Hp[1], kz = dim.thigh, ay = ky - dim.shin - dim.sole, ly = sy - 0.15, ox = s * 0.1;
    box(0.05, 0.17, 0.2, M.pad, [ox, ky, kz - 0.04], L);                       // подушка снаружи колена
    box(0.02, 0.15, 0.16, M.frame, [ox + s * 0.035, ky, kz - 0.04], L);
    beam([0, ly, 0], [ox + s * 0.05, ly, kz - 0.04], 0.045, M.frame, L);
    beam([ox + s * 0.05, ay - 0.03, kz - 0.04], [ox + s * 0.05, ky, kz - 0.04], 0.04, M.frame, L);
    box(0.13, 0.025, 0.22, M.iron, [0, ay - 0.015, kz + 0.05], L);              // подножка
    beam([ox + s * 0.05, ay - 0.03, kz], [0, ay - 0.03, kz], 0.035, M.frame, L);
    rod([0, ly - 0.05, 0], [0, ly + 0.03, 0], 0.035, M.iron, L, 16);
    beam([Hp[0], 0.03, Hp[2]], [Hp[0], ly - 0.05, Hp[2]], 0.05, M.frame, g);   // ось под сиденьем
    return L;
  });
  const stack = weightStack(g, 0.55, -0.3, sy + 0.55, t => 0.15 * t);
  const hg = seatHandles(g, dim, sy + 0.04, 0.12);
  const update = t => { stack(t); levers.forEach((L, i) => { L.rotation.y = (i ? -1 : 1) * ab(t) * D; }); };
  update(0);
  return { group: g, update, P, REC, root, ab, hg };
}

/* ---------- Горизонтальная тяга блока: низкая скамья, упор для стоп, нижний блок ---------- */
export function seatedRow(dim = DIM) {
  const g = new THREE.Group(), BY = 0.2, P = [0, BY + dim.seat, 0];
  const Hp = onRoot({ pos: P, rot: [0, 0, 0] }, hipOf(dim)), A = ARM(dim);
  const AZ = Hp[2] + 0.867 * (dim.thigh + dim.shin), AY = Hp[1], FZ = AZ + dim.sole;  // ex.js: голеностоп на высоте таза, ноги чуть согнуты
  box(0.32, 0.06, FZ + 0.25, M.pad, [0, BY - 0.03, (FZ - 0.25) / 2 - 0.12], g);
  beam([0, 0.03, -0.35], [0, 0.03, FZ + 0.75], 0.07, M.frame, g);
  for (const z of [-0.25, FZ - 0.2]) { beam([0, 0.03, z], [0, BY - 0.06, z], 0.06, M.frame, g); beam([-0.3, 0.03, z], [0.3, 0.03, z], 0.07, M.frame, g); }
  // упор для стоп
  box(0.44, 0.34, 0.03, M.iron, [0, AY - 0.03, FZ + 0.015], g);
  for (const s of [1, -1]) beam([s * 0.24, 0.03, FZ + 0.05], [s * 0.24, AY + 0.12, FZ + 0.05], 0.045, M.frame, g);
  beam([-0.24, 0.03, FZ + 0.05], [0.24, 0.03, FZ + 0.05], 0.06, M.frame, g);
  // колонна с нижним блоком и стеком
  const CZ = FZ + 0.42, PY = 0.36, PZ = CZ - 0.12;
  rod([-0.018, PY, PZ], [0.018, PY, PZ], 0.055, M.iron, g, 20);
  beam([0, 0.03, PZ], [0, PY - 0.03, PZ], 0.05, M.frame, g);
  const stack = weightStack(g, 0, CZ + 0.12, 1.45, t => 0.3 * t);
  // ex.js: корпус −4° (вперёд) → +4° (назад); кисть от почти прямых рук до живота
  const root = t => ({ pos: P, rot: [4 - 8 * t, 0, 0] });
  const S = t => onRoot(root(t), shoulderOf(dim));
  const H0 = add3(S(0), [0, -15.9 / 62 * A, 53 / 62 * A]), H1 = add3(S(1), [0, -29.9 / 62 * A, 23 / 62 * A]), GX = 0.055;
  const hand = t => lerp3(H0, H1, t);
  const handle = new THREE.Group(); g.add(handle);
  for (const s of [1, -1]) {
    rod([s * GX, -0.065, 0], [s * GX, 0.065, 0], 0.016, M.grip, handle);
    for (const y of [-0.07, 0.07]) rod([s * GX, y, 0], [0, 0, 0.12], 0.008, M.steel, handle, 6);
  }
  rod([0, 0, 0.11], [0, 0, 0.16], 0.012, M.steel, handle, 8);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 6), M.grip); g.add(cab);
  const update = t => {
    const h = hand(t); handle.position.set(0, h[1], h[2]); stack(t);
    const a = [0, h[1], h[2] + 0.16], b = [0, PY + 0.05, PZ]; between(cab, a, b); cab.scale.y = new V3(...a).distanceTo(new V3(...b));
  };
  update(0);
  return { group: g, update, P, root, hand, GX, foot: s => [s * 0.12, AY - 0.0, FZ] };
}

/* ---------- Гиперэкстензия 45° ---------- */
export function hyperBench(dim = DIM) {
  const g = new THREE.Group(), LEG = 45, u = [0, -Math.SQRT1_2, -Math.SQRT1_2], fr = [0, -Math.SQRT1_2, Math.SQRT1_2]; // вдоль ног вниз, «перёд» тела
  const LL = 0.95 * (dim.thigh + dim.shin), HY = 0.24 + LL * Math.SQRT1_2 + 0.05, H = [0, HY, 0.1];      // тазобедренные суставы
  const A = add3(H, u, LL), sole = add3(A, u, dim.sole);
  // ex.js: от наклона 72° до прямой линии «ноги — корпус», без прогиба
  const root = t => { const r = [LEG + 72 * (1 - t), 0, 0], h = dirOnRoot({ pos: [0, 0, 0], rot: r }, [0, dim.hip[1], dim.hip[2] || 0]); return { pos: [H[0] - h[0], H[1] - h[1], H[2] - h[2]], rot: r }; };
  // валик под тазом, упор под пятками, площадка для стоп
  const pad = add3(add3(H, fr, 0.155), u, 0.05);
  roller([-0.22, pad[1], pad[2]], [0.22, pad[1], pad[2]], 0.065, M.pad, g);
  const pb = add3(pad, fr, 0.1);
  beam([0.16, pad[1], pad[2]], [0.16, pb[1], pb[2]], 0.04, M.frame, g); beam([-0.16, pad[1], pad[2]], [-0.16, pb[1], pb[2]], 0.04, M.frame, g);
  const heel = add3(add3(A, u, -0.05), fr, -0.095);
  roller([-0.2, heel[1], heel[2]], [0.2, heel[1], heel[2]], 0.045, M.pad, g);
  const plate = add3(sole, u, 0.015);
  const pl = new THREE.Group(); pl.position.set(...plate); pl.rotation.x = 45 * D; g.add(pl);
  box(0.46, 0.03, 0.34, M.iron, [0, 0, 0.06], pl);
  // рама: наклонная балка под ногами, стойки
  const b0 = add3(add3(plate, fr, 0.3), u, 0.02), b1 = add3(pb, u, -0.02);
  beam(b0, b1, 0.08, M.frame, g);
  beam([0, 0.03, b1[2]], b1, 0.08, M.frame, g);
  beam([0, 0.03, b0[2] - 0.15], [0, 0.03, b1[2] + 0.35], 0.08, M.frame, g);
  beam([0, 0.03, b0[2]], b0, 0.07, M.frame, g);
  for (const z of [b0[2] - 0.12, b1[2] + 0.3]) beam([-0.32, 0.03, z], [0.32, 0.03, z], 0.07, M.frame, g);
  const hb = add3(heel, fr, 0.02); beam([0, hb[1], hb[2]], b0, 0.05, M.frame, g);
  for (const s of [1, -1]) { beam([s * 0.21, hb[1], hb[2]], [s * 0.21, plate[1], plate[2]], 0.035, M.frame, g); rod([s * 0.2, heel[1], heel[2]], [s * 0.23, heel[1], heel[2]], 0.02, M.steel, g, 8); }
  beam([-0.21, hb[1], hb[2]], [0.21, hb[1], hb[2]], 0.035, M.frame, g);
  beam([-0.16, pb[1], pb[2]], [0.16, pb[1], pb[2]], 0.05, M.frame, g);
  return { group: g, update() {}, root, foot: s => [s * 0.11, sole[1], sole[2]], fr };
}

/* ---------- Гантели для махов в стороны: держатся в кистях ---------- */
export function dumbbells(dim = DIM) {
  const g = new THREE.Group(), root = { pos: [0, dim.pelvisY, 0], rot: [0, 0, 0] }, UA = dim.upperArm, FA = dim.forearm - dim.grip[1];
  // ex.js (вид спереди): плечо от 6° до 82° отведения, предплечье на 6° ниже плеча
  const arm = (t, s) => {
    const S = onRoot(root, shoulderOf(dim, s)), a = (6 + 76 * t) * D, b = a - 6 * D;
    const E = add3(S, [s * Math.sin(a), -Math.cos(a), 0.06], UA), f = [s * Math.sin(b), -Math.cos(b), 0.1], H = add3(E, f, FA);
    return { S, E, H, f, palm: [-s * Math.cos(b), -Math.sin(b), 0], pole: [s * Math.cos(a), Math.sin(a), 0.2] };
  };
  const bells = [1, -1].map(() => {
    const b = new THREE.Group(); g.add(b);
    rod([0, 0, -0.065], [0, 0, 0.065], 0.015, M.grip, b);
    for (const z of [-1, 1]) rod([0, 0, z * 0.065], [0, 0, z * 0.115], 0.042, M.iron, b, 20);
    return b;
  });
  const update = t => bells.forEach((b, i) => { const s = i ? -1 : 1, a = arm(t, s); b.position.set(...a.H); b.quaternion.copy(handQ(a.f, a.palm, s)); });
  update(0);
  return { group: g, update, root, arm };
}

/* ---------- Коврик: ягодичный мост (с блином на тазу), Dead Bug, Bird Dog ---------- */
// лёжа на спине: голова к −Z. LIE — таз над ковриком (лопатки на ~2/3 отступа спинки тренажёра от линии таза)
const LIE = dim => dim.back * 0.67;
export function bridgeMat(dim = DIM) {
  const g = new THREE.Group(), L = LIE(dim), SY = dim.shoulderY + 0.07;
  mat(g, -0.3);
  // опора — верх спины у линии плеч: точка C в системе таза остаётся на коврике; таз поднимается, корпус наклоняется на 27° (ex.js)
  const C0 = [0, MAT, -SY];
  const root = t => { const r = [-90 - 27 * t, 0, 0], c = dirOnRoot({ pos: [0, 0, 0], rot: r }, [0, SY, -L]); return { pos: [C0[0] - c[0], C0[1] - c[1], C0[2] - c[2]], rot: r }; };
  const FZ = 0.478 * (dim.thigh + dim.shin) - 0.04;   // ex.js: пятки близко к ягодицам
  const PL = [0, 0.03, 0.125];                          // блин на тазу (система таза)
  const plate = new THREE.Group(); g.add(plate);
  rod([0, 0, -0.016], [0, 0, 0.016], 0.13, M.iron, plate, 32);
  rod([0, 0, -0.018], [0, 0, 0.018], 0.03, M.steel, plate, 16);
  const update = t => { const r = root(t); plate.position.set(...onRoot(r, PL)); plate.quaternion.copy(qOf(r.rot)); };
  update(0);
  return { group: g, update, root, foot: s => [s * 0.11, MAT, FZ], grip: (t, s) => onRoot(root(t), [s * 0.135, PL[1], PL[2] + 0.01]) };
}
export function floorMat(dim = DIM) {
  const g = new THREE.Group(); mat(g, -0.3);
  return { group: g, update() {}, root: { pos: [0, MAT + LIE(dim), 0], rot: [-90, 0, 0] } };
}
// на четвереньках: лицом к +Z, корпус поднят к голове на 12° (ex.js); колени на коврике, бёдра вертикально. KR — сустав колена над ковриком
export function birdDogMat(dim = DIM) {
  const g = new THREE.Group(); mat(g, 0.15);
  const TIL = 12, r = [90 - TIL, 0, 0], KR = dim.muscle ? 0.022 : dim.real ? 0.032 : 0.05, h = dirOnRoot({ pos: [0, 0, 0], rot: r }, [0, dim.hip[1], dim.hip[2] || 0]);
  const HY = MAT + KR + dim.thigh, root = { pos: [-h[0], HY - h[1], -h[2]], rot: r };
  return { group: g, update() {}, root, TIL, A: ARM(dim) };
}

/* Без тренажёра */
export function noMachine() { return { group: new THREE.Group(), update() {}, anchors: () => ({}) }; }
