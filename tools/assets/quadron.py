"""Builds Quadron, the four-armed strength alien, from SJunior3d's "Troll" (CC Attribution).

blender -b --factory-startup -P quadron.py -- <troll.glb> <out folder>
Keeps the troll's anatomy and motion. New: the second pair of arms and their bones, armour, horns, chest core, all colours,
the punches, the roar and the upper arms' guard. Units are centimetres with z up and the face towards -y until export.
"""
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion, noise
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=SRC)
old = next(o for o in scene.objects if o.type == "ARMATURE"); old.data.pose_position = "REST"; bpy.context.view_layer.update()
SCALE = old.matrix_world.to_scale().x

# --- Bones: tidy names, drop helpers, cloth and face bones
SPECIAL = {"_033": "LArm21", "cave_troll_Spine1_065": "Neck1", "cave_troll_Spine2_066": "Neck2", "cave_troll_Hub003Bone001_068": "Head", "cave_troll_Hub003Bone001Bone001_069": "Jaw", "cave_troll_Hub001_05": "Hips", "cave_troll_Hub002_030": "Chest"}
def tidy(n):
    if n in SPECIAL: return SPECIAL[n]
    p = n.replace("cave_troll_", "").split("_")
    if len(p) != 2 or p[0].startswith("Hub0") or "IK" in p[0] or "Platform" in p[0]: return None
    return p[0]
name = {b.name: tidy(b.name) for b in old.data.bones}
def kept(n):
    b = old.data.bones[n]
    while b and not name[b.name]: b = b.parent
    return name[b.name] if b else "Hips"
rest = {}; parent = {}
for b in old.data.bones:
    if name[b.name]:
        m = old.matrix_world @ b.matrix_local; rest[name[b.name]] = Matrix.Translation(m.translation) @ m.to_quaternion().to_matrix().to_4x4(); parent[name[b.name]] = kept(b.parent.name) if b.parent and name[b.name] != "Hips" else None

def world_mesh(o):
    m = o.data.copy(); m.transform(o.matrix_world); n = bpy.data.objects.new("part", m); scene.collection.objects.link(n)
    groups = {g.index: kept(g.name) for g in o.vertex_groups}
    for g in sorted(set(groups.values())): n.vertex_groups.new(name=g)
    for v in o.data.vertices:
        by = {}
        for g in v.groups: by[groups[g.group]] = by.get(groups[g.group], 0) + g.weight
        s = sum(by.values()) or 1
        for g, w in by.items():
            if w / s > .01: n.vertex_groups[g].add([v.index], w / s, "REPLACE")
    n.data.materials.clear(); return n
