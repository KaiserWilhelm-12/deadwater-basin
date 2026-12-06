"""blender-launcher -b -P mpfb_build.py -- <name>   Builds a dressed, rigged MPFB human and saves blender/chars/<name>.blend (+ T-pose preview)."""
import bpy, sys, os, math, traceback
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from mpfb_chars import CAST
name = sys.argv[sys.argv.index('--') + 1]; spec = CAST[name]; log = []

def srgb(c): return tuple(((v / 255 + 0.055) / 1.055) ** 2.4 if v / 255 > 0.04045 else v / 255 / 12.92 for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255)) + (1.0,)

def tint(obj, hexcol, strength=1.0):
    for slot in obj.material_slots:
        m = slot.material
        if not m or not m.use_nodes: continue
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.type == 'BSDF_PRINCIPLED':
                inp = n.inputs['Base Color']; mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'COLOR'
                mix.inputs['Factor'].default_value = strength; mix.inputs['B'].default_value = srgb(hexcol)
                if inp.links:
                    src = inp.links[0].from_socket; nt.links.remove(inp.links[0]); nt.links.new(src, mix.inputs['A'])
                else: mix.inputs['A'].default_value = inp.default_value
                nt.links.new(mix.outputs['Result'], inp)

try:
    bpy.ops.preferences.addon_enable(module='bl_ext.blender_org.mpfb')
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.assetservice import AssetService
    def find(stem, sub):
        for p in (AssetService.list_mhclo_assets(sub) if sub != 'skins' else AssetService.list_mhmat_assets(sub)):
            if p.stem == stem: return str(p)
        raise FileNotFoundError('%s/%s' % (sub, stem))
    h = HumanService.create_human(macro_detail_dict=spec['macros'])
    HumanService.set_character_skin(find(spec['skin'], 'skins'), h, skin_type='MAKESKIN')
    if spec.get('skin_tint'): tint(h, spec['skin_tint'], 0.85)
    rig = HumanService.add_builtin_rig(h, 'game_engine'); log.append('rig %s' % rig.name)
    objs = {'body': h}
    objs['eyes'] = HumanService.add_mhclo_asset(find('low-poly', 'eyes'), h, asset_type='Eyes')
    if spec.get('brows'): objs['brows'] = HumanService.add_mhclo_asset(find(spec['brows'], 'eyebrows'), h, asset_type='Eyebrows')
    if spec.get('lashes'): objs['lashes'] = HumanService.add_mhclo_asset(find(spec['lashes'], 'eyelashes'), h, asset_type='Eyelashes')
    if spec.get('hair'): objs['hair'] = HumanService.add_mhclo_asset(find(spec['hair'], 'hair'), h, asset_type='Hair')
    for stem, col in spec['clothes']:
        o = HumanService.add_mhclo_asset(find(stem, 'clothes'), h, asset_type='Clothes'); objs[stem] = o
        if col: tint(o, col)
    log.append('objects: ' + ', '.join('%s(%d)' % (k, len(v.data.vertices)) for k, v in objs.items()))
    log.append('parents: ' + ', '.join('%s->%s' % (k, v.parent.name if v.parent else None) for k, v in objs.items()))
    log.append('dims %s' % (tuple(round(x, 2) for x in h.dimensions),))
    os.makedirs(os.path.join(HERE, 'chars'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'chars', name + '.blend'))
    # T-pose preview
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = 480, 640; sc.render.film_transparent = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.37, 0.36, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.4
    cam.location = (0, -6, 0.85); cam.rotation_euler = (math.radians(90), 0, 0)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sc.collection.objects.link(sun); sun.rotation_euler = (0.7, 0, -0.5); sun.data.energy = 2.2
    sc.render.filepath = os.path.join(HERE, 'chars', name + '_tpose.png'); bpy.ops.render.render(write_still=True)
except Exception:
    log.append(traceback.format_exc())
open(os.path.join(HERE, 'chars', name + '_build.txt'), 'w').write('\n'.join(log))
