"""blender-launcher -b -P layers_run.py -- <sex m|f> <outdir> [test|layers:a,b] [shard k/n]
Builds ONE rigged MPFB human plus every customisation asset (hair, beards, tops, pants, shoes, hats, glasses, backpack ...), restyles all of it as white toon so the game can tint it,
then poses the rig once per frame and renders each layer alone (body as a shrunken holdout so far-side clothing is hidden). Output: <outdir>/<layer>/<clip>_<dir>_<i>.png."""
import bpy, bmesh, sys, os, math, random, traceback, time
from mathutils import Matrix, Vector, Quaternion
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import dw_cam
argv = sys.argv[sys.argv.index('--') + 1:]; SEX = argv[0]; out = os.path.abspath(argv[1]); mode = argv[2] if len(argv) > 2 else 'all'
shard = (0, 1)
for a in argv[3:]:
    if '/' in a: k, n = a.split('/'); shard = (int(k), int(n))
os.makedirs(out, exist_ok=True); LOG = []
def log(*a): LOG.append(' '.join(str(x) for x in a)); open(os.path.join(out, 'log_%s_%d.txt' % (SEX, shard[0])), 'w').write('\n'.join(LOG))

bpy.ops.preferences.addon_enable(module='bl_ext.blender_org.mpfb')
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.assetservice import AssetService
def find(stem, sub):
    for p in (AssetService.list_mhclo_assets(sub) if sub != 'skins' else AssetService.list_mhmat_assets(sub)):
        if p.stem == stem: return str(p)
    raise FileNotFoundError('%s/%s' % (sub, stem))
MAC = dict(gender=1.0, age=0.5, muscle=0.72, weight=0.6, proportions=0.5, height=0.55) if SEX == 'm' else dict(gender=0.0, age=0.47, muscle=0.5, weight=0.55, proportions=0.5, height=0.45)
MAC['race'] = dict(asian=0.2, caucasian=0.6, african=0.2)
h = HumanService.create_human(macro_detail_dict=MAC)
HumanService.set_character_skin(find('young_caucasian_male' if SEX == 'm' else 'young_caucasian_female', 'skins'), h, skin_type='MAKESKIN')
rig = HumanService.add_builtin_rig(h, 'game_engine')

# layer -> (asset subfolder, stem). Hair stems may be None (custom-built below).
HAIR = {'short': 'short02', 'crew': 'short04', 'messy': 'cortu_short_messy_hair', 'curly': 'afro01', 'braid': 'braid01', 'long': 'long01', 'ponytail': 'ponytail01', 'bob': 'bob01', 'buzz': 'short01'}
TOPS = {'tank': 'toigo_keyhole_tank_top', 'camisole': 'toigo_camisole_top', 'tee': 'toigo_basic_tucked_t-shirt', 'polo': 'namuhekam_male_polo_shirt', 'sweater': 'toigo_fisherman_sweater', 'turtle': 'toigo_turtleneck_halter_top'}
PANTS = {'cargo': 'cortu_cargo_pants', 'shorts': 'cortu_jeans_shorts', 'wool': 'toigo_wool_pants', 'harem': 'toigo_harem_pants'}
SHOES = {'sneaker': 'shoes01', 'trainer': 'shoes03', 'oxford': 'shoes02', 'boot': 'culturalibre_hero_boots_2', 'workboot': 'culturalibre_male_boots', 'flats': 'toigo_ballet_flats'}
HATS = {'cap': 'toigo_maga_hat', 'newsboy': 'jujube_newsboy_cap', 'fedora': 'fedora01', 'helmet': 'mrgreaterthan_m1_helmet'}
SUITS = {'overalls': 'male_worksuit01', 'suit': 'male_casualsuit02'}
objs = {}; kinds = {}
def add(layer, sub, stem, atype, kind):
    try: objs[layer] = HumanService.add_mhclo_asset(find(stem, sub), h, asset_type=atype); kinds[layer] = kind
    except Exception as e: log('MISSING', layer, stem, e)
for k, v in HAIR.items(): add('hair_' + k, 'hair', v, 'Hair', 'hair')
for k, v in TOPS.items(): add('top_' + k, 'clothes', v, 'Clothes', 'cloth')
for k, v in PANTS.items(): add('pants_' + k, 'clothes', v, 'Clothes', 'cloth')
for k, v in SHOES.items(): add('shoes_' + k, 'clothes', v, 'Clothes', 'shoe')
for k, v in HATS.items(): add('hat_' + k, 'clothes', v, 'Clothes', 'hat')
for k, v in SUITS.items(): add('suit_' + k, 'clothes', v, 'Clothes', 'cloth')
add('src_long', 'hair', 'long01', 'Hair', 'hair'); add('src_short', 'hair', 'short01', 'Hair', 'hair')   # donors for mullet / mohawk / balding (consumed)
log('objects', ', '.join('%s=%s' % (k, v.name) for k, v in objs.items()))
bpy.ops.object.select_all(action='DESELECT')