parts = {o.name: world_mesh(o) for o in list(scene.objects) if o.type == "MESH" and o.name in ("Object_9", "Object_11", "Object_13", "Object_15")}
images = {i.name: i for i in bpy.data.images}
def join(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    return bpy.context.view_layer.objects.active
def mat(n): return bpy.data.materials.get(n) or bpy.data.materials.new(n)
eyes = parts.pop("Object_13"); body = join([parts["Object_9"], parts["Object_11"], parts["Object_15"]]); body.name = "body"
body.data.materials.append(mat("quadron_skin")); eyes.data.materials.append(mat("quadron_core"))

# --- Armour: patches of the body's own surface, lifted off, thickened and cut into facets. They keep the body's weights.
P = {k: m.translation.copy() for k, m in rest.items()}
sub = body.copy(); sub.data = body.data.copy(); scene.collection.objects.link(sub); sm = sub.modifiers.new("s", "SUBSURF"); sm.levels = 1
bpy.context.view_layer.objects.active = sub; bpy.ops.object.select_all(action="DESELECT"); sub.select_set(True); bpy.ops.object.modifier_apply(modifier="s")
def limb(p, a, b, o):
    ax = b - a; L = ax.length; ax = ax / L; t = (p - a).dot(ax) / L; r = p - (a + ax * t * L); r.normalize(); o = (o - ax * o.dot(ax)).normalized(); return t, r.dot(o), ax, o
flip = lambda v: Vector((abs(v.x), v.y, v.z))
def shoulder(p, n): t, c, ax, o = limb(flip(p), P["LArm1"], P["LArm21"], Vector((.25, -.15, 1))); return min((t + .42) * 2.2, (.82 - t) * 2, (c - .12 - .5 * abs(t - .15) ** 2) * 2) if abs(p.x) > 17 else -1
def forearm(p, n): t, c, ax, o = limb(flip(p), P["LArm21"], P["LArmPalm"], Vector((.1, .35, 1))); return min((t + .12) * 3, (.93 - t) * 3, (c - .1 - .45 * max(0, t - .2) ** 2) * 2) if abs(p.x) > 48 else -1
def chest(p, n): x = abs(p.x); return min((33 - x) / 9, (p.z - (123.5 + .3 * abs(x - 12))) / 7, (156 - .3 * x - p.z) / 6, (-n.y - .22) * 3, (p.y + 40) / 5) if p.y < 6 and p.z < 158 else -1
def thigh(p, n): t, c, ax, o = limb(flip(p), P["LLeg1"], P["LLeg2"], Vector((1, -.35, 0))); return min((t - .08) * 4, (.8 - t) * 2.5, (c - .3 - .6 * abs(t - .35)) * 2) if abs(p.x) > 12 and p.z < 92 else -1
def shin(p, n): t, c, ax, o = limb(flip(p), P["LLeg2"], P["LLegAnkle"], Vector((.25, -1, 0))); return min((t + .3) * 3, (.98 - t) * 3, (c - .3 - .35 * max(0, t)) * 2) if p.z < 62 and p.z > 21 and abs(p.x) > 8 else -1
def spine(p, n): return min((8.5 - abs(p.x)) / 3, (p.z - 98) / 8, (171 - p.z) / 6, (n.y + .2 + max(0, n.z) - .3) * 3) if p.y > 2 else -1
def brow(p, n): return min((9.6 - abs(p.x)) / 3, (p.z - (169.2 + .22 * abs(p.x))) / 2.5, (n.z + .75 - .0 * n.y) * 2) if p.y < -14 and p.z > 160 else -1
def lift_none(p, f): return Vector()
def lift_elbow(p, f): t, c, ax, o = limb(flip(p), P["LArm21"], P["LArmPalm"], Vector((.1, .35, 1))); v = (o * .9 - ax * 1.1) * max(0, .3 - t) * 24 * max(0, c); return Vector((v.x * (1 if p.x > 0 else -1), v.y, v.z))
def lift_shoulder(p, f): t, c, ax, o = limb(flip(p), P["LArm1"], P["LArm21"], Vector((.25, -.15, 1))); v = (o + ax * .5) * max(0, c - .55) * 7; return Vector((v.x * (1 if p.x > 0 else -1), v.y, v.z))
def lift_spine(p, f): return Vector((0, 1, .25)) * (3.5 * ((p.z / 9.5) % 1) * max(0, 1 - abs(p.x) / 9))
def lift_knee(p, f): return Vector((0, -1, .5)) * max(0, 1 - abs(p.z - 52) / 9) * 4.5
def plate(fn, inflate, thick, ratio, lift=lift_none, sides=(1, -1)):
    out = []
    for side in sides:
        o = sub.copy(); o.data = sub.data.copy(); scene.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
        val = lambda co, no: fn(co, no) if side == 0 or co.x * side > .0 else -1
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if val(f.calc_center_median(), f.normal) <= 0], context="FACES")
        # Leave only the largest piece, and straighten its outline
        seen, best = set(), []
        for f in bm.faces:
            if f in seen: continue
            stack, isl = [f], []; seen.add(f)
            while stack:
                g = stack.pop(); isl.append(g)
                for e in g.edges:
                    for h in e.link_faces:
                        if h not in seen: seen.add(h); stack.append(h)
            if len(isl) > len(best): best = isl
        best = set(best); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in best], context="FACES")
        if not bm.faces: raise SystemExit("empty plate " + fn.__name__)
        for _ in range(8):
            new = {}
            for v in bm.verts:
                e = [x for x in v.link_edges if x.is_boundary]
                if len(e) == 2: new[v] = v.co * .4 + (e[0].other_vert(v).co + e[1].other_vert(v).co) * .3
            for v, c in new.items(): v.co = c
        bm.normal_update()
        for v, d in [(v, v.normal * inflate + lift(v.co, 0)) for v in bm.verts]: v.co += d
        bm.to_mesh(o.data); bm.free(); o.data.materials.clear(); o.data.materials.append(mat("quadron_bone"))
        for kind, kw in (("DECIMATE", {"ratio": ratio}), ("SOLIDIFY", {"thickness": thick, "offset": 1}), ("BEVEL", {"width": thick * .28, "segments": 1, "limit_method": "ANGLE", "angle_limit": .7})):
            q = o.modifiers.new(kind, kind)
            for a, b in kw.items(): setattr(q, a, b)
        bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
        for q in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=q.name)
        out.append(o)
    return out
torso_plates = plate(chest, 2.1, 2.6, .10) + plate(spine, .8, 2.2, .16, lift_spine, (0,)) + plate(brow, 1.1, 1.0, .25, sides=(0,)) + plate(thigh, .7, 2.0, .10) + plate(shin, .7, 2.0, .11, lift_knee)
arm_plates = plate(shoulder, 1.4, 3.0, .10, lift_shoulder) + plate(forearm, .8, 2.2, .10, lift_elbow)

