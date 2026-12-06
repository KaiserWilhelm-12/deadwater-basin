"""Shared iso camera + lighting (calibrated: 2:1 diamond, feet anchor at (48,96) of a 112x128 cell, rendered 2x)."""
import bpy, math
CW, CH = 112, 128; SS = 2; W, H = CW * SS, CH * SS; M = max(W, H); S = 45.255 * SS; ANCHOR = (56, 104)   # tall cell: 1.9 m figures + swinging limbs fit
def setup(sc):
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = M / S; cam.location = (10, -10, 8.165); cam.rotation_euler = (math.radians(60), 0, math.radians(45))
    cam.data.shift_y = (ANCHOR[1] * SS - H / 2) / M; cam.data.shift_x = (W / 2 - ANCHOR[0] * SS) / M * -1; cam.data.clip_start, cam.data.clip_end = 0.1, 100
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.2, 0.26, 0.31, 1); bg.inputs[1].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun); sun.data.energy = 1.9; sun.data.color = (1.0, 0.93, 0.82); sun.data.angle = math.radians(45); sun.rotation_euler = (math.radians(42), 0, math.radians(45))
    fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'SUN')); sc.collection.objects.link(fill); fill.data.energy = 0.8; fill.data.color = (0.6, 0.7, 0.9); fill.rotation_euler = (math.radians(55), 0, math.radians(225))
