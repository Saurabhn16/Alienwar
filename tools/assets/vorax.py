"""Builds Vorax, the four-armed bio-evolution alien, on the body made by vorax_shape.py.

blender -b --factory-startup -P vorax.py -- <shape.blend> <out folder>
New here: the bone plates and spikes, the core, all colours, the skeleton with four arms of its own, its weights and every clip.
"""
import bpy, bmesh, sys, os, math, time
T0 = time.time()
def mark(s): print(f"TIME {time.time() - T0:.0f}s {s}", flush=True)
import numpy as np
from mathutils import Vector, Quaternion, Matrix, noise
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
from motion import Motion
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.open_mainfile(filepath=SRC); scene = bpy.context.scene; J = {k[2:]: Vector(scene[k]) for k in scene.keys() if k.startswith("J_")}
high, skull, jaw, teeth, eyes = (scene.objects[n] for n in ("high", "skull", "jaw", "teeth", "eyes"))
def step(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def flip(v): return Vector((abs(v.x), v.y, v.z))
def reduced(o, count, name):
    n = o.copy(); n.data = o.data.copy(); scene.collection.objects.link(n); n.name = name; m = n.modifiers.new("d", "DECIMATE"); m.ratio = min(1, count / sum(len(p.vertices) - 2 for p in n.data.polygons)); m.use_symmetry = True; bpy.ops.object.select_all(action="DESELECT"); n.select_set(True); bpy.context.view_layer.objects.active = n; bpy.ops.object.modifier_apply(modifier="d"); return n

# --- Skeleton: one spine, two legs, and two pairs of arms that hang from different ribs
B = {"Hips": (J["Hips"], None), "Spine1": (J["Spine1"], "Hips"), "Spine2": (J["Spine2"], "Spine1"), "Spine3": (J["Chest"], "Spine2"), "Neck1": (Vector((0, -.09, 1.93)), "Spine3"), "Neck2": (Vector((0, -.21, 2.02)), "Neck1"), "Head": (Vector((0, -.32, 2.09)), "Neck2"), "Jaw": (Vector((0, -.36, 2.07)), "Head")}
for s, k in (("L", 1), ("R", -1)):
    m = lambda v: Vector((v.x * k, v.y, v.z))
    for x, rib in (("", "Spine3"), ("x", "Spine2")): B.update({x + s + "Arm1": (m(J[x + "Arm1"]), rib), x + s + "Arm21": (m(J[x + "Arm21"]), x + s + "Arm1"), x + s + "ArmPalm": (m(J[x + "ArmPalm"]), x + s + "Arm21"), x + s + "ArmDigit21": (m(J[x + "ArmPalm"].lerp(J[x + "Tip"], .52)), x + s + "ArmPalm")})
    B.update({s + "Leg1": (m(J["Leg1"]), "Hips"), s + "Leg2": (m(J["Leg2"]), s + "Leg1"), s + "LegAnkle": (m(J["LegAnkle"]), s + "Leg2"), s + "LegDigit1": (m(J["LegDigit1"]), s + "LegAnkle")})
arm = bpy.data.objects.new("old", bpy.data.armatures.new("old")); scene.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="EDIT")
for n, (p, up) in B.items():
    e = arm.data.edit_bones.new(n); e.head, e.tail = p, p + Vector((0, 0, .05))
    if up: e.parent = arm.data.edit_bones[up]
bpy.ops.object.mode_set(mode="OBJECT"); rig = Rig(arm, {n: n for n in B}, 1.); P = rig.P

# --- Weights: how near a point lies to each limb decides whose it is, then its place along the limb decides which bone
def along(p, a, b): t = (p - a).dot(b - a) / (b - a).length_squared; return t, (p - (a + (b - a) * min(1, max(0, t)))).length
def chain(p, names, soft):
    w = {names[0]: 1.}
    for a, b, c in zip(names, names[1:], names[2:] + [None]):
        d = (P[b] - P[a]).normalized(); d = (d + (P[c] - P[b]).normalized()).normalized() if c else d; t = step(-soft, soft, (p - P[b]).dot(d)); w[b] = w[a] * t; w[a] *= 1 - t
    return w
