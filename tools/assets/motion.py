"""Hand-made animation for two-legged bodies, shared by arcmantle.py and testudon.py. Poses are those of creature_lib.Rig."""
import math
from mathutils import Vector, Quaternion
FPS = 24

class Motion:
    def __init__(self, rig, tip="ArmDigit21"):
        self.rig, self.tip = rig, tip; self.rest = {n: Quaternion() for n in rig.order}; self.rest["at"] = Vector()
    def start(self, at=(0, 0, 0)): p = {n: Quaternion() for n in self.rig.order}; p["at"] = Vector(at); return p
    def plant(self, p, s, y, lift=0., pitch=0., wide=0., out=.3):
        """Puts a foot `y` metres behind the middle and `lift` above the ground, bending the knee forward. `pitch` lifts the heel."""
        r, P = self.rig, self.rig.P; k = 1 if s == "L" else -1; foot = Vector((P[s + "LegAnkle"].x + k * wide, y, P[s + "LegAnkle"].z + lift)); hip = r.places(p)[s + "Leg1"]; a, b = (P[s + "Leg2"] - P[s + "Leg1"]).length, (P[s + "LegAnkle"] - P[s + "Leg2"]).length
        d = foot - hip; L = min(max(d.length, abs(a - b) + .01), (a + b) * .998); u = d.normalized(); along = (a * a - b * b + L * L) / (2 * L); off = math.sqrt(max(0, a * a - along * along)); pole = Vector((k * out, -1, .1)); pole = (pole - u * pole.dot(u)).normalized(); knee = hip + u * along + pole * off
        r.aim(p, s + "Leg1", s + "Leg2", knee - hip); r.aim(p, s + "Leg2", s + "LegAnkle", hip + u * L - knee); n = s + "LegAnkle"; up = r.deltas(p)[s + "Leg2"]; p[n] = r.R[n].inverted() @ (up.inverted() @ Quaternion((1, 0, 0), pitch)) @ r.R[n]
    def arm(self, p, s, upper, fore, hand=None):
        """Directions of upper arm, forearm and hand, given for the left side: x outward, y back, z up."""
        r = self.rig; k = 1 if s.endswith("L") else -1; r.aim(p, s + "Arm1", s + "Arm21", (k * upper[0], upper[1], upper[2])); r.aim(p, s + "Arm21", s + "ArmPalm", (k * fore[0], fore[1], fore[2])); h = hand or fore
        if s + self.tip in r.P: r.aim(p, s + "ArmPalm", s + self.tip, (k * h[0], h[1], h[2]))
    def keyed(self, seq):
        """Eases from pose to pose: [(seconds, pose), ...]."""
        r = []
        for f in range(round(seq[-1][0] * FPS) + 1):
            t = f / FPS; i = max(j for j in range(len(seq)) if seq[j][0] <= t + 1e-6); q = seq[min(len(seq) - 1, i + 1)]; k = 0 if q[0] == seq[i][0] else min(1, (t - seq[i][0]) / (q[0] - seq[i][0])); r.append(self.rig.blend(seq[i][1], q[1], k * k * (3 - 2 * k)))
        return r
    def step(self, p, phase, reach, share, height, heel=.7, wide=0.):
        """Both feet at one moment of a gait. `share` is the part of the cycle a foot spends on the ground."""
        for s, a in (("L", phase), ("R", phase + math.pi)):
            a = a % math.tau / math.tau
            if a < share: t = a / share; self.plant(p, s, -reach + 2 * reach * t, 0, heel * .8 * max(0, t - .6) / .4, wide)
            else: t = (a - share) / (1 - share); e = t * t * (3 - 2 * t); self.plant(p, s, reach - 2 * reach * e, height * math.sin(math.pi * t), heel * math.cos(math.pi * t * .9) * (1 if t < .55 else .5), wide)
