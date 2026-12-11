"""Шаг 3 (выполняется из 02_build_body.py): материал, глаза, кости скручивания, каноническая поза, экспорт GLB."""
def _img(path, data=False):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return im
def make_material(color_png, normal_png, name='body'):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.62; b.inputs['Metallic'].default_value = 0.0
    tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = _img(color_png); nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
    if normal_png:
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = _img(normal_png, True); nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m
def render_strip(path, angles=(0, 180, 90), height=1.95, width=1.1, zc=0.95, res_h=1000, samples=16, center=(0, 0)):
    import math
    from mathutils import Euler
    sc = bpy.context.scene; cd = bpy.data.cameras.new('pv'); cd.type = 'ORTHO'; cam = bpy.data.objects.new('pv', cd); sc.collection.objects.link(cam); sc.camera = cam
    piv = bpy.data.objects.new('pv_piv', None); sc.collection.objects.link(piv); piv.location = (center[0], center[1], zc); cam.parent = piv; cam.location = (0, -10, 0); cam.rotation_euler = Euler((math.radians(90), 0, 0))
    tmp = [cam, piv]
    for loc, en in (((-4, -4, 5), 2.4), ((5, -2, 1), 0.5), ((0, 5, 3), 0.4)):
        ld = bpy.data.lights.new('pv', 'SUN'); ld.energy = en; ld.angle = 0.15; l = bpy.data.objects.new('pv', ld); l.location = loc; l.parent = piv
        l.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(l); tmp.append(l)
    if sc.world is None: sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True; bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.5, 0.5, 0.5, 1); bg.inputs[1].default_value = 0.18
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.render.resolution_y = res_h; sc.render.resolution_x = int(res_h * width / height); sc.render.resolution_percentage = 100; cd.ortho_scale = max(height, width)
    sc.render.image_settings.file_format = 'PNG'; sc.view_settings.view_transform = 'Standard'; tiles = []
    for i, a in enumerate(angles):
        piv.rotation_euler = Euler((0, 0, math.radians(a))); sc.render.filepath = path + '.t%d.png' % i; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(sc.render.filepath); w, h = im.size; tiles.append(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)); bpy.data.images.remove(im); os.remove(sc.render.filepath)
    px = np.concatenate(tiles, 1); h, w = px.shape[:2]; out = bpy.data.images.new('pv_out', w, h); out.pixels.foreach_set(px.ravel()); out.filepath_raw = path; out.file_format = 'PNG'; out.save(); bpy.data.images.remove(out)
    for o in tmp: bpy.data.objects.remove(o)


# ------------------------------------------------------------------ глаза: две простые сферы (своя геометрия), цвет — по вершинам
def add_eyes():
    me = BODY.data
    ca = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); ca.data.foreach_set('color', np.ones(len(ca.data) * 4, np.float32))
    em = bpy.data.meshes.new('eyes'); bm = bmesh.new(); cols = {}
    for c, r in EYES:
        geo = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=r * 0.98, matrix=Matrix.Translation(Vector(c)) @ Matrix.Rotation(math.radians(90), 4, 'X'))
        for v in geo['verts']:
            for f in v.link_faces:
                ang = math.degrees(math.acos(max(-1, min(1, -(f.calc_center_median() - Vector(c)).normalized().y))))
                cols[f] = (0.05, 0.05, 0.06) if ang < 17 else (0.33, 0.26, 0.2) if ang < 36 else (0.93, 0.92, 0.9)
    lay = bm.loops.layers.color.new('Color'); uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        f.smooth = True
        for l in f.loops: l[lay] = (*cols[f], 1.0); l[uvl].uv = EYE_UV
    # разрез по границам цветов, чтобы радужка была чёткой
    bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 2 and cols[e.link_faces[0]] != cols[e.link_faces[1]]])
    bm.to_mesh(em); bm.free()
    eo = bpy.data.objects.new('eyes', em); bpy.context.scene.collection.objects.link(eo)
    eo.vertex_groups.new(name='head').add(list(range(len(em.vertices))), 1.0, 'REPLACE'); em.materials.append(MAT)
    me.uv_layers[0].name = 'UVMap'
    for o in bpy.context.view_layer.objects: o.select_set(False)
    eo.select_set(True); BODY.select_set(True); bpy.context.view_layer.objects.active = BODY; bpy.ops.object.join()
    me.color_attributes.active_color = me.color_attributes['Color']; me.color_attributes.render_color_index = me.color_attributes.find('Color')

