import bpy, time, sys
sc = bpy.context.scene
engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
bpy.ops.mesh.primitive_cube_add()
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type='ORTHO'; cam.location=(5,-5,4); cam.rotation_euler=(1.0,0,0.785)
for eng in ('BLENDER_EEVEE','BLENDER_EEVEE_NEXT','BLENDER_WORKBENCH'):
    if eng not in engines: continue
    sc.render.engine = eng
    sc.render.resolution_x = sc.render.resolution_y = 96
    sc.render.film_transparent = True
    sc.render.filepath = 'C:/Deadwater/blender/_probe_%s.png' % eng
    t=time.time()
    try:
        bpy.ops.render.render(write_still=True)
        open('C:/Deadwater/blender/_probe.txt','a').write('%s ok %.2fs\n' % (eng, time.time()-t))
    except Exception as e:
        open('C:/Deadwater/blender/_probe.txt','a').write('%s FAIL %s\n' % (eng, e))
open('C:/Deadwater/blender/_probe.txt','a').write('engines %s\n' % engines)
