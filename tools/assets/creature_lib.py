"""Shared by the alien builders that start from a rigged model (infernix.py and later ones). Metres, z up, face towards -y."""
import bpy, bmesh, math
import numpy as np
from mathutils import Vector, Matrix, Quaternion

def mat(n): return bpy.data.materials.get(n) or bpy.data.materials.new(n)
def join(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    return bpy.context.view_layer.objects.active

class Rig:
    """The part of a source skeleton that is kept, under tidy names. A pose is {bone: rotation from rest in the bone's own space} plus "at" for the hips."""
    def __init__(self, old, names, scale, shift=(0, 0, 0)):
        self.place = Matrix.Translation(shift) @ Matrix.Scale(scale, 4); self.old, self.back, self.scale = old, {v: k for k, v in names.items()}, scale; self.names = names
        old.data.pose_position = "REST"; bpy.context.view_layer.update(); self.rest, self.parent = {}, {}
        for b in old.data.bones:
            if b.name in names:
                m = old.matrix_world @ b.matrix_local; self.rest[names[b.name]] = Matrix.Translation(self.place @ m.translation) @ m.to_quaternion().to_matrix().to_4x4()
                self.parent[names[b.name]] = self.kept(b.parent.name) if b.parent and self.has(b.parent.name) else None
        self.order = []
        def visit(n):
            if n in self.order: return
            if self.parent[n]: visit(self.parent[n])
            self.order.append(n)
        for n in self.rest: visit(n)
        self.P = {k: m.translation.copy() for k, m in self.rest.items()}; self.R = {k: m.to_quaternion() for k, m in self.rest.items()}
    def has(self, n):
        b = self.old.data.bones[n]
        while b:
            if b.name in self.names: return True
            b = b.parent
        return False
    def kept(self, n):
        b = self.old.data.bones[n]
        while b and b.name not in self.names: b = b.parent
        return self.names[b.name] if b else self.order[0] if getattr(self, "order", None) else "Hips"
    def mesh(self, o):
        """A copy of a skinned mesh in world space, its weights folded onto the bones that are kept."""
        m = o.data.copy(); m.transform(self.place @ o.matrix_world); n = bpy.data.objects.new("part", m); bpy.context.scene.collection.objects.link(n); g = {x.index: self.kept(x.name) for x in o.vertex_groups}
        for x in sorted(set(g.values())): n.vertex_groups.new(name=x)
        for v in o.data.vertices:
            by = {}
            for w in v.groups: by[g[w.group]] = by.get(g[w.group], 0) + w.weight
            s = sum(by.values()) or 1
            for x, w in by.items():
                if w / s > .01: n.vertex_groups[x].add([v.index], w / s, "REPLACE")
        n.data.materials.clear(); return n
    def record(self, clip, drift=1.):
        """Every frame of a source clip. `drift` is how much of the sideways travel of the hips to keep."""
        self.old.data.pose_position = "POSE"; a = bpy.data.actions[clip]; self.old.animation_data_create(); self.old.animation_data.action = a
        for s in a.slots:
            if len(a.slots) == 1 or s.identifier[2:] == self.old.name: self.old.animation_data.action_slot = s
        out, start = [], None
        for f in range(math.ceil(a.frame_range[0]), math.floor(a.frame_range[1]) + 1):
            bpy.context.scene.frame_set(f); w = {n: self.old.matrix_world @ self.old.pose.bones[o].matrix for n, o in self.back.items()}; d = {n: m.to_quaternion() @ self.R[n].inverted() for n, m in w.items()}
            p = self.from_deltas(d); at = self.place @ w["Hips"].translation; start = start or at.copy(); p["at"] = Vector(((at.x - start.x) * drift, (at.y - start.y) * drift, at.z - self.P["Hips"].z)); out.append(p)
        return out
    def from_deltas(self, d): return {n: self.R[n].inverted() @ ((d[self.parent[n]] if self.parent[n] else Quaternion()).inverted() @ d[n]) @ self.R[n] for n in self.order}
    def deltas(self, p):
        d = {}
        for n in self.order: d[n] = (d[self.parent[n]] if self.parent[n] else Quaternion()) @ (self.R[n] @ p.get(n, Quaternion()) @ self.R[n].inverted())
        return d
    def places(self, p):
        d, at = self.deltas(p), {}
        for b in self.order: u = self.parent[b]; at[b] = at[u] + d[u] @ (self.P[b] - self.P[u]) if u else self.P[b] + p.get("at", Vector())
        return at
    def aim(self, p, n, tip, to, base=None):
        """Points bone `n`, as measured to bone `tip`, along `to`, given in the space of the posed bone `base` or of the world."""
        d = self.deltas(p); want = (d[base] if base else Quaternion()) @ (self.P[tip] - self.P[n]).normalized().rotation_difference(Vector(to).normalized()); up = d[self.parent[n]]; p[n] = self.R[n].inverted() @ (up.inverted() @ want) @ self.R[n]
    def turn(self, p, n, x=0., y=0., z=0.):
        """Turns a posed bone about the world's axes."""
        r = Quaternion((0, 0, 1), z) @ Quaternion((1, 0, 0), x) @ Quaternion((0, 1, 0), y); d = self.deltas(p)[n]; p[n] = p.get(n, Quaternion()) @ (self.R[n].inverted() @ (d.inverted() @ r @ d) @ self.R[n])
    def low(self, p):
        """How far the lower foot is above the ground."""
        at = self.places(p); return min(at[n].z - self.P[n].z for n in ("LLegAnkle", "RLegAnkle"))
    def adopt(self, src, p):
        """A pose of another rig, carried over by where its limbs point, so that the two may rest differently and be built differently."""
        ds, d, size = src.deltas(p), {}, self.P["Hips"].z / src.P["Hips"].z; tip = {"Arm1": "Arm21", "Arm21": "ArmPalm", "Leg1": "Leg2", "Leg2": "LegAnkle"}
        def rest_to_rest(n):
            t = n[0] + tip[n[1:]]; return (self.P[t] - self.P[n]).normalized().rotation_difference((src.P[t] - src.P[n]).normalized())
        for n in self.order:
            if n not in ds: d[n] = d[self.parent[n]]; continue
            d[n] = ds[n] @ (rest_to_rest(n) if n[1:] in tip else rest_to_rest(n[0] + "Arm21") if n[1:] == "ArmPalm" else Quaternion())
        q = self.from_deltas(d); q["at"] = p.get("at", Vector()) * size; q["at"].z += src.low(p) * size - self.low(q); return q
    def blend(self, a, b, t):
        r = {n: a.get(n, Quaternion()).slerp(b.get(n, Quaternion()), t) for n in self.order}; r["at"] = a.get("at", Vector()).lerp(b.get("at", Vector()), t); return r
    def eased(self, r, base, first=4, last=6):
        for i in range(first): r[i] = self.blend(base, r[i], i / first)
        for i in range(last): r[-1 - i] = self.blend(base, r[-1 - i], i / last)
        return r
    def build(self, name, clips, meshes):
        """The finished armature with one action per clip, and the meshes bound to it."""
        arm = bpy.data.objects.new(name, bpy.data.armatures.new(name)); bpy.context.scene.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm; bpy.ops.object.select_all(action="DESELECT"); arm.select_set(True); bpy.ops.object.mode_set(mode="EDIT")
        for n in self.order:
            e = arm.data.edit_bones.new(n); e.length = .04; e.matrix = self.rest[n]; e.length = .04
            if self.parent[n]: e.parent = arm.data.edit_bones[self.parent[n]]
        bpy.ops.object.mode_set(mode="OBJECT"); arm.animation_data_create(); bpy.context.scene.render.fps = 24
        for a in list(bpy.data.actions): bpy.data.actions.remove(a)
        for clip, frames in clips.items():
            a = bpy.data.actions.new(clip); a.use_fake_user = True; arm.animation_data.action = a; prev = {}
            for i, p in enumerate(frames):
                for n in self.order:
                    q = p.get(n, Quaternion()).copy(); b = arm.pose.bones[n]; b.rotation_mode = "QUATERNION"
                    if n in prev and prev[n].dot(q) < 0: q.negate()
                    prev[n] = q; b.rotation_quaternion = q; b.keyframe_insert("rotation_quaternion", frame=i)
                b = arm.pose.bones["Hips"]; b.location = self.R["Hips"].inverted() @ p.get("at", Vector()); b.keyframe_insert("location", frame=i)
        arm.animation_data.action = bpy.data.actions["idle"]
        if arm.animation_data.action.slots: arm.animation_data.action_slot = arm.animation_data.action.slots[0]
        for o in meshes:
            o.parent = arm; m = o.modifiers.new("a", "ARMATURE"); m.object = arm; bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
            print("MESH", o.name, sum(len(q.vertices) - 2 for q in o.data.polygons), "top", round(max(v.co.z for v in o.data.vertices), 2))
        for o in list(bpy.context.scene.objects):
            if o is not arm and o not in meshes: bpy.data.objects.remove(o)
        return arm

def solid(verts, faces, group, material):
    """A small rigid part that follows one bone."""
    m = bpy.data.meshes.new("s"); m.from_pydata([tuple(v) for v in verts], [], faces); m.uv_layers.new(name="UVMap"); m.materials.append(mat(material)); o = bpy.data.objects.new("s", m); bpy.context.scene.collection.objects.link(o); o.vertex_groups.new(name=group).add(range(len(verts)), 1, "REPLACE")
    bm = bmesh.new(); bm.from_mesh(m); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(m); bm.free(); return o
def lathe(base, axis, profile, bone, material, sides=12):
    """A round part turned about `axis`. `profile` lists (height, radius); its UVs run once round and once up."""
    axis = axis.normalized(); u = axis.orthogonal().normalized(); w = axis.cross(u); v = [base + axis * h + (u * math.cos(a) + w * math.sin(a)) * r for h, r in profile for a in (j / sides * math.tau for j in range(sides))]; n = len(profile)
    f = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(n - 1) for j in range(sides)] + [tuple(range((n - 1) * sides, n * sides)), tuple(range(sides - 1, -1, -1))]; o = solid(v, f, bone, material)
    for q in o.data.polygons:
        q.use_smooth = len(q.vertices) == 4
        for l in q.loop_indices: i = o.data.loops[l].vertex_index; o.data.uv_layers[0].data[l].uv = ((i % sides) / sides * .98 + .01, .01 + .98 * (i // sides) / (n - 1))
    return o
def hexagon(at, r, y0, y1, r1, group, material):
    ring = lambda rr, y: [at + Vector((math.sin(k / 6 * math.tau) * rr, y, math.cos(k / 6 * math.tau) * rr * 1.08)) for k in range(6)]
    return solid(ring(r, y0) + ring(r1, y1), [(k, (k + 1) % 6, 6 + (k + 1) % 6, 6 + k) for k in range(6)] + [tuple(range(6, 12)), tuple(range(5, -1, -1))], group, material)

# --- Painting. Positions and shading are baked per texel, then colours are worked out with numpy.
def ready_to_bake(reach):
    s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.samples = 24; s.world = s.world or bpy.data.worlds.new("w"); s.world.light_settings.distance = reach
    for kind in ("OPTIX", "CUDA"):
        try:
            pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = kind; pr.get_devices()
            if any(d.type == kind for d in pr.devices):
                for d in pr.devices: d.use = d.type == kind
                s.cycles.device = "GPU"; return
        except TypeError: pass
def bake(objs, size, kind):
    img = bpy.data.images.new("bake", size, size, float_buffer=True); img.colorspace_settings.name = "Non-Color"; bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True); t = o.data.materials[0]; t.use_nodes = True; t = t.node_tree; t.nodes.clear(); out = t.nodes.new("ShaderNodeOutputMaterial")
        if kind == "POS":
            e, g, a = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeVectorMath"); a.inputs[1].default_value = (2, 2, 2); t.links.new(g.outputs["Position"], a.inputs[0]); t.links.new(a.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], out.inputs[0])
        n = t.nodes.new("ShaderNodeTexImage"); n.image = img; t.nodes.active = n
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.bake(type="EMIT" if kind == "POS" else "AO", margin=8, use_clear=True); a = np.array(img.pixels[:], np.float32).reshape(size, size, 4)[:, :, :3]; return a - 2 if kind == "POS" else a[:, :, 0]
LAT = np.random.default_rng(4).random((64, 64, 64)).astype(np.float32)
def vn(p):
    i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1): r = r + LAT[(i[..., 0] + dx) % 64, (i[..., 1] + dy) % 64, (i[..., 2] + dz) % 64] * np.where(dx, f[..., 0], 1 - f[..., 0]) * np.where(dy, f[..., 1], 1 - f[..., 1]) * np.where(dz, f[..., 2], 1 - f[..., 2])
    return r
