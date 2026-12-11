"""Шаг 4. Уровень «Мышцы» (экорше): отдельные поверхностные мышцы, сухожилия и кости атласа Z-Anatomy на риге MakeHuman.

  blender -b --factory-startup --python 04_build_muscles.py -- --work <BlenderWork> --out <proto3d/assets> --lod std|hi [--tris N]

Что делает:
  1. Тело и риг MakeHuman — как в шаге 2 (без подразделения), тело ставится в позу атласа; подгонка кожи атласа к телу
     берётся из <work>/debug/align.npz (шаг 2) или считается заново.
  2. Сетки атласа (мышцы, сухожилия, кости; левая половина) переносятся в пространство тела полем смещений кожи.
  3. Тело утапливается под самую верхнюю структуру — получается «подложка» (она же голова, кисти и стопы).
  4. Лучи из каждой вершины: что видно снаружи — остаётся, скрытое удаляется; из тех же лучей — затенение борозд.
  5. Упрощение до нужного числа треугольников, веса костей — с ближайшей точки кожи тела, возврат в позу привязки,
     зеркало на правую сторону.
  6. Для каждой мышцы — ось волокон (вдоль мышцы либо веером к точке прикрепления); полосы рисует шейдер.
  7. Кости скручивания, каноническая поза, экспорт GLB и сжатие атрибутов (KHR_mesh_quantization).
Результат: muscles.glb | muscles_hi.glb и muscles.json в --out. Кэш шагов 2 и 4 — <work>/debug/muscles_vis.npz (--fresh — пересчитать).
"""
import bpy, sys, os
LIB_ONLY = True
HERE = os.path.dirname(os.path.abspath(__file__))
def _lib(f):
    try: exec(compile(open(os.path.join(HERE, f), encoding='utf-8').read(), f, 'exec'), globals())
    except StopIteration: pass
_lib('02_build_body.py'); _lib('03_rig_export.py')
from mathutils.kdtree import KDTree

LOD = arg('--lod', 'std'); TARGET = int(arg('--tris', '200000' if LOD == 'std' else '500000')); FRESH = arg('--fresh', flag=True)
GLB = os.path.join(OUT, 'muscles.glb' if LOD == 'std' else 'muscles_%s.glb' % LOD)
DROP = re.compile(r'Platysma|Fascia lata|Iliotibial tract|tooth|incisor|canine|premolar|Stapes|Malleus|Incus|cells of ethmoid|Sinus of|Diaphragm')
# влагалище прямой мышцы живота: апоневрозы этих мышц перед прямой мышцей срезаются, чтобы она была видна
SHEATH = re.compile(r'abdominal oblique|Transversus abdominis'); SHEATH_OVER = re.compile(r'Rectus abdominis|Pyramidalis')
LAMBDA = 0.0075          # шаг пучков волокон на поверхности, м
# направление волокон: по умолчанию — главная ось мышцы; «веер» — к точке прикрепления; dir — заданное направление (левая сторона, Z вверх, −Y вперёд)
FIBRES = [
    (r'pectoralis major', ('fan', 'humerus', 0.30)), (r'Latissimus dorsi', ('fan', 'humerus', 0.20)),
    (r'trapezius', ('fan', 'acromion', 0)), (r'Infraspinatus|Supraspinatus|Subscapularis|Teres minor', ('fan', 'humerus', 0.02)),
    (r'Gluteus maximus', ('dir', (0.72, 0.0, -0.70))), (r'Gluteus medius|Gluteus minimus|Tensor fasciae', ('fan', 'trochanter', 0)),
    (r'External abdominal oblique', ('dir', (-0.42, -0.45, -0.79))), (r'Internal abdominal oblique', ('dir', (-0.45, -0.45, 0.77))),
    (r'Serratus anterior', ('dir', (-0.25, -0.85, -0.46))), (r'Rhomboid', ('dir', (0.75, 0.0, -0.66))),
    (r'Pectoralis minor', ('dir', (0.5, 0.3, 0.8))), (r'thoracolumbar', ('dir', (0.75, 0.0, 0.66))),
]

