"""Шаг 2. Собирает реалистичное тело для proto3d: тело и риг MakeHuman (MPFB), мышцы из атласа Z-Anatomy.

  blender -b --factory-startup --python 02_build_body.py -- --work <BlenderWork> --out <proto3d/assets> [--res 2048] [--preview]

Что делает:
  1. MPFB: мужчина, ~184 см, риг game_engine с весами; вспомогательная геометрия удалена; сетка подразделена 1 раз.
  2. Ставит тело в позу атласа, подгоняет кожу атласа к коже тела (по сегментам + нежёсткая доводка) —
     получает соответствие «точка кожи тела → точка кожи атласа».
  3. Для каждого текселя и вершины пускает луч внутрь атласа: какая мышца под кожей и на какой глубине.
     Из этого: карта групп мышц (подсветка), рельеф (смещение вершин + карта нормалей), цвет (кожа, шорты).
  4. Добавляет кости скручивания, ставит каноническую позу (руки вниз, ноги прямо) и экспортирует GLB.
Результат: body.glb, muscles.png, body.json в --out; отладочные картинки в <work>/debug.
"""
import bpy, bmesh, sys, os, math, json, time, re, struct, zlib
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None, flag=False):
    if flag: return name in argv
    return argv[argv.index(name) + 1] if name in argv else default
WORK = arg('--work'); OUT = arg('--out'); RES = int(arg('--res', '2048')); PREVIEW = arg('--preview', flag=True)
STOP = arg('--stop', '')
DBG = os.path.join(WORK, 'debug'); os.makedirs(DBG, exist_ok=True); os.makedirs(OUT, exist_ok=True)
ATLAS = os.path.join(WORK, 'atlas_subset.blend')
HEIGHT = 1.84
MACROS = dict(gender=1.0, age=0.5, muscle=1.0, weight=0.5, height=0.6)
MPFB = 'bl_ext.user_default.mpfb'

GROUPS = ['pecs', 'deltFront', 'deltMid', 'deltRear', 'biceps', 'triceps', 'forearms', 'traps', 'lats', 'rhomboids',
          'erectors', 'abs', 'obliques', 'gluteMax', 'gluteMed', 'quads', 'hams', 'adductors', 'calves']
GID = {g: i + 1 for i, g in enumerate(GROUPS)}
RULES = [
    ('pecs', r'pectoralis major'),
    ('deltFront', r'Clavicular part of deltoid'), ('deltMid', r'Acromial part of deltoid'), ('deltRear', r'spinal part of deltoid'),
    ('biceps', r'biceps brachii|Brachialis'), ('triceps', r'triceps brachii|Anconeus'),
    ('forearms', r'Brachioradialis|carpi|Extensor digiti minimi|^Extensor digitorum\.|digitorum superficialis|digitorum profundus|Palmaris|[Pp]ronator|'
                 r'pollicis longus|Extensor pollicis brevis|Extensor indicis|Supinator'),
    ('traps', r'trapezius'), ('lats', r'Latissimus dorsi|Teres major'), ('rhomboids', r'Rhomboid'),
    ('erectors', r'Iliocostalis (lumborum|thoracis)|Longissimus thoracis|Spinalis thoracis|Multifidus lumborum'),
    ('abs', r'Rectus abdominis|Pyramidalis'), ('obliques', r'External abdominal oblique'),
    ('gluteMax', r'Gluteus maximus'), ('gluteMed', r'Gluteus medius'),
    ('quads', r'Rectus femoris|Vastus'), ('hams', r'biceps femoris|Semimembranosus|Semitendinosus'),
    ('adductors', r'Adductor (brevis|longus|magnus)|Adductor minimus|Gracilis|Pectineus'),
    ('calves', r'gastrocnemius|Soleus|Plantaris'),
]
SKIP_MUSCLE = re.compile(r'Fascia lata|Iliotibial tract|Platysma|Inguinal ligament')
SKIP_SKIN = re.compile(r'Hairs|Eyelashes|Urogenital|Nail plate|Perionyx|Anal region')
T0 = time.time()
LIB_ONLY = bool(globals().get('LIB_ONLY'))
def log(*a): print('[build %6.1fs]' % (time.time() - T0), *a, flush=True)

# ------------------------------------------------------------------ numpy helpers
def nrm(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rot_axis(axis, ang):
    """матрицы поворота (n,3,3) вокруг единичной оси на углы ang (n,)"""
    a = np.asarray(axis, float); ang = np.atleast_1d(ang); c, s = np.cos(ang), np.sin(ang); C = 1 - c; x, y, z = a
    return np.stack([np.stack([c + x * x * C, x * y * C - z * s, x * z * C + y * s], -1),
                     np.stack([y * x * C + z * s, c + y * y * C, y * z * C - x * s], -1),
                     np.stack([z * x * C - y * s, z * y * C + x * s, c + z * z * C], -1)], -2)
def shortest_arc(a, b):
    a = nrm(np.asarray(a, float)); b = nrm(np.asarray(b, float)); v = np.cross(a, b); s = np.linalg.norm(v); c = float(a @ b)
    if s < 1e-9: return np.eye(3)
    return rot_axis(v / s, math.atan2(s, c))[0]
def frame(u, e):
    u = nrm(np.asarray(u, float)); e = np.asarray(e, float); e = nrm(e - u * (e @ u)); return np.stack([e, u, np.cross(e, u)], 1)
def frame_rot(u0, e0, u1, e1): return frame(u1, e1) @ frame(u0, e0).T
MIR = np.diag([-1.0, 1.0, 1.0])
def vnormals(co, tri):
    fn = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]); n = np.zeros_like(co)
    for k in range(3): np.add.at(n, tri[:, k], fn)
    return nrm(n)
