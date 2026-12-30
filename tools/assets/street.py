"""Builds the abandoned street from Poly Haven's modular facade kits (CC0).

blender -b --factory-startup -P street.py -- <polyhaven folder> <out folder>
Game space is x right, y up, z towards the south; Blender space is (x, -z, y).
Buildings must match STREET in shared/src/world.ts.
"""
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector, Matrix, noise

KIT, OUT = sys.argv[-2], sys.argv[-1]
R = random.Random(16)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# x, z, width, depth, floors, kit, side facing the street, blown-out corner (bay, floor) or None
BUILDINGS = [
    (-25.5, -35.5, 15, 9, 4, "A", 0, None), (-7.5, -35.5, 15, 9, 3, "F", 0, (3.6, 2.4)), (6, -35.5, 12, 9, 4, "A", 0, None), (22.5, -35.5, 15, 9, 3, "F", 0, None),
    (-18, -17, 12, 6, 3, "F", 2, None), (-4.5, -17, 9, 6, 4, "A", 2, None), (16.5, -17, 15, 6, 3, "A", 2, (0.5, 2.3)),
]
KITS = {"A": "modular_urban_apartments_facade", "F": "modular_factory_facade"}

pieces = {}
for key, folder in KITS.items():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{KIT}/{folder}/{folder}.gltf")
    for o in set(bpy.data.objects) - before:
        if o.type == "MESH":
            pieces[key, o.name.split(".")[0].replace(folder + "_", "")] = o.data
        o.hide_render = True
SUFFIX = {"A": "", "F": ""}

def mat(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)

def lighten(mesh, name):
    """Kit walls are dense flat grids; frames carry more bevels than a game needs."""
    m = mesh.copy()
    bm = bmesh.new(); bm.from_mesh(m)
    if name.startswith(("wall", "dado", "base", "cornice")):
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.5), verts=bm.verts, edges=bm.edges, delimit={"UV", "MATERIAL"})
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(m); bm.free()
    if name.startswith(("window", "door", "crown")):
        o = bpy.data.objects.new("t", m); scene.collection.objects.link(o)
        mod = o.modifiers.new("d", "DECIMATE"); mod.ratio = 0.42
        m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
    return m

light = {}
placed = []
def put(kit, name, frame, x, y, dense=False, noglass=False):
    src = pieces.get((kit, name))
    if src is None: return False
    k = (kit, name, dense)
    if k not in light: light[k] = src.copy() if dense else lighten(src, name)
    m = light[k]
    if noglass:
        m = m.copy(); bm = bmesh.new(); bm.from_mesh(m)
        glass = {i for i, s in enumerate(m.materials) if "glass" in s.name}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in glass], context="FACES")
        bm.to_mesh(m); bm.free()
    o = bpy.data.objects.new(name, m)
    o.matrix_world = frame @ Matrix.Translation((x, 0, y))
    scene.collection.objects.link(o); placed.append(o)
    return o

def box(material, frame, x, y, z, w, h, d, roll=0, yaw=0):
    """Box in facade space: x along the wall, y up, z outwards."""
    m = bpy.data.meshes.new(material); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    uv = bm.loops.layers.uv.new("UVMap"); s = Vector((w, d, h))
    for f in bm.faces:
        a = max(range(3), key=lambda i: abs(f.normal[i])); u, v = [(1, 2), (0, 2), (0, 1)][a]
        for l in f.loops: l[uv].uv = (l.vert.co[u] * s[u] / 3 + x * .37, l.vert.co[v] * s[v] / 3)
    for v_ in bm.verts: v_.co = Vector(v_.co) * s
    bm.to_mesh(m); bm.free(); m.materials.append(mat(material))
    o = bpy.data.objects.new(material, m)
    o.matrix_world = frame @ Matrix.Translation((x, -z, y)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(roll, 4, "Y")
    scene.collection.objects.link(o); placed.append(o)
    return o

chunks = []
for i in range(12):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True)
    for v in bm.verts: v.co += noise.noise_vector(v.co * 1.7 + Vector((i * 9, 0, 0))) * .4
    bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=.35, verts=bm.verts, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces)
    chunks.append(bm)
