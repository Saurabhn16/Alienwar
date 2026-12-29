"""Builds Velocyte, the speed alien, from DJMaesen's "Lizardman" (CC Attribution).

blender -b --factory-startup -P velocyte.py -- <lizardman.glb> <out folder>
New: the crest, fins, eyes and core, all colours, and every clip. His legs have three segments, so they are animated from the feet up.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
def load(file):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=file); new = [o for o in bpy.data.objects if o not in before]; return max((o for o in new if o.type == "ARMATURE"), key=lambda o: len(o.data.bones)), new
old, parts = load(SRC); K = .0073
names = {}
limb = {"leg": "Leg1", "knee": "Leg2", "ankle": "Leg3", "foot": "LegAnkle", "toes": "LegDigit1", "shoulder": "ArmCollarbone", "arm": "Arm1", "elbow": "Arm21", "wrist": "ArmPalm", **{f"{a}{k}": f"ArmDigit{i + 1}{k}" for i, a in enumerate(("thumb", "point", "middle", "pink")) for k in (1, 2, 3)}}
for b in old.data.bones:
    n = b.name.rsplit("_", 1)[0]
    if n in ("Pelvis", "spine", "chest", "neck", "head", "jaw"): names[b.name] = {"Pelvis": "Hips", "spine": "Spine1", "chest": "Spine3", "neck": "Neck1", "head": "Head", "jaw": "Jaw"}[n]
    elif n[:2] in ("L_", "R_") and n[2:] in limb: names[b.name] = n[0] + limb[n[2:]]
rig = Rig(old, names, K); P = rig.P
source = next(o for o in parts if o.type == "MESH" and o.name.startswith("Object_7")); links = [l for m in source.data.materials for l in m.node_tree.links if l.from_node.type == "TEX_IMAGE"]
detail = next(l.from_node.image for l in links if l.to_node.type == "NORMAL_MAP"); colour = next((l.from_node.image for l in links if l.to_socket.name == "Base Color"), None) or next(l.from_node.image for l in links if l.from_node.image != detail)
print("MAPS", detail.name, colour.name)
body = rig.mesh(source); body.data.materials.append(mat("velocyte_skin")); body.data.uv_layers[0].name = "UVMap"
sub = body.modifiers.new("s", "SUBSURF"); sub.levels = 1; dec = body.modifiers.new("d", "DECIMATE"); dec.ratio = .32; bpy.context.view_layer.objects.active = body; bpy.ops.object.select_all(action="DESELECT"); body.select_set(True)
for m in list(body.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

# --- Crest and fins: lofted blades, black with a lit edge
def curve(a, b, c, n): return [a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t for t in (i / n for i in range(n + 1))]
def blade(path, wide, tall, bone, sides=12, wedge=.0):
    n = len(path) - 1; v, f, uv = [], [], []
    for i, c in enumerate(path):
        d = (path[min(n, i + 1)] - path[max(0, i - 1)]).normalized(); side = Vector((1, 0, 0)) if abs(d.x) < .9 else Vector((0, 1, 0)); side = (side - d * side.dot(d)).normalized(); up = side.cross(d); t = i / n; k = math.sin(min(1, t * 3.2 + .35) * math.pi / 2) * (1 - t) ** .75 + .012
        for j in range(sides):
            a = j / sides * math.tau; x, y = math.cos(a), math.sin(a); y = y if y < 0 else y * (1 - wedge * abs(x)); v.append(c + side * x * wide * k + up * y * tall * k)
    for i in range(n):
        for j in range(sides): f.append((i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j))
    f += [tuple(range(sides - 1, -1, -1)), tuple(range(n * sides, n * sides + sides))]; o = solid(v, f, bone, "velocyte_blade")
    for p in o.data.polygons:
        p.use_smooth = True
        for l in p.loop_indices: i = o.data.loops[l].vertex_index; o.data.uv_layers[0].data[l].uv = ((i % sides) / sides, (i // sides) / n)
    return o
head = lambda x, y, z: Vector((x, y, z)) * K; made = [blade(curve(head(0, -27, 238), head(0, 6, 259), head(0, 82, 262), 14), .088, .062, "Head", 14, .55)]
for k, s in ((1, "L"), (-1, "R")):
    made.append(blade(curve(head(k * 9, -14, 240), head(k * 15, 10, 246), head(k * 17, 52, 243), 8), .020, .034, "Head", 8))
    e = P[s + "Arm21"]; made.append(blade(curve(e + Vector((k * .01, -.05, -.06)), e + Vector((k * .03, .06, .03)), e + Vector((k * .05, .20, .15)), 7), .017, .042, s + "Arm21", 8))
    h = P[s + "Leg3"]; made.append(blade(curve(h + Vector((0, -.04, -.10)), h + Vector((0, .05, .02)), h + Vector((0, .15, .16)), 7), .015, .040, s + "Leg3", 8))
for z, r in ((196, .16), (178, .14), (160, .11)): b = Vector((0, max(v.co.y for v in body.data.vertices if abs(v.co.x) < .03 and abs(v.co.z - z * K) < .03) - .02, z * K)); made.append(blade(curve(b, b + Vector((0, .07, .02)), b + Vector((0, r, .09)), 6), .013, .040, "Spine3" if z > 170 else "Spine1", 8))
blades = join(made)
lights = []
for k in (1, -1):
    q = [head(k * 3.4, -29.2, 232.2), head(k * 10.6, -21.5, 235.2), head(k * 10.4, -20.5, 238.6), head(k * 4.4, -28.0, 234.8)]; lights.append(solid(q + [v + Vector((-k * .006, .03, 0)) for v in q], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "Head", "velocyte_core"))
zc = 187 * K; core = Vector((0, min(v.co.y for v in body.data.vertices if abs(v.co.x) < .04 and abs(v.co.z - zc) < .04) + .012, zc)); mount = hexagon(core, .068, .05, -.018, .053, "Spine3", "velocyte_mount"); lights.append(hexagon(core, .040, 0, -.024, .034, "Spine3", "velocyte_core"))

# --- Colours: black hide, green panels, thin lines of light that run with the body
SIZE = 1024; ready_to_bake(.15); pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1); tone = pixels(colour, SIZE) @ np.array([.3, .59, .11], np.float32); tone = np.clip(tone / max(.02, np.median(tone[tone > .02])), .3, 1.9); raw = pixels(detail, SIZE)
x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]; n1, n2 = fbm(pos * 9 + 20), fbm(pos * 45 + 5); flow = fbm(pos * np.array([5, 5, 2.2]) + 40)
front = sm(.03, -.03, y); vee = .035 + .16 * np.clip((z - 1.05) / .42, 0, 1); panel = front * sm(.012, -.004, x - vee) * sm(.98, 1.04, z) * sm(1.56, 1.50, z)
arm = sm(.20, .26, x) * sm(.9, 1.0, z); back = sm(.0, .06, y); thigh = sm(.52, .60, z) * sm(1.0, .92, z); shank = sm(.56, .48, z)
sides = np.exp(-((x - (.115 + .05 * np.sin(z * 7))) / .016) ** 2) * sm(.98, 1.05, z) * sm(1.5, 1.42, z) * back
swirl = np.exp(-((flow - .5) / .009) ** 2) * np.clip(arm + thigh * .8 + shank * .7, 0, 1); edge = np.exp(-((x - vee) / .007) ** 2) * front * sm(1.0, 1.06, z) * sm(1.54, 1.46, z)
hide = np.stack([.016 + .014 * n2, .018 + .016 * n2, .018 + .014 * n2], -1) * (tone ** 1.3 * (.55 + .9 * n1))[..., None]; green = np.stack([.035 + .03 * n1, .115 + .09 * n1, .014 + .012 * n1], -1) * tone[..., None]
c = hide * (1 - panel[..., None]) + green * panel[..., None]; tips = np.clip(sm(.52, .56, x) * sm(.92, .86, z) + sm(.075, .04, z), 0, 1) * .6; c = c * (1 - tips[..., None]) + green * .7 * tips[..., None]; c *= (.35 + .65 * ao)[..., None]
light = np.clip(swirl * .9 + edge + sides * .8, 0, 1) * sm(.25, .6, ao); c = c * (1 - .6 * light[..., None]); save(srgb(c), f"{OUT}/skin_c.png"); save(srgb(np.array([.24, .85, .04]) * light[..., None]), f"{OUT}/skin_e.png")
rough = np.clip(.50 + .2 * n2 + .12 * n1 - .08 * panel, .38, .9); save(np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1), f"{OUT}/skin_r.png"); save(raw, f"{OUT}/skin_n.png")
v_, u_ = np.meshgrid((np.arange(256) + .5) / 256, (np.arange(256) + .5) / 256, indexing="ij"); rim = np.exp(-((np.abs(((u_ + .25) % .5) - .25) - .25) / .028) ** 2) * sm(.08, .2, v_) * sm(1, .8, v_); g = fbm(np.stack([u_ * 14, v_ * 9, u_ * 0], -1))
save(srgb(np.stack([.014 + .012 * g, .017 + .014 * g, .017 + .012 * g], -1) * (1 - .5 * rim)[..., None]), f"{OUT}/blade_c.png"); save(srgb(np.array([.30, 1., .06]) * rim[..., None]), f"{OUT}/blade_e.png"); save(np.stack([np.ones_like(g), .30 + .2 * g, np.zeros_like(g)], -1), f"{OUT}/blade_r.png")

# --- Motion, from the feet up
HOCK = (P["LLeg3"] - P["LLegAnkle"]).length; FOOT = P["LLegAnkle"].z
def stand(p, s, y, lift, tilt, pitch, wide=.0):
    """Puts one foot `y` metres behind the hips and `lift` off the ground. `tilt` leans the long foot bone back from upright, `pitch` lifts the heel."""
    k = 1 if s == "L" else -1; F = Vector((P[s + "LegAnkle"].x + k * wide, y, FOOT + lift)); hock = F + Vector((0, math.sin(tilt), math.cos(tilt))) * HOCK; hip = rig.places(p)[s + "Leg1"]; a, b = (P[s + "Leg2"] - P[s + "Leg1"]).length, (P[s + "Leg3"] - P[s + "Leg2"]).length
    d = hock - hip; L = min(max(d.length, abs(a - b) + .01), (a + b) * .998); u = d.normalized(); along = (a * a - b * b + L * L) / (2 * L); off = math.sqrt(max(0, a * a - along * along)); pole = Vector((k * .22, -1, .15)); pole = (pole - u * pole.dot(u)).normalized(); knee = hip + u * along + pole * off
    rig.aim(p, s + "Leg1", s + "Leg2", knee - hip); hock = hip + u * L; rig.aim(p, s + "Leg2", s + "Leg3", hock - knee); rig.aim(p, s + "Leg3", s + "LegAnkle", F - hock)
    n = s + "LegAnkle"; up = rig.deltas(p)[s + "Leg3"]; p[n] = rig.R[n].inverted() @ (up.inverted() @ Quaternion((1, 0, 0), pitch)) @ rig.R[n]
def trunk(base, lean=0., twist=0., drop=0., head=0., roll=0.):
    p = {n: q.copy() for n, q in base.items() if n != "at"}; p["at"] = Vector((0, 0, -drop)); rig.turn(p, "Hips", x=lean * .5, z=twist * .2, y=roll); rig.turn(p, "Spine1", x=lean * .28, z=twist * .35); rig.turn(p, "Spine3", x=lean * .22, z=twist * .45); rig.turn(p, "Neck1", x=-lean * .5 + head, z=-twist * .5); rig.turn(p, "Head", x=-lean * .38, z=-twist * .3); return p
def arm(p, s, upper, fore, hand=None):
    k = 1 if s == "L" else -1; rig.aim(p, s + "Arm1", s + "Arm21", (k * upper[0], upper[1], upper[2])); rig.aim(p, s + "Arm21", s + "ArmPalm", (k * fore[0], fore[1], fore[2]))
    if hand: rig.aim(p, s + "ArmPalm", s + "ArmDigit31", (k * hand[0], hand[1], hand[2]))
def splay(p, s, a):
    k = 1 if s == "L" else -1
    for f in "1234":
        for j in "12": rig.turn(p, f"{s}ArmDigit{f}{j}", x=-a * (.7 if f == "1" else 1))
rest = {n: Quaternion() for n in rig.order}; rest["at"] = Vector(); out = {}
def ready(t=0., drop=.09, lean=.42):
    """His fighting stance: low, coiled, claws open."""
    p = trunk(rest, lean, .16, drop + .008 * math.sin(t)); arm(p, "L", (.62, -.30, -.70), (.05, -.92, -.10), (-.10, -1, -.25)); arm(p, "R", (.66, .12, -.72), (.12, -.95, -.18), (-.10, -1, -.3)); stand(p, "L", -.16, 0, .42, 0, .04); stand(p, "R", .14, 0, .30, .12, .04); return p
loop = 60; out["idle"] = [ready(i / loop * math.tau) for i in range(loop + 1)]
for i, p in enumerate(out["idle"]): w = math.sin(i / loop * math.tau); rig.turn(p, "Spine3", x=.025 * w); rig.turn(p, "Head", z=.10 * math.sin(i / loop * math.tau * 2 + .6), x=.03 * w)
base = out["idle"][0]
def gait(phase, reach, share, height, lean, drop, bounce, arms):
    p = trunk(rest, lean, .30 * math.sin(phase) * (.5 if share > .5 else 1), drop - bounce * max(0, math.cos(2 * (phase - share * math.pi / 2 + math.pi / 2)))); arms(p, phase)
    for s, a in (("L", phase), ("R", phase + math.pi)):
        a = a % math.tau / math.tau
        if a < share: t = a / share; stand(p, s, -reach + 2 * reach * t, 0, .52 - 1.05 * t, .55 * max(0, t - .55) / .45)
        else: t = (a - share) / (1 - share); e = t * t * (3 - 2 * t); stand(p, s, reach - 2 * reach * e, height * math.sin(math.pi * t ** .8), -.53 + 1.05 * e + 1.0 * math.sin(math.pi * t), .75 * (1 - t) * math.sin(math.pi * min(1, t * 1.4 + .2)))
    return p
def trailing(p, a):
    for s, k in (("L", 1), ("R", -1)): w = .22 * math.sin(a) * k; arm(p, s, (.42, .80 + w, -.18 + w * .5), (.16, .95, .05 + w), (.05, 1, -.10)); splay(p, s, -.12)
def prowling(p, a):
    for s, k in (("L", 1), ("R", -1)): w = .30 * math.cos(a) * k; arm(p, s, (.58, -.05 + w, -.80), (.10, -.85 + w * .5, -.45), (-.05, -1, -.5))
out["run"] = [gait(i / 16 * math.tau, .56, .34, .34, 1.02, .20, .07, trailing) for i in range(17)]; out["walk"] = [gait(i / 28 * math.tau, .30, .58, .13, .48, .10, .015, prowling) for i in range(29)]
def dash(t=0.):
    p = trunk(rest, 1.28, 0, .30, .05); trailing(p, t); stand(p, "L", -.62, .20, .95, .25); stand(p, "R", .72, .22, -.75, 1.05); return p
out["dash"] = [rig.blend(base, dash(), k) for k in (.6, 1)] + [dash(.5 * i) for i in range(5)] + [rig.blend(dash(2), base, k) for k in (.3, .65, 1)]
def air(t): p = trunk(rest, .55, 0, -.02); arm(p, "L", (.85, .20, .15), (.35, -.6, .45), (.1, -1, .2)); arm(p, "R", (.85, .20, .15), (.35, -.6, .45), (.1, -1, .2)); splay(p, "L", -.2); splay(p, "R", -.2); stand(p, "L", -.20, .22 + .02 * t, .9, .5); stand(p, "R", .24, .16, .55, .8); return p
out["air"] = [air(math.sin(i / 12 * math.tau)) for i in range(13)]
def swipe(s):
    """One claw comes over the shoulder and rakes down across the body."""
    k = 1 if s == "L" else -1; o = "R" if s == "L" else "L"
    a = trunk(rest, .28, k * .55, .07); arm(a, s, (.80, .35, .55), (.25, -.05, .95), (.2, .2, 1)); arm(a, o, (.6, -.45, -.6), (-.1, -.95, .1), (-.2, -1, .1)); b = trunk(rest, .72, -k * .85, .17); arm(b, s, (-.10, -.95, -.18), (-.75, -.70, -.45), (-.8, -.5, -.6)); arm(b, o, (.72, .55, -.45), (.3, -.35, -.85), (.1, -.7, -.7)); splay(a, s, -.25); splay(b, s, .1)
    for p in (a, b): stand(p, s, -.30 if p is b else .06, 0, .35, 0, .05); stand(p, o, .24 if p is b else -.10, 0, .05, .35 if p is b else 0, .05)
    seq = [(0, base), (.07, a), (.13, b), (.19, b), (.42, base)]; r = []
    for f in range(11):
        t = f / 24; i = max(j for j in range(5) if seq[j][0] <= t + 1e-6); q = seq[min(4, i + 1)]; r.append(rig.blend(seq[i][1], q[1], 0 if q[0] == seq[i][0] else min(1, (t - seq[i][0]) / (q[0] - seq[i][0])))) 
    return r
out["claw_l"], out["claw_r"] = swipe("L"), swipe("R")
def keyed(seq):
    r = []
    for f in range(round(seq[-1][0] * 24) + 1):
        t = f / 24; i = max(j for j in range(len(seq)) if seq[j][0] <= t + 1e-6); q = seq[min(len(seq) - 1, i + 1)]; k = 0 if q[0] == seq[i][0] else min(1, (t - seq[i][0]) / (q[0] - seq[i][0])); r.append(rig.blend(seq[i][1], q[1], k * k * (3 - 2 * k)))
    return r
cross = trunk(rest, .55, .5, .16); arm(cross, "L", (-.05, -.85, -.15), (-.85, -.45, .25), (-.9, -.2, .3)); arm(cross, "R", (-.05, -.90, -.30), (-.85, -.45, -.05), (-.9, -.2, 0)); wide_ = trunk(rest, .62, -.25, .14); arm(wide_, "L", (.95, -.25, .05), (.80, -.55, -.10), (.9, -.4, -.2)); arm(wide_, "R", (.95, -.25, .05), (.80, -.55, -.10), (.9, -.4, -.2))
for p in (cross, wide_): stand(p, "L", -.26, 0, .4, 0, .05); stand(p, "R", .22, 0, .1, .3, .05)
out["cut"] = keyed([(0, base), (.13, cross), (.20, wide_), (.34, wide_), (.70, base)])
coil = trunk(rest, .85, 0, .30, .1); arm(coil, "L", (.45, -.55, -.60), (-.5, -.75, .2), (-.6, -.7, .2)); arm(coil, "R", (.45, -.55, -.60), (-.5, -.75, .2), (-.6, -.7, .2)); cry = trunk(rest, .10, 0, .10, .1); rig.turn(cry, "Jaw", x=.55); arm(cry, "L", (.85, .40, -.20), (.55, -.35, -.55), (.4, -.8, -.6)); arm(cry, "R", (.85, .40, -.20), (.55, -.35, -.55), (.4, -.8, -.6)); splay(cry, "L", -.3); splay(cry, "R", -.3)
for p in (coil, cry): stand(p, "L", -.14, 0, .45, 0, .10); stand(p, "R", .14, 0, .30, .1, .10)
cry2 = rig.blend(cry, base, .10); out["roar"] = keyed([(0, base), (.32, coil), (.55, cry), (.75, cry2), (.95, cry), (1.2, cry2), (1.6, base)])
flinch = trunk(rest, -.15, .55, .10, .25); arm(flinch, "L", (.75, -.2, -.3), (.1, -.7, .6), (0, -.8, .5)); arm(flinch, "R", (.8, .3, -.4), (.4, -.6, -.4), (.3, -.8, -.4)); stand(flinch, "L", -.12, 0, .4, 0, .04); stand(flinch, "R", .26, 0, .1, .3, .04); out["hurt"] = keyed([(0, base), (.10, flinch), (.22, flinch), (.65, base)])
knees = trunk(rest, .55, .35, .42, .2); arm(knees, "L", (.55, -.55, -.60), (.0, -.75, -.65), (0, -1, -.3)); arm(knees, "R", (.7, .2, -.65), (.2, -.5, -.85), (.1, -.8, -.6)); stand(knees, "L", .10, 0, 1.15, .5, .06); stand(knees, "R", .30, .02, 1.0, 1.1, .06)
def prone(drop):
    p = trunk(rest, 1.95, .12, drop, .45); rig.turn(p, "Head", z=.5); arm(p, "L", (.55, -.80, -.12), (.25, -.95, -.10), (.1, -1, -.1)); arm(p, "R", (.85, .35, -.12), (.45, -.80, -.12), (.2, -1, -.1)); stand(p, "L", .72, -.06, -1.25, 1.2, .08); stand(p, "R", .50, -.04, -1.05, 1.2, .16); return p
out["death"] = keyed([(0, base), (.16, flinch), (.55, knees), (.95, prone(.85)), (1.05, prone(.81)), (1.25, prone(.86)), (1.6, prone(.86))])
print("CLIPS", {c: len(v) for c, v in out.items()}, "hips", round(P["Hips"].z, 2), "top", round(max(v.co.z for v in body.data.vertices), 2))

for o in (body,):
    for q in o.data.polygons: q.use_smooth = True
finish("velocyte_skin", OUT, "skin_c", "skin_r", "skin_n", "skin_e"); finish("velocyte_blade", OUT, "blade_c", "blade_r", None, "blade_e"); finish("velocyte_core", OUT, glow=(.55, 1, .08)); k = mat("velocyte_mount"); k.use_nodes = True; b = k.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.010, .012, .012, 1); b.inputs["Roughness"].default_value = .4; b.inputs["Metallic"].default_value = .6
whole = join([body, blades, mount] + lights); whole.name = whole.data.name = "velocyte_lod0"; far = far_copy(whole, "velocyte_lod1", .32)
rig.build("Velocyte", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/velocyte.blend"); export(f"{OUT}/velocyte.glb"); print("DONE", len(rig.order), "bones")