def fbm(p): return vn(p) * .55 + vn(p * 2.1 + 7) * .3 + vn(p * 4.3 + 3) * .15
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def blur(a, s):
    f = [np.fft.fftfreq(n) for n in a.shape]; return np.real(np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * s) ** 2 * (f[0][:, None] ** 2 + f[1][None] ** 2)))).astype(np.float32)
def pixels(image, size): image.scale(size, size); return np.array(image.pixels[:], np.float32).reshape(size, size, 4)[:, :, :3]
def srgb(a): return np.where(a < .0031308, a * 12.92, 1.055 * np.clip(a, 1e-6, None) ** (1 / 2.4) - .055)
def save(a, file):
    h, w = a.shape[:2]; i = bpy.data.images.new("out", w, h); q = np.ones((h, w, 4), np.float32); q[:, :, :3] = np.clip(a, 0, 1); i.pixels[:] = q.ravel(); i.filepath_raw = file; i.file_format = "PNG"; i.save()
def finish(name, folder, c=None, r=None, n=None, e=None, glow=None):
    k = mat(name); k.use_nodes = True; t = k.node_tree; t.nodes.clear(); o = t.nodes.new("ShaderNodeOutputMaterial"); s = t.nodes.new("ShaderNodeBsdfPrincipled"); t.links.new(s.outputs[0], o.inputs[0])
    def img(f, space): i = bpy.data.images.load(f"{folder}/{f}.png"); i.colorspace_settings.name = space; x = t.nodes.new("ShaderNodeTexImage"); x.image = i; return x.outputs[0]
    if glow: s.inputs["Base Color"].default_value = s.inputs["Emission Color"].default_value = (*glow, 1); s.inputs["Emission Strength"].default_value = 3; return
    t.links.new(img(c, "sRGB"), s.inputs["Base Color"]); sep = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(img(r, "Non-Color"), sep.inputs[0]); t.links.new(sep.outputs[1], s.inputs["Roughness"]); t.links.new(sep.outputs[2], s.inputs["Metallic"])
    if n: m = t.nodes.new("ShaderNodeNormalMap"); t.links.new(img(n, "Non-Color"), m.inputs["Color"]); t.links.new(m.outputs[0], s.inputs["Normal"])
    if e: t.links.new(img(e, "sRGB"), s.inputs["Emission Color"]); s.inputs["Emission Strength"].default_value = 1
