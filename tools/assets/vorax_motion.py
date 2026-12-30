"""Every clip of Vorax. Run by vorax.py, which provides the rig. He stalks low with four hands ready, and the pairs never move as one."""
mo = Motion(rig); out = {}; RY = P["LLegAnkle"].y; ALL = ("L", "R", "xL", "xR")
def curl(p, s, k):
    """Closes the fingers of one hand; 0 is the open claw he was modelled with."""
    d = (P[s + "ArmPalm"] - P[s + "ArmDigit21"]).normalized(); side = 1 if s.endswith("L") else -1; p[s + "ArmDigit21"] = rig.R[s + "ArmDigit21"].inverted() @ Quaternion((0, 1, 0), side * k) @ rig.R[s + "ArmDigit21"]
def body_(lean=0., twist=0., drop=0., roll=0., ahead=0., look=0., jaw=0., nod=0.):
    p = mo.start((0, -ahead, -drop)); rig.turn(p, "Hips", x=lean * .3, z=twist * .3, y=roll)
    for n, k in (("Spine1", .2), ("Spine2", .25), ("Spine3", .25)): rig.turn(p, n, x=lean * k, z=twist * k * .95, y=-roll * .3)
    rig.turn(p, "Neck1", x=-lean * .45 + nod * .4, z=-twist * .5 + look * .4); rig.turn(p, "Neck2", x=-lean * .3 + nod * .3, z=-twist * .3 + look * .3); rig.turn(p, "Head", x=-lean * .2 + nod * .3, z=-twist * .1 + look * .3)
    if jaw: rig.turn(p, "Jaw", x=jaw)
    return p
def arms(p, **a):
    for s, v in a.items(): mo.arm(p, s, *v[:2], v[2] if len(v) > 2 and v[2] else None); curl(p, s, v[3] if len(v) > 3 else .12)
    return p
def feet(p, l=-.10, r=.12, wide=.05): mo.plant(p, "L", RY + l, 0, 0, wide); mo.plant(p, "R", RY + r, 0, 0, wide); return p
UP, FO = (.80, -.10, -.60), (.22, -.72, -.62); LU, LF = (.62, .22, -.76), (.12, -.62, -.76)
LOOP = 96
def idle(i):
    a = i / LOOP * math.tau; w = math.sin(a); u = math.sin(a - .7); p = body_(.12 + .025 * w, .035 * math.sin(a), .07 + .012 * w, .012 * math.sin(a), 0, .10 * math.sin(a + .6), .05 + .04 * w)
    arms(p, L=((.80, -.12, -.58 + .03 * w), (.24, -.74, -.58 + .06 * u)), R=((.80, -.06, -.60 + .03 * w), (.20, -.70, -.64 - .05 * u)), xL=((.62, .22, -.74 - .02 * w), (.14, -.60 - .05 * u, -.74)), xR=((.62, .26, -.74 - .02 * w), (.10, -.66 + .05 * u, -.72))); return feet(p)
out["idle"] = [idle(i) for i in range(LOOP + 1)]; base = out["idle"][0]
def walk(a):
    s_, c_ = math.sin(a), math.cos(a); p = body_(.17, .16 * s_, .09 - .02 * math.cos(2 * a), .045 * s_, .02, -.05 * s_, .05)
    for s, k, u, f, sw in (("L", 1, UP, FO, .34), ("R", -1, UP, FO, .34), ("xL", -1, LU, LF, .26), ("xR", 1, LU, LF, .26)): w = sw * c_ * k; arms(p, **{s: ((u[0], u[1] + w, u[2]), (f[0], f[1] + w * .7, f[2]))})
    mo.step(p, a, .32, .61, .13, .5, .02); return p
def run(a):
    s_, c_ = math.sin(a), math.cos(a); p = body_(.48, .22 * s_, .13 - .05 * math.cos(2 * a - .6), .05 * s_, .06, -.06 * s_, .14)
    for s, k, u, f, sw in (("L", 1, (.72, .05, -.55), (.05, -.80, -.40), .62), ("R", -1, (.72, .05, -.55), (.05, -.80, -.40), .62), ("xL", -1, (.66, .40, -.60), (.10, -.55, -.75), .48), ("xR", 1, (.66, .40, -.60), (.10, -.55, -.75), .48)): w = sw * c_ * k; arms(p, **{s: ((u[0], u[1] + w, u[2]), (f[0], f[1] + w * .4, f[2] + abs(w) * .3), None, .5)})
    mo.step(p, a, .46, .40, .26, .8, .0); return p
