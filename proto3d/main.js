/* Демо: 3D-модель на тренажёре. Параметры URL: mode=atlas (режим «Атлас»: одна модель, мышцы по касанию; reg=id области из REGIONS),
   ex=id из exercises.js, embed=1 (встроено в приложение), debug=1 (счётчик кадров), отладка: detail=muscle|lo|hi|real, lod=hi|std,
   view=side|front|top|back (по умолчанию — основной ракурс упражнения), t=0..1, side=0|1 (сторона в упражнениях с чередованием), paused=1, bench=1, hl=группы через запятую */
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { Human, lerpPose } from './model.js';
import { EXERCISES, MUSCLE_RU } from './exercises.js';

const $ = s => document.querySelector(s);
const qs = new URLSearchParams(location.search), EMBED = qs.get('embed') === '1';
document.body.classList.toggle('embed', EMBED); document.body.classList.toggle('debug', qs.get('debug') === '1');
const state = {
  mode: 'ex', reg: null,                       // режим: 'ex' — упражнения, 'atlas' — атлас; reg — выбранная область атласа
  ex: qs.get('ex') in EXERCISES && qs.get('ex') !== 'atlas' ? qs.get('ex') : 'lp',
  detail: ['lo', 'hi', 'real', 'muscle'].includes(qs.get('detail')) ? qs.get('detail') : 'muscle',
  lod: qs.get('lod') === 'std' ? 'std' : 'hi',
  view: ['side', 'front', 'top', 'back', 'q'].includes(qs.get('view')) ? qs.get('view') : null,
  paused: qs.get('paused') === '1',
  t: qs.has('t') ? Math.min(1, Math.max(0, +qs.get('t') || 0)) : null,
  side: qs.has('side') ? (+qs.get('side') ? 1 : 0) : null,
};
// ряд упражнений: прокручиваемые «чипы»
$('#exs').innerHTML = Object.entries(EXERCISES).filter(([, d]) => !d.hidden).map(([id, d]) => `<button data-ex="${id}" title="${d.title}">${d.short || d.title}</button>`).join('');
/* Атлас: области — кости рига (положение берётся из загруженной модели в позе атласа, поэтому кадр следует за её пропорциями),
   dir — откуда смотреть (x — слева от модели, z — спереди), pad — запас вокруг костей, м; top — добавить макушку */
const REGIONS = [
  { id: 'all', name: 'Всё тело', bones: ['head', 'middle_03_l', 'middle_03_r', 'ball_l', 'ball_r', 'foot_l', 'foot_r'], top: true, dir: [0, 0.06, 1], pad: 0.08 },
  { id: 'chest', name: 'Плечи и грудь', bones: ['upperarm_l', 'upperarm_r', 'neck_01', 'spine_02'], dir: [0, 0.16, 1], pad: 0.1 },
  { id: 'back', name: 'Спина', bones: ['neck_01', 'upperarm_l', 'upperarm_r', 'pelvis'], dir: [0, 0.12, -1], pad: 0.1 },
  { id: 'arms', name: 'Руки', bones: ['clavicle_l', 'upperarm_l', 'lowerarm_l', 'middle_03_l'], dir: [0.6, 0.08, 1], pad: 0.08 },
  { id: 'abs', name: 'Пресс и бока', bones: ['spine_01', 'spine_03', 'thigh_l', 'thigh_r'], dir: [0.35, 0.05, 1], pad: 0.13 },
  { id: 'thf', name: 'Бёдра спереди', bones: ['thigh_l', 'thigh_r', 'calf_l', 'calf_r'], dir: [0, 0.05, 1], pad: 0.1 },
  { id: 'thb', name: 'Бёдра сзади', bones: ['pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r'], dir: [0, 0.05, -1], pad: 0.1 },
  { id: 'shin', name: 'Голени', bones: ['calf_l', 'calf_r', 'foot_l', 'foot_r'], dir: [0.35, 0.08, -1], pad: 0.08 },
];
const FACES = { front: [0, 0.06, 1], back: [0, 0.06, -1], left: [1, 0.06, 0], right: [-1, 0.06, 0] };   // «Спереди/Сзади/Слева/Справа» — вокруг текущей цели
$('#regs').innerHTML = REGIONS.map(r => `<button data-reg="${r.id}">${r.name}</button>`).join('');

