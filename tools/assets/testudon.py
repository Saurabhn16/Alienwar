"""Builds Testudon, the rolling alien, from MightyPinecone's "Turtle Kaiju" (CC Attribution).

blender -b --factory-startup -P testudon.py -- <turtle.glb> <out folder>
New: the skeleton and its weights (the source has none), the horns, all colours, and every clip.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Quaternion, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
from motion import Motion
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=SRC)
source = next(o for o in scene.objects if o.type == "MESH" and not o.name.startswith("Ico")); K = .80
def at(x, y, z): return Vector((-x * K, -y * K, z * K)) # the source faces +y
source.data.transform(Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(K, 4) @ source.matrix_world); source.parent = None; source.matrix_world = Matrix()
links = [l for l in source.data.materials[0].node_tree.links if l.from_node.type == "TEX_IMAGE"]; colour = next(l.from_node.image for l in links if l.to_socket.name == "Base Color"); relief = next(l.from_node.image for l in links if l.to_node.type == "NORMAL_MAP")

# --- Skeleton. Everything hard follows one bone, so the shell never bends.
J = {"Hips": (at(0, .0, 1.02), None), "Spine1": (at(0, -.02, 1.20), "Hips"), "Spine2": (at(0, -.08, 1.42), "Spine1"), "Neck1": (at(0, .62, 1.90), "Spine2"), "Neck2": (at(0, .98, 1.84), "Neck1"), "Head": (at(0, 1.42, 1.66), "Neck2")}
for s, k in (("L", -1), ("R", 1)): # source x is mirrored by the half turn
    J.update({s + "Arm1": (at(k * .46, .60, 1.68), "Spine2"), s + "Arm21": (at(k * .72, .74, 1.12), s + "Arm1"), s + "ArmPalm": (at(k * .74, 1.10, .78), s + "Arm21"), s + "ArmDigit21": (at(k * .72, 1.36, .56), s + "ArmPalm"), s + "Leg1": (at(k * .66, .02, 1.02), "Hips"), s + "Leg2": (at(k * .70, .10, .62), s + "Leg1"), s + "LegAnkle": (at(k * .70, .04, .26), s + "Leg2"), s + "LegDigit1": (at(k * .70, .32, .06), s + "LegAnkle")})
arm = bpy.data.objects.new("old", bpy.data.armatures.new("old")); scene.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="EDIT")
for n, (p, up) in J.items():
    e = arm.data.edit_bones.new(n); e.head, e.tail = p, p + Vector((0, 0, .05))
    if up: e.parent = arm.data.edit_bones[up]
bpy.ops.object.mode_set(mode="OBJECT"); rig = Rig(arm, {n: n for n in J}, 1.); P = rig.P

# --- Weights: arms, legs and trunk are separate pieces of the source; the neck is told from the shell by its distance from the middle of itself.
me = source.data; n = len(me.vertices); root = list(range(n)); spot = {}
def find(i):
    while root[i] != i: root[i] = root[root[i]]; i = root[i]
    return i
for v in me.vertices:
    k = tuple(round(c, 4) for c in v.co); spot.setdefault(k, v.index); root[find(v.index)] = find(spot[k])
for e in me.edges: root[find(e.vertices[0])] = find(e.vertices[1])
parts = {}
for i in range(n): parts.setdefault(find(i), []).append(i)
def step(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def chain(p, names, soft):
    """Shares a point between the bones of a limb by how far along it lies."""
    w = {names[0]: 1.}
    for a, b, c in zip(names, names[1:], names[2:] + [None]):
        axis = ((P[c] if c else P[b] * 2 - P[a]) - P[a]).normalized(); t = step(-soft, soft, (p - P[b]).dot(axis)); w[b] = w[a] * t; w[a] *= 1 - t
    return w
def off_axis(p, line): return min((p - (a + (b - a) * min(1, max(0, (p - a).dot(b - a) / (b - a).length_squared)))).length for a, b in zip(line, line[1:]))
groups = {b: source.vertex_groups.new(name=b) for b in J}; kinds = {}
for ids in parts.values():
    c = sum((me.vertices[i].co for i in ids), Vector()) / len(ids); side = "L" if c.x > 0 else "R"; size = len(ids); lo, hi = min(me.vertices[i].co.y for i in ids), max(me.vertices[i].co.y for i in ids)
    kind = "trunk" if hi - lo > 2 else "arm" if c.y < -.55 and abs(c.x) > .3 else "leg" if min(me.vertices[i].co.z for i in ids) < .05 else "mouth" if c.y < -1.2 else "tail"; kinds[kind] = kinds.get(kind, 0) + 1
    for i in ids:
        p = me.vertices[i].co
        if kind == "arm": w = chain(p, [side + x for x in ("Arm1", "Arm21", "ArmPalm", "ArmDigit21")], .07)
        elif kind == "leg":
            w = chain(p, [side + x for x in ("Leg1", "Leg2", "LegAnkle")], .08); t = step(-.16, -.30, p.y) * step(.16, .06, p.z); w[side + "LegDigit1"] = t * w.get(side + "LegAnkle", 0); w[side + "LegAnkle"] = w.get(side + "LegAnkle", 0) * (1 - t)
        elif kind == "mouth": w = {"Head": 1.}
        elif kind == "tail": w = {"Spine2": 1.}
        else:
            near = off_axis(p, [at(0, .30, 1.88), P["Neck1"], P["Neck2"], P["Head"], at(0, 2.3, 1.6)]); y = -p.y / K; share = 1. if y > .80 else step(.40, .62, y) * step(.36, .31, near / 1.0)
            w = {"Spine2": 1 - share}
            for b, x in chain(p, ["Neck1", "Neck2", "Head"], .10).items(): w[b] = x * share
        for b, x in w.items():
            if x > .01: groups[b].add([i], x, "REPLACE")
print("PARTS", kinds)
body = rig.mesh(source); body.data.materials.append(mat("testudon_hide")); body.data.uv_layers[0].name = "UVMap"

# --- Blunt horns along the ridges of the shell
bpy.context.view_layer.update(); C = at(0, -.16, 1.44); horns = []
for turn, lift, size in [(0, a, 1.25 - .12 * abs(i - 1)) for i, a in enumerate((78, 48, 18, -12))] + [(k * t, a, s) for k in (1, -1) for t, a, s in ((38, 62, .95), (42, 30, 1.05), (40, -2, .9), (82, 52, .85), (84, 22, .95), (80, -6, .75))]:
    a, b = math.radians(turn), math.radians(lift); d = Vector((math.sin(a) * math.cos(b), math.cos(a) * math.cos(b), math.sin(b))); hit, where, normal, _ = body.ray_cast(C + d * 2, -d)
    if hit: horns.append(lathe(where, (normal + d + Vector((0, .25, .15))), [(-.03, .062 * size), (.015, .060 * size), (.055, .040 * size), (.085, .018 * size), (.095, .004)], "Spine2", "testudon_horn", 9))
spikes = join(horns); print("HORNS", len(horns))

# --- Colours: rust and iron over a shell of the source's own relief, wet slate for the hide
SIZE = 1024; ready_to_bake(.3); raw = pixels(colour, SIZE); pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1); grey = raw @ np.array([.3, .59, .11], np.float32); shell = sm(.02, .10, blur(raw[..., 0] - raw[..., 1], 1.5)) * sm(.10, .22, blur(grey, 2)); red = sm(.12, .28, raw[..., 0] - raw[..., 1] * 1.25) * sm(-1.15, -1.35, pos[..., 1])
n1, n2, n3 = fbm(pos * 4 + 20), fbm(pos * 30 + 5), fbm(pos * 11 + 40); local = np.clip(grey / np.clip(blur(grey, 26), .03, None), .3, 1.7); streak = fbm(pos * np.array([16, 16, 2.]) + 3)
plate = np.array([.120, .098, .080]) * (.55 + .8 * n1)[..., None]; rust = sm(.50, .70, n3 * .55 + streak * .45)[..., None]; plate = plate * (1 - .75 * rust) + np.array([.170, .062, .022]) * .75 * rust * (.6 + .7 * n2)[..., None]; worn = (sm(1.12, 1.45, local) * sm(.45, .62, n2))[..., None]; plate = plate * (1 - .6 * worn) + np.array([.34, .29, .22]) * .6 * worn
hide = np.array([.052, .060, .066]) * (.5 + 1.1 * n2)[..., None]; pale = sm(.46, .68, n1)[..., None]; hide = hide * (1 - .5 * pale) + np.array([.115, .098, .075]) * .5 * pale; c = hide * (1 - shell[..., None]) + plate * shell[..., None]; c *= (local ** 1.25 * (.35 + .65 * ao))[..., None]; c = c * (1 - .8 * red[..., None]) + np.array([.16, .03, .02]) * .8 * red[..., None]
save(srgb(c), f"{OUT}/hide_c.png"); rough = np.clip(.72 + .2 * n2 - .10 * worn[..., 0] * shell, .4, .97); save(np.stack([np.ones_like(rough), rough, .22 * shell * (1 - rust[..., 0])], -1), f"{OUT}/hide_r.png"); save(pixels(relief, SIZE), f"{OUT}/hide_n.png")
v_, u_ = np.meshgrid((np.arange(256) + .5) / 256, (np.arange(256) + .5) / 256, indexing="ij"); g = fbm(np.stack([np.cos(u_ * math.tau) * 3, np.sin(u_ * math.tau) * 3, v_ * 14], -1)); save(srgb((np.array([.060, .045, .034]) * (1 - v_ ** 1.5)[..., None] + np.array([.36, .30, .22]) * (v_ ** 1.5)[..., None]) * (.45 + .9 * g)[..., None]), f"{OUT}/horn_c.png"); save(np.stack([np.ones_like(g), .55 + .35 * g, np.zeros_like(g)], -1), f"{OUT}/horn_r.png")

# --- Motion: enormous weight, short legs, a head that swings on a long neck
mo = Motion(rig); out = {}; RY = P["LLegAnkle"].y
def trunk(lean=0., twist=0., drop=0., roll=0., ahead=0., neck=(0, -.72, .55), head=(0, -1, -.16)):
    p = mo.start((0, -ahead, -drop)); rig.turn(p, "Hips", x=lean * .5, z=twist * .4, y=roll); rig.turn(p, "Spine1", x=lean * .3, z=twist * .3); rig.turn(p, "Spine2", x=lean * .2, z=twist * .3, y=-roll * .3)
    a = Vector(neck); b = Vector(head); rig.aim(p, "Neck1", "Neck2", a); rig.aim(p, "Neck2", "Head", a.normalized() * .45 + b.normalized() * .55); q = rig.deltas(p)["Neck2"]; want = Vector((0, -1, -.10)).rotation_difference(b.normalized()); p["Head"] = rig.R["Head"].inverted() @ (q.inverted() @ want) @ rig.R["Head"]; return p
def feet(p, l=-.06, r=.08, wide=.04): mo.plant(p, "L", RY + l, 0, 0, wide); mo.plant(p, "R", RY + r, 0, 0, wide); return p
LOOP = 84
def idle(i):
    a = i / LOOP * math.tau; w = math.sin(a); p = trunk(.02 + .02 * w, .03 * w, .03 + .012 * w, .012 * math.sin(a), 0, (.10 * math.sin(a), -.72, .55 + .05 * w), (.16 * math.sin(a), -1, -.14)); mo.arm(p, "L", (.62, -.30, -.78), (.02, -.66, -.75 + .03 * w)); mo.arm(p, "R", (.62, -.24, -.80), (.02, -.58, -.81 - .03 * w)); return feet(p)
out["idle"] = [idle(i) for i in range(LOOP + 1)]; base = out["idle"][0]
def walk(a):
    s_, c_ = math.sin(a), math.cos(a); p = trunk(.05, .14 * s_, .05 - .02 * math.cos(2 * a), .085 * s_, 0, (-.16 * s_, -.78, .48), (-.10 * s_, -1, -.16))
    for s, k in (("L", 1), ("R", -1)): w = .30 * c_ * k; mo.arm(p, s, (.58, -.22 + w, -.80), (.04, -.60 + w * .7, -.78))
    mo.step(p, a, .20, .62, .10, .35, .02); return p
def run(a):
    s_, c_ = math.sin(a), math.cos(a); p = trunk(.20, .20 * s_, .08 - .045 * math.cos(2 * a - .6), .10 * s_, .04, (-.12 * s_, -.94, .26), (-.06 * s_, -1, -.10))
    for s, k in (("L", 1), ("R", -1)): w = .55 * c_ * k; mo.arm(p, s, (.55, -.28 + w, -.66), (.0, -.78 + w * .4, -.55))
    mo.step(p, a, .29, .44, .17, .6, .02); return p
out["walk"] = [walk(i / 34 * math.tau) for i in range(35)]; out["run"] = [run(i / 22 * math.tau) for i in range(23)]
def air(a): w = .05 * math.sin(a); p = trunk(.10, 0, 0, 0, 0, (0, -.75, .5)); mo.arm(p, "L", (.90, -.30, .05 + w), (.35, -.75, -.40)); mo.arm(p, "R", (.90, -.30, .05 + w), (.35, -.75, -.40)); mo.plant(p, "L", RY - .10, .12, .3); mo.plant(p, "R", RY + .12, .08, .5); return p
out["air"] = [air(i / 12 * math.tau) for i in range(13)]
def ram(k):
    """Draws the neck back into the shell's mouth, then drives the horned skull through."""
    a = trunk(-.16, k * .42, .05, 0, -.10, (k * .35, -.30, .95), (k * .1, -1, .05)); mo.arm(a, "L", (.75, .20, -.55), (.30, -.60, -.70)); mo.arm(a, "R", (.75, .20, -.55), (.30, -.60, -.70)); feet(a, -.12, .16)
    b = trunk(.34, -k * .30, .12, 0, .20, (-k * .10, -1, -.02), (-k * .06, -1, -.38)); mo.arm(b, "L", (.80, .35, -.45), (.40, .10, -.90)); mo.arm(b, "R", (.80, .35, -.45), (.40, .10, -.90)); feet(b, -.24, .18); return mo.keyed([(0, base), (.17, a), (.26, b), (.40, b), (.85, base)])
