/* Уровень «Мышцы» (экорше): отдельные мышцы, сухожилия и кости атласа Z-Anatomy на риге MakeHuman.
   Сетка — assets/muscles.glb (стандарт) или assets/muscles_hi.glb (высокая детализация), таблица мышц — assets/muscles.json.
   У вершины атрибут _mus: номер мышцы, сухожилие, открытость (затенение борозд), кожа. Волокна рисует шейдер:
   для каждой мышцы задана ось, полосы идут веером вокруг неё. Источники и лицензии — assets/CREDITS.md. */
import * as THREE from 'three';
import { buildRig } from './real.js';

const COL = { muscle: 0xb0413a, rest: 0x8f6f69, work: 0xe8222e, tendon: 0xe9e1cf, bone: 0xd6cdb8, deep: 0x3f2624, skin: 0xc4ad9d };
const VERT_HEAD = /* glsl */`
attribute vec4 _mus;
uniform sampler2D uTab; uniform vec4 uQuant;
varying vec2 vFib; varying vec4 vPar; varying vec3 vAtt;`;
const VERT_BODY = /* glsl */`
{
  int id = int( _mus.x + 0.5 );
  vec4 r0 = texelFetch( uTab, ivec2( id, 0 ), 0 ), r1 = texelFetch( uTab, ivec2( id, 1 ), 0 ), r2 = texelFetch( uTab, ivec2( id, 2 ), 0 );
  vec3 ax = r1.xyz, e1 = normalize( cross( ax, abs( ax.y ) < 0.9 ? vec3( 0., 1., 0. ) : vec3( 1., 0., 0. ) ) ), e2 = cross( ax, e1 );
  vec3 q = position * uQuant.w + uQuant.xyz - r0.xyz;
  vFib = vec2( dot( q, e1 ), dot( q, e2 ) );
  vPar = vec4( r0.w, r1.w, r2.x, r2.y ); vAtt = _mus.yzw / 255.;
}`;
const FRAG_HEAD = /* glsl */`
uniform vec3 uMuscle, uRest, uWork, uTendon, uBone, uDeep, uSkin; uniform float uDim, uFibre;
varying vec2 vFib; varying vec4 vPar; varying vec3 vAtt;
float mHl, mKind, mTend; vec2 mDH;`;
// цвет: вид поверхности, волокна, затенение борозд, подсветка работающих мышц
const FRAG_COLOR = /* glsl */`
{
  mKind = vPar.z; mHl = vPar.y; mDH = vec2( 0. );
  float ao = smoothstep( 0.08, 0.86, vAtt.y ), skin = vAtt.z, isM = step( 1.5, mKind );
  mTend = isM * smoothstep( 0.3, 0.7, vAtt.x );
  // волокна: угол вокруг оси мышцы, vPar.x полос на оборот; мелкие полосы гаснут, когда становятся тоньше пикселя
  float r2 = max( dot( vFib, vFib ), 1e-8 ), th = atan( vFib.y, vFib.x ), n = vPar.x;
  vec2 dth = vec2( vFib.x * dFdx( vFib.y ) - vFib.y * dFdx( vFib.x ), vFib.x * dFdy( vFib.y ) - vFib.y * dFdy( vFib.x ) ) / r2;
  float px = n * ( abs( dth.x ) + abs( dth.y ) );
  float k1 = 1. - smoothstep( 0.9, 2.2, px ), k3 = 1. - smoothstep( 0.9, 2.2, px * 3. );
  float p1 = n * th + 1.4 * sin( th * floor( n / 5. ) ), p3 = 3. * n * th + 2.2 * sin( th * floor( n / 3. ) );
  float h = 0.62 * k1 * sin( p1 ) + 0.38 * k3 * sin( p3 );
  float dh = 0.62 * k1 * cos( p1 ) * ( n + 1.4 * floor( n / 5. ) * cos( th * floor( n / 5. ) ) ) + 0.38 * k3 * cos( p3 ) * ( 3. * n + 2.2 * floor( n / 3. ) * cos( th * floor( n / 3. ) ) );
  float amp = isM * uFibre * mix( 1., 0.45, mTend );
  mDH = dth * dh * amp * 0.00042;
  vec3 belly = uMuscle * ( 0.9 + 0.2 * vPar.w );
  float lum = dot( belly, vec3( 0.3, 0.55, 0.15 ) );
  belly = mix( belly, mix( uRest * ( 0.82 + 0.22 * vPar.w ), uWork, mHl ), uDim );
  belly *= 1. + 0.2 * h * amp;
  vec3 tendon = mix( uTendon, uWork, 0.16 * mHl * uDim ) * ( 1. + 0.07 * h * amp );
  vec3 c = mKind < 0.5 ? mix( uDeep, uSkin, skin ) : mKind < 1.5 ? uBone : mix( belly, tendon, mTend );
  if ( mKind < 0.5 && vAtt.x > 0.05 ) c = vAtt.x < 0.45 ? vec3( 0.02 ) : vAtt.x < 0.8 ? vec3( 0.16, 0.11, 0.08 ) : vec3( 0.85 );
  c *= mix( 1., mix( 0.2, 1., ao * ao ), step( 0.5, mKind ) );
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

  /* таблица мышц: столбец — мышца; строки: (c, полос на оборот), (ось, подсветка), (вид, оттенок) */
  const rows = meta.muscles, TW = 256, tab = new Float32Array(TW * 3 * 4);
  rows.forEach((m, i) => {
    const kind = m.kind === 'core' ? 0 : m.kind === 'bone' ? 1 : 2, c = m.c || [0, 0, 0], a = m.a || [0, 1, 0];
    tab.set([c[0], c[1], c[2], m.n || 0], i * 4); tab.set([a[0], a[1], a[2], 0], (TW + i) * 4);
    let hsh = 7; for (const ch of m.name) hsh = (hsh * 31 + ch.charCodeAt(0)) % 9973;   // оттенок: одинаковый слева и справа
    tab.set([kind, hsh / 9973, 0, 0], (2 * TW + i) * 4);
  });
  const tex = new THREE.DataTexture(tab, TW, 3, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const q = info.quant, uni = { uTab: { value: tex }, uQuant: { value: new THREE.Vector4(q.offset[0], q.offset[1], q.offset[2], q.scale) }, uDim: { value: 0 }, uFibre: { value: 1 } };
  for (const k in COL) uni['u' + k[0].toUpperCase() + k.slice(1)] = { value: new THREE.Color(COL[k]) };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.56, metalness: 0, side: THREE.FrontSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERT_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT_BODY);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>' + FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mKind < 1.5 ? 0.8 : mix( 0.5, 0.66, mTend );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + FRAG_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uWork * ( step( 1.5, mKind ) * mHl * uDim * ( 1. - mTend ) * 0.1 );');
  };
  mat.customProgramCacheKey = () => 'proto3d-muscle';
  const mesh = new THREE.SkinnedMesh(src.geometry, mat); mesh.name = 'muscles'; mesh.frustumCulled = false; root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());

  const highlight = groups => {
    const on = new Set(groups); let any = 0;
    rows.forEach((m, i) => { const v = m.group && on.has(m.group) ? 1 : 0; tab[(TW + i) * 4 + 3] = v; any |= v; });
    uni.uDim.value = any; tex.needsUpdate = true;
  };
  return { group: root, mesh, J, B, dim, grip, post, highlight, meta, lod, info, uniforms: uni, dispose() { src.geometry.dispose(); mat.dispose(); tex.dispose(); } };
}
