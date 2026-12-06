import bpy, sys
bpy.ops.wm.open_mainfile(filepath=r'C:\Deadwater\blender\chars\marlow.blend')
rig = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]; L = ['rig %s loc=%s rot=%s scale=%s' % (rig.name, tuple(rig.location), tuple(rig.rotation_euler), tuple(rig.scale))]
for b in rig.data.bones:
    if any(k in b.name for k in ('index', 'middle', 'ring', 'pinky', 'thumb', 'twist', 'corrective', 'ik_', 'weapon')): continue
    m = b.matrix_local; L.append('%s parent=%s head=%s tail=%s x=%s y=%s z=%s' % (b.name, b.parent.name if b.parent else None, tuple(round(v, 3) for v in b.head_local), tuple(round(v, 3) for v in b.tail_local), tuple(round(v, 2) for v in m.col[0][:3]), tuple(round(v, 2) for v in m.col[1][:3]), tuple(round(v, 2) for v in m.col[2][:3])))
L.append('mesh objects: ' + ', '.join('%s:%s:%s' % (o.name, o.parent.name if o.parent else None, [m.type for m in o.modifiers]) for o in bpy.data.objects if o.type == 'MESH'))
open(r'C:\Deadwater\blender\dump.txt', 'w').write('\n'.join(L))