const ZOOM = +qs.get('zoom') || 1, EXTRA_VIEWS = { back: [0.35, 0.12, -1], q: [-0.75, 0.3, 0.8] }; // отладочные ракурсы; zoom и cx/cy/cz — приближение и сдвиг центра кадра
// отладка: pose={"spine":[30]} — поправка позы, theme=dark|light
const POSE = qs.get('pose') ? JSON.parse(qs.get('pose')) : null;
if (qs.get('theme')) document.documentElement.style.colorScheme = qs.get('theme');
const canvas = $('#c'), stageEl = $('#stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8c867e, 1.55));
const sun = new THREE.DirectionalLight(0xfff6ea, 2.3); scene.add(sun, sun.target);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12;
// настройки камеры по режимам: в атласе — сдвиг двумя пальцами, приближение вплотную (предплечье во весь экран), к точке под пальцами
const CTL = { ex: { pan: false, min: 1.2, max: 14, pol: 0.53, near: 0.1, cur: false }, atlas: { pan: true, min: 0.22, max: 7, pol: 0.9, near: 0.02, cur: true } };
function setControls(m) {
  const c = CTL[m]; controls.enablePan = c.pan; controls.minDistance = c.min; controls.maxDistance = c.max; controls.maxPolarAngle = Math.PI * c.pol;
  controls.zoomToCursor = c.cur; camera.near = c.near; camera.updateProjectionMatrix();
}
setControls('ex');

// мягкая «тень» под тренажёром
const shadow = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(0.55, 'rgba(0,0,0,.16)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.002; scene.add(m); return m;
})();

const human = new Human(); scene.add(human.group);
const built = {};       // тренажёры и позы строятся один раз
let cur = null, dirty = true, camTween = null;
const V3 = THREE.Vector3, SUN_OFF = new V3(1.5, 4, 1), _v = new V3(), _w = new V3(), _u = new V3(), _sph = new THREE.Spherical();