def far_copy(o, name, ratio):
    f = o.copy(); f.data = o.data.copy(); bpy.context.scene.collection.objects.link(f); f.name = f.data.name = name; m = f.modifiers.new("d", "DECIMATE"); m.ratio = ratio; bpy.context.view_layer.objects.active = f; bpy.ops.object.select_all(action="DESELECT"); f.select_set(True); bpy.ops.object.modifier_apply(modifier="d"); return f
def export(file): bpy.ops.export_scene.gltf(filepath=file, export_format="GLB", export_animation_mode="ACTIONS", export_force_sampling=False, export_optimize_animation_size=True, export_image_format="AUTO", export_vertex_color="NONE")

def voronoi(p, seed=1):
    """Distance to the nearest edge between cells, and a random value per cell."""
    rnd = np.random.default_rng(seed).random((32, 32, 32, 4)).astype(np.float32); c = np.floor(p).astype(int); a = np.full(p.shape[:-1], 9., np.float32); b = a.copy(); v = np.zeros_like(a)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for k in (-1, 0, 1):
                o = c + np.array([i, j, k]); q = rnd[o[..., 0] % 32, o[..., 1] % 32, o[..., 2] % 32]; l = np.linalg.norm(o + q[..., :3] - p, axis=-1); near = l < a; b = np.where(near, a, np.minimum(b, l)); v = np.where(near, q[..., 3], v); a = np.where(near, l, a)
    return b - a, v
def bumps(height, strength):
    """A normal map from a height map in the same UV space."""
    gx, gy = np.gradient(height, axis=1) * strength, np.gradient(height, axis=0) * strength; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5