ARM = ["Arm1", "Arm21", "ArmPalm", "ArmDigit21"]; LEG = ["Leg1", "Leg2", "LegAnkle", "LegDigit1"]
def weigh(co):
    p = flip(co); s = "L" if co.x >= 0 else "R"; part = {}
    for x, r in (("", .115), ("x", .10)):
        pts = [P[x + "L" + n] for n in ARM] + [J[x + "Tip"]]; t0 = along(p, pts[0], pts[1])[0]; d = min(along(p, a, b)[1] for a, b in zip(pts, pts[1:])); part[x] = math.exp(-3 * (d / r) ** 2) * step(-.08, .30, t0 if p.x < .62 else 1)
    pts = [P["L" + n] for n in LEG]; d = min(along(p, a, b)[1] for a, b in zip(pts, pts[1:])); part["leg"] = math.exp(-3 * (d / .15) ** 2) + 1e-9 if p.z < .82 else math.exp(-3 * (d / .15) ** 2) * step(P["LLeg1"].z + .07, P["LLeg1"].z - .13, p.z)
    part["trunk"] = 0. if p.z < .82 else math.exp(-3 * ((p.x / .30) ** 2 + ((p.y - .03) / .24) ** 2)) + 1e-9
    if p.z > 1.99 or (p.y < -.15 and p.z > 1.90): part[""] = part["x"] = 0
    total = sum(part.values()); w = {}
    for k, v in part.items():
        v /= total
        if v < .01: continue
        c = {k + "L" + n: a for n, a in zip(ARM, chain(p, [k + "L" + n for n in ARM], .055).values())} if k in ("", "x") else chain(p, ["L" + n for n in LEG], .06) if k == "leg" else chain(p, ["Hips", "Spine1", "Spine2", "Spine3", "Neck1", "Neck2", "Head"], .06)
        for n, a in c.items():
            if k != "trunk" and s == "R": n = n.replace("L", "R", 1)
            w[n] = w.get(n, 0) + a * v
    return w
def skin(o, rounds=5):
    """Weighs a mesh, then lets neighbours share so that nothing creases."""
    n = len(o.data.vertices); names = list(B); W = np.zeros((n, len(names)), np.float32)
    for v in o.data.vertices:
        for b, a in weigh(v.co).items(): W[v.index, names.index(b)] = a
    e = np.array([x.vertices[:] for x in o.data.edges]); deg = np.bincount(e.ravel(), minlength=n)[:, None].clip(1)
    for _ in range(rounds): s = np.zeros_like(W); np.add.at(s, e[:, 0], W[e[:, 1]]); np.add.at(s, e[:, 1], W[e[:, 0]]); W = W * .5 + s / deg * .5
    o.vertex_groups.clear(); g = [o.vertex_groups.new(name=b) for b in names]
    for i, j in zip(*np.nonzero(W > .012)): g[j].add([int(i)], float(W[i, j]), "REPLACE")
def follow(o, bone): o.vertex_groups.clear(); o.vertex_groups.new(name=bone).add(range(len(o.data.vertices)), 1, "REPLACE")

# --- Bone plates: patches of his own surface, lifted into pointed shells, each riding on one bone
mid = reduced(high, 30000, "mid"); mid_bm = bmesh.new(); mid_bm.from_mesh(mid.data); mid_bm.normal_update()
def limb(p, a, b, o): ax = b - a; L = ax.length; ax = ax / L; t = (p - a).dot(ax) / L; r = p - (a + ax * t * L); d = r.length; o = (o - ax * o.dot(ax)).normalized(); return t, (r / d).dot(o) if d else 0, d
def lens(t, t0, t1, c, wide, peak=.45, sharp=1.55):
    """A leaf shape on a limb: pointed at both ends, `wide` round the limb at its middle."""
    u = (t - t0) / (t1 - t0)
    if u <= 0 or u >= 1: return -1
    w = math.sin(math.pi * u ** (math.log(.5) / math.log(peak))) ** sharp; return (c - (1 - wide * w)) / max(.08, wide * w)
