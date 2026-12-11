/* Демо: 3D-модель на тренажёре. Параметры URL: ex=id из exercises.js, detail=muscle|lo|hi|real (по умолчанию muscle), lod=hi|std (вариант уровня «Мышцы», по умолчанию hi),
   view=side|front|top|back (по умолчанию — основной ракурс упражнения), t=0..1, side=0|1 (сторона в упражнениях с чередованием), paused=1, bench=1, hl=группы через запятую */
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { Human, lerpPose } from './model.js';
import { EXERCISES, MUSCLE_RU } from './exercises.js';

const $ = s => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const state = {
  ex: qs.get('ex') in EXERCISES ? qs.get('ex') : 'lp',
  detail: ['lo', 'hi', 'real', 'muscle'].includes(qs.get('detail')) ? qs.get('detail') : 'muscle',
  lod: qs.get('lod') === 'std' ? 'std' : 'hi',
  view: ['side', 'front', 'top', 'back', 'q'].includes(qs.get('view')) ? qs.get('view') : null,
  paused: qs.get('paused') === '1',
  t: qs.has('t') ? Math.min(1, Math.max(0, +qs.get('t') || 0)) : null,
  side: qs.has('side') ? (+qs.get('side') ? 1 : 0) : null,
};
// ряд упражнений: прокручиваемые «чипы»
$('#exs').innerHTML = Object.entries(EXERCISES).filter(([, d]) => !d.hidden).map(([id, d]) => `<button data-ex="${id}" title="${d.title}">${d.short || d.title}</button>`).join('');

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
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.enablePan = false;
controls.minDistance = 1.2; controls.maxDistance = 14; controls.maxPolarAngle = Math.PI * 0.53;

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

const HL = qs.get('hl') ? qs.get('hl').split(',') : null; // отладка: подсветить заданные группы
const muscles = def => HL ? { lo: HL, hi: HL } : def.muscles;
// тренажёр строится под пропорции модели: у процедурной и реалистичной они немного разные
function setExercise(id, keepView, view) {
  state.ex = id; const def = EXERCISES[id], key = id + (human.dim.muscle ? ':muscle' : human.dim.real ? ':real' : '');
  if (!built[key]) { const m = def.machine(human.dim); built[key] = { m, poses: def.poses(m, human.dim) }; scene.add(m.group); }
  for (const k in built) built[k].m.group.visible = k === key;
  cur = { def, ...built[key] };
  const f = def.frame; shadow.position.set(f.c[0], 0.002, f.c[2]); shadow.scale.set(f.size[0] * 1.7, f.size[2] * 1.35, 1);
  human.highlight(muscles(def)); human.muscle?.len.reset();
  legend(); lastT = -1;
  if (!keepView) setView(view || def.main || 'side', true); sync(); dirty = true;
  const c = $('#exs'), b = c.querySelector(`[data-ex="${id}"]`); if (b) c.scrollLeft = b.offsetLeft - (c.clientWidth - b.offsetWidth) / 2;
}
function legend() {
  const m = muscles(cur.def), list = (m[state.detail] || m.hi).map(g => MUSCLE_RU[g] || g).join(', '), el = $('#legend');
  el.hidden = !list; el.innerHTML = '<i></i>Работают: ' + list;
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
  closeCard(); human.setDetail(d); $('#credits').hidden = !heavy; $('#lod').hidden = $('#mhint').hidden = d !== 'muscle';
  if (cur) setExercise(state.ex, true);
  sync(); dirty = true;
}
// расстояние, с которого габарит упражнения целиком помещается в кадр
function fit(dirArr) {
  const f = cur.def.frame, c = new THREE.Vector3(f.c[0] + (+qs.get('cx') || 0), f.c[1] + (+qs.get('cy') || 0), f.c[2] + (+qs.get('cz') || 0)), dir = new THREE.Vector3(...dirArr).normalize();
  const m = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  const rx = new THREE.Vector3().setFromMatrixColumn(m, 0), ry = new THREE.Vector3().setFromMatrixColumn(m, 1);
  const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect; let dist = 0;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3((i & 1 ? 0.5 : -0.5) * f.size[0], (i & 2 ? 0.5 : -0.5) * f.size[1], (i & 4 ? 0.5 : -0.5) * f.size[2]);
    dist = Math.max(dist, p.dot(dir) + Math.abs(p.dot(rx)) / th, p.dot(dir) + Math.abs(p.dot(ry)) / tv);
  }
  return { pos: c.clone().addScaledVector(dir, dist * 1.04 / ZOOM), target: c };
}
function setView(v, instant) {
  state.view = v; const to = fit(cur.def.views[v] || EXTRA_VIEWS[v]);
  if (instant) { camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); camTween = null; }
  else camTween = { p0: camera.position.clone(), t0: controls.target.clone(), ...to, s: performance.now() };
  sync(); dirty = true;
}
function sync() {
  for (const b of document.querySelectorAll('[data-ex]')) b.setAttribute('aria-pressed', b.dataset.ex === state.ex);
  for (const b of document.querySelectorAll('[data-detail]')) b.setAttribute('aria-pressed', b.dataset.detail === state.detail);
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === state.view);
  $('#pause').textContent = state.paused ? '▶ Пуск' : '❚❚ Пауза';
  $('#pause').setAttribute('aria-pressed', state.paused);
  $('#lod').textContent = state.lod === 'hi' ? 'Детализация: высокая' : 'Детализация: стандарт'; $('#lod').setAttribute('aria-pressed', state.lod === 'hi');
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ex) setExercise(b.dataset.ex);
  else if (b.dataset.detail) setDetail(b.dataset.detail);
  else if (b.dataset.view) setView(b.dataset.view);
  else if (b.id === 'lod') { state.lod = state.lod === 'hi' ? 'std' : 'hi'; setDetail('muscle'); }
  else if (b.id === 'pause') { state.paused = !state.paused; state.t = null; last = 0; sync(); }
  else if (b.id === 'mclose') closeCard();
  else if (b.id === 'mhint') hintCard();
});
controls.addEventListener('change', () => { dirty = true; });
controls.addEventListener('start', () => { camTween = null; });