const HL = qs.get('hl') ? qs.get('hl').split(',') : null; // отладка: подсветить заданные группы
const muscles = def => HL ? { lo: HL, hi: HL } : def.muscles;
// тренажёр строится под пропорции модели: у процедурной и реалистичной они немного разные
function setExercise(id, keepView, view) {
  state.ex = id; const def = EXERCISES[id], key = id + (human.dim.muscle ? ':muscle' : human.dim.real ? ':real' : '');
  if (!built[key]) { const m = def.machine(human.dim); built[key] = { m, poses: def.poses(m, human.dim) }; scene.add(m.group); }
  for (const k in built) built[k].m.group.visible = k === key;
  cur = { def, ...built[key] };
  const f = def.frame; shadow.position.set(f.c[0], 0.002, f.c[2]); shadow.scale.set(f.size[0] * 1.7, f.size[2] * 1.35, 1);
  human.highlight(id === 'atlas' ? def.muscles : muscles(def)); human.muscle?.len.reset();
  legend(); lastT = -1;
  if (!keepView) setView(view || def.main || 'side', true); sync(); dirty = true;
  const c = $('#exs'), b = c.querySelector(`[data-ex="${id}"]`); if (b) c.scrollLeft = b.offsetLeft - (c.clientWidth - b.offsetWidth) / 2;
}
// «Работают: …»; на уровне «Мышцы» — шкала цвета по длине
function legend() {
  const m = muscles(cur.def), list = state.mode === 'atlas' ? '' : (m[state.detail] || m.hi).map(g => MUSCLE_RU[g] || g).join(', '), el = $('#legend');
  const lg = state.detail === 'muscle' ? '<span class="lg">растянута <b></b> сокращена</span>' : '';
  if (EMBED) { el.hidden = !lg || state.mode === 'atlas'; el.innerHTML = lg; return; }   // в приложении список «Работают» — в тексте под моделью
  el.hidden = !list; el.innerHTML = '<i></i>Работают: ' + list + lg;
}
let loadSeq = 0;
async function setDetail(d) {
  const seq = ++loadSeq; state.detail = d; sync();
  const heavy = d === 'real' || d === 'muscle';
  if (heavy && (d === 'real' ? !human.real : human.muscle?.lod !== state.lod)) {   // модель — несколько МБ, грузим при первом выборе
    $('#loading').hidden = false;
    try { await (d === 'real' ? human.loadReal('./assets/') : human.loadMuscle('./assets/', state.lod)); }
    catch (e) { console.error(e); $('#loading').textContent = 'Не удалось загрузить модель'; setTimeout(() => { $('#loading').hidden = true; $('#loading').textContent = 'Загрузка модели…'; }, 2500); if (seq === loadSeq) setDetail('hi'); return; }
    $('#loading').hidden = true;
    if (seq !== loadSeq) return;                 // пока грузилось, выбрали другой уровень
  }
  closeCard(); human.setDetail(d); $('#credits').hidden = !heavy; $('#mhint').hidden = human.detail !== 'muscle';
  if (cur) setExercise(state.ex, true);
  sync(); dirty = true;
}
// расстояние, с которого габарит (центр c, размеры size) целиком помещается в кадр
function fitBox(c, size, dirArr, k = 1.04) {
  const dir = new V3(...dirArr).normalize(), m = new THREE.Matrix4().lookAt(dir, new V3(), new V3(0, 1, 0));
  const rx = new V3().setFromMatrixColumn(m, 0), ry = new V3().setFromMatrixColumn(m, 1);
  const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect; let dist = 0;
  for (let i = 0; i < 8; i++) {
    const p = new V3((i & 1 ? 0.5 : -0.5) * size[0], (i & 2 ? 0.5 : -0.5) * size[1], (i & 4 ? 0.5 : -0.5) * size[2]);
    dist = Math.max(dist, p.dot(dir) + Math.abs(p.dot(rx)) / th, p.dot(dir) + Math.abs(p.dot(ry)) / tv);
  }
  return { pos: c.clone().addScaledVector(dir, dist * k), target: c };
}
const fit = dirArr => { const f = cur.def.frame; return fitBox(new V3(f.c[0] + (+qs.get('cx') || 0), f.c[1] + (+qs.get('cy') || 0), f.c[2] + (+qs.get('cz') || 0)), f.size, dirArr, 1.04 / ZOOM); };
function setView(v, instant) {
  state.view = v; flyTo(fit(cur.def.views[v] || EXTRA_VIEWS[v]), instant ? 0 : 450);
  sync();
}
/* Перелёт камеры: смещение от цели — в сферических координатах (поворот вокруг цели, а не напрямик сквозь модель),
   расстояние — геометрически, цель — линейно; ms = 0 — сразу */
function flyTo(to, ms = 400) {
  if (!ms) { camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); camTween = null; dirty = true; return; }
  const s0 = new THREE.Spherical().setFromVector3(_v.subVectors(camera.position, controls.target)), s1 = new THREE.Spherical().setFromVector3(_v.subVectors(to.pos, to.target));
  camTween = { s0, s1, dth: ((s1.theta - s0.theta) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI, t0: controls.target.clone(), t1: to.target.clone(), s: performance.now(), d: ms };
  dirty = true;
}
// сдвиг камеры вместе с целью (взгляд прежний)
const moveBy = (d, ms = 400) => flyTo({ pos: camera.position.clone().add(d), target: controls.target.clone().add(d) }, ms);

