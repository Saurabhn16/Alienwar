import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { assets, type BodyName } from "../assets";
import { reach, turnWorld, type MotionInput } from "./rig";
import type { Species } from "./species";

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0), FORWARD = new THREE.Vector3(0, 0, 1), RIGHT = new THREE.Vector3(1, 0, 0);
const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion();
const Q = { a: q(), b: q(), c: q() }, EULER = new THREE.Euler();

interface Track { bone: number; read: THREE.Interpolant }
interface Clip { length: number; turns: Track[]; hips?: THREE.Interpolant }
/** One moment of a clip: a rotation for every bone and a place for the hips. */
interface Shape { turns: Float32Array; hips: THREE.Vector3 }

/** Where the left foot is furthest forward in each gait, so that walking and running blend in step. */
const offsets = new Map<string, number>();

/**
 * A body with a skeleton and recorded clips of its own. Unlike `Rig` it shares nothing with the human:
 * the legs follow the gait while attacks play on the upper body, or on all of it when standing still.
 */
export class Creature {
  private readonly form: NonNullable<Species["creature"]>;
  readonly root = new THREE.Group();
  readonly meshes: THREE.SkinnedMesh[] = [];
  /** It carries no weapon; these keep the shape of `Rig`. */
  readonly gun = { position: v(), quaternion: q() };
  readonly magazineOut = false;
  steps = 0;
  private readonly bones: THREE.Object3D[] = [];
  private readonly byName = new Map<string, number>();
  private readonly legs: boolean[] = [];
  /** From the hips up. Bodies differ in how many joints they have here. */
  private readonly spine: THREE.Object3D[];
  /** What a body without legs trails instead of them. */
  private readonly tail: THREE.Object3D[];
  private readonly drift = { x: 0, z: 0 };
  private readonly clips = new Map<string, Clip>();
  private readonly gaitShape: Shape;
  private readonly actShape: Shape;
  private readonly mix: Shape;
  /** Testudon's neck and limbs, which draw back into the shell, with where they belong. */
  private readonly drawn: { bone: THREE.Object3D; at: THREE.Vector3 }[];
  private cycle = 0;
  private speed = 0;
  private legTurn = 0;
  private backwards = false;
  private crouch = 0;
  private air = 0;
  private dip = 0;
  private dipSpeed = 0;
  private wasUp = 0;
  private fallSpeed = 0;
  private time = Math.random() * 3;

