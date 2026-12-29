"""Makes the pieces the rest of the city is put together from at run time (client/src/world/kit.ts).

blender -b --factory-startup -P kit.py -- <polyhaven folder> <out folder> [kit|sky]
Writes kit.glb (no textures: the game takes them from street.glb) or the two skyline facade pictures.
A bay is 3 m wide and high; its origin is the lower left corner seen from the street, x to the right, y inwards.
"""
import bpy, bmesh, sys, math, random
from mathutils import Vector, Matrix, noise
KIT, OUT, JOB = sys.argv[-3:]
R = random.Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
KITS = {"A": "modular_urban_apartments_facade", "F": "modular_factory_facade"}
src = {}
for k, folder in KITS.items():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{KIT}/{folder}/{folder}.gltf")
    for o in set(bpy.data.objects) - before:
        if o.type == "MESH": src[k, o.name.split(".")[0].replace(folder + "_", "")] = o.data
        o.hide_render = True
def mat(n): return bpy.data.materials.get(n) or bpy.data.materials.new(n)

def light(mesh, name):
    m = mesh.copy(); bm = bmesh.new(); bm.from_mesh(m)
    if name.startswith(("wall", "dado", "base", "cornice")):
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.5), verts=bm.verts, edges=bm.edges, delimit={"UV", "MATERIAL"})
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(m); bm.free()
    if name.startswith(("window", "door", "crown")):
        o = bpy.data.objects.new("t", m); scene.collection.objects.link(o); o.modifiers.new("d", "DECIMATE").ratio = .42
        m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    return m

made = []
def obj(mesh, at=Matrix()):
    o = bpy.data.objects.new("p", mesh); o.matrix_world = at; scene.collection.objects.link(o); return o
def piece(name, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.data = o.data.copy(); o.data.uv_layers[0].name = "UVMap"
        for l in list(o.data.uv_layers)[1:]: o.data.uv_layers.remove(l)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(); o.name = o.data.name = name; made.append(o); return o
def kit(k, n, at=Matrix(), dense=False): return obj(src[k, n].copy() if dense else light(src[k, n], n), at)
def box(material, x, y, z, w, d, h, turn=Matrix(), tile=3, cuts=0):
    m = bpy.data.meshes.new("b"); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); s = Vector((w, d, h))
    if cuts: bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=cuts, use_grid_fill=True)
    for v in bm.verts: v.co = Vector(v.co) * s
    uv = bm.loops.layers.uv.new("UVMap"); bm.normal_update()
    for f in bm.faces:
        a = max(range(3), key=lambda i: abs(f.normal[i])); u, v = [(1, 2), (0, 2), (0, 1)][a]
        for l in f.loops: l[uv].uv = ((l.vert.co[u] + x) / tile, (l.vert.co[v] + z) / tile)
    bm.to_mesh(m); bm.free(); m.materials.append(mat(material)); return obj(m, Matrix.Translation((x, y, z)) @ turn)

AW = [f"window_centered_{s}_{v}" for s in ("large", "double", "small") for v in ("01", "02", "03")]
FW = ["window_tall_large_02", "window_tall_large_04", "window_centered_large_02", "window_centered_medium_02"]
right = Matrix.Translation((3, 0, 0))

chunks = []
for i in range(6):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True)
    for v in bm.verts: v.co += noise.noise_vector(v.co * 1.7 + Vector((i * 9, 0, 0))) * .4
    bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=.4, verts=bm.verts, edges=bm.edges); bmesh.ops.triangulate(bm, faces=bm.faces); chunks.append(bm)
def chunk(material, s, at):
    m = bpy.data.meshes.new("c"); bm = R.choice(chunks).copy(); uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for l in f.loops: l[uv].uv = (l.vert.co.x * .4 + l.vert.co.z * .3, l.vert.co.y * .4 + l.vert.co.z * .2)
    bm.to_mesh(m); bm.free(); m.materials.append(mat(material))
    return obj(m, at @ Matrix.Rotation(R.uniform(0, 6.28), 4, "Z") @ Matrix.Rotation(R.uniform(-.5, .5), 4, "X") @ Matrix.Diagonal((s * R.uniform(.8, 1.7), s, s * R.uniform(.4, .9), 1)))
MASONRY = ["surf:rubble", "surf:concrete_wall_008", "surf:brick_wall_10"]

