"""Builds Hollowmere, the ghost alien, from Spinnee's "Lich" (CC Attribution).

blender -b --factory-startup -P hollowmere.py -- <lich.glb> <out folder>
New: the open skull in place of the source's eyeball, the eyes, the torn mantle and sleeves, all colours, and every clip. He has no legs: the robe hangs from a chain of tail bones.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=SRC)
old = next(o for o in scene.objects if o.type == "ARMATURE"); K, UPWARD = 9.05, 1.90
names = {"Hip_01": "Hips", "Spine1_02": "Spine1", "Spine2_03": "Spine2", "Spine3_04": "Spine3", "Neck1_05": "Neck1", "Head_06": "Head", "Jaw_024": "Jaw"}
for b in old.data.bones:
    p = b.name.split("_")
    if p[0] == "Beard" and p[1] in "135": names[b.name] = "Beard" + p[1]
    elif p[0] == "Mustache" and p[2] in "135": names[b.name] = p[1][0] + "Barbel" + p[2]
    elif p[0] in ("Shoulder", "Elbow", "Hand"): names[b.name] = p[1][0] + {"Shoulder": "Arm1", "Elbow": "Arm21", "Hand": "ArmPalm"}[p[0]]
    elif p[0] == "Finger": names[b.name] = f"{p[2][0]}ArmDigit{p[1]}{p[3]}"
    elif p[0].startswith("joint"): names[b.name] = f"Tail{int(p[0][5:]) - 8}"
rig = Rig(old, names, K, (0, 0, UPWARD)); P = rig.P
at = lambda x, y, z: Vector((x, y, z)) * K + Vector((0, 0, UPWARD))
source = {o.name: o for o in scene.objects if o.type == "MESH" and o.name.startswith("Object_")}; image = next(i for i in bpy.data.images if i.size[0] == 1024)
kind = {"Object_43": "bone", "Object_29": "bone", "Object_15": "bone", "Object_45": "bone", "Object_35": "skin", "Object_27": "weed", "Object_31": "weed", "Object_33": "weed", "Object_37": "iron", "Object_39": "iron", "Object_41": "body"}

# --- Which texels belong to what, drawn from the source's own layout
SIZE = 1024; region = {}
def cover(o):
    m = np.zeros((SIZE, SIZE), bool); uv = o.data.uv_layers[0].data; o.data.calc_loop_triangles()
    for t in o.data.loop_triangles:
        a, b, c = (np.array(uv[l].uv) * SIZE for l in t.loops); lo = np.clip(np.floor(np.minimum(np.minimum(a, b), c)) - 2, 0, SIZE - 1).astype(int); hi = np.clip(np.ceil(np.maximum(np.maximum(a, b), c)) + 2, 0, SIZE - 1).astype(int)
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1) + .5, np.arange(lo[1], hi[1] + 1) + .5); d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-6: continue
        u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / d; v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / d; pad = 2.5 / math.sqrt(abs(d)); m[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1] |= (u > -pad) & (v > -pad) & (u + v < 1 + pad)
    return m
for n, k in kind.items(): region[k] = region.get(k, np.zeros((SIZE, SIZE), bool)) | cover(source[n])

# --- The body, without the eyeball
parts = []
for n, o in source.items():
    if n == "Object_25": continue
    c = rig.mesh(o); c.data.materials.append(mat("hollowmere_skin")); c.data.uv_layers[0].name = "UVMap"; parts.append(c)
body = join(parts); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
waist = at(0, 0, -.052).z; hem = at(0, 0, -.196).z
for v in body.data.vertices:
    if v.co.z < waist and abs(v.co.x) < .4: # the robe spreads and thins out towards the ground
        t = (waist - v.co.z) / (waist - hem); a = math.atan2(v.co.x, v.co.y - .055); f = 1 + .42 * t * t; w = 1 + .10 * t * math.sin(a * 7 + t * 3); v.co.x *= f * w; v.co.y = .055 + (v.co.y - .055) * f * w
    if abs(v.co.x) > P["LArm1"].x and v.co.z > waist: v.co.y = P["LArm1"].y + (v.co.y - P["LArm1"].y) * .9
sub = body.modifiers.new("s", "SUBSURF"); sub.levels = 1; dec = body.modifiers.new("d", "DECIMATE"); dec.ratio = .50; bpy.context.view_layer.objects.active = body; bpy.ops.object.select_all(action="DESELECT"); body.select_set(True)
for m in list(body.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)

# --- Torn cloth: a mantle that trails from the shoulders and rags under the forearms
rng = np.random.default_rng(8); chain = ["Tail1", "Tail2", "Tail3", "Tail4", "Tail5", "Tail6"]
def near(z): # the two tail bones that a height lies between
    for a, b in zip(chain, chain[1:]):
        if z > P[b].z: t = min(1, max(0, (P[a].z - z) / (P[a].z - P[b].z))); return {a: 1 - t, b: t}
    return {chain[-1]: 1}
def rag(path, across, width, weigh, strip):
    n = len(path) - 1; v, f, uv = [], [], []; cols = 4
    for i, c in enumerate(path):
        t = i / n; d = (path[min(n, i + 1)] - path[max(0, i - 1)]).normalized(); up = across.cross(d).normalized()
        for j in range(cols + 1): s = j / cols - .5; v.append(c + across * s * width * (1 - .35 * t) * (.42 + .58 * min(1, t * 4 + .0)) + up * (.020 * math.sin(j * 2.1 + t * 5 + strip) + .03 * (1 - (2 * s) ** 2))); uv.append(((strip % 4 + .04 + .92 * j / cols) / 4, 1 - t))
    for i in range(n):
        for j in range(cols): a = i * (cols + 1) + j; f.append((a, a + 1, a + cols + 2, a + cols + 1))
    m = bpy.data.meshes.new("rag"); m.from_pydata([tuple(q) for q in v], [], f); m.uv_layers.new(name="UVMap"); m.materials.append(mat("hollowmere_rag")); o = bpy.data.objects.new("rag", m); scene.collection.objects.link(o)
    for l in m.loops: m.uv_layers[0].data[l.index].uv = uv[l.vertex_index]
    for i, q in enumerate(v):
        for b, w in weigh(i // (cols + 1) / n, q).items():
            if w > .01: (o.vertex_groups.get(b) or o.vertex_groups.new(name=b)).add([i], w, "REPLACE")
    return o
rags = []
for i, x in enumerate((-.17, -.095, -.03, .04, .10, .175)):
    a = Vector((x * .62, .105 - abs(x) * .25, P["Spine3"].z + .085 - abs(x) * .45)); long = (.86, 1.15, 1.34, 1.28, 1.08, .80)[i]
    path = [a + Vector((x * .75 * t, .10 * math.sin(min(1, t * 3) * 1.57) + .07 * math.sin(t * 2.2), -long * t)) for t in np.linspace(0, 1, 9)]
    rags.append(rag(path, Vector((1, -x * 1.6, 0)).normalized(), .15, lambda t, q: {"Spine3": 1} if q.z > P["Spine2"].z else {"Hips": .5, "Spine1": .5} if q.z > P["Tail1"].z else near(q.z), i))
for k, s in ((1, "L"), (-1, "R")):
    for j, (t0, long) in enumerate(((.12, .34), (.42, .50), (.74, .62))):
        e, h = P[s + "Arm21"], P[s + "ArmPalm"]; a = e.lerp(h, t0) + Vector((0, .02, -.03)); path = [a + Vector((k * .03 * t, .10 * t, -long * t)) for t in np.linspace(0, 1, 6)]
        rags.append(rag(path, Vector((1, .25 * k, 0)).normalized(), .15, lambda t, q, s=s: {s + "Arm21": 1}, j + (k > 0) * 2 + 1))
cloth = join(rags)

# --- Two thin eyes under the brow, set on the surface of the skull
lights = []; bpy.context.view_layer.update()
def face(x, z):
    hit, where, normal, _ = body.ray_cast(at(x, -.05, z), Vector((0, 1, 0))); return where if hit else at(x, -.009, z)
for k in (1, -1):
    q = [face(k * x, z) + Vector((0, -.004, 0)) for x, z in ((.0026, -.0006), (.0062, .0004), (.0060, .0011), (.0030, .0002))]; lights.append(solid(q + [v + Vector((0, .02, 0)) for v in q], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "Head", "hollowmere_light"))

# --- Colours: drowned cloth, grey skin, old bone
raw = np.array(image.pixels[:], np.float32).reshape(SIZE, SIZE, 4); paint = raw[..., :3] @ np.array([.3, .59, .11], np.float32); holes = raw[..., 3]
ready_to_bake(.18); pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1); x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]; n1, n2 = fbm(pos * 7 + 20), fbm(pos * 42 + 5); streak = fbm(pos * np.array([24, 24, 2.4]) + 9)
v_, u_ = np.meshgrid((np.arange(SIZE) + .5) / SIZE, (np.arange(SIZE) + .5) / SIZE, indexing="ij"); horns = region["body"] & (u_ < .382) & (v_ > .37) & (v_ < .76); robe = region["body"] & (z < waist + .01) & (x < .55) & ~horns; belt = region["body"] & (np.abs(z - waist) < .06) & (x < .3) & ~horns & ~robe
local = paint / np.clip(blur(paint, 26), .03, None); tone = np.clip(local, .45, 1.7)
flesh = np.stack([.125 + .07 * n1, .145 + .075 * n1, .150 + .07 * n1], -1) * (.55 + .8 * n2)[..., None]; c = flesh.copy()
def lay(mask, colour): global c; k = np.clip(blur(mask.astype(np.float32), .8) * 1.6 - .3, 0, 1)[..., None]; c = c * (1 - k) + colour * k
bone = np.stack([.27, .245, .19], -1) * (.45 + .8 * n1 + .25 * n2)[..., None]; bone = bone * (1 - .55 * sm(.55, .75, n1))[..., None] + np.array([.03, .045, .04]) * .55 * sm(.55, .75, n1)[..., None]
lay(region["bone"] | horns, bone); lay(region["weed"], np.stack([.035 + .03 * n1, .055 + .04 * n1, .050 + .03 * n1], -1)); lay(region["iron"] | belt, np.stack([.045 + .05 * n2, .042 + .035 * n2, .040 + .025 * n2], -1))
down = np.clip((waist - z) / (waist - hem), 0, 1); wet = np.stack([.020 + .030 * streak, .030 + .036 * streak, .038 + .040 * streak], -1); mist = np.stack([.13, .17, .19], -1) * (.5 + streak)[..., None]; fade = (sm(.55, 1, down + .35 * (streak - .5)) * .6)[..., None]; lay(robe, wet * (1 - fade) + mist * fade)
c *= (tone ** 1.1 * (.35 + .65 * ao))[..., None]
flow = fbm(pos * np.array([3.5, 9, 9]) + 40); arms = region["body"] & ~horns & ~robe & (x > .14) | region["skin"]; light = np.exp(-((flow - .5) / .011) ** 2) * arms * sm(.18, .35, x) * .9 + region["skin"] * sm(.98, 1.12, x) * .35
light = blur(np.clip(light, 0, 1).astype(np.float32), .7) * sm(.2, .6, ao); c *= (1 - .5 * light)[..., None]; glow = np.array([.30, .52, 1.])
tear = fbm(pos * np.array([16, 16, 5]) + 3); alpha = np.where(robe & ((holes < .5) | (tear < .60 * sm(.60, 1.02, down)) | (z < hem + .015)), 0., 1.)
rough = np.clip(.62 + .22 * n2 - .16 * robe * streak - .1 * (region["bone"] | horns), .36, .95); height = blur(np.clip(local, .3, 2), .9) * .55 + n2 * .25
def saved(rgb, a, file):
    h, w = a.shape; i = bpy.data.images.new("out", w, h, alpha=True); q = np.dstack([np.clip(rgb, 0, 1), a]).astype(np.float32); i.alpha_mode = "CHANNEL_PACKED"; i.pixels[:] = q.ravel(); i.filepath_raw = file; i.file_format = "PNG"; i.save()
saved(srgb(c), alpha, f"{OUT}/skin_c.png"); save(srgb(glow * light[..., None]), f"{OUT}/skin_e.png"); save(np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1), f"{OUT}/skin_r.png"); save(bumps(height, 3.2), f"{OUT}/skin_n.png")
v_, u_ = np.meshgrid((np.arange(512) + .5) / 512, (np.arange(512) + .5) / 512, indexing="ij"); lane = u_ * 4; cell = np.floor(lane); s = np.abs(lane - cell - .5) * 2; g = fbm(np.stack([u_ * 60, v_ * 7, cell * 3.7], -1)); h = fbm(np.stack([u_ * 26, v_ * 22, cell * 5.1], -1)); t = 1 - v_
torn = (s < 1.02 - .55 * t * g * 1.5 - .12 * h) & (t < .72 + .45 * g) & (h > .52 * sm(.25, 1, t) - .02); hang = fade_ = sm(.4, 1, t)[..., None]
saved(srgb(np.stack([.020 + .030 * g, .030 + .036 * g, .038 + .040 * g], -1) * (1 - hang * .55) + np.array([.12, .16, .18]) * (.4 + g)[..., None] * hang * .55), torn.astype(np.float32), f"{OUT}/rag_c.png"); save(np.stack([np.ones_like(g), .6 + .25 * h, np.zeros_like(g)], -1), f"{OUT}/rag_r.png"); save(bumps(g * .8 + h * .2, 3.), f"{OUT}/rag_n.png")

# --- Motion. Nothing touches the ground: the trunk leans, the arms reach, and a wave runs down the tail.
rest = {n: Quaternion() for n in rig.order}; rest["at"] = Vector(); out = {}
def form(lean=0., twist=0., rise=0., sweep=0., phase=0., wave=.05, nod=0., ahead=0., side=0.):
    p = {n: q.copy() for n, q in rest.items() if n != "at"}; p["at"] = Vector((side, -ahead, rise)); rig.turn(p, "Hips", x=lean * .35, z=twist * .25); rig.turn(p, "Spine1", x=lean * .25, z=twist * .25); rig.turn(p, "Spine2", x=lean * .2, z=twist * .25); rig.turn(p, "Spine3", x=lean * .2, z=twist * .25); rig.turn(p, "Neck1", x=-lean * .5 + nod, z=-twist * .5); rig.turn(p, "Head", x=-lean * .4 + nod * .5, z=-twist * .4)
    for i in range(1, 8): rig.turn(p, f"Tail{i}", x=(sweep - (lean * .35 if i == 1 else 0) * .5) / 7 + wave * math.sin(phase - i * .75) * (.5 + i * .12), y=wave * .8 * math.sin(phase * (1 if wave < .06 else 1) - i * .6 + 1.3) * (.5 + i * .1))
    for s, k in (("L", 1), ("R", -1)):
        for i, j in enumerate("135"): rig.turn(p, s + "Barbel" + j, x=.10 * math.sin(phase - i * .8 + k) + sweep * .10, y=k * .07 * math.sin(phase - i * .7))
    for i, j in enumerate("135"): rig.turn(p, "Beard" + j, x=.10 * math.sin(phase - i * .8) + sweep * .12, y=.06 * math.sin(phase - i))
    return p
def arm(p, s, upper, fore, hand, curl=.25):
    k = 1 if s == "L" else -1; rig.aim(p, s + "Arm1", s + "Arm21", (k * upper[0], upper[1], upper[2])); rig.aim(p, s + "Arm21", s + "ArmPalm", (k * fore[0], fore[1], fore[2])); rig.aim(p, s + "ArmPalm", s + "ArmDigit11", (k * hand[0], hand[1], hand[2]))
    axis = Vector((k * hand[0], hand[1], hand[2])).normalized().cross(Vector((0, 0, 1)))
    for f in "123":
        for j, share in (("1", .4), ("2", 1.), ("3", 1.)):
            n = f"{s}ArmDigit{f}{j}"; d = rig.deltas(p)[n]; r = Quaternion(axis, -curl * share * (-.6 if f == "3" else 1)); p[n] = p[n] @ (rig.R[n].inverted() @ (d.inverted() @ r @ d) @ rig.R[n])
LOOP = 72
def idle(i):
    a = i / LOOP * math.tau; p = form(.10, .10 * math.sin(a), .035 * math.sin(a), .25, a, .06, .03 * math.sin(a + 1)); w = .06 * math.sin(a - .8)
    arm(p, "L", (.78, -.10, -.62 + w), (.35, -.62, -.62 + w), (-.05, -.75, -.65), .30 + .12 * math.sin(a)); arm(p, "R", (.80, .02, -.60 - w), (.42, -.50, -.72 - w), (.0, -.65, -.75), .30 + .12 * math.sin(a + 1.4)); return p
out["idle"] = [idle(i) for i in range(LOOP + 1)]; base = out["idle"][0]
def drift(a):
    p = form(.32, .08 * math.sin(a), .03 * math.sin(a), .75, a, .08); w = .10 * math.sin(a); arm(p, "L", (.74, .05, -.66 + w), (.38, -.40, -.80 + w), (.05, -.7, -.7), .35); arm(p, "R", (.74, .05, -.66 - w), (.38, -.40, -.80 - w), (.05, -.7, -.7), .35); return p
def hunt(a):
    p = form(.95, .10 * math.sin(a), -.05 + .03 * math.sin(a), 1.05, a, .10, .06); w = .10 * math.sin(a); arm(p, "L", (.55, -.80, .10 + w), (.10, -.98, -.02 + w), (-.05, -.95, -.30), .30); arm(p, "R", (.60, -.72, -.15 - w), (.16, -.95, -.16 - w), (-.05, -.92, -.38), .30); return p
out["walk"] = [drift(i / 36 * math.tau) for i in range(37)]; out["run"] = [hunt(i / 24 * math.tau) for i in range(25)]
def afloat(a): p = form(.05, 0, 0, .15, a, .09, .12); w = .08 * math.sin(a); arm(p, "L", (.92, .10, .25 + w), (.86, -.18, -.35 + w), (.55, -.4, -.7), .2); arm(p, "R", (.92, .10, .25 + w), (.86, -.18, -.35 + w), (.55, -.4, -.7), .2); return p
out["air"] = [afloat(i / 24 * math.tau) for i in range(25)]
def keyed(seq):
    r = []
    for f in range(round(seq[-1][0] * 24) + 1):
        t = f / 24; i = max(j for j in range(len(seq)) if seq[j][0] <= t + 1e-6); q = seq[min(len(seq) - 1, i + 1)]; k = 0 if q[0] == seq[i][0] else min(1, (t - seq[i][0]) / (q[0] - seq[i][0])); r.append(rig.blend(seq[i][1], q[1], k * k * (3 - 2 * k)))
    return r
def grasp(s):
    """Draws back, then the whole body lunges after one long arm and hauls something out of the air."""
    k = 1 if s == "L" else -1; o = "R" if s == "L" else "L"
    a = form(-.10, k * .75, .06, .1, 0, .05, .1, -.10); arm(a, s, (.70, .62, .30), (.35, -.30, .88), (.1, -.6, .8), -.1); arm(a, o, (.55, -.70, -.45), (-.05, -.95, -.10), (-.2, -.9, -.2), .2)
    b = form(.62, -k * .70, -.06, .9, 1, .05, .05, .42); arm(b, s, (.02, -1, .02), (-.10, -.99, -.08), (-.10, -.97, -.2), .05); arm(b, o, (.80, .45, -.40), (.55, .10, -.80), (.2, -.4, -.9), .4)
    c = form(.40, -k * .25, -.02, .7, 2, .05, .1, .20); arm(c, s, (.35, -.88, -.25), (-.35, -.88, .15), (-.4, -.8, .4), .85); arm(c, o, (.74, .20, -.60), (.40, -.25, -.85), (.1, -.6, -.8), .35)
    return keyed([(0, base), (.12, a), (.23, b), (.30, b), (.44, c), (.70, base)])
out["grasp_l"], out["grasp_r"] = grasp("L"), grasp("R")
fold = form(.30, 0, -.10, -.1, 0, .04, .30); arm(fold, "L", (.42, -.72, -.55), (-.72, -.55, .42), (-.75, -.2, .6), .5); arm(fold, "R", (.42, -.72, -.62), (-.78, -.50, .25), (-.8, -.2, .5), .5); shed_ = form(-.18, 0, .10, .3, 1, .06, -.15); arm(shed_, "L", (.90, -.10, .20), (.80, -.35, .30), (.6, -.5, .5), 0); arm(shed_, "R", (.90, -.10, .20), (.80, -.35, .30), (.6, -.5, .5), 0)
out["hide"] = keyed([(0, base), (.24, fold), (.36, fold), (.52, shed_), (.95, base)])
coil = form(-.25, 0, .05, -.35, 0, .04, .15, -.25); arm(coil, "L", (.45, .35, -.80), (.05, -.70, .70), (-.2, -.6, .7), .3); arm(coil, "R", (.45, .35, -.80), (.05, -.70, .70), (-.2, -.6, .7), .3); dive = form(1.15, 0, -.12, 1.25, 1, .03, .10, .30); arm(dive, "L", (.18, -.98, .10), (-.12, -.99, .02), (-.05, -1, 0), -.05); arm(dive, "R", (.18, -.98, .10), (-.12, -.99, .02), (-.05, -1, 0), -.05); dive2 = form(1.10, .1, -.10, 1.3, 3, .05, .10, .30); arm(dive2, "L", (.22, -.97, .10), (-.10, -.99, .04), (-.05, -1, 0), 0); arm(dive2, "R", (.22, -.97, .10), (-.10, -.99, .04), (-.05, -1, 0), 0)
out["phase"] = keyed([(0, base), (.22, coil), (.36, dive), (.90, dive2), (1.30, base)])
swell = form(-.42, 0, .22, .1, 1, .08, -.30); rig.turn(swell, "Jaw", x=.5); arm(swell, "L", (.80, -.05, .60), (.60, -.45, .66), (.2, -.8, .5), -.1); arm(swell, "R", (.80, -.05, .60), (.60, -.45, .66), (.2, -.8, .5), -.1); swell2 = rig.blend(swell, fold, .14); low = form(.55, 0, -.25, 0, 0, .04, .35); arm(low, "L", (.42, -.60, -.68), (-.60, -.70, .10), (-.7, -.6, .2), .6); arm(low, "R", (.42, -.60, -.68), (-.60, -.70, .10), (-.7, -.6, .2), .6)
out["roar"] = keyed([(0, base), (.34, low), (.62, swell), (.80, swell2), (.98, swell), (1.2, swell2), (1.6, base)])
flinch = form(-.35, .55, .02, -.35, 1, .10, -.2, -.18); arm(flinch, "L", (.75, -.45, .35), (.15, -.70, .65), (-.1, -.6, .8), .5); arm(flinch, "R", (.85, .30, -.10), (.60, -.30, -.60), (.2, -.6, -.7), .1); out["hurt"] = keyed([(0, base), (.10, flinch), (.22, flinch), (.70, base)])
sag = form(.45, .3, -.45, .3, 1, .06, .5); arm(sag, "L", (.60, -.40, -.70), (.30, -.50, -.80), (.1, -.5, -.85), .5); arm(sag, "R", (.55, .10, -.80), (.35, -.35, -.85), (.1, -.5, -.85), .5)
# The robe goes empty: it sinks where he hung and the trunk folds forward onto it.
def empty(drop, lean, sweep): p = form(lean, .15, -drop, sweep, 2, .02, .95, .25); rig.turn(p, "Tail1", x=.98); arm(p, "L", (.75, -.62, -.10), (.35, -.92, -.12), (.1, -.98, -.12), .15); arm(p, "R", (.90, -.25, -.10), (.60, -.78, -.12), (.3, -.94, -.12), .15); return p
H = P["Hips"].z; heap = empty(H - .16, 1.45, .1); out["death"] = keyed([(0, base), (.16, flinch), (.60, sag), (1.05, rig.blend(heap, sag, .08)), (1.3, heap), (1.6, heap)])
for i, q in enumerate(out["death"]): # nothing may sink through the road
    d, w = rig.deltas(q), rig.places(q); lowest = min([w[f"Tail{n}"].z - .08 for n in range(2, 8)] + [w["Spine3"].z - .12, w["Head"].z - .14, w["LArmPalm"].z - .06, w["RArmPalm"].z - .06, w["Hips"].z - .14]); q["at"].z += max(0, -lowest + .02)
print("CLIPS", {c_: len(v) for c_, v in out.items()}, "hips", round(P["Hips"].z, 2), "body", [round(f(v.co.z for v in body.data.vertices), 2) for f in (min, max)])

for o in (body, cloth):
    for q in o.data.polygons: q.use_smooth = True
finish("hollowmere_skin", OUT, "skin_c", "skin_r", "skin_n", "skin_e"); finish("hollowmere_rag", OUT, "rag_c", "rag_r", "rag_n"); finish("hollowmere_light", OUT, glow=(.55, .75, 1.))
for n in ("hollowmere_skin", "hollowmere_rag"): # cut-out edges
    t = mat(n).node_tree; b = next(q for q in t.nodes if q.type == "BSDF_PRINCIPLED"); i = b.inputs["Base Color"].links[0].from_node; i.image.alpha_mode = "CHANNEL_PACKED"; r = t.nodes.new("ShaderNodeMath"); r.operation = "ROUND"; t.links.new(i.outputs["Alpha"], r.inputs[0]); t.links.new(r.outputs[0], b.inputs["Alpha"]); mat(n).use_backface_culling = False
whole = join([body, cloth] + lights); whole.name = whole.data.name = "hollowmere_lod0"; far = far_copy(whole, "hollowmere_lod1", .32)
rig.build("Hollowmere", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/hollowmere.blend"); export(f"{OUT}/hollowmere.glb"); print("DONE", len(rig.order), "bones")
