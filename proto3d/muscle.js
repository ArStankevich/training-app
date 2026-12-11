/* Уровень «Мышцы» (экорше): отдельные мышцы, сухожилия и кости атласа Z-Anatomy на риге MakeHuman.
   Сетка — assets/muscles.glb (стандарт) или assets/muscles_hi.glb (высокая детализация), таблица мышц — assets/muscles.json.
   У вершины атрибут _mus: номер мышцы, сухожилие, открытость (затенение борозд), кожа. Волокна рисует шейдер:
   для каждой мышцы задана ось, полосы идут веером вокруг неё. Источники и лицензии — assets/CREDITS.md.
   Длина мышцы (начало—прикрепление) считается на CPU по нескольким точкам на мышце (см. measure) и меняет вид работающих мышц:
   короче — насыщенно-красная, чуть толще, полосы чаще; длиннее — бледно-розовая, тоньше, полосы реже.
   Касание: id мышцы и глубина читаются из маленькой картинки, отрисованной вокруг точки касания (GPU-пикинг). */
import * as THREE from 'three';
import { buildRig } from './real.js';

const COL = { muscle: 0xb0413a, rest: 0x8f6f69, work: 0xd42a2c, short: 0xff0a0a, long: 0xf6c9cb, tendon: 0xe9e1cf, bone: 0xd6cdb8, deep: 0x3f2624, skin: 0xc4ad9d, sel: 0xffe45c };
export const LEN_RANGE = 0.12;   // ±12% длины стоя — весь диапазон цвета и формы
const VERT_HEAD = /* glsl */`
attribute vec4 _mus;
uniform sampler2D uTab; uniform vec4 uQuant; uniform float uLenK;
varying vec2 vFib; varying vec4 vPar; varying vec3 vAtt; varying vec2 vLen;`;
const VERT_BODY = /* glsl */`
{
  int id = int( _mus.x + 0.5 );
  vec4 r0 = texelFetch( uTab, ivec2( id, 0 ), 0 ), r1 = texelFetch( uTab, ivec2( id, 1 ), 0 ), r2 = texelFetch( uTab, ivec2( id, 2 ), 0 );
  vec3 ax = r1.xyz, e1 = normalize( cross( ax, abs( ax.y ) < 0.9 ? vec3( 0., 1., 0. ) : vec3( 1., 0., 0. ) ) ), e2 = cross( ax, e1 );
  vec3 bp = position * uQuant.w + uQuant.xyz, q = bp - r0.xyz;
  vFib = vec2( dot( q, e1 ), dot( q, e2 ) );
  vPar = vec4( r0.w, r1.w, r2.x, r2.y ); vAtt = _mus.yzw / 255.;
  // укорочение: +1 — на LEN_RANGE короче длины стоя, -1 — длиннее; форма меняется только у работающих мышц
  float sh = clamp( ( 1. - r2.w ) * uLenK, -1., 1. ); vLen = vec2( sh, r2.z );
  if ( r1.w > 0.5 && r2.x > 1.5 && sh != 0. ) {
    vec3 p0 = texelFetch( uTab, ivec2( id, 3 ), 0 ).xyz, d = texelFetch( uTab, ivec2( id, 4 ), 0 ).xyz - p0;
    float s = clamp( dot( bp - p0, d ) / max( dot( d, d ), 1e-8 ), 0., 1. );   // 0..1 от торца к торцу: вздутие — посередине брюшка
    float bul = 4. * s * ( 1. - s ) * ( 1. - smoothstep( 0.3, 0.7, vAtt.x ) ) * ( sh > 0. ? 0.005 : 0.0025 ) * sh;
    transformed += normalize( normal ) * ( bul / uQuant.w );
  }
}`;
const FRAG_HEAD = /* glsl */`
uniform vec3 uMuscle, uRest, uWork, uShort, uLong, uTendon, uBone, uDeep, uSkin, uSel; uniform float uDim, uFibre;
varying vec2 vFib; varying vec4 vPar; varying vec3 vAtt; varying vec2 vLen;
float mHl, mKind, mTend, mSel; vec2 mDH; vec3 mWork;
// полосы волокон: n полос на оборот (целое), n0 — исходное число (задаёт «покачивание»); возвращает высоту и её производную по углу
vec2 fib( float n, float n0, float th, float px ) {
  float k1 = 1. - smoothstep( 0.9, 2.2, px ), k3 = 1. - smoothstep( 0.9, 2.2, px * 3. ), f5 = floor( n0 / 5. ), f3 = floor( n0 / 3. );
  float p1 = n * th + 1.4 * sin( th * f5 ), p3 = 3. * n * th + 2.2 * sin( th * f3 );
  return vec2( 0.62 * k1 * sin( p1 ) + 0.38 * k3 * sin( p3 ),
    0.62 * k1 * cos( p1 ) * ( n + 1.4 * f5 * cos( th * f5 ) ) + 0.38 * k3 * cos( p3 ) * ( 3. * n + 2.2 * f3 * cos( th * f3 ) ) );
}`;
// цвет: вид поверхности, волокна, затенение борозд, подсветка работающих мышц (оттенок — по длине), выбранная мышца
const FRAG_COLOR = /* glsl */`
{
  mKind = vPar.z; mHl = vPar.y; mDH = vec2( 0. ); mSel = vLen.y;
  float sh = vLen.x * mHl * uDim;
  float ao = smoothstep( 0.08, 0.86, vAtt.y ), skin = vAtt.z, isM = step( 1.5, mKind );
  mTend = isM * smoothstep( 0.3, 0.7, vAtt.x );
  // волокна: угол вокруг оси мышцы, vPar.x полос на оборот; мелкие полосы гаснут, когда становятся тоньше пикселя.
  // У работающей мышцы число полос меняется с длиной; дробное — смесь двух целых (иначе на стыке угла ±π шов)
  float r2 = max( dot( vFib, vFib ), 1e-8 ), th = atan( vFib.y, vFib.x ), n = vPar.x, nf = n * ( 1. + 0.4 * sh ), na = floor( nf ), fr = nf - na;
  vec2 dth = vec2( vFib.x * dFdx( vFib.y ) - vFib.y * dFdx( vFib.x ), vFib.x * dFdy( vFib.y ) - vFib.y * dFdy( vFib.x ) ) / r2;
  float px = nf * ( abs( dth.x ) + abs( dth.y ) );
  vec2 hd = fib( na, n, th, px );
  if ( fr > 0.002 ) hd = mix( hd, fib( na + 1., n, th, px ), fr );
  float h = hd.x, dh = hd.y;
  float amp = isM * uFibre * mix( 1., 0.45, mTend );
  mDH = dth * dh * amp * 0.00042;
  vec3 belly = uMuscle * ( 0.9 + 0.2 * vPar.w );
  float lum = dot( belly, vec3( 0.3, 0.55, 0.15 ) );
  mWork = vLen.x >= 0. ? mix( uWork, uShort, vLen.x ) : mix( uWork, uLong, - vLen.x );
  belly = mix( belly, mix( uRest * ( 0.82 + 0.22 * vPar.w ), mWork, mHl ), uDim );
  belly *= 1. + 0.2 * h * amp;
  vec3 tendon = mix( uTendon, uWork, 0.16 * mHl * uDim ) * ( 1. + 0.07 * h * amp );
  vec3 c = mKind < 0.5 ? mix( uDeep, uSkin, skin ) : mKind < 1.5 ? uBone : mix( belly, tendon, mTend );
  if ( mKind < 0.5 && vAtt.x > 0.05 ) c = vAtt.x < 0.45 ? vec3( 0.02 ) : vAtt.x < 0.8 ? vec3( 0.16, 0.11, 0.08 ) : vec3( 0.85 );
  c *= mix( 1., mix( 0.2, 1., ao * ao ), step( 0.5, mKind ) );
  c = mix( c, uSel, 0.72 * mSel );
  diffuseColor.rgb = c;
}`;
const FRAG_NORMAL = /* glsl */`
{
  vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ), r1 = cross( sy, normal ), r2 = cross( normal, sx );
  float det = dot( sx, r1 );
  normal = normalize( abs( det ) * normal - sign( det ) * ( mDH.x * r1 + mDH.y * r2 ) );
}`;

