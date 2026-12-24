import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ARENA_HALF, BODY_HEIGHT, CROUCH_BODY_HEIGHT, CROUCH_EYE_HEIGHT, EYE_HEIGHT, OBSTACLES, rayBody, rayWall, rayWorld, type AlienPowerId, type Vec3,
} from "@last16/shared";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RARITY_COLORS, type Game, type NearbyBox, type Pulse, type Reveal, type Telegraph, type Tracer } from "./game";
import { playStep } from "./sound";

const ELECTRIC = "#5fd4ff";
const ALIEN_COLORS: Record<AlienPowerId, string> = {
  FEEDBACK: ELECTRIC, GHOSTFREAK: "#c9b8ff", XLR8: "#3d8bff", DIAMONDHEAD: "#4fe3c1",
};
const BOX_COLORS = { DORMANT: "#a9d8ff", UNSTABLE: "#ff9a3c", SIGNAL: "#ffe45c" } as const;
const TRACER_UP = new THREE.Vector3(0, 1, 0);
const INPUT_INTERVAL = 1 / 30;
const damp = THREE.MathUtils.damp;

export function Scene({ game }: { game: Game }) {
  return (
    <Canvas shadows camera={{ fov: 65, position: [0, 6, 12] }}>
      <color attach="background" args={["#141b2d"]} />
      <fog attach="fog" args={["#141b2d", 45, 130]} />
      <hemisphereLight args={["#d5e2ff", "#5b6478", 2.6]} />
      <directionalLight position={[36, 60, 24]} intensity={2.6} color="#fff1dc" castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-70} shadow-camera-right={70}
        shadow-camera-top={70} shadow-camera-bottom={-70} shadow-camera-far={140} />
      <Arena />
      <Entities game={game} />
      <Controls game={game} />
    </Canvas>
  );
}

function Arena() {
  const size = ARENA_HALF * 2;
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size, size]} />
        <meshStandardMaterial color="#39445c" roughness={0.95} />
      </mesh>
      <gridHelper args={[size, size / 2, "#56698f", "#445272"]} position-y={0.01} />
      {OBSTACLES.map((o, i) => (
        <mesh key={i} position={[o.x, o.h / 2, o.z]} castShadow receiveShadow>
          <boxGeometry args={[o.w, o.h, o.d]} />
          <meshStandardMaterial color={o.h > 1.5 ? "#5a6784" : "#9a7650"} roughness={0.85} />
        </mesh>
      ))}
    </>
  );
}

/** Re-renders only when something appears or disappears; motion is applied per frame. */
function Entities({ game }: { game: Game }) {
  const [, refresh] = useState("");
  const { state } = game.room;
  const boxes = game.boxes();
  useFrame(() =>
    refresh([
      ...(state.avatars?.keys() ?? []), "|", ...game.boxes().map((b) => b.id), "|", ...(state.barriers?.keys() ?? []), "|",
      ...game.telegraphs.keys(), "|", ...game.pulses.keys(), "|", ...game.tracers.keys(), "|", ...game.reveals.keys(),
    ].join()),
  );
  return (
    <>
      {[...(state.avatars?.keys() ?? [])].map((id) => <Avatar key={id} id={id} game={game} />)}
      {boxes.map((b) => <CoreBox key={b.id} box={b} />)}
      {[...(state.barriers?.keys() ?? [])].map((id) => <Barrier key={id} id={id} game={game} />)}
      {[...game.telegraphs.values()].filter((t) => t.radius > 0).map((t) => <TelegraphRing key={t.castId} t={t} game={game} />)}
      {[...game.pulses.values()].map((p) => <PulseWave key={p.castId} p={p} />)}
      {[...game.tracers.values()].map((t) => <TracerLine key={t.id} t={t} />)}
      {[...game.reveals.values()].map((r) => <RevealBeam key={r.avatarId} r={r} game={game} />)}
    </>
  );
}

