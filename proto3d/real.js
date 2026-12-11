/* Реалистичный уровень: тело MakeHuman с ригом (assets/body.glb), мышцы и рельеф из атласа Z-Anatomy.
   Риг приводится к «каноническому» скелету: в нулевой позе все кости без поворота (руки вниз, ноги прямо),
   поэтому позы и IK прототипа работают без изменений. Источники и лицензии — assets/CREDITS.md. */
import * as THREE from 'three';

const D = Math.PI / 180, V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;
const YAX = new V3(0, 1, 0), ZAX = new V3(0, 0, 1);
const JOINT_MAP = { pelvis: 'pelvis', spine: 'spine_01', chest: 'spine_02', chest2: 'spine_03', neck: 'neck_01', head: 'head' };
const SIDE_MAP = { clav: 'clavicle', shoulder: 'upperarm', elbow: 'lowerarm', wrist: 'hand', hip: 'thigh', knee: 'calf', ankle: 'foot' };
const FINGERS = ['index', 'middle', 'ring', 'pinky'], CURL = [72, 88, 50], THUMB = [30, 28, 42];

async function loadMask(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0);
  return cx.getImageData(0, 0, bmp.width, bmp.height);
}
// угол скручивания вокруг локальной оси Y (разложение «качание × скручивание»)
const twistY = q => { let a = 2 * Math.atan2(q.y, q.w); if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };

/* Скелет из GLB → канонический риг прототипа. Общий для уровней «Реалистичный» (real.js) и «Мышцы» (muscle.js).
   Возвращает { src — сетка из файла, root, bones, inv — обратные матрицы привязки, B, J, dim, grip, post } */
export function buildRig(gltf) {
  let src = null; gltf.scene.traverse(o => { if (o.isSkinnedMesh) src = o; });
  gltf.scene.updateMatrixWorld(true);

  /* канонический скелет: положение — из позы в файле, поворот — единичный */
  const sk = src.skeleton, n = sk.bones.length, pos = sk.bones.map(b => new V3().setFromMatrixPosition(b.matrixWorld));
  const bones = sk.bones.map(b => { const c = new THREE.Bone(); c.name = b.name; return c; }), B = {};
  const inv = sk.bones.map((b, i) => new M4().makeTranslation(-pos[i].x, -pos[i].y, -pos[i].z).multiply(b.matrixWorld).multiply(sk.boneInverses[i]));
  const root = new THREE.Group(); root.name = 'real';
  sk.bones.forEach((b, i) => {
    const pi = sk.bones.indexOf(b.parent); B[b.name] = bones[i]; bones[i].userData.p = pos[i];
    if (pi >= 0) { bones[pi].add(bones[i]); bones[i].position.copy(pos[i]).sub(pos[pi]); } else { root.add(bones[i]); bones[i].position.copy(pos[i]); }
  });
  const P = name => B[name].userData.p;

  /* суставы прототипа → кости рига */
  const J = {}; for (const k in JOINT_MAP) J[k] = B[JOINT_MAP[k]];
  for (const S of ['L', 'R']) { for (const k in SIDE_MAP) J[k + S] = B[SIDE_MAP[k] + '_' + S.toLowerCase()]; J['shoulder' + S].rotation.order = J['hip' + S].rotation.order = 'XZY'; }
  const len = (a, b) => P(a).distanceTo(P(b)), sub = (a, b) => P(a).clone().sub(P(b));
  const mcp = FINGERS.reduce((v, f) => v.add(P(f + '_01_l')), new V3()).multiplyScalar(0.25).sub(P('hand_l'));
  const dim = {
    real: true, pelvisY: P('pelvis').y, hip: sub('thigh_l', 'pelvis').toArray(), thigh: len('thigh_l', 'calf_l'), shin: len('calf_l', 'foot_l'), sole: P('foot_l').y,
    upperArm: len('upperarm_l', 'lowerarm_l'), forearm: len('lowerarm_l', 'hand_l'), shoulderY: P('upperarm_l').y - P('pelvis').y, shoulderX: P('upperarm_l').x, shoulderZ: P('upperarm_l').z - P('pelvis').z,
    grip: [mcp.x - 0.030, mcp.y + 0.012, mcp.z],      // центр хвата: у основания пальцев, со стороны ладони (левая рука)
    back: 0.118, seat: 0.116, thighTop: 0.055,        // до подушек тренажёров: спина за линией таза, сиденье под тазом, валик над бедром
  };
  for (const [a, b] of [['upperarm_l', 'lowerarm_l'], ['lowerarm_l', 'hand_l'], ['thigh_l', 'calf_l'], ['calf_l', 'foot_l']]) {
    const v = sub(b, a); if (Math.hypot(v.x, v.z) > 2e-3) console.warn('real: кость не вертикальна в нулевой позе', a, v.toArray());
  }

  /* кисть: оси сгиба пальцев из геометрии (ладонь в нулевой позе смотрит к телу) */
  const hands = {};
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    const sfx = '_' + S.toLowerCase(), palm = new V3(-s, 0, 0), list = [];
    for (const f of FINGERS) {
      let d = new V3(0, -1, 0);
      for (let k = 1; k <= 3; k++) {
        const b = B[`${f}_0${k}${sfx}`], c = B[`${f}_0${k + 1}${sfx}`]; if (c) d = c.userData.p.clone().sub(b.userData.p).normalize();
        list.push({ b, axis: d.clone().cross(palm).normalize(), a: CURL[k - 1] });
      }
    }
    const g = new V3(dim.grip[0] * s, dim.grip[1], dim.grip[2]).add(P('hand' + sfx));
    for (let k = 1; k <= 3; k++) {
      const b = B[`thumb_0${k}${sfx}`], c = B[`thumb_0${k + 1}${sfx}`], d = (c ? c.userData.p.clone().sub(b.userData.p) : b.userData.p.clone().sub(b.parent.userData.p)).normalize();
      const to = g.clone().sub(b.userData.p); to.addScaledVector(d, -to.dot(d)).normalize();
      list.push({ b, axis: d.clone().cross(to).normalize(), a: THUMB[k - 1] });
    }
    hands[S] = list;
  }
  const grip = (S, s, g) => { for (const f of hands[S]) f.b.quaternion.setFromAxisAngle(f.axis, f.a * g * D); };

  /* кости скручивания: верх плеча и бедра не крутится вместе с костью, предплечье докручивается к кисти */
  const q = new Q(), qa = new Q();
  const post = () => {
    for (const [S, s] of [['L', 1], ['R', -1]]) {
      const x = '_' + S.toLowerCase();
      q.setFromAxisAngle(ZAX, -s * 90 * D).multiply(J['shoulder' + S].quaternion);     // относительно «руки в сторону»
      let a = twistY(q); B['upperarm_tw0' + x].quaternion.setFromAxisAngle(YAX, -a); B['upperarm_tw1' + x].quaternion.setFromAxisAngle(YAX, -a / 2);
      a = twistY(J['wrist' + S].quaternion); B['lowerarm_tw2' + x].quaternion.setFromAxisAngle(YAX, a); B['lowerarm_tw1' + x].quaternion.setFromAxisAngle(YAX, a / 2);
      a = twistY(J['hip' + S].quaternion); B['thigh_tw0' + x].quaternion.setFromAxisAngle(YAX, -a);
    }
  };
  return { src, root, bones, inv, B, J, dim, grip, post };
}