# ================================================================== атлас
def load_parts():
    with bpy.data.libraries.load(ATLAS) as (src, dst): dst.objects = list(src.objects)
    parts, skin = [], {}
    for o in dst.objects:
        k = o['kind']; me = o.data; co, tri = mesh_np(me)
        if k == 'skin':
            if not SKIP_SKIN.search(o.name):
                skin[o.name] = (co, tri)
                if o.name.endswith('.l'): skin[o.name[:-2] + '.r'] = (co * [-1, 1, 1], tri[:, ::-1].copy())
            continue
        if DROP.search(o.name): continue
        nt = len(tri); pidx = np.empty(nt, np.int32); me.loop_triangles.foreach_get('polygon_index', pidx)
        a = me.attributes.get('tendon'); tend = np.zeros(len(me.polygons), np.int8)
        if a: a.data.foreach_get('value', tend)
        parts.append(dict(name=o.name, bone=k == 'bone', left=bool(re.search(r'\.e?l$', o.name)), co=co, tri=tri, tend=tend[pidx].astype(bool)))
    bones = {o.name: mesh_np(o.data) for o in dst.objects if o['kind'] == 'bone'}
    for o in dst.objects: bpy.data.objects.remove(o)
    parts.sort(key=lambda p: (p['bone'], p['name']))
    log('atlas parts:', len(parts), 'tris', sum(len(p['tri']) for p in parts))
    return parts, skin, bones

def group_of(name):
    for g, rx in RULES:
        if re.search(rx, name): return g
    return None

def orient(parts, bvh_body):
    """нормали наружу: у замкнутых сеток — по знаку объёма, у листов — по направлению к коже"""
    for p in parts:
        co, tri = p['X'], p['tri']; e = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1)
        _, cnt = np.unique(e, axis=0, return_counts=True); closed = (cnt == 2).mean() > 0.98
        if closed: flip = np.einsum('ij,ij->i', co[tri[:, 0]], np.cross(co[tri[:, 1]], co[tri[:, 2]])).sum() < 0
        else:
            fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]); c = co[tri].mean(1); s = 0.0
            for i in range(0, len(tri), max(1, len(tri) // 200)):
                loc, n, _, _ = bvh_body.find_nearest(Vector(c[i]))
                if loc is not None: s += fn[i] @ (np.array(loc) - c[i])
            flip = s < 0
        p['closed'] = bool(closed)
        if flip: p['tri'] = tri[:, ::-1].copy()

# ================================================================== перенос в пространство тела
def warp_points(P, kd, disp, K=16):
    idx = np.empty((len(P), K), np.int32); dist = np.empty((len(P), K), np.float32); fn = kd.find_n
    for i, p in enumerate(P.tolist()):
        r = fn(p, K); idx[i] = [x[1] for x in r]; dist[i] = [x[2] for x in r]
    w = 1.0 / (dist.astype(np.float64) ** 2 + 0.004 ** 2) ** 2; w /= w.sum(1, keepdims=True)
    return P + np.einsum('nk,nkj->nj', w, disp[idx]), dist[:, 0].astype(np.float64)

def hemi(K):
    i = np.arange(K) + 0.5; z = 0.1 + 0.9 * i / K; r = np.sqrt(1 - z * z); ph = i * 2.399963
    return np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)

def visibility(P, Nn, cand, bvh_all, bvh_core, K=20, far=0.6, near=0.035):
    """для вершин cand: видна ли снаружи (хоть один луч уходит) и доля открытых направлений (затенение)"""
    H = hemi(K); ref = np.where(np.abs(Nn[:, :1]) > 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]]); t1 = nrm(np.cross(Nn, ref)); t2 = np.cross(Nn, t1)
    vis = np.zeros(len(P), bool); ao = np.zeros(len(P), np.float32); ra, rc = bvh_all.ray_cast, bvh_core.ray_cast
    O = (P + Nn * 0.0008); step = 20000; ci = np.nonzero(cand)[0]
    for s in range(0, len(ci), step):
        ii = ci[s:s + step]; D = (H[None, :, 0, None] * t1[ii, None] + H[None, :, 1, None] * t2[ii, None] + H[None, :, 2, None] * Nn[ii, None]).tolist(); Ol = O[ii].tolist()
        for j, i in enumerate(ii):
            o = Ol[j]; esc = 0; op = 0
            for d in D[j]:
                h = ra(o, d, far)[3]
                if h is None:
                    h = rc(o, d, far)[3]
                    if h is None: esc += 1; op += 1; continue
                if h > near: op += 1
            vis[i] = esc > 0; ao[i] = op / K
    return vis, ao

