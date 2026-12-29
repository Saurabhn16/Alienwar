"""Builds Crystalon, the crystal alien, from Satwik.Bandi's "lava monster" (body) and the clips of Riltariki's "Low-poly orc" (motion), both CC Attribution.

blender -b --factory-startup -P crystalon.py -- <lava monster.glb> <orc.glb> <out folder>
New: every crystal, the plated suit, the eyes and the chest core, how he carries his arms, and the lance and air clips.
"""
import bpy, sys, os, math, random
import numpy as np
from mathutils import Vector, Matrix, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
BODY, ORC, OUT = sys.argv[-3:]; R = random.Random(5)
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
def load(file):
    before = set(bpy.data.objects); acts = set(bpy.data.actions); bpy.ops.import_scene.gltf(filepath=file); new = [o for o in bpy.data.objects if o not in before]; return next(o for o in new if o.type == "ARMATURE"), new, [a for a in bpy.data.actions if a not in acts]
orc, orc_all, orc_clips = load(ORC); arm, arm_all, _ = load(BODY)
def table(old, pattern, middle):
    t = {}
    for b in old.data.bones:
        n = b.name.rsplit("_", 1)[0]
        if n in middle: t[b.name] = middle[n]
        for side, s in pattern[0]:
            for a, z in pattern[1].items():
                if n == pattern[2].format(side, a): t[b.name] = s + z
    return t
S = Rig(orc, table(orc, ((("L", "L"), ("R", "R")), {"Clavicle": "ArmCollarbone", "UpperArm": "Arm1", "Forearm": "Arm21", "Hand": "ArmPalm", "Thigh": "Leg1", "Calf": "Leg2", "Foot": "LegAnkle"}, "Bip001 {} {}"), {"Bip001 Pelvis": "Hips", "Bip001 Spine": "Spine1", "Bip001 Spine1": "Spine2", "Bip001 Spine2": "Spine3", "Bip001 Neck": "Neck1", "Bip001 Head": "Head"}), .75, (-.19 * .75, .05 * .75, 1.96 * .75))
hand = {f"Hand{a}{k}": f"ArmDigit{i + 1}{k}" for i, a in enumerate(("Thumb", "Index", "Middle")) for k in (1, 2, 3)}
rig = Rig(arm, table(arm, ((("Left", "L"), ("Right", "R")), {"Shoulder": "ArmCollarbone", "Arm": "Arm1", "ForeArm": "Arm21", "Hand": "ArmPalm", "UpLeg": "Leg1", "Leg": "Leg2", "Foot": "LegAnkle", "ToeBase": "LegDigit1", **hand}, "mixamorig:{}{}"), {"mixamorig:Hips": "Hips", "mixamorig:Spine": "Spine1", "mixamorig:Spine1": "Spine2", "mixamorig:Spine2": "Spine3", "mixamorig:Neck": "Neck1", "mixamorig:Head": "Head"}), .86, (0, .12 * .86, 1.21 * .86)); P = rig.P
body = rig.mesh(bpy.data.objects[next(o.name for o in arm_all if o.name.startswith("Object_7"))])
q = body.modifiers.new("d", "DECIMATE"); q.ratio = .21; bpy.context.view_layer.objects.active = body; bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); bpy.ops.object.modifier_apply(modifier="d")
front_hip = P["Hips"].y - .125
for v in body.data.vertices:  # smooth armour rather than cloth at the front of the hips
    if abs(v.co.x) < .13 and .85 < v.co.z < 1.2 and v.co.y < front_hip: v.co.y = front_hip + (v.co.y - front_hip) * .15
body.data.materials.append(mat("crystalon_suit"))

