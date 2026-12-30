"""Shapes Vorax's body from AaronJOlson's "Wolfman" (CC Attribution): no head or tail, heavier muscle, a second pair of arms fused into the ribs.

blender -b --factory-startup -P vorax_shape.py -- <wolfman.glb> <out folder>
Writes shape.blend for vorax.py. Metres, z up, face towards -y.
"""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix, noise
SRC, OUT = sys.argv[-2:]
K = .178; Z0 = .92
def at(x, y, z): return Vector((x * K, (y + .25) * K, (z - Z0) * K))
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=SRC); bpy.context.view_layer.update()
bm = bmesh.new()
for o in scene.objects:
    if o.type == "MESH" and len(o.data.polygons):
        m = o.data.copy(); m.transform(o.matrix_world); bm.from_mesh(m)
for o in list(scene.objects): bpy.data.objects.remove(o)
bmesh.ops.transform(bm, matrix=Matrix.Scale(K, 4) @ Matrix.Translation((0, .25, -Z0)), verts=bm.verts); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0004)
def cut(co, no, keep):
    """Removes what lies beyond a plane, only within a region, and closes the hole."""
    g = [f for f in bm.faces if keep(f.calc_center_median())]; e = {x for f in g for x in f.edges}; v = {x for f in g for x in f.verts}; bmesh.ops.bisect_plane(bm, geom=g + list(e) + list(v), plane_co=co, plane_no=no)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if keep(f.calc_center_median()) and (f.calc_center_median() - co).dot(no) > 0], context="FACES")
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().y < at(0, -1.45, 0).y and f.calc_center_median().z > at(0, 0, 10.2).z], context="FACES")
cut(at(0, -.95, 11.6), Vector((0, -1, .28)).normalized(), lambda c: c.z > at(0, 0, 10.95).z and abs(c.x) < 1.05 * K)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.calc_center_median().x) < .30 * K and f.calc_center_median().y > at(0, .5, 0).y and f.calc_center_median().z < at(0, 0, 7.0).z], context="FACES")
cut(at(0, .95, 7.3), Vector((0, .75, -.66)).normalized(), lambda c: c.z < at(0, 0, 8.3).z and abs(c.x) < .34 * K and c.y > at(0, .5, 0).y)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
print("BODY", len(bm.verts), "open edges", sum(e.is_boundary for e in bm.edges))

