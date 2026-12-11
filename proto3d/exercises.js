/* Упражнения: тренажёр + две ключевые позы + работающие мышцы. */
import { legPress, latPulldown, noMachine } from './machines.js';
import { REST } from './model.js';

export const MUSCLE_RU = {
  chest: 'грудь', back: 'спина', shoulders: 'плечи', arms: 'руки', core: 'пресс/кор', glutes: 'ягодицы', quads: 'квадрицепс', hams: 'задняя поверхность бедра',
  pecs: 'грудные', deltFront: 'передняя дельта', deltMid: 'средняя дельта', deltRear: 'задняя дельта', biceps: 'бицепс', triceps: 'трицепс',
  forearms: 'предплечья', traps: 'трапеция', lats: 'широчайшие', rhomboids: 'середина спины', erectors: 'разгибатели спины', abs: 'прямая мышца живота',
  obliques: 'косые', gluteMax: 'большая ягодичная', gluteMed: 'средняя ягодичная', adductors: 'приводящие', calves: 'икры',
};

export const EXERCISES = {
  lp: {
    title: 'Жим ногами',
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
    title: 'Тяга верхнего блока',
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
  // стойка без тренажёра — посмотреть саму модель
  st: {
    title: 'Стойка',
    machine: noMachine,
    muscles: { lo: [], hi: [] },
    frame: { c: [0, 0.93, 0], size: [0.75, 1.9, 0.45] },
    views: { side: [-1, 0.08, 0.1], front: [0.25, 0.1, 1], top: [-0.02, 1, 0.14] },
    poses() {
      return [REST, { ...REST, shoulderL: [10, 28, 0], shoulderR: [10, 28, 0], elbowL: 25, elbowR: 25 }];
    },
  },
};