function Avatar({ id, game }: { id: string; game: Game }) {
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const core = useRef<THREE.Mesh>(null!);
  const sparks = useRef<THREE.Group>(null!);
  const placed = useRef(false);
  const stride = useRef(0);
  const [power, setPower] = useState<AlienPowerId>();
  const mine = id === game.avatarId;
  const color = power ? ALIEN_COLORS[power] : "#ffffff";

  useFrame(({ clock }, dt) => {
    const a = game.room.state.avatars.get(id);
    if (!a) return;
    setPower(game.shownPower(id));
    const g = root.current, now = game.serverNow(), t = clock.elapsedTime;
    if (!placed.current || Math.hypot(a.x - g.position.x, a.z - g.position.z) > 4) {
      g.position.set(a.x, 0, a.z);
      placed.current = true;
    }
    const x = damp(g.position.x, a.x, 18, dt), z = damp(g.position.z, a.z, 18, dt);
    stride.current += Math.hypot(x - g.position.x, z - g.position.z);
    g.position.x = x;
    g.position.z = z;
    if (stride.current > 2.1) {
      stride.current = 0;
      const me = game.me, away = me && !mine ? Math.hypot(me.x - x, me.z - z) : 12;
      if (a.alive) playStep((a.noise / 100) * Math.max(0, 1 - away / 22));
    }
    const yaw = mine ? game.yaw : a.yaw;
    g.rotation.y += Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y)) * Math.min(1, dt * 15);
    g.rotation.x = damp(g.rotation.x, a.alive ? 0 : -Math.PI / 2, 10, dt);
    body.current.scale.y = damp(body.current.scale.y, a.crouching ? CROUCH_BODY_HEIGHT / BODY_HEIGHT : 1, 14, dt);

    const charging = a.windupEndsAt > now;
    core.current.visible = power !== undefined && a.alive;
    (core.current.material as THREE.MeshStandardMaterial).emissiveIntensity = charging ? 5 + Math.sin(t * 50) * 2 : 1.4 + a.level * 0.6 + Math.sin(t * 3) * 0.3;
    core.current.scale.setScalar(charging ? 1.5 : 1);
    sparks.current.visible = a.alive && a.jammedUntil > now;
    sparks.current.rotation.set(t * 9, t * 13, 0);

    // The shimmer keeps a cloaked player faintly noticeable.
    const cloaked = a.opacity < 100, opacity = cloaked ? a.opacity / 100 + Math.sin(t * 9) * 0.06 : 1;
    body.current.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.MeshStandardMaterial;
      if (m.transparent !== cloaked) {
        m.transparent = cloaked;
        m.needsUpdate = true;
      }
      m.opacity = opacity;
      o.castShadow = !cloaked;
    });
  });

  return (
    <group ref={root}>
      <group ref={body}>
        <mesh position-y={1.05} castShadow>
          <capsuleGeometry args={[0.32, 0.6, 6, 14]} />
          <meshStandardMaterial color={mine ? "#4d7f63" : "#8b5a5a"} roughness={0.7} />
        </mesh>
        <mesh position-y={1.72} castShadow>
          <sphereGeometry args={[0.21, 18, 14]} />
          <meshStandardMaterial color={power === "GHOSTFREAK" ? "#d9d5e8" : power === "DIAMONDHEAD" ? "#8ff0da" : "#d2a889"} />
        </mesh>
        {[-0.15, 0.15].map((x) => (
          <mesh key={x} position={[x, 0.3, 0]} castShadow>
            <capsuleGeometry args={[0.11, 0.4, 4, 8]} />
            <meshStandardMaterial color="#29303f" />
          </mesh>
        ))}
        <mesh position={[0.34, 1.2, -0.38]} castShadow>
          <boxGeometry args={[0.09, 0.13, 0.62]} />
          <meshStandardMaterial color="#1c2230" roughness={0.4} metalness={0.5} />
        </mesh>
        <mesh ref={core} position={[0, 1.22, -0.31]}>
          <icosahedronGeometry args={[0.11, 1]} />
          <meshStandardMaterial color={color} emissive={color} toneMapped={false} />
        </mesh>
        {power && <AlienParts power={power} color={color} />}
      </group>
      <group ref={sparks} position-y={1.1}>
        <mesh>
          <icosahedronGeometry args={[0.85, 1]} />
          <meshBasicMaterial color={ELECTRIC} wireframe transparent opacity={0.55} />
        </mesh>
      </group>
    </group>
  );
}