export async function loadMuscle(base = './assets/', lod = 'std') {
  const { GLTFLoader } = await import('./vendor/GLTFLoader.js');
  const meta = await fetch(base + 'muscles.json').then(r => r.json());
  const info = meta.lods[lod] || meta.lods.std; lod = meta.lods[lod] ? lod : 'std';
  const gltf = await new GLTFLoader().loadAsync(base + info.file);
  const { src, root, bones, inv, B, J, dim, grip, post } = buildRig(gltf);
  root.name = 'muscle';
  // фигура без кожи тоньше: подушки тренажёров ближе к костям
  Object.assign(dim, { back: dim.back - 0.012, seat: dim.seat - 0.02, thighTop: dim.thighTop - 0.006, muscle: true });

  /* таблица мышц: столбец — мышца; строки: (c, полос на оборот), (ось, подсветка), (вид, оттенок, выбор, длина/длина стоя), торец 0, торец 1 */
  const rows = meta.muscles, TW = 256, tab = new Float32Array(TW * 5 * 4);
  rows.forEach((m, i) => {
    const kind = m.kind === 'core' ? 0 : m.kind === 'bone' ? 1 : 2, c = m.c || [0, 0, 0], a = m.a || [0, 1, 0];
    tab.set([c[0], c[1], c[2], m.n || 0], i * 4); tab.set([a[0], a[1], a[2], 0], (TW + i) * 4);
    let hsh = 7; for (const ch of m.name) hsh = (hsh * 31 + ch.charCodeAt(0)) % 9973;   // оттенок: одинаковый слева и справа
    tab.set([kind, hsh / 9973, 0, 1], (2 * TW + i) * 4);
  });
  const len = measure(src.geometry, rows, info.quant, bones, inv);
  len.p.forEach((p, k) => tab.set(p, ((3 + (k & 1)) * TW + (k >> 1)) * 4));
  const tex = new THREE.DataTexture(tab, TW, 5, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const q = info.quant, uni = { uTab: { value: tex }, uQuant: { value: new THREE.Vector4(q.offset[0], q.offset[1], q.offset[2], q.scale) }, uDim: { value: 0 }, uFibre: { value: 1 }, uLenK: { value: 1 / LEN_RANGE } };
  for (const k in COL) uni['u' + k[0].toUpperCase() + k.slice(1)] = { value: new THREE.Color(COL[k]) };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.56, metalness: 0, side: THREE.FrontSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_BODY);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>' + FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mKind < 1.5 ? 0.8 : mix( 0.5, 0.66, mTend );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += mWork * ( step( 1.5, mKind ) * mHl * uDim * ( 1. - mTend ) * ( 0.07 + 0.16 * max( vLen.x, 0. ) ) )'
        + '\n\t\t+ uSel * mSel * ( 0.18 + 1.2 * pow( 1. - abs( dot( normal, normalize( vViewPosition ) ) ), 2. ) );');   // выбранная — светится по контуру
  };
  mat.customProgramCacheKey = () => 'proto3d-muscle';
  const mesh = new THREE.SkinnedMesh(src.geometry, mat); mesh.name = 'muscles'; mesh.frustumCulled = false; root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());

  const highlight = groups => {
    const on = new Set(groups); let any = 0;
    rows.forEach((m, i) => { const v = m.group && on.has(m.group) ? 1 : 0; tab[(TW + i) * 4 + 3] = v; any |= v; });
    uni.uDim.value = any; tex.needsUpdate = true;
  };
  // выбранная мышца (row) ярче, та же мышца на другой стороне — слабее; -1 — снять выбор
  const select = row => {
    const nm = rows[row]?.name; rows.forEach((m, i) => { tab[(2 * TW + i) * 4 + 2] = i === row ? 1 : nm && m.name === nm ? 0.45 : 0; }); tex.needsUpdate = true;
  };
  /* длины: вызывать каждый кадр; posed — поза изменилась (пересчёт и запись в таблицу), dt — секунды (для скорости) */
  const track = (posed, dt) => {
    if (posed) { root.updateMatrixWorld(true); len.update(dt); for (let i = 0; i < rows.length; i++) tab[(2 * TW + i) * 4 + 3] = len.ratio[i]; tex.needsUpdate = true; }
    else len.decay(dt);
  };
  const pick = (renderer, scene, camera, x, y, w, h, out) => picker.pick(renderer, scene, camera, x, y, w, h, out);
  // центр мышцы в текущей позе: среднее точек её срезов (обновляются в track); null — нет точек
  const centre = (row, out) => {
    const K = len.K, pt = len.pt; let n = 0; out.set(0, 0, 0);
    for (let e = 0; e < K; e++) { const k = (row * K + e) * 3; if (pt[k] || pt[k + 1] || pt[k + 2]) { out.x += pt[k]; out.y += pt[k + 1]; out.z += pt[k + 2]; n++; } }
    return n ? out.multiplyScalar(1 / n) : null;
  };
  return { group: root, mesh, J, B, dim, grip, post, highlight, select, track, pick, centre, len, meta, lod, info, uniforms: uni,
    calibrate() { root.updateMatrixWorld(true); len.calibrate(); for (let i = 0; i < rows.length; i++) tab[(2 * TW + i) * 4 + 3] = 1; tex.needsUpdate = true; },
    dispose() { src.geometry.dispose(); mat.dispose(); tex.dispose(); } };
}