# --- Crystals: six-sided, tapering, a little crooked. They grow out of the body and follow one bone.
grown = []
def shard(root, to, length, r, bone, sides=6, flat=.8):
    d = Vector(to).normalized(); a = d.cross(Vector((.3, .2, 1)) if abs(d.z) < .8 else Vector((1, .1, 0))).normalized(); b = d.cross(a); spin = R.uniform(0, 1); skew = a * R.uniform(-.1, .1) * length + b * R.uniform(-.1, .1) * length; root = Vector(root); rings = []
    for t, k in ((-.14, .84), (.16, 1.), (.68, .92)):
        r *= 1.09 if t < 0 else 1; c = root + d * length * t + skew * max(0, t); w = [R.uniform(.86, 1.12) for _ in range(sides)]; rings.append([c + (a * math.cos((i + spin) / sides * math.tau) + b * math.sin((i + spin) / sides * math.tau) * flat) * r * k * w[i] for i in range(sides)])
    tip = root + d * length + skew + a * R.uniform(-.25, .25) * r; verts, faces, uvs, shift = [], [], [], R.randrange(8) / 8
    def face(pts, ts, i):
        n = len(verts); verts.extend(pts); faces.append(tuple(range(n, n + len(pts)))); u = shift + i / 8; uvs.extend([(u + .02 + .085 * (j in (1, 2)), max(.01, min(.99, t))) for j, t in enumerate(ts)])
    for i in range(sides):
        j = (i + 1) % sides
        for lo, hi, t0, t1 in ((rings[0], rings[1], 0, .30), (rings[1], rings[2], .30, .74)): face([lo[i], lo[j], hi[j], hi[i]], (t0, t0, t1, t1), i)
        face([rings[2][i], rings[2][j], tip], (.76, .76, 1), i)
    m = bpy.data.meshes.new("c"); m.from_pydata(verts, [], faces); l = m.uv_layers.new(name="UVMap")
    for p in m.polygons:
        for k, v in zip(p.loop_indices, p.vertices): l.data[k].uv = uvs[v]
    m.materials.append(mat("crystalon_crystal")); o = bpy.data.objects.new("c", m); scene.collection.objects.link(o); o.vertex_groups.new(name=bone).add(range(len(verts)), 1, "REPLACE"); bm = bmesh.new(); bm.from_mesh(m); c = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    for f in bm.faces:
        f.normal_update(); mid = f.calc_center_median(); axis = root + d * (mid - root).dot(d)
        if f.normal.dot(mid - axis) < 0: f.normal_flip()
    bm.to_mesh(m); bm.free(); grown.append(o)
for s, k in (("L", 1), ("R", -1)):
    f = lambda x, y, z: Vector((k * x, y, z)); a1, a2, ap, l1, l2, la = (P[s + n] for n in ("Arm1", "Arm21", "ArmPalm", "Leg1", "Leg2", "LegAnkle")); col = s + "ArmCollarbone"
    sh = a1 + f(.05, 0, .05)
    for at, to, L, r in ((f(.02, .02, .02), (.55, .10, 1), .46, .105), (f(.09, .0, -.02), (1, .05, .55), .36, .10), (f(.07, -.08, -.03), (.85, -.55, .35), .27, .085), (f(.05, .10, -.03), (.75, .75, .35), .30, .085), (f(.0, -.09, .03), (.25, -.55, .9), .22, .07), (f(.11, .02, -.09), (1, .1, .15), .22, .085)): shard(sh + at, f(*to), L, r, s + "Arm1" if at.x * k > .04 else col)
    ax = (ap - a2).normalized(); out = (f(1, 0, .75) - ax * f(1, 0, .75).dot(ax)).normalized(); side = ax.cross(out)
    for t, o_, sd, dr, L, r in ((.10, .045, 0, (-.95, .55, 0), .40, .080), (.30, .055, .02, (.55, .75, .1), .30, .085), (.55, .050, -.02, (.85, .5, -.1), .34, .080), (.35, .030, .07, (.6, .35, .75), .26, .070), (.35, .030, -.07, (.6, .35, -.75), .26, .070), (.75, .040, .03, (1, .35, .2), .24, .06)): shard(a2 + ax * (ap - a2).length * t + out * o_ + side * sd, ax * dr[0] + out * dr[1] + side * dr[2], L, r, s + "Arm21")
    leg = (la - l2).normalized()
    for t, x_, y_, to, L, r in ((.10, 0, -.085, (.05, -.45, 1), .30, .075), (.38, .03, -.08, (.25, -.4, 1), .27, .07), (.36, -.035, -.08, (-.1, -.4, 1), .24, .06), (.68, .0, -.065, (.05, -.3, 1), .25, .055), (.25, .075, -.01, (.8, .0, .8), .24, .06)): shard(l2 + leg * (la - l2).length * t + f(x_, y_, 0), f(*to), L, r, s + "Leg2")
    for t, x_, y_, to, L, r in ((.22, .125, -.05, (.75, -.25, -.75), .28, .085), (.40, .115, .02, (.7, .15, -.8), .25, .075), (.18, .09, -.11, (.35, -.55, -.85), .24, .07)): shard(l1 + (l2 - l1) * t + f(x_, y_, 0), f(*to), L, r, s + "Leg1")
    shard(P["Spine3"] + f(.12, -.14, .16), f(.8, -.35, .45), .24, .07, "Spine3"); shard(P["Spine3"] + f(.07, .17, .06), f(.35, .9, .55), .32, .075, "Spine3")