def srgb(c): return tuple(((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92 for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255)) + (1.0,)
def toon_mat(label, hexcol=0xffffff, steps=(0.4, 0.64, 0.84), face=None, zr=(1.6, 1.8), grain=0.07, grime=None, gs=0.5, gf=1.0, blotch=None):
    """3-band cel ramp x white (tinted in game) x grain noise (+ painted face on the head front). Shown via Emission so the render is flat and exact."""
    m = bpy.data.materials.new('toon_' + label); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; Lk = nt.links.new
    out_ = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); df = N('ShaderNodeBsdfDiffuse'); s2r = N('ShaderNodeShaderToRGB'); ramp = N('ShaderNodeValToRGB'); mul = N('ShaderNodeMix')
    ramp.color_ramp.interpolation = 'LINEAR'; els = ramp.color_ramp.elements; els[0].position = 0.18; els[0].color = (steps[0],) * 3 + (1,); els[1].position = 0.42; els[1].color = (steps[1],) * 3 + (1,)
    e3 = els.new(0.72); e3.color = (steps[2],) * 3 + (1,)
    Lk(df.outputs['BSDF'], s2r.inputs['Shader']); Lk(s2r.outputs['Color'], ramp.inputs['Fac'])
    base = N('ShaderNodeRGB'); base.outputs[0].default_value = srgb(hexcol); basesock = base.outputs[0]
    rest = N('ShaderNodeAttribute'); rest.attribute_name = 'rest'; rest.attribute_type = 'GEOMETRY'; sx = N('ShaderNodeSeparateXYZ'); Lk(rest.outputs['Vector'], sx.inputs['Vector'])
    if grain > 0:   # fabric / hair grain: low-amplitude noise darkening the base
        nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 55.0; nz.inputs['Detail'].default_value = 3.0; Lk(rest.outputs['Vector'], nz.inputs['Vector'])
        mr = N('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 1.0 - grain; mr.inputs['To Max'].default_value = 1.0; Lk(nz.outputs['Fac'], mr.inputs['Value'])
        gm = N('ShaderNodeMix'); gm.data_type = 'RGBA'; gm.blend_type = 'MULTIPLY'; gm.inputs['Factor'].default_value = 1.0; Lk(basesock, gm.inputs['A']); Lk(mr.outputs['Result'], gm.inputs['B']); basesock = gm.outputs['Result']
    if blotch is not None:
        bn = N('ShaderNodeTexNoise'); bn.inputs['Scale'].default_value = 14.0; bn.inputs['Detail'].default_value = 4.0; Lk(rest.outputs['Vector'], bn.inputs['Vector'])
        bm_ = N('ShaderNodeMapRange'); bm_.inputs['From Min'].default_value = 0.5; bm_.inputs['From Max'].default_value = 0.68; Lk(bn.outputs['Fac'], bm_.inputs['Value'])
        bc = N('ShaderNodeRGB'); bc.outputs[0].default_value = srgb(blotch)
        bx = N('ShaderNodeMix'); bx.data_type = 'RGBA'; Lk(bm_.outputs['Result'], bx.inputs['Factor']); Lk(basesock, bx.inputs['A']); Lk(bc.outputs[0], bx.inputs['B']); basesock = bx.outputs['Result']
    if grime:   # baked wear: luminance-only darkening at hems/knees/elbows/cuffs/collar/lower back, patchy via noise, so the white base still tints cleanly
        acc = [None]
        def addterm(sock):
            if acc[0] is None: acc[0] = sock
            else:
                a_ = N('ShaderNodeMath'); a_.operation = 'ADD'; Lk(acc[0], a_.inputs[0]); Lk(sock, a_.inputs[1]); acc[0] = a_.outputs['Value']
        for sp in grime:
            mr2 = N('ShaderNodeMapRange')
            if sp[0] == 'spot':
                d_ = N('ShaderNodeVectorMath'); d_.operation = 'DISTANCE'; Lk(rest.outputs['Vector'], d_.inputs[0]); d_.inputs[1].default_value = tuple(sp[1])
                mr2.inputs['From Min'].default_value = sp[2]; mr2.inputs['From Max'].default_value = 0.0; Lk(d_.outputs['Value'], mr2.inputs['Value'])
            else:
                zref, span = sp[1], sp[2]; mr2.inputs['From Min'].default_value = zref + span if sp[0] == 'low' else zref - span; mr2.inputs['From Max'].default_value = zref
                Lk(sx.outputs['Z'], mr2.inputs['Value'])
            st_ = N('ShaderNodeMath'); st_.operation = 'MULTIPLY'; st_.inputs[1].default_value = sp[-1] * gf; Lk(mr2.outputs['Result'], st_.inputs[0]); addterm(st_.outputs['Value'])
        mn = N('ShaderNodeTexNoise'); mn.inputs['Scale'].default_value = 8.0; mn.inputs['Detail'].default_value = 4.0; Lk(rest.outputs['Vector'], mn.inputs['Vector'])
        mm = N('ShaderNodeMapRange'); mm.inputs['From Min'].default_value = 0.35; mm.inputs['From Max'].default_value = 0.65; mm.inputs['To Min'].default_value = 0.55; Lk(mn.outputs['Fac'], mm.inputs['Value'])
        g1 = N('ShaderNodeMath'); g1.operation = 'MULTIPLY'; Lk(acc[0], g1.inputs[0]); Lk(mm.outputs['Result'], g1.inputs[1])
        dn = N('ShaderNodeMath'); dn.operation = 'MULTIPLY'; dn.inputs[1].default_value = 0.14 * gf; Lk(mn.outputs['Fac'], dn.inputs[0])
        sv = N('ShaderNodeVectorMath'); sv.operation = 'MULTIPLY'; sv.inputs[1].default_value = (1.0, 1.0, 0.1); Lk(rest.outputs['Vector'], sv.inputs[0])
        sn = N('ShaderNodeTexNoise'); sn.inputs['Scale'].default_value = 45.0; sn.inputs['Detail'].default_value = 2.0; Lk(sv.outputs['Vector'], sn.inputs['Vector'])
        sm_ = N('ShaderNodeMapRange'); sm_.inputs['From Min'].default_value = 0.5; sm_.inputs['From Max'].default_value = 0.72; sm_.inputs['To Max'].default_value = 0.32 * gf / 3.0; Lk(sn.outputs['Fac'], sm_.inputs['Value'])
        g1b = N('ShaderNodeMath'); g1b.operation = 'ADD'; Lk(g1.outputs['Value'], g1b.inputs[0]); Lk(sm_.outputs['Result'], g1b.inputs[1])
        g2 = N('ShaderNodeMath'); g2.operation = 'ADD'; Lk(g1b.outputs['Value'], g2.inputs[0]); Lk(dn.outputs['Value'], g2.inputs[1])
        g3 = N('ShaderNodeMath'); g3.operation = 'MULTIPLY_ADD'; g3.use_clamp = True; g3.inputs[1].default_value = -gs; g3.inputs[2].default_value = 1.0; Lk(g2.outputs['Value'], g3.inputs[0])
        gm2 = N('ShaderNodeMix'); gm2.data_type = 'RGBA'; gm2.blend_type = 'MULTIPLY'; gm2.inputs['Factor'].default_value = 1.0; Lk(basesock, gm2.inputs['A']); Lk(g3.outputs['Value'], gm2.inputs['B']); basesock = gm2.outputs['Result']
    if face:
        u = N('ShaderNodeMath'); u.operation = 'MULTIPLY_ADD'; u.inputs[1].default_value = 1 / 0.19; u.inputs[2].default_value = 0.5; Lk(sx.outputs['X'], u.inputs[0])
        v = N('ShaderNodeMapRange'); v.inputs['From Min'].default_value = zr[0]; v.inputs['From Max'].default_value = zr[1]; Lk(sx.outputs['Z'], v.inputs['Value'])
        uv = N('ShaderNodeCombineXYZ'); Lk(u.outputs['Value'], uv.inputs['X']); Lk(v.outputs['Result'], uv.inputs['Y'])
        im = N('ShaderNodeTexImage'); im.interpolation = 'Closest'; im.extension = 'EXTEND'; im.image = bpy.data.images.load(face); Lk(uv.outputs['Vector'], im.inputs['Vector'])
        g = [N('ShaderNodeMath') for _ in range(4)]
        g[0].operation = 'LESS_THAN'; g[0].inputs[1].default_value = -0.03; Lk(sx.outputs['Y'], g[0].inputs[0])
        g[1].operation = 'GREATER_THAN'; g[1].inputs[1].default_value = zr[0] + 0.005; Lk(sx.outputs['Z'], g[1].inputs[0])
        g[2].operation = 'LESS_THAN'; g[2].inputs[1].default_value = zr[1]; Lk(sx.outputs['Z'], g[2].inputs[0])
        g[3].operation = 'MULTIPLY'; Lk(g[0].outputs['Value'], g[3].inputs[0]); Lk(g[1].outputs['Value'], g[3].inputs[1])
        g4 = N('ShaderNodeMath'); g4.operation = 'MULTIPLY'; Lk(g[3].outputs['Value'], g4.inputs[0]); Lk(g[2].outputs['Value'], g4.inputs[1])
        fm = N('ShaderNodeMix'); fm.data_type = 'RGBA'; Lk(g4.outputs['Value'], fm.inputs['Factor']); Lk(basesock, fm.inputs['A']); Lk(im.outputs['Color'], fm.inputs['B']); basesock = fm.outputs['Result']
    mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0; Lk(ramp.outputs['Color'], mul.inputs['A']); Lk(basesock, mul.inputs['B'])
    Lk(mul.outputs['Result'], em.inputs['Color']); Lk(em.outputs['Emission'], out_.inputs['Surface']); return m

hb = rig.data.bones['head']; HZ0 = hb.head_local.z; HL = hb.tail_local.z - hb.head_local.z
def head_stats():
    vs = [h.data.vertices[i].co for i in range(len(h.data.vertices))]
    hv = [v for v in vs if HZ0 - 0.02 < v.z < HZ0 + HL + 0.02]
    return min(v.y for v in hv), max(v.y for v in hv), min(v.x for v in hv), max(v.x for v in hv), max(v.z for v in vs)
def bake(o):
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    with bpy.context.temp_override(object=o, active_object=o):
        if o.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
        for md in list(o.modifiers):
            if md.type == 'SUBSURF' or (md.type == 'MASK' and md.name != 'Hide helpers'): o.modifiers.remove(md)
    o.select_set(False)
log('body mods', [(m.type, m.name, getattr(m,'vertex_group',None), getattr(m,'invert_vertex_group',None)) for m in h.modifiers]); log('body vgroups', [g.name for g in h.vertex_groups][:80])
bake(h)
with bpy.context.temp_override(object=h, active_object=h):   # drop the helper geometry (genital/skirt/tights/teeth cubes) that otherwise webs the legs together
    hm = h.modifiers['Hide helpers']; bpy.ops.object.modifier_move_to_index(modifier=hm.name, index=0); bpy.ops.object.modifier_apply(modifier=hm.name)
YF, YB, XL, XR, ZTOP = head_stats(); YC = (YF + YB) / 2
log('head: z0=%.3f len=%.3f yfront=%.3f yback=%.3f x=[%.3f,%.3f] top=%.3f' % (HZ0, HL, YF, YB, XL, XR, ZTOP))
for k, o in objs.items(): bake(o)

# ---------------------------------------------------------------- custom geometry (beards, hair variants, glasses, backpack, skirt)
col = bpy.context.scene.collection
def new_obj(name, mesh): o = bpy.data.objects.new(name, mesh); col.objects.link(o); return o
def attach(o, bone):
    vg = o.vertex_groups.new(name=bone); vg.add([v.index for v in o.data.vertices], 1.0, 'REPLACE')
    md = o.modifiers.new('arm', 'ARMATURE'); md.object = rig; o.parent = rig; o.matrix_parent_inverse = Matrix.Identity(4)
def copy_of(src, name):
    o = src.copy(); o.data = src.data.copy(); o.name = name; col.objects.link(o); return o
def carve(src, name, keep):
    """Copy of src keeping only faces whose centre satisfies keep(t, dx, fy, c)."""
    o = copy_of(src, name); bm = bmesh.new(); bm.from_mesh(o.data)
    kill = []
    for f in bm.faces:
        c = f.calc_center_median(); t = (c.z - HZ0) / HL; fy = (YC - c.y) / max(1e-4, YC - YF)
        if not keep(t, c.x, fy, c): kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.normal_update()
    bm.to_mesh(o.data); bm.free(); o.data.update(); return o
def shell(o, off, drop=0.0, seed=1):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); r = random.Random(seed)
    if drop:
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if r.random() < drop], context='FACES_ONLY')
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    for v in bm.verts: v.co += v.normal * off
    bm.to_mesh(o.data); bm.free(); o.data.update()
