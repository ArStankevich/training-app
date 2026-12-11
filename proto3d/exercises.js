/* Упражнения: тренажёр + позы + работающие мышцы. Диапазоны движения и подсказки — из ../ex.js (2D-схемы приложения).
   poses(m, dim) возвращает либо массив ключевых поз (равномерно по t∈[0,1]), либо функцию (t, side) → поза.
   alt: true — стороны чередуются (side 0/1 через цикл), main — ракурс по умолчанию. */
import * as THREE from 'three';
import { legPress, latPulldown, noMachine, chestPress, pecDeck, legCurl, legExt, hipAbductor, seatedRow, hyperBench, dumbbells, bridgeMat, floorMat, birdDogMat,
  onRoot, dirOnRoot, shoulderOf, handQ, handRot, eul } from './machines.js';
import { REST } from './model.js';

const SIDES = [['L', 1], ['R', -1]];
// стопы на полу перед сиденьем (как в тяге верхнего блока)
const seatFeet = (m, ik) => { for (const [S, s] of SIDES) ik['foot' + S] = { pos: m.feet(s), rot: [0, 0, 0], pole: [s * 0.15, 1, 0.3] }; return ik; };
// руки на боковых рукоятках сиденья
const seatHands = (hg, ik) => { for (const [S, s] of SIDES) ik['hand' + S] = { pos: [s * hg[0], hg[1], hg[2]], pole: [s * 0.6, -0.2, -1] }; return ik; };
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
// направление на локоть от линии плечо—кисть: полюс для IK
const poleOf = (S, E, H) => { const d = new THREE.Vector3(...sub3(H, S)).normalize(), e = new THREE.Vector3(...sub3(E, S)); return e.addScaledVector(d, -e.dot(d)).toArray(); };

export const MUSCLE_RU = {
  chest: 'грудь', back: 'спина', shoulders: 'плечи', arms: 'руки', core: 'пресс/кор', glutes: 'ягодицы', quads: 'квадрицепс', hams: 'задняя поверхность бедра',
  pecs: 'грудные', deltFront: 'передняя дельта', deltMid: 'средняя дельта', deltRear: 'задняя дельта', biceps: 'бицепс', triceps: 'трицепс',
  forearms: 'предплечья', traps: 'трапеция', lats: 'широчайшие', rhomboids: 'середина спины', erectors: 'разгибатели спины', abs: 'прямая мышца живота',
  obliques: 'косые', gluteMax: 'большая ягодичная', gluteMed: 'средняя ягодичная', adductors: 'приводящие', calves: 'икры',
};