def rubble(x, z, spread_x, spread_z, height, n, size=(.07, .34)):
    n *= 2
    """Heap of broken masonry in game coordinates."""
    for _ in range(n):
        a, b = R.gauss(0, .42), R.gauss(0, .42); k = max(0, 1 - math.hypot(a, b)); s = (size[0] + (size[1] - size[0]) * R.random() ** 2.2) * (.6 + .5 * k)
        m = bpy.data.meshes.new("rubble"); bm = R.choice(chunks).copy(); uv = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for l in f.loops: l[uv].uv = (l.vert.co.x * s * .8 + l.vert.co.z * .3, l.vert.co.y * s * .8 + l.vert.co.z * s * .5)
        bm.to_mesh(m); bm.free(); m.materials.append(mat(R.choice(["surf:rubble", "surf:concrete_wall_008", "surf:concrete_wall_008", "surf:concrete_wall_008", "surf:brick_wall_10"])))
        o = bpy.data.objects.new("rubble", m)
        o.matrix_world = Matrix.Translation((x + a * spread_x, -(z + b * spread_z), height * k * R.random() + s * .15)) @ R_rot() @ Matrix.Diagonal((s * R.uniform(.8, 1.7), s, s * R.uniform(.4, .9), 1))
        scene.collection.objects.link(o); placed.append(o)
def R_rot(): return Matrix.Rotation(R.uniform(0, 6.28), 4, "Z") @ Matrix.Rotation(R.uniform(-.5, .5), 4, "X")