def solid(verts, faces, group, material):
    m = bpy.data.meshes.new("s"); m.from_pydata([tuple(v) for v in verts], [], faces); m.uv_layers.new(name="UVMap"); m.materials.append(mat(material)); o = bpy.data.objects.new("s", m); scene.collection.objects.link(o)
    o.vertex_groups.new(name=group).add(range(len(verts)), 1, "REPLACE")
    bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(m); bm.free(); return o
def horn(path, r0, sides=6, flat=.7):
    rings = []; n = len(path) - 1
    for i, c in enumerate(path):
        d = (path[min(n, i + 1)] - path[max(0, i - 1)]).normalized(); a = d.cross(Vector((1, 0, 0))).normalized(); b = d.cross(a); r = r0 * (1 - i / n) ** .8 + .05
        rings.append([c + a * math.cos(k / sides * math.tau) * r + b * math.sin(k / sides * math.tau) * r * flat for k in range(sides)])
    v = [p for r in rings for p in r]; f = [(i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k) for i in range(n) for k in range(sides)] + [tuple(range(sides))]
    return solid(v, f, "Head", "quadron_bone")
def curve(a, b, c, n=7): return [a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t for t in (i / n for i in range(n + 1))]
top = max((v.co for v in body.data.vertices if v.co.y < -14 and abs(v.co.x) < 3), key=lambda c: c.z)
horns = [horn(curve(Vector((0, top.y - 3, top.z - 1.5)), Vector((0, top.y + 1, top.z + 11)), Vector((0, top.y + 25, top.z + 13))), 5.2, flat=.5)]
for s in (1, -1): horns += [horn(curve(Vector((s * 6, top.y - 1, top.z - 3)), Vector((s * 10, top.y - 1, top.z + 7)), Vector((s * 13, top.y + 20, top.z + 9))), 4.2), horn(curve(Vector((s * 8.2, -26, 163)), Vector((s * 13, -26, 163)), Vector((s * 15.5, -17, 168))), 2.4)]
# Chest core: a dark hexagonal mount with a lit hexagon in it
dg = bpy.context.evaluated_depsgraph_get(); bvh_y = min(v.co.y for o in torso_plates[:2] for v in o.data.vertices if abs(v.co.x) < 9 and 132 < v.co.z < 146); core_at = Vector((0, bvh_y - .4, 139.5))
def hexa(r, y0, y1, r1, material):
    ring = lambda rr, y: [core_at + Vector((math.sin(k / 6 * math.tau) * rr, y, math.cos(k / 6 * math.tau) * rr * 1.08)) for k in range(6)]
    v = ring(r, y0) + ring(r1, y1); return solid(v, [(k, (k + 1) % 6, 6 + (k + 1) % 6, 6 + k) for k in range(6)] + [tuple(range(6, 12)), tuple(range(5, -1, -1))], "Chest", material)
mount = hexa(8.4, 7, -1.6, 6.6, "quadron_bone"); lit = hexa(4.9, 0, -2.3, 4.2, "quadron_core")
for o in (mount,): o["dark"] = 1
bone = join(torso_plates + horns); arm_bone = join(arm_plates); lights = join([eyes, lit])

# --- Colours. Positions and shading are baked per texel, then painted here.
def unwrap(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.05, island_margin=.006, area_weight=0); bpy.ops.object.mode_set(mode="OBJECT")
unwrap([bone, arm_bone, mount])
scene.render.engine = "CYCLES"; scene.cycles.samples = 24; scene.world = bpy.data.worlds.new("w"); scene.world.light_settings.distance = 25
for kind in ("OPTIX", "CUDA", "HIP"):
    try:
        pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = kind; pr.get_devices()
        if any(d.type == kind for d in pr.devices):
            for d in pr.devices: d.use = d.type == kind
            scene.cycles.device = "GPU"; break
    except TypeError: pass
def bake(objs, size, kind):
    img = bpy.data.images.new("bake", size, size, float_buffer=True); img.colorspace_settings.name = "Non-Color"; bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True); m = o.data.materials[0]; m.use_nodes = True; t = m.node_tree; t.nodes.clear(); out = t.nodes.new("ShaderNodeOutputMaterial"); e = t.nodes.new("ShaderNodeEmission"); g = t.nodes.new("ShaderNodeNewGeometry")
        if kind == "POS": s = t.nodes.new("ShaderNodeVectorMath"); s.operation = "SCALE"; s.inputs[3].default_value = .005; a = t.nodes.new("ShaderNodeVectorMath"); a.inputs[1].default_value = (.6, .6, 0); t.links.new(g.outputs["Position"], s.inputs[0]); t.links.new(s.outputs[0], a.inputs[0]); t.links.new(a.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], out.inputs[0])
        n = t.nodes.new("ShaderNodeTexImage"); n.image = img; t.nodes.active = n
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.bake(type="EMIT" if kind == "POS" else "AO", margin=8, use_clear=True)
    return np.array(img.pixels[:], np.float32).reshape(size, size, 4)[:, :, :3]