def join(a, b):
    with bpy.context.temp_override(object=a, active_object=a, selected_objects=[a, b], selected_editable_objects=[a, b]): bpy.ops.object.join()
    return a
def head_front(t, dx, fy, lo=-0.12, hi=0.45, wx=0.095, fmin=0.25): return lo < t < hi and abs(dx) < wx and fy > fmin
BEARDS = {
 'full': (lambda t, dx, fy, c: head_front(t, dx, fy, -0.15, 0.40, 0.085, 0.2), 0.011, 0.0),
 'scruffy': (lambda t, dx, fy, c: head_front(t, dx, fy, -0.15, 0.40, 0.085, 0.2), 0.006, 0.45),
 'goatee': (lambda t, dx, fy, c: (head_front(t, dx, fy, -0.15, 0.12, 0.035, 0.3) or head_front(t, dx, fy, 0.18, 0.30, 0.05, 0.3)), 0.011, 0.0),
 'mustache': (lambda t, dx, fy, c: head_front(t, dx, fy, 0.20, 0.31, 0.05, 0.3), 0.012, 0.0),
 'chinstrap': (lambda t, dx, fy, c: (head_front(t, dx, fy, -0.15, 0.05, 0.075, 0.2) or (abs(dx) > 0.055 and head_front(t, dx, fy, -0.10, 0.34, 0.095, 0.0))), 0.009, 0.0),
 'chops': (lambda t, dx, fy, c: abs(dx) > 0.05 and head_front(t, dx, fy, 0.05, 0.50, 0.1, 0.0), 0.010, 0.0),
}
if SEX == 'm':
    for k, (fn, off, drop) in BEARDS.items():
        o = carve(h, 'beard_' + k, fn); shell(o, off, drop, len(k)); objs['beard_' + k] = o; kinds['beard_' + k] = 'beard'
