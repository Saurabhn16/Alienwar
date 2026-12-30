"""Builds the drone that Arcmantle throws up, from Lanzaman's "JA-DRONE" (CC Attribution).

blender -b --factory-startup -P drone.py -- <drone.glb> <out.glb>
Thinned out for the game, centred, about 0.6 m tall, and its blue lights turned amber.
"""
import bpy, sys
import numpy as np
from mathutils import Vector, Matrix
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=SRC); parts = [o for o in scene.objects if o.type == "MESH" and not o.name.startswith("Ico")]
for o in parts: o.data = o.data.copy(); o.data.transform(o.matrix_world); o.parent = None; o.animation_data_clear(); o.matrix_world = Matrix()
P = [v.co for o in parts for v in o.data.vertices]; lo, hi = (Vector([f(p[i] for p in P) for i in range(3)]) for f in (min, max)); fit = Matrix.Scale(.62 / (hi.z - lo.z), 4) @ Matrix.Translation(-(lo + hi) / 2)
for o in parts:
    o.data.transform(fit); m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, 1500 / len(o.data.polygons)); bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.ops.object.modifier_apply(modifier="d")
for i in bpy.data.images:
    if not i.size[0]: continue
    i.scale(512, 512); a = np.array(i.pixels[:], np.float32).reshape(-1, 4); blue = (a[:, 2] > a[:, 0] * 1.5) & (a[:, 2] > .35) & (a[:, 2] - a[:, 0] > .22) & ~((a[:, 2] > .9) & (a[:, 0] < .7) & (a[:, 1] < .7) & (np.abs(a[:, 0] - a[:, 1]) < .1)); print("IMG", i.name, int(blue.sum()))
    if blue.sum() > 0 and blue.mean() < .2: a[blue] = np.stack([np.clip(a[blue, 2] * 1.05, 0, 1), a[blue, 2] * .55, a[blue, 2] * .12, a[blue, 3]], -1)
    i.pixels[:] = a.ravel(); i.pack()
for o in list(scene.objects):
    if o not in parts: bpy.data.objects.remove(o)
bpy.ops.object.select_all(action="SELECT"); bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); print("TRIS", sum(len(p.vertices) - 2 for p in parts[0].data.polygons), [m.name for m in parts[0].data.materials], "faces", tuple(round(x, 2) for x in parts[0].dimensions)); parts[0].name = "drone"
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_animations=False)