def edges_of(tri):
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e.sort(axis=1); return np.unique(e, axis=0)
class Lap:
    """сглаживание скалярных/векторных полей по рёбрам сетки"""
    def __init__(self, n, tri):
        self.n = n; e = edges_of(tri); self.a = np.concatenate([e[:, 0], e[:, 1]]); self.b = np.concatenate([e[:, 1], e[:, 0]])
        self.deg = np.bincount(self.a, minlength=n).astype(np.float64)
    def smooth(self, x, it, w=None):
        """it шагов усреднения с соседями; w — доверие к значениям (нулевые заполняются от соседей)"""
        x = np.array(x, np.float64)
        if w is not None:
            w = np.asarray(w, np.float64); num = self.smooth(x * (w[:, None] if x.ndim == 2 else w), it); den = np.maximum(self.smooth(w, it), 1e-12)
            return num / (den[:, None] if x.ndim == 2 else den)
        for _ in range(it):
            if x.ndim == 2: s = np.stack([np.bincount(self.a, weights=x[self.b, k], minlength=self.n) for k in range(x.shape[1])], 1); x = (x + s) / (1 + self.deg)[:, None]
            else: x = (x + np.bincount(self.a, weights=x[self.b], minlength=self.n)) / (1 + self.deg)
        return x
def write_png(path, rgb):
    """rgb: (h,w,3) uint8, строка 0 — верх"""
    h, w, _ = rgb.shape; raw = b''.join(b'\x00' + rgb[y].tobytes() for y in range(h))
    def ch(t, d): c = struct.pack('>I', len(d)) + t + d; return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 9)) + ch(b'IEND', b''))
def blur(img, sigma):
    r = max(1, int(sigma * 2.5 + 0.5)); k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum(); out = img.astype(np.float32)
    for ax in (0, 1):
        acc = np.zeros_like(out)
        for i, kv in enumerate(k): acc += kv * np.roll(out, i - r, axis=ax)
        out = acc
    return out
def dilate(vals, valid, it):
    """заполняет пустые тексели значениями соседей (it шагов). vals: (h,w) или (h,w,c)"""
    vals = vals.copy(); valid = valid.copy()
    for _ in range(it):
        acc = np.zeros(vals.shape, np.float64); cnt = np.zeros(valid.shape, np.float64)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            v = np.roll(valid, (dy, dx), (0, 1)); cnt += v
            acc += np.roll(vals, (dy, dx), (0, 1)) * (v if vals.ndim == 2 else v[..., None])
        new = (~valid) & (cnt > 0)
        vals[new] = (acc[new] / (cnt[new] if vals.ndim == 2 else cnt[new][:, None])).astype(vals.dtype)
        valid |= new
    return vals, valid
def dilate_label(lab, valid, it):
    lab = lab.copy(); valid = valid.copy()
    for _ in range(it):
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            v = np.roll(valid, (dy, dx), (0, 1)); new = (~valid) & v
            lab[new] = np.roll(lab, (dy, dx), (0, 1))[new]; valid |= new
    return lab

# ------------------------------------------------------------------ blender helpers
def activate(o):
    for x in bpy.context.view_layer.objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
def mesh_np(me):
    n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co)
    me.calc_loop_triangles(); m = len(me.loop_triangles); tri = np.empty(m * 3, np.int32); me.loop_triangles.foreach_get('vertices', tri)
    return co.reshape(n, 3).astype(np.float64), tri.reshape(m, 3)
def posed_np(obj):
    dg = bpy.context.evaluated_depsgraph_get(); ev = obj.evaluated_get(dg); me = ev.to_mesh()
    n = len(me.vertices); co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co)
    no = np.empty(n * 3, np.float32); me.vertex_normals.foreach_get('vector', no); ev.to_mesh_clear()
    return co.reshape(n, 3).astype(np.float64), no.reshape(n, 3).astype(np.float64)
def pose_deltas(rig, deltas):
    """deltas: имя кости → мировой поворот 3x3 относительно позы покоя (абсолютный)"""
    for pb in rig.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    order = sorted(rig.pose.bones, key=lambda b: len(b.bone.parent_recursive))
    for pb in order:
        if pb.name not in deltas: continue
        rest = pb.bone.matrix_local
        head = pb.parent.matrix @ (pb.parent.bone.matrix_local.inverted() @ rest.translation) if pb.parent else rest.translation
        M = (Matrix(deltas[pb.name].tolist()) @ rest.to_3x3()).to_4x4(); M.translation = head
        pb.matrix = M; bpy.context.view_layer.update()
def both_sides(d):
    out = {}
    for k, v in d.items():
        out[k] = v
        if k.endswith('_l'): out[k[:-2] + '_r'] = MIR @ v @ MIR
    return out