/* ---------- Атлас ---------- */
const regionPts = R => {
  const B = human.muscle.B, pts = R.bones.map(n => B[n].getWorldPosition(new V3()));
  if (R.top) { const h = B.head.getWorldPosition(new V3()), n = B.neck_01.getWorldPosition(new V3()); pts.push(h.setY(h.y + 1.9 * (h.y - n.y))); }   // макушка
  return pts;
};
function region(id, instant) {
  const R = REGIONS.find(r => r.id === id); if (!R || !human.muscle) return;
  human.group.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromPoints(regionPts(R)).expandByScalar(R.pad), size = b.getSize(new V3());
  // верх экрана занят переключателем режима: кадр — в оставшейся части
  const H = stageEl.clientHeight, top = $('#mode').offsetTop + $('#mode').offsetHeight + 4, to = fitBox(b.getCenter(new V3()), size.toArray(), R.dir, H / (H - top));
  const dist = to.pos.distanceTo(to.target), up = new V3(...R.dir).normalize().cross(new V3(0, 1, 0)).cross(new V3(...R.dir).normalize()).normalize();
  up.multiplyScalar(top / 2 * 2 * dist * Math.tan(camera.fov * Math.PI / 360) / H); to.pos.add(up); to.target.add(up);
  state.reg = id; closeCard(); flyTo(to, instant ? 0 : 400); sync();
  const c = $('#regs'), e = c.querySelector(`[data-reg="${id}"]`); if (e) c.scrollLeft = e.offsetLeft - (c.clientWidth - e.offsetWidth) / 2;
}
// «Спереди/Сзади/…»: облёт вокруг текущей цели на том же расстоянии
function face(f) {
  const d = new V3(...FACES[f]).normalize().multiplyScalar(camera.position.distanceTo(controls.target));
  state.reg = null; flyTo({ pos: controls.target.clone().add(d), target: controls.target.clone() }); sync();
}
/* Границы цели: внутри «капсул» вокруг отрезков между костями в позе атласа (радиус, м — примерно толщина тела там с запасом),
   поэтому сдвиг двумя пальцами и приближение к пальцам не уводят цель в пустоту рядом с телом. Отрезки — один раз при входе в атлас;
   проверка — каждый кадр, без выделения памяти */