top = max((v.co for v in body.data.vertices if abs(v.co.x) < .03), key=lambda c: c.z).copy(); H = lambda x, y, z: Vector((x, top.y + y, top.z + z))
shard(H(0, -.03, -.03), (0, .32, 1), .40, .070, "Head"); shard(H(0, .07, -.05), (0, .85, .75), .26, .06, "Head")
for k in (1, -1):
    shard(H(k * .055, -.02, -.045), (k * .45, .35, 1), .28, .055, "Head"); shard(H(k * .085, .02, -.10), (k * .8, .55, .55), .24, .05, "Head"); shard(H(k * .075, -.04, -.24), (k * .55, .15, -.55), .13, .035, "Head"); shard(H(k * .03, -.12, -.055), (k * .3, -.12, 1), .13, .032, "Head")
shard(P["Neck1"] + Vector((0, .15, -.02)), (0, .85, .65), .30, .07, "Spine3"); shard(P["Spine2"] + Vector((0, .19, .04)), (0, 1, .35), .24, .06, "Spine2")
crystals = join(grown)

# --- Eyes and core sit on the surface, found by looking for it
def skin_y(x, z, r=.03): return min(v.co.y for v in body.data.vertices if abs(v.co.x - x) < r and abs(v.co.z - z) < r)
lights = []
for k in (1, -1):
    z = top.z - .135; y = skin_y(k * .05, z, .035) - .006; q_ = [Vector((k * .018, y - .004, z - .012)), Vector((k * .075, y + .022, z + .016)), Vector((k * .072, y + .026, z + .034)), Vector((k * .022, y - .001, z + .004))]
    lights.append(solid(q_ + [v + Vector((0, .03, 0)) for v in q_], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "Head", "crystalon_core"))
zc = P["Spine3"].z - .015; core = Vector((0, skin_y(0, zc, .05) + .012, zc)); mount = hexagon(core, .10, .07, -.03, .078, "Spine3", "crystalon_mount"); lights.append(hexagon(core, .057, 0, -.038, .049, "Spine3", "crystalon_core"))