out["walk"] = [walk(i / 30 * math.tau) for i in range(31)]; out["run"] = [run(i / 18 * math.tau) for i in range(19)]
def air(a): w = .06 * math.sin(a); p = body_(.22, 0, 0, 0, 0, 0, .2); arms(p, L=((.92, .15, .30 + w), (.45, -.70, .45)), R=((.92, .15, .30 + w), (.45, -.70, .45)), xL=((.86, .30, -.30 - w), (.45, -.70, -.45)), xR=((.86, .30, -.30 - w), (.45, -.70, -.45))); mo.plant(p, "L", RY - .14, .16, .35); mo.plant(p, "R", RY + .16, .10, .6); return p
out["air"] = [air(i / 12 * math.tau) for i in range(13)]
def rake(s):
    """One claw of the four: drawn back past the ribs, then torn across from its own side to the other."""
    k = 1 if s.endswith("L") else -1; low = s[0] == "x"; o = ("x" if low else "") + ("R" if k > 0 else "L"); rest_ = {"L": (UP, FO), "R": (UP, FO), "xL": (LU, LF), "xR": (LU, LF)}
    def pose(twist, lean, ahead, mine, l, r, nod=0.): q = {n: v for n, v in rest_.items()}; q[s] = mine; q[o] = ((.75, .45, -.40), (.25, -.60, -.55)); p = body_(lean, twist, .10, 0, ahead, 0, .30, nod); return feet(arms(p, **q), l, r)
    a = pose(k * .60, .02, -.04, ((.72, .62, .30 if not low else -.40), (.45, .10, .90 if not low else -.25), None, .0), -.06, .14); b = pose(-k * .25, .34, .14, ((.42, -.90, .05 if not low else -.35), (.20, -1, .10 if not low else .10), None, .25), -.24 if k < 0 else -.18, .20); c = pose(-k * .62, .40, .16, ((-.15, -.90, -.35 if not low else -.05), (-.75, -.62, -.45 if not low else .35), None, .55), -.22, .20); return mo.keyed([(0, base), (.12, a), (.20, b), (.28, c), (.36, c), (.66, base)])