out["ram_l"], out["ram_r"] = ram(1), ram(-1)
ball = trunk(.10, 0, .17, 0, 0, (0, -.80, -.10), (0, -.7, -.7)); mo.arm(ball, "L", (.40, -.55, -.60), (-.55, -.70, -.20)); mo.arm(ball, "R", (.40, -.55, -.60), (-.55, -.70, -.20)); feet(ball, -.02, .02, 0)
ready = trunk(-.12, 0, .06, 0, -.05, (0, -.35, .9), (0, -1, -.3)); mo.arm(ready, "L", (.85, -.2, -.35), (.2, -.8, -.4)); mo.arm(ready, "R", (.85, -.2, -.35), (.2, -.8, -.4)); feet(ready, -.08, .10, .06)
out["curl"] = mo.keyed([(0, base), (.18, ready), (.50, ball), (1.1, ball)])
crouch = trunk(.12, 0, .20, 0, 0, (0, -.9, .1), (0, -1, 0)); mo.arm(crouch, "L", (.70, .45, -.50), (.30, -.10, -.95)); mo.arm(crouch, "R", (.70, .45, -.50), (.30, -.10, -.95)); feet(crouch, -.06, .06, .06)
out["leap"] = mo.keyed([(0, base), (.24, crouch), (.35, ball), (1.1, ball)])
bellow = trunk(-.22, 0, .02, 0, -.06, (0, -.45, .95), (0, -.85, .55)); mo.arm(bellow, "L", (.95, -.15, .10), (.70, -.55, .30)); mo.arm(bellow, "R", (.95, -.15, .10), (.70, -.55, .30)); feet(bellow, -.10, .12, .06); shake = [trunk(-.20, k * .10, .03, 0, -.06, (k * .22, -.45, .92), (k * .35, -.85, .45)) for k in (1, -1)]
for q in shake: mo.arm(q, "L", (.95, -.15, .06), (.70, -.55, .26)); mo.arm(q, "R", (.95, -.15, .06), (.70, -.55, .26)); feet(q, -.10, .12, .06)
out["roar"] = mo.keyed([(0, ball), (.34, ball), (.62, bellow), (.76, shake[0]), (.90, shake[1]), (1.04, shake[0]), (1.18, bellow), (1.6, base)])
flinch = trunk(-.10, .22, .04, 0, -.08, (.45, -.55, .55), (.6, -.8, -.2)); mo.arm(flinch, "L", (.75, -.40, -.30), (.0, -.85, .1)); mo.arm(flinch, "R", (.75, .1, -.60), (.2, -.6, -.75)); feet(flinch, -.08, .14); out["hurt"] = mo.keyed([(0, base), (.10, flinch), (.24, flinch), (.7, base)])
# His legs give way; the shell comes down on its belly and the neck stretches out along the road.
HZ = P["Hips"].z; stagger = trunk(-.14, .12, .05, .10, -.06, (.2, -.55, .85), (.2, -.9, .4)); mo.arm(stagger, "L", (.85, -.1, -.4), (.4, -.6, -.4)); mo.arm(stagger, "R", (.8, .1, -.5), (.4, -.5, -.6)); feet(stagger, -.10, .12, .05)
down = trunk(.10, .06, .42, .06, .06, (.10, -.96, -.30), (.25, -.97, -.12)); mo.arm(down, "L", (.90, -.42, -.10), (.45, -.88, -.12), (.4, -.9, -.05)); mo.arm(down, "R", (.95, .10, -.12), (.70, -.70, -.12), (.6, -.8, -.05))
drop = trunk(.16, .06, .30, .03, .04, (.12, -.85, .30), (.2, -.95, -.2)); mo.arm(drop, "L", (.85, -.4, -.35), (.35, -.85, -.4)); mo.arm(drop, "R", (.9, 0, -.4), (.5, -.7, -.5))
for p in (down, drop):
    for s, k in (("L", 1), ("R", -1)): mo.plant(p, s, RY + .10 * k, 0, 0, .20, 1.4)
out["death"] = mo.keyed([(0, base), (.22, stagger), (.42, stagger), (.70, drop), (.86, down), (.94, rig.blend(down, drop, .12)), (1.05, down), (1.6, down)])
for q in out["death"]: w = rig.places(q); q["at"].z += max(0, .02 - min(w["Head"].z - .20, w["Neck2"].z - .26, w["LArmPalm"].z - .08, w["RArmPalm"].z - .08))
print("CLIPS", {c_: len(v) for c_, v in out.items()})
for q in body.data.polygons: q.use_smooth = True
finish("testudon_hide", OUT, "hide_c", "hide_r", "hide_n"); finish("testudon_horn", OUT, "horn_c", "horn_r")
whole = join([body, spikes]); whole.name = whole.data.name = "testudon_lod0"; far = far_copy(whole, "testudon_lod1", .26)
rig.build("Testudon", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/testudon.blend"); export(f"{OUT}/testudon.glb"); print("DONE", len(rig.order), "bones")