/* Длина мышцы «начало—прикрепление»: ломаная через центры K срезов вдоль оси мышцы — так учтено огибание сустава
   (большая ягодичная при сгибании бедра, дельта над плечом). Ось: для веретенообразных — ось волокон a; для веерных
   (грудные, широчайшие, трапеция, средняя ягодичная: a — нормаль веера, c — у его вершины) — от c к центру масс; иначе — главная ось.
   Крайние срезы — вершины ниже 6% и выше 94% вдоль оси (в позе привязки). Квадрицепс и икры продолжены сухожилием до его
   дальнего конца (связка надколенника, ахиллово), иначе сгибание колена/стопы их почти не меняет.
   Огибание: если отрезок пути переходит с кости на дочернюю (через сустав) и в позе подходит к центру сустава ближе, чем стоя
   (выпуклая сторона сгиба), путь идёт через точку на биссектрисе сустава на прежнем расстоянии — как сухожилие по мыщелку.
   Только тазобедренный, коленный, голеностопный и локтевой суставы. У трёхглавой в сетке нет локтевого отростка — добавлена
   точка на предплечье (ANCHOR: смещение от центра локтя стоя, м).
   Для каждой точки по костям хранится вес W и взвешенная позиция P: положение в любой позе — Σ M_кости·(P, W). */