def facade(cx, cz, w, d, floors, kit, side, front, blast):
    yaw = side * math.pi / 2; length = w if side % 2 == 0 else d; out = (d if side % 2 == 0 else w) / 2
    # Facade space: origin at the left foot of the wall seen from the front, x along it.
    frame = Matrix.Translation((cx, -cz, 0)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Translation((-length / 2, -out, 0))
    bays = round(length / 3); back = side == (front + 2) % 4; first = len(placed)
    style = R.choice(["01", "02", "03"]) if kit == "A" else R.choice(["01", "02"])
    shapes = {"A": ["centered_large", "centered_double", "centered_small"], "F": ["tall_large", "centered_large", "centered_medium"]}[kit]
    shape = [R.choice(shapes[:2])] * bays
    if bays > 2: shape[0] = shape[-1] = shapes[2]
    door = bays // 2
    for f in range(floors):
        y = f * 3; i = 0
        while i < bays:
            x = (i + 1) * 3; near = blast and side == front and abs(i + .5 - blast[0]) < 1.9 and abs(f + .5 - blast[1]) < 1.5
            wide = 1; opening = None
            if f == 0 and side == front:
                if kit == "F" and i == 0 and bays > 3: name, wide = "door_garage_centered_01", 2
                elif i == door: name = "door_centered_large_01"
                elif kit == "F" and i == bays - 1: name = "door_recessed_small_01"
                else: name = f"window_{'centered_large' if kit == 'F' else shape[i]}_{'02' if kit == 'F' else style}"
            elif f == 0 and side != front and i == 0 and back: name = "door_centered_small_01"
            elif (side != front and R.random() < .55): name = None
            else: name = f"window_{shape[i]}_{'04' if kit == 'F' and shape[i] == 'tall_large' and f == floors - 1 else ('02' if kit == 'F' and shape[i] == 'tall_large' else style)}"
            x = (i + wide) * 3
            if name is None: put(kit, "wall_standard_standard_01", frame, x, y, near)
            else:
                if not put(kit, "wall_" + name, frame, x, y, near): raise SystemExit("missing wall_" + name)
                fate = R.random(); broken = name.startswith("window") and (fate < .45 or near)
                put(kit, name, frame, x, y, near, noglass=broken)
                if name.startswith("window"):
                    if .45 < fate < .6 and not near:
                        for b in range(4): box("wood", frame, x - 1.5 + R.uniform(-.06, .06), y + .85 + b * .43, .1, 2.3, .2, .035, R.uniform(-.1, .1))
                    # Curtains and blinds left hanging behind some panes
                    elif fate > .72: box("cloth", frame, x - 1.5 + R.choice([-.45, .45]), y + 1.5, -.3, .8, 1.7, .02, R.uniform(-.05, .05))
            if f == 0:
                n = "dado_" + (name or "")
                if not (name and name.startswith("door") and put(kit, n, frame, x, 0)) and not (name and name.startswith("door")): put(kit, "dado_standard_standard_01", frame, x, 0)
            for k in range(wide):
                if f and not near: put(kit, "cornice_standard_standard_01" if kit == "A" else "cornice01_standard_standard_01", frame, (i + k + 1) * 3, y - .1)
                if f == floors - 1 and not near: put(kit, "crown_standard_standard_01", frame, (i + k + 1) * 3, floors * 3 - (.1 if kit == "A" else .15))
            i += wide
        for x in (0.0, length):
            if not (near and False): put(kit, "wall_pier_standard_01", frame, x, y)
    # Dark rooms behind the openings
    if not (blast and side == front): box("dark", frame, length / 2, floors * 1.5, -.62, length - .7, floors * 3 - .1, .02)
    if blast and side == front:
        centre = frame @ Vector((blast[0] * 3, 0, blast[1] * 3)); radius = 3.1
        for o in placed[first:]:
            if o.name.startswith(("wood", "cloth", "dado")) or o.data.name.startswith("rubble"): continue
            m = o.data.copy(); o.data = m; bm = bmesh.new(); bm.from_mesh(m); dead = []
            for face in bm.faces:
                p = o.matrix_world @ face.calc_center_median(); r = radius * (1 + .38 * noise.noise(p * .8) + .22 * noise.noise(p * 2.7) + .1 * noise.noise(p * 7))
                if (p - centre).length < r: dead.append(face)
            bmesh.ops.delete(bm, geom=dead, context="FACES"); bm.to_mesh(m); bm.free()
        bx, by = blast[0] * 3, blast[1] * 3
        # Gutted rooms: floors, back wall, partitions, hanging bars
        for f in range(1, floors):
            box("surf:concrete_wall_008", frame, length / 2, f * 3 - .12, -1.9 - (.5 if f == int(blast[1]) else 0), length - .5, .24, 2.7)
        box("surf:damaged_plaster", frame, length / 2, floors * 1.5, -3.4, length - .5, floors * 3 - .2, .12)
        for k in range(bays + 1): box("surf:damaged_plaster", frame, max(.35, min(length - .35, k * 3)), floors * 1.5, -2, .16, floors * 3 - .3, 2.8)
        for k in range(16):
            a = R.uniform(0, 6.28); box("rust", frame, max(.3, min(length - .3, bx + math.cos(a) * 2.7)), min(floors * 3 - .2, by + math.sin(a) * 2.5), -.1 + R.uniform(-.2, .3), .028, R.uniform(.5, 1.1), .028, a + R.uniform(-.8, .8), R.uniform(-.5, .5))
        g = frame @ Vector((max(1.5, min(length - 1.5, bx)), -.15, 0)); rubble(g.x, -g.y, 2.4, .62, .75, 110)

for cx, cz, w, d, floors, kit, front, blast in BUILDINGS:
    for side in range(4): facade(cx, cz, w, d, floors, kit, side, front, blast)
    top = Matrix.Translation((cx, -cz, 0)); h = floors * 3
    box("surf:concrete_wall_008", top, 0, h + .02, 0, w - .1, .08, d - .1)
    for k in range(3): box("surf:concrete_wall_008", top, R.uniform(-w / 3, w / 3), h + .5, R.uniform(-d / 4, d / 4), R.uniform(.8, 2.4), R.uniform(.7, 1.7), R.uniform(.8, 1.8))

# Pavements with kerbs, broken here and there
for z0, z1, spans in ((-31, -28.7, [(-33, -18.2), (-14.8, 12.2), (14.8, 30)]), (-22.3, -20, [(-24, -12.2), (-8.8, 0), (9, 24)])):
    for a, b in spans:
        x = a
        while x < b - .1:
            n = min(b, x + R.uniform(1.4, 1.6))
            box("surf:concrete_pavement", Matrix(), (x + n) / 2, .0, (z0 + z1) / 2, n - x - .012, .07 + R.uniform(-.012, .012), z1 - z0, R.uniform(-.006, .006))
            x = n
        kerb = z1 + .09 if z0 < -25 else z0 - .09
        box("surf:concrete_wall_008", Matrix(), (a + b) / 2, .02, kerb, b - a, .15, .18)

for x, z, sx, sz, n in ((-16.6, -33.4, 1.1, .8, 50), (13.6, -36, 1, 1.4, 60), (-10.6, -15.4, 1, .9, 50), (28.8, -28.6, 1.6, .5, 30), (.8, -20.6, .8, .7, 30), (-31.6, -30.6, .9, .4, 26), (9, -30.7, 1.6, .25, 26)): rubble(x, z, sx, sz, .4, n, (.06, .26))

# Cables sagging across the road
for k in range(9):
    x = R.uniform(-30, 26); a, b = Vector((x, 20, R.uniform(7.2, 8.4))), Vector((x + R.uniform(-6, 6), 31, R.uniform(7, 8.6))); sag = R.uniform(.4, 1.3) * (3 if k == 4 else 1)
    pts = [a.lerp(b, t / 10) - Vector((0, 0, sag * 4 * (t / 10) * (1 - t / 10))) for t in range(11)]
    m = bpy.data.meshes.new("cable"); bm = bmesh.new(); bm.loops.layers.uv.new("UVMap"); rings = [[bm.verts.new(p + Vector((math.cos(q) * .017, 0, math.sin(q) * .017))) for q in (0, 2.1, 4.2)] for p in pts]
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(3): bm.faces.new((r0[j], r0[(j + 1) % 3], r1[(j + 1) % 3], r1[j]))
    bm.to_mesh(m); bm.free(); m.materials.append(mat("dark")); o = bpy.data.objects.new("cable", m); scene.collection.objects.link(o); placed.append(o)

# --- One mesh per material
bpy.ops.object.select_all(action="DESELECT")
for o in list(bpy.data.objects):
    if o not in placed: bpy.data.objects.remove(o)
for o in placed:
    if len(o.data.uv_layers): o.data.uv_layers[0].name = "UVMap"
    o.data = o.data.copy() if o.data.users > 1 else o.data
    o.select_set(True)
bpy.context.view_layer.objects.active = placed[0]
bpy.ops.object.join(); street = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply()
bm = bmesh.new(); bm.from_mesh(street.data)
# Undersides and outer faces nobody can reach
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < -.02], context="FACES"); bm.to_mesh(street.data); bm.free()
street.name = "street"; street.data.name = "street"
bpy.ops.mesh.separate(type="MATERIAL")
parts = [o for o in bpy.data.objects if o.type == "MESH"]
big = [o for o in parts if any(k in o.data.materials[0].name for k in ("plaster", "brick", "trim", "garage", "surf:")) and "doors" not in o.data.materials[0].name]
print("PARTS", [(o.data.materials[0].name, sum(len(p.vertices) - 2 for p in o.data.polygons)) for o in parts])