# ================================================================== 1. тело MakeHuman
def build_body(levels=1):
    bpy.ops.preferences.addon_enable(module=MPFB)
    hs = __import__(MPFB + '.services.humanservice', fromlist=['HumanService']).HumanService
    ts = __import__(MPFB + '.services.targetservice', fromlist=['TargetService']).TargetService
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    md = ts.get_default_macro_info_dict(); md.update(MACROS)
    body = hs.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=md)
    rig = hs.add_builtin_rig(body, 'game_engine', import_weights=True)
    activate(body); bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    me = body.data
    def in_group(n):
        gi = body.vertex_groups[n].index; return np.array([any(g.group == gi for g in v.groups) for v in me.vertices])
    co, _ = mesh_np(me); eyes = []
    for s in ('l', 'r'):
        p = co[in_group('helper-%s-eye' % s)]; eyes.append((p.mean(0), float((p.max(0) - p.min(0)).max() / 2)))
    keep = in_group('body')
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep[v.index]], context='VERTS'); bm.to_mesh(me); bm.free()
    bones = {b.name for b in rig.data.bones}
    for g in list(body.vertex_groups):
        if g.name not in bones: body.vertex_groups.remove(g)
    for p in me.polygons: p.use_smooth = True
    if levels:
        sd = body.modifiers.new('sd', 'SUBSURF'); sd.levels = levels
        activate(body); bpy.ops.object.modifier_move_to_index(modifier='sd', index=0); bpy.ops.object.modifier_apply(modifier='sd')
    co, _ = mesh_np(body.data); s = HEIGHT / co[:, 2].max()
    rig.scale = (s, s, s); bpy.context.view_layer.update()
    for o in (rig, body): o.select_set(True)
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    eyes = [(c * s, r * s) for c, r in eyes]
    co, tri = mesh_np(body.data)
    log('body: verts', len(co), 'tris', len(tri), 'height', co[:, 2].max().round(4), 'scale', round(s, 4))
    return body, rig, eyes

def weights_np(body, rig):
    names = [g.name for g in body.vertex_groups]; n = len(body.data.vertices); W = np.zeros((n, len(names)), np.float32)
    for v in body.data.vertices:
        for g in v.groups: W[v.index, g.group] = g.weight
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9); return names, W

# ================================================================== 2. атлас
def load_atlas():
    with bpy.data.libraries.load(ATLAS) as (src, dst): dst.objects = list(src.objects)
    A = {'muscle': {}, 'bone': {}, 'skin': {}}
    for o in dst.objects:
        k = o['kind']
        if k not in A: continue   # вид extra нужен только 04_build_muscles.py
        co, tri = mesh_np(o.data)
        if k == 'muscle' and SKIP_MUSCLE.search(o.name): continue
        if k == 'skin' and SKIP_SKIN.search(o.name): continue
        A[k][o.name] = (co, tri)
        if o.name.endswith('.l'): A[k][o.name[:-2] + '.r'] = (co * [-1, 1, 1], tri[:, ::-1].copy())
    for o in dst.objects: bpy.data.objects.remove(o)
    log('atlas:', {k: len(v) for k, v in A.items()})
    return A

def atlas_joints(A):
    """центры суставов левой стороны атласа по костям"""
    B = A['bone']; J = {}
    hu = B['Humerus.l'][0]; top = hu[hu[:, 2] > hu[:, 2].max() - 0.04].mean(0); bot = hu[hu[:, 2] < hu[:, 2].min() + 0.025].mean(0)
    a = nrm(bot - top); s = (hu - top) @ a; J['shoulder'] = hu[s < s.min() + 0.045].mean(0); J['elbow'] = hu[s > s.max() - 0.02].mean(0)
    d = hu[s > s.max() - 0.03]; d = d - d.mean(0); d -= np.outer(d @ a, a); w, v = np.linalg.eigh(d.T @ d); e = v[:, -1]; J['elbow_axis'] = e * (-1 if e[0] > 0 else 1)
    ru = np.concatenate([B['Radius.l'][0], B['Ulna.l'][0]]); af = nrm(ru[ru[:, 2] < ru[:, 2].min() + 0.02].mean(0) - J['elbow']); s = (ru - J['elbow']) @ af
    J['wrist'] = ru[s > s.max() - 0.015].mean(0)
    fe = B['Femur.l'][0]; J['hip'] = fe[(fe[:, 2] > fe[:, 2].max() - 0.06) & (fe[:, 0] < fe[:, 0].min() + 0.05)].mean(0)
    J['knee'] = fe[fe[:, 2] < fe[:, 2].min() + 0.03].mean(0); J['ankle'] = B['Talus.l'][0].mean(0)
    mc = B['Third metacarpal bone.l'][0]; J['mcp'] = mc[mc[:, 2] < mc[:, 2].min() + 0.01].mean(0)
    palm = A['skin']['Palm.l']; fn = np.cross(palm[0][palm[1][:, 1]] - palm[0][palm[1][:, 0]], palm[0][palm[1][:, 2]] - palm[0][palm[1][:, 0]]).sum(0)
    J['palm_n'] = nrm(fn) * (-1 if fn[1] > 0 else 1)  # в анатомической позиции ладонь смотрит вперёд (−Y)
    return J

def body_joints(rig):
    h = lambda n: np.array(rig.data.bones[n].head_local); J = dict(shoulder=h('upperarm_l'), elbow=h('lowerarm_l'), wrist=h('hand_l'), hip=h('thigh_l'), knee=h('calf_l'), ankle=h('foot_l'))
    J['mcp'] = h('middle_01_l'); J['elbow_axis'] = nrm(np.cross(J['elbow'] - J['shoulder'], J['wrist'] - J['elbow']))
    n = nrm(np.cross(h('index_01_l') - J['wrist'], h('pinky_01_l') - J['wrist'])); J['palm_n'] = n * (-1 if n[2] > 0 else 1)  # в позе покоя ладонь вниз
    return J