objs['hair_mohawk'] = carve(objs['src_short'], 'hair_mohawk', lambda t, dx, fy, c: abs(dx) < 0.032 and t > 0.45 and fy < 0.95); shell(objs['hair_mohawk'], 0.03); kinds['hair_mohawk'] = 'hair'
objs['hair_balding'] = carve(objs['src_short'], 'hair_balding', lambda t, dx, fy, c: t < 0.62 and (fy < 0.5 or t < 0.45)); kinds['hair_balding'] = 'hair'
tail = carve(objs['src_long'], 'tail', lambda t, dx, fy, c: fy < 0.35 and t < 0.75 and abs(dx) < 0.1)
objs['hair_mullet'] = join(carve(objs['hair_crew'], 'mullet_top', lambda t, dx, fy, c: True), tail); kinds['hair_mullet'] = 'hair'
for k in ('src_long', 'src_short'): bpy.data.objects.remove(objs.pop(k), do_unlink=True)
def rag(src, name, keep, holes, seed):
    o = copy_of(src, name); bm = bmesh.new(); bm.from_mesh(o.data); r = random.Random(seed)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median()) or r.random() < holes], context='FACES')
    bm.to_mesh(o.data); bm.free(); o.data.update(); return o
def bbox(o): vs = [v.co for v in o.data.vertices]; return min(v.z for v in vs), max(abs(v.x) for v in vs)
if 'top_tee' in objs and 'pants_cargo' in objs and 'hair_messy' in objs:
    tz, tx = bbox(objs['top_tee']); objs['top_torn'] = rag(objs['top_tee'], 'top_torn', lambda c: c.z > tz + 0.06 + 0.08 * abs(math.sin(31 * c.x + 7 * c.y)) and abs(c.x) < tx - 0.05 - 0.05 * abs(math.sin(41 * c.z + 2)), 0.05, 3); kinds['top_torn'] = 'cloth'
    pz, px = bbox(objs['pants_cargo']); objs['pants_torn'] = rag(objs['pants_cargo'], 'pants_torn', lambda c: c.z > pz + 0.17 + 0.13 * abs(math.sin(23 * c.x + 9 * c.y + 1.3)), 0.04, 4); kinds['pants_torn'] = 'cloth'
    objs['hair_matted'] = copy_of(objs['hair_messy'], 'hair_matted'); shell(objs['hair_matted'], 0.009, 0.08, 5); kinds['hair_matted'] = 'hair'
