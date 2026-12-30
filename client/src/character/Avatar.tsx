import { useFrame } from "@react-three/fiber";
import { CROUCH_EYE_HEIGHT, EYE_HEIGHT, type AlienPowerId } from "@last16/shared";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RARITY_COLORS, type Game, type Telegraph } from "../game";
import type { Effects } from "../fx";
import { playDrift, playLand, playRumble, playStep } from "../sound";
import { rockMesh } from "../world/kit";
import { Creature } from "./creature";
import { Flame } from "./flames";
import { alienMaterial, bodyUniforms, creatureMaterial, humanMaterial, limbsOf, SHADOW_ONLY } from "./materials";
import { Rig, type MotionInput } from "./rig";
import { SPECIES, type Pose } from "./species";
import { onStage } from "./stage";
import { createWeapon, EJECTOR, MUZZLE } from "./weapon";

const { damp, clamp, smoothstep } = THREE.MathUtils;
/** Seconds for the body to change, and for the pose that follows. */
const CHANGE = 0.95, ENTRANCE = 0.75;
const LOD_DISTANCE = 16;
const ELECTRIC = "#ffb04d";
const TILT = new THREE.Quaternion(), TURN = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3();
/** The middle of Testudon's shell as he stands, facing +z, and how far it reaches: the ball turns about the one on the other. */
const SHELL = new THREE.Vector3(0, 1.12, -0.24), SHELL_RADIUS = 0.88;

/** Everything one player's body needs. Plain three.js, driven once per frame. */
class Body {
  readonly root = new THREE.Group();
  readonly uniforms = bodyUniforms();
  private readonly human = new Rig("soldier");
  private alien?: Rig | Creature;
  private power?: AlienPowerId;
  private changedAt = -Infinity;
  private readonly weapon = createWeapon();
  private placed = false;
  private readonly velocity = new THREE.Vector3();
  private diedAt = -1;
  private steps = 0;
  private reloadStart = -1;
  private height = 0;
  private sparkle = 0;
  private wasDashing = false;
  /** Clients see a dash only as sudden speed. */
  private dashUntil = 0;

