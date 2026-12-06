"""One continuous skinned body (Skin modifier + Subsurf), manual distance weights, per-face garment colours + procedural cloth shader.
Bones are unparented; each frame their pose matrices are copied from the rig's empties (see Rig.sync_bones)."""
import bpy, bmesh, math
from mathutils import Vector, Matrix
import dw_rig as R

# joint rest positions (rig space, hips at origin); must agree with the empties in Rig.__init__
def joints(L):
    T, S, U, F = R.THIGH, R.SHIN, R.UPPER, R.FORE
    j = {'hips': (0, 0, 0), 'spine': (0, 0, 0.17), 'chest': (0, 0, 0.40), 'neck': (0, 0, 0.55), 'head': (0, 0, 0.65), 'crown': (0, 0, 0.715)}
    for s, sx in (('L', -1), ('R', 1)):
        j['sh' + s] = (sx * R.SHX, 0, 0.46); j['el' + s] = (sx * R.SHX, 0, 0.46 - U); j['wr' + s] = (sx * R.SHX, 0, 0.46 - U - F)
        j['hp' + s] = (sx * 0.09, 0, 0); j['kn' + s] = (sx * 0.09, 0, -T); j['an' + s] = (sx * 0.09, 0, -T - S)
    return j

def radii(L):
    """(rx, ry) per joint: width and depth. Garment thickness is baked in (jacket/slicker fatter than a tee)."""
    heavy = L['outfit'] in ('slicker', 'coat', 'plaid')
    t = 1.12 if heavy else 1.0
    r = {'hips': (0.135, 0.095), 'spine': (0.125 * t, 0.088 * t), 'chest': (0.16 * t, 0.10 * t), 'neck': (0.045, 0.045), 'head': (0.085, 0.097), 'crown': (0.07, 0.08)}
    arm = 0.048 * (1.15 if heavy else 1.0)
    for s in 'LR':
        r['sh' + s] = (0.06 * t, 0.06 * t); r['el' + s] = (arm, arm); r['wr' + s] = (0.032, 0.026)
        r['hp' + s] = (0.082, 0.088); r['kn' + s] = (0.058, 0.06); r['an' + s] = (0.04, 0.042)
    return r

EDGES = [('hips', 'spine'), ('spine', 'chest'), ('chest', 'neck'), ('neck', 'head'), ('head', 'crown')]
for _s in 'LR':
    EDGES += [('chest', 'sh' + _s), ('sh' + _s, 'el' + _s), ('el' + _s, 'wr' + _s), ('hips', 'hp' + _s), ('hp' + _s, 'kn' + _s), ('kn' + _s, 'an' + _s)]

# bone -> (head joint, tail joint), name of rig empty it follows
def bone_defs():
    d = {'hips': ('hips', 'spineT', 'hips'), 'spine': ('spine', 'chest', 'spine'), 'chest': ('chest', 'neck', 'chest'), 'neck': ('neck', 'head', 'neck'), 'head': ('head', 'crownT', 'head')}
    for s in 'LR':
        d['ua' + s] = ('sh' + s, 'el' + s, 'ua' + s); d['fa' + s] = ('el' + s, 'wr' + s, 'fa' + s); d['hand' + s] = ('wr' + s, None, 'hand' + s)
        d['th' + s] = ('hp' + s, 'kn' + s, 'th' + s); d['sn' + s] = ('kn' + s, 'an' + s, 'sn' + s)
    return d

def seg_dist(p, a, b):
    ab = b - a; t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9))); return (p - (a + ab * t)).length, t