def pose_to_atlas(rig, JA, JB):
    """поворачивает руки и ноги тела по направлениям костей атласа; возвращает суставы тела в этой позе"""
    d = {}
    d['upperarm_l'] = frame_rot(JB['elbow'] - JB['shoulder'], JB['elbow_axis'], JA['elbow'] - JA['shoulder'], JA['elbow_axis'])
    d['lowerarm_l'] = frame_rot(JB['wrist'] - JB['elbow'], JB['elbow_axis'], JA['wrist'] - JA['elbow'], JA['elbow_axis'])
    d['thigh_l'] = shortest_arc(JB['knee'] - JB['hip'], JA['knee'] - JA['hip'])
    d['calf_l'] = shortest_arc(JB['ankle'] - JB['knee'], JA['ankle'] - JA['knee'])
    d['foot_l'] = np.eye(3)
    pose_deltas(rig, both_sides(d))
    h = lambda n: np.array(rig.pose.bones[n].head)
    P = dict(shoulder=h('upperarm_l'), elbow=h('lowerarm_l'), wrist=h('hand_l'), hip=h('thigh_l'), knee=h('calf_l'), ankle=h('foot_l'), mcp=h('middle_01_l'))
    P['palm_n'] = d['lowerarm_l'] @ JB['palm_n']
    return P

ARM_RE = re.compile(r'region of arm|elbow|forearm|wrist|[Hh]and|Palm|Cubital|bicipital')
LEG_RE = re.compile(r'thigh|knee|region of leg|ankle|[Ff]oot|Heel|Sole|malleol|Popliteal|Femoral triangle|Hallucial|Metatarsal')

def atlas_skin(A):
    """сваренная кожа атласа + класс вершины (0 туловище, 1 рука, 2 нога; 3 — общая граница)"""
    cos, tris, cls = [], [], []; off = 0
    for name, (co, tri) in A['skin'].items():
        c = 1 if ARM_RE.search(name) else 2 if LEG_RE.search(name) else 0
        cos.append(co); tris.append(tri + off); cls.append(np.full(len(co), c)); off += len(co)
    co = np.concatenate(cos); tri = np.concatenate(tris); cls = np.concatenate(cls)
    key = np.round(co / 2e-4).astype(np.int64); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    co = co[first]; tri = inv[tri]; tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    cmin = np.full(len(co), 9); cmax = np.full(len(co), -1); np.minimum.at(cmin, inv, cls); np.maximum.at(cmax, inv, cls)
    no = vnormals(co, tri)
    log('atlas skin: verts', len(co), 'tris', len(tri))
    return co, tri, no, cmin, cmax