SIZE = 2048
pos_s, ao_s = (bake([body], SIZE, "POS") - (.6, .6, 0)) / .005, bake([body], SIZE, "AO")[:, :, 0]
pos_b, ao_b = (bake([bone, arm_bone, mount], 1024, "POS") - (.6, .6, 0)) / .005, bake([bone, arm_bone, mount], 1024, "AO")[:, :, 0]
rng = np.random.default_rng(4); LAT = rng.random((64, 64, 64)).astype(np.float32)
def vn(p):
    i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1): r = r + LAT[(i[..., 0] + dx) % 64, (i[..., 1] + dy) % 64, (i[..., 2] + dz) % 64] * np.where(dx, f[..., 0], 1 - f[..., 0]) * np.where(dy, f[..., 1], 1 - f[..., 1]) * np.where(dz, f[..., 2], 1 - f[..., 2])
    return r
fbm = lambda p: vn(p) * .55 + vn(p * 2.1 + 7) * .3 + vn(p * 4.3 + 3) * .15
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def source(n):
    i = images[n]; i.scale(SIZE, SIZE); return np.array(i.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[:, :, :3]
def save(a, file):
    h, w = a.shape[:2]; i = bpy.data.images.new(file, w, h); q = np.ones((h, w, 4), np.float32); q[:, :, :3] = np.clip(a, 0, 1); i.pixels[:] = q.ravel(); i.filepath_raw = f"{OUT}/{file}.png"; i.file_format = "PNG"; i.save()
skin, mr = source("Image_3"), source("Image_4"); lum = skin @ np.array([.3, .59, .11], np.float32); x, y, z = np.abs(pos_s[..., 0]), pos_s[..., 1], pos_s[..., 2]; n1, n2 = fbm(pos_s * .16 + 20), fbm(pos_s * .55 + 40)
detail = np.clip(lum / max(1e-3, np.median(lum[lum > .02])), .35, 1.7); teeth = (skin.min(2) > .45) & (z > 150) & (y < -14)
red = np.stack([.30 + .16 * n1, .030 + .028 * n1, .032 + .022 * n1], -1) * (detail[..., None] ** 1.25) * (.72 + .5 * n2[..., None])
suit = np.stack([.022 + .012 * n2] * 2 + [.026 + .014 * n2], -1) * (.5 + .7 * detail[..., None])
# Where the dark underlayer shows: belly, flanks, inner thighs, throat, back of the knees, hands and feet
w = np.maximum.reduce([sm(0, 3, 21 - .28 * np.abs(z - 112) - x) * sm(78, 84, z) * sm(132, 126, z) * sm(8, -2, y), sm(88, 96, z) * sm(108, 102, z) * .0, sm(0, 3, 19.5 - x + .05 * (88 - z)) * sm(50, 60, z) * sm(100, 94, z), sm(100, 93, z) * sm(82, 87, z), sm(140, 146, z) * sm(164, 160, z) * sm(-6, -12, y) * sm(13, 9, x), sm(26, 19, z + 3 * n2), sm(74, 77, x + 5 * (n1 - .5)) * sm(87, 83, x + 3 * (n1 - .5)) * sm(100, 104, z)])
edge = np.exp(-((w - .5) / .16) ** 2)
c = red * (1 - w[..., None]) + suit * w[..., None]; c = c * (1 - .55 * edge[..., None]) * (.35 + .65 * np.clip(ao_s, 0, 1)[..., None]); c = np.where(teeth[..., None], np.stack([.62 * detail, .55 * detail, .42 * detail], -1), c)
dust = sm(40, 4, z) * (.25 + .5 * n1); c = c * (1 - dust[..., None] * .5) + np.array([.23, .2, .16]) * dust[..., None] * .5
srgb = lambda a: np.where(a < .0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - .055)
save(srgb(c), "skin_c"); rough = np.clip(.62 - .16 * n2 + .1 * dust - .12 * w + .25 * (mr[..., 1] - .5), .34, .95); save(np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1), "skin_r"); save(source("Image_5"), "skin_n")
b1, b2 = fbm(pos_b * .13 + 9), fbm(pos_b * .7 + 5); cr = np.abs(fbm(pos_b * .22 + 30) - .5); crack = np.exp(-(cr / .012) ** 2) * sm(.4, .6, b1); a = np.clip(ao_b, 0, 1); dark = (np.linalg.norm(pos_b - np.array(core_at), axis=-1) < 10.5) & (pos_b[..., 1] < core_at.y + 7.2)
ivory = np.stack([.62 + .1 * b2, .53 + .1 * b2, .40 + .09 * b2], -1) * (.62 + .5 * b1[..., None]); stain = sm(.6, .15, a); ivory = ivory * (1 - stain[..., None]) + np.array([.16, .075, .05]) * stain[..., None]; ivory *= (1 - .7 * crack[..., None]) * (.45 + .55 * a[..., None])
ivory = np.where(dark[..., None], np.stack([.02 + .015 * b2] * 3, -1), ivory); save(srgb(ivory), "bone_c"); r = np.clip(.58 + .2 * (b2 - .5) + .3 * stain, .4, .95); save(np.stack([np.ones_like(r), np.where(dark, .35, r), np.where(dark, .8, 0)], -1), "bone_r")
bone = join([bone, mount])