if JOB == "kit":
    for k, wins, doors in (("A", AW, ["door_centered_large_01", "door_centered_small_01"]), ("F", FW, ["door_centered_large_01", "door_centered_small_01", "door_recessed_small_01", "door_garage_centered_01"])):
        for n in wins: piece(f"{k}_{n}", [kit(k, "wall_" + n, right), kit(k, n, right)])
        for n in doors:
            at = Matrix.Translation((6, 0, 0)) if "garage" in n else right
            piece(f"{k}_{n}", [kit(k, "wall_" + n, at), kit(k, n, at), kit(k, "dado_" + n.replace("door_garage", "garage"), at)])
        piece(f"{k}_wall", [kit(k, "wall_standard_standard_01", right)])
        piece(f"{k}_pier", [kit(k, "wall_pier_standard_01")])
        piece(f"{k}_dado", [kit(k, "dado_standard_standard_01", right)])
        piece(f"{k}_cornice", [kit(k, "cornice_standard_standard_01" if k == "A" else "cornice01_standard_standard_01", right)])
        piece(f"{k}_crown", [kit(k, "crown_standard_standard_01", right)])
        # A bay that took a shell: torn wall, bent bars and the gutted room behind it
        for j in range(2):
            w = kit(k, "wall_standard_standard_01", right, True); bpy.ops.object.select_all(action="DESELECT"); w.select_set(True); bpy.context.view_layer.objects.active = w; bpy.ops.object.transform_apply()
            bm = bmesh.new(); bm.from_mesh(w.data); c = Vector((1.5, 0, 1.55)); off = Vector((j * 5 + (k == "F") * 11, 3, 0))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median() - c).length < 1.22 * (1 + .42 * noise.noise(f.calc_center_median() * 1.1 + off) + .3 * noise.noise(f.calc_center_median() * 3.5 + off))], context="FACES")
            # Rough thickness around the hole
            rim = [e for e in bm.edges if e.is_boundary and all(.05 < v.co.x < 2.95 and .05 < v.co.z < 2.95 for v in e.verts)]
            ext = bmesh.ops.extrude_edge_only(bm, edges=rim)["geom"]
            for v in ext:
                if isinstance(v, bmesh.types.BMVert): v.co += Vector((0, .3, 0)) + (v.co - c) * R.uniform(-.1, .05)
            bmesh.ops.recalc_face_normals(bm, faces=[f for f in ext if isinstance(f, bmesh.types.BMFace)]); bm.to_mesh(w.data); bm.free()
            rest = [box("surf:concrete_wall_008", 1.5, 1.3, .06, 2.98, 2, .12), box("surf:concrete_wall_008", 1.5, 1.3, 2.94, 2.98, 2, .12), box("surf:damaged_plaster", 1.5, 2.3, 1.5, 2.98, .08, 3), box("surf:damaged_plaster", .04, 1.3, 1.5, .06, 2, 3), box("surf:damaged_plaster", 2.96, 1.3, 1.5, .06, 2, 3)]
            for _ in range(7):
                a = R.uniform(0, 6.28); rest.append(box("rust", 1.5 + math.cos(a) * 1.1, .12, 1.55 + math.sin(a) * 1.1, .025, .025, R.uniform(.4, .9), Matrix.Rotation(R.uniform(-.6, .6), 4, "X") @ Matrix.Rotation(-a + 1.57 + R.uniform(-.7, .7), 4, "Y")))
            for _ in range(12): rest.append(chunk(R.choice(MASONRY), R.uniform(.1, .3), Matrix.Translation((R.uniform(.5, 2.5), R.uniform(.2, 1.4), .18))))
            piece(f"{k}_blast_{j}", [w] + rest)

    # --- Ruins: x along the wall, centred; must match the 3 m high obstacles in shared/src/world.ts
    for idx, (length, thick, k, wins) in enumerate([(8, 1, "F", FW[2:]), (10, 1, "A", AW), (12, 2, "F", FW[2:]), (10, 2, "A", AW)]):
        top = lambda x, i=idx: 3.15 + max(-.12, .95 * noise.noise(Vector((x * .55 + i * 20, 0, 1))) + .4 * noise.noise(Vector((x * 1.9 + i * 20, 5, 1))) + .35)
        parts = []; n = math.ceil(length / 3)
        def clip(o, x0, x1, crumble):
            bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.transform_apply()
            bm = bmesh.new(); bm.from_mesh(o.data)
            for co, no in ((x0, -1), (x1, 1)): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(co, 0, 0), plane_no=(no, 0, 0), clear_outer=True)
            if crumble:
                for q in range(int(length / .5) + 1):  # cut the top along short straight breaks
                    a, b = -length / 2 + q * .5, -length / 2 + q * .5 + .5; pa, pb = Vector((a, 0, top(a))), Vector((b, 0, top(b))); d = (pb - pa).normalized(); no = Vector((-d.z, 0, d.x))
                    for px in (a, b): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(px, 0, 0), plane_no=(1, 0, 0))
                    f = [f for f in bm.faces if a < f.calc_center_median().x < b]; g = list({v for x in f for v in x.verts}) + list({e for x in f for e in x.edges}) + f
                    bmesh.ops.bisect_plane(bm, geom=g, plane_co=pa, plane_no=no)
                # Only faces go: points are shared with the next length of wall
                def crest(x): j = max(0, min(int(length / .5) - 1, int((x + length / 2) / .5))); a = -length / 2 + j * .5; t = (x - a) / .5; return top(a) * (1 - t) + top(a + .5) * t
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z > crest(f.calc_center_median().x) + 1e-4], context="FACES")
            bm.to_mesh(o.data); bm.free()
        for face in (0, 1):
            turn = Matrix.Rotation(math.pi * face, 4, "Z") @ Matrix.Translation((-n * 1.5, -thick / 2, 0))
            for b in range(n):
                here = turn @ Matrix.Translation((b * 3 + 3, 0, 0)); w = R.choice(wins)
                for o in [kit(k, "wall_" + w, here), kit(k, w, here), kit(k, "dado_standard_standard_01", here)]: parts.append(o)
                for o in parts[-3:]: clip(o, -length / 2, length / 2, False)
                up = kit(k, "wall_standard_standard_01", here @ Matrix.Translation((0, 0, 3))); clip(up, -length / 2, length / 2, True); parts.append(up)
        # Bricked-up core with a broken crest
        core = box("surf:brick_wall_10", 0, 0, 2.1, length - .03, thick - .5, 4.2, tile=1.7); clip(core, -length / 2, length / 2, True); parts.append(core)
        q = int(length / .25); m = bpy.data.meshes.new("crest"); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); rows = []
        for i in range(q + 1):
            x = -length / 2 + i * length / q; j = min(int((x + length / 2) / .5), int(length / .5) - 1); a = -length / 2 + j * .5; t = (x - a) / .5; z = top(a) * (1 - t) + top(a + .5) * t
            rows.append([bm.verts.new((x, y * thick, z + (0 if abs(y) == .5 else R.uniform(-.02, .16)))) for y in (-.5, -.3, -.1, .1, .3, .5)])
        for a, b in zip(rows, rows[1:]):
            for c in range(5):
                f = bm.faces.new((a[c], b[c], b[c + 1], a[c + 1]))
                for l in f.loops: l[uv].uv = (l.vert.co.x / 1.7, l.vert.co.y / 1.7)
        # Ends of the wall
        for s in (0, -1):
            f = bm.faces.new([bm.verts.new((rows[s][0].co.x, -thick / 2, 0))] + [bm.verts.new(v.co) for v in rows[s]] + [bm.verts.new((rows[s][0].co.x, thick / 2, 0))])
            if s == -1: f.normal_flip()
            for l in f.loops: l[uv].uv = (l.vert.co.y / 1.7, l.vert.co.z / 1.7)
        bmesh.ops.triangulate(bm, faces=bm.faces); bm.normal_update(); bm.to_mesh(m); bm.free(); m.materials.append(mat("surf:brick_wall_10")); parts.append(obj(m))
        for _ in range(int(length * 14)):
            s = R.choice((-1, 1)); d = R.random() ** 1.6 * .5; z = R.uniform(.07, .26) * (1.1 - d); parts.append(chunk(R.choice(MASONRY), z, Matrix.Translation((R.uniform(-.5, .5) * length, s * (thick / 2 + d), z * .3 + max(0, .3 - d) * R.random()))))
        for _ in range(int(length)):
            x = R.uniform(-.48, .48) * length; parts.append(box("rust", x, R.uniform(-.3, .3) * thick, top(x) + .15, .022, .022, R.uniform(.4, .9), Matrix.Rotation(R.uniform(-.5, .5), 4, "X") @ Matrix.Rotation(R.uniform(-.5, .5), 4, "Y")))
        piece(f"ruin_{idx}", parts)

    # Rubble against a wall: x along it, y < 0 towards the street, no deeper than 0.6 m
    for i in range(3):
        parts = []
        for _ in range(70):
            x, d = R.gauss(0, .55), R.random() ** 1.5 * .55; k = max(0, 1 - abs(x) / 1.7) * (1 - d); s = R.uniform(.06, .3) * (.5 + .6 * k); parts.append(chunk(R.choice(MASONRY + ["surf:concrete_wall_008"]), s, Matrix.Translation((x, -d, k * .55 * R.random() + s * .2))))
        for _ in range(3): parts.append(box("wood", R.uniform(-1, 1), -.3, .3, R.uniform(.7, 1.5), .12, .03, Matrix.Rotation(R.uniform(-.5, .5), 4, "Z") @ Matrix.Rotation(R.uniform(-.4, .4), 4, "Y")))
        piece(f"rubble_{i}", parts)
    for i in range(4): R.seed(50 + i); piece(f"chunk_{i}", [chunk(MASONRY[i % 3], 1, Matrix())])

    # Rooftop water tank
    parts = []
    for i in range(18):
        a = i / 18 * math.tau; parts.append(box("wood", math.cos(a) * 1.05, math.sin(a) * 1.05, 3.05, .05, .365, 2.1 + R.uniform(-.03, .03), Matrix.Rotation(a, 4, "Z")))
    def ring(material, r0, z0, r1, z1, seg=18):
        m = bpy.data.meshes.new("r"); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); v = [[bm.verts.new((math.cos(i / seg * math.tau) * r, math.sin(i / seg * math.tau) * r, z)) for i in range(seg)] for r, z in ((r0, z0), (r1, z1))]
        for i in range(seg):
            f = bm.faces.new((v[0][i], v[0][(i + 1) % seg], v[1][(i + 1) % seg], v[1][i]))
            for l, c in zip(f.loops, ((0, 0), (.4, 0), (.4, .6), (0, .6))): l[uv].uv = c
        bm.to_mesh(m); bm.free(); m.materials.append(mat(material)); return obj(m)
    parts += [ring("rust", 1.09, z, 1.09, z + .05) for z in (2.2, 2.7, 3.2, 3.7)] + [ring("surf:rusty_painted_metal", 1.25, 4.05, .06, 4.85), ring("surf:rusty_painted_metal", .02, 2, 1.1, 2)]
    for x in (-.75, .75):
        for y in (-.75, .75): parts.append(box("rust", x, y, 1, .1, .1, 2))
        parts += [box("rust", x, 0, 1, .05, .05, 2.3, Matrix.Rotation(s * .85, 4, "X")) for s in (-1, 1)] + [box("rust", 0, x, 1, .05, .05, 2.3, Matrix.Rotation(s * .85, 4, "Y")) for s in (-1, 1)] + [box("rust", x, 0, 1.95, .12, 2, .1)]
    piece("water_tank", parts)

    # --- The thing that came down on the city: a ribbed hull, 78 m long, opened up along one side. Stands upright; the game leans it.
    m = bpy.data.meshes.new("hull"); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); SEG, ROWS = 36, 150; rows = []
    for j in range(ROWS + 1):
        t = j / ROWS; z = t * 78; r = 7.2 * (1 - t) ** .72 * (.82 + .18 * math.sin(t * 5 + 1.2)) + .25; row = []
        rib = max(0, math.cos(t * 78 / 3.9 * math.tau)) ** 6
        for i in range(SEG):
            a = i / SEG * math.tau + t * 1.4; plate = (int(i / 4) * 7 + int(z / 3.9) * 13) % 5 / 5; seam = i % 4 == 0; k = 1 + .10 * rib + .05 * plate - .05 * seam + .1 * (abs(math.cos(a * 1.5 - t * 2)) ** 8)
            k *= 1 + .06 * noise.noise(Vector((math.cos(a) * 2, math.sin(a) * 2, z * .15))); row.append(bm.verts.new((math.cos(a) * r * k, math.sin(a) * r * k * .72, z)))
        rows.append(row)
    for j in range(ROWS):
        for i in range(SEG):
            c = (rows[j][i].co + rows[j + 1][(i + 1) % SEG].co) / 2; ang = math.atan2(c.y, c.x)
            if abs(ang + 1.2) < .42 + .3 * noise.noise(c * .22) and 14 < c.z < 52 + 6 * noise.noise(c * .3): continue
            f = bm.faces.new((rows[j][i], rows[j][(i + 1) % SEG], rows[j + 1][(i + 1) % SEG], rows[j + 1][i]))
            for l, (u, v) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): l[uv].uv = (u / 6, v / 8)
    bm.to_mesh(m); bm.free(); m.materials.append(mat("hull")); parts = [obj(m)]
    for z in range(16, 52, 4): parts += [box("hull", 0, 0, z, 8.4 * (1 - z / 78) ** .72 * 1.4, 7 * (1 - z / 78) ** .72, .35), box("hull", 0, 1, z + 2, .5, .5, 4)]
    for i in range(16):
        t = R.uniform(.15, .8); a = R.uniform(0, 6.28); r = 7.2 * (1 - t) ** .72; L = R.uniform(3, 7) * (1 - t * .5); m = bpy.data.meshes.new("fin"); bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
        bmesh.ops.create_cone(bm, segments=4, radius1=L * .16, radius2=.03, depth=L, cap_ends=False); bm.to_mesh(m); bm.free(); m.materials.append(mat("hull"))
        parts.append(obj(m, Matrix.Translation((math.cos(a) * r, math.sin(a) * r * .72, t * 78)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(.65, 4, "Y") @ Matrix.Diagonal((.35, 1, 1, 1)) @ Matrix.Translation((0, 0, L / 2))))
    piece("spire", parts)

    for o in list(bpy.data.objects):
        if o not in made: bpy.data.objects.remove(o)
    for m in bpy.data.materials: m.use_nodes = False
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/kit.glb", export_format="GLB", export_image_format="NONE", export_animations=False, export_vertex_color="NONE")
    print("DONE", len(made), sum(len(p.vertices) - 2 for o in made for p in o.data.polygons))
else:
    # Five bays by four storeys, seen straight on, for buildings too far away to be modelled
    keep = []
    for k, x0 in (("A", 0), ("F", 40)):
        for f in range(4):
            for b in range(5):
                at = Matrix.Translation((x0 + b * 3 + 3, 0, f * 3)); n = R.choice([AW[0], AW[1], AW[3]] if k == "A" else [FW[0], FW[2], FW[2]]); broken = R.random() < .45
                for q in ("wall_" + n, n, "cornice_standard_standard_01" if k == "A" else "cornice01_standard_standard_01"):
                    o = kit(k, q, at, True); keep.append(o)
                    if q == n and broken:
                        bm = bmesh.new(); bm.from_mesh(o.data); g = {i for i, m in enumerate(o.data.materials) if "glass" in m.name}; bmesh.ops.delete(bm, geom=[x for x in bm.faces if x.material_index in g], context="FACES"); bm.to_mesh(o.data); bm.free()
        keep.append(box("dark", x0 + 7.5, .7, 6, 15, .05, 12))
    for n, c in (("dark", (.012, .012, .012, 1)),): mat(n).use_nodes = True; mat(n).node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = c
    for m in bpy.data.materials:
        if "glass" in m.name: m.use_nodes = True; m.node_tree.nodes.clear(); a = m.node_tree.nodes.new("ShaderNodeOutputMaterial"); b = m.node_tree.nodes.new("ShaderNodeEmission"); b.inputs[0].default_value = (.035, .045, .05, 1); m.node_tree.links.new(b.outputs[0], a.inputs[0])
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); scene.collection.objects.link(cam); scene.camera = cam; cam.data.type = "ORTHO"; cam.data.ortho_scale = 15; cam.rotation_euler = (math.pi / 2, 0, 0)
    w = bpy.data.worlds.new("w"); scene.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .85
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sun.data.energy = 1.2; sun.data.angle = .3; sun.rotation_euler = (.75, 0, .35); scene.collection.objects.link(sun)
    scene.render.engine = "CYCLES"; scene.cycles.samples = 24; scene.cycles.use_denoising = True; scene.view_settings.view_transform = "Standard"; scene.render.resolution_x = 1280; scene.render.resolution_y = 1024
    for k, x in (("a", 7.5), ("f", 47.5)): cam.location = (x, -20, 6); scene.render.filepath = f"{OUT}/sky_{k}.png"; bpy.ops.render.render(write_still=True)
    print("DONE sky")