const CHAINS = [[0.19, 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01'], [0.11, 'neck_01', 'head', 'top'],
  ...['l', 'r'].flatMap(s => [[0.13, 'spine_03', 'clavicle_' + s, 'upperarm_' + s], [0.08, 'upperarm_' + s, 'lowerarm_' + s, 'hand_' + s, 'middle_03_' + s],
    [0.19, 'pelvis', 'thigh_' + s], [0.11, 'thigh_' + s, 'calf_' + s, 'foot_' + s, 'ball_' + s]])];
let SEG = null;
function atlasBounds() {
  human.group.updateMatrixWorld(true);
  const B = human.muscle.B, top = regionPts(REGIONS[0]).at(-1), P = n => n === 'top' ? top : B[n].getWorldPosition(new V3()), a = [];
  for (const [r, ...ch] of CHAINS) for (let i = 1; i < ch.length; i++) a.push(...P(ch[i - 1]).toArray(), ...P(ch[i]).toArray(), r);
  SEG = Float32Array.from(a);
}
function clampTarget() {
  if (!SEG) return; const t = controls.target; let best = 1e9, bx = 0, by = 0, bz = 0, bd = 0;
  for (let i = 0; i < SEG.length; i += 7) {   // капсула, из которой цель выходит меньше всего
    const ax = SEG[i], ay = SEG[i + 1], az = SEG[i + 2], dx = SEG[i + 3] - ax, dy = SEG[i + 4] - ay, dz = SEG[i + 5] - az;
    const k = Math.min(1, Math.max(0, ((t.x - ax) * dx + (t.y - ay) * dy + (t.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
    const px = ax + dx * k, py = ay + dy * k, pz = az + dz * k, d = Math.sqrt((t.x - px) ** 2 + (t.y - py) ** 2 + (t.z - pz) ** 2), out = d - SEG[i + 6];
    if (out <= 0) return;
    if (out < best) { best = out; bx = px; by = py; bz = pz; bd = d; }
  }
  const k = best / bd; _v.set((bx - t.x) * k, (by - t.y) * k, (bz - t.z) * k);
  t.add(_v); camera.position.add(_v); dirty = true;
}
let exPrev = null, detailPrev = null;
/* Переключение режима. opt.ex — упражнение при возврате, opt.keep — не закрывать карточку (выбор из «Работает в») */
async function setMode(m, opt = {}) {
  if (m === state.mode && !opt.force) return;
  if (!opt.keep) closeCard();
  const A = m === 'atlas'; state.mode = m;
  document.body.classList.toggle('atlas', A); setControls(m);
  const u = new URL(location.href); A ? u.searchParams.set('mode', 'atlas') : u.searchParams.delete('mode'); u.searchParams.delete('reg'); history.replaceState(null, '', u);
  if (A) {
    if (cur && cur.def !== EXERCISES.atlas) exPrev = state.ex;
    detailPrev ??= state.detail;
    if (human.detail !== 'muscle') { await setDetail('muscle'); if (human.detail !== 'muscle') return setMode('ex'); }
    if (state.mode !== 'atlas') return;   // пока грузилось, переключили обратно
    setExercise('atlas', true); apply(0); atlasBounds(); region(REGIONS.some(r => r.id === opt.reg) ? opt.reg : 'all', !!opt.instant);
  } else {
    setExercise(opt.ex || exPrev || 'lp');
    if (!opt.keep && detailPrev && detailPrev !== state.detail) setDetail(detailPrev);
    detailPrev = null;
  }
  sync(); dirty = true;
}
function sync() {
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === state.mode);
  for (const b of document.querySelectorAll('[data-reg]')) b.setAttribute('aria-pressed', b.dataset.reg === state.reg);
  for (const b of document.querySelectorAll('[data-ex]')) b.setAttribute('aria-pressed', b.dataset.ex === state.ex);
  for (const b of document.querySelectorAll('[data-detail]')) b.setAttribute('aria-pressed', b.dataset.detail === state.detail);
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === state.view);
  $('#pause').textContent = state.paused ? '▶ Пуск' : '❚❚ Пауза';
  $('#pause').setAttribute('aria-pressed', state.paused);
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mode) setMode(b.dataset.mode);
  else if (b.dataset.ex) b.closest('#mcard') && state.mode === 'atlas' ? toExercise(b.dataset.ex) : setExercise(b.dataset.ex);
  else if (b.dataset.reg) region(b.dataset.reg);
  else if (b.dataset.face) face(b.dataset.face);
  else if (b.dataset.detail) setDetail(b.dataset.detail);
  else if (b.dataset.view) setView(b.dataset.view);
  else if (b.id === 'pause') { state.paused = !state.paused; state.t = null; last = 0; sync(); }
  else if (b.id === 'mclose') closeCard();
  else if (b.id === 'mmore') toggleCard();
  else if (b.id === 'mhint') hintCard();
});
controls.addEventListener('change', () => { dirty = true; });
controls.addEventListener('start', () => { camTween = null; });
const leaveReg = () => { if (state.reg) { state.reg = null; sync(); } };   // камеру повели сами — область больше не «выбрана»
canvas.addEventListener('wheel', leaveReg, { passive: true });

/* «Что за мышца?»: касание без сдвига (< TAP_PX и < TAP_MS; иначе это вращение) — GPU-пикинг, снизу карточка, сразу, без ожидания.
   Атлас: второе касание в пределах DBL_MS и DBL_PX от первого — «двойное»: цель камеры в точку поверхности под пальцем и шаг приближения.
   Касание пустого места, кости или тренажёра закрывает карточку. Второй палец (масштаб, сдвиг) отменяет касание */
const TAP_MS = 300, TAP_PX = 6, DBL_MS = 320, DBL_PX = 30;
let RU = null, tap = null, lastTap = null;
const card = { row: -1, pct: -1, dir: -1, d: null, p: null }, esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), hit = new THREE.Vector4();
let cardFull = false; try { cardFull = sessionStorage.getItem('proto3d.card') === 'full'; } catch {}   // «подробнее» — до конца сеанса
canvas.addEventListener('pointerdown', e => {
  if (!e.isPrimary) { tap = lastTap = null; leaveReg(); return; }
  const dbl = state.mode === 'atlas' && lastTap && e.timeStamp - lastTap.t < DBL_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < DBL_PX;
  tap = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, dbl };
});
canvas.addEventListener('pointermove', e => { if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_PX) { tap = lastTap = null; leaveReg(); } });
canvas.addEventListener('pointercancel', () => { tap = lastTap = null; });
canvas.addEventListener('pointerup', e => {
  const p = tap; tap = null;
  if (!p || e.pointerId !== p.id || e.timeStamp - p.t >= TAP_MS || Math.hypot(e.clientX - p.x, e.clientY - p.y) >= TAP_PX) { lastTap = null; return; }
  if (p.dbl) { lastTap = null; onDouble(e.clientX, e.clientY); }
  else { lastTap = { x: e.clientX, y: e.clientY, t: e.timeStamp }; onTap(e.clientX, e.clientY); }
});
// пикинг в точке экрана: строка мышцы, точка поверхности — в hit (w = 0 — мимо)
function pickAt(x, y) {
  hit.w = 0; const M = human.detail === 'muscle' && human.muscle; if (!M) return -1;
  const r = canvas.getBoundingClientRect(); shadow.visible = false;   // полупрозрачная тень в пикинге стала бы непрозрачной
  const row = M.pick(renderer, scene, camera, x - r.left, y - r.top, r.width, r.height, hit); shadow.visible = true;
  return row >= 0 && M.meta.muscles[row]?.kind === 'muscle' ? row : -1;
}
async function onTap(x, y) {
  const M = human.detail === 'muscle' && human.muscle; if (!M) return;
  const row = pickAt(x, y), P = hit.w ? new V3(hit.x, hit.y, hit.z) : null;
  if (row < 0) return closeCard();
  RU ??= await fetch('./assets/muscles_ru.json').then(r => r.json()).catch(() => ({}));
  if (human.muscle === M) showCard(M, row, P);
}
// двойное касание (атлас): точка — в центр свободной части экрана, расстояние до неё — вдвое меньше (не ближе минимума)
function onDouble(x, y) {
  pickAt(x, y); if (!hit.w) return;
  leaveReg(); const P = new V3(hit.x, hit.y, hit.z), dist = Math.max(controls.minDistance * 1.05, Math.min(camera.position.distanceTo(P) * 0.5, controls.maxDistance));
  const dir = _w.subVectors(camera.position, controls.target).normalize(), to = { pos: P.clone().addScaledVector(dir, dist), target: P.clone() };
  const H = stageEl.clientHeight, dy = H / 2 - wantY();   // на сколько пикселей поднять точку над центром
  if (dy > 0) { camera.updateMatrixWorld(); _u.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(-dy * 2 * dist * Math.tan(camera.fov * Math.PI / 360) / H); to.pos.add(_u); to.target.add(_u); }
  flyTo(to, 400);
}
// где на экране держать выбранное: над карточкой (верх свободной части — не выше середины экрана)
function wantY() {
  const c = $('#mcard'), H = stageEl.clientHeight; if (c.hidden) return H / 2;
  const T = c.offsetTop; return Math.min(H / 2, T - Math.max(70, 0.3 * T));
}
/* После открытия карточки (или смены мышцы, разворота): если точка P мышцы под карточкой — плавно сдвинуть камеру так,
   чтобы мышца оказалась над ней. Только в эти моменты: дальше камера — в руках пользователя */
