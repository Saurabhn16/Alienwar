"""Builds Arcmantle, the machine alien, from Vicente Betoret Ferrero's "robot alien animado" (CC Attribution).

blender -b --factory-startup -P arcmantle.py -- <robot.glb> <out folder>
New: the insulator stacks, all colours and light, and every clip.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
from motion import Motion
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=SRC)
old = next(o for o in scene.objects if o.type == "ARMATURE"); K = .0350; names = {}
limb = {"Shoulder": "ArmCollarbone", "Arm": "Arm1", "ForeArm": "Arm21", "Hand": "ArmPalm", "UpLeg": "Leg1", "Leg": "Leg2", "Foot": "LegAnkle", "ToeBase": "LegDigit1", **{f"HandThumb{i}": f"ArmDigit1{i}" for i in (1, 2, 3)}, **{f"HandIndex{i}": f"ArmDigit2{i}" for i in (1, 2, 3)}}
for b in old.data.bones:
    n = b.name.rsplit("_", 1)[0].replace("mixamorig:", "")
    if n in ("Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"): names[b.name] = {"Spine": "Spine1", "Spine1": "Spine2", "Spine2": "Spine3", "Neck": "Neck1"}.get(n, n)
    for side in ("Left", "Right"):
        if n.startswith(side) and n[len(side):] in limb: names[b.name] = side[0] + limb[n[len(side):]]
source = next(o for o in scene.objects if o.type == "MESH" and len(o.vertex_groups)); links = [l for l in source.data.materials[0].node_tree.links if l.from_node.type == "TEX_IMAGE"]; print("MAPS", [(l.from_node.image.name, l.to_socket.name) for l in links])
colour = next(l.from_node.image for l in links if l.to_socket.name == "Base Color"); low = min((source.matrix_world @ v.co).z for v in source.data.vertices)
rig = Rig(old, names, K, (0, 0, -low * K)); P = rig.P; print("BONES", {k: tuple(round(c, 2) for c in v) for k, v in P.items() if k[0] != "R" and "Digit" not in k})
body = rig.mesh(source); body.data.materials.append(mat("arcmantle_shell")); body.data.uv_layers[0].name = "UVMap"

# --- Stacks of insulators on his back, like those of a dead substation, and a coil round each forearm
def stack(discs, r, gap): # ends in a ball-shaped cap
    p = [(-.05, r * .55)]
    for i in range(discs): h = i * gap; k = 1 - i * .05; p += [(h, r * .5), (h + gap * .15, r * k), (h + gap * .45, r * k * .94), (h + gap * .6, r * .5)]
    h = discs * gap; return p + [(h, r * .34), (h + .02, r * .52), (h + .05, r * .56), (h + .08, r * .40), (h + .095, r * .1)]
bpy.context.view_layer.update(); extra, caps = [], []
def skin(x, y, z, d):
    hit, where, _, _ = body.ray_cast(Vector((x, y, z)), Vector(d)); return where if hit else Vector((x, y, z))
top = max(v.co.z for v in body.data.vertices)
for k in (1, -1):
    for x, y, tilt, n, r in ((.20, .16, .30, 5, .070), (.42, .12, .62, 4, .060), (.11, .34, .22, 3, .052)):
        b = skin(k * x, y, top + .5, (0, 0, -1)); axis = Vector((k * tilt, .42, 1)); extra.append(lathe(b, axis, stack(n, r, .062), "Spine3", "arcmantle_coil"))
        tip = b + axis.normalized() * (n * .062 + .055); caps.append(lathe(tip, axis, [(-.012, r * .50), (0, r * .60), (.012, r * .50)], "Spine3", "arcmantle_light"))
coils = join(extra)

# --- Colours: chalky ceramic over dark works, copper where the source had gold, amber light
SIZE = 1024; ready_to_bake(.25); raw = pixels(colour, SIZE); pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1); grey = raw @ np.array([.3, .59, .11], np.float32); warm = np.clip((raw[..., 0] - raw[..., 2]) / np.clip(grey, .05, None), -1, 3); red = np.clip((raw[..., 0] - raw[..., 1] * 1.6) * 4, 0, 1)
n1, n2 = fbm(pos * 5 + 20), fbm(pos * 34 + 5); drip = fbm(pos * np.array([22, 22, 2.2]) + 9); plate = sm(np.quantile(grey, .30), np.quantile(grey, .62), grey); edge = np.clip(np.abs(grey - blur(grey, 2.2)) * 7, 0, 1)
ceramic = np.stack([.250 + .06 * n1, .232 + .055 * n1, .195 + .045 * n1], -1) * (.45 + .75 * n2)[..., None]; dirt = sm(.44, .70, drip * .6 + n1 * .4 + (1 - ao) * .3)[..., None]; ceramic = ceramic * (1 - .72 * dirt) + np.array([.060, .042, .026]) * .72 * dirt
works = np.stack([.028 + .02 * n2, .028 + .018 * n2, .030 + .016 * n2], -1); copper = np.stack([.30, .135, .055], -1) * (.35 + .9 * n2)[..., None]; metal = (sm(.18, .40, warm) * plate * (1 - red))
c = works * (1 - plate[..., None]) + ceramic * plate[..., None]; c = c * (1 - metal[..., None]) + copper * metal[..., None]; c *= (np.clip(grey / np.clip(blur(grey, 30), .05, None), .4, 1.35) * (.35 + .65 * ao))[..., None]; c = c * (1 - .5 * edge[..., None]) + np.array([.05, .035, .025]) * .5 * edge[..., None]
groove = (1 - plate) * sm(.03, .10, edge) * sm(.56, .66, fbm(pos * 2.6 + 70)); light = np.clip(red * 1.3 + blur(groove.astype(np.float32), .8) * .9, 0, 1); c *= (1 - .7 * light)[..., None]
save(srgb(c), f"{OUT}/shell_c.png"); save(srgb(np.array([1., .42, .06]) * light[..., None]), f"{OUT}/shell_e.png"); rough = np.clip(.55 + .3 * n2 + .2 * dirt[..., 0] - .18 * metal, .35, .97); save(np.stack([np.ones_like(rough), rough, .55 * metal + .35 * (1 - plate)], -1), f"{OUT}/shell_r.png"); save(bumps(blur(grey, .9) * 1.0 + n2 * .10, 4.), f"{OUT}/shell_n.png")
v_, u_ = np.meshgrid((np.arange(256) + .5) / 256, (np.arange(256) + .5) / 256, indexing="ij"); g = fbm(np.stack([np.cos(u_ * math.tau) * 3, np.sin(u_ * math.tau) * 3, v_ * 11], -1)); h = fbm(np.stack([np.cos(u_ * math.tau) * 9, np.sin(u_ * math.tau) * 9, v_ * 30], -1)); grime = sm(.42, .7, g)[..., None]
save(srgb((np.array([.115, .050, .030]) * (.5 + h)[..., None]) * (1 - .6 * grime) + np.array([.030, .026, .022]) * .6 * grime), f"{OUT}/coil_c.png"); save(np.stack([np.ones_like(g), .34 + .4 * g, np.zeros_like(g)], -1), f"{OUT}/coil_r.png")

# --- Motion: a weight that swings from the shoulders
mo = Motion(rig); out = {}; RX = P["LLegAnkle"].y
def trunk(lean=0., twist=0., drop=0., nod=0., roll=0., ahead=0.):
    p = mo.start((0, -ahead, -drop)); rig.turn(p, "Hips", x=lean * .3, z=twist * .2, y=roll)
    for n, a in (("Spine1", .25), ("Spine2", .25), ("Spine3", .2)): rig.turn(p, n, x=lean * a, z=twist * .27, y=-roll * .3)
    rig.turn(p, "Neck1", x=-lean * .4 + nod, z=-twist * .5); rig.turn(p, "Head", x=-lean * .4 + nod * .6, z=-twist * .4); return p
def curl(p, s, a):
    k = 1 if s == "L" else -1
    for j in "123":
        for f in "12":
            n = f"{s}ArmDigit{f}{j}"; d = rig.deltas(p); palm = d[s + "ArmPalm"] @ (P[s + "ArmDigit21"] - P[s + "ArmPalm"]).normalized(); axis = palm.cross(Vector((0, 0, 1))); axis = axis.normalized() if axis.length > .05 else Vector((k, 0, 0)); r = Quaternion(axis, a); p[n] = p[n] @ (rig.R[n].inverted() @ (d[n].inverted() @ r @ d[n]) @ rig.R[n])
def feet(p, l=-.12, r=.16, wide=.05): mo.plant(p, "L", RX + l, 0, 0, wide); mo.plant(p, "R", RX + r, 0, .05, wide); return p
LOOP = 72
def idle(i):
    a = i / LOOP * math.tau; w = math.sin(a); p = trunk(.10 + .02 * w, .06 * math.sin(a), .05 + .012 * w, .05, .015 * math.sin(a)); mo.arm(p, "L", (.55, -.05, -.84), (.10, -.42 + .03 * w, -.90), (-.10, -.5, -.86)); mo.arm(p, "R", (.55, .02, -.84), (.10, -.34 - .03 * w, -.94), (-.10, -.4, -.9)); return feet(p)
out["idle"] = [idle(i) for i in range(LOOP + 1)]; base = out["idle"][0]
def walk(a):
    p = trunk(.20, .22 * math.sin(a), .07 - .025 * math.cos(2 * a), .04, .05 * math.sin(a))
    for s, k in (("L", 1), ("R", -1)): w = .42 * math.cos(a) * k; mo.arm(p, s, (.42, w, -.88), (.05, -.38 + w * .8, -.90))
    mo.step(p, a, .30, .60, .13, .5, .02); return p
def run(a):
    p = trunk(.52, .34 * math.sin(a), .12 - .05 * math.cos(2 * a - .6), .06, .06 * math.sin(a), .04)
    for s, k in (("L", 1), ("R", -1)): w = .85 * math.cos(a) * k; mo.arm(p, s, (.42, w, -.62), (-.05, -.70 + w * .5, -.45 - .2 * w))
    mo.step(p, a, .46, .40, .28, .9, .02); return p
out["walk"] = [walk(i / 30 * math.tau) for i in range(31)]; out["run"] = [run(i / 19 * math.tau) for i in range(20)]
def air(a): w = .05 * math.sin(a); p = trunk(.28, 0, -.02, .05); mo.arm(p, "L", (.85, .05, .18 + w), (.45, -.65, -.35)); mo.arm(p, "R", (.85, .05, .18 + w), (.45, -.65, -.35)); mo.plant(p, "L", RX - .16, .26, .3); mo.plant(p, "R", RX + .22, .14, .7); return p
out["air"] = [air(i / 12 * math.tau) for i in range(13)]
def arc(s):
    """One arm is already up and discharging on the first frame, since the arc is instant."""
    k = 1 if s == "L" else -1; o = "R" if s == "L" else "L"
    a = trunk(.12, -k * .42, .08, .02); mo.arm(a, s, (.16, -.98, .10), (-.10, -.99, .04), (-.05, -1, .10)); curl(a, s, -.25); mo.arm(a, o, (.62, .30, -.72), (.25, -.50, -.80)); curl(a, o, .3); feet(a)
    b = rig.blend(a, base, .16); mo.arm(b, s, (.20, -.95, .24), (-.05, -.90, .42), (0, -.85, .5)); feet(b); return mo.keyed([(0, a), (.07, b), (.30, a), (.62, base)])
out["arc_l"], out["arc_r"] = arc("L"), arc("R")
coil = trunk(.62, 0, .26, .22); mo.arm(coil, "L", (.45, -.60, -.62), (-.72, -.62, -.10), (-.8, -.5, -.1)); mo.arm(coil, "R", (.45, -.60, -.62), (-.72, -.62, -.10), (-.8, -.5, -.1)); curl(coil, "L", .6); curl(coil, "R", .6); feet(coil, -.10, .14, .12); coil2 = rig.blend(coil, base, .10); feet(coil2, -.10, .14, .12)
burst = trunk(-.24, 0, .02, -.25); mo.arm(burst, "L", (.95, .10, .28), (.92, -.20, .30), (.9, -.3, .3)); mo.arm(burst, "R", (.95, .10, .28), (.92, -.20, .30), (.9, -.3, .3)); curl(burst, "L", -.35); curl(burst, "R", -.35); feet(burst, -.10, .14, .12)
out["pulse"] = mo.keyed([(0, base), (.28, coil), (.45, coil2), (.62, coil), (.74, coil), (.82, burst), (1.05, burst), (1.6, base)])
reach_ = trunk(-.06, -.62, .08, .05); mo.arm(reach_, "R", (.42, .55, .70), (-.35, .45, .80), (-.4, .5, .7)); mo.arm(reach_, "L", (.50, -.55, -.60), (.05, -.80, -.50)); feet(reach_); toss = trunk(.42, .55, .15, .05); mo.arm(toss, "R", (.12, -.96, .02), (.0, -.98, .10), (0, -.98, .2)); mo.arm(toss, "L", (.70, .42, -.55), (.35, -.10, -.90)); curl(toss, "R", -.3); feet(toss, -.20, .22)
out["deploy"] = mo.keyed([(0, base), (.24, reach_), (.32, reach_), (.42, toss), (.60, toss), (1.05, base)])
beat = trunk(-.18, .1, .06, -.35); mo.arm(beat, "L", (.80, -.10, .55), (.45, -.45, .77)); mo.arm(beat, "R", (.80, -.10, .55), (.45, -.45, .77)); curl(beat, "L", .7); curl(beat, "R", .7); feet(beat, -.08, .10, .14); beat2 = rig.blend(beat, coil, .16); feet(beat2, -.08, .10, .14)
out["roar"] = mo.keyed([(0, base), (.36, coil), (.62, beat), (.78, beat2), (.94, beat), (1.12, beat2), (1.6, base)])
flinch = trunk(-.24, .45, .06, -.1, 0, -.08); mo.arm(flinch, "L", (.80, -.25, -.40), (.20, -.75, .30)); mo.arm(flinch, "R", (.82, .30, -.35), (.55, -.30, -.70)); feet(flinch, -.14, .24); out["hurt"] = mo.keyed([(0, base), (.10, flinch), (.22, flinch), (.68, base)])
# His power fails: he locks, drops to his knees and topples onto his face.
HZ = P["Hips"].z; stall = trunk(.06, 0, .03, .30); mo.arm(stall, "L", (.60, -.2, -.76), (.12, -.75, -.62)); mo.arm(stall, "R", (.62, .1, -.78), (.15, -.55, -.80)); feet(stall)
kneel = trunk(.45, .12, HZ - .52, .50, 0, .12); mo.arm(kneel, "L", (.48, -.35, -.80), (.10, -.55, -.83)); mo.arm(kneel, "R", (.50, -.15, -.85), (.12, -.45, -.88))
fallen = trunk(1.50, .10, HZ - .30, .55, 0, .32); mo.arm(fallen, "L", (.72, -.68, -.12), (.30, -.94, -.12), (.2, -.97, -.1)); mo.arm(fallen, "R", (.92, .25, -.10), (.78, -.60, -.12), (.6, -.8, -.1))
for p, d in ((kneel, 0), (fallen, .06)):
    for s in "LR": rig.aim(p, s + "Leg1", s + "Leg2", Vector(((1 if s == "L" else -1) * .22, .12 if d == 0 else .80, -.92 if d == 0 else -.42))); rig.aim(p, s + "Leg2", s + "LegAnkle", Vector((0, 1, -.06))); rig.aim(p, s + "LegAnkle", s + "LegDigit1", Vector((0, .75, -.66)))
def ground(frames, bones, pads):
    for q in frames: w = rig.places(q); q["at"].z += max(0, .02 - min(w[b].z - pad for b, pad in zip(bones, pads)))
out["death"] = mo.keyed([(0, base), (.14, stall), (.40, stall), (.80, kneel), (.98, kneel), (1.32, fallen), (1.40, rig.blend(fallen, kneel, .05)), (1.6, fallen)]); ground(out["death"], ["Hips", "Spine3", "Head", "LLeg2", "RLeg2", "LArmPalm", "RArmPalm", "LLegDigit1", "RLegDigit1"], [.20, .42, .20, .12, .12, .10, .10, .04, .04])
print("CLIPS", {c_: len(v) for c_, v in out.items()}, "top", round(top, 2))
for q in body.data.polygons: q.use_smooth = True
finish("arcmantle_shell", OUT, "shell_c", "shell_r", "shell_n", "shell_e"); finish("arcmantle_coil", OUT, "coil_c", "coil_r"); finish("arcmantle_light", OUT, glow=(1., .5, .08))
whole = join([body, coils] + caps); whole.name = whole.data.name = "arcmantle_lod0"; far = far_copy(whole, "arcmantle_lod1", .30)
rig.build("Arcmantle", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/arcmantle.blend"); export(f"{OUT}/arcmantle.glb"); print("DONE", len(rig.order), "bones")