/* «Что за мышца?»: касание без сдвига (< 6 px и < 300 мс; иначе это вращение) — GPU-пикинг, снизу карточка.
   Касание пустого места, кости или тренажёра закрывает карточку */
let RU = null, tap = null;
const card = { row: -1, txt: '' }, esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
canvas.addEventListener('pointerdown', e => { tap = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId } : null; });
canvas.addEventListener('pointermove', e => { if (tap && e.pointerId === tap.id && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 6) tap = null; });
canvas.addEventListener('pointercancel', () => { tap = null; });
canvas.addEventListener('pointerup', e => {
  const p = tap; tap = null;
  if (p && e.pointerId === p.id && e.timeStamp - p.t < 300 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) onTap(e.clientX, e.clientY);
});
async function onTap(x, y) {
  const M = human.detail === 'muscle' && human.muscle; if (!M) return;
  const r = canvas.getBoundingClientRect(); shadow.visible = false;   // полупрозрачная тень в пикинге стала бы непрозрачной
  const row = M.pick(renderer, scene, camera, x - r.left, y - r.top, r.width, r.height); shadow.visible = true;
  if (row < 0 || M.meta.muscles[row]?.kind !== 'muscle') return closeCard();
  RU ??= await fetch('./assets/muscles_ru.json').then(r => r.json()).catch(() => ({}));
  if (human.muscle === M) showCard(M, row, y - r.top);
}
function showCard(M, row, y = 0) {
  const m = M.meta.muscles[row], d = RU[m.name] || {}, g = m.group;
  const exs = g ? Object.entries(EXERCISES).filter(([, e]) => !e.hidden && e.muscles.hi.includes(g)) : [];
  M.select(row); card.row = row; card.txt = '';
  $('#mbody').innerHTML = `<h2>${esc(d.ru || m.name.replace(/[()]/g, ''))}</h2>` + (d.lat ? `<div class="lat">${esc(d.lat)}</div>` : '')
    + (d.does ? `<p>${esc(d.does)}</p>` : '') + (d.where ? `<p class="mute">Где: ${esc(d.where)}</p>` : '')
    + (g ? `<p><b>Группа:</b> ${esc(MUSCLE_RU[g] || g)}</p>` : '')
    + (exs.length ? `<div class="mex"><b>Работает в:</b> ${exs.map(([id, e]) => `<button data-ex="${id}">${esc(e.short || e.title)}</button>`).join('')}</div>` : '')
    + '<p id="mnow"></p>';
  const c = $('#mcard'); c.classList.remove('top'); c.hidden = false; cardNow(); sync(); dirty = true;
  if (y > stageEl.clientHeight - c.offsetHeight - 24) c.classList.add('top');   // не закрывать место касания
}
function hintCard() {
  closeCard();
  $('#mbody').innerHTML = '<h2>Что за мышца?</h2><p>Коснитесь мышцы на модели — покажу, как она называется, что делает, в каких упражнениях работает и сокращается ли сейчас.</p>';
  $('#mcard').classList.remove('top'); $('#mcard').hidden = false;
}
// «Сейчас»: длина относительно стоя и куда меняется; обновляется каждый кадр (текст — только при изменении)
function cardNow() {
  const L = human.muscle?.len; if (card.row < 0 || !L) return;
  const v = L.ratio[card.row], s = L.rate[card.row];
  const txt = `Сейчас: ${Math.round(v * 100)}% длины стоя, ${s < -0.02 ? 'сокращается' : s > 0.02 ? 'растягивается' : 'без изменений'}`;
  if (txt !== card.txt) $('#mnow').textContent = card.txt = txt;
}
function closeCard() {
  if (card.row >= 0) human.muscle?.select(-1);
  card.row = -1; $('#mcard').hidden = true; dirty = true;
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
  apply(state.t != null ? state.t : phase(clock));
  if (human.detail === 'muscle') { human.muscle.track(posed, dt); cardNow(); }   // длины мышц → цвет и форма; карточка
  posed = false;
  if (camTween) {
    const k = Math.min(1, (now - camTween.s) / 450), e = ease(k);
    camera.position.lerpVectors(camTween.p0, camTween.pos, e); controls.target.lerpVectors(camTween.t0, camTween.target, e);
    if (k >= 1) camTween = null; dirty = true;
  }
  controls.update();
  if (!dirty) return; dirty = false;
  sun.position.copy(camera.position).add(new THREE.Vector3(1.5, 4, 1)); sun.target.position.copy(controls.target);
  renderer.render(scene, camera);
  frames++; if (now - fpsT >= 1000) {
    $('#hud').textContent = `${Math.round(frames * 1000 / (now - fpsT))} к/с · ${Math.round(renderer.info.render.triangles / 100) / 10}k тр.`;
    frames = 0; fpsT = now;
  }
}
function start() { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
function stop() { cancelAnimationFrame(raf); raf = 0; }
document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());