# --- The suit: interlocking plates with a thin teal light in some of the joints
bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); bpy.context.view_layer.objects.active = body
while len(body.data.uv_layers) > 1: body.data.uv_layers.remove(body.data.uv_layers[-1])
body.data.uv_layers[0].name = "UVMap"; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004, area_weight=0); bpy.ops.object.mode_set(mode="OBJECT")
SIZE = 1024; ready_to_bake(.2); pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1); sym = pos.copy(); sym[..., 0] = np.abs(sym[..., 0])
edge, cell = voronoi(sym * np.array([9.5, 8, 6.2]) + 3); edge2, cell2 = voronoi(sym * 24 + 9, 2); n1, n2 = fbm(pos * 7 + 20), fbm(pos * 40 + 5); face = sm(top.z - .32, top.z - .28, pos[..., 2]); plate = np.where(face > .5, 1, sm(.02, .09, edge)); fine = sm(.01, .05, edge2)
tone = .020 + .030 * cell + .012 * n2; suit = np.stack([tone * .92, tone, tone * 1.06], -1) * (.45 + .55 * plate)[..., None] * (.8 + .2 * fine)[..., None] * (.3 + .7 * ao)[..., None]; suit += np.array([.030, .034, .036]) * (np.exp(-((edge - .10) / .025) ** 2) * (face < .5))[..., None]
mask = np.array([.035, .15, .16]); ef, cf = voronoi(sym * 17 + 31, 3); suit = suit * (1 - face[..., None]) + (mask * (.5 + 1.0 * cf[..., None]) * (.55 + .45 * sm(.0, .06, ef))[..., None] * (.4 + .6 * ao)[..., None]) * face[..., None]
light = (1 - sm(.0, .022, edge)) * (face < .5) * sm(.52, .68, n1); save(srgb(suit), f"{OUT}/suit_c.png"); save(srgb(np.array([.03, .55, .50]) * light[..., None]), f"{OUT}/suit_e.png")
rough = np.clip(.62 + .15 * (1 - plate) - .1 * cell + .08 * n2, .45, .95) * (1 - face) + .30 * face; save(np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1), f"{OUT}/suit_r.png"); save(bumps(blur(plate * 1. + .25 * fine + face * .8 * sm(0, .06, ef), .8), 2.2), f"{OUT}/suit_n.png")
# Crystal: deep and dark at the root, pale at the tip, every facet its own tone, with cracks inside
v_, u_ = np.meshgrid((np.arange(512) + .5) / 512, (np.arange(512) + .5) / 512, indexing="ij"); facet = np.random.default_rng(8).random(8)[(u_ * 8).astype(int) % 8]; P3 = np.stack([u_ * 26, v_ * 7, u_ * 0 + 2], -1); streak = np.exp(-(np.abs(fbm(P3) - .5) / .018) ** 2); cloud = fbm(np.stack([u_ * 9, v_ * 5, u_ * 0 + 8], -1)); t = np.clip(v_ + .25 * (cloud - .5), 0, 1)[..., None]
deep, mid, pale = np.array([.004, .050, .058]), np.array([.016, .225, .240]), np.array([.20, .62, .62]); col = np.where(t < .5, deep + (mid - deep) * (t / .5), mid + (pale - mid) * ((t - .5) / .5) ** 1.6) * (.35 + 1.05 * facet[..., None]); col = col + np.array([.18, .42, .42]) * (streak * (.3 + .7 * v_))[..., None] * .55
save(srgb(col), f"{OUT}/crystal_c.png"); save(srgb(np.clip(col * np.array([.35, .8, .8]) * (.15 + .5 * t), 0, 1)), f"{OUT}/crystal_e.png"); save(np.stack([np.ones_like(v_), .16 + .22 * cloud, np.zeros_like(v_)], -1), f"{OUT}/crystal_r.png")

# --- Motion
src = {k: [rig.adopt(S, p) for p in S.record(v, d)] for k, v, d in (("idle", "ANM_IDLE", 1), ("walk", "ANM_WALK", 0), ("run", "ANM_RUN", 0), ("wall", "ANM_ATTACK_CRIT", .3), ("swing", "ANM_ORC_LIGHT_ATTACK", .3), ("roar", "ANM_ORC_Roar", .3), ("hurt", "ANM_DAMAGED", .3), ("death", "ANM_DEATH", .4))}
def arms(p, l, r, mix=1.):
    """Upper and lower arm directions for each side: outwards, back, up."""
    q = dict(p)
    for s, k, (u, f) in (("L", 1, l), ("R", -1, r)): rig.aim(q, s + "Arm1", s + "Arm21", (k * u[0], u[1], u[2]), "Spine3"); rig.aim(q, s + "Arm21", s + "ArmPalm", (k * f[0], f[1], f[2]), "Spine3"); q[s + "ArmPalm"] = Quaternion()
    r_ = rig.blend(p, q, mix); r_["at"] = p.get("at", Vector()); return r_
REST = ((.62, .08, -.80), (.30, -.42, -.85)); out = {}
out["idle"] = [arms(p, REST, REST, .92) for p in src["idle"]]; base = out["idle"][0]
def stride(clip, reach, bend):
    r = []
    for p in src[clip]:
        d = rig.deltas(p); f = {s: -(d[s + "Leg1"] @ (P[s + "Leg2"] - P[s + "Leg1"]).normalized()).y for s in "LR"}; pose = lambda s: ((.55, f[s] * reach + .10, -.82), (.12, -bend + f[s] * reach * .5, -.55 + bend * .6)); r.append(arms(p, pose("L"), pose("R")))
    r[-1] = r[0]; return r
