"""Original prop kit (furniture, appliances, clutter, street and yard props) rendered with the shared iso camera.
Run in Blender: blender -b -P props.py -- <outdir> [indoor|outdoor]. Each prop is built with its front toward game +y (blender -y) and rendered
twice: <name>_A.png (front faces game south, for items against a north wall) and <name>_B.png (front faces game east, for west-wall items).
Colours are baked (toon shaded); a few props are also meant to be tinted."""
import bpy, bmesh, math, os, sys
from mathutils import Vector
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else r'C:\Deadwater\blender\renders_tmp\props'
SET = sys.argv[sys.argv.index('--') + 2] if '--' in sys.argv and len(sys.argv) > sys.argv.index('--') + 2 else 'all'
os.makedirs(OUT, exist_ok=True)
CW, CH, SS = 160, 192, 2; W, H = CW * SS, CH * SS; M = max(W, H); S = 45.255 * SS; ANCHOR = (80, 140)

def srgb(c): return tuple(((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92 for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255)) + (1.0,)
_mats = {}
def toon(col):
    if col in _mats: return _mats[col]
    m = bpy.data.materials.new('m%x' % col); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out = N('ShaderNodeOutputMaterial'); em = N('ShaderNodeEmission'); df = N('ShaderNodeBsdfDiffuse'); s2r = N('ShaderNodeShaderToRGB'); ramp = N('ShaderNodeValToRGB'); mul = N('ShaderNodeMix'); rgb = N('ShaderNodeRGB')
    els = ramp.color_ramp.elements; els[0].position = 0.15; els[0].color = (0.55,) * 3 + (1,); els[1].position = 0.4; els[1].color = (0.82,) * 3 + (1,); e3 = els.new(0.7); e3.color = (1.0,) * 3 + (1,)
    L(df.outputs['BSDF'], s2r.inputs['Shader']); L(s2r.outputs['Color'], ramp.inputs['Fac']); rgb.outputs[0].default_value = srgb(col)
    mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = 1.0; L(ramp.outputs['Color'], mul.inputs['A']); L(rgb.outputs[0], mul.inputs['B']); L(mul.outputs['Result'], em.inputs['Color']); L(em.outputs['Emission'], out.inputs['Surface'])
    _mats[col] = m; return m

P = []   # parts of the prop being built
def box(cx, cy, z0, sx, sy, sz, col, bevel=0.015):
    me = bpy.data.meshes.new('b'); ob = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((cx + v.co.x * sx, cy + v.co.y * sy, z0 + (v.co.z + 0.5) * sz))
    bm.to_mesh(me); bm.free()
    if bevel: bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = min(bevel, sx / 3, sy / 3, sz / 3); bv.segments = 1
    ob.data.materials.append(toon(col))
    for p in me.polygons: p.use_smooth = False
    P.append(ob); return ob
def cyl(cx, cy, z0, r, h, col, v=12, rx=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=v, radius=r, depth=h, location=(cx, cy, z0 + h / 2), rotation=(rx, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(toon(col))
    for p in o.data.polygons: p.use_smooth = False
    P.append(o); return o
def ball(cx, cy, cz, r, col, sy=None, sz=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(cx, cy, cz))
    o = bpy.context.active_object; o.scale = (1, (sy or 1), (sz or 1)); o.data.materials.append(toon(col))
    for p in o.data.polygons: p.use_smooth = False
    P.append(o); return o
def cone(cx, cy, z0, r, h, col, v=8):
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r, radius2=0.01, depth=h, location=(cx, cy, z0 + h / 2))
    o = bpy.context.active_object; o.data.materials.append(toon(col))
    for p in o.data.polygons: p.use_smooth = False
    P.append(o); return o
F = -1  # front is -y: items on a front face sit at cy = F * something

# ---------------------------------------------------------------- indoor props
def bed():
    box(0, 0, 0.1, 0.92, 0.95, 0.25, 0x4a3b2e); box(0, 0.05, 0.35, 0.86, 0.85, 0.16, 0xd9d4c4); box(0, 0.18, 0.5, 0.86, 0.55, 0.07, 0x5f7a8a); box(-0.2, 0.36, 0.5, 0.3, 0.2, 0.1, 0xf0ece0); box(0.2, 0.36, 0.5, 0.3, 0.2, 0.1, 0xf0ece0); box(0, 0.46, 0.2, 0.94, 0.06, 0.6, 0x4a3b2e)
def bed_double():
    box(0, 0, 0.1, 0.96, 0.98, 0.25, 0x5a4636); box(0, 0.02, 0.35, 0.9, 0.9, 0.17, 0xcdbfa6); box(0, 0.15, 0.5, 0.9, 0.62, 0.08, 0x7a4a4a); box(-0.23, 0.38, 0.5, 0.36, 0.2, 0.1, 0xf4efe4); box(0.23, 0.38, 0.5, 0.36, 0.2, 0.1, 0xf4efe4); box(0, 0.48, 0.2, 0.98, 0.05, 0.7, 0x5a4636)
def wardrobe():
    box(0, 0.1, 0, 0.92, 0.7, 2.0, 0x6a4c35); box(-0.23, -0.26, 0.15, 0.4, 0.02, 1.7, 0x7a5a40); box(0.23, -0.26, 0.15, 0.4, 0.02, 1.7, 0x7a5a40); box(-0.04, -0.28, 1.0, 0.03, 0.03, 0.18, 0xc8b070); box(0.04, -0.28, 1.0, 0.03, 0.03, 0.18, 0xc8b070)
def dresser():
    box(0, 0.05, 0, 0.9, 0.55, 0.85, 0x6e5238); 
    for i in range(3): box(0, -0.24, 0.08 + i * 0.26, 0.8, 0.02, 0.22, 0x80603f); box(0, -0.26, 0.17 + i * 0.26, 0.12, 0.03, 0.03, 0xc8b070)
    cyl(-0.25, 0.05, 0.85, 0.1, 0.04, 0x2a2a2a); cyl(-0.25, 0.05, 0.89, 0.025, 0.22, 0x8a7a55); ball(-0.25, 0.05, 1.18, 0.14, 0xe8d49a, sz=0.8); box(0.2, 0.05, 0.85, 0.28, 0.2, 0.18, 0x6a5a8a); box(0.2, 0.05, 1.03, 0.2, 0.15, 0.1, 0xb04a3a)
def nightstand():
    box(0, 0, 0, 0.5, 0.45, 0.55, 0x6e5238); box(0, -0.23, 0.2, 0.4, 0.02, 0.2, 0x80603f); cyl(0, 0, 0.55, 0.08, 0.03, 0x333333); cyl(0, 0, 0.58, 0.02, 0.18, 0x8a7a55); ball(0, 0, 0.84, 0.12, 0xe8d49a, sz=0.8); box(0.15, -0.1, 0.55, 0.12, 0.1, 0.06, 0x3a4a5a)
def sofa():
    box(0, 0.15, 0, 0.96, 0.35, 0.8, 0x5a4a48); box(0, -0.1, 0.1, 0.96, 0.65, 0.35, 0x6a5654); box(-0.45, -0.05, 0.1, 0.1, 0.75, 0.55, 0x5a4a48); box(0.45, -0.05, 0.1, 0.1, 0.75, 0.55, 0x5a4a48); box(-0.2, -0.1, 0.45, 0.4, 0.55, 0.1, 0x7a6460); box(0.2, -0.1, 0.45, 0.4, 0.55, 0.1, 0x7a6460); box(-0.3, 0.1, 0.5, 0.25, 0.12, 0.25, 0xb89a5a)
def armchair():
    box(0, 0.18, 0, 0.78, 0.3, 0.85, 0x4e5a4a); box(0, -0.08, 0.1, 0.78, 0.55, 0.3, 0x5e6a58); box(-0.35, -0.05, 0.1, 0.1, 0.6, 0.5, 0x4e5a4a); box(0.35, -0.05, 0.1, 0.1, 0.6, 0.5, 0x4e5a4a); box(0, -0.08, 0.4, 0.6, 0.5, 0.1, 0x6e7a68)
def tv_stand():
    box(0, 0, 0, 0.92, 0.5, 0.5, 0x5a4330); box(0, -0.26, 0.08, 0.84, 0.02, 0.34, 0x4a3828); box(0, 0.05, 0.5, 0.14, 0.18, 0.07, 0x222222); box(0, 0.05, 0.57, 0.8, 0.07, 0.5, 0x181b1d, 0.01); box(0, -0.0, 0.62, 0.72, 0.02, 0.42, 0x25444c); box(-0.3, -0.12, 0.28, 0.2, 0.02, 0.08, 0x222222)
def bookshelf():
    box(0, 0.2, 0, 0.94, 0.3, 1.9, 0x5d4430, 0.01)
    for i in range(5): box(0, -0.02, 0.05 + i * 0.4, 0.94, 0.3, 0.04, 0x6e5238, 0.005)
    cols = [0x8a3a30, 0x2f5a66, 0xb8a050, 0x4a5a3a, 0x6a4a7a, 0xa05a30]
    for i in range(5):
        x = -0.4
        for j in range(8):
            w = 0.05 + (j * 7 + i * 3) % 4 * 0.012; h = 0.24 + (j * 3 + i) % 4 * 0.03
            box(x + w / 2, -0.02, 0.09 + i * 0.4, w, 0.2, h, cols[(i * 3 + j) % 6], 0.003); x += w + 0.012
            if x > 0.42: break
def counter(items=0):
    box(0, 0.05, 0, 0.96, 0.6, 0.86, 0x7a6a56); box(0, -0.0, 0.86, 1.0, 0.66, 0.05, 0xb0a48e); box(0, -0.26, 0.06, 0.44, 0.02, 0.7, 0x6a5a46); box(0.24, -0.26, 0.06, 0.44, 0.02, 0.7, 0x6a5a46)
    if items == 1: cyl(-0.28, 0.0, 0.91, 0.1, 0.14, 0x9a9a92); box(0.2, -0.05, 0.91, 0.2, 0.2, 0.12, 0xb8b0a0); box(0.2, -0.05, 1.03, 0.14, 0.12, 0.1, 0xc84a3a)
    if items == 2: box(0.0, 0.0, 0.91, 0.5, 0.3, 0.26, 0x8a8e90); box(0.0, -0.16, 1.0, 0.3, 0.02, 0.12, 0x20282a); cyl(-0.35, -0.1, 0.91, 0.06, 0.16, 0x5a7aa0)
def sink_counter():
    counter(); box(0, 0.0, 0.88, 0.5, 0.36, 0.02, 0x80888c); cyl(0, 0.2, 0.9, 0.025, 0.28, 0x9aa0a4); box(0, 0.12, 1.15, 0.025, 0.14, 0.025, 0x9aa0a4); box(-0.3, -0.1, 0.91, 0.14, 0.14, 0.05, 0xd8d4c8)
def stove():
    box(0, 0.05, 0, 0.88, 0.7, 0.9, 0x3a3e42); box(0, -0.31, 0.12, 0.7, 0.02, 0.5, 0x1e2124); box(0, -0.31, 0.62, 0.7, 0.02, 0.06, 0x8a8e90)
    for x in (-0.2, 0.2):
        for y in (-0.1, 0.2): cyl(x, y, 0.9, 0.11, 0.02, 0x111314, 14)
    box(0, 0.36, 0.9, 0.86, 0.06, 0.28, 0x2c3033); cyl(0.12, 0.05, 0.92, 0.1, 0.14, 0x8a8e90); cyl(-0.25, 0.2, 0.92, 0.09, 0.08, 0x5a4a3a)
def fridge():
    box(0, 0.05, 0, 0.84, 0.76, 1.8, 0xd4d6d0); box(0, -0.335, 0.05, 0.8, 0.02, 0.8, 0xc2c4be); box(0, -0.335, 0.9, 0.8, 0.02, 0.85, 0xc8cac4); box(-0.3, -0.36, 1.0, 0.03, 0.03, 0.5, 0x7a7e80); box(-0.3, -0.36, 0.4, 0.03, 0.03, 0.3, 0x7a7e80)
    box(0.1, -0.36, 1.45, 0.2, 0.01, 0.2, 0xe0b860); box(-0.12, -0.36, 1.25, 0.14, 0.01, 0.18, 0x6a9ac0)
def washer():
    box(0, 0, 0, 0.8, 0.7, 0.9, 0xdadad4); cyl(0, -0.36, 0.45, 0.24, 0.04, 0x8a949a, 16, math.pi / 2); box(0, -0.36, 0.78, 0.5, 0.02, 0.07, 0x7a8286)
def table():
    box(0, 0, 0.7, 1.0, 0.8, 0.06, 0x7a5a3c)
    for x in (-0.42, 0.42):
        for y in (-0.32, 0.32): box(x, y, 0, 0.07, 0.07, 0.7, 0x5a4230)
    cyl(0.0, 0.0, 0.76, 0.12, 0.05, 0xd8d4c8, 14); cyl(-0.3, 0.1, 0.76, 0.06, 0.1, 0x7a8a9a); box(0.3, -0.1, 0.76, 0.2, 0.14, 0.12, 0xb8a060); cyl(0.3, 0.2, 0.76, 0.05, 0.06, 0x4a6a4a)
def chair():
    box(0, 0, 0.42, 0.42, 0.42, 0.05, 0x5a4230)
    for x in (-0.18, 0.18):
        for y in (-0.18, 0.18): box(x, y, 0, 0.05, 0.05, 0.42, 0x4a3828)
    box(0, 0.2, 0.47, 0.42, 0.05, 0.5, 0x5a4230)
def desk():
    box(0, 0.05, 0.7, 0.96, 0.6, 0.05, 0x6e5a42); box(-0.4, 0.05, 0, 0.12, 0.55, 0.7, 0x5a4a38); box(0.4, 0.05, 0, 0.12, 0.55, 0.7, 0x5a4a38)
    box(0, 0.12, 0.75, 0.46, 0.04, 0.34, 0x181b1d); box(0, 0.12, 0.75, 0.14, 0.14, 0.04, 0x2a2e30); box(0, 0.1, 0.95, 0.42, 0.01, 0.26, 0x2c4a58); box(0, -0.12, 0.75, 0.34, 0.12, 0.02, 0x30343a); box(0.32, -0.05, 0.75, 0.12, 0.12, 0.1, 0xc8a050)
def locker():
    box(0, 0, 0, 0.8, 0.7, 1.85, 0x586a74)
    for x in (-0.2, 0.2): box(x, -0.36, 0.1, 0.34, 0.02, 1.65, 0x4a5a64); box(x, -0.375, 1.25, 0.12, 0.01, 0.2, 0x2a3236); box(x + 0.1, -0.38, 0.9, 0.03, 0.03, 0.12, 0x9aa4a8)
def metal_shelf():
    for x in (-0.46, 0.46):
        for y in (-0.22, 0.22): box(x, y, 0, 0.05, 0.05, 1.9, 0x2a2e32)
    for i in range(4): box(0, 0, 0.1 + i * 0.55, 0.96, 0.48, 0.04, 0x4a4e52)
    box(-0.2, 0, 0.14, 0.4, 0.34, 0.3, 0xa07a46); box(0.22, 0.0, 0.14, 0.34, 0.3, 0.26, 0x8a6a3a); cyl(-0.3, 0, 0.69, 0.1, 0.26, 0xb84a3a); cyl(-0.06, 0.05, 0.69, 0.1, 0.22, 0x3a6a8a); box(0.25, 0, 0.69, 0.3, 0.3, 0.2, 0x7a8a5a); box(-0.15, 0, 1.24, 0.5, 0.36, 0.34, 0xb09060); cyl(0.3, 0, 1.24, 0.1, 0.3, 0x9a9a2a); box(-0.1, 0, 1.79, 0.36, 0.3, 0.18, 0x6a7a8a)
def goods_shelf():
    box(0, 0.2, 0, 0.96, 0.18, 1.6, 0x585f5a); 
    for i in range(4): box(0, 0.0, 0.08 + i * 0.4, 0.96, 0.42, 0.04, 0x6a706a)
    cols = [0xb84a3a, 0x4a7a5a, 0xd0a64a, 0x4a6a8a, 0x8a8a7a, 0xa04a7a]
    for i in range(4):
        for j in range(6): box(-0.4 + j * 0.16, -0.03, 0.12 + i * 0.4, 0.12, 0.2, 0.18 + (i + j) % 3 * 0.04, cols[(i * 2 + j) % 6], 0.004)
def register():
    box(0, 0.05, 0, 0.96, 0.6, 0.9, 0x5a5048); box(0, 0.05, 0.9, 1.0, 0.64, 0.04, 0x8a8478); box(0.1, 0.1, 0.94, 0.3, 0.26, 0.18, 0x2c3236); box(0.1, 0.02, 1.0, 0.24, 0.02, 0.1, 0x3a5a4a); box(-0.3, 0.0, 0.94, 0.2, 0.2, 0.08, 0xc8b070); cyl(-0.3, 0.0, 1.02, 0.03, 0.2, 0x9a9a9a)
def crate():
    box(0, 0, 0, 0.8, 0.8, 0.5, 0x8a6c44); box(0, 0, 0.5, 0.8, 0.8, 0.02, 0x6a502c); 
    for z in (0.12, 0.34): box(0, -0.405, z, 0.82, 0.02, 0.06, 0x6a502c)
    box(0.0, 0.0, 0.52, 0.5, 0.5, 0.3, 0x9a7a4c)
def boxes():
    box(-0.15, 0.1, 0, 0.55, 0.5, 0.4, 0xa88a60); box(0.2, -0.15, 0, 0.4, 0.4, 0.3, 0xb89a6a); box(-0.12, 0.08, 0.4, 0.4, 0.4, 0.28, 0xb09064); box(-0.15, -0.1, 0.4, 0.04, 0.2, 0.02, 0x7a5a30); box(0.2, -0.36, 0.1, 0.2, 0.01, 0.1, 0xd8d0b8)
def water_jugs():
    for x, y in ((-0.22, 0.2), (0.24, 0.2), (0.0, -0.22)):
        cyl(x, y, 0, 0.2, 0.42, 0x3a78b8, 12); cyl(x, y, 0.42, 0.1, 0.18, 0x2e6aa4, 10); cyl(x, y, 0.6, 0.06, 0.04, 0xeeeeee, 8)
def workbench():
    box(0, 0.05, 0.82, 1.0, 0.6, 0.06, 0x7a6a4c); 
    for x in (-0.44, 0.44):
        for y in (-0.2, 0.3): box(x, y, 0, 0.07, 0.07, 0.82, 0x4a4036)
    box(0, 0.3, 0.2, 0.9, 0.04, 0.04, 0x4a4036); box(-0.25, 0.0, 0.88, 0.3, 0.18, 0.16, 0x4a6a3a); box(0.2, 0.0, 0.88, 0.34, 0.16, 0.05, 0x8a8e90); cyl(0.35, 0.15, 0.88, 0.05, 0.12, 0xc84a3a); box(-0.0, -0.12, 0.88, 0.1, 0.2, 0.03, 0x9a9a9a)
def filing():
    box(0, 0, 0, 0.5, 0.6, 1.3, 0x6a7a6a)
    for i in range(3): box(0, -0.31, 0.08 + i * 0.4, 0.44, 0.02, 0.34, 0x5a6a5a); box(0, -0.33, 0.22 + i * 0.4, 0.14, 0.02, 0.03, 0xaab0aa)
def toilet():
    box(0, 0.3, 0.3, 0.38, 0.2, 0.5, 0xe0e0d8); box(0, 0.1, 0, 0.34, 0.5, 0.42, 0xe4e4dc); box(0, 0.08, 0.42, 0.36, 0.46, 0.04, 0xcfd2cc); box(0.0, 0.38, 0.78, 0.4, 0.12, 0.05, 0xdcdcd4); box(0.0, 0.3, 0.82, 0.06, 0.04, 0.06, 0xa0a0a0)
def vanity():
    box(0, 0.1, 0, 0.8, 0.5, 0.8, 0x7a8a8a); box(0, 0.1, 0.8, 0.84, 0.54, 0.04, 0xe0e0da); box(0, 0.1, 0.84, 0.4, 0.3, 0.03, 0xcfd6d8); cyl(0, 0.28, 0.87, 0.02, 0.2, 0x9aa0a4); box(0, 0.4, 1.0, 0.56, 0.03, 0.7, 0xaec0c8); box(0.28, 0.12, 0.84, 0.1, 0.1, 0.18, 0xc86a8a)
def bathtub():
    box(0, 0.1, 0, 0.95, 0.9, 0.55, 0xe0e0d8); box(0, 0.1, 0.5, 0.78, 0.72, 0.08, 0x9cb4bc); box(0, 0.5, 0.55, 0.9, 0.04, 0.3, 0xcfd2cc); cyl(0.0, 0.46, 0.9, 0.03, 0.2, 0x9aa0a4)
def plant():
    cyl(0, 0, 0, 0.2, 0.3, 0x7a4a34, 10); cyl(0, 0, 0.3, 0.18, 0.03, 0x3a2a20, 10)
    for i in range(7): a = i * 0.9; ball(math.cos(a) * 0.18, math.sin(a) * 0.18, 0.55 + (i % 3) * 0.16, 0.2, [0x3a6a3a, 0x4a7a44, 0x2e5a34][i % 3], sz=1.2)
def floor_lamp():
    cyl(0, 0, 0, 0.15, 0.04, 0x222222); cyl(0, 0, 0.04, 0.02, 1.4, 0x6a6a5a); cyl(0, 0, 1.4, 0.2, 0.3, 0xe8d49a, 10)
def piano():
    box(0, 0.1, 0, 1.0, 0.5, 1.2, 0x2a2420); box(0, -0.25, 0.7, 0.96, 0.2, 0.04, 0xe8e4d8); box(0, -0.3, 0.4, 0.9, 0.2, 0.3, 0x2a2420); box(0, 0.1, 1.2, 1.0, 0.5, 0.04, 0x3a342e)
def microwave_tv_cabinet():
    box(0, 0, 0, 0.9, 0.5, 0.9, 0x6a6e68); box(0, -0.27, 0.1, 0.8, 0.02, 0.7, 0x5a5e58)
def cot():
    box(0, 0, 0.3, 0.7, 0.95, 0.06, 0x4a5a3a)
    for x in (-0.3, 0.3):
        for y in (-0.4, 0.4): box(x, y, 0, 0.04, 0.04, 0.3, 0x8a8a8a)
    box(0, 0.3, 0.36, 0.5, 0.2, 0.1, 0xd0ccb8); box(0, -0.15, 0.36, 0.6, 0.5, 0.05, 0x6a5a48)
def stove_wood():
    box(0, 0.05, 0, 0.6, 0.6, 0.6, 0x2a2c2e); box(0, -0.27, 0.12, 0.28, 0.02, 0.28, 0x151617); box(0, 0.05, 0.6, 0.64, 0.64, 0.04, 0x1a1c1e); cyl(0.1, 0.2, 0.64, 0.05, 1.0, 0x222426); cyl(-0.15, -0.05, 0.64, 0.1, 0.12, 0x8a8e90)
def rug_round():
    cyl(0, 0, 0, 0.9, 0.02, 0x6a3a34, 24); cyl(0, 0, 0.02, 0.62, 0.01, 0xc8b88a, 24); cyl(0, 0, 0.03, 0.34, 0.01, 0x3f5a60, 24)
def trash_bag_pile():
    for x, y, r in ((-0.15, 0.0, 0.26), (0.2, 0.1, 0.24), (0.0, -0.22, 0.22)): ball(x, y, r * 0.8, r, 0x1c2022, sz=0.85)
def tool_chest():
    box(0, 0.0, 0, 0.6, 0.4, 0.5, 0xa03a2c); box(0, -0.21, 0.35, 0.5, 0.02, 0.08, 0x7a2a20); box(0, 0.0, 0.5, 0.62, 0.42, 0.05, 0x7a2a20)
INDOOR = [bed, bed_double, wardrobe, dresser, nightstand, sofa, armchair, tv_stand, bookshelf, (counter, 0), (counter, 1), (counter, 2), sink_counter, stove, fridge, washer, table, chair, desk, locker, metal_shelf, goods_shelf, register, crate, boxes, water_jugs, workbench, filing, toilet, vanity, bathtub, plant, floor_lamp, piano, cot, stove_wood, rug_round, trash_bag_pile, tool_chest]

# ---------------------------------------------------------------- outdoor props
def bin_():
    cyl(0, 0, 0, 0.3, 0.8, 0x3a5a44, 10); cyl(0, 0, 0.8, 0.33, 0.06, 0x2a4434, 10)
def dumpster():
    box(0, 0, 0.2, 1.4, 0.8, 0.9, 0x3a5a40); box(0, 0, 1.1, 1.46, 0.86, 0.06, 0x2a4230); 
    for x in (-0.55, 0.55): cyl(x, -0.4, 0.0, 0.1, 0.2, 0x222222, 8, math.pi / 2)
    box(0.3, -0.42, 0.6, 0.5, 0.02, 0.3, 0x2a4230)
def hydrant():
    cyl(0, 0, 0, 0.14, 0.5, 0xb83a2e, 10); ball(0, 0, 0.55, 0.15, 0xb83a2e); cyl(0, 0, 0.2, 0.2, 0.06, 0x8a2a20, 10); cyl(0.12, 0, 0.35, 0.05, 0.1, 0xc84a3a, 8, 0)
def cone_():
    cone(0, 0, 0.04, 0.17, 0.6, 0xe0722a, 10); box(0, 0, 0, 0.4, 0.4, 0.04, 0x2a2a2a); cyl(0, 0, 0.3, 0.1, 0.07, 0xeeeeee, 10)
def barrel():
    cyl(0, 0, 0, 0.3, 0.85, 0x3a6a8a, 12); cyl(0, 0, 0.3, 0.31, 0.04, 0x2a5a7a, 12); cyl(0, 0, 0.55, 0.31, 0.04, 0x2a5a7a, 12)
def barrels():
    for x, y, c in ((-0.28, 0.1, 0x8a3a2a), (0.28, 0.05, 0x3a6a8a), (0, -0.3, 0x5a6a3a)): cyl(x, y, 0, 0.24, 0.8, c, 10)
def bench():
    box(0, 0, 0.42, 1.2, 0.4, 0.06, 0x6a5238); box(0, 0.18, 0.55, 1.2, 0.05, 0.4, 0x6a5238); 
    for x in (-0.5, 0.5): box(x, 0, 0, 0.06, 0.4, 0.42, 0x2a2e30)
def sign_stop():
    cyl(0, 0, 0, 0.03, 2.2, 0x6a6e70, 6); cyl(0, -0.02, 1.9, 0.3, 0.03, 0xb02a24, 8, math.pi / 2)
def sign_street():
    cyl(0, 0, 0, 0.03, 2.4, 0x6a6e70, 6); box(0, 0, 2.2, 0.9, 0.04, 0.22, 0x2a6a4a); box(0, -0.03, 1.95, 0.7, 0.04, 0.18, 0x2a6a4a)
def streetlight():
    cyl(0, 0, 0, 0.07, 3.6, 0x2a2e32, 8); box(0.35, 0, 3.55, 0.8, 0.12, 0.08, 0x2a2e32); box(0.7, 0, 3.45, 0.3, 0.18, 0.1, 0x2a2e32); box(0.7, 0, 3.4, 0.22, 0.14, 0.04, 0xf2e0a8)
def bush(c=0x3a6a3a):
    for x, y, z, r in ((0, 0, 0.35, 0.42), (-0.3, 0.1, 0.3, 0.3), (0.3, -0.05, 0.3, 0.32), (0.05, 0.25, 0.28, 0.3)): ball(x, y, z, r, c, sz=0.85)
def bush_flowers():
    bush(0x3a6a3a)
    for x, y, z in ((-0.2, -0.3, 0.55), (0.25, -0.22, 0.5), (0.0, -0.42, 0.4), (0.3, 0.2, 0.6)): ball(x, y, z, 0.07, 0xd05a7a)
def bush_dry(): bush(0x7a7a3a)
def tree_round(c=0x4a7a3a):
    cyl(0, 0, 0, 0.12, 1.4, 0x5a4230, 7)
    for x, y, z, r in ((0, 0, 2.4, 0.9), (-0.55, 0.1, 2.0, 0.65), (0.55, -0.1, 2.1, 0.65), (0.1, 0.5, 2.0, 0.6), (-0.1, -0.5, 2.2, 0.6), (0.0, 0.0, 3.0, 0.6)): ball(x, y, z, r, c)
def tree_autumn(): tree_round(0xc8782a)
def tree_red(): tree_round(0xa84a2a)
def tree_yellow(): tree_round(0xc8a83a)
def tree_dead():
    cyl(0, 0, 0, 0.14, 2.6, 0x5a4a3c, 6)
    for a, z in ((0.5, 1.8), (-0.6, 2.1), (1.4, 2.3), (3.6, 1.6)): cyl(math.cos(a) * 0.35, math.sin(a) * 0.35, z, 0.05, 0.9, 0x5a4a3c, 5, 0.6)
def tree_birch():
    cyl(0, 0, 0, 0.08, 2.4, 0xd8d4c4, 6)
    for x, y, z, r in ((0, 0, 2.6, 0.55), (-0.25, 0.1, 2.2, 0.4), (0.25, -0.1, 2.3, 0.4), (0, 0, 3.1, 0.35)): ball(x, y, z, r, 0x7aa84a)
def tree_pine_tall():
    cyl(0, 0, 0, 0.1, 0.8, 0x4a3828, 6)
    for i in range(5): cone(0, 0, 0.5 + i * 0.75, 0.9 - i * 0.14, 1.2, [0x2c4a34, 0x34563a, 0x2a4630][i % 3], 9)
def tires():
    for z in (0, 0.2, 0.4): cyl(0, 0, z, 0.38, 0.2, 0x1c1e20, 14); cyl(0, 0, z, 0.2, 0.21, 0x3a3c3e, 10)
def firewood():
    for i in range(3):
        for j in range(4 - i): cyl(-0.45 + j * 0.28 + i * 0.14, 0.0, 0.1 + i * 0.22, 0.12, 0.9, [0x7a5a3a, 0x6a4a2c, 0x8a6a44][(i + j) % 3], 8, math.pi / 2)
def propane():
    cyl(-0.2, 0, 0, 0.2, 0.7, 0xc8c8c0, 12); ball(-0.2, 0, 0.72, 0.2, 0xc8c8c0, sz=0.5); cyl(0.25, 0.1, 0, 0.14, 0.5, 0xb8b8b0, 10)
def ac_unit():
    box(0, 0, 0, 0.8, 0.8, 0.7, 0xb0b4b4); cyl(0, -0.41, 0.35, 0.3, 0.02, 0x2a2e30, 14, math.pi / 2); box(0, 0, 0.7, 0.84, 0.84, 0.04, 0x8a8e90)
def shopping_cart():
    box(0, 0, 0.35, 0.5, 0.8, 0.4, 0x8a8e90, 0.01); box(0, 0, 0.35, 0.46, 0.76, 0.02, 0x5a5e60)
    for x, y in ((-0.22, -0.34), (0.22, -0.34), (-0.22, 0.34), (0.22, 0.34)): cyl(x, y, 0, 0.06, 0.1, 0x222222, 6)
    box(0, 0.42, 0.75, 0.5, 0.04, 0.04, 0x8a8e90)
def picnic_table():
    box(0, 0, 0.72, 1.0, 1.6, 0.06, 0x7a5a3c); box(-0.65, 0, 0.42, 0.3, 1.6, 0.05, 0x7a5a3c); box(0.65, 0, 0.42, 0.3, 1.6, 0.05, 0x7a5a3c)
    for y in (-0.5, 0.5): box(0, y, 0.0, 1.3, 0.06, 0.72, 0x5a4230)
def grill():
    cyl(0, 0, 0.7, 0.3, 0.2, 0x222426, 12); cyl(0, 0, 0.0, 0.03, 0.7, 0x333333, 6); box(0, 0, 0.9, 0.5, 0.35, 0.03, 0x4a4e50)
def doghouse():
    box(0, 0, 0, 0.8, 0.8, 0.5, 0x8a3a2c); box(0, 0, 0.5, 0.9, 0.55, 0.05, 0x5a3a2c, 0.005); box(0, -0.41, 0.05, 0.3, 0.02, 0.35, 0x1a1a1a)
def trampoline():
    cyl(0, 0, 0.5, 1.3, 0.05, 0x1c1e22, 16); cyl(0, 0, 0.55, 1.1, 0.01, 0x2c3a50, 16)
    for a in range(8): cyl(math.cos(a * 0.785) * 1.25, math.sin(a * 0.785) * 1.25, 0, 0.03, 0.5, 0x6a6e70, 4)
def garden_bed():
    box(0, 0, 0, 0.96, 0.96, 0.18, 0x6a5238); box(0, 0, 0.14, 0.84, 0.84, 0.06, 0x3a2c20)
    for i in range(3):
        for j in range(3): ball(-0.28 + i * 0.28, -0.28 + j * 0.28, 0.3, 0.1, [0x4a7a3a, 0x5a8a44, 0x6a9a4a][(i + j) % 3])
def wheelbarrow():
    box(0, 0.05, 0.3, 0.6, 0.7, 0.25, 0x3a6a4a); cyl(0, -0.4, 0.0, 0.14, 0.06, 0x1c1e20, 10, 0); box(0, 0.5, 0.45, 0.4, 0.4, 0.04, 0x6a5a48)
def swing():
    for x in (-0.7, 0.7): cyl(x, 0, 0, 0.04, 2.0, 0x6a6e70, 6)
    cyl(0, 0, 1.95, 0.04, 1.5, 0x6a6e70, 6)
def mailbox_():
    cyl(0, 0, 0, 0.04, 0.9, 0x4a3a2c, 6); box(0, 0, 0.9, 0.18, 0.4, 0.2, 0x4a5a64); box(0.12, 0, 1.0, 0.02, 0.06, 0.2, 0xb8483a)
def bus_stop():
    box(0, 0, 0.0, 1.4, 0.06, 2.0, 0x2a4a5a, 0.005); box(0, 0, 2.0, 1.5, 0.5, 0.06, 0x2a2e32); box(0, 0.2, 0.4, 1.2, 0.3, 0.05, 0x5a5e60); 
def phone_box():
    box(0, 0, 0, 0.7, 0.7, 2.0, 0x3a4a6a); box(0, -0.36, 0.5, 0.5, 0.02, 1.2, 0x8aa6b0)
def vending():
    box(0, 0, 0, 0.9, 0.8, 1.8, 0xa83a30); box(0, -0.41, 0.5, 0.7, 0.02, 1.1, 0x2a3a4a); box(0.3, -0.42, 0.25, 0.1, 0.02, 0.1, 0xd8d8d0)
def generator_():
    box(0, 0, 0.1, 0.7, 0.5, 0.5, 0xc08a2c); box(0, -0.0, 0.6, 0.5, 0.3, 0.06, 0x2a2e32)
def solar():
    box(0, 0, 0.5, 1.0, 0.9, 0.04, 0x2a4a8a); box(0, 0, 0.54, 0.9, 0.8, 0.01, 0x3a5aa0); cyl(-0.4, 0.4, 0, 0.03, 0.5, 0x6a6e70, 4); cyl(0.4, 0.4, 0, 0.03, 0.5, 0x6a6e70, 4)
def rock_big():
    ball(0, 0, 0.35, 0.5, 0x6a6e70, 0.8, 0.8); ball(0.3, 0.1, 0.25, 0.3, 0x5a5e60)
def log_pile():
    for i in range(4): cyl(-0.3 + i * 0.2, 0, 0.12, 0.12, 0.9, 0x6a4a2c, 7, math.pi / 2)
def stump():
    cyl(0, 0, 0, 0.25, 0.4, 0x6a4a2c, 8); cyl(0, 0, 0.4, 0.22, 0.02, 0xb8946a, 8)
def cardboard_litter():
    box(-0.2, 0, 0, 0.5, 0.4, 0.03, 0xb09064, 0.005); box(0.2, 0.15, 0, 0.35, 0.3, 0.03, 0xa88a5a, 0.005); box(0.1, -0.25, 0, 0.3, 0.25, 0.03, 0xc8b88a, 0.005)
def sandbags():
    for i in range(3): box(-0.3 + i * 0.3, 0, 0, 0.3, 0.45, 0.18, 0x9a8a60, 0.05)
    for i in range(2): box(-0.15 + i * 0.3, 0, 0.18, 0.3, 0.45, 0.18, 0x8a7a54, 0.05)
def fence_gate():
    for x in (-0.45, 0.45): box(x, 0, 0, 0.08, 0.08, 1.0, 0x6a5a46)
    box(0, 0, 0.7, 0.9, 0.04, 0.06, 0x7a6a56); box(0, 0, 0.3, 0.9, 0.04, 0.06, 0x7a6a56)
OUTDOOR = [bin_, dumpster, hydrant, cone_, barrel, barrels, bench, sign_stop, sign_street, streetlight, bush, bush_flowers, bush_dry, tree_round, tree_autumn, tree_red, tree_yellow, tree_dead, tree_birch, tree_pine_tall, tires, firewood, propane, ac_unit, shopping_cart, picnic_table, grill, doghouse, trampoline, garden_bed, wheelbarrow, swing, mailbox_, bus_stop, phone_box, vending, generator_, solar, rock_big, log_pile, stump, cardboard_litter, sandbags, fence_gate]

def setup():
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = M / S; cam.location = (10, -10, 8.165); cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    cam.data.shift_y = (ANCHOR[1] * SS - H / 2) / M; cam.data.shift_x = (W / 2 - ANCHOR[0] * SS) / M * -1; cam.data.clip_start, cam.data.clip_end = 0.1, 100
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.2, 0.26, 0.31, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.data.energy = 1.9; sun.rotation_euler = (math.radians(42), 0, math.radians(45))
    return sc
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc = setup(); names = []
lst = (INDOOR if SET in ('all', 'indoor') else []) + (OUTDOOR if SET in ('all', 'outdoor') else [])
for item in lst:
    fn, arg = (item if isinstance(item, tuple) else (item, None))
    name = fn.__name__.rstrip('_') + (str(arg) if arg is not None else '')
    P.clear()
    fn(*( [arg] if arg is not None else []))
    root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
    for p in P: p.parent = root
    for tag, rz in (('A', 0), ('B', 90)):
        root.rotation_euler = (0, 0, math.radians(rz)); sc.render.filepath = os.path.join(OUT, '%s_%s.png' % (name, tag)); bpy.ops.render.render(write_still=True)
    names.append(name)
    for p in P: bpy.data.objects.remove(p, do_unlink=True)
    bpy.data.objects.remove(root, do_unlink=True)
open(os.path.join(OUT, 'done.txt'), 'w').write('\n'.join(names))