def plate(value, bone, lift, thick, tris, side):
    b = mid_bm.copy(); bmesh.ops.delete(b, geom=[f for f in b.faces if f.calc_center_median().x * side < -.004 or value(flip(f.calc_center_median()), f.normal) <= 0], context="FACES"); seen, best = set(), []
    for f in b.faces:
        if f in seen: continue
        s, isl = [f], []; seen.add(f)
        while s:
            g = s.pop(); isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); s.append(h)
        if len(isl) > len(best): best = isl
    best = set(best); bmesh.ops.delete(b, geom=[f for f in b.faces if f not in best], context="FACES")
    if len(b.faces) < 12: raise SystemExit("empty plate on " + bone)
    for _ in range(3):
        new = {}
        for v in b.verts:
            e = [x for x in v.link_edges if x.is_boundary]
            if len(e) == 2: new[v] = v.co * .4 + (e[0].other_vert(v).co + e[1].other_vert(v).co) * .3
        for v, c in new.items(): v.co = c
    for _ in range(4): bmesh.ops.smooth_vert(b, verts=[v for v in b.verts if not v.is_boundary], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    b.normal_update(); move = {v: v.normal * (.004 + lift * min(1, max(0, value(flip(v.co), v.normal))) ** .85 + .006 * (noise.noise(v.co * 19) + .5 * noise.noise(v.co * 47))) for v in b.verts}
    for v, d in move.items(): v.co += d
    m = bpy.data.meshes.new("plate"); b.to_mesh(m); b.free(); o = bpy.data.objects.new("plate", m); scene.collection.objects.link(o)
    for kind, kw in (("DECIMATE", {"ratio": min(1, tris / len(m.polygons))}), ("SOLIDIFY", {"thickness": thick, "offset": 0, "use_rim_only": False})):
        q = o.modifiers.new(kind, kind)
        for a, c in kw.items(): setattr(q, a, c)
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    for q in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=q.name)
    follow(o, bone); return o
def horn(a, b, c, r, bone, n=6, sides=6, flat=.62):
    a, b, c = Vector(a), Vector(b), Vector(c); v = []
    for i in range(n):
        t = i / (n - 1); p = a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t; d = ((b - a) * (1 - t) + (c - b) * t).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); q = max(.0015, r * (1 - t) ** .8); v += [p + u * math.cos(h) * q + w * math.sin(h) * q * flat for h in (j / sides * math.tau for j in range(sides))]
    return solid(v, [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(n - 1) for j in range(sides)] + [tuple(range((n - 1) * sides, n * sides))], bone, "vorax_bone")
mark("rigged"); A1, A2, A3 = J["Arm1"], J["Arm21"], J["ArmPalm"]; X1, X2, X3 = J["xArm1"], J["xArm21"], J["xArmPalm"]; L1, L2, L3 = J["Leg1"], J["Leg2"], J["LegAnkle"]
CORE = Vector((0, 0, 1.70))
def pauldron(p, n): t, c, d = limb(p, A1, A2, Vector((.15, -.12, 1))); return lens(t, -.62, .74, c, 1.10, .40, 1.0) if p.x > .12 and d < .3 else -1
def upperarm(p, n): t, c, d = limb(p, X1, X2, Vector((1, -.2, .5))); return lens(t, .05, .95, c, .62) if d < .17 and p.x > .24 else -1
def fore(a, b): return lambda p, n: (lambda t, c, d: lens(t, -.20, 1.02, c, .80, .30) if d < .20 else -1)(*limb(p, a, b, Vector((.35, .75, .8))))
def hand(a, b): return lambda p, n: (lambda t, c, d: lens(t, 1.0, 1.42, c, .75, .4) if d < .13 else -1)(*limb(p, a, b, Vector((.6, .4, .6))))
def blade(a, b, half, peak=.4):
    """A blade across the front of the chest, from a to b as seen from ahead."""
    a, b = Vector((a[0], 0, a[1])), Vector((b[0], 0, b[1])); d = (b - a).normalized(); L = (b - a).length
    def value(p, n):
        q = Vector((p.x, 0, p.z)) - a; u = q.dot(d) / L
        if not 0 < u < 1 or p.y > .06 or n.y > .25: return -1
        w = half * math.sin(math.pi * u ** (math.log(.5) / math.log(peak))) ** 1.2; return 1 - (q - d * u * L).length / max(.002, w)
    return value