def build(L, rig):
    J = {k: Vector(v) for k, v in joints(L).items()}; RAD = radii(L); names = list(J)
    # --- control mesh -> skin -> subsurf, evaluated into a plain mesh
    me = bpy.data.meshes.new('ctl'); bm = bmesh.new(); lay = bm.verts.layers.skin.verify(); vm = {n: bm.verts.new(J[n]) for n in names}
    for a, b in EDGES: bm.edges.new((vm[a], vm[b]))
    for n in names:
        vm[n][lay].radius = RAD[n]; vm[n][lay].use_root = (n == 'hips')
    bm.to_mesh(me); bm.free()
    ctl = bpy.data.objects.new('ctl', me); bpy.context.scene.collection.objects.link(ctl)
    sk = ctl.modifiers.new('skin', 'SKIN'); sk.branch_smoothing = 0.7; sk.use_smooth_shade = True
    ss = ctl.modifiers.new('ss', 'SUBSURF'); ss.levels = 2; ss.render_levels = 2
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ctl.evaluated_get(dg)); bpy.data.objects.remove(ctl, do_unlink=True)
    body = bpy.data.objects.new('body', me2); bpy.context.scene.collection.objects.link(body)
    for p in me2.polygons: p.use_smooth = True
    # --- armature (unparented bones)
    ad = bpy.data.armatures.new('arm'); arm = bpy.data.objects.new('arm', ad); bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    BD = bone_defs(); BP = {k: Vector(v) for k, v in joints(L).items()}
    BP.update({'spine': Vector((0, 0, 0)), 'chest': Vector((0, 0, 0.34)), 'neck': Vector((0, 0, 0.52)), 'head': Vector((0, 0, 0.62))}); BP['hips'] = Vector((0, 0, 0)); BP['crownT'] = Vector((0, 0, 0.76)); BP['spineT'] = Vector((0, 0, 0.17))
    for bn, (h, t, _) in BD.items():
        eb = ad.edit_bones.new(bn); eb.head = BP[h]; eb.tail = BP[t] if t else BP[h] + Vector((0, 0, -0.08 if 'hand' in bn else 0.14)); eb.roll = 0
    bpy.ops.object.mode_set(mode='OBJECT')
    segs = {bn: (BP[h], (BP[t] if t else BP[h] + Vector((0, 0, -0.08 if 'hand' in bn else 0.14)))) for bn, (h, t, _) in BD.items()}
    brad = {bn: 0.05 for bn in BD}; brad.update({'hips': 0.12, 'spine': 0.12, 'chest': 0.15, 'neck': 0.04, 'head': 0.11, 'thL': 0.075, 'thR': 0.075})
    for bn in BD: body.vertex_groups.new(name=bn)
    def weights(p):
        ws = {}
        for bn, (a, b) in segs.items():
            d, _ = seg_dist(p, a, b); e = max(0.0, d - brad[bn]); ws[bn] = math.exp(-(e / 0.035) ** 2)
        tot = sum(ws.values()) or 1.0; return {k: v / tot for k, v in ws.items() if v / tot > 0.02}
    for v in me2.vertices:
        for bn, w in weights(v.co).items(): body.vertex_groups[bn].add([v.index], w, 'REPLACE')
    md = body.modifiers.new('arm', 'ARMATURE'); md.object = arm
    # --- garment region per face
    col = me2.color_attributes.new('Col', 'FLOAT_COLOR', 'FACE'); top, sleeve, pants, skin = R.srgb(L['shirt']), R.srgb(L['shirt'] if L['outfit'] != 'scrubs' else L['skin']), R.srgb(L['pants']), R.srgb(L['skin'])
    if L['outfit'] == 'scrubs': top = R.srgb(L['shirt']); pants = R.srgb(L['pants'])
    for pg in me2.polygons:
        c = pg.center; ws = weights(c); bn = max(ws, key=ws.get) if ws else 'spine'
        if bn in ('head', 'neck'): rgba = skin
        elif bn.startswith('hand'): rgba = skin
        elif bn.startswith('fa'):
            a, b = segs[bn]; _, t = seg_dist(c, a, b); rgba = skin if (t > 0.78 or L['outfit'] in ('scrubs',) and t > 0.45) else sleeve
        elif bn.startswith('ua'): rgba = sleeve if L['outfit'] != 'scrubs' else R.srgb(L['shirt'])
        elif bn.startswith(('th', 'sn')): rgba = pants
        elif bn == 'hips': rgba = pants if c.z < -0.03 else top
        else: rgba = top
        col.data[pg.index].color = rgba
    cj = [Vector(J[k]) for k in ('elL', 'elR', 'knL', 'knR', 'shL', 'shR', 'spine')] + [Vector((0.09, 0, 0.02)), Vector((-0.09, 0, 0.02))]
    cr = me2.attributes.new('crease', 'FLOAT', 'POINT')
    for v in me2.vertices: cr.data[v.index].value = max(math.exp(-((v.co - c).length / 0.06) ** 2) for c in cj)
    rest = me2.attributes.new('rest', 'FLOAT_VECTOR', 'POINT')
    for v in me2.vertices: rest.data[v.index].vector = v.co
    body.data.materials.append(cloth_material(L))
    return body, arm, BD