def ring_grow(keep_f, tri, n, rings):
    for _ in range(rings):
        v = np.zeros(n, bool); v[tri[keep_f].ravel()] = True; keep_f = v[tri].any(1)
    return keep_f

# ================================================================== волокна
def fibre_params(name, P, Nn, LM):
    """ось «веера» полос: точка c и направление a (поза привязки, левая сторона), число полос на оборот"""
    g = P.mean(0); m = Nn.mean(0); ml = np.linalg.norm(m); mh = m / max(ml, 1e-9)
    rule = next((r for rx, r in FIBRES if re.search(rx, name)), ('axis',))
    if rule[0] == 'fan':
        c = LM[rule[1]](rule[2]); a = mh
    else:
        if rule[0] == 'dir': a = nrm(np.array(rule[1], float))
        else:
            q = P - g; w, v = np.linalg.eigh(q.T @ q); a = v[:, -1]
        inw = -(m - a * (m @ a)); il = np.linalg.norm(inw)
        c = g + (inw / il * 0.07 * min(1.0, ml * 1.6) if il > 1e-6 else 0)
    q = P - c; q = q - np.outer(q @ a, a); r = float(np.median(np.linalg.norm(q, axis=1)))
    return c, a, max(3, int(round(2 * math.pi * r / LAMBDA)))