export async function loadReal(base = './assets/') {
  const { GLTFLoader } = await import('./vendor/GLTFLoader.js');
  const [gltf, mask, meta] = await Promise.all([
    new GLTFLoader().loadAsync(base + 'body.glb'), loadMask(base + 'muscles.png'), fetch(base + 'body.json').then(r => r.json()),
  ]);
  const { src, root, bones, inv, B, J, dim, grip, post } = buildRig(gltf);

  /* материал: кожа из файла + подсветка по маске */
  const W = mask.width, H = mask.height, hlData = new Uint8Array(W * H);
  const hlTex = new THREE.DataTexture(hlData, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  hlTex.magFilter = THREE.LinearFilter; hlTex.minFilter = THREE.LinearMipmapLinearFilter; hlTex.generateMipmaps = true; hlTex.unpackAlignment = 1; hlTex.needsUpdate = true;
  const mat = src.material; mat.side = THREE.FrontSide; mat.vertexColors = true; mat.metalness = 0;
  for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 4;
  const uni = { uHl: { value: hlTex }, uRed: { value: new THREE.Color(0xe2353f) } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uHl; uniform vec3 uRed;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tfloat hl = smoothstep( 0.06, 0.94, texture2D( uHl, vMapUv ).r );\n\tdiffuseColor.rgb = mix( diffuseColor.rgb, uRed * ( 0.55 + 0.45 * dot( diffuseColor.rgb, vec3( 0.6 ) ) / 0.7 ), hl * 0.9 );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += uRed * hl * 0.12;');
  };
  const mesh = new THREE.SkinnedMesh(src.geometry, mat); mesh.name = 'body'; mesh.frustumCulled = false; root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones, inv), new M4());

  const ids = Object.fromEntries(meta.groups.map((g, i) => [g, i + 1]));
  const highlight = groups => {
    const on = new Uint8Array(32); for (const g of groups) if (ids[g]) on[ids[g]] = 1;
    const rh = on[ids.rhomboids], er = on[ids.erectors], d = mask.data;
    for (let i = 0, j = 0; i < hlData.length; i++, j += 4) {
      let v = on[d[j]] ? d[j + 1] : 0;
      if (rh) v = Math.max(v, (d[j + 2] >> 4) * 17); if (er) v = Math.max(v, (d[j + 2] & 15) * 17);
      hlData[i] = v;
    }
    hlTex.needsUpdate = true;
  };
  return { group: root, mesh, J, B, dim, grip, post, highlight, meta, dispose() { src.geometry.dispose(); mat.dispose(); hlTex.dispose(); mat.map?.dispose(); mat.normalMap?.dispose(); } };
}