/** Small additions that make each alien recognisable while keeping the human outline. */
function AlienParts({ power, color }: { power: AlienPowerId; color: string }) {
  const glow = (intensity: number) => <meshStandardMaterial color={color} emissive={color} emissiveIntensity={intensity} />;
  switch (power) {
    case "FEEDBACK":
      return <>{[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.13, 1.95, 0.05]} rotation={[0.5, 0, -s * 0.35]}><coneGeometry args={[0.035, 0.42, 6]} />{glow(1.2)}</mesh>
          <mesh position={[s * 0.4, 0.95, 0]}><sphereGeometry args={[0.1, 10, 10]} />{glow(1.5)}</mesh>
        </group>
      ))}</>;
    case "GHOSTFREAK":
      return <>
        <mesh position={[0, 1.74, -0.17]}><sphereGeometry args={[0.075, 12, 12]} />{glow(2.5)}</mesh>
        <mesh position={[0, 0.72, 0]}><coneGeometry args={[0.52, 1.1, 9, 1, true]} /><meshStandardMaterial color="#77728f" side={THREE.DoubleSide} /></mesh>
      </>;
    case "XLR8":
      return <>
        <mesh position={[0, 1.76, 0.12]} rotation-x={1.9}><coneGeometry args={[0.2, 0.55, 10]} /><meshStandardMaterial color="#14223f" /></mesh>
        <mesh position={[0, 1.74, -0.13]}><boxGeometry args={[0.3, 0.07, 0.16]} />{glow(2)}</mesh>
        <mesh position={[0, 0.72, 0.5]} rotation-x={1.9}><coneGeometry args={[0.1, 0.8, 8]} />{glow(0.5)}</mesh>
      </>;
    case "DIAMONDHEAD":
      return <>{[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.34, 1.5, 0.08]} rotation={[0.3, 0, -s * 0.6]} castShadow><coneGeometry args={[0.12, 0.6, 4]} />{glow(0.5)}</mesh>
          <mesh position={[s * 0.38, 0.95, 0]} castShadow><octahedronGeometry args={[0.15]} />{glow(0.5)}</mesh>
        </group>
      ))}
        <mesh position={[0, 1.98, 0.02]}><coneGeometry args={[0.1, 0.3, 4]} />{glow(0.5)}</mesh>
      </>;
  }
}