# --- The second pair of arms: copies of the finished ones, a little smaller, growing out of the ribs
ARM = lambda n: n[1:4] == "Arm" and n[4:] != "Collarbone"
def under(side):
    k = 1 if side == "L" else -1; a = P[f"{side}Arm1"]; at = Vector((k * 25.5, 5.5, 125)); return Matrix.Translation(at) @ Matrix.Rotation(k * .16, 4, "Y") @ Matrix.Scale(.86, 4) @ Matrix.Translation(-a)
def grow(o):
    out = [o]
    for side in "LR":
        c = o.copy(); c.data = o.data.copy(); scene.collection.objects.link(c); idx = {g.index: g.name for g in c.vertex_groups}; share = [sum(g.weight for g in v.groups if idx[g.group].startswith(side) and ARM(idx[g.group])) for v in c.data.vertices]
        bm = bmesh.new(); bm.from_mesh(c.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if min(share[v.index] for v in f.verts) < .42], context="FACES"); bm.to_mesh(c.data); bm.free()
        for g in list(c.vertex_groups):
            if g.name.startswith(side) and ARM(g.name): g.name = "x" + g.name
        # Whatever followed the collarbone or chest now follows the ribs
        groups = {g.index: g.name for g in c.vertex_groups}; ribs = c.vertex_groups.get("Spine3") or c.vertex_groups.new(name="Spine3")
        for v in c.data.vertices:
            lost = sum(g.weight for g in v.groups if not groups[g.group].startswith("x") and groups[g.group] != "Spine3")
            for g in [g.group for g in v.groups if not groups[g.group].startswith("x") and groups[g.group] != "Spine3"]: c.vertex_groups[g].remove([v.index])
            if lost > 0: ribs.add([v.index], lost * .5, "ADD"); c.vertex_groups[f"x{side}Arm1"].add([v.index], lost * .5, "ADD")
        c.data.transform(under(side)); out.append(c)
    return join(out)
body = grow(body); arm_bone = grow(arm_bone); bone = join([bone, arm_bone])
for side in "LR":
    for n in [n for n in rest if n.startswith(side) and ARM(n)]:
        m = under(side) @ rest[n]; rest["x" + n] = Matrix.Translation(m.translation) @ m.to_quaternion().to_matrix().to_4x4(); parent["x" + n] = "Spine3" if n[1:] == "Arm1" else "x" + parent[n]
P = {k: m.translation.copy() for k, m in rest.items()}

# --- New skeleton with the same rest directions, so recorded rotations carry over as they are
arm = bpy.data.objects.new("Quadron", bpy.data.armatures.new("Quadron")); scene.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.select_all(action="DESELECT"); arm.select_set(True); bpy.ops.object.mode_set(mode="EDIT")
order = []
def visit(n):
    if n in order: return
    if parent[n]: visit(parent[n])
    order.append(n)
for n in rest: visit(n)
for n in order:
    e = arm.data.edit_bones.new(n); e.length = 4; e.matrix = rest[n]; e.length = 4
    if parent[n]: e.parent = arm.data.edit_bones[parent[n]]
bpy.ops.object.mode_set(mode="OBJECT")

# --- Motion. A pose is {bone: (rotation from rest in its own space, offset or None)}.
R0 = {n: rest[n].to_quaternion() for n in order}; old.data.pose_position = "POSE"; back = {v: k for k, v in name.items() if v}
def record(clip):
    a = bpy.data.actions[clip]; old.animation_data.action = a
    if a.slots: old.animation_data.action_slot = a.slots[0]
    out = []
    for f in range(math.ceil(a.frame_range[0]), math.floor(a.frame_range[1]) + 1):
        scene.frame_set(f); p = {}
        # Taken in world space, because the source hides movement in helper bones that are left out here
        w = {n: old.matrix_world @ old.pose.bones[o].matrix for n, o in back.items()}; d = {n: m.to_quaternion() @ R0[n].inverted() for n, m in w.items()}
        for n in back:
            up = d[parent[n]] if parent[n] else Quaternion(); p[n] = (R0[n].inverted() @ (up.inverted() @ d[n]) @ R0[n], R0[n].inverted() @ (w[n].translation - P[n]) if n == "Hips" else None)
        out.append(p)
    return out