# ================================================================== GLB: сжатие атрибутов
def quantize_glb(path, attrs=('_mid', '_tend', '_ao', '_skin')):
    """POSITION → int16, NORMAL → int8, веса → uint8, свои атрибуты → один uint8×4 `_MUS` (KHR_mesh_quantization).
    Масштаб и сдвиг позиций внесены в обратные матрицы привязки, поэтому узел сетки остаётся без преобразования."""
    raw = open(path, 'rb').read(); jl = struct.unpack_from('<I', raw, 12)[0]; J = json.loads(raw[20:20 + jl]); bin_ = raw[20 + jl + 8:]
    CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
    def read(i):
        a = J['accessors'][i]; bv = J['bufferViews'][a['bufferView']]; dt = np.dtype(CT[a['componentType']]); nc = NC[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', dt.itemsize * nc)
        if st == dt.itemsize * nc: return np.frombuffer(bin_, dt, a['count'] * nc, off).reshape(a['count'], nc).copy()
        return np.stack([np.frombuffer(bin_, dt, nc, off + k * st) for k in range(a['count'])])
    assert len(J['meshes']) == 1 and len(J['meshes'][0]['primitives']) == 1
    pr = J['meshes'][0]['primitives'][0]; A = {k.lower(): v for k, v in pr['attributes'].items()}; sk = J['skins'][0]
    pos = read(A['position']).astype(np.float64); nor = read(A['normal']).astype(np.float64); jn = read(A['joints_0']); wt = read(A['weights_0']).astype(np.float64)
    if wt.dtype != np.float64 or wt.max() > 1.001: wt = wt / wt.sum(1, keepdims=True)
    idx = read(pr['indices']).ravel().astype(np.uint32); ibm = read(sk['inverseBindMatrices']).astype(np.float64).reshape(-1, 4, 4)  # по столбцам
    missing = [k for k in attrs if k not in A]
    if missing: raise RuntimeError('GLB: нет атрибутов %s (есть %s)' % (missing, sorted(A)))
    cust = np.stack([read(A[k]).ravel() for k in attrs], 1)
    lo, hi = pos.min(0), pos.max(0); off = (lo + hi) / 2; sc = float((hi - lo).max() / 2 * 1.0001)
    qp = np.zeros((len(pos), 4), np.int16); qp[:, :3] = np.round((pos - off) / sc * 32767)
    qn = np.zeros((len(pos), 4), np.int8); qn[:, :3] = np.round(nrm(nor) * 127)
    w = wt / wt.sum(1, keepdims=True) * 255; qw = np.floor(w).astype(np.int32); rem = 255 - qw.sum(1); order = np.argsort(-(w - qw), 1)
    for k in range(4): qw[np.arange(len(qw)), order[:, k]] += (rem > k)
    jn = np.where(qw > 0, jn, 0).astype(np.uint8); qm = np.clip(np.round(cust * [1, 255, 255, 255]), 0, 255).astype(np.uint8)
    Q = np.eye(4); Q[:3, :3] *= sc; Q[:3, 3] = off; ibm2 = np.stack([(m.T @ Q).T for m in ibm]).astype(np.float32)  # M_col-major: хранится транспонированной
    chunks, views, accs = [], [], []
    def add(arr, ctype, typ, target=None, norm=False, stride=None, cnt=None, mm=None):
        b = arr.tobytes(); pad = (-len(b)) % 4; o = sum(len(c) for c in chunks); chunks.append(b + b'\0' * pad)
        v = dict(buffer=0, byteOffset=o, byteLength=len(b))
        if target: v['target'] = target
        if stride: v['byteStride'] = stride
        views.append(v); a = dict(bufferView=len(views) - 1, componentType=ctype, count=cnt if cnt is not None else len(arr), type=typ)
        if norm: a['normalized'] = True
        if mm: a['min'], a['max'] = mm
        accs.append(a); return len(accs) - 1
    n = len(pos)
    pr['attributes'] = dict(POSITION=add(qp, 5122, 'VEC3', 34962, True, 8, n, ((qp[:, :3].min(0) / 32767).tolist(), (qp[:, :3].max(0) / 32767).tolist())),
                            NORMAL=add(qn, 5120, 'VEC3', 34962, True, 4, n), JOINTS_0=add(jn, 5121, 'VEC4', 34962, False, 4, n),
                            WEIGHTS_0=add(qw.astype(np.uint8), 5121, 'VEC4', 34962, True, 4, n), _MUS=add(qm, 5121, 'VEC4', 34962, False, 4, n))
    pr['indices'] = add(idx, 5125, 'SCALAR', 34963, cnt=len(idx)); sk['inverseBindMatrices'] = add(ibm2.reshape(-1, 16), 5126, 'MAT4', cnt=len(ibm2))
    pr.pop('material', None)
    for k in ('materials', 'textures', 'images', 'samplers'): J.pop(k, None)
    blob = b''.join(chunks); J['accessors'] = accs; J['bufferViews'] = views; J['buffers'] = [dict(byteLength=len(blob))]
    J['extensionsUsed'] = sorted(set(J.get('extensionsUsed', [])) | {'KHR_mesh_quantization'}); J['extensionsRequired'] = sorted(set(J.get('extensionsRequired', [])) | {'KHR_mesh_quantization'})
    J['asset']['copyright'] = 'CC BY-SA 4.0; MakeHuman (CC0), Z-Anatomy (CC BY-SA 4.0), BodyParts3D (CC BY 4.0)'
    js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)
    return dict(scale=sc, offset=off.tolist()), n, len(idx) // 3

# ================================================================== сборка
BODY, RIG, EYES = build_body(0)
PARTS, SKIN_A, BONES_A = load_parts()
ATL = dict(bone=BONES_A, skin=SKIN_A, muscle={})
for k, (co, tri) in list(BONES_A.items()):
    if k.endswith('.l'): BONES_A[k[:-2] + '.r'] = (co * [-1, 1, 1], tri[:, ::-1].copy())
JA = atlas_joints(ATL); JB = body_joints(RIG); JP = pose_to_atlas(RIG, JA, JB)
names, W = weights_np(BODY, RIG); rest_co, TRI = mesh_np(BODY.data); rest_no = vnormals(rest_co, TRI)
pco, pno = posed_np(BODY)
POSE_M = {pb.name: np.array(pb.matrix @ pb.bone.matrix_local.inverted()) for pb in RIG.pose.bones}
SK = atlas_skin(ATL)
ALIGN = os.path.join(DBG, 'align.npz'); X = None
if os.path.exists(ALIGN) and not FRESH:
    X = np.load(ALIGN)['X']
    if len(X) != len(SK[0]): X = None