# glasses: frame boxes + bridge + temples, weighted to the head bone
def boxes(spec, name):
    bm = bmesh.new()
    for cx, cy, cz, sx, sy, sz in spec:
        r = bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=r['verts']); bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=r['verts'])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); return new_obj(name, me)
ez = (HZ0 - 0.03) + 0.49 * (HL + 0.05); fr = min([v.co.y for v in h.data.vertices if abs(v.co.z - ez) < 0.012 and abs(v.co.x) < 0.04] or [YF]) - 0.012
def glasses(shade):
    s = []
    for sd in (-1, 1):
        cx = sd * 0.038; w, hh = 0.05, 0.034
        s += [(cx, fr, ez + hh / 2, w, 0.007, 0.006), (cx, fr, ez - hh / 2, w, 0.007, 0.006), (cx - w / 2, fr, ez, 0.006, 0.007, hh), (cx + w / 2, fr, ez, 0.006, 0.007, hh)]
        s += [(sd * 0.075, fr + 0.045, ez + 0.01, 0.005, 0.09, 0.006)]
        if shade: s += [(cx, fr + 0.001, ez, w - 0.004, 0.004, hh - 0.004)]
    s += [(0, fr, ez + 0.008, 0.026, 0.007, 0.006)]
    return boxes(s, 'shades' if shade else 'glasses')
objs['glasses'] = glasses(False); objs['shades'] = glasses(True); kinds['glasses'] = kinds['shades'] = 'acc'
for k in ('glasses', 'shades'): attach(objs[k], 'head')
# backpack: body + flap + pocket + shoulder straps, weighted to spine_03
sb = rig.data.bones['spine_03']; cz = (sb.head_local.z + sb.tail_local.z) / 2 - 0.02
near = [v.co for v in h.data.vertices if abs(v.co.z - cz) < 0.04]; by = max(v.y for v in near); fy_ = min(v.y for v in near); hw = max(abs(v.x) for v in near)
bp = [(0, by + 0.085, cz - 0.02, 0.30, 0.15, 0.38), (0, by + 0.08, cz + 0.205, 0.27, 0.16, 0.04), (0, by + 0.18, cz - 0.1, 0.20, 0.05, 0.16)]
for sd in (-1, 1): bp += [(sd * 0.085, (by + fy_) / 2, cz + 0.115, 0.04, by - fy_ + 0.03, 0.03), (sd * 0.085, fy_ - 0.012, cz + 0.0, 0.04, 0.025, 0.25)]
objs['backpack'] = boxes(bp, 'backpack'); kinds['backpack'] = 'acc'; attach(objs['backpack'], 'spine_03')
# skirt: three elliptical rings lofted from the waist to the knee, weighted to the pelvis
wz = rig.data.bones['spine_01'].head_local.z; kz = rig.data.bones['calf_l'].head_local.z + 0.06
def ring_stats(z): return abs(rig.data.bones['thigh_l'].head_local.x) + 0.095, 0.115, (YF + YB) / 2 + 0.01
bm = bmesh.new(); rings = []
for z, k in ((wz, 1.0), ((wz + kz) / 2, 1.1), (kz, 1.3)):
    rx, ry, cy = ring_stats(z); rings.append([bm.verts.new((rx * k * math.cos(a), cy + ry * k * 1.1 * math.sin(a), z)) for a in [i * math.pi * 2 / 14 for i in range(14)]])