def align_skin(S, JA, JP, body_co, body_no, W, names):
    """грубая посегментная подгонка кожи атласа к телу в позе атласа, затем нежёсткая доводка. Возвращает новые координаты вершин кожи атласа."""
    co, tri, no, cmin, cmax = S; side = np.where(co[:, 0] >= 0, 1.0, -1.0); SM = np.stack([side, np.ones_like(side), np.ones_like(side)], 1); P = co * SM  # всё считаем в «левой» половине
    Bc = body_co
    # --- туловище: растяжение по высоте и ширине
    zA0, zA1, zB0, zB1 = JA['hip'][2], JA['shoulder'][2], JP['hip'][2], JP['shoulder'][2]; sz = (zB1 - zB0) / (zA1 - zA0)
    arms_b = sum(W[:, i] for i, n in enumerate(names) if re.match('upperarm|lowerarm|hand|thumb|index|middle|ring|pinky', n)) > 0.05
    def halfw(c, z, m): k = m & (np.abs(c[:, 2] - z) < 0.015); return np.abs(c[k, 0]).max()
    kh = halfw(Bc, zB0, ~arms_b) / halfw(co, zA0, cmax != 1); ks = halfw(Bc, zB1 - 0.17, ~arms_b) / halfw(co, zA1 - 0.17 * (zA1 - zA0) / (zB1 - zB0), cmax != 1)
    yA = (JA['hip'][1] + JA['shoulder'][1]) / 2; yB = (JP['hip'][1] + JP['shoulder'][1]) / 2
    def depth(c, z0, z1): m = (np.abs(c[:, 0]) < 0.12) & (c[:, 2] > z0) & (c[:, 2] < z1); return c[m, 1].max() - c[m, 1].min()
    ky = depth(Bc, zB0 + 0.1, zB1 - 0.05) / depth(co, zA0 + 0.1 / sz, zA1 - 0.05 / sz)
    t = np.clip((P[:, 2] - zA0) / (zA1 - zA0), 0, 1); kx = kh + (ks - kh) * t
    trunk = np.stack([P[:, 0] * kx, yB + (P[:, 1] - yA) * ky, zB0 + (P[:, 2] - zA0) * sz], 1)
    log('trunk scale: z %.3f x %.3f..%.3f y %.3f' % (sz, kh, ks, ky))
    # --- радиусы сегментов
    def radius(c, a, b, mask=None):
        ax = nrm(b - a); L = np.linalg.norm(b - a); s = (c - a) @ ax; r = np.linalg.norm((c - a) - np.outer(s, ax), axis=1)
        m = (s > 0.3 * L) & (s < 0.7 * L) & (r < 0.14)
        if mask is not None: m &= mask
        return r[m].mean()
    def bw(*bn): return sum(W[:, names.index(b)] for b in bn) > 0.5
    seg = {}
    for nm, a, b, bone, cl in (('upper', 'shoulder', 'elbow', 'upperarm_l', 1), ('fore', 'elbow', 'wrist', 'lowerarm_l', 1), ('thigh', 'hip', 'knee', 'thigh_l', 2), ('shin', 'knee', 'ankle', 'calf_l', 2)):
        rA = radius(P, JA[a], JA[b], cmin == cl); rB = radius(Bc, JP[a], JP[b], bw(bone))
        seg[nm] = dict(a0=JA[a], ax=nrm(JA[b] - JA[a]), L=np.linalg.norm(JA[b] - JA[a]), b0=JP[a], bx=nrm(JP[b] - JP[a]), Lb=np.linalg.norm(JP[b] - JP[a]), rho=rB / rA)
        log('segment %-5s len %.3f→%.3f radius %.3f→%.3f' % (nm, seg[nm]['L'], seg[nm]['Lb'], rA, rB))
    # скручивание предплечья: ладонь атласа → ладонь тела
    af = seg['fore']['ax']; pa = JA['palm_n'] - af * (JA['palm_n'] @ af); pb = JP['palm_n'] - af * (JP['palm_n'] @ af)
    theta = math.atan2(np.cross(pa, pb) @ af, pa @ pb); log('forearm twist atlas→body: %.1f deg' % math.degrees(theta))
    def seg_map(s, twist=0.0):
        q = P - s['a0']; t = q @ s['ax']; r = q - np.outer(t, s['ax'])
        if twist: r = np.einsum('nij,nj->ni', rot_axis(s['ax'], twist * np.clip(t / s['L'], 0, 1)), r)
        return s['b0'] + np.outer(t * s['Lb'] / s['L'], s['bx']) + r * s['rho'], t
    X = trunk.copy()
    up, tu = seg_map(seg['upper']); fo, tf = seg_map(seg['fore'], theta)
    kh_ = np.linalg.norm(JP['mcp'] - JP['wrist']) / np.linalg.norm(JA['mcp'] - JA['wrist'])
    hand = JP['wrist'] + np.einsum('ij,nj->ni', rot_axis(af, theta)[0], P - JA['wrist']) * kh_
    arm = (cmax == 1) | ((cmin == 0) & (cmax == 1))
    w_u = sstep(-0.02, 0.07, tu); w_f = sstep(-0.03, 0.03, tu - seg['upper']['L']); w_h = sstep(-0.02, 0.02, tf - seg['fore']['L'])
    a_ = trunk * (1 - w_u)[:, None] + up * w_u[:, None]; a_ = a_ * (1 - w_f)[:, None] + fo * w_f[:, None]; a_ = a_ * (1 - w_h)[:, None] + hand * w_h[:, None]
    m = cmax == 1; mix = np.where(cmin == 1, 1.0, 0.5)[:, None]; X[m] = (trunk * (1 - mix) + a_ * mix)[m]
    th, tt = seg_map(seg['thigh']); sh, ts_ = seg_map(seg['shin']); ks_ = seg['shin']['rho']
    foot = JP['ankle'] + (P - JA['ankle']) * [ks_, ks_ * 1.02, JP['ankle'][2] / JA['ankle'][2]]
    w_t = sstep(0.0, 0.10, tt); w_s = sstep(-0.03, 0.03, tt - seg['thigh']['L']); w_ft = sstep(-0.03, 0.02, ts_ - seg['shin']['L'])
    l_ = trunk * (1 - w_t)[:, None] + th * w_t[:, None]; l_ = l_ * (1 - w_s)[:, None] + sh * w_s[:, None]; l_ = l_ * (1 - w_ft)[:, None] + foot * w_ft[:, None]
    m = cmax == 2; mix = np.where(cmin == 2, 1.0, 0.5)[:, None]; X[m] = (trunk * (1 - mix) + l_ * mix)[m]
    X = X * SM
    # --- нежёсткая доводка: тянем к ближайшей точке тела, поле смещений сильно сглажено
    _, btri = mesh_np(BODY.data); bvh = BVHTree.FromPolygons([Vector(p) for p in Bc], [tuple(t) for t in btri]); lap = Lap(len(X), tri)
    def residual(X):
        Xn = vnormals(X, tri); d = np.zeros_like(X); w = np.zeros(len(X)); dist = np.zeros(len(X))
        for i in range(len(X)):
            loc, n, _, ds = bvh.find_nearest(Vector(X[i]))
            if loc is None: continue
            dist[i] = ds
            if n.x * Xn[i, 0] + n.y * Xn[i, 1] + n.z * Xn[i, 2] > 0.2: d[i] = (loc.x - X[i, 0], loc.y - X[i, 1], loc.z - X[i, 2]); w[i] = 1
        return d, w, dist
    for it, sm_it in enumerate((120, 80, 50, 30, 20, 12, 8, 5)):
        d, w, dist = residual(X); log('  refine %d: mean dist %.2f mm, p95 %.2f mm' % (it, dist.mean() * 1000, np.percentile(dist, 95) * 1000))
        X = X + lap.smooth(d, sm_it, w + 1e-4) * 0.8
    d, w, dist = residual(X); log('  refine end: mean dist %.2f mm, p95 %.2f mm' % (dist.mean() * 1000, np.percentile(dist, 95) * 1000))
    return X

# ================================================================== 3. лучи в атлас
def build_bvhs(A):
    cos, tris, gid, off = [], [], [], 0
    def gof(name):
        for g, rx in RULES:
            if re.search(rx, name): return GID[g]
        return 0
    deep = {'rhomboids': [], 'erectors': [], 'abs': []}
    for kind in ('muscle', 'bone'):
        for name, (co, tri) in A[kind].items():
            g = gof(name) if kind == 'muscle' else 0
            cos.append(co); tris.append(tri + off); gid.append(np.full(len(tri), g, np.uint8)); off += len(co)
            for k in deep:
                if g == GID[k]: deep[k].append((co, tri))
    co = np.concatenate(cos); tri = np.concatenate(tris); gid = np.concatenate(gid)
    log('atlas union: tris', len(tri)); t = time.time()
    union = BVHTree.FromPolygons(co.tolist(), tri.tolist()); log('  bvh built in %.1fs' % (time.time() - t))
    dbv = {}
    for k, parts in deep.items():
        c = np.concatenate([p[0] for p in parts]); o = np.cumsum([0] + [len(p[0]) for p in parts[:-1]]); t_ = np.concatenate([p[1] + oo for p, oo in zip(parts, o)])
        dbv[k] = BVHTree.FromPolygons(c.tolist(), t_.tolist())
    return union, gid, dbv