const K = 6, LINK = { quads: 'Patellar ligament', calves: 'Calcaneal tendon' }, ANCHOR = { triceps: ['lowerarm', [0, -0.012, -0.024]] }, HINGE = /^(thigh|calf|foot|lowerarm)_/;
function measure(geo, rows, q, bones, inv) {
  const PA = geo.attributes.position, UA = geo.attributes._mus, SI = geo.attributes.skinIndex, SW = geo.attributes.skinWeight;
  const n = PA.count, R = rows.length, NB = bones.length, HB = 64, RK = R * K;
  const raw = new Float32Array(n * 3), id = new Uint8Array(n), S = new Float64Array(R * 10);
  for (let i = 0; i < n; i++) {
    const r = id[i] = UA.getX(i), x = raw[i * 3] = PA.getX(i), y = raw[i * 3 + 1] = PA.getY(i), z = raw[i * 3 + 2] = PA.getZ(i);
    if (rows[r]?.kind !== 'muscle') continue;
    const X = x * q.scale + q.offset[0], Y = y * q.scale + q.offset[1], Z = z * q.scale + q.offset[2], o = r * 10;
    S[o]++; S[o + 1] += X; S[o + 2] += Y; S[o + 3] += Z; S[o + 4] += X * X; S[o + 5] += Y * Y; S[o + 6] += Z * Z; S[o + 7] += X * Y; S[o + 8] += X * Z; S[o + 9] += Y * Z;
  }
  const ax = new Float64Array(R * 3);
  for (let r = 0; r < R; r++) {
    const o = r * 10, N = S[o], m = rows[r]; if (!N) continue;
    const g = [S[o + 1] / N, S[o + 2] / N, S[o + 3] / N], C = [S[o + 4] / N - g[0] * g[0], S[o + 7] / N - g[0] * g[1], S[o + 8] / N - g[0] * g[2], S[o + 5] / N - g[1] * g[1], S[o + 9] / N - g[1] * g[2], S[o + 6] / N - g[2] * g[2]];
    let v = [0.3, 0.9, 0.2];   // главная ось — степенной итерацией
    for (let k = 0; k < 40; k++) { const w = [C[0] * v[0] + C[1] * v[1] + C[2] * v[2], C[1] * v[0] + C[3] * v[1] + C[4] * v[2], C[2] * v[0] + C[4] * v[1] + C[5] * v[2]], l = Math.hypot(...w) || 1; v = w.map(e => e / l); }
    const a = m.a || v, c = m.c || g, gc = [g[0] - c[0], g[1] - c[1], g[2] - c[2]], lgc = Math.hypot(...gc);
    ax.set(Math.abs(a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) >= 0.8 ? a : lgc > 0.05 ? gc.map(e => e / lgc) : v, r * 3);
  }
  const ok = i => S[id[i] * 10] > 0, B = j => q.scale * raw[j] + q.offset[j % 3];
  const proj = i => { const o = id[i] * 3; return ax[o] * B(i * 3) + ax[o + 1] * B(i * 3 + 1) + ax[o + 2] * B(i * 3 + 2); };
  const lo = new Float64Array(R).fill(1e9), hi = new Float64Array(R).fill(-1e9), hist = new Uint32Array(R * HB), cut = new Float64Array(R * 2);
  for (let i = 0; i < n; i++) if (ok(i)) { const p = proj(i), r = id[i]; if (p < lo[r]) lo[r] = p; if (p > hi[r]) hi[r] = p; }
  for (let i = 0; i < n; i++) if (ok(i)) { const r = id[i]; hist[r * HB + Math.min(HB - 1, Math.floor((proj(i) - lo[r]) / (hi[r] - lo[r] + 1e-9) * HB))]++; }
  for (let r = 0; r < R; r++) {
    const N = S[r * 10]; if (!N) continue; let acc = 0, a = -1, b = -1;
    for (let k = 0; k < HB; k++) { acc += hist[r * HB + k]; if (a < 0 && acc >= 0.06 * N) a = k; if (b < 0 && acc >= 0.94 * N) b = k; }
    const st = (hi[r] - lo[r]) / HB; cut[r * 2] = lo[r] + (a + 1) * st; cut[r * 2 + 1] = lo[r] + b * st;
  }
  // точки (срезы): по костям (W, Wx, Wy, Wz) в «сырых» координатах — их и умножает матрица скиннинга
  const acc = new Float64Array(RK * NB * 4), cnt = new Float64Array(RK), pb = new Float64Array(RK * 3);
  for (let i = 0; i < n; i++) {
    if (!ok(i)) continue; const r = id[i], p = proj(i), c0 = cut[r * 2], c1 = cut[r * 2 + 1];
    const k = r * K + (p <= c0 ? 0 : p >= c1 ? K - 1 : 1 + Math.min(K - 3, Math.floor((p - c0) / (c1 - c0) * (K - 2)))); cnt[k]++;
    for (let j = 0; j < 3; j++) pb[k * 3 + j] += B(i * 3 + j);
    for (let j = 0; j < 4; j++) {
      const w = SW.getComponent(i, j); if (!w) continue; const o = (k * NB + SI.getComponent(i, j)) * 4;
      acc[o] += w; acc[o + 1] += w * raw[i * 3]; acc[o + 2] += w * raw[i * 3 + 1]; acc[o + 3] += w * raw[i * 3 + 2];
    }
  }
  // точки-якоря (после срезов): одна кость, позиция задаётся при калибровке
  const anc = []; rows.forEach((m, r) => { const A = ANCHOR[m.group], b = A && bones.findIndex(x => x.name === A[0] + '_' + (m.side || '').toLowerCase()); if (b >= 0 && S[r * 10]) anc.push({ r, b, off: A[1], k: RK + anc.length }); });
  const NK = RK + anc.length, start = new Uint32Array(NK + 1), boneL = [], valL = [];
  for (let k = 0; k < RK; k++) {
    start[k] = boneL.length; const N = cnt[k]; if (!N) continue;
    for (let j = 0; j < 3; j++) pb[k * 3 + j] /= N;
    for (let b = 0; b < NB; b++) { const o = (k * NB + b) * 4; if (acc[o] / N > 1e-4) { boneL.push(b); valL.push(acc[o] / N, acc[o + 1] / N, acc[o + 2] / N, acc[o + 3] / N); } }
  }
  for (const a of anc) { start[a.k] = boneL.length; a.j = boneL.length; boneL.push(a.b); valL.push(1, 0, 0, 0); }
  start[NK] = boneL.length;
  const main = bones.map(b => bones.findIndex(c => c.name === b.name.replace(/_tw\d/, '')));   // кости скручивания — к своей основной
  // путь мышцы: её срезы по порядку (+ дальний конец сухожилия, + якорь)
  const d2 = (a, b) => (pb[a * 3] - pb[b * 3]) ** 2 + (pb[a * 3 + 1] - pb[b * 3 + 1]) ** 2 + (pb[a * 3 + 2] - pb[b * 3 + 2]) ** 2;
  const paths = rows.map((m, r) => {
    const pts = []; for (let e = 0; e < K; e++) if (cnt[r * K + e]) pts.push(r * K + e);
    const t = LINK[m.group] && rows.findIndex(x => x.name === LINK[m.group] && x.side === m.side);
    if (pts.length > 1 && t > 0 && cnt[t * K] && cnt[t * K + K - 1]) {
      const tc = t * K + (K >> 1), atEnd = d2(pts.at(-1), tc) < d2(pts[0], tc), opp = atEnd ? pts[0] : pts.at(-1);   // дальний конец — дальше от начала мышцы
      const far = d2(t * K, opp) > d2(t * K + K - 1, opp) ? t * K : t * K + K - 1;
      atEnd ? pts.push(far) : pts.unshift(far);
    }
    const A = anc.find(a => a.r === r);
    if (A && pts.length > 1) {   // якорь — к концу, который ближе к суставу в нулевой позе (кости без поворота: M = T(начало)·inv)
      const hd = bones[A.b].userData.p, d = k => {
        const v = [0, 0, 0];
        for (let j = start[k]; j < start[k + 1]; j++) {
          const e = inv[boneL[j]].elements, p = bones[boneL[j]].userData.p, [W, X, Y, Z] = valL.slice(j * 4, j * 4 + 4);
          for (let i = 0; i < 3; i++) v[i] += e[i] * X + e[4 + i] * Y + e[8 + i] * Z + (e[12 + i] + p.getComponent(i)) * W;
        }
        return Math.hypot(v[0] - hd.x, v[1] - hd.y, v[2] - hd.z);
      };
      d(pts.at(-1)) <= d(pts[0]) ? pts.push(A.k) : pts.unshift(A.k);
    }
    return pts;
  });
  const pStart = new Uint32Array(R + 1), pIdx = Uint16Array.from(paths.flat());
  paths.reduce((s, p, r) => (pStart[r + 1] = s + p.length), 0);
  // суставы на пути: кости точки с весом ≥ 25% (скручивания — к своей основной), по убыванию веса; wJ — дочерняя кость (её начало — центр сустава)
  const heavy = [];
  for (let k = 0; k < NK; k++) {
    const w = {}; for (let j = start[k]; j < start[k + 1]; j++) w[main[boneL[j]]] = (w[main[boneL[j]]] || 0) + valL[j * 4];
    heavy.push(Object.keys(w).filter(b => w[b] >= 0.25).sort((a, b) => w[b] - w[a]).map(Number));
  }
  const NP = pIdx.length, wJ = new Int16Array(NP).fill(-1), wP = new Int16Array(NP), wv = new Float32Array(NP * 7);   // wv: смещение в осях родителя, в осях ребёнка, радиус
  for (let j = 1; j < NP; j++) {
    const A = heavy[pIdx[j - 1]], Bs = heavy[pIdx[j]];
    for (const a of A) { for (const b of Bs) {
      if (bones[b].parent === bones[a] && HINGE.test(bones[b].name)) { wJ[j] = b; wP[j] = a; } else if (bones[a].parent === bones[b] && HINGE.test(bones[a].name)) { wJ[j] = a; wP[j] = b; }
      if (wJ[j] >= 0) break; } if (wJ[j] >= 0) break; }
  }
  for (let r = 0; r < R; r++) if (pStart[r] < NP) wJ[pStart[r]] = -1;   // первый отрезок мышцы начинается с её первой точки
  const p = []; for (let r = 0; r < R; r++) for (const e of [0, K - 1]) p.push(cnt[r * K + e] ? [pb[(r * K + e) * 3], pb[(r * K + e) * 3 + 1], pb[(r * K + e) * 3 + 2]] : [0, 0, 0]);
  const bi = Uint8Array.from(boneL), bv = Float32Array.from(valL), BM = new Float32Array(NB * 16), tm = new THREE.Matrix4();
  const pt = new Float32Array(NK * 3), cur = new Float32Array(R), rest = new Float32Array(R), ratio = new Float32Array(R).fill(1), rate = new Float32Array(R);
  let primed = false;
  const lengths = () => {
    for (let b = 0; b < NB; b++) tm.multiplyMatrices(bones[b].matrixWorld, inv[b]).toArray(BM, b * 16);
    for (let k = 0; k < NK; k++) {
      let x = 0, y = 0, z = 0;
      for (let j = start[k]; j < start[k + 1]; j++) {
        const m = bi[j] * 16, W = bv[j * 4], X = bv[j * 4 + 1], Y = bv[j * 4 + 2], Z = bv[j * 4 + 3];
        x += BM[m] * X + BM[m + 4] * Y + BM[m + 8] * Z + BM[m + 12] * W;
        y += BM[m + 1] * X + BM[m + 5] * Y + BM[m + 9] * Z + BM[m + 13] * W;
        z += BM[m + 2] * X + BM[m + 6] * Y + BM[m + 10] * Z + BM[m + 14] * W;
      }
      pt[k * 3] = x; pt[k * 3 + 1] = y; pt[k * 3 + 2] = z;
    }
    for (let r = 0; r < R; r++) {
      let L = 0;
      for (let j = pStart[r] + 1; j < pStart[r + 1]; j++) L += seg(j);
      cur[r] = L;
    }
  };
  const V = new Float32Array(12);   // рабочие: A, B, J, W
  const seg = j => {
    const a = pIdx[j - 1] * 3, b = pIdx[j] * 3, ch = Math.hypot(pt[a] - pt[b], pt[a + 1] - pt[b + 1], pt[a + 2] - pt[b + 2]);
    if (wJ[j] < 0 || !wv[j * 7 + 6]) return ch;
    const r = wv[j * 7 + 6], P = bones[wP[j]].matrixWorld.elements, C = bones[wJ[j]].matrixWorld.elements, o = j * 7;
    const dx = pt[b] - pt[a], dy = pt[b + 1] - pt[a + 1], dz = pt[b + 2] - pt[a + 2];
    let t = ((C[12] - pt[a]) * dx + (C[13] - pt[a + 1]) * dy + (C[14] - pt[a + 2]) * dz) / (ch * ch || 1); t = Math.min(1, Math.max(0, t));
    const dist = Math.hypot(pt[a] + dx * t - C[12], pt[a + 1] + dy * t - C[13], pt[a + 2] + dz * t - C[14]);
    let k = (r - dist) / (0.3 * r); if (k <= 0) return ch; k = Math.min(1, k); k = k * k * (3 - 2 * k);
    for (let i = 0; i < 3; i++) V[i] = P[i] * wv[o] + P[4 + i] * wv[o + 1] + P[8 + i] * wv[o + 2] + C[i] * wv[o + 3] + C[4 + i] * wv[o + 4] + C[8 + i] * wv[o + 5];
    const l = Math.hypot(V[0], V[1], V[2]); if (l < 1e-6) return ch;
    for (let i = 0; i < 3; i++) V[3 + i] = C[12 + i] + V[i] / l * r;
    const via = Math.hypot(pt[a] - V[3], pt[a + 1] - V[4], pt[a + 2] - V[5]) + Math.hypot(pt[b] - V[3], pt[b + 1] - V[4], pt[b + 2] - V[5]);
    return ch + Math.max(0, via - ch) * k;
  };
  // стоя: расстояние отрезка до центра сустава и направление на него — в осях обеих костей
  const wrapRest = () => {
    for (let j = 1; j < NP; j++) {
      wv[j * 7 + 6] = 0; if (wJ[j] < 0) continue;
      const a = pIdx[j - 1] * 3, b = pIdx[j] * 3, P = bones[wP[j]].matrixWorld.elements, C = bones[wJ[j]].matrixWorld.elements;
      const dx = pt[b] - pt[a], dy = pt[b + 1] - pt[a + 1], dz = pt[b + 2] - pt[a + 2], l2 = dx * dx + dy * dy + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((C[12] - pt[a]) * dx + (C[13] - pt[a + 1]) * dy + (C[14] - pt[a + 2]) * dz) / l2));
      const w = [pt[a] + dx * t - C[12], pt[a + 1] + dy * t - C[13], pt[a + 2] + dz * t - C[14]], r = Math.hypot(...w);
      if (r < 0.008 || t <= 0 || t >= 1) continue;   // проходит через сустав или не над ним — без огибания
      for (let i = 0; i < 3; i++) { wv[j * 7 + i] = P[i * 4] * w[0] + P[i * 4 + 1] * w[1] + P[i * 4 + 2] * w[2]; wv[j * 7 + 3 + i] = C[i * 4] * w[0] + C[i * 4 + 1] * w[1] + C[i * 4 + 2] * w[2]; }
      wv[j * 7 + 6] = r;
    }
  };
  const TAU = 0.15;   // сглаживание скорости, с
  return {
    p, pt, K, ratio, rate, rest, cur,   // pt — точки срезов в мировых координатах (мышца r: срезы r*K … r*K+K-1)
    calibrate() {
      for (const a of anc) {   // якорь: центр сустава + смещение (стоя) → «сырые» координаты кости
        const b = bones[a.b], v = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).add(new THREE.Vector3(...a.off));
        v.applyMatrix4(tm.multiplyMatrices(b.matrixWorld, inv[a.b]).invert()); bv.set([1, v.x, v.y, v.z], a.j * 4);
      }
      lengths(); wrapRest(); rest.set(cur); ratio.fill(1); rate.fill(0); primed = false;
    },
    update(dt) {
      lengths();
      const k = dt > 0 ? 1 - Math.exp(-dt / TAU) : 0;
      for (let r = 0; r < R; r++) {
        if (!rest[r]) continue; const v = cur[r] / rest[r];
        if (primed && dt > 0) rate[r] += ((v - ratio[r]) / dt - rate[r]) * k;
        ratio[r] = v;
      }
      primed = true;
    },
    decay(dt) { if (dt > 0) { const f = Math.exp(-dt / TAU); for (let r = 0; r < R; r++) rate[r] *= f; } },
    reset() { rate.fill(0); primed = false; },   // смена упражнения: скачок позы — не движение
  };
}