breast = blade((.335, 1.86), (.022, 1.585), .088, .42); collar = blade((.250, 1.965), (.028, 1.780), .044, .4); rib = blade((.235, 1.66), (.075, 1.500), .036, .4)
def thigh(p, n): t, c, d = limb(p, L1, L2, Vector((1, -.45, .1))); return lens(t, -.02, .98, c, .74, .36) if p.x > .06 and d < .25 else -1
def shin(p, n): t, c, d = limb(p, L2, L3, Vector((.25, -1, .3))); return lens(t, -.36, .74, c, .70, .34) if d < .32 else -1
def instep(p, n): t, c, d = limb(p, L3, J["LegDigit1"], Vector((.15, -.6, 1))); return lens(t, -.18, .92, c, .85, .4) if p.z < .52 and d < .2 else -1
def back(p, n): return min(1 - p.x / (.05 + .03 * step(1.3, 1.8, p.z)), (p.z - 1.22) * 8, (1.94 - p.z) * 8, (n.y + .1) * 3) if p.y > .02 else -1
def flank(p, n): u = (p.z - 1.60) / .26; w = p.x - .13; return min(u * 4, (1 - u) * 4, 1 - abs(w - .05 * math.sin(u * 3)) / .055, (n.y - .1) * 4) if p.y > .02 and 0 < u < 1 else -1
plates = []
for k, s in ((1, "L"), (-1, "R")):
    for f, b, lift, thick, tris in ((pauldron, s + "Arm1", .050, .022, 330), (upperarm, "x" + s + "Arm1", .020, .014, 110), (fore(A2, A3), s + "Arm21", .030, .018, 210), (fore(X2, X3), "x" + s + "Arm21", .026, .016, 170), (hand(A2, A3), s + "ArmPalm", .012, .010, 70), (hand(X2, X3), "x" + s + "ArmPalm", .010, .009, 60), (breast, "Spine3", .034, .020, 210), (collar, "Spine3", .018, .014, 100), (rib, "Spine2", .012, .012, 70), (thigh, s + "Leg1", .024, .018, 190), (shin, s + "Leg2", .026, .018, 190), (instep, s + "LegAnkle", .018, .014, 120), (flank, "Spine3", .018, .014, 90)): plates.append(plate(f, b, lift, thick, tris, k))
    q = lambda x, y, z: Vector((x * k, y, z))
    for a, (dx, dy, dz), L, r, b in ((A1 + Vector((-.01, .05, .135)), (.10, .35, 1), .17, .034, s + "Arm1"), (A1 + Vector((.10, .04, .115)), (.40, .30, 1), .20, .036, s + "Arm1"), (A1 + Vector((-.10, .08, .12)), (-.05, .45, 1), .11, .024, s + "Arm1"), (A2 + Vector((.00, .055, .035)), (-.10, .9, .75), .20, .034, s + "Arm21"), (X2 + Vector((.0, .05, .03)), (-.05, .9, .65), .15, .028, "x" + s + "Arm21"), (L2 + Vector((.03, -.10, .03)), (.15, -.45, 1), .10, .028, s + "Leg2"), (L3 + Vector((.0, .055, .02)), (.05, .9, .55), .10, .024, s + "LegAnkle")):
        d = Vector((dx, dy, dz)).normalized(); e = a + d * L; m = a + d * L * .55 + Vector((0, -.18 * L if dy > .6 else .22 * L, .25 * L if dy > .6 else 0)); plates.append(horn(q(*(a - d * .03)), q(*m), q(*e), r, b))
