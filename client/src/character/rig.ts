import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { assets, type BodyName } from "../assets";
import { FOREGRIP, MAGAZINE } from "./weapon";
import type { Pose, Species } from "./species";

/** Ground covered by one full cycle of each recorded clip, in metres, at human size. */
const STRIDE = { walk: 1.467, run: 2.315, sprint: 3.441 };
const GAITS = ["walk", "run", "sprint"] as const;
/** Speeds at which each gait takes over completely. */
const GAIT_SPEED = { walk: 1.6, run: 4.2, sprint: 6.3 };
const HUMAN_HIP = 0.895;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

export interface MotionInput {
  /** Velocity in body space: x towards the left hand, z forward. */
  vx: number; vz: number;
  height: number;
  crouch: boolean;
  /** Radians, positive looks down. */
  pitch: number;
  aiming: boolean;
  /** Seconds since the last shot and last wound. */
  sinceShot: number; sinceHurt: number;
  /** 0 to 1 while reloading, otherwise negative. */
  reload: number;
  /** Seconds since dying, or negative while alive. */
  dead: number;
  /** A full-body pose that takes the hands off the weapon, and how strongly it applies. */
  pose?: Pose; poseWeight: number;
  dashing: boolean;
  /** For bodies with their own clips: what they are doing, how far into it they are in seconds, and how strongly. */
  act?: { clip: string; time: number; weight: number; /** Follows the player's aim up and down. */ aims?: boolean };
  /** Testudon: how far he is curled up, 0 to 1. */
  curl?: number;
  /** In first person: where the eyes are and which way they look, in the world, and how close a wall is in front of them. */
  eyes?: { position: THREE.Vector3; quaternion: THREE.Quaternion; room: number };
  /** Skips the fine work for bodies far from the camera. */
  detailed: boolean;
}

const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
const T = { a: v(), b: v(), c: v(), d: v(), e: v(), f: v(), g: v(), h: v(), q1: q(), q2: q(), q3: q(), m: new THREE.Matrix4() };
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), FORWARD = new THREE.Vector3(0, 0, 1);

/** Puts each clip in step, so that blending gaits never crosses the feet. */
const phases = new Map<string, number>();
function phaseOf(clip: THREE.AnimationClip, scene: THREE.Object3D): number {
  const known = phases.get(clip.name);
  if (known !== undefined) return known;
  const body = clone(scene), mixer = new THREE.AnimationMixer(body), action = mixer.clipAction(clip).play();
  const l = body.getObjectByName("Bip01_L_Foot")!, r = body.getObjectByName("Bip01_R_Foot")!;
  let best = -Infinity, at = 0;
  for (let i = 0; i < 40; i++) {
    action.time = (i / 40) * clip.duration;
    mixer.update(0);
    body.updateMatrixWorld(true);
    const gap = l.getWorldPosition(T.a).z - r.getWorldPosition(T.b).z;
    if (gap > best) { best = gap; at = i / 40; }
  }
  phases.set(clip.name, at);
  return at;
}

/** Turns a bone by a rotation given in world space. */
export function turnWorld(bone: THREE.Object3D, by: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(T.q3);
  const own = bone.quaternion.premultiply(T.q3).premultiply(by);
  own.premultiply(T.q3.invert());
  bone.updateWorldMatrix(false, true);
}

/** Bends a two-bone limb so its end reaches `target`, with the joint pushed towards `pole`. */
export function reach(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const a = T.a.setFromMatrixPosition(upper.matrixWorld), b = T.b.setFromMatrixPosition(lower.matrixWorld), c = T.c.setFromMatrixPosition(end.matrixWorld);
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const dir = T.d.copy(target).sub(a), dist = clamp(dir.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.998);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = T.e.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const joint = T.f.copy(a).addScaledVector(dir, along).addScaledVector(side, out), tip = T.g.copy(a).addScaledVector(dir, dist);
  turnWorld(upper, T.q1.setFromUnitVectors(T.h.copy(b).sub(a).normalize(), side.copy(joint).sub(a).normalize()));
  b.setFromMatrixPosition(lower.matrixWorld);
  c.setFromMatrixPosition(end.matrixWorld);
  turnWorld(lower, T.q1.setFromUnitVectors(T.h.copy(c).sub(b).normalize(), side.copy(tip).sub(b).normalize()));
}