if X is None: X = align_skin(SK, JA, JP, pco, pno, W, names)
else: log('align: cached')
bvh_body = BVHTree.FromPolygons(pco.tolist(), TRI.tolist())

# --- 2. структуры атласа → пространство тела (поза атласа); 4. видимость. Результат кэшируется
CACHE = os.path.join(DBG, 'muscles_vis.npz'); NV = sum(len(p['co']) for p in PARTS); cache = None
KEY = '%d %d %s' % (NV, len(pco), '|'.join(sorted(DROP.pattern.split('|'))) + SHEATH.pattern)
if os.path.exists(CACHE) and not FRESH:
    cache = np.load(CACHE)
    if 'key' not in cache or str(cache['key']) != KEY: cache = None
if cache is None:
    kd = KDTree(len(SK[0]))
    for i, p in enumerate(SK[0].tolist()): kd.insert(p, i)
    kd.balance(); disp = X - SK[0]; t = time.time()
    allX, depth = warp_points(np.concatenate([p['co'] for p in PARTS]), kd, disp); log('warp: %.1fs, verts %d' % (time.time() - t, NV))
else: allX, depth = cache['X'], cache['depth']; log('warp, visibility: cached')
o = 0
for p in PARTS: n = len(p['co']); p['X'] = allX[o:o + n]; p['depth'] = depth[o:o + n]; p['o'] = o; o += n
orient(PARTS, bvh_body)
def cut_sheath():
    over = [p for p in PARTS if SHEATH_OVER.search(p['name'])]; oc, ot, o = [], [], 0
    for p in over: oc.append(p['X']); ot.append(p['tri'] + o); o += len(p['X'])
    bv = BVHTree.FromPolygons(np.concatenate(oc).tolist(), np.concatenate(ot).tolist())
    for p in PARTS:
        if not SHEATH.search(p['name']): continue
        c = p['X'][p['tri']].mean(1); cut = np.zeros(len(c), bool)
        for i, q in enumerate(c.tolist()):
            for d in ((0, 1, 0), (0, -1, 0)):          # прямая мышца — сзади или спереди от грани (влагалище охватывает её с двух сторон)
                if bv.ray_cast(q, d, 0.03)[0] is not None: cut[i] = True; break
        p['tri'] = p['tri'][~cut]; p['tend'] = p['tend'][~cut]; log('sheath cut:', p['name'], int(cut.sum()), 'of', len(cut))
cut_sheath()
def union(parts, key='X'):
    cos, tris, o = [], [], 0
    for p in parts:
        cos.append(p[key]); tris.append(p['tri'] + o); o += len(p[key])
        if p['left']: cos.append(p[key] * [-1, 1, 1]); tris.append(p['tri'][:, ::-1] + o); o += len(p[key])
    return np.concatenate(cos), np.concatenate(tris)