class Sampler:
    """точка кожи тела (в позе атласа) → что под кожей атласа"""
    def __init__(self, S, X, A):
        self.co, self.tri, self.no = S[0], S[1], S[2]; self.X = X
        self.skin = BVHTree.FromPolygons(X.tolist(), self.tri.tolist()); self.union, self.gid, self.deep = build_bvhs(A)
        # ориентация нормалей кожи атласа: наружу
        m = (np.abs(self.co[:, 0]) < 0.1) & (self.co[:, 2] > 1.0) & (self.co[:, 2] < 1.3)
        if (self.no[m, :2] * (self.co[m, :2] - self.co[m, :2].mean(0))).sum() < 0: self.no = -self.no; log('atlas skin normals flipped')
    def sample(self, P):
        n = len(P); D = np.full(n, 0.03, np.float32); G = np.zeros(n, np.uint8); XR = np.zeros((n, 3), np.float32) + 9; miss = 0
        co, tri, no, X = self.co, self.tri, self.no, self.X; fn = self.skin.find_nearest; ray = self.union.ray_cast; dr = [self.deep[k].ray_cast for k in ('rhomboids', 'erectors', 'abs')]
        OUTSET, MAXD = 0.004, 0.045
        for i in range(n):
            loc, _, idx, _ = fn(Vector(P[i]))
            if loc is None: miss += 1; continue
            a, b, c = tri[idx]; A_, B_, C_ = X[a], X[b], X[c]; v0, v1, v2 = B_ - A_, C_ - A_, np.array(loc) - A_
            d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; den = d00 * d11 - d01 * d01
            if den < 1e-18: wb = wc = 1 / 3
            else: wb = (d11 * d20 - d01 * d21) / den; wc = (d00 * d21 - d01 * d20) / den
            wa = 1 - wb - wc; q = wa * co[a] + wb * co[b] + wc * co[c]; nq = wa * no[a] + wb * no[b] + wc * no[c]; nl = math.sqrt(nq @ nq)
            if nl < 1e-9: continue
            nq = nq / nl; o = Vector(q + nq * OUTSET); dv = Vector(-nq)
            hit, _, fi, dist = ray(o, dv, MAXD)
            if hit is not None: D[i] = dist - OUTSET; G[i] = self.gid[fi]
            for k in range(3):
                h2, _, _, d2 = dr[k](o, dv, 0.06)
                if h2 is not None: XR[i, k] = d2 - OUTSET
        if miss: log('sample: no nearest for', miss)
        return D, G, XR

def classify(D, G, XR):
    """правила слоёв: пресс виден сквозь апоневроз косой; поясничный апоневроз — не широчайшая; ромбовидные и разгибатели — «рентген»"""
    G = G.copy(); rh, er, ab = XR[:, 0], XR[:, 1], XR[:, 2]
    G[(ab < 0.03) & ((G == GID['obliques']) | (G == 0) | (G == GID['abs']))] = GID['abs']
    G[(G == GID['lats']) & (er < 0.04)] = 0
    return G, (rh < 0.045) | (G == GID['rhomboids']), (er < 0.05) | (G == GID['erectors'])

def rasterize(uv, R):
    """uv: (m,3,2) → индекс треугольника и барицентрические координаты для каждого текселя (строка 0 — v=0)"""
    tid = -np.ones((R, R), np.int32); bary = np.zeros((R, R, 3), np.float32); P = uv * R - 0.5; eps = 1e-4
    for i in range(len(P)):
        (x0, y0), (x1, y1), (x2, y2) = P[i]; den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(den) < 1e-12: continue
        xa, xb = max(0, int(math.floor(min(x0, x1, x2)))), min(R - 1, int(math.ceil(max(x0, x1, x2))))
        ya, yb = max(0, int(math.floor(min(y0, y1, y2)))), min(R - 1, int(math.ceil(max(y0, y1, y2))))
        if xb < xa or yb < ya: continue
        gx, gy = np.meshgrid(np.arange(xa, xb + 1), np.arange(ya, yb + 1))
        w0 = ((y1 - y2) * (gx - x2) + (x2 - x1) * (gy - y2)) / den; w1 = ((y2 - y0) * (gx - x2) + (x0 - x2) * (gy - y2)) / den; w2 = 1 - w0 - w1
        m = (w0 >= -eps) & (w1 >= -eps) & (w2 >= -eps)
        if not m.any(): continue
        yy, xx = gy[m], gx[m]; tid[yy, xx] = i; bary[yy, xx, 0] = w0[m]; bary[yy, xx, 1] = w1[m]; bary[yy, xx, 2] = w2[m]
    return tid, bary

# ================================================================== сборка (04_build_muscles.py берёт из этого файла только функции выше)
if LIB_ONLY: raise StopIteration
BODY, RIG, EYES = build_body()
if STOP == 'body': sys.exit()
ATL = load_atlas(); JA = atlas_joints(ATL); JB = body_joints(RIG); JP = pose_to_atlas(RIG, JA, JB)
names, W = weights_np(BODY, RIG)
rest_co, TRI = mesh_np(BODY.data); rest_no = vnormals(rest_co, TRI)
pco, pno = posed_np(BODY)
SK = atlas_skin(ATL)
X = align_skin(SK, JA, JP, pco, pno, W, names)
np.savez(os.path.join(DBG, 'align.npz'), X=X, tri=SK[1], pco=pco, TRI=TRI)
if STOP == 'align': sys.exit()
smp = Sampler(SK, X, ATL)