/** One animated body, human or alien. All bodies share the recorded clips and this controller. */
export class Rig {
  readonly root = new THREE.Group();
  readonly meshes: THREE.SkinnedMesh[] = [];
  readonly hip: number;
  /** Weapon transform in the space of `root`. */
  readonly gun = { position: v(), quaternion: q() };
  magazineOut = false;
  /** Grows by one each time a foot lands. */
  steps = 0;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<string, { action: THREE.AnimationAction; offset: number; length: number }> = {};
  private readonly bones: Record<string, THREE.Object3D> = {};
  private readonly rest = new Map<THREE.Object3D, THREE.Quaternion>();
  /** The pose exactly as the clips left it, before this controller adjusts it. */
  private readonly recorded: { bone: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion }[] = [];
  private readonly scale: number;
  private cycle = 0;
  private speed = 0;
  private legTurn = 0;
  private backwards = false;
  private crouch = 0;
  private ready = 1;
  private air = 0;
  private dip = 0;
  private dipSpeed = 0;
  private wasUp = 0;
  private fallSpeed = 0;
  private lean = 0;
  private time = Math.random() * 10;

  constructor(readonly name: BodyName, private readonly species?: Species) {
    const source = assets().bodies[name]!, human = assets().bodies.soldier;
    const model = clone(source.scene);
    this.root.add(model);
    model.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.meshes.push(o as THREE.SkinnedMesh);
      if (o.name.startsWith("Bip01")) {
        this.bones[o.name.replace(/^Bip01_?/, "") || "Root"] = o;
        this.rest.set(o, o.quaternion.clone());
      }
    });
    this.recorded = Object.values(this.bones).map((bone) => ({ bone, position: bone.position.clone(), quaternion: bone.quaternion.clone() }));
    this.hip = this.bones.Root.position.y;
    this.scale = this.hip / HUMAN_HIP;
    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of human.animations) {
      // Longer or shorter legs need a matching hip height; rotations carry over unchanged.
      const own = clip.clone();
      for (const t of own.tracks) if (t.name.endsWith(".position")) t.values = t.values.map((x) => x * this.scale);
      const action = this.mixer.clipAction(own).play();
      action.setEffectiveWeight(0);
      this.actions[clip.name] = { action, length: clip.duration, offset: clip.name === "idle" ? 0 : phaseOf(clip, human.scene) };
    }
  }

  bone(name: string) { return this.bones[name]; }

  update(dt: number, m: MotionInput) {
    const b = this.bones, s = this.species;
    this.time += dt;
    this.gait(dt, m);
    const alive = m.dead < 0, drop = alive ? 0 : smoothstep(m.dead, 0, 0.55);

    // Landing pushes the body down on a spring.
    if (this.wasUp > 0.05 && m.height <= 0.02) this.dipSpeed -= Math.min(5, this.fallSpeed) * (0.35 + (s?.weight ?? 0.3) * 0.3);
    this.fallSpeed = dt > 0 ? Math.max(0, (this.wasUp - m.height) / dt) : 0;
    this.wasUp = m.height;
    this.dipSpeed += (-this.dip * 190 - this.dipSpeed * 19) * dt;
    this.dip = clamp(this.dip + this.dipSpeed * dt, -0.32, 0.05);
    this.air = damp(this.air, m.height > 0.04 ? 1 : 0, 14, dt);
    this.crouch = damp(this.crouch, m.crouch && alive ? 1 : 0, 11, dt);
    const pose = m.pose, pw = pose ? m.poseWeight : 0;
    const move = clamp(this.speed / 2, 0, 1);

    const legL = T.a.clone(), legR = legL.clone(), hips = b.Root;
    // Whole-body turn towards the way the player is moving; the spine turns back below.
    hips.quaternion.premultiply(T.q1.setFromAxisAngle(UP, this.legTurn));
    this.root.updateWorldMatrix(true, false);
    hips.updateWorldMatrix(false, true);
    legL.setFromMatrixPosition(b.L_Foot.matrixWorld);
    legR.setFromMatrixPosition(b.R_Foot.matrixWorld);

    // Sink the hips and let the legs fold, keeping the recorded foot placement.
    const sink = (0.4 * this.crouch + (s?.sink ?? 0.015) + pw * (pose?.sink ?? 0) - this.dip + drop * 0.18) * this.scale;
    hips.position.y -= sink;
    hips.position.z -= this.crouch * 0.06;
    hips.updateWorldMatrix(false, true);
    if (m.detailed || this.crouch > 0.1) {
      this.root.getWorldQuaternion(T.q2);
      const facing = v().copy(FORWARD).applyAxisAngle(UP, this.legTurn).applyQuaternion(T.q2);
      const outward = v().copy(RIGHT).applyQuaternion(T.q2);
      for (const [side, foot, sign] of [["L", legL, 1], ["R", legR, -1]] as const) {
        const planted = b[`${side}_Foot`].getWorldQuaternion(q());
        // In the air the knees tuck, one more than the other.
        foot.y += this.air * (side === "L" ? 0.2 : 0.09) * this.scale;
        foot.addScaledVector(facing, this.air * (side === "L" ? 0.12 : -0.14) + this.crouch * (1 - move) * (side === "L" ? 0.16 : -0.14));
        foot.addScaledVector(outward, sign * (this.crouch * 0.05 + pw * 0.09 + (s?.weight ?? 0) * 0.04 * (1 - move)));
        reach(b[`${side}_Thigh`], b[`${side}_Calf`], b[`${side}_Foot`], foot, facing.clone().addScaledVector(outward, sign * (0.25 + this.crouch * 0.25)));
        b[`${side}_Foot`].getWorldQuaternion(T.q2);
        turnWorld(b[`${side}_Foot`], planted.multiply(T.q2.invert()));
        this.root.getWorldQuaternion(T.q2);
      }
    }

    // Upper body: undo the leg turn, blade the stance, then lean, aim and flinch.
    const armed = alive ? 1 - pw : 0, sway = s ? Math.sin(this.time * s.swayHz * Math.PI * 2) * s.sway : 0;
    this.lean = damp(this.lean, (m.dashing ? 0.55 : 0) + (this.speed > 5.4 ? 0.13 : 0), 12, dt);
    const flinch = Math.exp(-m.sinceHurt * 9) * (alive ? 1 : 0), kick = Math.exp(-m.sinceShot * 22);
    const lean = this.lean + this.crouch * 0.38 + (s?.lean ?? 0.05) + pw * (pose?.lean ?? 0) - flinch * 0.22 - kick * 0.035 + sway * 0.4 - this.dip * 0.9;
    const turn = -this.legTurn - armed * 0.42 * this.ready + pw * (pose?.twist ?? 0) + sway + flinch * 0.16;
    const pitch = m.pitch * armed * this.ready;
    this.bend(b.Spine, lean * 0.4, turn * 0.4);
    this.bend(b.Spine1, lean * 0.35 + pitch * 0.3, turn * 0.35);
    this.bend(b.Spine2, lean * 0.25 + pitch * 0.35, turn * 0.25);
    // The head keeps looking where the player looks.
    this.bend(b.Neck, -lean * 0.5 + pitch * 0.15, armed * 0.21 * this.ready);
    this.bend(b.Head, -lean * 0.45 + pitch * 0.2 + drop * 0.3, armed * 0.21 * this.ready);

    this.holdWeapon(dt, m, kick, armed);
    if (pose && pw > 0.001 && alive) {
      for (const [side, at, sign] of [["L", pose.left, 1], ["R", pose.right, -1]] as const) {
        const hand = b[`${side}_Hand`], from = v().setFromMatrixPosition(hand.matrixWorld);
        const to = this.root.localToWorld(v().set(at[0], at[1], at[2]).multiplyScalar(this.root.scale.x > 0 ? 1 : 1)).lerp(from, 1 - pw);
        reach(b[`${side}_UpperArm`], b[`${side}_Forearm`], hand, to, this.direction(sign * 0.8, -0.7, -0.5));
        this.curl(side, 0.55 * pw);
      }
    }
    if (!alive) {
      for (const side of ["L", "R"] as const) {
        const sign = side === "L" ? 1 : -1, hand = b[`${side}_Hand`];
        const to = this.root.localToWorld(v().set(sign * 0.68, 1.35 + (side === "L" ? 0.18 : -0.2), -0.1)).lerp(v().setFromMatrixPosition(hand.matrixWorld), 1 - drop);
        reach(b[`${side}_UpperArm`], b[`${side}_Forearm`], hand, to, this.direction(0, -1, 0.3));
      }
    }
  }

  /** Picks and blends clips so that the feet travel exactly as fast as the ground. */
  private gait(dt: number, m: MotionInput) {
    const speed = m.dead >= 0 ? 0 : Math.hypot(m.vx, m.vz);
    this.speed = damp(this.speed, speed, 14, dt);
    const on = this.speed;
    if (speed > 0.35) {
      let angle = Math.atan2(m.vx, m.vz);
      // Past sideways it is more natural to step backwards; the gap stops flicker at the limit.
      const limit = this.backwards ? 1.45 : 1.8;
      this.backwards = Math.abs(angle) > limit;
      if (this.backwards) angle -= Math.sign(angle) * Math.PI;
      this.legTurn = damp(this.legTurn, clamp(angle, -1.75, 1.75), 11, dt);
    } else this.legTurn = damp(this.legTurn, 0, 9, dt);

    const w = { idle: 0, walk: 0, run: 0, sprint: 0 };
    const local = on / Math.max(0.6, this.scale), top = this.crouch > 0.5 ? 1 : 0;
    if (local < GAIT_SPEED.walk || top) { w.walk = clamp(local / (top ? 1 : GAIT_SPEED.walk), 0, 1); w.idle = 1 - w.walk; }
    else if (local < GAIT_SPEED.run) { w.run = (local - GAIT_SPEED.walk) / (GAIT_SPEED.run - GAIT_SPEED.walk); w.walk = 1 - w.run; }
    else { w.sprint = clamp((local - GAIT_SPEED.run) / (GAIT_SPEED.sprint - GAIT_SPEED.run), 0, 1); w.run = 1 - w.sprint; }
    const moving = w.walk + w.run + w.sprint;
    const stride = moving > 0.001 ? (GAITS.reduce((sum, g) => sum + w[g] * STRIDE[g], 0) / moving) * this.scale : 1;
    const before = this.cycle;
    if (this.air < 0.5) this.cycle += ((on / stride) * dt) * (this.backwards ? -1 : 1);
    if (Math.floor(before * 2) !== Math.floor(this.cycle * 2) && on > 0.5) this.steps++;

    for (const [name, { action, offset, length }] of Object.entries(this.actions)) {
      action.setEffectiveWeight(w[name as keyof typeof w] ?? 0);
      const at = name === "idle" ? (this.time / length) % 1 : (((this.cycle + offset) % 1) + 1) % 1;
      action.time = at * length;
    }
    // The mixer skips bones whose recorded value did not change, so last frame's adjustments must be undone first.
    for (const r of this.recorded) { r.bone.position.copy(r.position); r.bone.quaternion.copy(r.quaternion); }
    this.mixer.update(0);
    for (const r of this.recorded) { r.position.copy(r.bone.position); r.quaternion.copy(r.bone.quaternion); }
  }

  /** Bends a bone forwards and sideways about the body's own axes. */
  private bend(bone: THREE.Object3D, forwards: number, left: number) {
    this.root.getWorldQuaternion(T.q1);
    T.q2.setFromEuler(EULER.set(forwards, left, 0, "YXZ"));
    turnWorld(bone, T.q2.premultiply(T.q1).multiply(T.q1.clone().invert()));
  }

  private direction(x: number, y: number, z: number) {
    return v().set(x, y, z).applyQuaternion(this.root.getWorldQuaternion(T.q2)).normalize();
  }

  private curl(side: "L" | "R", amount: number, trigger = amount) {
    for (let f = 0; f < 5; f++) for (const [j, k] of [["", 1], ["1", 1.15], ["2", 0.8]] as const) {
      const bone = this.bones[`${side}_Finger${f}${j}`];
      if (!bone) continue;
      const bendBy = f === 0 ? amount * 0.35 : (f === 1 ? trigger : amount) * k;
      bone.quaternion.copy(this.rest.get(bone)!).multiply(T.q1.setFromAxisAngle(FORWARD, bendBy));
    }
  }

  /** In first person the weapon is held to the picture rather than to the shoulder, and the arms follow it. */
  private holdBeforeEyes(dt: number, m: MotionInput, eyes: NonNullable<MotionInput["eyes"]>, kick: number, low: number, reload: number) {
    this.sight = damp(this.sight, m.aiming && m.reload < 0 ? 1 : 0, 15, dt);
    // It lags a little behind the look, which gives it weight.
    const turn = v().set(0, 0, -1).applyQuaternion(eyes.quaternion), yaw = Math.atan2(turn.x, turn.z), pitch = Math.asin(clamp(turn.y, -1, 1));
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    this.drag.x = clamp(damp(this.drag.x + wrap(yaw - this.looked.x), 0, 14, dt), -0.09, 0.09);
    this.drag.y = clamp(damp(this.drag.y + pitch - this.looked.y, 0, 14, dt), -0.07, 0.07);
    this.looked.set(yaw, pitch);
    const s = this.sight, hip = 1 - s, away = clamp(1 - (eyes.room - 0.35) / 0.65, 0, 1), rest = Math.max(hip * low * 0.55, away);
    const step = clamp(this.speed / 5, 0, 1) * (hip * 0.8 + 0.2) * (1 - this.air), a = this.cycle * Math.PI * 2;
    const at = v().set(
      lerp(0.105, 0, s) + Math.sin(a) * 0.011 * step - reload * 0.03 - rest * 0.03,
      lerp(-0.175, -SIGHT_LINE, s) - Math.abs(Math.cos(a)) * 0.012 * step + Math.sin(this.time * 1.7) * 0.0022 * (hip + 0.25) - reload * 0.045 - rest * 0.06 + this.dip * 0.12,
      lerp(-0.27, -0.3, s) + kick * lerp(0.035, 0.022, s) + away * 0.1,
    );
    const g = this.gun, inverse = this.root.getWorldQuaternion(q()).invert();
    g.position.copy(this.root.worldToLocal(at.applyQuaternion(eyes.quaternion).add(eyes.position)));
    // Weapon space looks along +z, the eyes along -z.
    const tilt = T.q1.setFromEuler(EULER.set(rest * 0.5 - reload * 0.35 - kick * 0.03 * hip + this.drag.y * 0.6, Math.PI + rest * 0.75 + reload * 0.3 - this.drag.x * 0.6, reload * 0.5 + Math.sin(a) * 0.012 * step, "YXZ"));
    g.quaternion.copy(inverse).multiply(eyes.quaternion).multiply(tilt);
  }
  /** 0 at the hip, 1 with the eye behind the sights. */
  private sight = 0;
  private readonly drag = new THREE.Vector2();
  private readonly looked = new THREE.Vector2();

  /** Shoulders the weapon along the aim, then brings both hands to it. */
  private holdWeapon(dt: number, m: MotionInput, kick: number, armed: number) {
    const b = this.bones, k = this.species?.gunScale ?? 1;
    // Lowered while running flat out or standing about; raised to aim and for a while after a shot.
    const raised = m.aiming || m.sinceShot < 1.6 ? 1 : this.speed > 5.4 || m.dashing ? 0 : 0.55;
    this.ready = damp(this.ready, raised, raised > this.ready ? 20 : 7, dt);
    const r = this.ready, low = 1 - r, reload = m.reload >= 0 ? Math.sin(clamp(m.reload, 0, 1) * Math.PI) ** 0.5 : 0;
    const bob = Math.sin(this.cycle * Math.PI * 4) * 0.012 * clamp(this.speed / 4, 0, 1), breath = Math.sin(this.time * 1.7) * 0.004;

    const shoulder = this.root.worldToLocal(v().setFromMatrixPosition(b.R_UpperArm.matrixWorld));
    const g = this.gun;
    g.quaternion.setFromEuler(EULER.set(m.pitch * lerp(0.3, 1, r) + low * 0.62 - reload * 0.28 - kick * 0.05, low * 0.75 + reload * 0.22, reload * 0.45 + low * 0.15, "YXZ"));
    g.position.set(shoulder.x + 0.075 * k + low * 0.05, shoulder.y - 0.075 - low * 0.17 - reload * 0.03 + bob + breath, shoulder.z + 0.3 * k - low * 0.04 - kick * 0.035);
    if (m.eyes) this.holdBeforeEyes(dt, m, m.eyes, kick, low, reload);
    if (armed < 0.02 || m.dead >= 0) return;

    const world = this.root.getWorldQuaternion(q()).multiply(g.quaternion);
    const at = (p: THREE.Vector3) => this.root.localToWorld(p.clone().multiplyScalar(k).applyQuaternion(g.quaternion).add(g.position));
    // Hands sit behind the point they grip: the wrist is one palm away.
    const grip = (side: "L" | "R", point: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, weight: number) => {
      const hand = b[`${side}_Hand`], x = fingers.clone().applyQuaternion(world).normalize();
      const y = palm.clone().applyQuaternion(world), z = x.clone().cross(y).normalize();
      y.copy(z).cross(x);
      const length = b[`${side}_Finger2`].position.length();
      const wrist = point.addScaledVector(x, -length * 0.78).addScaledVector(y, -length * 0.32);
      wrist.lerp(v().setFromMatrixPosition(hand.matrixWorld), 1 - weight);
      reach(b[`${side}_UpperArm`], b[`${side}_Forearm`], hand, wrist, side === "R" ? this.direction(-0.75, -0.75, -0.25) : this.direction(0.55, -1, 0.05));
      const want = q().setFromRotationMatrix(T.m.makeBasis(x, y, z)), have = hand.getWorldQuaternion(q());
      turnWorld(hand, have.clone().slerp(want, weight).multiply(have.invert()));
    };
    grip("R", at(GRIP), RIGHT_FINGERS, LEFTWARD, armed);
    this.curl("R", 0.75, 0.35);

    // Reload: reach the magazine, drop it, fetch another from the vest, seat it, return.
    const p = m.reload, support = at(m.eyes ? NEAR_FOREGRIP : FOREGRIP), mag = at(MAG_HOLD);
    const pouch = this.root.localToWorld(v().set(0.17, shoulder.y - 0.46, 0.2));
    let hold = support;
    if (p >= 0) {
      const step = (from: number, to: number) => smoothstep(p, from, to);
      hold = support.clone().lerp(mag, step(0.04, 0.2)).lerp(pouch, step(0.24, 0.42)).lerp(mag, step(0.52, 0.72)).lerp(support, step(0.8, 0.96));
    }
    this.magazineOut = p > 0.24 && p < 0.7;
    grip("L", hold, LEFT_FINGERS, UPWARD, armed);
    this.curl("L", p >= 0 ? 0.6 : 0.72);
  }
}

/** Height of the sights above the grip. */
const SIGHT_LINE = 0.153;
const EULER = new THREE.Euler();
/** Held shorter in first person, where the weapon is further from the shoulder. */
const NEAR_FOREGRIP = FOREGRIP.clone().setZ(0.23);
const GRIP = new THREE.Vector3(0, 0.005, 0.0), MAG_HOLD = MAGAZINE.clone().add(new THREE.Vector3(0, -0.06, 0.01));
const RIGHT_FINGERS = new THREE.Vector3(0.12, 0.3, 1), LEFTWARD = new THREE.Vector3(1, 0, -0.1);
const LEFT_FINGERS = new THREE.Vector3(-0.75, 0.25, 0.75), UPWARD = new THREE.Vector3(-0.35, 1, 0);