function unblock(P) {
  const c = $('#mcard'); if (c.hidden || !P) return;
  camera.updateMatrixWorld(); _v.copy(P).project(camera); if (Math.abs(_v.z) > 1) return;
  const H = stageEl.clientHeight, sy = (1 - _v.y) / 2 * H; if (sy < c.offsetTop - 16) return;
  const depth = _w.subVectors(P, camera.position).dot(_u.setFromMatrixColumn(camera.matrixWorld, 2).negate());
  moveBy(_u.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(-(sy - wantY()) * 2 * depth * Math.tan(camera.fov * Math.PI / 360) / H).clone());
}
// карточка: компактная (название и «что делает» в одну строку) или подробная; длина — только в режиме упражнений
function showCard(M, row, P) {
  const m = M.meta.muscles[row], d = RU[m.name] || {}, g = m.group;
  const exs = g ? Object.entries(EXERCISES).filter(([, e]) => !e.hidden && e.muscles.hi.includes(g)) : [];
  M.select(row); card.row = row; card.p = P || M.centre(row, new V3());
  card.d = { name: d.ru || m.name.replace(/[()]/g, ''), lat: d.lat, does: d.does, where: d.where, g, exs };
  renderCard(); unblock(card.p);
}
function renderCard() {
  const d = card.d, c = $('#mcard'); card.pct = card.dir = -1;
  $('#mbody').innerHTML = `<h2>${esc(d.name)}</h2>` + (cardFull
    ? (d.lat ? `<div class="lat">${esc(d.lat)}</div>` : '') + (d.does ? `<p>${esc(d.does)}</p>` : '') + (d.where ? `<p class="mute">Где: ${esc(d.where)}</p>` : '')
      + (d.g ? `<p><b>Группа:</b> ${esc(MUSCLE_RU[d.g] || d.g)}</p>` : '')
      + (d.exs.length ? `<div class="mex"><b>Работает в:</b> ${d.exs.map(([id, e]) => `<button data-ex="${id}">${esc(e.short || e.title)}</button>`).join('')}</div>` : '')
      + (state.mode === 'atlas' ? '' : '<p id="mnow"></p>') + '<button id="mmore" aria-expanded="true">свернуть ▴</button>'
    : `<div class="does1"><span>${esc(d.does || '')}</span><button id="mmore" aria-expanded="false">подробнее ▾</button></div>`);
  c.classList.toggle('full', cardFull); c.hidden = false; c.scrollTop = 0; cardNow(); sync(); dirty = true;
}
function toggleCard() {
  if (!card.d) return; cardFull = !cardFull; try { sessionStorage.setItem('proto3d.card', cardFull ? 'full' : 'mini'); } catch {}
  renderCard(); unblock(card.p);
}
// «Работает в» в атласе: в режим упражнений с этим упражнением, мышца остаётся выбранной
async function toExercise(id) {
  const row = card.row; await setMode('ex', { ex: id, keep: true });
  const M = human.muscle; if (row < 0 || human.detail !== 'muscle') return closeCard();
  apply(state.t ?? phase(clock)); M.track(true, 0);                 // поза упражнения сразу — центр мышцы в ней
  showCard(M, row, null);
}
function hintCard() {
  closeCard();
  $('#mbody').innerHTML = '<h2>Что за мышца?</h2><p>Коснитесь мышцы на модели — покажу, как она называется, что делает, в каких упражнениях работает'
    + (state.mode === 'atlas' ? '.</p><p class="mute">Двойное касание — приблизить это место. Двумя пальцами — сдвинуть и масштабировать, одним — вращать.</p>' : ' и сокращается ли сейчас.</p>');
  $('#mcard').classList.add('full'); $('#mcard').hidden = false;
}
// «Сейчас»: длина относительно стоя и куда меняется; проверяется каждый кадр, текст — только при изменении
function cardNow() {
  const L = human.muscle?.len; if (card.row < 0 || !L || !cardFull || state.mode === 'atlas') return;
  const v = L.ratio[card.row], s = L.rate[card.row], pct = Math.round(v * 100), dir = s < -0.02 ? 0 : s > 0.02 ? 2 : 1;
  if (pct === card.pct && dir === card.dir) return; card.pct = pct; card.dir = dir;
  const el = $('#mnow'); if (el) el.textContent = `Сейчас: ${pct}% длины стоя, ${['сокращается', 'без изменений', 'растягивается'][dir]}`;
}
function closeCard() {
  if (card.row >= 0) human.muscle?.select(-1);
  card.row = -1; card.d = card.p = null; $('#mcard').hidden = true; dirty = true;
}

