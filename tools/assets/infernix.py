"""Builds Infernix, the fire alien, from Zhedo's "Dantalion" (CC Attribution).

blender -b --factory-startup -P infernix.py -- <dantalion.glb> <out folder>
Keeps the body, its plate detail and most clips. New: heavier forearms, the chest core, charcoal and lava colours, the run and the pose in the air.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector, Quaternion
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from creature_lib import *
SRC, OUT = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC); scene = bpy.context.scene
old = max((o for o in scene.objects if o.type == "ARMATURE"), key=lambda o: len(o.data.bones))
names = {"Hips_02": "Hips", "Spine_03": "Spine1", "Spine1_04": "Spine2", "Spine2_05": "Spine3", "Neck_06": "Neck1", "Head_07": "Head"}
part = {"Shoulder": "ArmCollarbone", "Arm": "Arm1", "ForeArm": "Arm21", "Hand": "ArmPalm", "UpLeg": "Leg1", "Leg": "Leg2", "Foot": "LegAnkle", "Toe": "LegDigit1", "HandThumb1": "ArmDigit11", "HandThumb2": "ArmDigit12", "HandThumb3": "ArmDigit13", "HandIndex1": "ArmDigit21", "HandIndex2": "ArmDigit22", "HandIndex3": "ArmDigit23", "HandPinky1": "ArmDigit31", "HandPinky2": "ArmDigit32", "HandPinky3": "ArmDigit33", "Shoulder_Roll2": "ArmRoll1", "ShoulderRoll2": "ArmRoll1", "Shoulder_Roll3": "ArmRoll2", "ShoulderRoll3": "ArmRoll2", "Elbow_Roll_1": "ArmRoll4", "Elbow_Roll_2": "ArmRoll3"}
for b in old.data.bones:
    for side in ("Left", "Right"):
        if b.name.startswith(side):
            n = b.name[len(side):].rsplit("_", 1)[0]
            if n in part and not b.name.endswith("_0"): names[b.name] = side[0] + part[n]
rig = Rig(old, names, .18); P = rig.P
detail = next(i for i in bpy.data.images if i.size[0] > 1)
body, belt, _, padL, padR = [rig.mesh(bpy.data.objects[n]) for n in ("Object_7", "Object_9", "Object_11", "Object_13", "Object_15")]
bpy.data.objects.remove(_)
for o in (belt, padL, padR):
    m = o.modifiers.new("d", "DECIMATE"); m.ratio = .5; bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.ops.object.modifier_apply(modifier="d")
body = join([body, belt, padL, padR]); body.data.materials.append(mat("infernix_skin")); body.data.uv_layers[0].name = "UVMap"
# Heavier forearms and hands, as if the heat had swollen them
for v in body.data.vertices:
    s = "L" if v.co.x > 0 else "R"; a, b = P[s + "Arm21"], P[s + "ArmPalm"]; ax = b - a; t = (v.co - a).dot(ax) / ax.length_squared
    if abs(v.co.x) < .36 or not .72 < v.co.z < a.z + .06: continue
    c = a + ax * min(t, 1.6); k = .26 * min(1, max(0, t + .15) * 3); v.co = c + (v.co - c) * (1 + k)
front = min(v.co.y for v in body.data.vertices if abs(v.co.x) < .04 and 1.42 < v.co.z < 1.5); core = Vector((0, front + .03, 1.455))
mount = hexagon(core, .098, .09, -.03, .076, "Spine3", "infernix_mount"); lit = hexagon(core, .056, 0, -.038, .048, "Spine3", "infernix_core")

# --- Colours: charcoal, with lava along the seams of the plates
SIZE = 2048; ready_to_bake(.18); pos, ao = bake([body], SIZE, "POS"), np.clip(bake([body], SIZE, "AO"), 0, 1)
raw = np.array(detail.pixels[:], np.float32).reshape(detail.size[1], detail.size[0], 4)[:, :, :3]; nx, ny = blur(raw[..., 0] * 2 - 1, 1.1), blur(raw[..., 1] * 2 - 1, 1.1); bend = np.gradient(nx, axis=1) + np.gradient(ny, axis=0)
def up(a): i = bpy.data.images.new("u", a.shape[1], a.shape[0], float_buffer=True); q = np.ones((*a.shape, 4), np.float32); q[..., :3] = a[..., None]; i.pixels[:] = q.ravel(); return pixels(i, SIZE)[..., 0]
seam, ridge = up(np.clip(-bend, 0, None)), up(np.clip(bend, 0, None)); seam /= np.percentile(seam, 98.5); ridge /= np.percentile(ridge, 98.5); x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]
n1, n2, n3 = fbm(pos * 6 + 20), fbm(pos * 22 + 40), fbm(pos * 60 + 11)
arm = sm(.40, .55, x) * sm(1.3, 1.1, z); hot = np.clip(.35 + 1.1 * arm + .5 * sm(1.25, 1.5, z) * sm(.05, .3, x) + .5 * sm(.45, .1, z) + 1.5 * (n1 - .5), 0, 1.4)
web = np.exp(-(np.abs(fbm(pos * 11 + 3) - .5) / .012) ** 2) * sm(.52, .66, n1 + .25 * arm)
face = sm(1.70, 1.74, z) * sm(1.80, 1.76, z) * sm(-.06, -.12, y) * sm(.10, .05, x)
lava = np.clip(sm(.34, .95, seam * (.75 + .5 * n2)) * hot + web * .9 * (.4 + arm), 0, 1); halo = np.clip(blur(lava, 7) * 1.1, 0, 1)
rock = np.stack([.040 + .045 * n2, .036 + .040 * n2, .035 + .038 * n2], -1) * (.6 + .8 * n1[..., None]) + np.array([.10, .092, .085]) * (sm(.3, 1.1, ridge) * (.4 + .6 * n3))[..., None]
ash = sm(.55, .75, n1) * sm(.35, .7, ao) * .35; rock = rock * (1 - ash[..., None]) + np.array([.16, .15, .14]) * ash[..., None]; rock *= (.35 + .65 * ao)[..., None]; rock = rock * (1 - .75 * lava[..., None]) + np.array([.10, .018, .004]) * halo[..., None]
heat = np.clip(lava * 1.15 + halo * .16 + .0 * face, 0, 1)[..., None]; glow = np.concatenate([np.clip(heat * 2.1, 0, 1), np.clip(heat ** 1.7 * .62, 0, 1), np.clip(heat ** 4 * .16, 0, 1)], -1)
save(srgb(rock), f"{OUT}/skin_c.png"); save(srgb(glow), f"{OUT}/skin_e.png"); rough = np.clip(.93 - .12 * n3 - .1 * ridge, .7, 1); save(np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], -1), f"{OUT}/skin_r.png"); save(raw, f"{OUT}/skin_n.png")

# --- Motion
base_clips = {k: rig.record(v, d) for k, v, d in (("idle", "Idle", 1), ("walk", "Walk", 0), ("cast", "Attack", 1), ("flare", "Angry", .5), ("roar", "Intimidate", .4), ("hurt", "Hit", .3), ("death", "Death", .35), ("leap", "ForwardJump", 0))}
out = {}; base = base_clips["idle"][0]
out["idle"] = base_clips["idle"]; out["walk"] = base_clips["walk"]
out["cast"] = rig.eased(base_clips["cast"][30:], base, 4, 6); out["flare"] = rig.eased(base_clips["flare"][4:], base, 3, 8); out["roar"] = rig.eased(base_clips["roar"][::2], base, 2, 5); out["hurt"] = rig.eased(base_clips["hurt"], base, 2, 8)
d = base_clips["death"]; out["death"] = d[:22] + d[88:130]
def bump(a, c, w): k = abs((a - c + math.pi) % math.tau - math.pi) / w; return max(0, 1 - k * k) ** 2 if k < 1 else 0
def run(phase):
    """Leaning into it with both arms trailing: he skims along rather than pumping his fists."""
    p = {n: q.copy() for n, q in base.items() if n != "at"}; p["at"] = Vector(); sway = math.sin(phase)
    rig.turn(p, "Hips", x=.16, z=.16 * sway); rig.turn(p, "Spine1", x=.16, z=-.14 * sway); rig.turn(p, "Spine2", x=.14, z=-.12 * sway); rig.turn(p, "Spine3", x=.10); rig.turn(p, "Neck1", x=-.30); rig.turn(p, "Head", x=-.16)
    for s, k, a in (("L", 1, phase), ("R", -1, phase + math.pi)):
        a %= math.tau; thigh = .32 + .78 * math.cos(a); knee = .30 + 1.45 * bump(a, 1.38 * math.pi, 1.75) - .12 * bump(a, .1, .8); heel = .85 * bump(a, 1.0 * math.pi, 1.1) - .25 * bump(a, .05, .6)
        rig.aim(p, s + "Leg1", s + "Leg2", (k * .10, -math.sin(thigh), -math.cos(thigh))); shin = thigh - knee; rig.aim(p, s + "Leg2", s + "LegAnkle", (k * .05, -math.sin(shin), -math.cos(shin)))
        dl = rig.deltas(p); up_ = dl[s + "Leg2"]; n = s + "LegAnkle"; p[n] = rig.R[n].inverted() @ (up_.inverted() @ Quaternion((1, 0, 0), heel)) @ rig.R[n]
        w = math.sin(a) * .16; rig.aim(p, s + "Arm1", s + "Arm21", (k * .55, .62 + w, -.55)); rig.aim(p, s + "Arm21", s + "ArmPalm", (k * .30, .72 + w, -.42))
    at = rig.places(p); low = min(min(at[s + "LegAnkle"].z - P[s + "LegAnkle"].z, at[s + "LegDigit1"].z - P[s + "LegDigit1"].z) for s in "LR"); p["at"] = Vector((0, 0, -low + .10 * max(0, math.cos(2 * phase)) ** 1.5)); return p
out["run"] = [run(i / 20 * math.tau) for i in range(21)]
leap = base_clips["leap"]; air = leap[27]; air = {**air, "at": Vector()}; out["air"] = [rig.blend(air, {**leap[31], "at": Vector()}, .5 - .5 * math.cos(i / 16 * math.tau)) for i in range(17)]
def bolt(s):
    """A straight throw from one hand while the other is drawn back for the next."""
    k = 1 if s == "L" else -1; o = "R" if s == "L" else "L"; p = {n: (q.copy()) for n, q in base.items()}
    for n, w in (("Spine1", .3), ("Spine2", .35), ("Spine3", .35)): rig.turn(p, n, x=.14 * w, z=-k * .62 * w)
    rig.turn(p, "Neck1", z=k * .45); rig.aim(p, s + "Arm1", s + "Arm21", (k * .22, -1, .02)); rig.aim(p, s + "Arm21", s + "ArmPalm", (-k * .16, -1, .10)); rig.aim(p, o + "Arm1", o + "Arm21", (-k * .75, .35, -.45)); rig.aim(p, o + "Arm21", o + "ArmPalm", (-k * .15, -.75, .30)); return p
for s in "LR":
    b, hold = base, bolt(s); out["bolt_" + s.lower()] = [rig.blend(bolt("R" if s == "L" else "L"), hold, t) for t in (.35, .85, 1, 1, .97, .93)] + [rig.blend(hold, b, t * t * (3 - 2 * t)) for t in (i / 9 for i in range(1, 10))]
for c, n in (("cast", "RArmPalm"), ("cast", "LArmPalm"), ("flare", "RArmPalm"), ("roar", "RArmPalm")): print("PATH", c, n, len(out[c]), [tuple(round(v, 1) for v in rig.places(p)[n]) for p in out[c]][::2])
print("STRIDE", {c: round(max(rig.places(p)["LLegAnkle"].y for p in out[c]) - min(rig.places(p)["LLegAnkle"].y for p in out[c]), 2) for c in ("walk", "run")}, {c: len(v) for c, v in out.items()})

for o in (body, mount, lit):
    for f in o.data.polygons: f.use_smooth = o is body
finish("infernix_skin", OUT, "skin_c", "skin_r", "skin_n", "skin_e"); k = mat("infernix_mount"); k.use_nodes = True; b = k.node_tree.nodes.new("ShaderNodeBsdfPrincipled") if not k.node_tree.nodes.get("Principled BSDF") else k.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.012, .012, .012, 1); b.inputs["Roughness"].default_value = .45; b.inputs["Metallic"].default_value = .6; finish("infernix_core", OUT, glow=(.55, 1, .08))
whole = join([body, mount, lit]); whole.name = whole.data.name = "infernix_lod0"; far = far_copy(whole, "infernix_lod1", .32)
rig.build("Infernix", out, [whole, far]); bpy.ops.wm.save_as_mainfile(filepath=f"{OUT}/infernix.blend"); export(f"{OUT}/infernix.glb"); print("DONE", len(rig.order), "bones")