const want = state.detail, heavy = want === 'real' || want === 'muscle'; state.detail = heavy ? 'lo' : want;
human.setDetail(state.detail);
resize(); setExercise(state.ex, false, state.view);
if (heavy) { apply(state.t ?? 0); controls.update(); renderer.render(scene, camera); await setDetail(want); }
apply(state.t ?? 0); controls.update();
sun.position.copy(camera.position).add(new THREE.Vector3(1.5, 4, 1)); sun.target.position.copy(controls.target);
renderer.render(scene, camera);
const info = { ex: state.ex, detail: human.detail, lod: human.detail === 'muscle' ? human.muscle.lod : undefined, tris: renderer.info.render.triangles, calls: renderer.info.render.calls, human: human.triangles(), flex: human.ikFlex };
if (qs.get('bench') === '1') {           // грубая оценка: мс на кадр с gl.finish()
  const gl = renderer.getContext(), N = 40, t0 = performance.now();
  for (let i = 0; i < N; i++) { apply(phase(i / N * CYCLE)); renderer.render(scene, camera); gl.finish(); }
  info.msPerFrame = +((performance.now() - t0) / N).toFixed(2);
  info.gpu = (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; })();
  apply(state.t ?? 0); dirty = true;
}
document.documentElement.dataset.info = JSON.stringify(info);
$('#hud').textContent = `${Math.round(info.tris / 100) / 10}k тр.`;
window.proto3d = { human, state, info, setExercise, setDetail, setView, camera,
  pickAt: (x, y) => human.detail === 'muscle' ? human.muscle.pick(renderer, scene, camera, x, y, canvas.clientWidth, canvas.clientHeight) : -1 };   // отладка: строка мышцы в точке холста
start();