for s, n in zip(ALL, ("ul", "ur", "ll", "lr")): out["rake_" + n] = rake(s)
high_ = body_(-.30, 0, .0, 0, -.06, 0, .55, -.2); arms(high_, L=((.42, -.10, .92), (.05, .15, 1), None, 1.1), R=((.42, -.10, .92), (.05, .15, 1), None, 1.1), xL=((.85, .10, .30), (.35, -.10, .95), None, 1.1), xR=((.85, .10, .30), (.35, -.10, .95), None, 1.1)); feet(high_, -.10, .12, .08)
low_ = body_(.98, 0, .36, 0, .10, 0, .40, -.35); arms(low_, L=((.50, -.62, -.62), (.10, -.45, -.90), None, 1.3), R=((.50, -.62, -.62), (.10, -.45, -.90), None, 1.3), xL=((.72, -.25, -.66), (.20, -.35, -.92), None, 1.3), xR=((.72, -.25, -.66), (.20, -.35, -.92), None, 1.3)); feet(low_, -.18, .16, .16)
out["slam"] = mo.keyed([(0, base), (.34, high_), (.50, low_), (.72, low_), (1.15, base)])
# Grab and throw: the upper right hand closes on someone, lifts them overhead, and hurls them
snatch = body_(.40, .40, .12, 0, .18, 0, .25); arms(snatch, R=((.10, -1, .02), (-.05, -1, .10), None, .1), L=((.80, .40, -.40), (.30, -.60, -.50)), xR=(LU, LF), xL=((.7, .3, -.6), (.2, -.6, -.6))); feet(snatch, -.22, .20)
hoist = body_(-.10, .22, .04, 0, -.02, -.2, .30, -.1); arms(hoist, R=((.35, -.75, .62), (.05, -.62, .80), None, 1.0), L=((.80, .30, -.35), (.45, -.65, -.10)), xR=((.72, .1, -.55), (.3, -.7, .2)), xL=((.7, .3, -.6), (.3, -.6, -.4))); feet(hoist, -.14, .16)
cock = body_(-.20, -.55, .06, 0, -.08, .3, .45, -.1); arms(cock, R=((.62, .55, .72), (.25, .10, 1), None, 1.0), L=((.65, -.70, -.10), (.2, -.95, .15)), xR=((.75, .4, -.4), (.3, -.5, .3)), xL=((.6, -.5, -.6), (.1, -.8, -.3))); feet(cock, -.18, .20)
hurl = body_(.55, .50, .14, 0, .20, -.1, .50); arms(hurl, R=((.25, -1, -.10), (-.15, -1, -.25), None, .0), L=((.75, .60, -.30), (.35, -.40, -.60)), xR=((.6, -.5, -.6), (.1, -.8, -.4)), xL=((.7, .5, -.5), (.3, -.4, -.7))); feet(hurl, -.26, .22)
out["grab"] = mo.keyed([(0, base), (.20, snatch), (.28, snatch), (.55, hoist), (1.0, hoist)])
out["throw"] = mo.keyed([(0, hoist), (.22, cock), (.38, hurl), (.50, hurl), (.95, base)])
gather = body_(.75, 0, .26, 0, .02, 0, .0, .2); arms(gather, **{s: ((.55, -.55, -.55), (-.70, -.60, .10), None, 1.2) for s in ALL}); feet(gather, -.08, .10, .10)
flare = body_(-.42, 0, .05, 0, -.04, 0, .75, -.55); arms(flare, L=((.96, .10, .22), (.60, -.30, .85), None, .1), R=((.96, .10, .22), (.60, -.30, .85), None, .1), xL=((.88, .15, -.40), (.75, -.45, -.10), None, .1), xR=((.88, .15, -.40), (.75, -.45, -.10), None, .1)); feet(flare, -.12, .14, .14); shake = [rig.blend(flare, body_(-.38, k * .12, .06, 0, -.04, k * .3, .6, -.5), .0) for k in (1, -1)]
for q, k in zip(shake, (1, -1)): rig.turn(q, "Spine3", z=k * .07); rig.turn(q, "Head", z=k * .14)
out["roar"] = mo.keyed([(0, base), (.32, gather), (.56, flare), (.70, shake[0]), (.84, shake[1]), (.98, shake[0]), (1.12, flare), (1.6, base)])
flinch = body_(-.22, .30, .07, .03, -.08, .35, .35); arms(flinch, L=((.70, -.55, -.15), (-.10, -.75, .45), None, .5), R=((.85, .30, -.35), (.35, -.55, -.45)), xL=((.65, -.3, -.6), (.0, -.8, .1)), xR=((.75, .35, -.45), (.3, -.5, -.6))); feet(flinch, -.06, .18); out["hurt"] = mo.keyed([(0, base), (.09, flinch), (.22, flinch), (.65, base)])
# He folds to his knees, catches himself on the lower hands, and then those give way too
stagger = body_(-.25, .15, .06, .05, -.10, .2, .5, -.3); arms(stagger, L=((.85, .2, .1), (.5, -.4, .5)), R=((.8, .3, -.2), (.5, -.4, .3)), xL=((.8, .2, -.4), (.4, -.5, -.5)), xR=((.8, .2, -.4), (.4, -.5, -.5))); feet(stagger, -.08, .18, .08)
knees = body_(.62, .08, .52, .02, .06, .1, .3, .3); arms(knees, L=((.6, -.4, -.7), (.2, -.6, -.75)), R=((.7, -.2, -.7), (.2, -.5, -.85)), xL=((.65, -.35, -.68), (.15, -.35, -.92)), xR=((.65, -.35, -.68), (.15, -.35, -.92)))
prone = body_(1.35, .10, .94, .06, .34, .5, .25, .35); arms(prone, L=((.80, -.60, -.05), (.25, -.96, -.06), None, .2), R=((.95, .10, -.05), (.70, -.70, -.06), None, .2), xL=((.92, .30, -.05), (.85, .50, -.06), None, .2), xR=((.85, -.40, -.05), (.75, -.62, -.06), None, .2))
for p, back_ in ((knees, .42), (prone, .62)):
    for s, k in (("L", 1), ("R", -1)): mo.plant(p, s, RY + back_ + .05 * k, .02, .9, .10, .5)
out["death"] = mo.keyed([(0, base), (.22, stagger), (.40, stagger), (.72, knees), (.88, knees), (1.18, prone), (1.26, rig.blend(prone, knees, .05)), (1.36, prone), (1.6, prone)])
RADIUS = {"Hips": .17, "Spine2": .18, "Spine3": .20, "Head": .10, "LArmPalm": .05, "RArmPalm": .05, "xLArmPalm": .05, "xRArmPalm": .05, "LArm21": .06, "RArm21": .06, "xLArm21": .06, "xRArm21": .06, "LLeg2": .08, "RLeg2": .08}
for q in out["death"][16:]: w = rig.places(q); q["at"].z += max(0, max(r - w[n].z for n, r in RADIUS.items()))
print("CLIPS", {c_: len(v) for c_, v in out.items()})
def stride(c): y = [rig.places(p)["LLegAnkle"].y for p in out[c]]; return round(max(y) - min(y), 2)
print("STRIDE", stride("walk"), stride("run")); print("REACH", {c: [tuple(round(x, 2) for x in rig.places(p)[n]) for p in out[c]][::3] for c, n in (("rake_ul", "LArmDigit21"), ("grab", "RArmDigit21"), ("throw", "RArmDigit21"))})