for r0, r1 in zip(rings, rings[1:]):
    for i in range(14): bm.faces.new((r0[i], r0[(i + 1) % 14], r1[(i + 1) % 14], r1[i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new('skirt'); bm.to_mesh(me); bm.free(); objs['pants_skirt'] = new_obj('skirt', me); kinds['pants_skirt'] = 'skirt'; attach(objs['pants_skirt'], 'pelvis')
for o in objs['pants_skirt'].data.polygons: o.use_smooth = False
objs['pants_skirt'].modifiers['arm'].show_viewport = True
# ---------------------------------------------------------------- restyle: decimate lightly + smooth + white toon (skin gets the painted face)
RAT = {'hair': 0.75, 'cloth': 0.75, 'shoe': 0.5, 'hat': 0.6, 'beard': 0.6}   # light decimation and smooth normals: rounded, human forms rather than facets
zr = (HZ0 - 0.03, HZ0 + HL + 0.02); facepng = os.path.join(HERE, 'faces', 'lay_%s.png' % SEX)
def restyle(o, ratio, mat, smooth=True):
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    with bpy.context.temp_override(object=o, active_object=o):
        if ratio < 1:
            dm = o.modifiers.new('dec', 'DECIMATE'); dm.ratio = ratio; bpy.ops.object.modifier_apply(modifier=dm.name)
    o.select_set(False)
    for p in o.data.polygons: p.use_smooth = smooth
    rs = o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT')
    for v in o.data.vertices: rs.data[v.index].vector = v.co
    o.data.materials.clear(); o.data.materials.append(mat); o.data.update()
hv = lambda n: rig.data.bones[n].head_local
SHW, HPW = (0.07, 0.03) if SEX == 'm' else (0.03, 0.07)   # a touch of shoulder (men) or hip (women) so the build reads at 70 px, no more
def widen(o):
    sz, hz = hv('upperarm_l').z, hv('thigh_l').z
    for v in o.data.vertices:
        z = v.co.z; k = 1 + SHW * math.exp(-((z - sz) / 0.3) ** 2) + HPW * math.exp(-((z - hz) / 0.16) ** 2)
        v.co.x *= k
    o.data.update()
for o_ in [h] + [o for k_, o in objs.items() if kinds[k_] not in ('acc',)]: widen(o_)
INF_LAYERS = ('body_infected', 'top_torn', 'pants_torn', 'hair_matted')
def grime_for(o, kd):
    vs = [v.co for v in o.data.vertices]
    if not vs: return None
    zmin = min(v.z for v in vs); zmax = max(v.z for v in vs)
    if kd == 'skin': return [('spot', hv('hand_l'), 0.11, 0.45), ('spot', hv('hand_r'), 0.11, 0.45), ('spot', hv('calf_l'), 0.1, 0.3), ('spot', hv('calf_r'), 0.1, 0.3), ('low', 0.05, 0.12, 0.5)]
    if kd == 'cloth':
        bk = max([v.co.y for v in h.data.vertices if abs(v.co.z - hv('spine_01').z) < 0.04] or [YB])
        return [('low', zmin, 0.09, 0.7), ('high', zmax, 0.05, 0.45), ('spot', hv('lowerarm_l'), 0.09, 0.5), ('spot', hv('lowerarm_r'), 0.09, 0.5), ('spot', hv('hand_l'), 0.08, 0.5), ('spot', hv('hand_r'), 0.08, 0.5),
                ('spot', hv('calf_l'), 0.1, 0.65), ('spot', hv('calf_r'), 0.1, 0.65), ('spot', (0, bk, hv('spine_01').z), 0.16, 0.45), ('spot', (0, bk, hv('pelvis').z), 0.14, 0.4)]
    if kd == 'shoe': return [('low', zmin, 0.06, 0.8), ('high', zmax, 0.05, 0.3)]
    if kd == 'hat': return [('low', zmin, 0.05, 0.55)]
    if kd == 'hair': return [('low', zmin, 0.08, 0.35)]
    return None
FACE_INF = os.path.join(HERE, 'faces', 'lay_inf_%s.png' % SEX)
MAT_SKIN = toon_mat('skin', face=facepng, zr=zr, grain=0.03, grime=grime_for(h, 'skin'), gs=0.6, gf=2.2)
MAT_INF = toon_mat('inf', 0xa4b098, face=FACE_INF, zr=zr, grain=0.05, grime=grime_for(h, 'skin'), gs=0.7, gf=2.5, blotch=0x5c5a46)
restyle(h, 0.8, MAT_SKIN)
for k, o in objs.items():
    kd = kinds[k]
    inf = k in INF_LAYERS
    if kd in ('acc', 'skirt'): restyle(o, 1.0, toon_mat(k, grain=0.04), smooth=kd == 'skirt')
    else: restyle(o, 0.8 if 'torn' in k else RAT.get(kd, 0.75), toon_mat(k, grain=0.0 if kd == 'beard' else 0.07, grime=grime_for(o, 'cloth' if kd == 'cloth' else kd) if kd != 'beard' else None, gs=0.8 if inf else 0.8, gf=2.6 if inf else 3.0))
# a slimmed copy of the body is the holdout: far-side clothing is hidden behind it without the coarse body poking through the clothes
hold = h
dp = h.modifiers.new('shrink', 'DISPLACE'); dp.direction = 'NORMAL'; dp.mid_level = 0.0; dp.strength = -0.03
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o is not h and o not in objs.values(): bpy.data.objects.remove(o, do_unlink=True)
sc = bpy.context.scene; dw_cam.setup(sc)
sc.eevee.taa_render_samples = int(os.environ.get('DW_SAMPLES', '64'))   # flat toon layers rendered 2x and downscaled need few samples
log('built', len(objs), 'layers')
import json
FR = json.load(open(os.path.join(HERE, 'pose_frames.json'), encoding='utf-8'))   # node blender/pose_frames.mjs: angles from the game's own pose code
bones = list(rig.data.bones); Rr = {b.name: b.matrix_local.to_3x3() for b in bones}; par = {b.name: (b.parent.name if b.parent else None) for b in bones}
DOWN = Vector((0, 0, -1)); H = {}
def hang(bn):  # rotation taking the bone's rest direction to straight down
    d = (Rr[bn] @ Vector((0, 1, 0))).normalized(); return d.rotation_difference(DOWN).to_matrix()
for bn in ('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r'): H[bn] = hang(bn)
hv = lambda n: rig.data.bones[n].head_local
CHUNK = {'hand_l': 1.05, 'hand_r': 1.05}   # true-size head and feet; hands a hair larger so they read
LT = (hv('thigh_l') - hv('calf_l')).length; LS = (hv('calf_l') - hv('foot_l')).length
Rx = lambda a: Matrix.Rotation(a, 3, 'X'); Rz = lambda a: Matrix.Rotation(a, 3, 'Z')
INWARD = {s: -math.copysign(1, hv('upperarm_' + s).x) for s in 'lr'}   # Rz sign that turns each arm toward the midline
TS_LEG = (0.26, 0.27)   # thigh and shin in src/anim/pose.ts, in standing heights
def legz(lt, ls, q): return max(lt * math.cos(q['legL']) + ls * math.cos(q['legL'] - q['bendL']), lt * math.cos(q['legR']) + ls * math.cos(q['legR'] - q['bendR']))
def rig_q(f, inf):
    """A frame's angles for this rig: hip height from its own leg bones plus the game's bob and dip; infected keep the hunch they are drawn with."""
    q = dict(f); bob = f['hipZ'] - legz(TS_LEG[0], TS_LEG[1], f)
    if inf and f['death'] == 0:
        q['lean'] += 0.4
        for k in ('legL', 'legR'): q[k] += 0.06
        for k in ('bendL', 'bendR'): q[k] += 0.12
    q['hipz'] = legz(LT, LS, q) + bob * (LT + LS) / sum(TS_LEG)
    q['head'] = -q['lean'] * 0.25 - f['flinch'] * 0.3
    return q

def targets(q):
    """World rotation target per driven bone (armature space; forward is -Y so the game's angle a -> Rx(-a))."""
    sp = q['lean'] * 0.42; T = {'root': Matrix.Identity(3), 'pelvis': Matrix.Identity(3)}
    T['spine_01'] = Rx(-sp / 3); T['spine_02'] = Rx(-sp * 2 / 3); T['spine_03'] = Rx(-sp)
    T['neck_01'] = Rx(-(sp + q['head'] * 0.5)); T['head'] = Rx(-(sp + q['head']))
    T['clavicle_l'] = T['clavicle_r'] = T['spine_03']
    for s, arm, b, leg, bend, ad in (('l', q['armL'], q['elbL'], q['legL'], q['bendL'], q['inL']), ('r', q['armR'], q['elbR'], q['legR'], q['bendR'], q['inR'])):
        Z = Rz(INWARD[s] * ad)   # turn in about the vertical at the shoulder, as pose.ts does
        T['upperarm_' + s] = Z @ Rx(-arm) @ H['upperarm_' + s]; T['lowerarm_' + s] = Z @ Rx(-(arm + b)) @ H['lowerarm_' + s]; T['hand_' + s] = Z @ Rx(-(arm + b)) @ H['hand_' + s]
        T['thigh_' + s] = Rx(-leg) @ H['thigh_' + s]; T['calf_' + s] = Rx(-(leg - bend)) @ H['calf_' + s]; T['foot_' + s] = Matrix.Identity(3)
    return T

def apply(q, facing_game_rad, death=0.0):
    T = targets(q); O = {}
    for b in bones:  # parent-first
        n = b.name; t = T.get(n) or (O[par[n]] @ Rr[par[n]].inverted() if par[n] else Matrix.Identity(3))
        if n in T: t = T[n]
        O[n] = t @ Rr[n]
        pb = rig.pose.bones[n]; pb.rotation_mode = 'QUATERNION'
        P = (Rr[n].inverted() @ Rr[par[n]] @ O[par[n]].inverted() @ O[n]) if par[n] else (Rr[n].inverted() @ O[n])
        pb.rotation_quaternion = P.to_quaternion(); pb.location = (0, 0, 0); k = CHUNK.get(n, 1.0); pb.scale = (k, k, k)
    tilt = -death * math.pi / 2 * 0.99   # death: fall on the back
    rig.rotation_euler = (tilt, 0, math.pi / 2 - facing_game_rad)   # rotate about the pelvis so a lying body stays centred on its tile
    hip = q['hipz'] * math.cos(tilt) + 0.14 * abs(math.sin(tilt)); R = rig.rotation_euler.to_matrix()
    rig.location = Vector((0, 0, hip)) - R @ Vector((0, 0, LT + LS))
    bpy.context.view_layer.update()

DIRS = {'S': 45, 'SE': 0, 'E': -45, 'NE': -90, 'N': -135, 'NW': 180, 'W': 135, 'SW': 90}   # all eight: nothing mirrored, so the weapon stays in the right hand
wood = toon_mat('bat', 0x8a6a40, grain=0.1); steel = toon_mat('gun', 0x2c2e30, grain=0.05); blade = toon_mat('blade', 0x8a9096, grain=0.04)
def make_weapon(kind):
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.05, radius2=0.03, depth=0.8) if kind == 'bat' else bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object; o.name = 'W_' + kind
    if kind == 'pistol': o.scale = (0.05, 0.22, 0.08)
    o.data.materials.append(wood if kind == 'bat' else steel); o.hide_render = True; return o
def part(spec, name, mat):   # boxes along +Z from the grip; +X is the edge that leads the strike
    o = boxes(spec, name); o.data.materials.append(mat); o.hide_render = True; return o
WEAP = {'bat': [make_weapon('bat')], 'pistol': [make_weapon('pistol')],
        'knife': [part([(0, 0, 0.0, 0.026, 0.02, 0.1)], 'knife_grip', steel), part([(0, 0, 0.15, 0.032, 0.006, 0.2)], 'knife_blade', blade)],
        'axe': [part([(0, 0, 0.3, 0.035, 0.03, 0.75)], 'axe_handle', wood), part([(0.05, 0, 0.62, 0.15, 0.025, 0.11)], 'axe_head', blade)],
        'crowbar': [part([(0, 0, 0.3, 0.024, 0.024, 0.72), (0.035, 0, 0.66, 0.07, 0.024, 0.024)], 'crowbar', steel)]}
def hold_weapon(kind):
    for k, parts in WEAP.items():
        for o in parts: o.hide_render = (k != kind)
    if kind is None: return
    fa = rig.pose.bones['lowerarm_r']; hd = rig.pose.bones['hand_r']; W = rig.matrix_world
    d = (W.to_3x3() @ (fa.tail - fa.head)).normalized(); pos = W @ hd.head
    if kind == 'bat': o = WEAP['bat'][0]; o.location = pos + d * 0.28; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); return
    if kind == 'pistol': o = WEAP['pistol'][0]; o.location = pos + d * 0.1; o.rotation_euler = d.to_track_quat('Y', 'Z').to_euler(); return
    side = (W.to_3x3() @ Vector((1, 0, 0))).normalized(); x = side.cross(d).normalized(); rot = Matrix((x, d.cross(x), d)).transposed().to_euler()
    for o in WEAP[kind]: o.location = pos + d * 0.06; o.rotation_euler = rot   # gripped in the fist, edge leading the swing
LAYERS = ['body', 'body_infected'] + sorted(objs.keys()) + ['weapon']
if mode == 'preview': LAYERS = [l for l in LAYERS if l != 'weapon']
if mode.startswith('layers:'): LAYERS = [l for l in LAYERS if l in mode[7:].split(',')]
LAYERS = [l for i, l in enumerate(LAYERS) if i % shard[1] == shard[0]]
def show(layer):
    for o in bpy.data.objects:
        if o.type == 'MESH': o.hide_render = True
    isb = layer in ('body', 'body_infected'); h.is_holdout = not isb; dp.show_render = not isb; h.data.materials[0] = MAT_INF if layer == 'body_infected' else MAT_SKIN
    if layer == 'weapon': h.hide_render = False; return
    h.hide_render = False
    if not isb: objs[layer].hide_render = False
LOW_Y = 74
SAMPLE = {'human': [('idle', 'S', 0), ('walk', 'SW', 2), ('chop', 'SE', 2), ('stab', 'W', 2), ('mouth', 'S', 0), ('kneel', 'SE', 0), ('reload', 'SW', 1)], 'infected': [('chase', 'SE', 3), ('lunge', 'S', 3)]}
def frames(group):
    tab = FR[group]
    if mode in ('test', 'preview'):
        picks = SAMPLE[group] if mode == 'test' else ([('idle', d, 0) for d in ('S', 'SE', 'E')] if group == 'human' else [])
        for c, d, i in picks: yield c, d, i, tab[c]
        return
    for c, spec in tab.items():
        for d in DIRS:
            for i in range(len(spec['frames'])): yield c, d, i, spec
t0 = time.time(); n = 0
try:
    for group in ('human', 'infected'):   # survivor layers and the weapon get every survivor clip; infected layers only the infected ones
        inf = group == 'infected'; layers = [l for l in LAYERS if (l in INF_LAYERS) == inf]
        cur = None
        for clip, d, i, spec in (frames(group) if layers else ()):
            if cur != clip: cur = clip; sc.camera.data.shift_y = ((LOW_Y if clip == 'death' else dw_cam.ANCHOR[1]) * dw_cam.SS - dw_cam.H / 2) / dw_cam.M
            f = spec['frames'][i]; apply(rig_q(f, inf), math.radians(DIRS[d]), f['death'])
            for L in layers:
                ld = os.path.join(out, L); os.makedirs(ld, exist_ok=True)
                if L == 'weapon':
                    for w in spec['weapons']:
                        path = os.path.join(ld, '%s_%s_%s_%02d.png' % (w, clip, d, i))
                        if os.path.exists(path): continue
                        show('weapon'); hold_weapon(w); sc.render.filepath = path; bpy.ops.render.render(write_still=True); n += 1
                    hold_weapon(None); continue
                path = os.path.join(ld, '%s_%s_%02d.png' % (clip, d, i))
                if os.path.exists(path): continue
                show(L); sc.render.filepath = path; bpy.ops.render.render(write_still=True); n += 1
    log('done', n, 'frames', round(time.time() - t0, 1), 's'); open(os.path.join(out, 'done_%s_%d.txt' % (SEX, shard[0])), 'w').write('%d frames' % n)
except Exception:
    log(traceback.format_exc())