# --- Soft shadowing from the sky, baked once: walls share one map, the ground has its own
bpy.ops.object.select_all(action="DESELECT")
for o in big:
    o.data.uv_layers.new(name="ao"); o.data.uv_layers.active = o.data.uv_layers["ao"]; o.select_set(True)
bpy.context.view_layer.objects.active = big[0]
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0006, area_weight=0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")
ground_mesh = bpy.data.meshes.new("ground"); ground_mesh.from_pydata([(-35, 10, 0), (35, 10, 0), (35, 45, 0), (-35, 45, 0)], [], [(0, 1, 2, 3)])
uv = ground_mesh.uv_layers.new(name="ao"); [setattr(uv.data[i], "uv", c) for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)])]
ground = bpy.data.objects.new("ground", ground_mesh); scene.collection.objects.link(ground); ground_mesh.materials.append(mat("groundbake"))
images = {"walls": bpy.data.images.new("walls", 2048, 2048), "ground": bpy.data.images.new("ground", 2048, 1024)}
scene.render.engine = "CYCLES"; scene.cycles.samples = 48; scene.world = bpy.data.worlds.new("w"); scene.world.light_settings.distance = 6
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind; prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d_ in prefs.devices: d_.use = d_.type == kind
            scene.cycles.device = "GPU"; print("GPU", kind); break
    except TypeError: pass
def bake(objects, image, margin):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True); m = o.data.materials[0]; m.use_nodes = True; n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = image; m.node_tree.nodes.active = n; n.name = "BAKE"
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.bake(type="AO", margin=margin, use_clear=True)
    for o in objects: t = o.data.materials[0].node_tree.nodes; t.remove(t["BAKE"])
    image.filepath_raw = f"{OUT}/street_ao_{image.name}.png"; image.file_format = "PNG"; image.save()
bake(big, images["walls"], 3); bake([ground], images["ground"], 0)
bpy.data.objects.remove(ground)
for o in parts:
    o.data.uv_layers.active = o.data.uv_layers[0]; o.data.uv_layers[0].active_render = True
bpy.ops.export_scene.gltf(filepath=f"{OUT}/street.glb", export_format="GLB", export_animations=False, export_image_format="AUTO", export_vertex_color="NONE")
print("DONE")