out["walk"], out["run"] = stride("walk", .55, .45), stride("run", .85, 1.)
for c, a_, b_ in (("wall", 4, 8), ("swing", 4, 8), ("roar", 4, 8), ("hurt", 2, 8)): out[c] = rig.eased(src[c], base, a_, b_)
out["death"] = src["death"]
raw = S.record("ANM_DEATH", .4)  # lying down, it is the trunk that has to meet the ground and not the feet
for p, o in zip(out["death"], raw): f = lambda g, q: min(g.places(q)[n].z for n in ("Hips", "Spine3", "Neck1", "LLegAnkle", "RLegAnkle")); p["at"].z += max(.10, f(S, o)) - f(rig, p)
out["death"][:3] = [rig.blend(base, src["death"][i], i / 3) for i in range(3)]
def lance(kick):
    """Side on, one forearm levelled like a gun and steadied by the other hand."""
    p = {n: q.copy() for n, q in base.items()}
    for n, w in (("Spine1", .3), ("Spine2", .35), ("Spine3", .35)): rig.turn(p, n, x=(.12 - .16 * kick) * w, z=.62 * w)
    rig.turn(p, "Neck1", z=-.45); rig.aim(p, "RArm1", "RArm21", (-.30, -1 + .35 * kick, .02 + .10 * kick)); rig.aim(p, "RArm21", "RArmPalm", (.05, -1, .06 + .30 * kick)); rig.aim(p, "LArm1", "LArm21", (.25, -.75, -.60)); rig.aim(p, "LArm21", "LArmPalm", (-.75, -.72, .45)); p["at"] = base["at"] + Vector((0, .03 * kick, -.02)); return p
out["lance"] = [rig.blend(lance(0), lance(1), k) for k in (0, .75, 1, .85, .6, .38, .2, .1, .04, 0)] + [rig.blend(lance(0), base, k * k * (3 - 2 * k)) for k in (i / 9 for i in range(1, 10))]
def air(k): p = {n: q.copy() for n, q in base.items()}; rig.turn(p, "Spine2", x=.22); q = arms(p, ((.85, .35, .05 + k), (.55, -.3, -.6)), ((.85, .35, .05 + k), (.55, -.3, -.6))); return q
out["air"] = [air(.1 * math.sin(i / 16 * math.tau)) for i in range(17)]
for c in ("wall", "swing"): print("PATH", c, len(out[c]), [tuple(round(v, 1) for v in rig.places(p)["RArmPalm"]) for p in out[c]][::2])
print("STRIDE", {c: round(max(rig.places(p)["LLegAnkle"].y for p in out[c]) - min(rig.places(p)["LLegAnkle"].y for p in out[c]), 2) for c in ("walk", "run")}, {c: len(v) for c, v in out.items()}, "top", round(top.z, 2))

for f in body.data.polygons: f.use_smooth = True
finish("crystalon_suit", OUT, "suit_c", "suit_r", "suit_n", "suit_e"); finish("crystalon_crystal", OUT, "crystal_c", "crystal_r", None, "crystal_e"); finish("crystalon_core", OUT, glow=(.55, 1, .08)); k = mat("crystalon_mount"); k.use_nodes = True; b = k.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.012, .014, .015, 1); b.inputs["Roughness"].default_value = .4; b.inputs["Metallic"].default_value = .6
far_body, far_rest = far_copy(body, "fb", .3), None; rest_ = join([crystals, mount] + lights); far_rest = rest_.copy(); far_rest.data = rest_.data.copy(); scene.collection.objects.link(far_rest)
whole = join([body, rest_]); whole.name = whole.data.name = "crystalon_lod0"; far = join([far_body, far_rest]); far.name = far.data.name = "crystalon_lod1"
rig.build("Crystalon", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/crystalon.blend"); export(f"{OUT}/crystalon.glb"); print("DONE", len(rig.order), "bones", len(grown), "crystals")
