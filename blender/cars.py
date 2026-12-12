"""Original low-poly car models (sedan, pickup, hatchback, van) rendered with the shared iso camera into sprite frames: <model>_<DIR>.png.
Run inside Blender (blender -b -P cars.py -- <outdir>) or paste into the MCP console. Bodies are rendered light grey so the game can tint them."""
import bpy, bmesh, math, os, sys
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.getcwd()
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(HERE, 'renders_tmp', 'cars')
os.makedirs(OUT, exist_ok=True)
CW, CH, SS = 256, 144, 2; W, H = CW * SS, CH * SS; M = max(W, H); S = 45.255 * SS; ANCHOR = (128, 96)
DIRS = {'%02d' % k: -45 + 22.5 * k for k in range(16)}   # sixteen game-world headings (atan2(dy,dx)) from screen east, none mirrored; blender yaw = -heading

def srgb(c): return tuple(((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92 for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255)) + (1.0,)
def toon(name, col, steps=(0.5, 0.8, 1.0)):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); df = N('ShaderNodeBsdfDiffuse'); s2r = N('ShaderNodeShaderToRGB'); ramp = N('ShaderNodeValToRGB'); mul = N('ShaderNodeMix'); rgb = N('ShaderNodeRGB')
    els = ramp.color_ramp.elements; els[0].position = 0.15; els[0].color = (steps[0],) * 3 + (1,); els[1].position = 0.4; els[1].color = (steps[1],) * 3 + (1,); e3 = els.new(0.7); e3.color = (steps[2],) * 3 + (1,)
    L(df.outputs['BSDF'], s2r.inputs['Shader']); L(s2r.outputs['Color'], ramp.inputs['Fac']); rgb.outputs[0].default_value = srgb(col)
    mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0; L(ramp.outputs['Color'], mul.inputs['A']); L(rgb.outputs[0], mul.inputs['B']); L(mul.outputs['Result'], em.inputs['Color']); L(em.outputs['Emission'], out.inputs['Surface'])
    return m
MAT = {k: toon(k, c) for k, c in dict(body=0xdcdcd4, glass=0x22313a, trim=0x232526, tyre=0x141414, hub=0x8a8e90, head=0xf2e3b0, tail=0xa83232, bed=0x6a6a64, rust=0xb0a090).items()}

def box(name, mat, x0, x1, y0, y1, z0, z1, bevel=0.05, taper=None):
    """Axis-aligned box from min/max coordinates; taper=(top_x_shrink_front, top_x_shrink_back, top_y_shrink) pinches the top face for a sloped cabin."""
    me = bpy.data.meshes.new(name); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector(((x1 - x0) * (v.co.x + 0.5) + x0, (y1 - y0) * (v.co.y + 0.5) + y0, (z1 - z0) * (v.co.z + 0.5) + z0))
    if taper:
        f, b, ys = taper
        for v in bm.verts:
            if v.co.z > (z0 + z1) / 2:
                v.co.x += -f if v.co.x > (x0 + x1) / 2 else b; v.co.y += -ys if v.co.y > (y0 + y1) / 2 else ys
    bm.to_mesh(me); bm.free()
    if bevel:
        bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = bevel; bv.segments = 1
    ob.data.materials.append(MAT[mat])
    for p in me.polygons: p.use_smooth = False
    return ob
def wheel(x, y, r=0.34, w=0.24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=r, depth=w, location=(x, y, r), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(MAT['tyre'])
    for p in o.data.polygons: p.use_smooth = False
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=r * 0.55, depth=w + 0.02, location=(x, y, r), rotation=(math.pi / 2, 0, 0))
    h = bpy.context.active_object; h.data.materials.append(MAT['hub']); return [o, h]

