import bpy, os, traceback, math
out = r'C:\Deadwater\blender\mpfb_probe.txt'; lines = []
try:
    bpy.ops.preferences.addon_enable(module='bl_ext.blender_org.mpfb')
    P = 'bl_ext.blender_org.mpfb.'
    from bl_ext.blender_org.mpfb.services.humanservice import HumanService
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService
    from bl_ext.blender_org.mpfb.services.assetservice import AssetService
    d = TargetService.get_default_macro_info_dict(); lines.append('default macros: ' + str(d))
    for t in ('skins', 'clothes', 'hair', 'eyes', 'eyebrows', 'eyelashes', 'teeth', 'rigs'):
        try: lines.append('%s: %d' % (t, len(AssetService.get_asset_list(t) if hasattr(AssetService, 'get_asset_list') else [])))
        except Exception as e: lines.append('%s: err %s' % (t, e))
    h = HumanService.create_human(macro_detail_dict=d)
    lines.append('human %s verts=%d dims=%s' % (h.name, len(h.data.vertices), tuple(round(x, 2) for x in h.dimensions)))
    rig = HumanService.add_builtin_rig(h, 'game_engine'); lines.append('rig: %s bones=%d' % (rig.name, len(rig.data.bones)))
    lines.append('bones sample: ' + ', '.join(b.name for b in list(rig.data.bones)[:40]))
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = sc.render.resolution_y = 512
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (0, -4, 0.9); cam.rotation_euler = (math.radians(90), 0, 0)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sc.collection.objects.link(sun); sun.rotation_euler = (0.8, 0, 0.5); sun.data.energy = 3
    sc.render.filepath = r'C:\Deadwater\blender\mpfb_probe.png'; bpy.ops.render.render(write_still=True)
except Exception:
    lines.append(traceback.format_exc())
open(out, 'w').write('\n'.join(lines))