  constructor(readonly name: BodyName, species: Species) {
    this.form = species.creature!;
    const source = assets().bodies[name]!, model = clone(source.scene);
    model.scale.setScalar(this.form.size);
    this.root.add(model);
    model.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.meshes.push(o as THREE.SkinnedMesh);
      if (!(o as THREE.Bone).isBone) return;
      this.byName.set(o.name, this.bones.length);
      this.legs.push(o.name === "Hips" || /^([LR]Leg|Tail)/.test(o.name));
      this.bones.push(o);
    });
    this.spine = ["Spine1", "Spine2", "Spine3"].flatMap((n) => (this.byName.has(n) ? [this.bone(n)] : []));
    this.tail = this.bones.filter((b) => b.name.startsWith("Tail"));
    this.drawn = name !== "testudon" ? [] : ["Neck1", "LArm1", "RArm1", "LLeg1", "RLeg1"].map((n) => ({ bone: this.bone(n), at: this.bone(n).position.clone() }));
    const shape = (): Shape => {
      const turns = new Float32Array(this.bones.length * 4);
      this.bones.forEach((b, i) => b.quaternion.toArray(turns, i * 4));
      return { turns, hips: this.bone("Hips").position.clone() };
    };
    this.gaitShape = shape();
    this.actShape = shape();
    this.mix = shape();
    for (const a of source.animations) {
      const clip: Clip = { length: a.duration, turns: [] };
      for (const t of a.tracks) {
        const [bone, what] = t.name.split("."), i = this.byName.get(bone), read = (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
        if (i === undefined) continue;
        if (what === "quaternion") clip.turns.push({ bone: i, read });
        else if (what === "position" && bone === "Hips") clip.hips = read;
      }
      this.clips.set(a.name, clip);
    }
    for (const gait of ["walk", "run"]) if (!offsets.has(name + gait)) offsets.set(name + gait, this.offsetOf(gait));
  }

  bone(name: string) { return this.bones[this.byName.get(name)!]; }

  private offsetOf(gait: string) {
    if (this.tail.length) return 0;
    let best = -Infinity, at = 0;
    for (let i = 0; i < 32; i++) {
      this.sample(gait, i / 32, this.mix);
      this.apply(this.mix);
      this.root.updateMatrixWorld(true);
      const gap = this.bone("LLegAnkle").getWorldPosition(v()).z - this.bone("RLegAnkle").getWorldPosition(v()).z;
      if (gap > best) { best = gap; at = i / 32; }
    }
    return at;
  }

  /** Reads a clip at a share of its length into `out`. */
  private sample(name: string, share: number, out: Shape) {
    const clip = this.clips.get(name)!, t = clamp(share, 0, 1) * clip.length;
    for (const { bone, read } of clip.turns) {
      const r = read.evaluate(t) as unknown as ArrayLike<number>;
      for (let k = 0; k < 4; k++) out.turns[bone * 4 + k] = r[k];
    }
    if (clip.hips) out.hips.fromArray(clip.hips.evaluate(t) as unknown as number[]);
  }

  /** Moves `a` towards `b`, with a weight for the legs and hips and one for everything above. */
  private blend(a: Shape, b: Shape, upper: number, lower = upper) {
    for (let i = 0; i < this.bones.length; i++) {
      const w = this.legs[i] ? lower : upper;
      if (w <= 0) continue;
      Q.a.fromArray(a.turns, i * 4).slerp(Q.b.fromArray(b.turns, i * 4), w).toArray(a.turns, i * 4);
    }
    a.hips.lerp(b.hips, lower);
  }

  private apply(s: Shape) {
    this.bones.forEach((b, i) => b.quaternion.fromArray(s.turns, i * 4));
    this.bone("Hips").position.copy(s.hips);
  }

  update(dt: number, m: MotionInput) {
    const alive = m.dead < 0, speed = alive ? Math.hypot(m.vx, m.vz) : 0;
    this.time += dt;
    this.speed = damp(this.speed, speed, 12, dt);
    this.air = damp(this.air, m.height > 0.04 ? 1 : 0, 12, dt);
    this.crouch = damp(this.crouch, m.crouch && alive ? 1 : 0, 9, dt);
    if (this.wasUp > 0.05 && m.height <= 0.02) this.dipSpeed -= Math.min(5, this.fallSpeed) * 0.6;
    this.fallSpeed = dt > 0 ? Math.max(0, (this.wasUp - m.height) / dt) : 0;
    this.wasUp = m.height;
    this.dipSpeed += (-this.dip * 150 - this.dipSpeed * 16) * dt;
    this.dip = clamp(this.dip + this.dipSpeed * dt, -0.34, 0.05);

    // Which way the legs run; the trunk keeps facing the target.
    if (speed > 0.35) {
      let angle = Math.atan2(m.vx, m.vz);
      this.backwards = Math.abs(angle) > (this.backwards ? 1.45 : 1.8);
      if (this.backwards) angle -= Math.sign(angle) * Math.PI;
      this.legTurn = damp(this.legTurn, clamp(angle, -1.6, 1.6), 9, dt);
    } else this.legTurn = damp(this.legTurn, 0, 7, dt);

    const run = smoothstep(this.speed, 1.8, 3.8) * (1 - this.crouch), move = smoothstep(this.speed, 0.15, 1.1);
    // Longer strides at speed, so that he pounds along instead of pattering.
    const stride = lerp(this.form.walk, this.form.run * lerp(1, 1.3, smoothstep(this.speed, 4.5, 6.5)), run), before = this.cycle;
    const curl = m.curl ?? 0;
    if (this.air < 0.5 && curl < 0.5) this.cycle += ((this.speed * dt) / stride) * (this.backwards ? -1 : 1);
    if (Math.floor(before * 2) !== Math.floor(this.cycle * 2) && this.speed > 0.5) this.steps++;

    const at = (gait: string) => (((this.cycle + offsets.get(this.name + gait)!) % 1) + 1) % 1, idle = this.clips.get("idle")!;
    const now = this.gaitShape, other = this.actShape;
    this.sample("idle", (this.time / idle.length) % 1, now);
    if (move > 0) {
      this.sample("walk", at("walk"), this.mix);
      if (run > 0) { this.sample("run", at("run"), other); this.blend(this.mix, other, run); }
      this.blend(now, this.mix, move);
    }
    if (this.air > 0.01) { this.sample("air", (this.time * 0.8) % 1, other); this.blend(now, other, this.air * 0.9, 0); }
    const hurt = Math.exp(-m.sinceHurt * 5) * (alive ? 0.75 : 0);
    if (hurt > 0.02) { this.sample("hurt", clamp(0.12 + m.sinceHurt * 1.1, 0, 1), other); this.blend(now, other, hurt, hurt * 0.5 * (1 - move)); }
    if (alive && m.act && m.act.weight > 0) {
      const clip = this.clips.get(m.act.clip)!;
      this.sample(m.act.clip, m.act.time / clip.length, other);
      this.blend(now, other, m.act.weight, m.act.weight * (1 - move) * (1 - this.air));
    }
    if (curl > 0) { this.sample("curl", 1, other); this.blend(now, other, curl); }
    for (const { bone, at } of this.drawn) {
      bone.position.copy(at).multiplyScalar(1 - 0.42 * curl);
      bone.scale.setScalar(1 - 0.5 * curl);
    }
    if (!alive) { this.sample("death", m.dead / 1.6, other); this.blend(now, other, smoothstep(m.dead, 0, 0.12)); }
    this.apply(now);

    const hips = this.bone("Hips");
    this.root.updateWorldMatrix(true, true);
    const facing = this.root.getWorldQuaternion(q());
    const about = (axis: THREE.Vector3, angle: number) => q().setFromAxisAngle(v().copy(axis).applyQuaternion(facing), angle);
    if (this.tail.length) this.float(dt, m, alive, about);
    else if (Math.abs(this.legTurn) > 0.01) {
      turnWorld(hips, about(UP, this.legTurn));
      for (const b of this.spine) turnWorld(b, about(UP, -this.legTurn / this.spine.length));
    }
    // Crouching, landing and jumping bend the legs under recorded feet.
    const drop = (0.42 * this.crouch - this.dip) * (1 - curl);
    if (!this.tail.length && alive && curl < 0.5 && (drop > 0.005 || this.air > 0.02)) {
      const feet = (["L", "R"] as const).map((s) => ({ s, at: this.bone(`${s}LegAnkle`).getWorldPosition(v()), turn: this.bone(`${s}LegAnkle`).getWorldQuaternion(q()) }));
      hips.position.y -= drop / this.form.size;
      hips.updateWorldMatrix(true, true);
      const ahead = v().copy(FORWARD).applyAxisAngle(UP, this.legTurn).applyQuaternion(facing), out = v().copy(RIGHT).applyQuaternion(facing);
      for (const { s, at: foot, turn } of feet) {
        const sign = s === "L" ? 1 : -1;
        foot.y += this.air * (s === "L" ? 0.3 : 0.14);
        foot.addScaledVector(ahead, this.air * (s === "L" ? 0.14 : -0.18)).addScaledVector(out, sign * this.crouch * 0.06);
        reach(this.bone(`${s}Leg1`), this.bone(`${s}Leg2`), this.bone(`${s}LegAnkle`), foot, ahead.clone().addScaledVector(out, sign * 0.4));
        const ankle = this.bone(`${s}LegAnkle`), have = ankle.getWorldQuaternion(q());
        turnWorld(ankle, turn.multiply(have.invert()));
      }
      const fold = about(RIGHT, this.crouch * 0.3 - this.dip * 0.7);
      turnWorld(this.spine[this.spine.length >> 1], fold);
      turnWorld(this.bone("Neck1"), fold.invert());
    }
    if (alive && curl < 0.5) {
      // Thrown bolts go where he looks, so the whole trunk leans with the aim.
      const aim = m.act?.aims ? m.pitch * 0.75 * m.act.weight : 0;
      if (Math.abs(aim) > 0.01) for (const b of this.spine.slice(1)) turnWorld(b, about(RIGHT, aim / (this.spine.length - 1)));
      Q.c.setFromEuler(EULER.set(m.pitch * 0.35, 0, 0));
      turnWorld(this.bone("Neck1"), Q.c.premultiply(facing).multiply(q().copy(facing).invert()));
      if (this.speed > 5.4 || m.dashing) turnWorld(this.spine[0], about(RIGHT, 0.16));
    }
  }

  /** The clips drift straight ahead; this tips the body into any other direction and lets the tail hang behind it. */
  private float(dt: number, m: MotionInput, alive: boolean, about: (axis: THREE.Vector3, angle: number) => THREE.Quaternion) {
    this.drift.x = damp(this.drift.x, alive ? clamp(m.vx, -7, 7) : 0, 4, dt);
    this.drift.z = damp(this.drift.z, alive ? clamp(m.vz, -7, 0) : 0, 4, dt);
    const hips = this.bone("Hips"), bank = -this.drift.x * 0.045, back = this.drift.z * 0.1, sink = this.crouch * 0.4;
    hips.position.y -= sink / this.form.size;
    turnWorld(hips, about(FORWARD, bank));
    turnWorld(hips, about(RIGHT, back * 0.6));
    // Low down there is no room for the robe, so it bends away behind him.
    for (const b of this.tail) {
      turnWorld(b, about(RIGHT, (back * 1.4 + this.crouch * 1.5) / this.tail.length));
      turnWorld(b, about(FORWARD, (bank * 1.8) / this.tail.length));
    }
  }
}