plates.append(plate(back, "Spine3", .020, .016, 170, 1)); plates.append(plate(back, "Spine3", .020, .016, 170, -1))
tree = mid.data; bpy.context.view_layer.update()
for i, z in enumerate((1.36, 1.48, 1.60, 1.72, 1.83)):
    hit, at_, no, _ = mid.ray_cast(Vector((0, 2, z)), Vector((0, -1, 0))); L = (.07, .09, .11, .13, .11)[i]; plates.append(horn(at_ - Vector((0, .02, 0)), at_ + Vector((0, L * .6, .01)), at_ + Vector((0, L, .055)), .024, "Spine2" if z < 1.55 else "Spine3"))
hit, front, _, _ = mid.ray_cast(Vector((0, -2, CORE.z)), Vector((0, 1, 0))); CORE = front.copy(); print("CORE", CORE)

mark("plates")
# Claws over the tips of fingers and toes, found where the surface runs out furthest
tips = []
def outer(sel, d, gap, count):
    """The furthest points along `d`, no two closer than `gap`."""
    r = []
    for co in sorted(sel, key=lambda c: -c.dot(d)):
        if all((co - x).length > gap for x in r): r.append(co)
        if len(r) == count: break
    return r
verts = [v.co.copy() for v in mid.data.vertices if v.co.x > 0]
toes = outer([c for c in verts if c.z < .09 and c.y < -.24], Vector((0, -1, 0)), .035, 4)
for c in toes:
    for k, s in ((1, "L"), (-1, "R")): plates.append(horn((c.x * k, c.y + .045, c.z + .012), (c.x * k, c.y - .025, c.z + .030), (c.x * k, c.y - .075, .006), .021, s + "LegDigit1", flat=.8))

# --- The body itself, light enough for the game; its fine shape is kept in a normal map
body = reduced(high, 12500, "body"); skin(body); body.data.materials.clear(); body.data.materials.append(mat("vorax_hide"))
for o, n, b in ((skull, 1900, "Head"), (jaw, 420, "Jaw"), (teeth, 500, "Head"), (eyes, 160, "Head")):
    r = reduced(o, n, o.name + "_low"); follow(r, b); r.data.materials.clear(); r.data.materials.append(mat("vorax_glow" if o is eyes else "vorax_bone")); globals()[o.name + "_low"] = r
for o in plates: o.data.materials.clear(); o.data.materials.append(mat("vorax_bone"))
lower = {v.index for v in teeth_low.data.vertices if v.co.z < 2.0585 and v.co.z < 2.036 + .0}; g = teeth_low.vertex_groups.new(name="Jaw"); g.add(list(lower), 1, "REPLACE"); teeth_low.vertex_groups["Head"].remove(list(lower))
gem = lathe(CORE + Vector((0, .022, 0)), Vector((0, -1, 0)), [(-.01, .040), (.012, .037), (.026, .020), (.034, .003)], "Spine3", "vorax_glow", 8)
for v in gem.data.vertices: v.co.z = CORE.z + (v.co.z - CORE.z) * (1.9 if v.co.z < CORE.z else 1.25)
glow = join([eyes_low, gem]); bone = join([skull_low, jaw_low, teeth_low] + plates); print("BONE", sum(len(p.vertices) - 2 for p in bone.data.polygons), "BODY", len(body.data.polygons))
def unwrap(o):
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name="UVMap"); bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004); bpy.ops.object.mode_set(mode="OBJECT")
for o in (high, skull, jaw, teeth, eyes, mid): o.hide_render = True # they would shade their own copies
for o in (body, bone): unwrap(o)
for o in (body, bone, glow):
    for q in o.data.polygons: q.use_smooth = True
bpy.ops.object.select_all(action="DESELECT"); bone.select_set(True); bpy.context.view_layer.objects.active = bone; bpy.ops.object.shade_smooth_by_angle(angle=.75)

