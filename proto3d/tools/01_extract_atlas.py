"""Шаг 1. Достаёт из атласа Z-Anatomy (Startup.blend) нужное подмножество: мышцы, кости, участки кожи.
Левая половина + срединные объекты, мировые координаты запечены. Результат — atlas_subset.blend в BlenderWork.

  blender -b --factory-startup --disable-autoexec --python 01_extract_atlas.py -- <Startup.blend> <atlas_subset.blend>
"""
import bpy, sys, re
import numpy as np

SRC, DST = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False, use_scripts=False)

path = {}
def walk(c, p):
    for o in c.objects: path.setdefault(o.name, p + [c.name])
    for ch in c.children: walk(ch, p + [c.name])
walk(bpy.context.scene.collection, [])

SKIP_PARENTS = re.compile(r'Bursae|tendon sheaths|Tendon sheaths|Extra-ocular|Facial|Laryngeal|Pharyngeal|tongue|soft palate|Masticatory|Levator ani|Pelvic diaphragm|Perineal|'
                          r'Muscles of foot|Muscles of hand|Adductor hallucis|Flexor hallucis brevis|Epicranius|Digastric|Suprahyoid|Infrahyoid|Thoracic part|Endo-abdominal|Fasciae of head')
SKIP_NAMES = re.compile(r'bursa|sheath|retinaculum|septum|[Ff]ascia(?! lata)|aponeurosis|arch\b|ligament|Diaphragm|Platysma|Tendinous', re.I)
KEEP_FASCIA = re.compile(r'Iliotibial tract|Calcaneal tendon|Linea alba')

def kind_of(o):
    p = path.get(o.name) or []
    n = o.name
    if n.endswith('.r') or len(o.data.vertices) <= 20: return None
    if re.search(r'\.(j|g|i|s|t|[eo]\d?[lr])$', n): return None
    if any('4: Muscular system' in x for x in p):
        if KEEP_FASCIA.search(n): return 'muscle'
        if o.parent and SKIP_PARENTS.search(o.parent.name): return None
        if SKIP_NAMES.search(n): return None
        return 'muscle'
    if any('1: Skeletal system' in x for x in p): return 'bone'
    if any('9: Regions' in x for x in p): return 'skin'
    return None

picked = []
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    k = kind_of(o)
    if not k: continue
    me = o.data
    n = len(me.vertices); co = np.empty(n * 3, dtype=np.float32); me.vertices.foreach_get('co', co)
    M = np.array(o.matrix_world, dtype=np.float64)
    co = (co.reshape(n, 3).astype(np.float64) @ M[:3, :3].T + M[:3, 3])
    me.calc_loop_triangles(); nt = len(me.loop_triangles); tri = np.empty(nt * 3, dtype=np.int32); me.loop_triangles.foreach_get('vertices', tri)
    if nt == 0: continue
    picked.append((k, o.name, co, tri.reshape(nt, 3), np.linalg.det(M[:3, :3]) < 0))
print('PICKED', {k: sum(1 for p in picked if p[0] == k) for k in ('muscle', 'bone', 'skin')})

bpy.ops.wm.read_factory_settings(use_empty=True)
objs = set()
for k, name, co, tri, flip in picked:
    me = bpy.data.meshes.new(name)
    if flip: tri = tri[:, ::-1]
    me.from_pydata(co.tolist(), [], tri.tolist()); me.update()
    o = bpy.data.objects.new(name, me); o['kind'] = k; bpy.context.scene.collection.objects.link(o); objs.add(o)
bpy.ops.wm.save_as_mainfile(filepath=DST, compress=True)
print('SAVED', DST, len(objs))
