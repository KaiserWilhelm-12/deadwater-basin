"""blender-launcher -b -P render.py -- <char> <outdir> [calib]   Renders idle+walk x 5 dirs at 2x (192px cells)."""
import bpy, sys, os, math, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dw_rig, importlib; importlib.reload(dw_rig)
from characters import CHARS, DIRS
argv = sys.argv[sys.argv.index('--') + 1:]
name, out = argv[0], os.path.abspath(argv[1]); calib = len(argv) > 2 and argv[2] == 'calib'
SS = 2; RES = dw_rig.CELL * SS; S = dw_rig.PX_PER_UNIT * SS
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_x = sc.render.resolution_y = RES; sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'Standard'
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = RES / S
cam.location = (10, -10, 8.165); cam.rotation_euler = (math.radians(60), 0, math.radians(45))
ax, ay = dw_rig.ANCHOR; cam.data.shift_y = ((RES / 2) - ay * SS) / RES * -1 * -1  # origin sits ay px from top
cam.data.shift_y = (ay * SS - RES / 2) / RES
cam.data.shift_x = (RES / 2 - ax * SS) / RES * -1
cam.data.clip_start, cam.data.clip_end = 0.1, 100
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = dw_rig.srgb(0x7f8c99); bg.inputs[1].default_value = 1.0
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 1.9; sun.data.color = (1.0, 0.93, 0.82); sun.data.angle = math.radians(45)
sun.rotation_euler = (math.radians(42), 0, math.radians(45))   # in the camera's vertical plane, above+front
fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'SUN')); sc.collection.objects.link(fill)
fill.data.energy = 0.8; fill.data.color = (0.6, 0.7, 0.9); fill.rotation_euler = (math.radians(55), 0, math.radians(225))
os.makedirs(out, exist_ok=True)
if calib:
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0.5, -0.5, 0))  # game tile (0..1,0..1)
    bpy.context.object.data.materials.append(dw_rig.mat(0xffffff))
    sc.render.filepath = os.path.join(out, 'calib.png'); r = bpy.ops.render.render(write_still=True)
    open(os.path.join(out, 'log.txt'), 'w').write('%s %s %s' % (r, sc.render.filepath, os.path.exists(sc.render.filepath)))
    open(os.path.join(out, 'done.txt'), 'w').write('calib'); sys.exit(0)
L = CHARS[name]; L['_face'] = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faces', name + '.png'); rig = dw_rig.Rig(L); zombie = L['kind'] == 'zombie'
base = dict(kind=L['kind'], phase=0, amp=0, crouch=0, lean=0, aim=0, swing=-1, recoil=0, flinch=0, lunge=-1, death=0, limp=L['decay'] >= 2, weapon='none', t=0)
if len(argv) > 2 and argv[2] == 'test':
    for d in ('S', 'E', 'N'):
        rig.facing(math.radians(DIRS[d])); rig.pose(dict(base, phase=1.0, amp=1.0, aim=0, weapon='pistol')); rig.facing(math.radians(DIRS[d]))
        sc.render.filepath = os.path.join(out, 'test_%s.png' % d); bpy.ops.render.render(write_still=True)
    open(os.path.join(out, 'done.txt'), 'w').write('test'); sys.exit(0)
if len(argv) > 2 and argv[2] == 'dbg':
    rig.facing(math.radians(DIRS['E'])); rig.pose(dict(base, phase=1.0, amp=1.0, aim=0, weapon='pistol')); rig.facing(math.radians(DIRS['E'])); rig.sync_bones()
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); ev = rig.body.evaluated_get(dg).to_mesh()
    vg = {g.index: g.name for g in rig.body.vertex_groups}; lines = []
    for bn in ('handR', 'faR', 'uaR', 'thR'):
        gi = [g.index for g in rig.body.vertex_groups if g.name == bn][0]; best = None
        for v, ov in zip(rig.body.data.vertices, ev.vertices):
            w = [x.weight for x in v.groups if x.group == gi]
            if w and (best is None or w[0] > best[0]): best = (w[0], tuple(round(c, 3) for c in ov.co), tuple(round(c, 3) for c in v.co))
        pb = rig.arm.pose.bones[bn]; e = {'handR': rig.hand['R'], 'faR': rig.fa['R'], 'uaR': rig.ua['R'], 'thR': rig.th['R']}[bn]
        lines.append('%s best=%s empty=%s bonehead=%s' % (bn, best, tuple(round(c, 3) for c in e.matrix_world.translation), tuple(round(c, 3) for c in (rig.arm.matrix_world @ pb.head))))
    open(os.path.join(out, 'dbg.txt'), 'w').write(chr(10).join(lines)); sys.exit(0)
if len(argv) > 2 and argv[2] == 'axes':
    rig.show_weapon('none')
    for nm, setup in (('rest', lambda: None), ('armR', lambda: setattr(rig.ua['R'], 'rotation_euler', (1.57, 0, 0))), ('armL_fa', lambda: (setattr(rig.ua['L'], 'rotation_euler', (0.8, 0, 0)), setattr(rig.fa['L'], 'rotation_euler', (0.9, 0, 0)))), ('knee', lambda: setattr(rig.sn['L'], 'rotation_euler', (-1.0, 0, 0)))):
        for e in (rig.ua['L'], rig.ua['R'], rig.fa['L'], rig.fa['R'], rig.sn['L']): e.rotation_euler = (0, 0, 0)
        rig.hips.location = (0, 0, 0.86); setup(); rig.facing(math.radians(DIRS['E'])); rig.sync_bones()
        sc.render.filepath = os.path.join(out, 'ax_%s.png' % nm); bpy.ops.render.render(write_still=True)
    sys.exit(0)
CLIPS = {'idle': (8, lambda i, n: dict(base, t=i / n * 2 * math.pi / 3 * 1.0, amp=0.0)),
         'walk': (8, lambda i, n: dict(base, phase=i / n * 2 * math.pi, amp=(0.7 if zombie else 1.0), t=i))}
t0 = time.time(); count = 0
for clip, (n, fn) in CLIPS.items():
    for d, ang in DIRS.items():
        rig.facing(math.radians(ang))
        for i in range(n):
            path = os.path.join(out, '%s_%s_%02d.png' % (clip, d, i))
            if os.path.exists(path): continue
            rig.pose(fn(i, n)); rig.facing(math.radians(ang))
            sc.render.filepath = path; bpy.ops.render.render(write_still=True); count += 1
open(os.path.join(out, 'done.txt'), 'w').write('%d frames in %.1fs' % (count, time.time() - t0))