CLIPS = {k: record(k) for k in ("idle", "idle_break", "walk", "run", "attack1", "attack2", "take_damage", "death")}
def deltas(p):
    d = {}
    for n in order: q = p.get(n, (Quaternion(), None))[0]; up = d[parent[n]] if parent[n] else Quaternion(); d[n] = up @ (R0[n] @ q @ R0[n].inverted())
    return d
def aim(p, d, n, to, base):
    """Points a bone's limb along `to`, given in the space of a posed bone `base`."""
    kids = {"Arm1": "Arm21", "Arm21": "ArmPalm"}; key = n.lstrip("x")[1:]; pre = n[: len(n) - len(key)]; own = (P[pre + kids[key]] - P[n]).normalized(); want = (d[base] if base else Quaternion()) @ (own.rotation_difference(to.normalized())); up = d[parent[n]]
    p[n] = (R0[n].inverted() @ (up.inverted() @ want) @ R0[n], None); d[n] = want
    m = pre + "Arm22"
    if key == "Arm21" and m in rest: p[m] = (Quaternion(), None); d[m] = want
def curl(p, pre, k):
    s = 1 if pre.endswith("L") else -1
    for n in order:
        if not n.startswith(pre + "ArmDigit"): continue
        t = n[-2]; axis, a = ((Vector((0, 1, 0)), 1.0) if t != "1" else (Vector((.3 * s, 1, .3)), .5)); q = Quaternion(axis, s * a * k * (.75 if n[-1] == "1" else 1.15)); p[n] = (R0[n].inverted() @ q @ R0[n], None)
def pose_arm(p, pre, upper, fore, fist=1., mix=1., world=False):
    """`upper` and `fore` are directions for the left side: x out, y back, z up, relative to the chest."""
    s = 1 if pre.endswith("L") else -1; q = dict(p); d = deltas(q); base = None if world else "Chest" if pre[0] != "x" else "Spine3"
    for n, v in (("Arm1", upper), ("Arm21", fore)): aim(q, d, pre + n, Vector((v[0] * s, v[1], v[2])), base)
    q[pre + "ArmPalm"] = (Quaternion(), None); curl(q, pre, fist)
    for n in order:
        if n.startswith(pre + "Arm") and ARM(n.lstrip("x")): p[n] = (p.get(n, (Quaternion(), None))[0].slerp(q[n][0], mix), None)
def turn(p, n, x=0., y=0., z=0.):
    q = p.get(n, (Quaternion(), None)); r = Quaternion((0, 0, 1), z) @ Quaternion((1, 0, 0), x) @ Quaternion((0, 1, 0), y); d = deltas(p); up = d[parent[n]] if parent[n] else Quaternion()
    p[n] = (q[0] @ (R0[n].inverted() @ (d[n].inverted() @ r @ d[n]) @ R0[n]), q[1])
def follow(p, src):
    """Gives the lower arms the recorded motion of the upper ones."""
    for n in order:
        if n[0] == "x": p[n] = src.get(n[1:], (Quaternion(), None))
def blend(a, b, t): return {n: (a.get(n, (Quaternion(), None))[0].slerp(b.get(n, (Quaternion(), None))[0], t), (a[n][1] or Vector()).lerp(b[n][1] or Vector(), t) if n in a and n in b and (a[n][1] or b[n][1]) else None) for n in order}
GUARD = ((.80, -.30, -.22), (-.05, -.42, .90)); LOW = ((.52, .10, -.85), (.18, -.52, -.84))
def carry(clip, i, lag=0, up=.9, low=.45, loop=True):
    c = CLIPS[clip]; n = len(c) - (1 if loop else 0); p = dict(c[i]); follow(p, c[(i - lag) % n if loop else max(0, min(len(c) - 1, i - lag))])
    for s in "LR": pose_arm(p, s, *GUARD, 1.45, up); pose_arm(p, "x" + s, *LOW, 1.1, low)
    return p
out = {}
out["idle"] = [carry("idle", i, 9) for i in range(len(CLIPS["idle"]))]
for clip, lag, up, low in (("walk", 0, .72, .35), ("run", 0, .62, .25)):  # the source holds two cycles; one is enough
    half = (len(CLIPS[clip]) - 1) // 2; out[clip] = [carry(clip, i, lag, up, low) for i in range(half + 1)]; out[clip][-1] = out[clip][0]