# ------------------------------------------------------------------ кости скручивания: плечо у сустава не крутится вместе с плечевой костью, предплечье докручивается к кисти
def add_twist_bones():
    activate(RIG); bpy.ops.object.mode_set(mode='EDIT'); eb = RIG.data.edit_bones
    for S in ('l', 'r'):
        for base, extra in (('upperarm', ('tw0', 'tw1')), ('lowerarm', ('tw1', 'tw2')), ('thigh', ('tw0',))):
            src = eb['%s_%s' % (base, S)]
            for x in extra:
                b = eb.new('%s_%s_%s' % (base, x, S)); b.head = src.head; b.tail = src.tail; b.roll = src.roll; b.parent = src; b.use_connect = False; b.use_deform = True
    bpy.ops.object.mode_set(mode='OBJECT')
    co, _ = mesh_np(BODY.data); hat = lambda t, a, b: np.clip((t - a) / (b - a), 0, 1)
    for S in ('l', 'r'):
        for base, child in (('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('thigh', 'calf')):
            bn = '%s_%s' % (base, S); a = np.array(RIG.data.bones[bn].head_local); b = np.array(RIG.data.bones['%s_%s' % (child, S)].head_local)
            t = (co - a) @ (b - a) / ((b - a) @ (b - a)); g = BODY.vertex_groups[bn]; gi = g.index
            if base == 'upperarm': parts = {'tw0': 1 - hat(t, 0.08, 0.5), 'tw1': np.minimum(hat(t, 0.08, 0.5), 1 - hat(t, 0.5, 0.92))}
            elif base == 'lowerarm': parts = {'tw1': np.minimum(hat(t, 0.12, 0.55), 1 - hat(t, 0.55, 0.95)), 'tw2': hat(t, 0.55, 0.95)}
            else: parts = {'tw0': 1 - hat(t, 0.05, 0.6)}
            vg = {k: BODY.vertex_groups.new(name='%s_%s_%s' % (base, k, S)) for k in parts}
            for v in BODY.data.vertices:
                w = next((x.weight for x in v.groups if x.group == gi), 0.0)
                if w <= 0: continue
                rest = 1.0
                for k, f in parts.items():
                    if f[v.index] > 1e-3: vg[k].add([v.index], w * float(f[v.index]), 'REPLACE'); rest -= float(f[v.index])
                g.add([v.index], max(w * rest, 0.0), 'REPLACE')

def smooth_weights(patterns, iters, factor=0.5):
    """сглаживание весов выбранных костей по сетке (плечо, таз) — меньше изломов при больших углах"""
    names_, Wm = weights_np(BODY, RIG); co, tri = mesh_np(BODY.data); lap = Lap(len(co), tri)
    sel = [i for i, n in enumerate(names_) if any(re.match(p, n) for p in patterns)]
    region = lap.smooth((Wm[:, sel].sum(1) > 0.02).astype(float), 2) > 0.01
    Ws = Wm.astype(np.float64)
    for _ in range(iters):
        Sm = lap.smooth(Ws, 1); Ws[region] = Ws[region] * (1 - factor) + Sm[region] * factor
    Ws /= np.maximum(Ws.sum(1, keepdims=True), 1e-9)
    for gi, n in enumerate(names_):
        g = BODY.vertex_groups[n]; col = Ws[:, gi]; idx = np.nonzero(region & ((col > 1e-4) | (Wm[:, gi] > 0)))[0]
        for i in idx:
            if col[i] > 1e-4: g.add([int(i)], float(col[i]), 'REPLACE')
            else: g.remove([int(i)])

def limit_weights():
    activate(BODY); bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

def canonical_pose():
    """поза «ноль» прототипа: руки вдоль тела (локоть гнётся вперёд, ладони к бёдрам), ноги вертикально"""
    J = body_joints(RIG); DOWN = np.array([0, 0, -1.0]); MED = np.array([-1.0, 0, 0]); d = {}
    d['upperarm_l'] = frame_rot(J['elbow'] - J['shoulder'], J['elbow_axis'], DOWN, MED)
    d['lowerarm_l'] = frame_rot(J['wrist'] - J['elbow'], J['elbow_axis'], DOWN, MED)
    d['hand_l'] = frame_rot(J['mcp'] - J['wrist'], J['palm_n'], DOWN, MED)
    d['thigh_l'] = shortest_arc(J['knee'] - J['hip'], DOWN); d['calf_l'] = shortest_arc(J['ankle'] - J['knee'], DOWN); d['foot_l'] = np.eye(3)
    pose_deltas(RIG, both_sides(d))

if LIB_ONLY: raise StopIteration   # 04_build_muscles.py берёт только функции
MAT = make_material(os.path.join(DBG, 'color.png'), os.path.join(DBG, 'normal.png'))
BODY.data.materials.clear(); BODY.data.materials.append(MAT)
add_eyes(); add_twist_bones()
SMOOTH = int(arg('--wsmooth', '0'))
if SMOOTH: smooth_weights(['upperarm', 'clavicle', 'spine_03', 'thigh', 'pelvis'], SMOOTH)
limit_weights()
if PREVIEW:
    render_strip(os.path.join(DBG, 'pv_bind.png')); log('preview bind')
    BODY.data.materials.clear(); BODY.data.materials.append(make_material(os.path.join(DBG, 'ids.png'), None, 'ids'))
    render_strip(os.path.join(DBG, 'pv_ids.png')); log('preview ids')
    BODY.data.materials.clear(); BODY.data.materials.append(MAT)
canonical_pose()
if PREVIEW: render_strip(os.path.join(DBG, 'pv_canon.png'), width=0.9); log('preview canonical')

# ------------------------------------------------------------------ экспорт
RIG.name = 'rig'; BODY.name = 'body'; BODY.data.name = 'body'
for o in bpy.context.view_layer.objects: o.select_set(o in (RIG, BODY))
bpy.context.view_layer.objects.active = RIG
JPEG = arg('--jpeg', flag=True)
GLB = os.path.join(OUT, 'body.glb')
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
    export_skins=True, export_animations=False, export_rest_position_armature=False, export_def_bones=False, export_all_influences=False, export_influence_nb=4,
    export_morph=False, export_tangents=False, export_materials='EXPORT', export_image_format='JPEG' if JPEG else 'AUTO', export_jpeg_quality=92, export_image_quality=92,
    export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_extras=False)
co, tri = mesh_np(BODY.data)
META.update(height=HEIGHT, triangles=int(len(tri)), vertices=int(len(co)), sources='MakeHuman/MPFB (CC0), Z-Anatomy (CC BY-SA 4.0), BodyParts3D (CC BY 4.0)', license='CC BY-SA 4.0')
json.dump(META, open(os.path.join(OUT, 'body.json'), 'w'), indent=1)
log('exported', GLB, '%.2f MB' % (os.path.getsize(GLB) / 1e6), 'tris', len(tri))
