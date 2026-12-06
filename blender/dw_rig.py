"""Deadwater character builder + poser for Blender (run headless via blender/render.py).
Skeleton = hierarchy of empties (robust, no bone-parent quirks); body = smooth ellipsoids overlapping at the joints.
Pose maths is a port of src/anim/pose.ts so the sprites move exactly like the procedural rig did."""
import bpy, math, bmesh
from mathutils import Vector

THIGH = SHIN = 0.42
SHX = 0.17
UPPER, FORE = 0.30, 0.28
CELL = 96            # output cell px (rendered at 2x then downscaled by the packer)
PX_PER_UNIT = 45.255 # 2:1 dimetric: world x unit -> (32,16) px, so a 1x1 tile is a 64x32 diamond
ANCHOR = (48, 76)    # ground point inside the cell (px, from top-left)

def srgb(c):
    """0xRRGGBB (sRGB) -> linear RGBA for Blender."""
    f = lambda v: ((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92
    return (f((c >> 16) & 255), f((c >> 8) & 255), f(c & 255), 1.0)

_mats = {}
def mat(color, rough=0.92):
    key = (color, rough)
    if key not in _mats:
        m = bpy.data.materials.new('m%06x' % color); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = srgb(color); b.inputs['Roughness'].default_value = rough
        for n in ('Specular IOR Level', 'Specular'):
            if n in b.inputs: b.inputs[n].default_value = 0.05
        _mats[key] = m
    return _mats[key]

def checker(color_a, color_b, scale=14):
    m = bpy.data.materials.new('plaid'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = 0.95
    ck = nt.nodes.new('ShaderNodeTexChecker'); ck.inputs['Scale'].default_value = scale
    ck.inputs['Color1'].default_value = srgb(color_a); ck.inputs['Color2'].default_value = srgb(color_b)
    nt.links.new(ck.outputs['Color'], b.inputs['Base Color']); return m

def empty(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(e)
    e.parent = parent; e.location = loc; e.rotation_mode = 'XYZ'; return e

def ellipsoid(name, parent, loc, scale, color, rough=0.92, material=None, segs=16, rings=10):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = loc; o.scale = scale
    o.data.materials.append(material or mat(color, rough)); return o

def hide(o, flag=True): o.hide_render = flag; o.hide_viewport = flag

class Rig:
    """One character. look = dict from characters.py."""
    def __init__(self, look):
        self.look = look; L = look
        g, h = L.get('girth', 1.0), L.get('height', 1.0)
        self.root = empty('root'); self.hips = empty('hips', self.root)
        self.root.scale = (g, g, h)
        self.spine = empty('spine', self.hips); self.chest = empty('chest', self.spine, (0, 0, 0.34))
        self.neck = empty('neck', self.chest, (0, 0, 0.18)); self.head = empty('head', self.neck, (0, 0, 0.10)); self.head.scale = (1.22, 1.22, 1.22)
        self.sh = {s: empty('sh' + s, self.chest, (-SHX if s == 'L' else SHX, 0, 0.12)) for s in 'LR'}
        self.ua = {s: self.sh[s] for s in 'LR'}                       # upper-arm pivot = shoulder
        self.fa = {s: empty('fa' + s, self.ua[s], (0, 0, -UPPER)) for s in 'LR'}
        self.hand = {s: empty('hand' + s, self.fa[s], (0, 0, -FORE)) for s in 'LR'}
        self.th = {s: empty('th' + s, self.hips, (-0.09 if s == 'L' else 0.09, 0, 0)) for s in 'LR'}
        self.sn = {s: empty('sn' + s, self.th[s], (0, 0, -THIGH)) for s in 'LR'}
        self.ft = {s: empty('ft' + s, self.sn[s], (0, 0, -SHIN)) for s in 'LR'}
        self.parts = {}
        self.build()

    def add(self, key, *a, **k):
        o = ellipsoid(key, *a, **k); self.parts[key] = o; return o

    def build(self):
        import dw_body; importlib_reload = None
        L = self.look; hat = L['headgear']; hc = L.get('hatColor', 0); decay = L.get('decay', 0); outfit = L['outfit']
        self.body, self.arm, self.bonedefs = dw_body.build(L, self)
        A = self.add
        for s in 'LR':
            A('boot' + s, self.ft[s], (0, 0.05, -0.03), (0.055, 0.115, 0.05), L['shoes'])
        if outfit == 'apron': A('apron', self.chest, (0, 0.10, -0.10), (0.12, 0.03, 0.25), L['shirt2'])
        if outfit == 'vest':
            A('stripe0', self.chest, (0, 0, 0.05), (0.175, 0.112, 0.02), 0xdfe6e8); A('stripe1', self.spine, (0, 0, 0.12), (0.135, 0.095, 0.02), 0xdfe6e8)
        if L.get('pack'): A('pack', self.chest, (0, -0.13, 0.02), (0.14, 0.075, 0.17), L['pack']); A('roll', self.chest, (0, -0.13, 0.20), (0.13, 0.06, 0.045), L.get('pack2', L['pack']))
        if L.get('hair') is not None and hat not in ('hairnet', 'hood'):
            A('hair', self.head, (0, -0.03, 0.105), (0.094, 0.098, 0.075), L['hair'])
            if L.get('long'):
                A('hairB', self.head, (0, -0.075, -0.02), (0.088, 0.045, 0.17), L['hair'])
                for s, x in (('L', -1), ('R', 1)): A('lock' + s, self.head, (x * 0.082, -0.01, -0.01), (0.022, 0.05, 0.12), L['hair'])
            else: A('hairB', self.head, (0, -0.07, 0.04), (0.085, 0.04, 0.075), L['hair'])
        if hat == 'beanie': A('hat', self.head, (0, 0, 0.115), (0.097, 0.107, 0.075), hc)
        elif hat == 'hardhat': A('hat', self.head, (0, 0, 0.12), (0.10, 0.11, 0.07), hc); A('brim', self.head, (0, 0.06, 0.09), (0.105, 0.14, 0.015), hc)
        elif hat == 'souwester': A('hat', self.head, (0, 0, 0.115), (0.10, 0.11, 0.07), hc); A('brim', self.head, (0, -0.02, 0.09), (0.17, 0.18, 0.015), hc)
        elif hat == 'hairnet': A('hat', self.head, (0, 0, 0.1), (0.095, 0.105, 0.075), hc)
        elif hat == 'cap': A('hat', self.head, (0, 0, 0.115), (0.097, 0.107, 0.065), hc); A('brim', self.head, (0, 0.1, 0.09), (0.08, 0.06, 0.012), hc)
        elif hat == 'hood': A('hat', self.head, (0, -0.04, 0.07), (0.12, 0.12, 0.12), hc)
        if L.get('beard'): A('beard', self.head, (0, 0.062, -0.045), (0.062, 0.04, 0.042), L.get('hair') or 0x3a3a3a)
        if L.get('mask'): A('mask', self.head, (0, 0.09, 0.0), (0.07, 0.035, 0.04), 0xdbe9ee)
        sk = L['skin']; dk = lambda c, f: (int(((c >> 16) & 255) * f) << 16) | (int(((c >> 8) & 255) * f) << 8) | int((c & 255) * f)
        A('nose', self.head, (0, 0.10, 0.03), (0.016, 0.03, 0.026), dk(sk, 0.93)); A('brow', self.head, (0, 0.088, 0.083), (0.075, 0.028, 0.013), dk(sk, 0.82))
        for s, x in (('L', -1), ('R', 1)):
            A('ear' + s, self.head, (x * 0.092, 0, 0.04), (0.012, 0.02, 0.03), dk(sk, 0.92))
            A('eye' + s, self.head, (x * 0.038, 0.092, 0.058), (0.014, 0.01, 0.012), 0x15110f if decay == 0 else 0x050505)
        if decay >= 1:
            for i, (x, z) in enumerate(((0.07, 0.06), (-0.06, -0.02))): A('wound%d' % i, self.chest, (x, 0.098, z), (0.03, 0.012, 0.035), 0x3a1210)
        A('bat', self.hand['R'], (0, 0.0, -0.32), (0.035, 0.035, 0.34), 0x8a6a3c); A('pistol', self.hand['R'], (0, 0, -0.13), (0.03, 0.04, 0.10), 0x1c1c1c)
        hide(self.parts['bat']); hide(self.parts['pistol'])

    def sync_bones(self):
        """Copy each empty's world pose onto its (unparented) bone, so the skinned body follows the same maths as the rigid parts."""
        bpy.context.view_layer.update()
        for bn, (_, _, emp) in self.bonedefs.items():
            base = {'hips': self.hips, 'spine': self.spine, 'chest': self.chest, 'neck': self.neck, 'head': self.head}
            e = base.get(emp) or {'ua': self.ua, 'fa': self.fa, 'hand': self.hand, 'th': self.th, 'sn': self.sn}[emp[:-1]][emp[-1]]
            pb = self.arm.pose.bones[bn]; rr = self.arm.data.bones[bn].matrix_local.to_3x3().to_4x4()
            pb.matrix = e.matrix_world @ rr

    def show_weapon(self, kind):
        hide(self.parts['bat'], kind != 'bat'); hide(self.parts['pistol'], kind != 'pistol')

    def delete(self):
        for o in list(bpy.data.objects):
            if o.type in ('MESH', 'EMPTY') and o.name != 'camrig': bpy.data.objects.remove(o, do_unlink=True)

    def facing(self, a): self.root.rotation_euler = (0, 0, -a - math.pi / 2)  # model forward is +Y; game y = -blender y

    def pose(self, p):
        """p: dict mirroring PoseParams (kind, phase, amp, crouch, lean, aim, swing, recoil, flinch, lunge, death, limp, weapon, t)."""
        zombie = p['kind'] == 'zombie'; ph = p['phase']; s, c = math.sin(ph), math.cos(ph)
        amp = p['amp'] * (1 - p['death']); crouch = p['crouch']; death = p['death']
        legL = 0.55 * amp * s + crouch * 0.5; legR = -0.55 * amp * s + crouch * 0.5
        bendL = 0.9 * amp * max(0, c) + crouch; bendR = 0.9 * amp * max(0, -c) + crouch
        if zombie: legR *= 0.55; bendR = 0.1 + bendR * 0.3
        hipz = max(THIGH * math.cos(legL) + SHIN * math.cos(legL - bendL), THIGH * math.cos(legR) + SHIN * math.cos(legR - bendR)) + 0.02 * amp * abs(s)
        lean = p['lean'] + (0.2 if amp > 1 else 0) + crouch * 0.15 - p['flinch'] * 0.2 + (0.18 if zombie else 0)
        aimL = aimR = 0.0; aim = p['aim']; bendAim = 0.1
        if p['weapon'] == 'pistol': aimR, aimL, aim = 1.55, 1.35, max(aim, 0.6)
        elif zombie: aimL = aimR = 1.4 + math.sin(p['t'] * 3) * 0.06; bendAim = 0.25
        armL, armR, abend = -0.5 * amp * s, 0.5 * amp * s, 0.35 + 0.5 * amp
        if zombie:
            armL += 0.5 + math.sin(p['t'] * 1.7) * 0.05; armR += 0.5 + math.sin(p['t'] * 1.9 + 1) * 0.05; abend = 0.5
        lerp = lambda a, b, k: a + (b - a) * k
        armL = lerp(armL, aimL, aim); armR = lerp(armR, aimR, aim); abend = lerp(abend, bendAim, aim)
        bL = bR = abend
        ease = lambda u: u * u * (3 - 2 * u)
        if p['swing'] >= 0:
            u = p['swing']; rest = armR
            if u < 0.35: k = ease(u / 0.35); armR = lerp(rest, 2.9, k); lean -= 0.1 * k; bR = 0.4
            elif u < 0.6: k = (u - 0.35) / 0.25; armR = lerp(2.9, 1.1, k); lean += 0.25 * k - 0.1 * (1 - k); bR = 0.15
            else: k = (u - 0.6) / 0.4; armR = lerp(1.1, rest, ease(k)); lean += 0.25 * (1 - k); bR = lerp(0.15, abend, k)
            armL = lerp(armL, 1.2, math.sin(math.pi * u) * 0.7)
        if p['lunge'] >= 0:
            l = p['lunge']; a = lerp(1.4, 2.4, ease(l / 0.7)) if l < 0.7 else lerp(2.4, 1.4, (l - 0.7) / 0.3)
            armL = armR = a; bL = bR = 0.2
            lean = lerp(lean, -0.15, l / 0.7) if l < 0.7 else lerp(-0.15, 0.45, (l - 0.7) / 0.3)
        if p['recoil'] > 0: armR += p['recoil'] * 0.4; armL += p['recoil'] * 0.4; lean -= p['recoil'] * 0.1
        if p['flinch'] > 0: armL += 0.8 * p['flinch']; armR += 0.8 * p['flinch']
        if zombie and p.get('limp'): armR = 0.1; bR = 0.2
        if death > 0: armL = lerp(armL, 0.05, death); armR = lerp(armR, 0.05, death); lean = lerp(lean, 0, death)
        self.hips.location = (0, 0, hipz)
        self.spine.rotation_euler = (lean * 0.42, 0, 0)
        self.head.rotation_euler = (-lean * 0.25 - p['flinch'] * 0.3, 0, 0.18 if zombie else 0)
        for side, la, lb, aa, ab in (('L', legL, bendL, armL, bL), ('R', legR, bendR, armR, bR)):
            self.th[side].rotation_euler = (la, 0, 0); self.sn[side].rotation_euler = (-lb, 0, 0)
            self.ua[side].rotation_euler = (aa, 0, 0); self.fa[side].rotation_euler = (ab, 0, 0)
        # lying pose: splay limbs sideways so the corpse reads as a body, not a stack of logs
        splay = death * 0.35
        self.th['L'].rotation_euler[1] = -splay * 0.5; self.th['R'].rotation_euler[1] = splay * 0.5
        self.ua['L'].rotation_euler[1] = -splay * 2.2; self.ua['R'].rotation_euler[1] = splay * 2.2
        self.root.rotation_euler[0] = death * (math.pi / 2) * 0.99
        self.root.location = (0, 0, 0.1 * death)
        self.show_weapon(p['weapon'] if death < 0.3 else 'none')
        self.sync_bones()