def both(clip, lag, spread):
    r = []
    for i in range(len(CLIPS[clip])):
        p = dict(CLIPS[clip][i]); follow(p, CLIPS[clip][max(0, i - lag)])
        for s, k in (("L", 1), ("R", -1)): turn(p, f"x{s}Arm1", y=k * spread); curl(p, s, .9); curl(p, "x" + s, .9)
        r.append(p)
    return r
base = out["idle"][0]
def eased(clip, r, a=4, b=6):
    for i in range(a): r[i] = blend(base, r[i], i / a)
    for i in range(b): r[-1 - i] = blend(base, r[-1 - i], i / b)
    return r
out["slam"] = eased("attack2", both("attack2", 2, .12)); out["throw"] = eased("attack1", both("attack1", 2, .15)); out["hurt"] = eased("take_damage", [carry("take_damage", i, 1, .35, .1, False) for i in range(len(CLIPS["take_damage"]))], 2, 6); out["death"] = both("death", 2, .3); out["death"][:3] = [blend(base, out["death"][i], i / 3) for i in range(3)]
def keyed(keys, fps=24):
    """Poses at given times, eased between."""
    r = []; last = keys[-1][0]
    for f in range(round(last * fps) + 1):
        t = f / fps; i = max(k for k in range(len(keys)) if keys[k][0] <= t + 1e-6); a = keys[i]; b = keys[min(i + 1, len(keys) - 1)]; k = 0 if a is b else (t - a[0]) / (b[0] - a[0]); e = {"in": k * k, "out": 1 - (1 - k) ** 2}.get(b[2] if len(b) > 2 else "", k * k * (3 - 2 * k)); r.append(blend(a[1], b[1], e))
    return r
def stance(twist=0., lean=0., head=0., **arms):
    p = dict(base)
    for n, k in (("Spine1", .3), ("Spine2", .35), ("Spine3", .35)): turn(p, n, x=lean * k, z=twist * k)
    turn(p, "Neck1", x=-lean * .5 + head, z=-twist * .7)
    for pre, (u, f, *w) in arms.items(): pose_arm(p, pre, u, f, 1.25, world=bool(w))
    return p
def punch(pre):
    """Left is +x and the face looks along -y, so a left fist goes through with a turn towards the right (negative z)."""
    s = 1 if pre.endswith("L") else -1; low = pre[0] == "x"; other = ("x" if low else "") + ("R" if s > 0 else "L")
    wind = {pre: ((.62, .75, -.2 if not low else -.55), (.15, -.8, .45 if not low else -.1)), other: ((.6, -.6, -.2), (-.35, -.6, .75))}
    hit = {pre: ((-.05, -1, -.02 if not low else -.1), (-.22, -1, .0 if not low else .35), True), other: ((.75, .5, -.35), (.1, -.7, .6))}
    return keyed([(0, base), (.13, stance(s * .5, -.08, **wind), "out"), (.25, stance(-s * .72, .30, **hit), "in"), (.34, stance(-s * .80, .34, **hit), "out"), (.70, base)])
for k in ("L", "R", "xL", "xR"): out["punch_" + {"L": "ul", "R": "ur", "xL": "ll", "xR": "lr"}[k]] = punch(k)
gather = stance(0, .55, .3, **{k: ((.55, -.55, -.45), (-.7, -.5, .25)) for k in ("L", "R", "xL", "xR")})
flare = stance(0, -.34, -.5, L=((.95, -.02, .28), (.35, -.25, .95)), R=((.95, -.02, .28), (.35, -.25, .95)), xL=((.9, .1, -.42), (.6, -.45, -.55)), xR=((.9, .1, -.42), (.6, -.45, -.55))); turn(flare, "Jaw", x=.45)
flare2 = blend(flare, base, .12); out["roar"] = keyed([(0, base), (.30, gather, "out"), (.58, flare, "in"), (.85, flare2), (1.15, flare), (1.6, base)])
out["air"] = keyed([(0, stance(0, .2, -.1, L=((.9, .3, .25), (.5, -.4, .7)), R=((.9, .3, .25), (.5, -.4, .7)), xL=((.85, .35, -.3), (.5, -.5, -.4)), xR=((.85, .35, -.3), (.5, -.5, -.4)))), (.5, stance(0, .26, -.1, L=((.9, .35, .3), (.5, -.4, .7)), R=((.9, .35, .3), (.5, -.4, .7)), xL=((.85, .35, -.25), (.5, -.5, -.4)), xR=((.85, .35, -.25), (.5, -.5, -.4))))])

# Where fists and hands are, to time damage and the release of the boulder
def place(p, n):
    d = deltas(p); at = {}
    for b in order: u = parent[b]; at[b] = (at[u] + d[u] @ (P[b] - P[u])) if u else P[b] + R0[b] @ ((p.get(b, (0, None))[1]) or Vector())
    return at[n]