# Joints of the left side, measured on the source
J = {"Hips": at(0, .35, 8.0), "Spine1": at(0, .3, 8.9), "Spine2": at(0, .2, 9.9), "Chest": at(0, .05, 10.7), "Neck1": at(0, -.55, 11.7), "Arm1": at(1.55, .0, 11.0), "Arm21": at(2.75, .72, 9.35), "ArmPalm": at(4.0, -.05, 7.85), "Tip": at(4.35, -.65, 6.6), "Leg1": at(.80, .25, 7.9), "Leg2": at(1.45, -1.15, 5.65), "LegAnkle": at(1.10, .45, 3.0), "LegDigit1": at(1.45, -1.0, 1.45)}
def step(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def swell(p, a, b, f):
    """Pushes a point away from the line a-b by factor f(t)."""
    t = (p - a).dot(b - a) / (b - a).length_squared; c = a + (b - a) * min(1, max(0, t)); return (p - c) * (f(t) - 1)
def armness(p):
    """Whether a point belongs to the arm: beyond a line that runs down from the armpit, well clear of ribs and thighs."""
    z = p.z / K + Z0; edge = 1.62 + .55 * step(10.3, 9.3, z) + .45 * step(9.2, 8.0, z); return step(edge - .22, edge + .30, p.x / K) * step(5.4, 6.0, z)
bump = lambda t, m, w: math.exp(-((t - m) / w) ** 2)
for v in bm.verts:
    k = 1 if v.co.x >= 0 else -1; p = Vector((abs(v.co.x), v.co.y, v.co.z)); d = Vector(); arm = armness(p)
    if arm > 0:
        to_wrist = step(-.1, .1, (p - J["ArmPalm"]).dot((J["ArmPalm"] - J["Arm21"]).normalized())); fore = step(-.10, .10, (p - J["Arm21"]).dot((J["ArmPalm"] - J["Arm1"]).normalized()))
        d += arm * ((1 - fore) * swell(p, J["Arm1"], J["Arm21"], lambda t: 1.32 + .34 * bump(t, .15, .3) + .30 * bump(t, .6, .3)) + fore * (1 - to_wrist) * swell(p, J["Arm21"], J["ArmPalm"], lambda t: 1.32 + .38 * bump(t, .28, .3)) + to_wrist * (p - J["ArmPalm"]) * .30)
    trunk = (1 - arm) * step(J["Spine1"].z - .05, J["Chest"].z - .02, p.z); d += trunk * Vector((p.x * .34, (p.y - .02) * .24, 0)) + (1 - arm) * Vector((0, 0, .02)) * step(.1, .3, p.x) * trunk
    waist = bump(p.z, J["Spine1"].z, .13) * (1 - arm); d += waist * Vector((p.x * .06, (p.y - .05) * .12, 0))
    leg = 1 - step(J["Leg1"].z - .06, J["Leg1"].z + .10, p.z)
    if leg > 0 and p.x < .62:
        if p.z > J["Leg2"].z: d += leg * swell(p, J["Leg1"], J["Leg2"], lambda t: 1.12 + .12 * bump(t, .4, .35))
        elif p.z > J["LegAnkle"].z: d += swell(p, J["Leg2"], J["LegAnkle"], lambda t: 1.16 + .16 * bump(t, .35, .3))
        else: d += Vector(((p.x - J["LegAnkle"].x - .03) * .28, (p.y - .02) * .10, 0))
    d += Vector((0, .05, 0)) * bump(p.x, 0, .07) * bump(p.z, J["Hips"].z - .05, .07) * step(-.02, -.12, p.y) # a flat groin
    d.x *= k; v.co += d
base = bpy.data.meshes.new("base"); bm.to_mesh(base); bm.free()
def shifted(p):
    """Where a joint ends up after the bulking: joints lie on the lines, only the trunk's own spread moves the shoulder."""
    return p + Vector((.018, 0, .012)) if p in (J["Arm1"],) else p

# The lower arms: the same arm, a little smaller, further down, back and turned
SHOULDER = J["Arm1"]
UNDER = Matrix.Translation(Vector((.215, .075, J["Arm1"].z - .27))) @ Matrix.Rotation(.24, 4, "Y") @ Matrix.Rotation(.20, 4, "X") @ Matrix.Scale(.86, 4) @ Matrix.Translation(-SHOULDER)
LIFT = Matrix.Translation(Vector((.045, -.01, .03)) + SHOULDER) @ Matrix.Rotation(-.26, 4, "Y") @ Matrix.Scale(1.06, 4) @ Matrix.Translation(-SHOULDER) # and the upper pair is raised away from them
low = bmesh.new(); low.from_mesh(base); low.verts.ensure_lookup_table(); bmesh.ops.delete(low, geom=[f for f in low.faces if f.calc_center_median().x < 0 or armness(f.calc_center_median()) < .3], context="FACES")
bmesh.ops.bisect_plane(low, geom=low.verts[:] + low.edges[:] + low.faces[:], plane_co=SHOULDER + (J["Arm21"] - SHOULDER) * .22, plane_no=SHOULDER - J["Arm21"], clear_outer=True)
seen, best = set(), [] # keep only the arm itself
for f in low.faces:
    if f in seen: continue
    s, isl = [f], []; seen.add(f)
    while s:
        g = s.pop(); isl.append(g)
        for e in g.edges:
            for h in e.link_faces:
                if h not in seen: seen.add(h); s.append(h)
    if len(isl) > len(best): best = isl
best = set(best); bmesh.ops.delete(low, geom=[f for f in low.faces if f not in best], context="FACES"); bmesh.ops.holes_fill(low, edges=[e for e in low.edges if e.is_boundary], sides=0); arm_mesh = bpy.data.meshes.new("arm"); low.to_mesh(arm_mesh); low.free()
whole = bmesh.new(); whole.from_mesh(base); id_ = whole.verts.layers.int.new("part")
# the upper arms turn about the shoulder, fading out over the shoulder itself
for v in whole.verts:
    k = 1 if v.co.x >= 0 else -1; p = Vector((abs(v.co.x), v.co.y, v.co.z)); t = armness(p) # taken before the raise, on the swollen shape
    if t: q = p.lerp(LIFT @ p, t); v.co = Vector((q.x * k, q.y, q.z))
for k in (1, -1):
    m = arm_mesh.copy(); m.transform(Matrix.Diagonal((k, 1, 1, 1)) @ UNDER); n0 = len(whole.verts); whole.from_mesh(m); whole.verts.ensure_lookup_table()
    for v in whole.verts[n0:]: v[id_] = 1
def ball(into, c, r, rot=(0, 0, 0), part=0, sides=(1,)):
    """A stretched ball: the clay that closes gaps and that the skull is made of."""
    for k in sides:
        m = Matrix.Translation(Vector((c[0] * k, c[1], c[2]))) @ (Matrix.Rotation(rot[2] * k, 4, "Z") @ Matrix.Rotation(rot[1] * k, 4, "Y") @ Matrix.Rotation(rot[0], 4, "X")) @ Matrix.Diagonal((*r, 1)); g = bmesh.ops.create_icosphere(into, subdivisions=4, radius=1, matrix=m)
        lay = into.verts.layers.int.get("part")
        if lay:
            for v in g["verts"]: v[lay] = part
BOTH = (1, -1)
ball(whole, (0, -.045, 1.855), (.22, .165, .15)); ball(whole, (.10, -.10, 1.80), (.13, .10, .09), (0, .1, 0), sides=BOTH); ball(whole, (0, .075, 1.19), (.09, .115, .19)); ball(whole, (.075, .10, 1.17), (.10, .10, .13), sides=BOTH); ball(whole, (.10, -.02, 1.925), (.13, .11, .06), (0, .35, 0), sides=BOTH)       # collar and seat
ball(whole, (.155, .06, 1.62), (.14, .12, .16), (0, .3, 0), sides=BOTH)                                                                                      # the ribs that carry the lower arms
for i in range(9): t = i / 8; ball(whole, (0, -.08 - .26 * t, 1.93 + .16 * t + .03 * math.sin(t * 3.1)), (.105 - .035 * t, .085 - .02 * t, .085 - .02 * t), part=2)   # neck
for i in range(26): t = i / 25; ball(whole, (.085 - .035 * t, -.15 - .20 * t, 1.88 + .17 * t), (.026, .03, .03), part=2, sides=BOTH)                              # its cords
bmesh.ops.recalc_face_normals(whole, faces=whole.faces); parts = bpy.data.meshes.new("parts"); whole.to_mesh(parts); whole.free()
p_obj = bpy.data.objects.new("parts", parts); scene.collection.objects.link(p_obj)
high = bpy.data.objects.new("high", parts.copy()); scene.collection.objects.link(high); bpy.context.view_layer.objects.active = high; high.select_set(True)
high.data.remesh_voxel_size = .0065; high.data.use_remesh_preserve_volume = True; bpy.ops.object.voxel_remesh()
s = high.modifiers.new("s", "SMOOTH"); s.factor = .5; s.iterations = 14; bpy.ops.object.modifier_apply(modifier="s"); print("HIGH", len(high.data.vertices))
# Melt the joins of the lower arms into the ribs
g = high.vertex_groups.new(name="join")
for v in high.data.vertices:
    c = Vector((abs(v.co.x), v.co.y, v.co.z)); w = 1 - step(.07, .16, (c - Vector((.20, .06, SHOULDER.z - .26))).length)
    w = max(w, .9 * (1 - step(.17, .27, (c - Vector((.04, -.12, 1.90))).length)) * (1 - step(1.95, 2.0, c.z)))
    if w > 0: g.add([v.index], w, "REPLACE")
s = high.modifiers.new("j", "SMOOTH"); s.factor = .6; s.iterations = 40; s.vertex_group = "join"; bpy.ops.object.modifier_apply(modifier="j"); high.vertex_groups.clear()
# --- Skull: a long swept dome over a short muzzle, cheeks drawn back into spikes, and a lean jaw below
def clay(name, build, voxel, smooth):
    b = bmesh.new(); build(b); bmesh.ops.recalc_face_normals(b, faces=b.faces); m = bpy.data.meshes.new(name); b.to_mesh(m); b.free(); o = bpy.data.objects.new(name, m); scene.collection.objects.link(o); bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o; m.remesh_voxel_size = voxel; bpy.ops.object.voxel_remesh(); s = o.modifiers.new("s", "SMOOTH"); s.factor = .5; s.iterations = smooth; bpy.ops.object.modifier_apply(modifier="s")
    for q in o.data.polygons: q.use_smooth = True
    return o
def spike(into, a, b, c, r, sides=(1,), flat=.6, n=14, tip=.0045):
    """A curved, tapering spike through three points."""
    a, b, c = Vector(a), Vector(b), Vector(c)
    for k in sides:
        rings = []
        for i in range(n):
            t = i / (n - 1); p = a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t; d = ((b - a) * (1 - t) + (c - b) * t).normalized(); u = d.cross(Vector((1, 0, 0))).normalized(); w = d.cross(u); q = max(tip, r * (1 - t) ** .8)
            rings.append([into.verts.new((x.x * k, x.y, x.z)) for x in (p + u * math.cos(h) * q + w * math.sin(h) * q * flat for h in (j / 12 * math.tau for j in range(12)))])
        for x, y in zip(rings, rings[1:]):
            for j in range(12): into.faces.new((x[j], x[(j + 1) % 12], y[(j + 1) % 12], y[j]))
        into.faces.new(rings[0]); into.faces.new(rings[-1])
def skull(b):
    ball(b, (0, -.36, 2.165), (.088, .150, .078), (.10, 0, 0)); ball(b, (0, -.235, 2.205), (.078, .15, .058), (-.22, 0, 0)); ball(b, (0, -.47, 2.150), (.062, .062, .046), (.35, 0, 0))
    ball(b, (.046, -.468, 2.150), (.040, .062, .020), (.30, .35, -.35), sides=BOTH); ball(b, (0, -.505, 2.092), (.042, .052, .036), (.5, 0, 0)); ball(b, (.030, -.500, 2.072), (.020, .045, .024), (.3, 0, .25), sides=BOTH)
    ball(b, (.070, -.395, 2.095), (.018, .075, .030), (.1, 0, .12), sides=BOTH)
    spike(b, (.066, -.34, 2.085), (.105, -.25, 2.07), (.125, -.15, 2.125), .026, BOTH); spike(b, (.066, -.30, 2.185), (.105, -.20, 2.22), (.125, -.07, 2.30), .034, BOTH); spike(b, (.036, -.20, 2.24), (.055, -.09, 2.27), (.055, .02, 2.36), .032, BOTH); spike(b, (0, -.17, 2.235), (0, -.05, 2.25), (0, .06, 2.29), .034)
    spike(b, (0, -.45, 2.195), (0, -.30, 2.262), (0, -.12, 2.262), .020, flat=.7); spike(b, (.055, -.44, 2.175), (.085, -.38, 2.215), (.095, -.27, 2.245), .018, BOTH)
sk = clay("skull", skull, .0042, 7)
def jaw(b):
    ball(b, (0, -.478, 2.018), (.030, .040, .018), (-.15, 0, 0))
    for i in range(9): t = i / 8; ball(b, (.030 + .036 * t, -.475 + .125 * t, 2.020 + .045 * t * t), (.013, .02, .018 + .008 * t), sides=BOTH)
    spike(b, (0, -.495, 2.012), (0, -.512, 1.992), (0, -.505, 1.965), .014)
clay("jaw", jaw, .0040, 3)
def teeth(b):
    for i in range(6): t = i / 5; x, y = .010 + .034 * t, -.549 + .085 * t * t + .012 * t; L = .024 - .010 * t + (.010 if i == 1 else 0); spike(b, (x, y, 2.066), (x, y - .004, 2.066 - L * .6), (x, y, 2.066 - L), .0055, BOTH, 1, 8, .0024)
    for i in range(5): t = i / 4; x, y = .008 + .032 * t, -.515 + .075 * t; spike(b, (x, y, 2.030), (x, y - .004, 2.044), (x, y - .002, 2.054 - .006 * t), .0050, BOTH, 1, 8, .0024)
clay("teeth", teeth, .0020, 1)
def eyes(b): ball(b, (.047, -.507, 2.122), (.026, .016, .0085), (.1, -.42, -.55), sides=BOTH)
clay("eyes", eyes, .0025, 1)
R = dict(J)
for n in ("Arm21", "ArmPalm", "Tip"): R[n] = LIFT @ J[n]
R["Arm1"] = LIFT @ SHOULDER
for n in ("Arm1", "Arm21", "ArmPalm", "Tip"): R["x" + n] = UNDER @ J[n]
for n, p in R.items(): scene["J_" + n] = list(p)
for q in high.data.polygons: q.use_smooth = True
zs = [v.co.z for v in high.data.vertices]; xs = [v.co.x for v in high.data.vertices]; print("SIZE", min(zs), max(zs), max(xs)); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/shape.blend"); print("DONE")