  constructor(private readonly id: string, private readonly game: Game, private readonly fx: Effects) {
    const tint = id === game.avatarId ? "#ffffff" : ["#d8b48f", "#a9b8c9", "#c98f80", "#b9c48c", "#b7a3c4"][[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 5];
    this.dress(this.human, (m) => humanMaterial(m, this.uniforms, tint));
    this.root.add(this.human.root, this.weapon.root);
  }

  private dress(rig: Rig | Creature, make: (m: THREE.MeshStandardMaterial) => THREE.Material) {
    const made = new Map<THREE.Material, THREE.Material>();
    for (const mesh of rig.meshes) {
      const from = mesh.material as THREE.MeshStandardMaterial;
      if (!made.has(from)) made.set(from, make(from));
      mesh.material = made.get(from)!;
      mesh.frustumCulled = false; // the recorded bounds do not follow the pose
    }
    rig.root.rotation.y = Math.PI; // models face +z, the game looks along -z
  }

  private become(power: AlienPowerId | undefined, now: number) {
    if (this.alien) {
      this.root.remove(this.alien.root);
      for (const mesh of this.alien.meshes) this.own.delete(mesh);
      for (const m of new Set(this.alien.meshes.map((x) => x.material as THREE.Material))) m.dispose();
      this.alien = undefined;
    }
    for (const f of this.flames.values()) { this.root.remove(f.mesh); f.dispose(); }
    this.flames.clear();
    this.power = power;
    if (!power) return;
    const s = SPECIES[power];
    this.alien = s.creature ? new Creature(s.body, s) : new Rig(s.body, s);
    this.dress(this.alien, s.creature ? (m) => creatureMaterial(m, this.uniforms) : () => alienMaterial(s, this.uniforms));
    this.root.add(this.alien.root);
    for (const [bone, width, height] of power === "KILNBACK" ? FIRE : power === "GHOSTFREAK" ? WISP : []) {
      const f = new Flame(width, height, power === "GHOSTFREAK");
      this.flames.set(bone, f);
      this.root.add(f.mesh);
    }
    this.uniforms.uSpread.value = s.spread;
    this.uniforms.uEdge.value.set(s.glow);
    this.changedAt = now;
  }

  update(dt: number, camera: THREE.Camera) {
    const { game, fx, root, uniforms: u } = this, a = game.room.state.avatars.get(this.id);
    if (!a) return;
    for (const [mesh, own] of this.own) mesh.material = own.material;
    const mine = this.id === game.avatarId, now = performance.now() / 1000, server = game.serverNow();
    // On a slow connection an alien may not be here yet. Until it is, he stays human and it is fetched before the others.
    const chosen = game.reveals.get(this.id)?.powerId ?? game.shownPower(this.id), here = !chosen || onStage(SPECIES[chosen].body);
    const power = here ? game.shownPower(this.id) : undefined;
    if (power !== this.power) this.become(power, now);

    // --- Where the body is
    if (!this.placed || Math.hypot(a.x - root.position.x, a.z - root.position.z) > 4) {
      root.position.set(a.x, a.y, a.z);
      this.placed = true;
      this.velocity.set(0, 0, 0);
    }
    const x = damp(root.position.x, a.x, 18, dt), z = damp(root.position.z, a.z, 18, dt), y = damp(root.position.y, a.y, this.power === "VORAX" && (a.stance === "PLUNGE" || this.grip.was === "PLUNGE") ? 60 : 24, dt);
    if (dt > 0) {
      this.velocity.x = damp(this.velocity.x, (x - root.position.x) / dt, 13, dt);
      this.velocity.z = damp(this.velocity.z, (z - root.position.z) / dt, 13, dt);
    }
    if (this.height > 0.12 && y < 0.05 && a.alive && this.power !== "GHOSTFREAK") {
      const heavy = this.power ? SPECIES[this.power].weight : 0.35;
      fx.emit({ at: A.set(x, 0.05, z), count: 4 + Math.round(heavy * 8), color: "#857c70", size: 0.18, grow: 0.9, life: 0.6, speed: 1 + heavy, alpha: 0.25 });
      playLand(this.loudness(mine) * (0.5 + heavy * 0.5));
    }
    this.height = y > 0.12 ? y : y < 0.05 ? 0 : this.height;
    root.position.set(x, y < 0.004 ? 0 : y, z);
    const yaw = mine ? game.yaw : a.yaw, eyes = mine && game.throughEyes;
    if (eyes) root.rotation.y = yaw;
    else root.rotation.y += Math.atan2(Math.sin(yaw - root.rotation.y), Math.cos(yaw - root.rotation.y)) * Math.min(1, dt * 16);

    // --- What it is doing
    const speed = Math.hypot(this.velocity.x, this.velocity.z), sin = Math.sin(root.rotation.y), cos = Math.cos(root.rotation.y);
    const forward = -this.velocity.x * sin - this.velocity.z * cos, left = -this.velocity.x * cos + this.velocity.z * sin;
    if (a.alive) this.diedAt = -1;
    else if (this.diedAt < 0) this.diedAt = now;
    if (!a.reloading) this.reloadStart = -1;
    else if (this.reloadStart < 0) this.reloadStart = now;
    if (this.power === "XLR8" && speed > 12.5) this.dashUntil = now + 0.12;
    const dashing = now < this.dashUntil;

    const reveal = game.reveals.get(this.id), since = now - this.changedAt;
    const gathering = reveal ? clamp((performance.now() - reveal.startedAt) / 1000, 0, 1) : 0, charging = !!reveal && !this.power;
    const swing = game.swings.get(this.id), swinging = this.alien && swing && now - swing.at < SWING ? now - swing.at : -1;
    const casting = a.windupEndsAt > server && swinging < 0 && this.power;
    const species = this.power && SPECIES[this.power];
    let pose = species?.entrance, poseWeight = 0;
    const creature = this.alien instanceof Creature ? this.alien : undefined;
    if (creature) pose = undefined; // its clips say it all
    else if (charging) { pose = GATHER; poseWeight = smoothstep(gathering, 0, 0.35); }
    else if (swinging >= 0) { pose = punch(swinging, swing!.count % 2 === 0); poseWeight = 1 - smoothstep(swinging, SWING - 0.18, SWING); }
    else if (casting && species) { pose = species.cast; poseWeight = 1; }
    else if (species && reveal && since < CHANGE + ENTRANCE) poseWeight = smoothstep(since, 0.1, 0.5) * (1 - smoothstep(since, CHANGE + ENTRANCE - 0.3, CHANGE + ENTRANCE));
    this.pose = damp(this.pose, poseWeight, swinging >= 0 ? 32 : 13, dt);
    if (pose && poseWeight > 0) this.poseShape = pose;

    const distance = camera.position.distanceTo(root.position);
    // On a wall he runs as if it were the ground, so the legs must not think that he is in the air.
    const onWall = a.wallX !== 0 || a.wallZ !== 0;
    if (onWall) this.wallFace.set(a.wallX, 0, a.wallZ);
    this.cling = damp(this.cling, onWall ? 1 : 0, onWall ? 16 : 9, dt);
    this.curl = this.power === "CANNONBOLT" && creature ? damp(this.curl, a.rolling && a.alive ? 1 : 0, a.rolling ? 16 : 8, dt) : 0;
    if (this.curl < 0.004) this.curl = 0;
    const motion: MotionInput = {
      curl: this.curl,
      vx: left, vz: forward, height: this.cling > 0.4 || a.rolling ? 0 : root.position.y, crouch: a.crouching, pitch: mine ? game.pitch * 0.85 : a.pitch,
      aiming: mine && game.aiming, sinceShot: now - (game.firedAt.get(this.id) ?? -Infinity), sinceHurt: now - (game.hurtAt.get(this.id) ?? -Infinity),
      reload: this.reloadStart < 0 ? -1 : (now - this.reloadStart) / 1.8, dead: this.diedAt < 0 ? -1 : now - this.diedAt,
      pose: this.poseShape, poseWeight: this.pose, dashing, detailed: distance < 45,
      act: creature && this.act(now, since, !!reveal),
      eyes: eyes ? game.eyes : undefined,
    };

    // --- Transformation: the human burns away exactly where the alien appears.
    const morph = this.alien ? smoothstep(since, 0, CHANGE) : 0;
    u.uMorph.value = morph;
    u.uTime.value = now;
    u.uCharge.value = damp(u.uCharge.value, charging ? 0.25 + gathering : casting ? (this.power === "VORAX" ? 0.015 : creature ? 0.05 : 0.55) : 0, 8, dt);
    if (charging && reveal) u.uEdge.value.set(RARITY_COLORS[reveal.rarity]);
    else if (species) u.uEdge.value.set(species.glow);
    this.rage = damp(this.rage, a.raging && a.alive ? 1 : 0, a.raging ? 5 : 2, dt);
    u.uGlow.value = this.rage * (2.2 + Math.sin(now * 17) * 0.5) + 1.6 + a.level * 0.5 + (casting ? 2.5 + Math.sin(now * 45) : Math.sin(now * 2.2) * 0.35) + Math.max(0, 1 - since) * 3;

    const shown = morph > 0.5 && this.alien ? this.alien : this.human;
    this.human.root.visible = morph < 1;
    if (this.human.root.visible) this.human.update(dt, motion);
    if (this.alien) {
      // Swells or stretches into its own size while it forms.
      const grow = 0.86 + 0.14 * smoothstep(since, 0, CHANGE) + Math.sin(clamp(since / CHANGE, 0, 1) * Math.PI) * 0.05;
      this.alien.root.scale.setScalar(grow);
      this.alien.update(dt, motion);
    }
    const near = distance < LOD_DISTANCE;
    for (const rig of [this.human, this.alien]) for (const m of rig?.meshes ?? []) m.visible = /lod1/.test(m.name) || /lod1/.test(m.parent!.name) ? !near : near;

    this.weapon.detail(near);
    this.death(motion.dead);
    if (creature) this.lean(creature);
    if (creature && this.power === "CANNONBOLT") this.tumble(creature, a.rolling, dt, mine);
    this.arm(shown, dt, a.alive, species?.gunScale ?? 1);
    if (creature && this.power === "TOLLGAR") this.lift(creature, now, a.alive);
    if (creature && this.flames.size) this.burn(creature, now, dt, a.alive ? morph * (this.power === "GHOSTFREAK" && a.opacity < 100 ? 0 : a.opacity / 100) : Math.max(0, 1 - motion.dead / 1.2), !!casting);
    this.transformEffects(dt, { charging, gathering, since, reveal: !!reveal, x, z });
    this.cloak(a.phasing ? 30 : a.opacity, now);
    // Rage burns off him in violet embers that rise and tear away as he moves.
    if (this.rage > 0.3 && dt > 0 && !eyes) for (let n = beatOf(dt * 46); n > 0; n--) {
      const turn = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 0.4;
      fx.emit({ at: A.set(x + Math.cos(turn) * r, root.position.y + 0.2 + Math.random() * 1.9, z + Math.sin(turn) * r), count: 1, color: Math.random() < 0.25 ? "#e2c8ff" : SPECIES.VORAX.glow, size: 0.05 + Math.random() * 0.05, grow: -0.05, life: 0.6, push: B.copy(this.velocity).multiplyScalar(0.25).setY(1.5), speed: 0.4, glow: true, alpha: 0.85 });
    }
    if (a.phasing && dt > 0) for (let i = 0; i < 6; i++) fx.emit({ at: A.set(x + (Math.random() - 0.5) * 0.7, root.position.y + Math.random() * 2, z + (Math.random() - 0.5) * 0.7), count: 1, color: SPECIES.GHOSTFREAK.glow, size: 0.05, life: 0.7, speed: 0.3, glow: true, alpha: 0.7 });
    if (shown.steps !== this.steps) {
      this.steps = shown.steps;
      if (a.alive && this.power === "GHOSTFREAK") playDrift((a.noise / 100) * this.loudness(mine));
      else if (a.alive && root.position.y < 0.05) {
        const sprint = speed > 5.4;
        playStep((a.noise / 100) * this.loudness(mine), species?.weight ?? 0.3);
        if (sprint && a.opacity === 100) fx.emit({ at: A.set(x, 0.04, z), count: 2, color: "#8a8175", size: 0.1, grow: 0.5, life: 0.5, speed: 0.35, alpha: 0.18 });
      }
    }
    if (this.power === "XLR8" && !dashing && speed > 6 && a.alive && a.opacity === 100 && Math.random() < dt * 34)
      fx.emit({ at: A.set(x - this.velocity.x * dt * 2 + (Math.random() - 0.5) * 0.4, root.position.y + 0.2 + Math.random() * 1.2, z - this.velocity.z * dt * 2 + (Math.random() - 0.5) * 0.4), count: 1, color: SPECIES.XLR8.glow, size: 0.03, life: 0.35, push: B.copy(this.velocity).multiplyScalar(-0.12), glow: true, alpha: 0.6 });
    if (dashing && species && dt > 0) {
      if (!this.wasDashing) fx.emit({ at: A.set(x, 0.1, z), count: 16, color: "#8a8175", size: 0.22, grow: 1.4, life: 0.7, speed: 1.8, alpha: 0.35 });
      for (let i = 0; i < 14; i++) fx.emit({ at: A.set(x + (Math.random() - 0.5) * 0.45 - this.velocity.x * dt * Math.random(), 0.15 + Math.random() * 1.5, z + (Math.random() - 0.5) * 0.45 - this.velocity.z * dt * Math.random()), count: 1, color: species.glow, size: 0.035, grow: -0.05, life: 0.42, speed: 0.15, glow: true, alpha: 0.8 });
    }
    this.wasDashing = dashing;
    // The finished alien sheds a little of what it is made of. Never while cloaked: that would give the player away.
    if (a.alive && species && morph >= 1 && !eyes && a.opacity === 100 && distance < 24 && Math.random() < dt * 9) this.shed(species.motes, species.glow, x, z);
    // Jammed gear spits sparks and short arcs that crawl over the body.
    if (a.alive && a.jammedUntil > server && Math.random() < dt * 38) {
      let turn = Math.random() * Math.PI * 2, h = 0.3 + Math.random() * 1.4;
      const spin = Math.random() < 0.5 ? 0.17 : -0.17;
      for (let i = 0; i < 9; i++) {
        fx.emit({ at: A.set(x + Math.cos(turn) * 0.36, h, z + Math.sin(turn) * 0.36), count: 1, color: i % 3 ? ELECTRIC : "#fff1d6", size: 0.045, life: 0.11, glow: true });
        turn += spin;
        h += (Math.random() - 0.45) * 0.13;
      }
      fx.emit({ at: A.set(x, h, z), count: 2, color: ELECTRIC, size: 0.025, life: 0.4, speed: 2, gravity: 6, glow: true });
    }
    // A camera pressed against the player's back should not show the inside of the body.
    if (mine) this.look(eyes);
    if (mine) root.visible = eyes || distance > 1.05 || a.y > 0.5;
    if (mine) {
      // Slowly, so that the bobbing of a head does not shake the picture.
      const head = creature?.bone("Head").getWorldPosition(A).y;
      this.eyeHeight = damp(this.eyeHeight, head === undefined ? (a.crouching ? CROUCH_EYE_HEIGHT + 0.1 : EYE_HEIGHT + 0.12) : Math.max(0.8, head - root.position.y + 0.06), 9, dt);
    }
  }
  /** The player's own limbs, made for each part of his body when he first looks out of it. */
  private readonly own = new Map<THREE.SkinnedMesh, THREE.SkinnedMesh>();
  /** Swaps the whole body for its limbs in first person. The whole one goes on throwing the shadow. */
  private look(eyes: boolean) {
    for (const rig of [this.human, this.alien]) for (const mesh of rig?.meshes ?? []) {
      let own = this.own.get(mesh);
      if (!own) {
        if (!eyes) continue;
        this.own.set(mesh, (own = limbsOf(mesh)));
        mesh.parent!.add(own);
      }
      own.visible = eyes && mesh.visible;
      if (eyes) mesh.material = SHADOW_ONLY;
    }
  }
  /** How far above his feet the player sees from in first person. */
  eyeHeight = EYE_HEIGHT + 0.12;

  private shed(kind: number, glow: string, x: number, z: number) {
    const { fx } = this, turn = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 0.25, y = this.root.position.y;
    const at = A.set(x + Math.cos(turn) * r, y + 0.4 + Math.random() * 1.3, z + Math.sin(turn) * r);
    if (kind === 0) fx.emit({ at: at.setY(y + 1.5 + Math.random() * 0.4), count: 2, color: glow, size: 0.028, life: 0.3, speed: 1.5, gravity: 4, glow: true });
    else if (kind === 1) fx.emit({ at, count: 1, color: glow, size: 0.035, life: 1.3, push: B.set(0, 0.3, 0), speed: 0.1, glow: true, alpha: 0.7 });
    else if (kind === 2) fx.emit({ at, count: 1, color: glow, size: 0.028, life: 0.45, push: B.copy(this.velocity).multiplyScalar(-0.15), speed: 0.15, glow: true, alpha: 0.7 });
    else fx.emit({ at, count: 1, color: glow, size: 0.045, life: 1.1, push: B.set(0, 0.22, 0), speed: 0.08, glow: true, alpha: 0.8 });
  }
  private pose = 0;
  private poseShape = GATHER;

  private loudness(mine: boolean) {
    const me = this.game.me;
    return mine || !me ? 0.45 : Math.max(0, 1 - Math.hypot(me.x - this.root.position.x, me.z - this.root.position.z) / 22);
  }

  private cling = 0;
  private readonly wallFace = new THREE.Vector3(0, 0, 1);

  /** Tips a wall-runner over, so that his feet meet the wall and his head points away from it. */
  private lean(body: Creature) {
    const k = this.cling;
    if (k < 0.002) { body.root.position.set(0, 0, 0); return; }
    // The wall's direction in the space of a body that is already turned to its yaw
    const n = A.copy(this.wallFace).applyAxisAngle(B.set(0, 1, 0), -this.root.rotation.y), axis = D.set(n.z, 0, -n.x);
    TILT.setFromAxisAngle(axis, k * 1.12);
    body.root.quaternion.setFromAxisAngle(B, Math.PI).premultiply(TILT);
    body.root.position.copy(n).multiplyScalar(-0.40 * k).setY(0.55 * k);
  }

  private rage = 0;
  /** What Vorax's hands are busy with, and since when; after a slam or a throw, when that ended. */
  private grip = { stance: "", at: -Infinity, was: "", left: -Infinity };
  private curl = 0;
  /** How the ball lies in the world, and how far it has rolled since the last thump. */
  private readonly ball = new THREE.Quaternion();
  private rolled = 0;

  /** Turns the curled-up body the way it rolls. As he uncurls he swings back upright from wherever the ball had got to. */
  private tumble(body: Creature, rolling: boolean, dt: number, mine: boolean) {
    const k = this.curl, facing = TILT.setFromAxisAngle(B.set(0, 1, 0), this.root.rotation.y + Math.PI);
    if (k === 0) { this.ball.copy(facing); body.root.rotation.set(0, Math.PI, 0); return; }
    const far = Math.hypot(this.velocity.x, this.velocity.z) * dt;
    if (far > 1e-5) this.ball.premultiply(TURN.setFromAxisAngle(D.set(this.velocity.z, 0, -this.velocity.x).normalize(), (far / SHELL_RADIUS) * k));
    const upright = body.root.quaternion.setFromAxisAngle(B.set(0, 1, 0), Math.PI);
    // From the world into the space of a body that is already turned to its yaw
    const rolled = TURN.copy(facing).invert().premultiply(upright).multiply(this.ball);
    // A = where the shell's middle should be, less where turning alone would put it
    A.copy(SHELL).applyQuaternion(upright).setY(THREE.MathUtils.lerp(SHELL.y, SHELL_RADIUS, k));
    A.x *= 1 - k;
    A.z *= 1 - k;
    body.root.quaternion.slerp(rolled, k * k * (3 - 2 * k));
    body.root.position.copy(A).sub(B.copy(SHELL).multiplyScalar(body.root.scale.x).applyQuaternion(body.root.quaternion));
    if (!rolling || this.root.position.y > 0.06) return;
    const { x, z } = this.root.position;
    if ((this.rolled += far) > SHELL_RADIUS * Math.PI) { this.rolled = 0; playRumble(this.loudness(mine) * 1.4); }
    if (Math.random() < far * 5) this.fx.emit({ at: A.set(x + (Math.random() - 0.5) * 0.8, 0.08, z + (Math.random() - 0.5) * 0.8), count: 2, color: "#857c70", size: 0.26, grow: 1.1, life: 0.8, speed: 0.9, alpha: 0.3 });
  }

  /** The clip a creature should be playing. The slam and the boulder are stretched so that they land when the server says so. */
  private act(now: number, since: number, reveal: boolean): MotionInput["act"] {
    const { game, id } = this, on = (clip: string, time: number, length: number) =>
      time >= 0 && time < length ? { clip, time, weight: Math.min(1, time / 0.06, (length - time) / 0.16) } : undefined;
    const ring = [...game.telegraphs.values()].find((t) => t.avatarId === id);
    const moves = this.power && MOVES[this.power];
    const stance = this.power === "VORAX" ? game.room.state.avatars.get(id)?.stance ?? "" : "", g = this.grip;
    if (stance !== g.stance) this.grip = { stance, at: now, was: g.stance, left: now };
    if (this.power === "VORAX") {
      const t = now - this.grip.at, past = now - this.grip.left;
      // The throw is already on its way back while he still holds them, so that it lets go when the server does.
      if (stance === "HOLD") return { clip: t < HOLD - 0.38 ? "grab" : "throw", time: t < HOLD - 0.38 ? 0.25 + t : t - HOLD + 0.38, weight: 1 };
      if (stance === "PLUNGE") return { clip: "slam", time: Math.min(0.36, t * 1.3), weight: Math.min(1, t / 0.08) };
      if (this.grip.was === "HOLD" && past < 0.55) return { clip: "throw", time: 0.38 + past, weight: Math.min(1, (0.55 - past) / 0.2) };
      if (this.grip.was === "PLUNGE" && past < 0.62) return { clip: "slam", time: 0.49 + past, weight: Math.min(1, (0.62 - past) / 0.2) };
    }
    if (moves) return this.casting(moves, now, since, reveal, ring, on);
    if (ring && ring.castId !== this.slam?.castId) this.slam = { castId: ring.castId, at: now, windup: Math.max(0.1, (ring.endsAt - ring.startsAt) / 1000) };
    // The ring going early means that the slam was called off.
    if (!ring && this.slam && now < this.slam.at + this.slam.windup - 0.12) this.slam = undefined;
    const slam = this.slam && now - this.slam.at, heave = now - (game.heaves.get(id) ?? -Infinity), swing = game.swings.get(id);
    if (slam !== undefined && slam < this.slam!.windup + 0.88) return on("slam", slam < this.slam!.windup ? (slam / this.slam!.windup) * SLAM_LANDS : SLAM_LANDS + slam - this.slam!.windup, 2.12);
    if (heave < 1.6) return on("throw", heave < HEAVE ? (heave / HEAVE) * THROW_LEAVES : THROW_LEAVES + heave - HEAVE, 1.66);
    if (swing && now - swing.at < 0.7) return on(PUNCHES[swing.count % 4], now - swing.at, 0.7);
    return reveal && this.power ? on("roar", since, 1.6) : undefined;
  }
  /** Infernix and Crystalon: powers with a windup, throws in place of shots, and a second attack that may have no warning ring. */
  private casting(m: Moves, now: number, since: number, reveal: boolean, ring: Telegraph | undefined, on: (clip: string, time: number, length: number) => MotionInput["act"]): MotionInput["act"] {
    if (ring && ring.castId !== this.slam?.castId) this.slam = { castId: ring.castId, at: now, windup: Math.max(0.1, (ring.endsAt - ring.startsAt) / 1000), flare: ring.radius > 0 };
    if (!ring && this.slam && now < this.slam.at + this.slam.windup - 0.12) this.slam = undefined;
    const play = ({ clip, from = 0, lands, tail }: Move, t: number, windup: number) => {
      if (t >= windup + tail) return undefined;
      const act = on(clip, t < windup ? from + (t / windup) * (lands - from) : lands + t - windup, lands + tail);
      return act && { ...act, weight: Math.min(act.weight, t / 0.07) };
    };
    const own = this.slam && play(this.slam.flare ? m.flare ?? m.power : m.power, now - this.slam.at, this.slam.windup);
    if (own) return own;
    const heave = m.second && play(m.second, now - (this.game.heaves.get(this.id) ?? -Infinity), m.second.windup);
    if (heave) return heave;
    const swing = m.claws && this.game.swings.get(this.id);
    const span = m.clawFor ?? 0.44;
    if (swing && now - swing.at < span - 0.02) return on(m.claws![swing.count % m.claws!.length], (now - swing.at) * (m.clawRate ?? 1), span * (m.clawRate ?? 1));
    const thrown = now - (this.game.firedAt.get(this.id) ?? -Infinity);
    if (m.throws.length && thrown < m.throwFor) return { clip: m.throws[(this.game.throws.get(this.id) ?? 0) % m.throws.length], time: thrown, weight: Math.min(1, (m.throwFor - thrown) / 0.2), aims: true };
    return reveal && this.power ? on("roar", since * m.roar, 1.55 * m.roar) : undefined;
  }
  private readonly flames = new Map<string, Flame>();

  /** Fire on his head and hands. It flares while he gathers a throw and dies down with him. */
  private burn(body: Creature, now: number, dt: number, life: number, casting: boolean) {
    const hidden = this.id === this.game.avatarId && this.game.throughEyes;
    const wisp = this.flames.size === 1 && this.flames.get("Head");
    if (wisp) {
      wisp.mesh.visible = !hidden;
      const head = body.bone("Head"), at = head.getWorldPosition(A).add(D.set(0, 0.055, 0));
      wisp.mesh.position.copy(this.root.worldToLocal(at));
      wisp.update(now * 0.55, B.copy(this.velocity).multiplyScalar(-0.07).clampLength(0, 0.5), life * (0.62 + 0.1 * Math.sin(now * 2.3) + (casting ? 0.4 : 0)));
      return;
    }
    const trail = B.copy(this.velocity).multiplyScalar(-0.13), thrown = Math.exp(-(now - (this.game.firedAt.get(this.id) ?? -Infinity)) * 7), left = this.game.throws.get(this.id)! % 2 === 1;
    if (trail.length() > 0.8) trail.setLength(0.8);
    this.heat += ((casting ? 1 : 0) - this.heat) * Math.min(1, dt * 7);
    for (const [bone, f] of this.flames) {
      f.mesh.visible = bone !== "Head" || !hidden;
      const head = bone === "Head", mine = bone.startsWith("L") === left;
      f.mesh.position.copy(this.root.worldToLocal(body.bone(bone).getWorldPosition(A)));
      f.mesh.position.y += head ? 0.07 : -0.06;
      if (head) f.mesh.position.z += 0.13; // streams off the back of the skull and leaves the face bare
      f.update(now, trail, life * (head ? 1 + this.heat * 0.5 : 0.55 + this.heat * (this.slam?.flare || bone.startsWith("R") ? 1.5 : 0.3) + (mine ? thrown * 1.1 : 0)));
      if (life > 0.5 && Math.random() < dt * (head ? 9 : 5)) this.fx.emit({ at: body.bone(bone).getWorldPosition(A), count: 1, color: "#ff8a2a", size: 0.022, life: 1.1, push: D.set(0, 1.1, 0), speed: 0.35, glow: true, spread: 1.5 });
    }
  }
  private heat = 0;
  private slam?: { flare?: boolean; castId: string; at: number; windup: number };
  private rock?: THREE.Group;

  /** The piece of road in his hand until it is thrown. */
  private lift(body: Creature, now: number, alive: boolean) {
    const t = now - (this.game.heaves.get(this.id) ?? -Infinity), held = alive && t > 0.1 && t < HEAVE;
    if (t >= 0 && t < 0.12) this.fx.emit({ at: A.set(this.root.position.x, 0.1, this.root.position.z), count: 3, color: "#857c70", size: 0.3, grow: 1.2, life: 0.8, speed: 1.8, alpha: 0.35 });
    if (held && !this.rock) this.root.add((this.rock = rockMesh()));
    if (!this.rock) return;
    this.rock.visible = held;
    if (!held) return;
    const palm = body.bone("RArmPalm").getWorldPosition(A), tip = body.bone("RArmDigit32").getWorldPosition(B);
    this.rock.position.copy(this.root.worldToLocal(palm.lerp(tip, 1.4)));
    this.rock.rotation.set(t * 2, t * 1.4, 0);
    this.rock.scale.setScalar(smoothstep(t, 0.1, 0.25));
  }

  /** Knees give way, then the body falls on its back and settles. */
  private death(t: number) {
    for (const rig of [this.human, this.alien]) {
      if (!rig) continue;
      if (rig instanceof Creature) { rig.root.rotation.y = Math.PI; continue; } // has a clip for it
      const fall = t < 0 ? 0 : clamp((t - 0.1) / 0.62, 0, 1), k = fall * fall, settle = t > 0.72 ? Math.sin(Math.min(1, (t - 0.72) / 0.25) * Math.PI) * 0.045 : 0;
      rig.root.rotation.set(-(Math.PI / 2 - 0.04) * k + settle, Math.PI, 0, "YXZ");
      rig.root.position.set(0, 0.13 * k, 0);
    }
  }

  private arm(rig: Rig | Creature, dt: number, alive: boolean, scale: number) {
    const w = this.weapon.root;
    const wanted = this.pose > 0.6 || rig instanceof Creature ? 0 : 1;
    w.visible = wanted === 1;
    this.weapon.magazine.visible = !rig.magazineOut;
    if (alive) {
      // Weapon space is the rig's space, which is turned half way round.
      w.position.copy(rig.gun.position).multiplyScalar(rig.root.scale.x).applyQuaternion(rig.root.quaternion);
      w.quaternion.copy(rig.root.quaternion).multiply(rig.gun.quaternion);
      w.scale.setScalar(scale);
      this.dropSpeed = 0;
    } else if (w.position.y > 0.05) {
      this.dropSpeed += 9.8 * dt;
      w.position.y = Math.max(0.05, w.position.y - this.dropSpeed * dt);
      w.rotation.z += (Math.PI / 2 - w.rotation.z) * Math.min(1, dt * 6);
      w.rotation.x += -w.rotation.x * Math.min(1, dt * 6);
    }
  }
  private dropSpeed = 0;

  /** Called when the server reports a shot from this body. Returns where the round leaves the barrel. */
  fire(): THREE.Vector3 {
    const w = this.weapon.root;
    w.updateWorldMatrix(true, false);
    const muzzle = w.localToWorld(MUZZLE.clone());
    if (this.root.visible && w.visible) {
      this.fx.muzzle(muzzle, D.set(0, 0, 1).transformDirection(w.matrixWorld));
      this.fx.shell(w.localToWorld(A.copy(EJECTOR)), B.set(-1, 0, 0).transformDirection(w.matrixWorld));
    }
    return muzzle;
  }

  private transformEffects(dt: number, s: { charging: boolean; gathering: number; since: number; reveal: boolean; x: number; z: number }) {
    const { fx } = this, at = (r: number, h: number, turn: number) => A.set(s.x + Math.cos(turn) * r, h, s.z + Math.sin(turn) * r);
    const beat = (rate: number) => { this.sparkle += dt * rate; const n = Math.floor(this.sparkle); this.sparkle -= n; return Math.min(n, 12); };
    if (s.charging) {
      // Energy spirals in from the ground and tightens around the body.
      const color = "#" + this.uniforms.uEdge.value.getHexString();
      for (let n = beat(90 + s.gathering * 120); n > 0; n--) {
        const turn = Math.random() * Math.PI * 2, r = 1.5 - s.gathering * 0.9;
        const p = at(r, Math.random() * 1.9, turn);
        fx.emit({ at: p, count: 1, color, size: 0.05, life: 0.45, push: B.set(s.x - p.x - Math.sin(turn), 0.9, s.z - p.z + Math.cos(turn)).multiplyScalar(1.6), glow: true, drag: 0.4 });
      }
      return;
    }
    if (!this.power || s.since > CHANGE + 0.35) return;
    const { spread, glow, weight } = SPECIES[this.power], k = s.since / CHANGE;
    if (s.since < dt * 1.5 && s.reveal) fx.emit({ at: at(0, 1.1, 0), count: 1, color: glow, size: 1.6, grow: 5, life: 0.16, glow: true, alpha: 0.55 });
    for (let n = beat(spread === 1 ? 70 : 150); n > 0 && k < 1.15; n--) {
      const turn = Math.random() * Math.PI * 2, h = Math.random() * 1.9;
      if (spread === 0) fx.emit({ at: at(0.35 + Math.random() * 0.3, h, turn), count: 2, color: Math.random() < 0.4 ? "#fff1d6" : glow, size: 0.045, life: 0.16, speed: 3.8, glow: true });
      else if (spread === 1) {
        fx.emit({ at: at(0.45, k * 1.8 * Math.random(), turn), count: 1, color: "#1b2c3a", size: 0.35, grow: 0.7, life: 0.9, speed: 0.25, push: B.set(-Math.sin(turn), 0.4, Math.cos(turn)), alpha: 0.3 });
        if (Math.random() < 0.3) fx.emit({ at: at(0.4, h, turn), count: 1, color: glow, size: 0.05, life: 0.8, push: B.set(0, 0.5, 0), glow: true });
      } else if (spread === 2) fx.emit({ at: at(0.5, h, turn), count: 1, color: glow, size: 0.05, life: 0.22, push: B.set(-Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(9), glow: true, drag: 0.2 });
      else {
        fx.emit({ at: at(0.55, 0.02, turn), count: 1, color: "#3a3634", size: 0.09, life: 0.6, push: B.set(-Math.cos(turn) * 0.8, 3.2, -Math.sin(turn) * 0.8), gravity: 4, alpha: 1 });
        if (Math.random() < 0.25) fx.emit({ at: at(0.4, h, turn), count: 1, color: glow, size: 0.06, life: 0.4, speed: 0.6, glow: true });
      }
    }
    // The finished form plants its feet.
    if (s.reveal && s.since >= CHANGE * 0.62 && s.since - dt < CHANGE * 0.62) {
      fx.emit({ at: at(0, 0.08, 0), count: 8 + Math.round(weight * 26), color: "#857c70", size: 0.3, grow: 1.4, life: 0.9, speed: 1.2 + weight * 2.6, alpha: 0.35 });
      playLand(0.4 + weight * 0.6);
    }
  }

  private cloak(opacity: number, now: number) {
    const cloaked = opacity < 100, u = this.uniforms;
    u.uCloak.value += ((cloaked ? 1 : 0) - u.uCloak.value) * 0.12;
    if (u.uCloak.value < 0.01 && !cloaked) u.uCloak.value = 0;
    const active = u.uCloak.value > 0;
    // The shimmer keeps a cloaked player faintly noticeable.
    const alpha = 1 - u.uCloak.value * (1 - Math.min(opacity, 30) / 100 - Math.sin(now * 9) * 0.06);
    for (const rig of [this.human, this.alien]) for (const mesh of rig?.meshes ?? []) {
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (m.transparent !== active) { m.transparent = active; m.needsUpdate = true; }
      m.opacity = active ? alpha : 1;
      // Cut-out edges are judged after fading, so the limit has to fade too or nothing would be left.
      if (m.alphaTest > 0) m.alphaTest = 0.5 * m.opacity;
      mesh.castShadow = !active;
      mesh.receiveShadow = true;
    }
    if (active) this.weapon.root.visible = false;
  }

  /** Where something thrown leaves the hand. */
  palm(left: boolean): THREE.Vector3 {
    const at = new THREE.Vector3();
    if (this.alien instanceof Creature) this.alien.bone(left ? "LArmDigit21" : "RArmDigit21").getWorldPosition(at);
    else this.root.getWorldPosition(at).setY(this.root.position.y + 1.4);
    return at;
  }

  dispose() {
    for (const [mesh, own] of this.own) mesh.material = own.material;
    this.become(undefined, 0);
    for (const m of new Set(this.human.meshes.map((x) => x.material as THREE.Material))) m.dispose();
  }
}

/** One attack: its clip, the part of it to use, the second at which it takes effect, and how long it runs on. */
interface Move { clip: string; from?: number; lands: number; tail: number }
interface Moves {
  power: Move;
  /** For a power with a warning ring, where there are two. */
  flare?: Move;
  second?: Move & { windup: number };
  /** Clips for thrown shots, in turn, and how long the arm stays up. */
  throws: string[]; throwFor: number;
  /** Clips for strikes, in turn. */
  claws?: string[]; clawFor?: number; clawRate?: number;
  /** Speed of the clip played while transforming. */
  roar: number;
}
const MOVES: Partial<Record<AlienPowerId, Moves>> = {
  KILNBACK: { power: { clip: "cast", lands: 0.54, tail: 0.75 }, flare: { clip: "flare", lands: 0.875, tail: 0.75 }, throws: ["bolt_r", "bolt_l"], throwFor: 0.6, roar: 1 },
  DIAMONDHEAD: { power: { clip: "wall", from: 0.72, lands: 1.17, tail: 0.75 }, second: { clip: "swing", from: 0.3, lands: 0.62, tail: 0.7, windup: 0.3 }, throws: ["lance"], throwFor: 0.75, roar: 1.6 },
  XLR8: { power: { clip: "dash", lands: 0.09, tail: 0.32 }, second: { clip: "cut", lands: 0.19, tail: 0.5, windup: 0.18 }, throws: [], throwFor: 0, claws: ["claw_r", "claw_l"], roar: 1 },
  GHOSTFREAK: { power: { clip: "hide", lands: 0.4, tail: 0.55 }, second: { clip: "phase", lands: 0.36, tail: 0.92, windup: 0.35 }, throws: [], throwFor: 0, claws: ["grasp_r", "grasp_l"], clawFor: 0.7, roar: 1 },
  FEEDBACK: { power: { clip: "pulse", lands: 0.82, tail: 0.6 }, second: { clip: "deploy", lands: 0.42, tail: 0.5, windup: 0.4 }, throws: ["arc_r", "arc_l"], throwFor: 0.5, roar: 1 },
  CANNONBOLT: { power: { clip: "curl", lands: 0.5, tail: 0.3 }, second: { clip: "leap", lands: 0.35, tail: 0.3, windup: 0.35 }, throws: [], throwFor: 0, claws: ["ram_l", "ram_r"], clawFor: 0.85, roar: 1 },
  VORAX: { power: { clip: "roar", lands: 0.56, tail: 0.95 }, second: { clip: "grab", lands: 0.25, tail: 0.3, windup: 0.25 }, throws: [], throwFor: 0, claws: ["rake_ur", "rake_ll", "rake_ul", "rake_lr"], clawFor: 0.46, clawRate: 1.4, roar: 1 },
};

/** The marsh light in Hollowmere's open skull. */
const WISP = [["Head", 0.3, 0.42]] as const;

/** Where Infernix burns: the bone, and the width and height of the flame. */
const FIRE = [["Head", 0.78, 0.8], ["LArmPalm", 0.4, 0.56], ["RArmPalm", 0.4, 0.56]] as const;

/** Seconds Vorax keeps hold of someone before the throw, as on the server. */
const HOLD = 0.85;
/** A whole number of events for a rate that is seldom whole. */
const beatOf = (n: number) => Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
/** Seconds into their clips at which the slam lands and the boulder leaves the hand, and the server's windup for the latter. */
const SLAM_LANDS = 1.29, THROW_LEAVES = 0.77, HEAVE = 0.7;
/** Upper right, lower left, upper left, lower right. */
const PUNCHES = ["punch_ur", "punch_ll", "punch_ul", "punch_lr"];

/** Seconds a punch takes to draw back, land and settle. */
const SWING = 0.6;
/** Draws one fist back, then drives it through with the whole trunk behind it. */
function punch(t: number, left: boolean): Pose {
  const back = smoothstep(t, 0, 0.14), hit = smoothstep(t, 0.15, 0.27), ease = smoothstep(t, 0.36, SWING), k = back - hit * 2;
  const s = left ? 1 : -1, reach = 0.35 - 0.55 * back + 1.15 * hit - 0.55 * ease;
  const fist: Pose["left"] = [s * (0.42 + 0.12 * back - 0.42 * hit), 1.28 + 0.1 * back + 0.02 * hit, reach], guard: Pose["left"] = [-s * 0.3, 1.32, 0.42 - 0.25 * hit];
  return { left: left ? fist : guard, right: left ? guard : fist, lean: 0.12 - 0.12 * back + 0.35 * hit - 0.2 * ease, sink: 0.05 + 0.07 * hit, twist: s * 0.5 * k * (1 - ease) };
}

/** Curled around the core while it wakes. */
const GATHER = { left: [0.13, 1.12, 0.26] as [number, number, number], right: [-0.13, 1.08, 0.26] as [number, number, number], lean: 0.42, sink: 0.14 };

export function Avatar({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const body = useMemo(() => new Body(id, game, fx), [id, game, fx]);
  useEffect(() => {
    game.bodies.set(id, body);
    return () => { game.bodies.delete(id); body.dispose(); };
  }, [body, game, id]);
  useFrame(({ camera }, dt) => body.update(Math.min(dt, 0.1), camera));
  return <primitive object={body.root} />;
}