mark("meshes")
# --- Colours: dark violet hide with cords of muscle, weathered bone, and light that shows only in cracks
SIZE = 1024; ready_to_bake(.16); scene.cycles.samples = 16
pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1); posb, aob = bake([bone], SIZE, "POS"), np.clip(bake([bone], SIZE, "AO"), 0, 1)
def bake_shape():
    img = bpy.data.images.new("nrm", SIZE, SIZE, float_buffer=True); img.colorspace_settings.name = "Non-Color"; t = body.data.materials[0].node_tree; t.nodes.clear(); o = t.nodes.new("ShaderNodeOutputMaterial"); s = t.nodes.new("ShaderNodeBsdfPrincipled"); t.links.new(s.outputs[0], o.inputs[0]); n = t.nodes.new("ShaderNodeTexImage"); n.image = img; t.nodes.active = n
    if not high.data.materials: high.data.materials.append(mat("clay"))
    high.hide_render = False; bpy.ops.object.select_all(action="DESELECT"); high.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = body; bpy.ops.object.bake(type="NORMAL", use_selected_to_active=True, cage_extrusion=.012, max_ray_distance=.03, margin=8); high.hide_render = True; return np.array(img.pixels[:], np.float32).reshape(SIZE, SIZE, 4)[:, :, :3]
shape = bake_shape()
mark("baked")
# Which way the muscle runs: along each limb, so fibres are noise stretched along the nearest bone
ax = np.zeros_like(pos); near = np.full(pos.shape[:2], 9., np.float32); m = np.stack([np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]], -1)
for a, b in ((A1, A2), (A2, A3), (A3, J["Tip"]), (X1, X2), (X2, X3), (X3, J["xTip"]), (L1, L2), (L2, L3), (L3, J["LegDigit1"]), (Vector((.12, 0, 1.2)), Vector((.16, 0, 1.9))), (P["Neck1"], P["Head"])):
    a, b = np.array(a), np.array(b); d = b - a; t = np.clip(((m - a) @ d) / (d @ d), 0, 1); r = np.linalg.norm(m - a - t[..., None] * d, axis=-1); w = r < near; near = np.where(w, r, near); ax = np.where(w[..., None], d / np.linalg.norm(d), ax)