function resize() {
  const w = stageEl.clientWidth, h = stageEl.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true;
}
new ResizeObserver(resize).observe(stageEl);

/* цикл 3.4 с: пауза — движение — пауза — возврат */
const CYCLE = 3.4, HOLD = 0.25, MOVE = (CYCLE - 2 * HOLD) / 2;
const ease = x => x * x * x * (x * (6 * x - 15) + 10);
function phase(sec) {
  const s = sec % CYCLE;
  if (s < HOLD) return 0; if (s < HOLD + MOVE) return ease((s - HOLD) / MOVE);
  if (s < 2 * HOLD + MOVE) return 1; return 1 - ease((s - 2 * HOLD - MOVE) / MOVE);
}
let clock = 0, last = 0, raf = 0, frames = 0, fpsT = 0, lastT = -1, posed = false;
// поза в момент t: функция упражнения или смесь соседних ключевых поз; side — сторона (чередование через цикл)
function poseAt(t, side) {
  const P = cur.poses; if (typeof P === 'function') return P(t, side);
  const n = P.length - 1, x = t * n, i = Math.min(n - 1, Math.floor(x));
  return lerpPose(P[i], P[i + 1], x - i);
}
const sideNow = () => state.side ?? (cur.def.alt ? Math.floor(clock / CYCLE) % 2 : 0);
function apply(t, side = sideNow()) {
  if (t + 2 * side === lastT) return; lastT = t + 2 * side;
  const p = poseAt(t, side);
  human.setPose(POSE ? { ...p, ...POSE } : p); cur.m.update(t, side); dirty = posed = true;
}
function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (!state.paused) clock += dt;
  apply(state.mode === 'atlas' ? 0 : state.t != null ? state.t : phase(clock));   // атлас: поза одна, пересчёта нет
  if (human.detail === 'muscle') { human.muscle.track(posed, dt); cardNow(); }   // длины мышц → цвет и форма; карточка
  posed = false;
  if (camTween) {
    const c = camTween, k = Math.min(1, (now - c.s) / c.d), e = ease(k);
    _sph.set(c.s0.radius * Math.pow(c.s1.radius / c.s0.radius, e), c.s0.phi + (c.s1.phi - c.s0.phi) * e, c.s0.theta + c.dth * e);
    controls.target.lerpVectors(c.t0, c.t1, e); camera.position.setFromSpherical(_sph).add(controls.target);
    if (k >= 1) camTween = null; dirty = true;
  }
  controls.update();
  if (state.mode === 'atlas') clampTarget();
  if (!dirty) return; dirty = false;
  sun.position.copy(camera.position).add(SUN_OFF); sun.target.position.copy(controls.target);
  renderer.render(scene, camera);
  frames++; if (now - fpsT >= 1000) {
    $('#hud').textContent = `${Math.round(frames * 1000 / (now - fpsT))} к/с · ${Math.round(renderer.info.render.triangles / 100) / 10}k тр.`;
    frames = 0; fpsT = now;
  }
}
function start() { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
function stop() { cancelAnimationFrame(raf); raf = 0; }
document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());