def cloth_material(L):
    m = bpy.data.materials.new('cloth'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; Lk = nt.links.new
    out = N('ShaderNodeOutputMaterial'); bsdf = N('ShaderNodeBsdfPrincipled'); bsdf.inputs['Roughness'].default_value = 0.93
    for n in ('Specular IOR Level', 'Specular'):
        if n in bsdf.inputs: bsdf.inputs[n].default_value = 0.04
    at = N('ShaderNodeAttribute'); at.attribute_name = 'Col'; at.attribute_type = 'GEOMETRY'
    tc = N('ShaderNodeAttribute'); tc.attribute_name = 'rest'; tc.attribute_type = 'GEOMETRY'; mp = N('ShaderNodeMapping'); Lk(tc.outputs['Vector'], mp.inputs['Vector'])
    grain = N('ShaderNodeTexNoise'); grain.inputs['Scale'].default_value = 90; grain.inputs['Detail'].default_value = 3; Lk(mp.outputs['Vector'], grain.inputs['Vector'])
    mp2 = N('ShaderNodeMapping'); mp2.inputs['Scale'].default_value = (4, 4, 40); Lk(tc.outputs['Vector'], mp2.inputs['Vector'])   # stretched: fabric creases / weave direction
    crease = N('ShaderNodeTexNoise'); crease.inputs['Scale'].default_value = 7; crease.inputs['Detail'].default_value = 4; Lk(mp2.outputs['Vector'], crease.inputs['Vector'])
    dirt = N('ShaderNodeTexNoise'); dirt.inputs['Scale'].default_value = 5; Lk(tc.outputs['Vector'], dirt.inputs['Vector'])
    sep = N('ShaderNodeSeparateXYZ'); Lk(tc.outputs['Vector'], sep.inputs['Vector'])
    low = N('ShaderNodeMapRange'); low.inputs['From Min'].default_value = -0.85; low.inputs['From Max'].default_value = -0.2; low.inputs['To Min'].default_value = 1; low.inputs['To Max'].default_value = 0; Lk(sep.outputs['Z'], low.inputs['Value'])
    dmul = N('ShaderNodeMath'); dmul.operation = 'MULTIPLY'; Lk(dirt.outputs['Fac'], dmul.inputs[0]); Lk(low.outputs['Result'], dmul.inputs[1])
    wear = N('ShaderNodeMix'); wear.data_type = 'RGBA'; wear.blend_type = 'MULTIPLY'; wear.inputs['Factor'].default_value = 1.0
    ramp = N('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (0.62, 0.6, 0.57, 1); ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    ramp.color_ramp.elements[0].position = 0.25; ramp.color_ramp.elements[1].position = 0.75; Lk(crease.outputs['Fac'], ramp.inputs['Fac'])
    Lk(at.outputs['Color'], wear.inputs['A']); Lk(ramp.outputs['Color'], wear.inputs['B'])
    dm = N('ShaderNodeMix'); dm.data_type = 'RGBA'; dm.blend_type = 'MULTIPLY'; Lk(wear.outputs['Result'], dm.inputs['A'])
    dc = N('ShaderNodeMath'); dc.operation = 'MULTIPLY_ADD'; dc.inputs[1].default_value = -0.5; dc.inputs[2].default_value = 1.0; Lk(dmul.outputs['Value'], dc.inputs[0])
    dcol = N('ShaderNodeCombineColor'); [Lk(dc.outputs['Value'], dcol.inputs[i]) for i in range(3)]; Lk(dcol.outputs['Color'], dm.inputs['B']); dm.inputs['Factor'].default_value = 1.0
    bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.35; bump.inputs['Distance'].default_value = 0.02; Lk(grain.outputs['Fac'], bump.inputs['Height'])
    # --- painted face (planar projection of the head's front) + crease darkening
    sx = N('ShaderNodeSeparateXYZ'); Lk(tc.outputs['Vector'], sx.inputs['Vector'])
    u = N('ShaderNodeMath'); u.operation = 'MULTIPLY_ADD'; u.inputs[1].default_value = 5.0; u.inputs[2].default_value = 0.5; Lk(sx.outputs['X'], u.inputs[0])
    vv = N('ShaderNodeMapRange'); vv.inputs['From Min'].default_value = 0.56; vv.inputs['From Max'].default_value = 0.80; Lk(sx.outputs['Z'], vv.inputs['Value'])
    uv = N('ShaderNodeCombineXYZ'); Lk(u.outputs['Value'], uv.inputs['X']); Lk(vv.outputs['Result'], uv.inputs['Y'])
    img = N('ShaderNodeTexImage'); img.extension = 'EXTEND'; Lk(uv.outputs['Vector'], img.inputs['Vector'])
    fp = L.get('_face')
    if fp: img.image = bpy.data.images.load(fp); img.image.colorspace_settings.name = 'sRGB'
    g1 = N('ShaderNodeMath'); g1.operation = 'GREATER_THAN'; g1.inputs[1].default_value = 0.03; Lk(sx.outputs['Y'], g1.inputs[0])
    g2 = N('ShaderNodeMath'); g2.operation = 'GREATER_THAN'; g2.inputs[1].default_value = 0.57; Lk(sx.outputs['Z'], g2.inputs[0])
    g3 = N('ShaderNodeMath'); g3.operation = 'LESS_THAN'; g3.inputs[1].default_value = 0.80; Lk(sx.outputs['Z'], g3.inputs[0])
    m12 = N('ShaderNodeMath'); m12.operation = 'MULTIPLY'; Lk(g1.outputs['Value'], m12.inputs[0]); Lk(g2.outputs['Value'], m12.inputs[1])
    m123 = N('ShaderNodeMath'); m123.operation = 'MULTIPLY'; Lk(m12.outputs['Value'], m123.inputs[0]); Lk(g3.outputs['Value'], m123.inputs[1])
    fm = N('ShaderNodeMix'); fm.data_type = 'RGBA'; Lk(m123.outputs['Value'], fm.inputs['Factor']); Lk(dm.outputs['Result'], fm.inputs['A']); Lk(img.outputs['Color'], fm.inputs['B'])
    ca = N('ShaderNodeAttribute'); ca.attribute_name = 'crease'; ca.attribute_type = 'GEOMETRY'
    cm = N('ShaderNodeMath'); cm.operation = 'MULTIPLY'; Lk(ca.outputs['Fac'], cm.inputs[0]); Lk(crease.outputs['Fac'], cm.inputs[1])
    cf = N('ShaderNodeMath'); cf.operation = 'MULTIPLY_ADD'; cf.inputs[1].default_value = -0.85; cf.inputs[2].default_value = 1.0; Lk(cm.outputs['Value'], cf.inputs[0])
    cc = N('ShaderNodeCombineColor'); [Lk(cf.outputs['Value'], cc.inputs[i]) for i in range(3)]
    cx = N('ShaderNodeMix'); cx.data_type = 'RGBA'; cx.blend_type = 'MULTIPLY'; cx.inputs['Factor'].default_value = 1.0; Lk(fm.outputs['Result'], cx.inputs['A']); Lk(cc.outputs['Color'], cx.inputs['B'])
    Lk(cx.outputs['Result'], bsdf.inputs['Base Color']); Lk(bump.outputs['Normal'], bsdf.inputs['Normal']); Lk(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return m