function CoreBox({ box }: { box: NearbyBox }) {
  const crystal = useRef<THREE.Mesh>(null!);
  const color = BOX_COLORS[box.kind];
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    crystal.current.rotation.y = t;
    crystal.current.position.y = 1.05 + Math.sin(t * 2) * 0.07;
    const flicker = box.kind === "UNSTABLE" ? Math.sin(t * 23) * Math.sin(t * 7) : Math.sin(t * 2);
    (crystal.current.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.6 + flicker * 0.8;
  });
  return (
    <group position={[box.x, 0, box.z]}>
      <mesh position-y={0.3} castShadow>
        <cylinderGeometry args={[0.5, 0.65, 0.6, 6]} />
        <meshStandardMaterial color="#2a3245" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position-y={0.62}>
        <torusGeometry args={[0.42, 0.04, 6, 6]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} />
      </mesh>
      <mesh ref={crystal}>
        <octahedronGeometry args={[0.24]} />
        <meshStandardMaterial color={color} emissive={color} />
      </mesh>
      {(box.kind === "SIGNAL" || box.personal) && (
        <mesh position-y={15}>
          <cylinderGeometry args={[0.18, 0.18, 30, 10, 1, true]} />
          <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

function Barrier({ id, game }: { id: string; game: Game }) {
  const face = useRef<THREE.MeshStandardMaterial>(null!);
  const b = game.room.state.barriers.get(id);
  useFrame(() => {
    const live = game.room.state.barriers.get(id);
    if (live && face.current) face.current.opacity = 0.25 + 0.45 * (live.health / live.maxHealth);
  });
  if (!b) return null;
  const shards = Math.round(b.width / 0.5), color = ALIEN_COLORS.DIAMONDHEAD;
  return (
    <group position={[b.x, 0, b.z]} rotation-y={b.yaw}>
      <mesh position-y={b.height / 2}>
        <boxGeometry args={[b.width, b.height, 0.1]} />
        <meshStandardMaterial ref={face} color={color} emissive={color} emissiveIntensity={0.35} transparent roughness={0.1} />
      </mesh>
      {Array.from({ length: shards }, (_, i) => (
        <mesh key={i} position={[(i + 0.5) * (b.width / shards) - b.width / 2, 0.3, 0]} rotation-y={i} castShadow>
          <coneGeometry args={[0.24, 0.7 + (i % 3) * 0.35, 4]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.3} />
        </mesh>
      ))}
    </group>
  );
}

function TracerLine({ t }: { t: Tracer }) {
  const from = new THREE.Vector3(t.from.x, t.from.y - 0.25, t.from.z), to = new THREE.Vector3(t.to.x, t.to.y, t.to.z);
  const along = to.clone().sub(from), length = along.length();
  if (length < 0.01) return null;
  return (
    <mesh position={from.clone().add(to).multiplyScalar(0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(TRACER_UP, along.normalize())}>
      <cylinderGeometry args={[0.02, 0.02, length, 5]} />
      <meshBasicMaterial color="#fff0b0" transparent opacity={0.8} toneMapped={false} />
    </mesh>
  );
}

/** Coloured column that tells everyone nearby how rare the core was. */
function RevealBeam({ r, game }: { r: Reveal; game: Game }) {
  const group = useRef<THREE.Group>(null!);
  const beam = useRef<THREE.MeshBasicMaterial>(null!);
  useFrame(() => {
    const a = game.room.state.avatars.get(r.avatarId);
    if (a) group.current.position.set(a.x, 0, a.z);
    const k = THREE.MathUtils.clamp((performance.now() - r.startedAt) / (r.endsAt - r.startedAt), 0, 1);
    group.current.rotation.y = k * 8;
    group.current.scale.set(1 + k, 1, 1 + k);
    beam.current.opacity = 0.5 * (1 - k);
  });
  return (
    <group ref={group}>
      <mesh position-y={10}>
        <cylinderGeometry args={[0.9, 0.9, 20, 6, 1, true]} />
        <meshBasicMaterial ref={beam} color={RARITY_COLORS[r.rarity]} transparent side={THREE.DoubleSide} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Shows the exact danger area on the ground while the pulse charges. Follows the caster. */
function TelegraphRing({ t, game }: { t: Telegraph; game: Game }) {
  const group = useRef<THREE.Group>(null!);
  const fill = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const a = game.room.state.avatars.get(t.avatarId);
    if (a) group.current.position.set(a.x, 0.04, a.z);
    const progress = (game.serverNow() - t.startsAt) / Math.max(1, t.endsAt - t.startsAt);
    fill.current.scale.setScalar(THREE.MathUtils.clamp(progress, 0.01, 1));
  });
  return (
    <group ref={group} rotation-x={-Math.PI / 2}>
      <mesh>
        <ringGeometry args={[t.radius - 0.15, t.radius, 72]} />
        <meshBasicMaterial color="#ffd257" transparent opacity={0.95} depthWrite={false} />
      </mesh>
      <mesh ref={fill}>
        <circleGeometry args={[t.radius, 72]} />
        <meshBasicMaterial color={ELECTRIC} transparent opacity={0.22} depthWrite={false} />
      </mesh>
    </group>
  );
}

function PulseWave({ p }: { p: Pulse }) {
  const mesh = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const k = Math.min(1, (performance.now() - p.bornAt) / 450);
    mesh.current.scale.setScalar(Math.max(0.01, p.radius * (1 - (1 - k) ** 3)));
    (mesh.current.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k);
  });
  return (
    <mesh ref={mesh} position={[p.x, 0, p.z]}>
      <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshBasicMaterial color={ELECTRIC} transparent side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

/** The point under the crosshair, ignoring anything between the camera and the player. */
function crosshairTarget(game: Game, camera: THREE.Camera, skip: number): Vec3 {
  const dir = camera.getWorldDirection(new THREE.Vector3());
  const start = camera.position.clone().addScaledVector(dir, skip);
  let reach = rayWorld(start, dir, 80);
  for (const [id, a] of game.room.state.avatars.entries()) {
    if (id === game.avatarId || !a.alive) continue;
    reach = Math.min(reach, rayBody(start, dir, a, a.crouching ? CROUCH_BODY_HEIGHT : BODY_HEIGHT) ?? reach);
  }
  for (const b of game.room.state.barriers.values()) reach = Math.min(reach, rayWall(start, dir, b) ?? reach);
  return start.addScaledVector(dir, reach);
}

function Controls({ game }: { game: Game }) {
  const { gl, camera } = useThree();
  const keys = useRef(new Set<string>());
  const pitch = useRef(0.12);
  const trigger = useRef({ held: false, tapped: false });
  const sinceSend = useRef(0);
  const focus = useRef(new THREE.Vector3());

  /** Movement on the ground, relative to where the player looks. */
  const heading = useRef(() => {
    const k = (code: string) => (keys.current.has(code) ? 1 : 0);
    const forward = k("KeyW") - k("KeyS"), right = k("KeyD") - k("KeyA");
    const sin = Math.sin(game.yaw), cos = Math.cos(game.yaw);
    return { x: -sin * forward + cos * right, z: -cos * forward - sin * right };
  }).current;

  useEffect(() => {
    const canvas = gl.domElement;
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return;
      keys.current.add(e.code);
      if (e.code === "KeyQ") game.castAbility(heading());
      if (e.code === "KeyE") game.openNearbyBox();
      if (e.code === "KeyR") game.reload();
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const release = () => {
      keys.current.clear();
      trigger.current.held = false;
    };
    const press = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (document.pointerLockElement === canvas) trigger.current = { held: true, tapped: true };
      else void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    };
    const lift = () => { trigger.current.held = false; };
    const look = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      game.yaw -= e.movementX * 0.0025;
      pitch.current = THREE.MathUtils.clamp(pitch.current + e.movementY * 0.002, -0.7, 1.2);
    };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", release);
    addEventListener("mousemove", look);
    addEventListener("mouseup", lift);
    canvas.addEventListener("mousedown", press);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("blur", release);
      removeEventListener("mousemove", look);
      removeEventListener("mouseup", lift);
      canvas.removeEventListener("mousedown", press);
    };
  }, [game, gl, heading]);

  useFrame((_, dt) => {
    const me = game.me;
    if (!me) return;
    if (!me.alive && document.pointerLockElement) document.exitPointerLock();
    const eye = me.crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT;
    const f = focus.current;
    if (Math.hypot(me.x - f.x, me.z - f.z) > 4) f.set(me.x, eye, me.z);
    f.set(damp(f.x, me.x, 18, dt), damp(f.y, eye + 0.25, 14, dt), damp(f.z, me.z, 18, dt));

    // Over the right shoulder, pulled in if a wall is behind the player.
    camera.rotation.set(-pitch.current, game.yaw, 0, "YXZ");
    const offset = new THREE.Vector3(0.75, 0.15, 4.2).applyEuler(camera.rotation);
    const wanted = offset.length(), back = offset.clone().divideScalar(wanted);
    const distance = Math.max(0.4, Math.min(wanted, rayWorld(f, back, wanted) - 0.25));
    camera.position.copy(f).addScaledVector(back, distance);

    sinceSend.current += dt;
    if (sinceSend.current < INPUT_INTERVAL || !game.room.connection.isOpen) return;
    sinceSend.current = 0;
    const { x, z } = heading();
    const fire = trigger.current.held || trigger.current.tapped;
    trigger.current.tapped = false;
    const target = fire ? crosshairTarget(game, camera, distance) : undefined;
    game.room.send("input", {
      mx: x, mz: z, yaw: game.yaw,
      sprint: keys.current.has("ShiftLeft"), crouch: keys.current.has("KeyC"), fire,
      aim: target && { x: target.x - me.x, y: target.y - eye, z: target.z - me.z },
    });
  });
  return null;
}