def bsum(*pats): return sum(W[:, i] for i, n in enumerate(names) if any(re.match(p, n) for p in pats))
lapB = Lap(len(rest_co), TRI)
fade = lapB.smooth(1 - np.clip(bsum('head', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky', 'foot', 'ball') + 0.25 * bsum('neck'), 0, 1), 3)
if cache is None:
    t = time.time(); uc, ut = union(PARTS); bvh_all = BVHTree.FromPolygons(uc.tolist(), ut.tolist()); log('bvh: %.1fs, tris %d' % (time.time() - t, len(ut)))
    # --- 3. подложка: тело, утопленное под верхнюю структуру
    D = np.full(len(pco), 0.035); ray = bvh_all.ray_cast
    for i, (o_, d_) in enumerate(zip((pco + pno * 0.004).tolist(), (-pno).tolist())):
        h = ray(o_, d_, 0.07)[3]
        if h is not None: D[i] = h - 0.004
    Dm = D.copy(); np.maximum.at(Dm, lapB.a, D[lapB.b]); core_s = np.clip(np.maximum(lapB.smooth(Dm, 2), D) + 0.004, 0.003, 0.07) * fade
    core_p = pco - pno * core_s[:, None]; bvh_core = BVHTree.FromPolygons(core_p.tolist(), TRI.tolist())
    # --- 4. видимость
    Nn = np.concatenate([vnormals(p['X'], p['tri']) for p in PARTS]); t = time.time()
    vis, ao = visibility(allX, Nn, depth < 0.075, bvh_all, bvh_core); log('visibility: %.1fs, visible %d of %d' % (time.time() - t, vis.sum(), len(vis)))
    np.savez_compressed(CACHE, key=KEY, X=allX, depth=depth, vis=vis, ao=ao, core=core_s); del bvh_all
else: vis, ao, core_s = cache['vis'], cache['ao'], cache['core']
core_p = pco - pno * core_s[:, None]

# --- отбор видимых граней (с запасом в два кольца), отбрасывание почти скрытых объектов
KEPT = []
for p in PARTS:
    n = len(p['X']); v = vis[p['o']:p['o'] + n]
    if v.sum() < max(12, 0.012 * n): continue
    kf = ring_grow(v[p['tri']].any(1), p['tri'], n, 2); used = np.zeros(n, bool); used[p['tri'][kf].ravel()] = True; re_ = np.cumsum(used) - 1
    a = Lap(n, p['tri']).smooth(ao[p['o']:p['o'] + n].astype(np.float64), 2)
    KEPT.append(dict(name=p['name'], bone=p['bone'], left=p['left'], P=p['X'][used], tri=re_[p['tri'][kf]], tend=p['tend'][kf], ao=a[used]))
nat = sum(len(p['tri']) * (2 if p['left'] else 1) for p in KEPT)
log('kept objects: %d of %d (muscles %d), visible tris both sides %d' % (len(KEPT), len(PARTS), sum(not p['bone'] for p in KEPT), nat))

# --- 5. упрощение (одним объектом; номер объекта и признак сухожилия — в номере материала)
ratio = (TARGET - len(TRI) - 400) / nat
if ratio < 0.97:
    cos, tris, mats, o = [], [], [], 0
    for i, p in enumerate(KEPT): cos.append(p['P']); tris.append(p['tri'] + o); mats.append(i * 2 + p['tend']); o += len(p['P'])
    me = bpy.data.meshes.new('dec'); me.from_pydata(np.concatenate(cos).tolist(), [], np.concatenate(tris).tolist())
    for i in range(len(KEPT) * 2): me.materials.append(bpy.data.materials.new('m%d' % i))
    me.polygons.foreach_set('material_index', np.concatenate(mats).astype(np.int32)); me.update()
    ob = bpy.data.objects.new('dec', me); bpy.context.scene.collection.objects.link(ob)
    md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = ratio; md.use_collapse_triangulate = True
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m2 = ev.to_mesh(); co, tri = mesh_np(m2)
    pidx = np.empty(len(tri), np.int32); m2.loop_triangles.foreach_get('polygon_index', pidx); mi = np.empty(len(m2.polygons), np.int32); m2.polygons.foreach_get('material_index', mi); mi = mi[pidx]
    ev.to_mesh_clear(); bpy.data.objects.remove(ob)
    for i, p in enumerate(KEPT):
        f = (mi // 2) == i; used = np.zeros(len(co), bool); used[tri[f].ravel()] = True; re_ = np.cumsum(used) - 1; newP = co[used]
        kd = KDTree(len(p['P']))
        for j, q in enumerate(p['P'].tolist()): kd.insert(q, j)
        kd.balance(); near = np.array([kd.find(q)[1] for q in newP.tolist()], np.int64) if len(newP) else np.zeros(0, np.int64)
        p.update(P=newP, tri=re_[tri[f]], tend=(mi[f] % 2).astype(bool), ao=p['ao'][near])
    KEPT = [p for p in KEPT if len(p['tri']) >= 4]
    log('decimated: ratio %.3f → tris both sides %d' % (ratio, sum(len(p['tri']) * (2 if p['left'] else 1) for p in KEPT)))

# --- веса с кожи тела, возврат в позу привязки
Mb = np.stack([POSE_M[n] for n in names]); right = np.array([n.endswith('_r') for n in names])
mirror_idx = np.array([names.index(n[:-2] + ('_r' if n.endswith('_l') else '_l')) if n[-2:] in ('_l', '_r') else i for i, n in enumerate(names)])
def skin_weights(P, tri, left):
    Wp = np.zeros((len(P), len(names)), np.float32); fn = bvh_body.find_nearest
    for i, q in enumerate(P.tolist()):
        loc, _, fi, _ = fn(q); a, b, c = TRI[fi]; A_, B_, C_ = pco[a], pco[b], pco[c]; v0, v1, v2 = B_ - A_, C_ - A_, np.array(loc) - A_
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; den = d00 * d11 - d01 * d01
        wb, wc = ((d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den) if den > 1e-18 else (1 / 3, 1 / 3)
        Wp[i] = (1 - wb - wc) * W[a] + wb * W[b] + wc * W[c]
    if left:
        Wl = Wp.copy(); Wl[:, right] = 0; ok = Wl.sum(1) > 0.3; Wp[ok] = Wl[ok]
    Wp = Lap(len(P), tri).smooth(Wp, 2)
    th = -np.sort(-Wp, 1)[:, 3:4]; Wp = np.where(Wp >= th, Wp, 0); Wp /= np.maximum(Wp.sum(1, keepdims=True), 1e-9); return Wp
def unpose(P, Wp):
    A = np.einsum('nb,bij->nij', Wp.astype(np.float64), Mb); return np.linalg.solve(A, np.concatenate([P, np.ones((len(P), 1))], 1)[..., None])[:, :3, 0]
t = time.time()
for p in KEPT: p['W'] = skin_weights(p['P'], p['tri'], p['left']); p['R'] = unpose(p['P'], p['W'])
log('weights: %.1fs' % (time.time() - t))

# --- 6. волокна; строки таблицы мышц: 0 — подложка, 1 — кости, дальше мышцы (слева, справа, срединные)
h = lambda n: np.array(RIG.data.bones[n].head_local); SH, EL, HIP, KNEE = h('upperarm_l'), h('lowerarm_l'), h('thigh_l'), h('calf_l')
LM = dict(humerus=lambda f: SH + (EL - SH) * f + np.array([0, -0.01, 0]), acromion=lambda f: SH + np.array([-0.035, 0.02, 0.035]),
          trochanter=lambda f: HIP + np.array([0.055, 0.0, -0.03]))
yup = lambda v: [round(float(v[0]), 5), round(float(v[2]), 5), round(float(-v[1]), 5)]
ROWS = [dict(name='core', kind='core'), dict(name='bones', kind='bone')]
for p in KEPT:
    if p['bone']: p['id'] = p['idr'] = 1; continue
    c, a, n = fibre_params(p['name'], p['R'], vnormals(p['R'], p['tri']), LM); g = group_of(p['name']); nm = re.sub(r'\.e?l$', '', p['name'])
    p['id'] = len(ROWS); ROWS.append(dict(name=nm, kind='muscle', group=g, side='L' if p['left'] else 'M', c=yup(c), a=yup(a), n=n))
    if p['left']: p['idr'] = len(ROWS); ROWS.append(dict(name=nm, kind='muscle', group=g, side='R', c=yup(c * [-1, 1, 1]), a=yup(a * [-1, 1, 1]), n=n))
assert len(ROWS) <= 255, len(ROWS)

# --- глаза (простые сферы) и сборка общей сетки в позе привязки
def eye(c, r, nu=14):
    th = np.radians([0, 9, 17, 17, 27, 36, 36, 55, 75, 95, 115]); tint = [0.3, 0.3, 0.3, 0.6, 0.6, 0.6, 1, 1, 1, 1, 1]; co, tn, tri = [], [], []
    for j, t_ in enumerate(th):
        for u in range(nu): ph = 2 * math.pi * u / nu; co.append([c[0] + r * math.sin(t_) * math.cos(ph), c[1] - r * math.cos(t_), c[2] + r * math.sin(t_) * math.sin(ph)]); tn.append(tint[j])
    for j in range(len(th) - 1):
        if tint[j] != tint[j + 1]: continue
        for u in range(nu): a, b = j * nu + u, j * nu + (u + 1) % nu; tri += [[a, b + nu, b], [a, a + nu, b + nu]]
    return np.array(co), np.array(tri), np.array(tn)
V, F, MID, TEND, AO, SKN, WW = [rest_co - rest_no * core_s[:, None]], [TRI], [np.zeros(len(rest_co))], [np.zeros(len(rest_co))], [np.ones(len(rest_co))], [1 - fade], [W]
off = len(rest_co); head_w = np.zeros((1, len(names)), np.float32); head_w[0, names.index('head')] = 1
for c, r in EYES:
    co, tri, tn = eye(c, r * 0.98); V.append(co); F.append(tri + off); off += len(co); MID.append(np.zeros(len(co))); TEND.append(tn); AO.append(np.ones(len(co))); SKN.append(np.ones(len(co))); WW.append(np.repeat(head_w, len(co), 0))
for p in KEPT:
    n = len(p['R']); tv = np.zeros(n); cnt = np.zeros(n)
    for k in range(3): np.add.at(tv, p['tri'][:, k], p['tend']); np.add.at(cnt, p['tri'][:, k], 1)
    tv = tv / np.maximum(cnt, 1)
    for side in ((1, -1) if p['left'] else (1,)):
        V.append(p['R'] * [side, 1, 1]); F.append((p['tri'] if side > 0 else p['tri'][:, ::-1]) + off); off += n
        MID.append(np.full(n, p['id'] if side > 0 else p['idr'])); TEND.append(tv); AO.append(p['ao']); SKN.append(np.zeros(n)); WW.append(p['W'] if side > 0 else p['W'][:, mirror_idx])
V = np.concatenate(V); F = np.concatenate(F); WW = np.concatenate(WW)
pose_deltas(RIG, {})
me = bpy.data.meshes.new('muscles'); me.from_pydata(V.tolist(), [], F.tolist()); me.update()
me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
for k, arr in (('_mid', MID), ('_tend', TEND), ('_ao', AO), ('_skin', SKN)): me.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.concatenate(arr).astype(np.float32))
ob = bpy.data.objects.new('muscles', me); bpy.context.scene.collection.objects.link(ob)
for gi, n in enumerate(names):
    g = ob.vertex_groups.new(name=n); col = WW[:, gi]
    for i in np.nonzero(col > 1e-4)[0].tolist(): g.add([i], float(col[i]), 'REPLACE')
ob.parent = RIG; ob.modifiers.new('arm', 'ARMATURE').object = RIG
bpy.data.objects.remove(BODY); BODY = ob; bpy.context.view_layer.update()
log('mesh: verts', len(V), 'tris', len(F))

# --- 7. кости скручивания, каноническая поза, экспорт
add_twist_bones(); limit_weights(); canonical_pose()
RIG.name = 'rig'
for o_ in bpy.context.view_layer.objects: o_.select_set(o_ in (RIG, BODY))
bpy.context.view_layer.objects.active = RIG
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
    export_skins=True, export_animations=False, export_rest_position_armature=False, export_def_bones=False, export_all_influences=False, export_influence_nb=4,
    export_morph=False, export_tangents=False, export_materials='NONE', export_texcoords=False, export_attributes=True,
    export_vertex_color='NONE', export_extras=False)
quant, nv, nt = quantize_glb(GLB)
MJ = os.path.join(OUT, 'muscles.json'); meta = json.load(open(MJ)) if os.path.exists(MJ) else {}
meta.update(groups=GROUPS, muscles=ROWS, height=HEIGHT, sources='MakeHuman/MPFB (CC0), Z-Anatomy (CC BY-SA 4.0), BodyParts3D (CC BY 4.0)', license='CC BY-SA 4.0',
            attributes=dict(_MUS='x: row in muscles (0 core, 1 bones), y: tendon 0..255 (core: eye tint), z: openness 0..255, w: skin 0..255'))
meta.setdefault('lods', {})[LOD] = dict(file=os.path.basename(GLB), triangles=nt, vertices=nv, bytes=os.path.getsize(GLB), quant=quant)
json.dump(meta, open(MJ, 'w'), indent=None, separators=(',', ':'))
log('exported', GLB, '%.2f MB' % (os.path.getsize(GLB) / 1e6), 'tris', nt, 'verts', nv, 'rows', len(ROWS))
