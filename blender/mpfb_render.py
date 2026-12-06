"""blender-launcher -b -P run_m.py -- <name> <outdir> [test]   Poses a built MPFB character (chars/<name>.blend) with the pose.ts maths and renders sprite frames.
Targets are world rotations per bone; local pose = Rr_b^-1 Rr_p O_p^-1 O_b with O = Rt Rr (pure maths, no depsgraph per bone). MPFB faces -Y; _l bones are at +X."""
import bpy, sys, os, math
from mathutils import Matrix, Vector, Quaternion
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import dw_cam
argv = sys.argv[sys.argv.index('--') + 1:]; name, out = argv[0], os.path.abspath(argv[1]); mode = argv[2] if len(argv) > 2 else 'clips'
os.makedirs(out, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, 'chars', name + '.blend'))
for o in list(bpy.data.objects):
    if o.name == 'Cube' or o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o, do_unlink=True)
rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]; sc = bpy.context.scene
dw_cam.setup(sc)
from mpfb_chars import CAST
SPEC = CAST[name]

def toon_mat(label, hexcol, steps=(0.55, 0.84, 1.0), face=None, zr=(1.6, 1.8), blood=0.0):
    """Flat painted look: 3-band cel ramp x base colour (+ low-res painted face on the head front, + blood blotches for infected), shown via Emission."""
    m = bpy.data.materials.new('toon_' + label); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; Lk = nt.links.new
    def lin(v): return ((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92
    rgba = lambda h: (lin((h >> 16) & 255), lin((h >> 8) & 255), lin(h & 255), 1.0)
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); df = N('ShaderNodeBsdfDiffuse'); s2r = N('ShaderNodeShaderToRGB'); ramp = N('ShaderNodeValToRGB'); mul = N('ShaderNodeMix')
    ramp.color_ramp.interpolation = 'LINEAR'; els = ramp.color_ramp.elements; els[0].position = 0.18; els[0].color = (steps[0],) * 3 + (1,); els[1].position = 0.42; els[1].color = (steps[1],) * 3 + (1,)
    e3 = els.new(0.72); e3.color = (steps[2],) * 3 + (1,)
    Lk(df.outputs['BSDF'], s2r.inputs['Shader']); Lk(s2r.outputs['Color'], ramp.inputs['Fac'])
    base = N('ShaderNodeRGB'); base.outputs[0].default_value = rgba(hexcol); basesock = base.outputs[0]
    rest = N('ShaderNodeAttribute'); rest.attribute_name = 'rest'; rest.attribute_type = 'GEOMETRY'; sx = N('ShaderNodeSeparateXYZ'); Lk(rest.outputs['Vector'], sx.inputs['Vector'])
    if face:
        u = N('ShaderNodeMath'); u.operation = 'MULTIPLY_ADD'; u.inputs[1].default_value = 1 / 0.19; u.inputs[2].default_value = 0.5; Lk(sx.outputs['X'], u.inputs[0])
        v = N('ShaderNodeMapRange'); v.inputs['From Min'].default_value = zr[0]; v.inputs['From Max'].default_value = zr[1]; Lk(sx.outputs['Z'], v.inputs['Value'])
        uv = N('ShaderNodeCombineXYZ'); Lk(u.outputs['Value'], uv.inputs['X']); Lk(v.outputs['Result'], uv.inputs['Y'])
        im = N('ShaderNodeTexImage'); im.interpolation = 'Closest'; im.extension = 'EXTEND'; im.image = bpy.data.images.load(face); Lk(uv.outputs['Vector'], im.inputs['Vector'])
        g = [N('ShaderNodeMath') for _ in range(4)]
        g[0].operation = 'LESS_THAN'; g[0].inputs[1].default_value = -0.03; Lk(sx.outputs['Y'], g[0].inputs[0])         # front of the head (MPFB faces -Y)
        g[1].operation = 'GREATER_THAN'; g[1].inputs[1].default_value = zr[0] + 0.005; Lk(sx.outputs['Z'], g[1].inputs[0])
        g[2].operation = 'LESS_THAN'; g[2].inputs[1].default_value = zr[1]; Lk(sx.outputs['Z'], g[2].inputs[0])
        g[3].operation = 'MULTIPLY'; Lk(g[0].outputs['Value'], g[3].inputs[0]); Lk(g[1].outputs['Value'], g[3].inputs[1])
        g4 = N('ShaderNodeMath'); g4.operation = 'MULTIPLY'; Lk(g[3].outputs['Value'], g4.inputs[0]); Lk(g[2].outputs['Value'], g4.inputs[1])
        fm = N('ShaderNodeMix'); fm.data_type = 'RGBA'; Lk(g4.outputs['Value'], fm.inputs['Factor']); Lk(basesock, fm.inputs['A']); Lk(im.outputs['Color'], fm.inputs['B']); basesock = fm.outputs['Result']
    if blood > 0:   # painted-looking blotches: thresholded voronoi on rest coordinates
        vo = N('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 6.0; Lk(rest.outputs['Vector'], vo.inputs['Vector'])
        th = N('ShaderNodeMath'); th.operation = 'LESS_THAN'; th.inputs[1].default_value = 0.3 * blood; Lk(vo.outputs['Distance'], th.inputs[0])
        bm = N('ShaderNodeMix'); bm.data_type = 'RGBA'; bm.inputs['B'].default_value = rgba(0x6a1612); Lk(th.outputs['Value'], bm.inputs['Factor']); Lk(basesock, bm.inputs['A']); basesock = bm.outputs['Result']
    mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0; Lk(ramp.outputs['Color'], mul.inputs['A']); Lk(basesock, mul.inputs['B'])
    Lk(mul.outputs['Result'], em.inputs['Color']); Lk(em.outputs['Emission'], out.inputs['Surface']); return m

RATIO = {'body': 0.06, 'hair': 0.4, 'boots': 0.06}
def restyle():
    """Heavy decimation + flat shading (faceted low-poly), painted low-res face, flat colours; eyes/brows/lashes are painted into the face texture."""
    cl = dict(SPEC['clothes']); hz = rig.data.bones['head']; zr = (hz.head_local.z - 0.03, hz.tail_local.z + 0.02); decay = SPEC.get('decay', 0)
    face = os.path.join(HERE, 'faces', name + '.png')
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or not o.name.startswith('Human'): continue
        sub = o.name[len('Human.'):] if o.name.startswith('Human.') else 'body'
        if sub == 'low-poly' or sub.startswith('eyebrow') or sub.startswith('eyelash'): bpy.data.objects.remove(o, do_unlink=True); continue
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        with bpy.context.temp_override(object=o, active_object=o):
            if o.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
            for md in list(o.modifiers):
                if md.type == 'SUBSURF': o.modifiers.remove(md)
            for md in list(o.modifiers):
                if md.type == 'MASK': bpy.ops.object.modifier_apply(modifier=md.name)
            ratio = RATIO['body'] if sub == 'body' else RATIO['hair'] if sub == SPEC['hair'] else RATIO['boots'] if 'boots' in sub or 'shoes' in sub else 0.35
            dm = o.modifiers.new('dec', 'DECIMATE'); dm.ratio = ratio; bpy.ops.object.modifier_apply(modifier=dm.name)
        for p in o.data.polygons: p.use_smooth = False
        rs = o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT')
        for v in o.data.vertices: rs.data[v.index].vector = v.co
        col = SPEC['skin_col'] if sub == 'body' else SPEC['hair_col'] if sub == SPEC['hair'] else cl.get(sub, 0x808080)
        o.data.materials.clear(); o.data.materials.append(toon_mat(sub, col, face=face if sub == 'body' else None, zr=zr, blood=(0.9 if decay and sub != SPEC['hair'] else 0.0) * (0.6 + 0.4 * decay)))
        o.data.update()
restyle()
zombie = name in ('fisherman',) or name.startswith('z_')
bones = list(rig.data.bones); Rr = {b.name: b.matrix_local.to_3x3() for b in bones}; par = {b.name: (b.parent.name if b.parent else None) for b in bones}
DOWN = Vector((0, 0, -1)); H = {}
def hang(bn):  # rotation taking the bone's rest direction to straight down
    d = (Rr[bn] @ Vector((0, 1, 0))).normalized(); return d.rotation_difference(DOWN).to_matrix()
for bn in ('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r'): H[bn] = hang(bn)
hv = lambda n: rig.data.bones[n].head_local
CHUNK = {'head': 1.22, 'hand_l': 1.3, 'hand_r': 1.3, 'foot_l': 1.15, 'foot_r': 1.15}
LT = (hv('thigh_l') - hv('calf_l')).length; LS = (hv('calf_l') - hv('foot_l')).length
Rx = lambda a: Matrix.Rotation(a, 3, 'X'); Rz = lambda a: Matrix.Rotation(a, 3, 'Z')
ease = lambda u: u * u * (3 - 2 * u); lerp = lambda a, b, k: a + (b - a) * k

def pose_params(p):
    """Port of src/anim/pose.ts (arms/legs/lean/head). Returns angle dict in 'my frame' radians (forward = +Y)."""
    z = p['kind'] == 'zombie'; ph = p['phase']; s, c = math.sin(ph), math.cos(ph); amp = p['amp'] * (1 - p['death']); crouch = p['crouch']
    legL = 0.55 * amp * s + crouch * 0.5; legR = -0.55 * amp * s + crouch * 0.5
    bendL = 0.9 * amp * max(0, c) + crouch; bendR = 0.9 * amp * max(0, -c) + crouch
    if z: legR *= 0.55; bendR = 0.1 + bendR * 0.3
    hipz = max(LT * math.cos(legL) + LS * math.cos(legL - bendL), LT * math.cos(legR) + LS * math.cos(legR - bendR)) + 0.02 * amp * abs(s)
    lean = p['lean'] + (0.2 if amp > 1 else 0) + crouch * 0.15 - p['flinch'] * 0.2 + (0.18 if z else 0)
    aimL = aimR = 0.0; aim = p['aim']; bendAim = 0.1
    if p['weapon'] == 'pistol': aimR, aimL, aim = 1.55, 1.35, max(aim, 0.6)
    elif z: aimL = aimR = 1.4 + math.sin(p['t'] * 3) * 0.06; bendAim = 0.25
    armL, armR, abend = -0.5 * amp * s, 0.5 * amp * s, 0.35 + 0.5 * amp
    if z: armL += 0.5 + math.sin(p['t'] * 1.7) * 0.05; armR += 0.5 + math.sin(p['t'] * 1.9 + 1) * 0.05; abend = 0.5
    armL = lerp(armL, aimL, aim); armR = lerp(armR, aimR, aim); abend = lerp(abend, bendAim, aim); bL = bR = abend
    if p['swing'] >= 0:
        u = p['swing']; rest = armR
        if u < 0.35: k = ease(u / 0.35); armR = lerp(rest, 2.9, k); lean -= 0.1 * k; bR = 0.4
        elif u < 0.6: k = (u - 0.35) / 0.25; armR = lerp(2.9, 1.1, k); lean += 0.25 * k - 0.1 * (1 - k); bR = 0.15
        else: k = (u - 0.6) / 0.4; armR = lerp(1.1, rest, ease(k)); lean += 0.25 * (1 - k); bR = lerp(0.15, abend, k)
        armL = lerp(armL, 1.2, math.sin(math.pi * u) * 0.7)
    if p['lunge'] >= 0:
        l = p['lunge']; a = lerp(1.4, 2.4, ease(l / 0.7)) if l < 0.7 else lerp(2.4, 1.4, (l - 0.7) / 0.3)
        armL = armR = a; bL = bR = 0.2; lean = lerp(lean, -0.15, l / 0.7) if l < 0.7 else lerp(-0.15, 0.45, (l - 0.7) / 0.3)
    if p['recoil'] > 0: armR += p['recoil'] * 0.4; armL += p['recoil'] * 0.4; lean -= p['recoil'] * 0.1
    if p['flinch'] > 0: armL += 0.8 * p['flinch']; armR += 0.8 * p['flinch']
    if z and p.get('limp'): armR = 0.1; bR = 0.2
    death = p['death']
    if death > 0: armL = lerp(armL, 0.05, death); armR = lerp(armR, 0.05, death); lean = lerp(lean, 0, death)
    return dict(hipz=hipz, lean=lean, legL=legL, legR=legR, bendL=bendL, bendR=bendR, armL=armL, armR=armR, bL=bL, bR=bR, head=-lean * 0.25 - p['flinch'] * 0.3)

def targets(q):
    """World rotation target per driven bone (armature space; forward is -Y so my-frame X angle a -> Rx(-a))."""
    sp = q['lean'] * 0.42; T = {'root': Matrix.Identity(3), 'pelvis': Matrix.Identity(3)}
    T['spine_01'] = Rx(-sp / 3); T['spine_02'] = Rx(-sp * 2 / 3); T['spine_03'] = Rx(-sp)
    T['neck_01'] = Rx(-(sp + q['head'] * 0.5)); T['head'] = Rx(-(sp + q['head']))
    T['clavicle_l'] = T['clavicle_r'] = T['spine_03']
    for s, arm, b, leg, bend in (('l', q['armL'], q['bL'], q['legL'], q['bendL']), ('r', q['armR'], q['bR'], q['legR'], q['bendR'])):
        T['upperarm_' + s] = Rx(-arm) @ H['upperarm_' + s]; T['lowerarm_' + s] = Rx(-(arm + b)) @ H['lowerarm_' + s]; T['hand_' + s] = Rx(-(arm + b)) @ H['hand_' + s]
        T['thigh_' + s] = Rx(-leg) @ H['thigh_' + s]; T['calf_' + s] = Rx(-(leg - bend)) @ H['calf_' + s]; T['foot_' + s] = Matrix.Identity(3)
    return T

def apply(p, facing_game_rad, death=0.0):
    q = pose_params(p); T = targets(q); O = {}
    for b in bones:  # parent-first
        n = b.name; t = T.get(n) or (O[par[n]] @ Rr[par[n]].inverted() if par[n] else Matrix.Identity(3))
        if n in T: t = T[n]
        O[n] = t @ Rr[n]
        pb = rig.pose.bones[n]; pb.rotation_mode = 'QUATERNION'
        P = (Rr[n].inverted() @ Rr[par[n]] @ O[par[n]].inverted() @ O[n]) if par[n] else (Rr[n].inverted() @ O[n])
        pb.rotation_quaternion = P.to_quaternion(); pb.location = (0, 0, 0); k = CHUNK.get(n, 1.0); pb.scale = (k, k, k)
    rig.location = (0, 0, q['hipz'] - (LT + LS))
    rig.rotation_euler = (death * math.pi / 2 * 0.99, 0, math.pi / 2 - facing_game_rad)
    bpy.context.view_layer.update()

DIRS = {'S': 45, 'SE': 0, 'E': -45, 'NE': -90, 'N': -135}
base = dict(kind='zombie' if zombie else 'human', phase=0, amp=0, crouch=0, lean=0, aim=0, swing=-1, recoil=0, flinch=0, lunge=-1, death=0, limp=False, weapon='none', t=0)
def render(path): sc.render.filepath = path; bpy.ops.render.render(write_still=True)
if mode == 'test':
    for d in ('S', 'E', 'N'):
        apply(dict(base, phase=1.0, amp=1.0, aim=0, weapon='pistol'), math.radians(DIRS[d])); render(os.path.join(out, 'test_%s.png' % d))
    open(os.path.join(out, 'done.txt'), 'w').write('test'); sys.exit(0)
import time; t0 = time.time(); n = 0
CLIPS = {'idle': (8, lambda i, k: dict(base, t=i / k * 2 * math.pi / 3)), 'walk': (8, lambda i, k: dict(base, phase=i / k * 2 * math.pi, amp=0.7 if zombie else 1.0, t=i))}
for clip, (cnt, fn) in CLIPS.items():
    for d, ang in DIRS.items():
        for i in range(cnt):
            path = os.path.join(out, '%s_%s_%02d.png' % (clip, d, i))
            if os.path.exists(path): continue
            apply(fn(i, cnt), math.radians(ang)); render(path); n += 1
open(os.path.join(out, 'done.txt'), 'w').write('%d frames in %.1fs' % (n, time.time() - t0))