run_ = (m * ax).sum(-1, keepdims=True); q = (m - ax * run_) + ax * run_ * .16; warp = (fbm(pos * 9 + 3) - .5)[..., None] * .035
fibre = np.abs(vn((q + warp) * 62) - .5) * 2; fine = fbm(pos * 90 + 11); crease, cell = voronoi(pos * 26 + (fbm(pos * 14) - .5)[..., None] * 1.6, 3)
height = blur(sm(.02, .55, fibre) * .8 + fine * .28 + sm(0, .10, crease) * .22, .7); extra = bumps(height, 2.6) * 2 - 1; base_n = shape * 2 - 1; nrm = np.stack([base_n[..., 0] + extra[..., 0], base_n[..., 1] + extra[..., 1], np.clip(base_n[..., 2], .3, 1)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True); save(nrm * .5 + .5, f"{OUT}/hide_n.png")
n1, n2 = fbm(pos * 5 + 20), fbm(pos * 22 + 8); hide = np.array([.080, .058, .092]) * (.55 + .9 * n2)[..., None] * (.45 + .75 * sm(.02, .5, fibre))[..., None]; pale = sm(.50, .72, n1)[..., None]; hide = hide * (1 - .45 * pale) + np.array([.170, .128, .165]) * .45 * pale; hide *= (.30 + .70 * ao)[..., None]
# Veins: thin cracks that branch, only near the core, on the forearms, the shoulders and down the spine
line, _ = voronoi(pos * np.array([7.5, 7.5, 5.]) + (fbm(pos * 11 + 60) - .5)[..., None] * 1.5, 9); thin = np.exp(-(line / .030) ** 2); halo = np.exp(-(line / .11) ** 2)
def around(c, r): return np.exp(-(np.linalg.norm(m - np.array(c), axis=-1) / r) ** 2)
where = np.clip(around(CORE, .17) * 1.4 + .9 * around(A2.lerp(A3, .45), .17) + .75 * around(X2.lerp(X3, .45), .15) + .55 * around(A1, .14) + .6 * around((0, .22, 1.7), .22) + .35 * around(L1.lerp(L2, .55), .12), 0, 1) * sm(.36, .56, fbm(pos * 6 + 90))
violet = np.array([.46, .10, 1.0]); e = violet * (thin * where)[..., None] * 1.0 + violet * (halo * where)[..., None] * .10; socket = np.exp(-(np.linalg.norm((pos - np.array(CORE)) * np.array([1, 1, .7]), axis=-1) / .062) ** 2); e = e + violet * socket[..., None] * .35
hide = hide * (1 - .6 * (halo * where)[..., None]); dust = sm(.45, .02, pos[..., 2]) * (.2 + .5 * n1); hide = hide * (1 - .5 * dust[..., None]) + np.array([.17, .145, .115]) * .5 * dust[..., None]
reach_ = np.minimum(np.linalg.norm(m - np.array(J["Tip"]), axis=-1), np.linalg.norm(m - np.array(J["xTip"]), axis=-1)); claw = sm(.075, .045, reach_ + .02 * (n2 - .5))[..., None]; hide = hide * (1 - claw) + np.array([.30, .26, .22]) * (.35 + .8 * n2)[..., None] * claw
save(srgb(hide), f"{OUT}/hide_c.png"); rough = np.clip(.66 + .22 * n2 - .10 * sm(.4, .9, fibre), .4, .95); save(np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1), f"{OUT}/hide_r.png"); save(srgb(np.clip(e, 0, 1)), f"{OUT}/hide_e.png")
b1, b2, b3 = fbm(posb * 7 + 9), fbm(posb * 34 + 5), fbm(posb * 95 + 2); cr, _ = voronoi(posb * 9 + (fbm(posb * 17 + 4) - .5)[..., None] * 1.1, 6); crack = np.exp(-(cr / .022) ** 2) * sm(.44, .60, b1); a = aob
ivory = np.array([.50, .445, .400]) * (.62 + .42 * b1 + .16 * b3)[..., None]; stain = sm(.55, .12, a)[..., None]; ivory = ivory * (1 - .8 * stain) + np.array([.085, .060, .075]) * .8 * stain; blotch = sm(.46, .68, b1 * .5 + b2 * .5)[..., None]; ivory = ivory * (1 - .6 * blotch) + np.array([.20, .150, .145]) * .6 * blotch; ivory *= ((1 - .75 * crack) * (.45 + .55 * a))[..., None]
save(srgb(ivory), f"{OUT}/bone_c.png"); r = np.clip(.62 + .25 * (b2 - .5) + .2 * stain[..., 0], .45, .95); save(np.stack([np.ones_like(r), r, np.zeros_like(r)], -1), f"{OUT}/bone_r.png"); save(bumps(blur(b3 * .35 + b2 * .35 - crack * .8, .8), 2.2), f"{OUT}/bone_n.png")
# The spikes of the shoulders light up towards their tips
mb = np.stack([np.abs(posb[..., 0]), posb[..., 1], posb[..., 2]], -1); tip = np.zeros(posb.shape[:2], np.float32)
for d, L, at0 in (((.10, .35, 1), .17, A1 + Vector((-.01, .05, .135))), ((.40, .30, 1), .20, A1 + Vector((.10, .04, .115))), ((-.10, .9, .75), .20, A2 + Vector((0, .055, .035)))): e_ = np.array(at0 + Vector(d).normalized() * L); tip = np.maximum(tip, sm(L * .85, .0, np.linalg.norm(mb - e_, axis=-1)))
save(srgb(np.clip(violet * (tip ** 1.6 * (.35 + .5 * b2) + crack * around(A1, .01) * 0 + crack * np.exp(-(np.linalg.norm(mb - np.array(CORE), axis=-1) / .16) ** 2) * .8)[..., None], 0, 1)), f"{OUT}/bone_e.png")
finish("vorax_hide", OUT, "hide_c", "hide_r", "hide_n", "hide_e"); finish("vorax_bone", OUT, "bone_c", "bone_r", "bone_n", "bone_e"); finish("vorax_glow", OUT, glow=(.52, .16, 1.0))

mark("painted"); exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "vorax_motion.py"), encoding="utf-8").read())
mark("posed"); whole = join([body, bone, glow]); whole.name = whole.data.name = "vorax_lod0"; far = far_copy(whole, "vorax_lod1", .30)
rig.build("Vorax", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/vorax.blend"); export(f"{OUT}/vorax.glb"); print("DONE", len(rig.order), "bones")