def build(kind):
    objs = []; add = objs.append
    if kind == 'sedan':
        L, Wd = 4.6, 1.8; add(box('lower', 'body', -L / 2, L / 2, -Wd / 2, Wd / 2, 0.3, 0.85)); add(box('cab', 'body', -1.0, 1.1, -0.82, 0.82, 0.85, 1.4, taper=(0.35, 0.25, 0.1)))
        add(box('glassS', 'glass', -0.9, 0.95, -0.84, 0.84, 0.92, 1.33, bevel=0, taper=(0.35, 0.22, 0.1)))
        wl = [(1.45, 0.82), (1.45, -0.82), (-1.45, 0.82), (-1.45, -0.82)]
    elif kind == 'pickup':
        L, Wd = 5.2, 1.95; add(box('frame', 'body', -L / 2, L / 2, -Wd / 2, Wd / 2, 0.35, 0.8)); add(box('hood', 'body', 1.0, L / 2, -Wd / 2 + 0.02, Wd / 2 - 0.02, 0.8, 1.0)); add(box('cab', 'body', -0.15, 1.1, -0.85, 0.85, 0.8, 1.65, taper=(0.4, 0.05, 0.1)))
        add(box('glassS', 'glass', -0.1, 1.05, -0.87, 0.87, 1.05, 1.58, bevel=0, taper=(0.4, 0.05, 0.1)))
        add(box('bedfloor', 'bed', -L / 2, -0.15, -0.9, 0.9, 0.78, 0.86, bevel=0)); add(box('bedL', 'body', -L / 2, -0.15, 0.9, 0.98, 0.78, 1.15, bevel=0.02)); add(box('bedR', 'body', -L / 2, -0.15, -0.98, -0.9, 0.78, 1.15, bevel=0.02)); add(box('tail', 'body', -L / 2, -L / 2 + 0.08, -0.98, 0.98, 0.78, 1.15, bevel=0.02)); add(box('bedF', 'body', -0.3, -0.15, -0.98, 0.98, 0.78, 1.2, bevel=0.02))
        wl = [(1.55, 0.88), (1.55, -0.88), (-1.55, 0.88), (-1.55, -0.88)]
    elif kind == 'hatch':
        L, Wd = 4.0, 1.75; add(box('lower', 'body', -L / 2, L / 2, -Wd / 2, Wd / 2, 0.3, 0.85)); add(box('cab', 'body', -1.55, 0.95, -0.8, 0.8, 0.85, 1.5, taper=(0.4, 0.05, 0.1)))
        add(box('glassS', 'glass', -1.5, 0.9, -0.82, 0.82, 0.92, 1.43, bevel=0, taper=(0.4, 0.05, 0.1)))
        wl = [(1.25, 0.8), (1.25, -0.8), (-1.25, 0.8), (-1.25, -0.8)]
    else:  # van
        L, Wd = 5.0, 2.0; add(box('lower', 'body', -L / 2, L / 2, -Wd / 2, Wd / 2, 0.35, 1.0)); add(box('cab', 'body', -L / 2 + 0.1, L / 2 - 0.3, -0.95, 0.95, 1.0, 2.0, taper=(0.55, 0.0, 0.04)))
        add(box('glassF', 'glass', L / 2 - 1.05, L / 2 - 0.3, -0.97, 0.97, 1.15, 1.85, bevel=0, taper=(0.55, 0.0, 0.04)))
        wl = [(1.6, 0.9), (1.6, -0.9), (-1.5, 0.9), (-1.5, -0.9)]
    add(box('bumpF', 'trim', L / 2 - 0.05, L / 2 + 0.12, -Wd / 2 + 0.05, Wd / 2 - 0.05, 0.3, 0.55, bevel=0.03)); add(box('bumpB', 'trim', -L / 2 - 0.12, -L / 2 + 0.05, -Wd / 2 + 0.05, Wd / 2 - 0.05, 0.3, 0.55, bevel=0.03))
    for s in (-1, 1): add(box('hl', 'head', L / 2 - 0.02, L / 2 + 0.06, s * 0.55 - 0.18, s * 0.55 + 0.18, 0.6, 0.78, bevel=0)); add(box('tl', 'tail', -L / 2 - 0.06, -L / 2 + 0.02, s * 0.6 - 0.15, s * 0.6 + 0.15, 0.62, 0.78, bevel=0))
    for (x, y) in wl: objs += wheel(x, y)
    return objs

def setup():
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = M / S; cam.location = (10, -10, 8.165); cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    cam.data.shift_y = (ANCHOR[1] * SS - H / 2) / M; cam.data.shift_x = (W / 2 - ANCHOR[0] * SS) / M * -1; cam.data.clip_start, cam.data.clip_end = 0.1, 100
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.2, 0.26, 0.31, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.data.energy = 1.9; sun.rotation_euler = (math.radians(42), 0, math.radians(45))
    return sc

def clear():
    for o in list(bpy.data.objects):
        if o.type in ('MESH',): bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc = setup(); n = 0
for kind in ('sedan', 'pickup', 'hatch', 'van'):
    clear(); parts = build(kind)
    root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
    for p in parts: p.parent = root
    for d, ang in DIRS.items():
        root.rotation_euler = (0, 0, -math.radians(ang)); sc.render.filepath = os.path.join(OUT, '%s_%s.png' % (kind, d)); bpy.ops.render.render(write_still=True); n += 1
    bpy.data.objects.remove(root, do_unlink=True)
open(os.path.join(OUT, 'done.txt'), 'w').write('%d frames' % n)