/* GPU-пикинг: мышцы рисуются плоским цветом с номером строки (R) и глубиной (G, B: 16 бит, линейно до FAR м) в маленькую
   текстуру вокруг точки касания; A — «что-то есть». Тренажёр и прочие объекты без атрибута _mus дают 0 («ничего») и честно
   заслоняют мышцы. out (Vector4, необязательно) — точка поверхности под пальцем в мировых координатах, w = 1 (или 0 — пусто) */
const picker = (() => {
  const PW = 25, R = PW >> 1, FAR = 20, buf = new Uint8Array(PW * PW * 4), cc = new THREE.Color();
  let rt = null, mat = null;
  return {
    pick(renderer, scene, camera, x, y, w, h, out) {
      rt ??= new THREE.WebGLRenderTarget(PW, PW, { depthBuffer: true });
      if (!mat) {
        mat = new THREE.MeshBasicMaterial();
        mat.onBeforeCompile = sh => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _mus; varying float vId, vDep;').replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvId = _mus.x;')
            .replace('#include <project_vertex>', '#include <project_vertex>\n\tvDep = - mvPosition.z;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vId, vDep;')
            .replace('#include <dithering_fragment>', `#include <dithering_fragment>
\tfloat dq = floor( clamp( vDep / ${FAR}., 0., 1. ) * 65535. );
\tgl_FragColor = vec4( floor( vId + 0.5 ) / 255., floor( dq / 256. ) / 255., mod( dq, 256. ) / 255., 1. );`);
        };
        mat.customProgramCacheKey = () => 'proto3d-pick';
      }
      const prt = renderer.getRenderTarget(), pa = renderer.getClearAlpha(), om = scene.overrideMaterial; renderer.getClearColor(cc);
      camera.setViewOffset(w, h, x - R, y - R, PW, PW);
      scene.overrideMaterial = mat; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      renderer.readRenderTargetPixels(rt, 0, 0, PW, PW, buf);
      scene.overrideMaterial = om; renderer.setRenderTarget(prt); renderer.setClearColor(cc, pa); camera.clearViewOffset();
      // в центре — то, что под пальцем; если там пусто — ближайшая мышца (и ближайшая поверхность) в радиусе R (строки текстуры снизу вверх)
      const at = (i, j) => (((PW - 1 - j) * PW + i) * 4), c = at(R, R);
      let best = -1, bd = 1e9, pi = -1, pj = -1, pd = 1e9;
      if (buf[c + 3]) { best = buf[c] >= 2 ? buf[c] : -1; pi = pj = R; }
      else for (let j = 0; j < PW; j++) for (let i = 0; i < PW; i++) {
        const o = at(i, j), d = (i - R) ** 2 + (j - R) ** 2; if (!buf[o + 3] || d > R * R) continue;
        if (buf[o] >= 2 && d < bd) { bd = d; best = buf[o]; }
        if (d < pd) { pd = d; pi = i; pj = j; }
      }
      if (out) {
        if (pi < 0) out.w = 0;
        else {   // луч через пиксель, глубина — из текстуры (камера без смещения кадра)
          const o = at(pi, pj), dep = (buf[o + 1] * 256 + buf[o + 2]) / 65535 * FAR, tv = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
          const nx = (x - R + pi + 0.5) / w * 2 - 1, ny = 1 - (y - R + pj + 0.5) / h * 2;
          out.set(nx * tv * camera.aspect * dep, ny * tv * dep, -dep, 1).applyMatrix4(camera.matrixWorld);
        }
      }
      return best;
    },
  };
})();