export const EXERCISES = {
  lp: {
    title: 'Жим ногами', short: 'Жим ногами',
    machine: legPress,
    muscles: { lo: ['quads', 'glutes'], hi: ['quads', 'gluteMax'] }, // уровень real берёт список hi
    frame: { c: [0, 0.64, 0.2], size: [0.9, 1.2, 1.8] },
    views: { side: [-1, 0.16, 0.12], front: [-0.9, 0.55, 0.4], top: [-0.02, 1, 0.12] },
    // t=0 — ноги выпрямлены, t=1 — низ (колено ~90°)
    poses(m) {
      const mk = t => {
        const a = m.anchors(t);
        return {
          root: { pos: m.P, rot: [-m.REC, 0, 0] }, spine: [3], chest: [3], neck: [10], head: [4],
          clavL: [4, 6], clavR: [4, 6], gripL: 1, gripR: 1,
          ik: {
            footL: { pos: a.footL, rot: [-135, 0, 0], pole: [0.07, 0.8, 0.55] }, footR: { pos: a.footR, rot: [-135, 0, 0], pole: [-0.07, 0.8, 0.55] },
            handL: { pos: a.handL, pole: [0.7, -0.3, -1] }, handR: { pos: a.handR, pole: [-0.7, -0.3, -1] },
          },
        };
      };
      return [mk(0), mk(1)];
    },
  },
  pd: {
    title: 'Тяга верхнего блока', short: 'Верхний блок',
    machine: latPulldown,
    muscles: { lo: ['back', 'arms'], hi: ['lats', 'biceps', 'deltRear'] },
    frame: { c: [0, 1.14, 0.3], size: [0.9, 2.3, 1.3] },
    views: { side: [-1, 0.1, 0.1], front: [0.6, 0.16, 1], top: [-0.02, 1, 0.14] },
    // t=0 — руки почти прямые вверху, t=1 — рукоять у верха груди
    poses(m) {
      const mk = (t, lean, ext, clav, tilt, pole) => {
        const a = m.anchors(t);
        return {
          root: { pos: m.P, rot: [-lean, 0, 0] }, spine: [-ext], chest: [-ext], neck: [lean * 0.6 + ext], head: [ext * 0.5],
          clavL: clav, clavR: clav, gripL: 1, gripR: 1,
          ik: {
            handL: { pos: a.handL, rot: [180, 0, -tilt], pole }, handR: { pos: a.handR, rot: [180, 0, tilt], pole: [-pole[0], pole[1], pole[2]] },
            footL: { pos: a.footL, rot: [0, 0, 0], pole: [0.15, 1, 0.3] }, footR: { pos: a.footR, rot: [0, 0, 0], pole: [-0.15, 1, 0.3] },
          },
        };
      };
      return [mk(0, 4, 0, [20, 0], 8, [1, 0, 0.5]), mk(1, 13, 5, [-2, -8], 22, [0.9, -1, -0.15])];
    },
  },
  cp: {
    title: 'Жим от груди в тренажёре', short: 'Жим от груди',
    machine: chestPress,
    muscles: { lo: ['chest', 'shoulders', 'arms'], hi: ['pecs', 'deltFront', 'triceps'] },
    frame: { c: [0, 1.05, 0.05], size: [0.95, 2.1, 1.6] },
    views: { side: [-1, 0.14, 0.1], front: [0.12, 0.45, 1], top: [-0.05, 1, 0.75] }, main: 'side',
    // t=0 — кисти у груди, локти ~45° к корпусу (не 90°); t=1 — руки почти прямые, без «замка»
    poses(m) {
      return t => {
        const ik = {};
        for (const [S, s] of SIDES) { const h = m.hand(t, s); ik['hand' + S] = { pos: h.pos, rot: handRot(h.f, [-s, 0, 0], s), pole: [s * 1.05, -0.95, -0.3] }; }
        return { root: m.root, spine: [0], chest: [0], neck: [4], head: [0], gripL: 1, gripR: 1, ik: seatFeet(m, ik) };
      };
    },
  },
  pec: {
    title: 'Бабочка', short: 'Бабочка',
    machine: pecDeck,
    muscles: { lo: ['chest'], hi: ['pecs'] },
    frame: { c: [0, 1.08, 0.12], size: [1.3, 1.75, 1.0] },
    views: { side: [-1, 0.14, 0.1], front: [0.12, 0.35, 1], top: [0.04, 1, 0.5] }, main: 'top',
    // ex.js, вид сверху: руки сводятся по дуге перед грудью; разводить не дальше линии плеч, локти чуть согнуты и не меняют угол
    poses(m) {
      return t => {
        const ik = {};
        for (const [S, s] of SIDES) {
          const a = m.arm(t, s), b = m.arm(Math.min(1, t + 0.02), s), c = m.arm(Math.max(0, t - 0.02), s), mv = sub3(b.H, c.H);
          ik['hand' + S] = { pos: a.H, rot: handRot(a.f, mv, s), pole: poleOf(a.S, a.E, a.H) };
        }
        return { root: m.root, spine: [0], chest: [0], neck: [4], head: [0], clavL: [0, 4 * t], clavR: [0, 4 * t], gripL: 1, gripR: 1, ik: seatFeet(m, ik) };
      };
    },
  },
  lc: {
    title: 'Сгибание ног сидя', short: 'Сгибание ног',
    machine: legCurl,
    muscles: { lo: ['hams'], hi: ['hams'] },
    frame: { c: [0, 0.72, 0.22], size: [0.9, 1.45, 1.45] },
    views: { side: [-1, 0.12, 0.06], front: [0.45, 0.3, 1], top: [-0.02, 1, 0.14] }, main: 'side',
    // ex.js: колено от 18° (почти прямые ноги) до 112°; валик — под ахиллами, сверху валик на бёдрах
    poses(m) {
      return t => {
        const k = m.phi(t), hip = [90 - m.REC, 0, 0];
        return { root: m.root, spine: [0], chest: [0], neck: [6], head: [0], hipL: hip, hipR: hip, kneeL: k, kneeR: k, ankleL: [8], ankleR: [8],
          gripL: 1, gripR: 1, ik: seatHands(m.hg, {}) };
      };
    },
  },
  gb: {
    title: 'Ягодичный мост', short: 'Ягодичный мост',
    machine: bridgeMat,
    muscles: { lo: ['glutes', 'hams'], hi: ['gluteMax', 'hams'] },
    frame: { c: [0, 0.3, -0.15], size: [0.7, 0.65, 1.6] },
    views: { side: [-1, 0.22, 0.15], front: [0.5, 0.45, 1], top: [-0.3, 1, 0.1] }, main: 'side',
    // ex.js: таз поднимается до прямой «плечи — колени», лопатки и голова на коврике; блин на тазу придерживают руки
    poses(m) {
      return t => {
        const r = m.root(t), ik = {};
        for (const [S, s] of SIDES) {
          ik['foot' + S] = { pos: m.foot(s), rot: [0, 0, 0], pole: [s * 0.2, 1, 0.3] };
          ik['hand' + S] = { pos: m.grip(t, s), pole: dirOnRoot(r, [s, -0.2, -1]) };
        }
        // лопатки — опора, корпус наклоняется к голове: шея сгибается на тот же угол, голова остаётся на коврике
        return { root: r, spine: [-2 * t], chest: [0], neck: [-3 + 31 * t], head: [-3 + 6 * t], gripL: 0.8, gripR: 0.8, ik };
      };
    },
  },
  dbg: {
    title: 'Dead Bug («мёртвый жук»)', short: 'Dead Bug', alt: true,
    machine: floorMat,
    muscles: { lo: ['core'], hi: ['abs', 'obliques'] },
    frame: { c: [0, 0.38, -0.15], size: [0.7, 0.8, 2.15] },
    views: { side: [-1, 0.32, 0.3], front: [0.45, 0.5, 1], top: [-0.3, 1, 0.08] }, main: 'side',
    // ex.js: руки вверх, бёдра вертикально, колени 90°; одна рука за голову и противоположная нога вперёд почти до пола; поясница прижата
    poses(m) {
      const arm = x => [90 + 82 * x, 5, 0], hip = x => [90 - 78 * x, 2, 0], knee = x => 90 - 84 * x;
      return (t, side) => {
        const a = side ? [t, 0] : [0, t], l = side ? [0, t] : [t, 0];   // side 0: правая рука + левая нога
        return { root: m.root, spine: [0], chest: [0], neck: [-3], head: [-3],
          shoulderL: arm(a[0]), shoulderR: arm(a[1]), elbowL: 4, elbowR: 4, wristL: [0, 0], wristR: [0, 0],
          hipL: hip(l[0]), hipR: hip(l[1]), kneeL: knee(l[0]), kneeR: knee(l[1]), ankleL: [-15], ankleR: [-15], gripL: 0.25, gripR: 0.25 };
      };
    },
  },
  row: {
    title: 'Горизонтальная тяга блока', short: 'Горизонтальная тяга',
    machine: seatedRow,
    muscles: { lo: ['back', 'arms'], hi: ['lats', 'rhomboids', 'deltRear', 'biceps'] },
    frame: { c: [0, 0.62, 0.55], size: [0.8, 1.3, 2.1] },
    views: { side: [-1, 0.14, 0.04], front: [0.45, 0.35, 1], top: [-0.02, 1, 0.12] }, main: 'side',
    // ex.js: корпус от 4° вперёд до 4° назад; рукоять от почти прямых рук к животу, локти вдоль корпуса
    poses(m) {
      return t => {
        const r = m.root(t), h = m.hand(t), ik = {};
        for (const [S, s] of SIDES) {
          ik['hand' + S] = { pos: [s * m.GX, h[1], h[2]], rot: handRot([0, 0, 1], [-s, 0, 0], s), pole: [s * 0.35, -1, -0.9] };
          ik['foot' + S] = { pos: m.foot(s), rot: [-90, 0, 0], pole: [s * 0.1, 1, 0] };
        }
        return { root: r, spine: [0], chest: [-2 * t], neck: [-r.rot[0]], head: [0], clavL: [0, 6 - 10 * t], clavR: [0, 6 - 10 * t], gripL: 1, gripR: 1, ik };
      };
    },
  },
  hyp: {
    title: 'Гиперэкстензия', short: 'Гиперэкстензия',
    machine: hyperBench,
    muscles: { lo: ['glutes', 'back', 'hams'], hi: ['gluteMax', 'erectors', 'hams'] },
    frame: { c: [0, 0.75, 0.3], size: [0.8, 1.5, 1.9] },
    views: { side: [-1, 0.1, 0.02], front: [0.5, 0.25, 1], top: [-0.02, 1, 0.14] }, main: 'side',
    // ex.js: наклон 72° с ровной спиной → подъём только до прямой линии «ноги — корпус», без прогиба; руки скрещены на груди
    poses(m, dim) {
      const SY = shoulderOf(dim)[1];
      return t => {
        const r = m.root(t), ik = {};
        for (const [S, s] of SIDES) {
          ik['hand' + S] = { pos: onRoot(r, [-s * 0.11, SY - 0.12 - (s > 0 ? 0 : 0.03), 0.15 + (s > 0 ? 0 : 0.03)]), pole: dirOnRoot(r, [s * 0.8, -1, 0.3]) };
          ik['foot' + S] = { pos: m.foot(s), rot: [45, 0, 0], pole: m.fr };
        }
        return { root: r, spine: [0], chest: [0], neck: [3], head: [3], gripL: 0.5, gripR: 0.5, ik };
      };
    },
  },
  le: {
    title: 'Разгибание ног', short: 'Разгибание ног',
    machine: legExt,
    muscles: { lo: ['quads'], hi: ['quads'] },
    frame: { c: [0, 0.72, 0.25], size: [0.9, 1.45, 1.5] },
    views: { side: [-1, 0.12, 0.06], front: [0.45, 0.3, 1], top: [-0.02, 1, 0.14] }, main: 'side',
    // ex.js: колено от 100° до 12° (почти прямые), валик на передней части голени над стопой
    poses(m) {
      return t => {
        const k = m.phi(t), hip = [90 - m.REC, 0, 0];
        return { root: m.root, spine: [0], chest: [0], neck: [6], head: [0], hipL: hip, hipR: hip, kneeL: k, kneeR: k, ankleL: [6], ankleR: [6],
          gripL: 1, gripR: 1, ik: seatHands(m.hg, {}) };
      };
    },
  },
  abd: {
    title: 'Отведение ног в тренажёре', short: 'Отведение ног',
    machine: hipAbductor,
    muscles: { lo: ['glutes'], hi: ['gluteMed'] },
    frame: { c: [0.05, 0.78, 0.15], size: [1.05, 1.5, 1.0] },
    views: { side: [-1, 0.25, 0.3], front: [0.12, 0.5, 1], top: [-0.5, 1, 0.55] }, main: 'top',
    // ex.js, вид сверху: бёдра от 6° до 32° в каждую сторону, подушки снаружи коленей
    poses(m) {
      return t => {
        const a = m.ab(t), hip = [90 - m.REC, a, 0];
        return { root: m.root, spine: [0], chest: [0], neck: [5], head: [0], hipL: hip, hipR: hip, kneeL: 90, kneeR: 90, ankleL: [0], ankleR: [0],
          gripL: 1, gripR: 1, ik: seatHands(m.hg, {}) };
      };
    },
  },
  lr: {
    title: 'Махи гантелями в стороны', short: 'Махи в стороны',
    machine: dumbbells,
    muscles: { lo: ['shoulders'], hi: ['deltMid'] },
    frame: { c: [0, 0.98, 0.05], size: [1.78, 1.95, 0.5] },
    views: { side: [-1, 0.1, 0.12], front: [0.15, 0.12, 1], top: [-0.02, 1, 0.3] }, main: 'front',
    // ex.js, вид спереди: руки от бёдер до уровня плеч, локти чуть согнуты и чуть выше кистей, плечи опущены
    poses(m) {
      return t => {
        const ik = {};
        for (const [S, s] of SIDES) { const a = m.arm(t, s); ik['hand' + S] = { pos: a.H, rot: handRot(a.f, a.palm, s), pole: a.pole }; }
        return { ...REST, root: m.root, spine: [0], chest: [0], neck: [0], head: [0], clavL: [-2, 0], clavR: [-2, 0], hipL: [0, 3, 0], hipR: [0, 3, 0], gripL: 1, gripR: 1, ik };
      };
    },
  },
  bdg: {
    title: 'Bird Dog («птица-собака»)', short: 'Bird Dog', alt: true,
    machine: birdDogMat,
    muscles: { lo: ['glutes', 'back', 'core'], hi: ['gluteMax', 'erectors', 'abs'] },
    frame: { c: [0, 0.45, 0.05], size: [0.7, 0.9, 2.3] },
    views: { side: [-1, 0.25, 0.3], front: [0.5, 0.35, 1], top: [0, 1, -0.14] }, main: 'side',
    // ex.js: кисти под плечами, колени под тазом; рука вперёд и противоположная нога назад до линии корпуса, таз не поворачивается
    poses(m, dim) {
      // опорная нога: голень поднята назад на 16°, пальцы подогнуты и упираются в коврик
      const MY = 0.012 + 0.022, sup = { hip: [90 - m.TIL, 0, 0], knee: 106, ankle: [-12] }, ext = { hip: [-14, 0, 0], knee: 1, ankle: [0] };
      const leg = x => ({ hip: sup.hip.map((v, i) => v + (ext.hip[i] - v) * x), knee: sup.knee + (ext.knee - sup.knee) * x, ankle: [sup.ankle[0] * (1 - x)] });
      return (t, side) => {
        const ik = {}, mvArm = side ? 'L' : 'R', mvLeg = side ? 'R' : 'L';     // side 0: правая рука + левая нога
        for (const [S, s] of SIDES) {
          const Sh = onRoot(m.root, shoulderOf(dim, s)), M0 = [Sh[0], MY, Sh[2] + 0.02], q0 = handQ([0, 0, 1], [0, -1, 0], s);
          if (S !== mvArm) { ik['hand' + S] = { pos: M0, rot: eul(q0), pole: [s * 0.3, 0, -1] }; continue; }
          const g0 = Math.atan2(M0[2] - Sh[2], Sh[1] - M0[1]), g = g0 + (98 * Math.PI / 180 - g0) * t, r0 = Math.hypot(M0[2] - Sh[2], Sh[1] - M0[1]);
          const d = [0, -Math.cos(g), Math.sin(g)], rr = r0 + (m.A - 0.01 - r0) * t;
          ik['hand' + S] = { pos: [Sh[0], Sh[1] + d[1] * rr, Sh[2] + d[2] * rr], rot: eul(q0.clone().slerp(handQ(d, [-s, 0, 0], s), t)), pole: [s * 0.3, -0.2, -1] };
        }
        const p = { root: m.root, spine: [0], chest: [0], neck: [7], head: [7], gripL: 0, gripR: 0, ik };
        for (const [S] of SIDES) { const l = leg(S === mvLeg ? t : 0); p['hip' + S] = l.hip; p['knee' + S] = l.knee; p['ankle' + S] = l.ankle; }
        return p;
      };
    },
  },
  // стойка без тренажёра — посмотреть саму модель
  st: {
    title: 'Стойка', hidden: true,
    machine: noMachine,
    muscles: { lo: [], hi: [] },
    frame: { c: [0, 0.93, 0], size: [0.75, 1.9, 0.45] },
    views: { side: [-1, 0.08, 0.1], front: [0.25, 0.1, 1], top: [-0.02, 1, 0.14] },
    poses() {
      return [REST, { ...REST, shoulderL: [10, 28, 0], shoulderR: [10, 28, 0], elbowL: 25, elbowR: 25 }];
    },
  },
  // атлас (режим «Атлас»): анатомическая стойка — руки чуть отведены, ладони вперёд, видны внутренняя сторона рук и бока
  atlas: {
    title: 'Атлас', hidden: true,
    machine: noMachine,
    muscles: { lo: [], hi: [] },
    frame: { c: [0, 0.93, 0], size: [0.9, 1.9, 0.45] },
    views: { front: [0, 0.06, 1] },
    poses() {
      const p = { ...REST, shoulderL: ATLAS_ARM, shoulderR: ATLAS_ARM, elbowL: 6, elbowR: 6, wristL: [0, 0, 75], wristR: [0, 0, 75],
        hipL: [0, 3, 0], hipR: [0, 3, 0], gripL: 0.12, gripR: 0.12, neck: [0], head: [0] };
      return () => p;
    },
  },
};
const ATLAS_ARM = [0, 22, 15];   // отведение 22°, наружная ротация 15°