# --- вершины
t = time.time(); Dv, Gv, XRv = smp.sample(pco); log('vertex samples: %.1fs' % (time.time() - t))
lapB = Lap(len(rest_co), TRI)
def bsum(*pats): return sum(W[:, i] for i, n in enumerate(names) if any(re.match(p, n) for p in pats))
fade = 1 - np.clip(bsum('head', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky', 'foot', 'ball') + 0.8 * bsum('neck'), 0, 1)
fade = lapB.smooth(fade, 6)
# шорты: от линии пояса до середины бедра (низ — поперёк бедра, ноги в позе покоя расставлены)
EDGE = 0.0025; HIPZ = JB['hip'][2]; Z_TOP = HIPZ + 0.085; HEM = 0.20
def shorts_of(rc, lower):
    ta = nrm(JB['knee'] - JB['hip']); sgn = np.where(rc[:, 0] >= 0, 1.0, -1.0); along = (rc * np.stack([sgn, np.ones_like(sgn), np.ones_like(sgn)], 1) - JB['hip']) @ ta
    sh = sstep(-EDGE, EDGE, Z_TOP - rc[:, 2]) * sstep(-EDGE, EDGE, HEM - along) * (lower > 0.5)
    return sh, sh * sstep(-EDGE, EDGE, rc[:, 2] - (Z_TOP - 0.028))
LOWER = bsum('pelvis', 'spine_01', 'spine_02', 'thigh', 'calf').astype(np.float64)
sh_v, _ = shorts_of(rest_co, LOWER); damp = fade * (1 - 0.7 * lapB.smooth(sh_v, 2))
Dv_s = lapB.smooth(Dv, 1); LPv = lapB.smooth(Dv_s, 14)
GAIN, CLAMP, BULGE = float(arg('--gain', '0.6')), 0.006, float(arg('--bulge', '0.0025'))
def relief(d, lp): hf = d - lp; return -GAIN * CLAMP * np.tanh(hf / CLAMP)
inm = lapB.smooth((classify(Dv, Gv, XRv)[0] > 0).astype(np.float64), 4)  # «мышца под кожей» — лёгкая добавка объёма
SOFT = 0.4 + 0.6 * inm  # вне мышц (кости, сухожилия) рельеф приглушён
Hv = (relief(Dv_s, LPv) * SOFT + BULGE * inm) * damp

# --- тексели
me = BODY.data; uvl = me.uv_layers[0].data; luv = np.empty(len(uvl) * 2, np.float32); uvl.foreach_get('uv', luv); luv = luv.reshape(-1, 2)
ltri = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', ltri); ltri = ltri.reshape(-1, 3)
t = time.time(); tid, bary = rasterize(luv[ltri].astype(np.float64), RES); cov = tid >= 0; log('raster %d: %.1fs, coverage %.3f' % (RES, time.time() - t, cov.mean()))
ty, tx = np.nonzero(cov); tv = TRI[tid[ty, tx]]; bw_ = bary[ty, tx].astype(np.float64)
interp = lambda a: (a[tv[:, 0]].T * bw_[:, 0] + a[tv[:, 1]].T * bw_[:, 1] + a[tv[:, 2]].T * bw_[:, 2]).T
t = time.time(); Dt, Gt, XRt = smp.sample(interp(pco)); log('texel samples (%d): %.1fs' % (len(ty), time.time() - t))
Gt, RHt, ERt = classify(Dt, Gt, XRt)
fade_t = interp(fade); off = fade_t < 0.5; Gt[off] = 0; RHt[off] = False; ERt[off] = False
np.savez_compressed(os.path.join(DBG, 'bake_%d.npz' % RES), ty=ty, tx=tx, Dt=Dt, Gt=Gt, RHt=RHt, ERt=ERt, Dv=Dv, Gv=Gv)

PAD = max(4, RES // 128)
def to_img(vals, fill=0.0):
    im = np.full((RES, RES) + vals.shape[1:], fill, np.float32); im[ty, tx] = vals; return im
# маска групп: мягкий край внутри текстурного пространства
lab = dilate_label(to_img(Gt.astype(np.float32)).astype(np.uint8), cov, PAD)
sig = RES / 1024 * 2.0; half = RES // 2
def down(a): return a.reshape(half, 2, half, 2).mean((1, 3)) if RES > 1024 else a
covs = np.stack([np.zeros((half if RES > 1024 else RES,) * 2, np.float32)] + [down(blur((lab == GID[g]).astype(np.float32), sig)) for g in GROUPS])
best = covs.argmax(0); cv = np.take_along_axis(covs, best[None], 0)[0]; cv = sstep(0.12, 0.8, cv)
def deep_cov(b):
    im, _ = dilate(to_img(b.astype(np.float32)), cov, PAD); return sstep(0.12, 0.8, down(blur(im, sig)))
crh, cer = deep_cov(RHt), deep_cov(ERt)
mask = np.stack([best.astype(np.uint8), np.round(cv * 255).astype(np.uint8), (np.round(crh * 15).astype(np.uint8) << 4) | np.round(cer * 15).astype(np.uint8)], -1)
write_png(os.path.join(OUT, 'muscles.png'), mask[::-1])
log('mask written', mask.shape)

# рельеф в текселях: остаток относительно смещения вершин → карта нормалей (в касательном базисе three.js без атрибута tangent)
LPt = interp(LPv); Ht = (relief(Dt.astype(np.float64), LPt) * interp(SOFT) + BULGE * interp(inm)) * interp(damp); res_t = Ht - interp(Hv)
himg, _ = dilate(to_img(res_t.astype(np.float32)), cov, PAD); himg = blur(himg, RES / 1024 * 0.9)
full, _ = dilate(to_img(Ht.astype(np.float32)), cov, PAD); full = blur(full, RES / 1024 * 0.9)
dco = rest_co + rest_no * Hv[:, None]  # вершины со смещением (поза покоя)
p0, p1, p2 = dco[TRI[:, 0]], dco[TRI[:, 1]], dco[TRI[:, 2]]; u = luv[ltri].astype(np.float64)
e1, e2 = p1 - p0, p2 - p0; du1, dv1 = (u[:, 1] - u[:, 0]).T; du2, dv2 = (u[:, 2] - u[:, 0]).T; det = du1 * dv2 - du2 * dv1; det[np.abs(det) < 1e-14] = 1e-14
Pu = (e1 * dv2[:, None] - e2 * dv1[:, None]) / det[:, None]; Pv = (e2 * du1[:, None] - e1 * du2[:, None]) / det[:, None]
E, F_, G_ = (Pu * Pu).sum(1), (Pu * Pv).sum(1), (Pv * Pv).sum(1); dg = np.maximum(E * G_ - F_ * F_, 1e-20)
Mmax = np.sqrt(np.maximum(G_ / dg, E / dg))  # max(|∇u|, |∇v|), 1/м на единицу uv
Mimg, _ = dilate(to_img(Mmax[tid[ty, tx]].astype(np.float32)), cov, PAD)
gu = (np.roll(himg, -1, 1) - np.roll(himg, 1, 1)) * RES / 2; gv = (np.roll(himg, -1, 0) - np.roll(himg, 1, 0)) * RES / 2
NSTR = float(arg('--nstr', '1.0'))
nx, ny = -gu * Mimg * NSTR, -gv * Mimg * NSTR; ln = np.sqrt(nx * nx + ny * ny + 1); nmap = np.stack([nx / ln, ny / ln, 1 / ln], -1)
nmap8 = np.clip(np.round((nmap * 0.5 + 0.5) * 255), 0, 255).astype(np.uint8)
write_png(os.path.join(DBG, 'normal.png'), nmap8[::-1])

# цвет: кожа, шорты, лёгкое затемнение борозд
SKIN = np.array([0.84, 0.72, 0.64]); SHORTS = np.array([0.20, 0.22, 0.27]); BAND = np.array([0.30, 0.33, 0.39]); WHITE = np.array([1.0, 1.0, 1.0])
def srgb8(lin_or_srgb): return np.clip(np.round(lin_or_srgb * 255), 0, 255).astype(np.uint8)
sh, band = shorts_of(interp(rest_co), interp(LOWER))
groove = np.clip(-(Ht - BULGE * interp(inm * damp)) / 0.003, 0, 1) * 0.22
col = SKIN[None] * (1 - groove[:, None]); col = col * (1 - sh[:, None]) + (SHORTS[None] * (1 - 0.6 * groove[:, None])) * sh[:, None]; col = col * (1 - band[:, None]) + BAND[None] * band[:, None]
cimg, _ = dilate(to_img(col.astype(np.float32), 0.0), cov, PAD)
cimg[~_] = SKIN
# резерв под глаза: белый квадрат в свободном углу
free = ~_; blk = RES // 64; EYE_UV = None
for by in range(0, RES - blk, blk):
    for bx in range(0, RES - blk, blk):
        if free[by:by + blk, bx:bx + blk].all(): EYE_UV = ((bx + blk / 2) / RES, (by + blk / 2) / RES); cimg[by:by + blk, bx:bx + blk] = WHITE; break
    if EYE_UV: break
write_png(os.path.join(DBG, 'color.png'), srgb8(cimg)[::-1])
# отладочная карта групп
PAL = np.array([[0.75, 0.75, 0.75]] + [[(i * 0.381966) % 1, 0.55 + 0.4 * ((i * 7) % 3) / 2, 0.9 - 0.35 * ((i * 5) % 4) / 3] for i in range(len(GROUPS))])
import colorsys
PALRGB = np.array([PAL[0]] + [colorsys.hsv_to_rgb(*p) for p in PAL[1:]])
ids_img = PALRGB[best] * (0.35 + 0.65 * cv[..., None]) + (1 - (0.35 + 0.65 * cv[..., None])) * 0.75
ids_img = ids_img * (1 - 0.5 * crh[..., None]) + np.array([1, 1, 0]) * 0.5 * crh[..., None]; ids_img = ids_img * (1 - 0.5 * cer[..., None]) + np.array([0, 1, 1]) * 0.5 * cer[..., None]
write_png(os.path.join(DBG, 'ids.png'), srgb8(ids_img)[::-1])
log('textures done; relief mm: verts p1 %.2f p99 %.2f' % (np.percentile(Hv, 1) * 1000, np.percentile(Hv, 99) * 1000))

# --- применяем смещение в позе покоя
pose_deltas(RIG, {})
BODY.data.vertices.foreach_set('co', dco.astype(np.float32).ravel()); BODY.data.update()

META = dict(groups=GROUPS, mask=dict(file='muscles.png', r='id of superficial group (0 none, 1..n in groups order)', g='coverage 0..255', b='high nibble: rhomboids coverage 0..15, low nibble: erectors coverage 0..15'))
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '03_rig_export.py'), encoding='utf-8').read())