const want = qs.get('mode') === 'atlas' ? 'muscle' : state.detail, heavy = want === 'real' || want === 'muscle'; state.detail = heavy ? 'lo' : want;
human.setDetail(state.detail);
resize(); setExercise(state.ex, false, state.view);
if (heavy) { apply(state.t ?? 0); controls.update(); renderer.render(scene, camera); await setDetail(want); }
if (qs.get('mode') === 'atlas') await setMode('atlas', { reg: qs.get('reg'), instant: true });
apply(state.mode === 'atlas' ? 0 : state.t ?? 0); controls.update();
sun.position.copy(camera.position).add(SUN_OFF); sun.target.position.copy(controls.target);
renderer.render(scene, camera);
const info = { mode: state.mode, ex: state.ex, detail: human.detail, lod: human.detail === 'muscle' ? human.muscle.lod : undefined, tris: renderer.info.render.triangles, calls: renderer.info.render.calls, human: human.triangles(), flex: human.ikFlex };
if (qs.get('bench') === '1') {           // грубая оценка: мс на кадр с gl.finish()
  const gl = renderer.getContext(), N = 40, t0 = performance.now();
  for (let i = 0; i < N; i++) { apply(phase(i / N * CYCLE)); renderer.render(scene, camera); gl.finish(); }
  info.msPerFrame = +((performance.now() - t0) / N).toFixed(2);
  info.gpu = (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })();
  apply(state.t ?? 0); dirty = true;
}
document.documentElement.dataset.info = JSON.stringify(info);
$('#hud').textContent = `${Math.round(info.tris / 100) / 10}k тр.`;
window.proto3d = { human, state, info, setExercise, setDetail, setView, setMode, region, face, camera, controls,
  busy: () => !!camTween,                                                                                          // отладка: камера ещё летит
  pickAt: (x, y) => human.detail === 'muscle' ? human.muscle.pick(renderer, scene, camera, x, y, canvas.clientWidth, canvas.clientHeight) : -1 };   // отладка: строка мышцы в точке холста
start();