for c, n in (("slam", "RArmPalm"), ("throw", "RArmPalm"), ("punch_ul", "LArmPalm"), ("punch_lr", "xRArmPalm")): print("PATH", c, len(out[c]), [tuple(round(v) for v in place(p, n)) for p in out[c]][::2])
def stride(c): return max(place(p, "LLegAnkle").y for p in out[c]) - min(place(p, "LLegAnkle").y for p in out[c])
print("STRIDE", {c: round(stride(c), 1) for c in ("walk", "run")}, {c: len(out[c]) for c in out})
arm.animation_data_create(); scene.render.fps = 24
for clip, frames in out.items():
    a = bpy.data.actions.new("q_" + clip); arm.animation_data.action = a; prev = {}
    for i, p in enumerate(frames):
        for n in order:
            q, l = p.get(n, (Quaternion(), None)); b = arm.pose.bones[n]; b.rotation_mode = "QUATERNION"; q = q.copy()
            if n in prev and prev[n].dot(q) < 0: q.negate()
            prev[n] = q; b.rotation_quaternion = q; b.keyframe_insert("rotation_quaternion", frame=i)
            if n == "Hips": b.location = (l or Vector()) * .01; b.keyframe_insert("location", frame=i)
for a in list(bpy.data.actions):
    if a.name.startswith("q_"): a.name = a.name[2:] + "#"
    else: bpy.data.actions.remove(a); continue
    a.use_fake_user = True
for a in bpy.data.actions: a.name = a.name.rstrip("#")
arm.animation_data.action = bpy.data.actions["idle"]
if arm.animation_data.action.slots: arm.animation_data.action_slot = arm.animation_data.action.slots[0]

# --- Finish: near and far bodies on the skeleton
for o in (body, bone, lights):
    for poly in o.data.polygons: poly.use_smooth = True
bpy.ops.object.select_all(action="DESELECT"); bone.select_set(True); bpy.context.view_layer.objects.active = bone; bpy.ops.object.shade_smooth_by_angle(angle=.6)
for m, c, r, n in (("quadron_skin", "skin_c", "skin_r", "skin_n"), ("quadron_bone", "bone_c", "bone_r", None), ("quadron_core", None, None, None)):
    k = mat(m); k.use_nodes = True; t = k.node_tree; t.nodes.clear(); o_ = t.nodes.new("ShaderNodeOutputMaterial"); s = t.nodes.new("ShaderNodeBsdfPrincipled"); t.links.new(s.outputs[0], o_.inputs[0])
    if not c: s.inputs["Base Color"].default_value = (.55, 1, .08, 1); s.inputs["Emission Color"].default_value = (.55, 1, .08, 1); s.inputs["Emission Strength"].default_value = 3; continue
    def img(f, space):
        i = bpy.data.images.load(f"{OUT}/{f}.png"); i.colorspace_settings.name = space; x_ = t.nodes.new("ShaderNodeTexImage"); x_.image = i; return x_
    t.links.new(img(c, "sRGB").outputs[0], s.inputs["Base Color"]); sep = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(img(r, "Non-Color").outputs[0], sep.inputs[0]); t.links.new(sep.outputs[1], s.inputs["Roughness"]); t.links.new(sep.outputs[2], s.inputs["Metallic"])
    if n: nm = t.nodes.new("ShaderNodeNormalMap"); t.links.new(img(n, "Non-Color").outputs[0], nm.inputs["Color"]); t.links.new(nm.outputs[0], s.inputs["Normal"])
for o in (body, bone, lights): o.data.uv_layers[0].name = "UVMap"
whole = join([body, bone, lights]); whole.name = whole.data.name = "quadron_lod0"; far = whole.copy(); far.data = whole.data.copy(); scene.collection.objects.link(far); far.name = far.data.name = "quadron_lod1"
q = far.modifiers.new("d", "DECIMATE"); q.ratio = .3; bpy.context.view_layer.objects.active = far; bpy.ops.object.select_all(action="DESELECT"); far.select_set(True); bpy.ops.object.modifier_apply(modifier="d")
for o in (whole, far):
    o.parent = arm; m = o.modifiers.new("a", "ARMATURE"); m.object = arm; bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    print("MESH", o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), "top", round(max(v.co.z for v in o.data.vertices), 1))
for o in list(scene.objects):
    if o not in (arm, whole, far): bpy.data.objects.remove(o)
# Metres from here on; the data itself is scaled so that no object carries a scale into the game
for d in (arm.data, whole.data, far.data): d.transform(Matrix.Scale(.01, 4))
bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/quadron.blend")
bpy.ops.export_scene.gltf(filepath=f"{OUT}/quadron.glb", export_format="GLB", export_animation_mode="ACTIONS", export_force_sampling=False, export_optimize_animation_size=True, export_image_format="AUTO", export_vertex_color="NONE")
print("DONE", len(order), "bones")
