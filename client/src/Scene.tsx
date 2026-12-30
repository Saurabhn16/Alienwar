import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ARENA_HALF, bodySize, CROUCH_EYE_HEIGHT, EYE_HEIGHT, rayBody, rayWall, rayWorld, type AlienPowerId, type Vec3,
} from "@last16/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { assets } from "./assets";
import { Avatar } from "./character/Avatar";
import { warmupMeshes } from "./character/materials";
import { Backstage, picture } from "./character/stage";
import { SPECIES } from "./character/species";
import { Effects } from "./fx";
import { GroundingPass } from "./post";
import { RARITY_COLORS, type Game, type NearbyBox, type Pulse, type Reveal, type Telegraph } from "./game";
import { City } from "./world/City";
import { random } from "./world/builder";
import { CRYSTALS, crystalMaterial } from "./world/crystal";
import { rockMesh } from "./world/kit";

const BOX_COLORS = { DORMANT: "#a9d8ff", UNSTABLE: "#ff9a3c", SIGNAL: "#ffe45c" } as const;
const PULSE_COLOR = SPECIES.FEEDBACK.glow, WALL_COLOR = SPECIES.DIAMONDHEAD.glow, SLAM_COLOR = SPECIES.TOLLGAR.glow, FIRE_COLOR = SPECIES.KILNBACK.glow;
/** Deeper than the glow, because overlapping particles add up towards white. */
const FIRE_PARTICLE = "#e2430a";
/** Must match the speed the server flies it at. */
const FIREBALL_SPEED = 20, BOULDER_SPEED = 20, EMBER_SPEED = 42, BLADE_SPEED = 30;
/** Phones get lighter graphics to stay smooth. */
const SMALL_DEVICE = matchMedia("(pointer: coarse)").matches;
const INPUT_INTERVAL = 1 / 30;
const HAZE = "#a39a8c";
/** Low, and shining down the main street, so that its houses throw long shadows across it. */
const SUN = new THREE.Vector3(62, 33, 21);
/** Turns the sky so that its own sun stands where the light comes from. */
const SKY_TURN = new THREE.Euler(0, 0.3, 0);
const { damp, clamp, smoothstep } = THREE.MathUtils;

export function Scene({ game, onReady }: { game: Game; onReady: () => void }) {
  return (
    <Canvas shadows={{ type: THREE.PCFShadowMap }} dpr={1} camera={{ fov: 62, near: 0.08, far: 320, position: [0, 6, 12] }}
      gl={{ antialias: SMALL_DEVICE, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.96 }}>
      <Atmosphere game={game} />
      <City />
      <Entities game={game} />
      <Controls game={game} />
      <Warmup onReady={onReady} />
      <Backstage />
      <Picture />
    </Canvas>
  );
}

/** Set while the graphics card cannot keep up at full resolution. */
let strained = false;
/** False while shaders are being built and nothing is drawn yet. */
let prepared = false;

/** The photographed sky, sharper than the one that gives light. It drifts, and sinks into the haze that swallows the far houses. */
function skyDome(clouds: THREE.Texture) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(280, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: clouds }, haze: { value: new THREE.Color(HAZE) }, turn: { value: 0 } },
    vertexShader: "varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}",
    // Compressed pictures are stored top row first. The derivative of the angle jumps at the seam, so the detail level is given.
    fragmentShader: `uniform sampler2D map;uniform vec3 haze;uniform float turn;varying vec3 vDir;
      void main(){vec3 d=normalize(vDir);vec2 uv=vec2(atan(d.z,d.x)/6.28318+.5+turn,.5-asin(clamp(d.y,.004,1.))/3.14159);
      vec3 c=textureLod(map,uv,0.).rgb;c=c*c*1.5+c*.35;gl_FragColor=vec4(mix(haze,c,smoothstep(-.02,.26,d.y)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 1; // after what is solid, so that only the open sky is painted
  mesh.onBeforeRender = () => { (mesh.material as THREE.ShaderMaterial).uniforms.turn.value = SKY_TURN.y / (Math.PI * 2) + ((performance.now() / 1000) * 0.00012) % 1; };
  return mesh;
}

/** Low sun through dust. Only the area around the player is given shadows, so they stay sharp. */
function Atmosphere({ game }: { game: Game }) {
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null!);
  useEffect(() => {
    const { sky, clouds } = assets();
    scene.environment = sky;
    const dome = skyDome(clouds);
    scene.add(dome);
    scene.environmentRotation.copy(SKY_TURN);
    scene.environmentIntensity = 0.62;
    scene.fog = new THREE.FogExp2(HAZE, 0.0088);
    return () => { scene.remove(dome); dome.geometry.dispose(); (dome.material as THREE.Material).dispose(); scene.environment = scene.fog = null; };
  }, [scene]);
  const reach = SMALL_DEVICE ? 26 : 38, size = SMALL_DEVICE ? 1024 : 2048;
  const odd = useRef(false);
  useFrame(({ gl }) => {
    const me = game.me, l = sun.current;
    if (!me) return;
    // A struggling card draws the shadows every other frame. The sun may only move when they are drawn, or they would swim.
    odd.current = !odd.current;
    gl.shadowMap.autoUpdate = false;
    if (strained && odd.current) return;
    gl.shadowMap.needsUpdate = true;
    // Moves in whole shadow pixels, which keeps edges from crawling.
    const grid = (reach * 2) / size * 8, x = Math.round(me.x / grid) * grid, z = Math.round(me.z / grid) * grid;
    l.target.position.set(x, 0, z);
    l.position.set(x + SUN.x, SUN.y, z + SUN.z);
    l.target.updateMatrixWorld();
  });
  return (
    <>
      <directionalLight ref={sun} intensity={5.2} color="#ffc98f" castShadow shadow-mapSize={[size, size]} shadow-bias={-0.0004} shadow-normalBias={0.035} shadow-radius={2.5}
        shadow-camera-left={-reach} shadow-camera-right={reach} shadow-camera-top={reach} shadow-camera-bottom={-reach} shadow-camera-near={1} shadow-camera-far={150} />
      <hemisphereLight args={["#9fb4cc", "#5a4c3a", 0.22]} />
    </>
  );
}

/**
 * Draws the soldier once, too small to see, while the player is joining. The aliens follow in `Backstage`. It goes through the real render because shaders depend on the lights and the target.
 */
function Warmup({ onReady }: { onReady: () => void }) {
  const { scene } = useThree();
  const frames = useRef(0);
  const bodies = useMemo(() => { const g = warmupMeshes("soldier"); g.scale.setScalar(1e-4); return g; }, []);
  useEffect(() => {
    frames.current = 0;
    scene.add(bodies);
    return () => {
      scene.remove(bodies);
      // Kept until now: disposing of a material throws away its compiled shader.
      for (const o of bodies.children) ((o as THREE.Mesh).material as THREE.Material).dispose();
    };
  }, [scene, bodies]);
  useFrame(() => { if (prepared && ++frames.current === 4) { scene.remove(bodies); onReady(); } });
  return null;
}

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uTexel: { value: new THREE.Vector2(1e-3, 1e-3) } },
  vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  // Sharpens what scaling has softened, then cool shadows, warm highlights, slightly drained colour, soft vignette and a little grain.
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime;uniform vec2 uTexel;varying vec2 vUv;
    void main(){vec3 c=texture2D(tDiffuse,vUv).rgb,a=texture2D(tDiffuse,vUv+vec2(uTexel.x,0)).rgb,b=texture2D(tDiffuse,vUv-vec2(uTexel.x,0)).rgb,d=texture2D(tDiffuse,vUv+vec2(0,uTexel.y)).rgb,e=texture2D(tDiffuse,vUv-vec2(0,uTexel.y)).rgb;
    vec3 lo=min(c,min(min(a,b),min(d,e))),hi=max(c,max(max(a,b),max(d,e)));c=clamp(c+(c*4.-a-b-d-e)*.22,lo,hi);
    float l=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(l),c,.93);c+=mix(vec3(-.010,.001,.014),vec3(.016,.006,-.016),smoothstep(.12,.7,l));c=mix(c,c*c*(3.-2.*c),.34);
    vec2 f=vUv-.5;c*=1.-dot(f,f)*.55;
    c+=(fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5453)-.5)*.02;gl_FragColor=vec4(c,1.);}`,
};

/** Draws the final image, and lowers the resolution when the graphics card cannot keep up. */
function Picture() {
  const { gl, scene, camera, size } = useThree();
  const scale = useRef(Math.min(devicePixelRatio, SMALL_DEVICE ? 1.25 : 1.5));
  const timing = useRef({ frames: 0, time: 0, calm: 0 });
  const composer = useMemo(() => {
    if (SMALL_DEVICE) return undefined;
    const c = new EffectComposer(gl, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) }));
    const grade = new ShaderPass(GRADE);
    // Only things brighter than white bloom, so daylight surfaces stay crisp.
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new GroundingPass(camera));
    c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.45, 1.6));
    c.addPass(new OutputPass());
    const edges = new FXAAPass();
    edges.enabled = false;
    c.addPass(edges);
    c.addPass(grade);
    /** Swaps the multisampled picture for a far cheaper edge filter. Weak cards spend half the frame on the former. */
    const lighten = () => {
      if (edges.enabled) return false;
      edges.enabled = true;
      for (const t of [c.renderTarget1, c.renderTarget2]) { t.samples = 0; t.dispose(); }
      return true;
    };
    return { c, grade, lighten };
  }, [gl, scene, camera]);
  useEffect(() => () => { composer?.c.passes.forEach((p) => p.dispose()); composer?.c.dispose(); }, [composer]);
  const apply = () => {
    gl.setPixelRatio(scale.current);
    gl.setSize(size.width, size.height, false);
    composer?.c.setPixelRatio(scale.current);
    composer?.c.setSize(size.width, size.height);
    composer?.grade.uniforms.uTexel.value.set(1 / (size.width * scale.current), 1 / (size.height * scale.current));
  };
  useEffect(apply, [composer, gl, size]);
  const preparing = useRef(false);
  useEffect(() => () => { prepared = picture.running = false; }, []);
  /**
   * Starts every shader at once and waits. Drawing without this would build them one after another, which can
   * freeze a laptop for half a minute. The target is set because shaders depend on what they draw into.
   */
  const prepare = () => {
    if (preparing.current) return;
    preparing.current = true;
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    const done = () => { prepared = picture.running = true; };
    picture.target = composer?.c.renderTarget1 ?? null;
    gl.setRenderTarget(picture.target);
    gl.compileAsync(scene, camera).then(done, done);
    gl.setRenderTarget(null);
    setTimeout(done, 25_000); // better a stutter than a curtain that never lifts
  };
  // Lets automated checks count what is drawn during development.
  if (import.meta.env.DEV) Object.assign(window, { __gl: gl, __scene: scene });
  useFrame((state, dt) => {
    if (!prepared) return prepare();
    const t = timing.current;
    if (dt < 0.25) { t.frames++; t.time += dt; }
    if (t.time > 1.5) {
      const fps = t.frames / t.time, most = Math.min(devicePixelRatio, SMALL_DEVICE ? 1.25 : 1.5);
      t.calm = fps > 58 ? t.calm + 1 : 0;
      if (fps < 45 && composer?.lighten()) t.calm = 0;
      else if (fps < 45 && scale.current > 0.6) { scale.current = Math.max(0.6, scale.current * 0.86); apply(); }
      else if (t.calm > 6 && fps > 75 && scale.current < most) { scale.current = Math.min(most, scale.current * 1.1); t.calm = 0; apply(); }
      t.frames = t.time = 0;
      strained = scale.current < most * 0.8;
    }
    if (composer) { composer.grade.uniforms.uTime.value = state.clock.elapsedTime % 10; composer.c.render(dt); }
    else gl.render(scene, camera);
  }, 1);
  return null;
}

/** Re-renders only when something appears or disappears; motion is applied per frame. */
function Entities({ game }: { game: Game }) {
  const [, refresh] = useState("");
  const { state } = game.room;
  const fx = useMemo(() => new Effects(), []);
  useEffect(() => () => fx.dispose(), [fx]);
  const boxes = game.boxes();
  useFrame(({ camera }, dt) => {
    for (const s of game.shots.splice(0)) {
      const from = game.bodies.get(s.avatarId)?.fire();
      fx.tracer(from ? new THREE.Vector3(from.x, from.y, from.z) : new THREE.Vector3(s.from.x, s.from.y, s.from.z), s.to);
      fx.impact(s.to, s.from, s.hit);
    }
    for (const s of game.arcs.splice(0)) {
      const [first, ...rest] = s.points.map((p) => new THREE.Vector3(p.x, p.y, p.z)), left = game.throws.get(s.avatarId)! % 2 === 1;
      // From the hand itself, which goes on moving while the lightning lasts
      const hand = () => { const p = game.bodies.get(s.avatarId)?.palm(left); return p ? P.set(p.x, p.y, p.z) : first; };
      rest.forEach((to, i) => {
        fx.arc(i ? () => rest[i - 1] : s.drone ? () => first : hand, to, s.drone ? 0.6 : i ? 0.75 : 1);
        fx.emit({ at: to, count: s.drone ? 5 : 10, color: PULSE_COLOR, size: 0.028, life: 0.3, speed: 3, gravity: 7, glow: true });
      });
    }
    for (const b of game.blasts.splice(0)) {
      const at = new THREE.Vector3(b.position.x, Math.max(0.15, b.position.y), b.position.z);
      fx.emit({ at, count: 1, color: "#ffe2b8", size: 1.6, grow: 6, life: 0.14, glow: true, alpha: 0.7 });
      fx.emit({ at, count: 34, color: FIRE_PARTICLE, size: 0.32, grow: -0.3, life: 0.45, speed: b.radius * 2.6, drag: 3, glow: true });
      fx.emit({ at, count: 14, color: "#fff0c8", size: 0.05, life: 0.6, speed: 5, gravity: 8, glow: true });
      fx.emit({ at, count: 10, color: "#3b3d45", size: 0.4, grow: 1, life: 1.1, speed: 1.2, alpha: 0.3 });
    }
    for (const s of game.shatters.splice(0)) {
      const at = new THREE.Vector3(s.position.x, Math.max(0.05, s.position.y), s.position.z);
      if (s.air) { fx.emit({ at, count: 16, color: SPECIES.XLR8.glow, size: 0.05, life: 0.3, speed: 4, drag: 3, glow: true }); continue; }
      fx.emit({ at, count: 9, color: "#3db8b2", size: 0.05, life: 0.55, speed: 2.6, gravity: 8, alpha: 1 });
      fx.emit({ at, count: 6, color: WALL_COLOR, size: 0.07, life: 0.25, speed: 1.6, glow: true });
      if (!s.body) fx.emit({ at, count: 2, color: "#8b8378", size: 0.12, grow: 0.7, life: 0.5, speed: 0.4, alpha: 0.25 });
    }
    for (const f of game.fizzles.splice(0)) {
      const at = new THREE.Vector3(f.position.x, Math.max(0.05, f.position.y), f.position.z);
      fx.emit({ at, count: 12, color: FIRE_PARTICLE, size: 0.24, grow: -0.3, life: 0.35, speed: 2.4, drag: 3, glow: true });
      fx.emit({ at, count: 6, color: "#ffd08a", size: 0.03, life: 0.6, speed: 3, gravity: 7, glow: true });
      if (!f.body) fx.emit({ at, count: 3, color: "#2c2826", size: 0.22, grow: 0.7, life: 0.8, speed: 0.4, alpha: 0.3 });
    }
    for (const c of game.crumbles.splice(0)) {
      const at = new THREE.Vector3(c.position.x, Math.max(0.15, c.position.y), c.position.z);
      fx.emit({ at, count: 22, color: "#4a4540", size: 0.11, life: 0.9, speed: 4.2, gravity: 9, alpha: 1 });
      fx.emit({ at, count: 12, color: "#8b8378", size: 0.45, grow: 1.8, life: 1, speed: 1.8, alpha: 0.4 });
    }
    for (const s of game.punches.splice(0)) {
      const at = new THREE.Vector3(s.position.x, s.position.y, s.position.z);
      fx.emit({ at, count: 12, color: "#8b8378", size: 0.14, grow: 1.1, life: 0.45, speed: 2.2, alpha: 0.35 });
      fx.emit({ at, count: s.power === "XLR8" ? 16 : 10, color: s.power === "XLR8" || s.power === "GHOSTFREAK" || s.power === "VORAX" ? SPECIES[s.power].glow : SLAM_COLOR, size: s.power === "XLR8" ? 0.04 : 0.05, life: 0.22, speed: s.power === "XLR8" ? 5.5 : 4, glow: true });
      // What Hollowmere drains flies back to him.
      const to = s.power === "GHOSTFREAK" && s.body && state.avatars.get(s.by!);
      if (to) for (let i = 0; i < 18; i++) fx.emit({ at: at.clone().add(P.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)), count: 1, color: SPECIES.GHOSTFREAK.glow, size: 0.05, life: 0.45 + Math.random() * 0.25, push: new THREE.Vector3(to.x - at.x, to.y + 1.3 - at.y, to.z - at.z).multiplyScalar(2.6), speed: 0.4, glow: true });
    }
    fx.update(Math.min(dt, 0.1), camera);
    refresh([
      ...(state.avatars?.keys() ?? []), "|", ...game.boxes().map((b) => b.id), "|", ...(state.barriers?.keys() ?? []), "|",
      ...(state.fireballs?.keys() ?? []), "|", ...(state.shards?.keys() ?? []), "|", ...(state.boulders?.keys() ?? []), "|", ...(state.embers?.keys() ?? []), "|", ...(state.fires?.keys() ?? []), "|", ...(state.drones?.keys() ?? []), "|",
      ...game.telegraphs.keys(), "|", ...game.pulses.keys(), "|", ...game.reveals.keys(),
    ].join());
  });
  return (
    <>
      <primitive object={fx.group} />
      <RevealLight game={game} />
      {[...(state.avatars?.keys() ?? [])].map((id) => <Avatar key={id} id={id} game={game} fx={fx} />)}
      {boxes.map((b) => <CoreBox key={b.id} box={b} fx={fx} />)}
      {[...(state.barriers?.keys() ?? [])].map((id) => <Barrier key={id} id={id} game={game} fx={fx} />)}
      {[...(state.fireballs?.keys() ?? [])].map((id) => <Fireball key={id} id={id} game={game} fx={fx} />)}
      {[...(state.shards?.entries() ?? [])].map(([id, s]) => s.speed === BLADE_SPEED ? <AirBlade key={id} id={id} game={game} fx={fx} /> : <CrystalShard key={id} id={id} game={game} fx={fx} />)}
      {[...(state.embers?.keys() ?? [])].map((id) => <Ember key={id} id={id} game={game} fx={fx} />)}
      {[...(state.boulders?.keys() ?? [])].map((id) => <Boulder key={id} id={id} game={game} fx={fx} />)}
      {[...(state.fires?.keys() ?? [])].map((id) => <BurningGround key={id} id={id} game={game} fx={fx} />)}
      {[...(state.drones?.keys() ?? [])].map((id) => <Drone key={id} id={id} game={game} fx={fx} />)}
      {[...game.telegraphs.values()].filter((t) => t.radius > 0).map((t) => <TelegraphRing key={t.castId} t={t} game={game} />)}
      {[...game.pulses.values()].map((p) => <PulseWave key={p.castId} p={p} fx={fx} />)}
      {[...game.reveals.values()].map((r) => <RevealGlow key={r.avatarId} r={r} game={game} />)}
    </>
  );
}

const CASE = new THREE.MeshStandardMaterial({ color: "#23272b", metalness: 0.75, roughness: 0.42 });
const RIB = new THREE.MeshStandardMaterial({ color: "#4b4f50", metalness: 0.8, roughness: 0.35 });

/** The pod's fixed parts, joined so that a pod is a handful of draws. */
const POD = (() => {
  const petal = (g: THREE.BufferGeometry, y: number, z: number, tilt: number) => Array.from({ length: 6 }, (_, i) => g.clone().rotateX(tilt).translate(0, y, z).rotateY((i * Math.PI) / 3));
  return {
    shell: mergeGeometries([new THREE.CylinderGeometry(0.52, 0.64, 0.18, 6).translate(0, 0.09, 0), ...petal(new THREE.BoxGeometry(0.32, 0.56, 0.05), 0.42, 0.47, 0.42)])!,
    ribs: mergeGeometries([new THREE.CylinderGeometry(0.3, 0.42, 0.14, 12).translate(0, 0.24, 0), ...petal(new THREE.BoxGeometry(0.22, 0.2, 0.04), 0.72, 0.565, -0.5)])!,
    strips: mergeGeometries(petal(new THREE.PlaneGeometry(0.035, 0.42), 0.4, 0.432, 0.42))!,
  };
})();

/** An alien pod: six armoured petals held open around a floating core. */
function CoreBox({ box, fx }: { box: NearbyBox; fx: Effects }) {
  const crystal = useRef<THREE.Group>(null!);
  const light = useRef<THREE.MeshStandardMaterial>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const color = BOX_COLORS[box.kind];
  useFrame(({ clock, camera }, dt) => {
    const t = clock.elapsedTime;
    crystal.current.rotation.set(Math.sin(t * 0.7) * 0.3, t * 0.9, 0);
    crystal.current.position.y = 0.92 + Math.sin(t * 2) * 0.05;
    ring.current.rotation.set(Math.PI / 2 + Math.sin(t) * 0.25, Math.cos(t * 0.8) * 0.25, 0);
    const flicker = box.kind === "UNSTABLE" ? Math.sin(t * 23) * Math.sin(t * 7) : Math.sin(t * 2);
    light.current.emissiveIntensity = 3.4 + flicker * 1.6;
    if (Math.random() < dt * (box.kind === "DORMANT" ? 4 : 14) && camera.position.distanceToSquared(crystal.current.getWorldPosition(P)) < 900)
      fx.emit({ at: P, count: 1, color, size: 0.03, life: 1.1, speed: 0.35, push: UPWARD, glow: true, spread: 1.4 });
  });
  return (
    <group position={[box.x, 0, box.z]}>
      <mesh geometry={POD.shell} material={CASE} castShadow receiveShadow />
      <mesh geometry={POD.ribs} material={RIB} castShadow />
      <mesh geometry={POD.strips}><meshBasicMaterial color={color} side={THREE.DoubleSide} /></mesh>
      <group ref={crystal}>
        <mesh castShadow>
          <icosahedronGeometry args={[0.15, 0]} />
          <meshStandardMaterial ref={light} color={color} emissive={color} roughness={0.15} flatShading />
        </mesh>
      </group>
      <mesh ref={ring} position-y={0.92} material={RIB}><torusGeometry args={[0.27, 0.014, 8, 40]} /></mesh>
      {(box.kind === "SIGNAL" || box.personal) && (
        <mesh position-y={15}>
          <cylinderGeometry args={[0.1, 0.16, 30, 10, 1, true]} />
          <meshBasicMaterial color={color} transparent opacity={0.3} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
        </mesh>
      )}
    </group>
  );
}

/** A hedge of crystals that bursts out of the road. It lights up from inside as it takes damage. */
function Barrier({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const b = game.room.state.barriers.get(id), rows = useRef<THREE.Group>(null!), born = useRef(performance.now()), health = useRef(b?.health ?? 0), flash = useRef(0);
  const material = useMemo(() => crystalMaterial(), []);
  useEffect(() => () => material.dispose(), [material]);
  const crystals = useMemo(() => {
    const r = random(id.length * 7 + (id.charCodeAt(0) || 1)), width = b?.width ?? 3, height = b?.height ?? 2.2, n = Math.round(width / 0.27), list: { x: number; z: number; h: number; r: number; turn: number; lean: [number, number]; shape: number; wait: number }[] = [];
    // A close row that fills the wall exactly, then smaller ones leaning out of its foot on both sides
    for (let i = 0; i < n; i++) { const x = -width / 2 + ((i + 0.5) * width) / n; list.push({ x, z: (i % 2 ? 0.09 : -0.09) + r.range(-0.03, 0.03), h: height * r.range(1.02, 1.5), r: (width / n) * r.range(0.72, 1.15), turn: r.range(0, 6), lean: [(i % 2 ? 1 : -1) * r.range(0, 0.09), r.range(-0.13, 0.13)], shape: i % 4, wait: Math.abs(i - n / 2) * 0.018 }); }
    for (let i = 0; i < n * 2.2; i++) { const side = i % 2 ? 1 : -1, x = r.range(-0.5, 0.5) * width; list.push({ x, z: side * r.range(0.1, 0.2), h: r.range(0.4, 1.5), r: r.range(0.07, 0.17), turn: r.range(0, 6), lean: [side * r.range(0.25, 0.65), r.range(-0.35, 0.35)], shape: i % 4, wait: 0.06 + Math.abs(x) * 0.07 }); }
    return list;
  }, [id, b]);
  useEffect(() => () => { // shatters when it is shot down or runs out
    if (!b) return;
    for (const c of crystals) fx.emit({ at: P.set(b.x + c.x * Math.cos(b.yaw), 0.3 + Math.random() * 1.6, b.z - c.x * Math.sin(b.yaw)), count: 3, color: Math.random() < 0.4 ? "#bff5f0" : "#1f8f8c", size: 0.09, life: 0.8, speed: 2, gravity: 8, alpha: 1 });
  }, [b, crystals, fx]);
  useFrame((_, dt) => {
    const live = game.room.state.barriers.get(id);
    if (!live) return;
    const t = (performance.now() - born.current) / 1000;
    rows.current.children.forEach((m, i) => {
      const c = crystals[i], k = 1 - (1 - clamp((t - c.wait) / 0.2, 0, 1)) ** 3;
      m.scale.set(c.r, Math.max(0.01, c.h * k), c.r);
      m.position.y = c.h * (k * 0.5) * Math.cos(c.lean[0]) - 0.08;
    });
    flash.current = live.health < health.current ? 1 : flash.current * Math.exp(-dt * 9);
    health.current = live.health;
    material.emissiveIntensity = 0.03 + (1 - live.health / live.maxHealth) * 0.3 + flash.current * 0.9;
  });
  if (!b) return null;
  return (
    <group position={[b.x, 0, b.z]} rotation-y={b.yaw}>
      <group ref={rows}>
        {crystals.map((c, i) => <mesh key={i} geometry={CRYSTALS[c.shape]} material={material} position={[c.x, 0, c.z]} rotation={[c.lean[0], c.turn, c.lean[1], "XZY"]} castShadow receiveShadow />)}
      </group>
    </group>
  );
}

/**
 * Light cast on the street by the nearest waking core, in the colour of its rarity. One lamp is always in the
 * scene, because adding or removing a light makes the renderer recompile every material and stalls the game.
 */
function RevealLight({ game }: { game: Game }) {
  const light = useRef<THREE.PointLight>(null!);
  useFrame(({ camera }) => {
    const { avatars } = game.room.state;
    let best = Infinity;
    light.current.intensity = 0;
    for (const r of game.reveals.values()) {
      const a = avatars?.get(r.avatarId);
      const away = a ? Math.hypot(a.x - camera.position.x, a.z - camera.position.z) : Infinity;
      if (!a || away >= best) continue;
      best = away;
      const t = Math.max(0, (performance.now() - r.startedAt) / 1000);
      light.current.position.set(a.x, 1.3, a.z);
      light.current.color.set(RARITY_COLORS[r.rarity]);
      light.current.intensity = t < 1 ? t * 16 : 34 * Math.exp(-(t - 1) * 2.6);
    }
  });
  return <pointLight ref={light} intensity={0} distance={11} decay={1.8} />;
}

/** The ring that closes in on a waking core and bursts outward when it bonds. */
function RevealGlow({ r, game }: { r: Reveal; game: Game }) {
  const group = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const a = game.room.state.avatars.get(r.avatarId);
    if (a) group.current.position.set(a.x, 0, a.z);
    const t = (performance.now() - r.startedAt) / 1000, gather = clamp(t, 0, 1);
    const wave = clamp((t - 1) / 0.6, 0, 1);
    ring.current.scale.setScalar(t < 1 ? 1.6 - gather * 0.9 : 0.7 + (1 - (1 - wave) ** 3) * 3.4);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = t < 1 ? gather * 0.55 : 0.55 * (1 - wave);
  });
  return (
    <group ref={group}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.05}>
        <ringGeometry args={[0.93, 1, 64]} />
        <meshBasicMaterial color={RARITY_COLORS[r.rarity]} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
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
    fill.current.scale.setScalar(clamp(progress, 0.01, 1));
  });
  return (
    <group ref={group} rotation-x={-Math.PI / 2}>
      <mesh>
        <ringGeometry args={[t.radius - 0.1, t.radius, 96]} />
        <meshBasicMaterial color="#ffd257" transparent opacity={0.9} depthWrite={false} />
      </mesh>
      <mesh ref={fill}>
        <circleGeometry args={[t.radius, 72]} />
        <meshBasicMaterial color={SPECIES[t.powerId].glow} transparent opacity={0.14} depthWrite={false} />
      </mesh>
    </group>
  );
}

const WAVE = {
  vertexShader: "varying vec3 vN;varying vec3 vV;varying vec3 vP;void main(){vP=position;vec4 p=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
  fragmentShader: "uniform float uK,uStrength;uniform vec3 uColor;varying vec3 vN;varying vec3 vV;varying vec3 vP;void main(){float rim=pow(1.-abs(dot(vN,vV)),3.);float arc=pow(abs(sin(atan(vP.z,vP.x)*9.+vP.y*14.+uK*30.)),24.);gl_FragColor=vec4(uColor*2.4,(rim*.7+arc*.45)*(1.-uK)*uStrength);}",
};
function PulseWave({ p, fx }: { p: Pulse; fx: Effects }) {
  const mesh = useRef<THREE.Mesh>(null!), slam = p.kind !== "PULSE", color = p.kind === "PULSE" ? PULSE_COLOR : p.kind === "CRASH" ? "#6b5a45" : p.kind === "RUPTURE" ? SPECIES.VORAX.glow : SLAM_COLOR;
  const uniforms = useMemo(() => ({ uK: { value: 0 }, uColor: { value: new THREE.Color(color) }, uStrength: { value: p.kind === "PULSE" ? 0.5 : p.kind === "RUPTURE" ? 0.35 : 1 } }), [color, p.kind]);
  useFrame((_, dt) => {
    const k = Math.min(1, (performance.now() - p.bornAt) / 550), size = Math.max(0.01, p.radius * (1 - (1 - k) ** 3));
    // A slam hugs the ground and throws up the road; a pulse is a dome.
    mesh.current.scale.set(size, slam ? Math.min(size, 0.55) : size, size);
    uniforms.uK.value = k;
    if (slam && k < 0.8) for (let i = 0; i < dt * 260; i++) {
      const a = Math.random() * Math.PI * 2;
      fx.emit({ at: P.set(p.x + Math.cos(a) * size, 0.05, p.z + Math.sin(a) * size), count: 1, color: i % 3 ? "#857c70" : "#3a3634", size: i % 3 ? 0.3 : 0.09, grow: i % 3 ? 0.9 : 0, life: 0.7, push: UPWARD.clone().multiplyScalar(i % 3 ? 3 : 9), speed: 0.4, gravity: i % 3 ? 0 : 9, alpha: i % 3 ? 0.3 : 1 });
    }
    if (k < 0.7) for (let i = 0; i < dt * 500; i++) {
      const a = Math.random() * Math.PI * 2;
      fx.emit({ at: P.set(p.x + Math.cos(a) * size, 0.1 + Math.random() * 0.7, p.z + Math.sin(a) * size), count: 1, color, size: p.kind === "CRASH" ? 0.03 : 0.07, life: 0.25, speed: 2, glow: true });
    }
  });
  return (
    <mesh ref={mesh} position={[p.x, 0, p.z]}>
      <sphereGeometry args={[1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <shaderMaterial args={[{ ...WAVE, uniforms }]} transparent side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}

/** A thrown fireball. Its path is fixed at launch, so the time alone says where it is. */
function Fireball({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const mesh = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    const b = game.room.state.fireballs.get(id);
    if (!b) return;
    const run = Math.max(0, (game.serverNow() - b.firedAt) / 1000) * FIREBALL_SPEED;
    const at = mesh.current.position.set(b.x + b.dx * run, Math.max(0.1, b.y + b.dy * run), b.z + b.dz * run);
    mesh.current.rotation.set(run * 2, run * 3, 0);
    for (let i = 0; i < Math.min(6, dt * 150); i++)
      fx.emit({ at: P.set(at.x - b.dx * Math.random() * 0.4, at.y - b.dy * Math.random() * 0.4, at.z - b.dz * Math.random() * 0.4), count: 1, color: FIRE_PARTICLE, size: 0.26, grow: -0.4, life: 0.4, speed: 0.5, glow: true, alpha: 0.55 });
  });
  return (
    <mesh ref={mesh}>
      <icosahedronGeometry args={[0.17, 1]} />
      <meshBasicMaterial color={[5, 1.9, 0.4]} />
    </mesh>
  );
}

const SHARD = crystalMaterial(0.9);
const ALONG = new THREE.Vector3();
/** From where a throw starts on the server, which is the eyes, to the hand that made it. */
function fromHand(game: Game, power: AlienPowerId, p: { x: number; y: number; z: number }): THREE.Vector3 {
  let near: string | undefined, best = 1.5;
  for (const [who, a] of game.room.state.avatars.entries()) { const away = Math.hypot(a.x - p.x, a.z - p.z); if (a.powerId === power && away < best) { best = away; near = who; } }
  const palm = near && game.bodies.get(near)?.palm(power === "KILNBACK" && game.throws.get(near)! % 2 === 1);
  return palm ? new THREE.Vector3(palm.x - p.x, palm.y - p.y, palm.z - p.z) : new THREE.Vector3();
}

/** One spinning crystal, flying point first. Lances are the long, fast ones. */
function CrystalShard({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const mesh = useRef<THREE.Mesh>(null!), offset = useRef<THREE.Vector3 | undefined>(undefined), speed = game.room.state.shards.get(id)?.speed ?? 28, lance = speed > 40;
  useFrame((_, dt) => {
    const s = game.room.state.shards.get(id);
    if (!s) return;
    offset.current ??= fromHand(game, "DIAMONDHEAD", s);
    const run = Math.max(0, (game.serverNow() - s.firedAt) / 1000) * speed;
    const at = mesh.current.position.set(s.x + s.dx * run, Math.max(0.05, s.y + s.dy * run), s.z + s.dz * run).addScaledVector(offset.current, Math.max(0, 1 - run / 10));
    mesh.current.quaternion.setFromUnitVectors(UPRIGHT, ALONG.set(s.dx, s.dy, s.dz));
    mesh.current.rotateY(run * 1.4);
    for (let i = 0; i < Math.min(4, dt * 110); i++) fx.emit({ at: P.set(at.x - s.dx * Math.random() * 0.6, at.y - s.dy * Math.random() * 0.6, at.z - s.dz * Math.random() * 0.6), count: 1, color: WALL_COLOR, size: lance ? 0.07 : 0.06, life: 0.3, speed: 0.25, glow: true, alpha: 0.5 });
  });
  return <mesh ref={mesh} geometry={CRYSTALS[lance ? 0 : 2]} material={SHARD} scale={lance ? [0.085, 0.95, 0.085] : [0.06, 0.5, 0.06]} castShadow />;
}

/** A crescent of torn air, edge on to its flight and thinning out at both tips. */
const BLADE = (() => {
  const g = new THREE.BufferGeometry(), pos: number[] = [], index: number[] = [], n = 18;
  for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * 2.3, thick = 0.16 * Math.cos((i / n - 0.5) * Math.PI) ** 0.8 + 0.004;
    for (const r of [0.85, 0.85 - thick]) pos.push(Math.sin(a) * r, 0, -Math.cos(a) * r + 0.7);
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
})();
const BLADE_LIGHT = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 2.6, 0.35), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
function AirBlade({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const group = useRef<THREE.Group>(null!);
  useFrame((_, dt) => {
    const s = game.room.state.shards.get(id);
    if (!s) return;
    const run = Math.max(0, (game.serverNow() - s.firedAt) / 1000) * BLADE_SPEED;
    group.current.position.set(s.x + s.dx * run, Math.max(0.1, s.y - 0.15 + s.dy * run), s.z + s.dz * run);
    group.current.rotation.set(Math.asin(s.dy), Math.atan2(-s.dx, -s.dz), 0.35, "YXZ");
    group.current.scale.setScalar(Math.min(1, 0.4 + run * 0.12));
    for (let i = 0; i < Math.min(4, dt * 90); i++) fx.emit({ at: P.set((Math.random() - 0.5) * 1.4, 0, 0.3).applyMatrix4(group.current.matrixWorld), count: 1, color: SPECIES.XLR8.glow, size: 0.035, life: 0.25, speed: 0.3, glow: true, alpha: 0.6 });
  });
  return <group ref={group}><mesh geometry={BLADE} material={BLADE_LIGHT} /><mesh geometry={BLADE} material={BLADE_LIGHT} scale={[0.86, 1, 0.8]} rotation-z={0.5} /></group>;
}

const EMBER = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2, 0.45) }), EMBER_SHAPE = new THREE.SphereGeometry(0.075, 10, 8).scale(1, 2.6, 1);
/** A bolt of fire. It is drawn from the hand that threw it and joins its true path within a few metres. */
function Ember({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const mesh = useRef<THREE.Mesh>(null!), offset = useRef<THREE.Vector3 | undefined>(undefined);
  useFrame((_, dt) => {
    const e = game.room.state.embers.get(id);
    if (!e) return;
    offset.current ??= fromHand(game, "KILNBACK", e);
    const run = Math.max(0, (game.serverNow() - e.firedAt) / 1000) * EMBER_SPEED, at = mesh.current.position.set(e.x + e.dx * run, e.y + e.dy * run, e.z + e.dz * run).addScaledVector(offset.current, Math.max(0, 1 - run / 9));
    mesh.current.quaternion.setFromUnitVectors(UPRIGHT, ALONG.set(e.dx, e.dy, e.dz));
    for (let i = 0; i < Math.min(4, dt * 130); i++) fx.emit({ at: P.set(at.x - e.dx * Math.random() * 0.6, at.y - e.dy * Math.random() * 0.6, at.z - e.dz * Math.random() * 0.6), count: 1, color: FIRE_PARTICLE, size: 0.17, grow: -0.3, life: 0.26, speed: 0.3, glow: true, alpha: 0.6 });
  });
  return <mesh ref={mesh} geometry={EMBER_SHAPE} material={EMBER} />;
}

/** Arcmantle's drone. It rises out of his hand, hangs in the air and faces whatever it struck last. */
function Drone({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const body = useMemo(() => {
    const g = assets().props.drone.scene.clone();
    g.traverse((o) => { 
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      // Bare metal turns white in this low sun; the drone should look as worn as the city.
      const m = o.material as THREE.MeshStandardMaterial;
      m.color.set("#b5afa4");
      m.metalness = 0.45;
      m.roughness = 1;
      m.envMapIntensity = 0.9;
    });
    return g;
  }, []);
  const born = useRef(performance.now() / 1000), start = useRef<THREE.Vector3 | undefined>(undefined), hurt = useRef({ health: Infinity, at: -9 });
  useEffect(() => () => { // breaks, or burns out
    const at = body.position.clone();
    fx.emit({ at, count: 22, color: "#ffb765", size: 0.035, life: 0.6, speed: 3.6, gravity: 9, glow: true });
    fx.emit({ at, count: 12, color: "#4a4540", size: 0.07, life: 0.9, speed: 2.6, gravity: 9, alpha: 1 });
    fx.emit({ at, count: 7, color: "#3b3d45", size: 0.3, grow: 0.9, life: 1, speed: 0.7, alpha: 0.35 });
  }, [body, fx]);
  useFrame((_, dt) => {
    const d = game.room.state.drones.get(id);
    if (!d) return;
    const now = performance.now() / 1000, t = now - born.current, rise = 1 - (1 - clamp(t / 0.45, 0, 1)) ** 3, aim = game.droneAims.get(d.owner), owner = game.room.state.avatars.get(d.owner);
    if (!start.current) {
      const p = game.bodies.get(d.owner)?.palm(false);
      start.current = p ? new THREE.Vector3(p.x, p.y, p.z) : new THREE.Vector3(d.x, 1, d.z);
      body.rotation.y = Math.PI + (owner?.yaw ?? 0);
    }
    if (d.health < hurt.current.health) hurt.current = { health: d.health, at: hurt.current.health === Infinity ? -9 : now };
    const shake = Math.max(0, 0.3 - (now - hurt.current.at)) * 0.25;
    body.position.lerpVectors(start.current, P.set(d.x, d.y + Math.sin(t * 2.4) * 0.06, d.z), rise).add(ALONG.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shake));
    body.scale.setScalar(0.35 + 0.65 * rise);
    if (aim && Math.hypot(aim.x - d.x, aim.z - d.z) < 14) {
      const gap = Math.atan2(aim.x - d.x, aim.z - d.z) - body.rotation.y;
      body.rotation.y += Math.atan2(Math.sin(gap), Math.cos(gap)) * Math.min(1, dt * 7);
    }
    body.rotation.z = Math.sin(t * 1.7) * 0.05;
    if (d.health < d.maxHealth * 0.5 && Math.random() < dt * 14) fx.emit({ at: body.position, count: 1, color: "#2c2826", size: 0.16, grow: 0.5, life: 0.9, push: UPWARD, speed: 0.2, alpha: 0.4 });
  });
  return <primitive object={body} />;
}

/** A thrown piece of road, shedding grit. */
function Boulder({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const rock = useMemo(() => rockMesh(), []);
  useFrame((_, dt) => {
    const b = game.room.state.boulders.get(id);
    if (!b) return;
    const run = Math.max(0, (game.serverNow() - b.firedAt) / 1000) * BOULDER_SPEED;
    rock.position.set(b.x + b.dx * run, Math.max(0.2, b.y + b.dy * run), b.z + b.dz * run);
    rock.rotation.set(run * 0.9, run * 0.5, 0);
    if (Math.random() < dt * 60) fx.emit({ at: rock.position, count: 1, color: "#8b8378", size: 0.2, grow: 0.8, life: 0.6, speed: 0.4, alpha: 0.3 });
  });
  return <primitive object={rock} />;
}

const FLAME = {
  vertexShader: "varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform float uT,uK,uR;uniform vec3 uColor;varying vec2 vP;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    void main(){float r=length(vP);vec2 q=vP*uR*2.2;float f=n(q+vec2(0,uT*1.6))*.6+n(q*2.3-vec2(uT*2.1,0))*.4;
    float body=smoothstep(.38,.75,f)*(1.-smoothstep(.72,1.,r)),edge=smoothstep(.9,.96,r)*(1.-smoothstep(.97,1.,r));
    gl_FragColor=vec4(mix(uColor*vec3(1.3,.55,.3),vec3(2.4,1.15,.3),smoothstep(.62,.85,f)),(body*.8+edge*.8+.1)*uK);}`,
};
/** Flames on the road. The bright rim is the exact edge of the danger. */
function BurningGround({ id, game, fx }: { id: string; game: Game; fx: Effects }) {
  const f = game.room.state.fires.get(id);
  const uniforms = useMemo(() => ({ uT: { value: 0 }, uK: { value: 0 }, uR: { value: f?.radius ?? 2 }, uColor: { value: new THREE.Color(FIRE_COLOR) } }), [f]);
  useFrame((_, dt) => {
    const live = game.room.state.fires.get(id);
    if (!live) return;
    const left = (live.endsAt - game.serverNow()) / 1000;
    uniforms.uT.value += dt;
    uniforms.uK.value = Math.min(1, uniforms.uK.value + dt * 6, Math.max(0, left / 0.4));
    if (left > 0.2) for (let n = Math.floor(dt * 24 * live.radius + Math.random()); n > 0; n--) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * live.radius * 0.95;
      fx.emit({ at: P.set(live.x + Math.cos(a) * r, 0.08, live.z + Math.sin(a) * r), count: 1, color: FIRE_PARTICLE, size: 0.42, grow: -0.5, life: 0.7, push: UPWARD.clone().multiplyScalar(5), speed: 0.2, glow: true, alpha: 0.8 });
    }
  });
  if (!f) return null;
  return (
    <mesh position={[f.x, 0.05, f.z]} rotation-x={-Math.PI / 2} scale={f.radius}>
      <circleGeometry args={[1, 64]} />
      <shaderMaterial args={[{ ...FLAME, uniforms }]} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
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
    const { height, radius } = bodySize(a.powerId, a.crouching, a.rolling);
    reach = Math.min(reach, rayBody(start, dir, a, height, radius) ?? reach);
  }
  for (const d of game.room.state.drones.values()) if (d.owner !== game.avatarId) reach = Math.min(reach, rayBody(start, dir, { x: d.x, y: d.y - 0.4, z: d.z }, 0.8, 0.4) ?? reach);
  for (const b of game.room.state.barriers.values()) reach = Math.min(reach, rayWall(start, dir, b) ?? reach);
  return start.addScaledVector(dir, reach);
}

/** Free distance for a camera of some thickness, so that corners never slice into the picture. */
function clearance(from: THREE.Vector3, dir: THREE.Vector3, max: number): number {
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.22);
  let free = max;
  for (const [s, up] of [[0, 0], [1, 0.12], [-1, 0.12], [1, -0.12], [-1, -0.12]]) {
    const start = { x: from.x + side.x * s, y: Math.max(0.12, from.y + up), z: from.z + side.z * s };
    free = Math.min(free, rayWorld(start, dir, max + 0.2) - 0.2);
  }
  // The boundary wall is not an obstacle to shots, but it is one to the camera.
  const edge = ARENA_HALF - 0.1;
  for (const [p, d] of [[from.x, dir.x], [from.z, dir.z]]) if (Math.abs(d) > 1e-6) free = Math.min(free, (Math.sign(d) * edge - p) / d);
  return Math.max(0.25, free);
}

function Controls({ game }: { game: Game }) {
  const { gl, camera } = useThree();
  const sinceSend = useRef(0);
  const focus = useRef(new THREE.Vector3());
  /** How far the camera is held off a wall; let go of slowly, or the corner he just left would get in the way. */
  const outward = useRef(new THREE.Vector3());
  const view = useRef({ side: 0.62, up: 0.12, back: 3, fov: 62, free: 3, shake: 0, roll: 0, eyeFov: 72 });

  useEffect(() => {
    const canvas = gl.domElement;
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space") e.preventDefault(); // otherwise it presses whichever button was clicked last
      if (e.repeat) return;
      game.keys.add(e.code);
      if (e.code === "KeyQ") game.castAbility(game.heading());
      if (e.code === "KeyF") game.secondAttack();
      if (e.code === "KeyE") game.openNearbyBox();
      if (e.code === "KeyR") game.reload();
      if (e.code === "KeyV") game.toggleView();
    };
    const up = (e: KeyboardEvent) => game.keys.delete(e.code);
    const release = () => game.releaseAll();
    const press = (e: MouseEvent) => {
      if (matchMedia("(pointer: coarse)").matches) return;
      const locked = document.pointerLockElement === canvas;
      if (e.button === 2 && locked) game.aimHeld = true;
      if (e.button !== 0) return;
      if (locked) game.trigger = { held: true, tapped: true };
      else void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
    };
    const lift = (e: MouseEvent) => {
      if (e.button === 0) game.trigger.held = false;
      if (e.button === 2) game.aimHeld = false;
    };
    const look = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      const slow = game.aiming ? 0.6 : 1;
      game.look(e.movementX * 0.0025 * slow, e.movementY * 0.002 * slow);
    };
    const noMenu = (e: Event) => e.preventDefault();
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", release);
    addEventListener("mousemove", look);
    addEventListener("mouseup", lift);
    canvas.addEventListener("mousedown", press);
    canvas.addEventListener("contextmenu", noMenu);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("blur", release);
      removeEventListener("mousemove", look);
      removeEventListener("mouseup", lift);
      canvas.removeEventListener("mousedown", press);
      canvas.removeEventListener("contextmenu", noMenu);
    };
  }, [game, gl]);

  useEffect(() => {
    game.crosshairAim = () => {
      const me = game.me!, eye = me.y + (me.crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT), to = crosshairTarget(game, camera, view.current.free);
      return { x: to.x - me.x, y: to.y - eye, z: to.z - me.z };
    };
    return () => { game.crosshairAim = undefined; };
  }, [game, camera]);

  useFrame((_, frame) => {
    const me = game.me, dt = Math.min(frame, 0.1);
    if (!me) return;
    if (!me.alive && document.pointerLockElement) document.exitPointerLock();
    const eye = me.y + (me.crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT);
    const f = focus.current, v = view.current, power = game.shownPower(game.avatarId), species = power && SPECIES[power];
    const reveal = game.reveals.get(game.avatarId), aiming = game.aiming && !reveal;
    // Running along a wall he sticks out from it sideways, so the camera follows a point further out and hangs back.
    const onWall = me.wallX !== 0 || me.wallZ !== 0, o = outward.current, ease = onWall ? 9 : 2.2;
    o.set(damp(o.x, me.wallX * 1.1, ease, dt), 0, damp(o.z, me.wallZ * 1.1, ease, dt));
    const ox = me.x + o.x, oz = me.z + o.z;
    if (Math.hypot(me.x - f.x, me.z - f.z) > 5) f.set(me.x, eye, me.z);
    f.set(damp(f.x, ox, 18, dt), damp(f.y, me.alive ? eye : 0.8, me.alive ? 13 : 4, dt), damp(f.z, oz, 18, dt));

    // Over the right shoulder; close when aiming, wider for bigger bodies and while transforming.
    const fast = Math.hypot(game.heading().x, game.heading().z) > 0.5 && (game.keys.has("ShiftLeft") || game.touch.sprint) && !me.crouching;
    v.side = damp(v.side, reveal ? 0.15 : aiming ? 0.48 : 0.62 + (species?.cameraBack ?? 0) * 0.25, 9, dt);
    v.up = damp(v.up, (aiming ? 0.14 : 0.2) + (species?.cameraUp ?? 0), 9, dt);
    v.back = damp(v.back, !me.alive ? 4.4 : reveal ? 3.7 : aiming ? 1.45 + (species?.cameraBack ?? 0) * 0.6 : 2.75 + (species?.cameraBack ?? 0) + outward.current.length() * 1.2, aiming ? 13 : 7, dt);
    v.fov = damp(v.fov, aiming ? 46 : fast ? 67 : 62, 10, dt);
    game.kick *= Math.exp(-dt * 11);
    if (reveal) { const t = (performance.now() - reveal.startedAt) / 1000; v.shake = t < 1 ? t * 0.006 : 0.02 * Math.exp(-(t - 1) * 5); } else v.shake *= Math.exp(-dt * 8);
    const wobble = () => (Math.random() - 0.5) * v.shake;
    camera.rotation.set(-game.pitch + game.kick + wobble(), game.yaw + wobble(), 0, "YXZ");

    const lens = camera as THREE.PerspectiveCamera;
    if (game.throughEyes) {
      const body = game.bodies.get(game.avatarId), struck = performance.now() / 1000 - (game.swings.get(game.avatarId)?.at ?? -9);
      // Testudon strikes with the head the player looks out of, so the view draws back and drives forward with it.
      const lunge = power !== "CANNONBOLT" || struck > 0.7 ? 0 : struck < 0.17 ? -0.12 * Math.sin((struck / 0.17) * 1.57) : struck < 0.27 ? -0.12 + ((struck - 0.17) / 0.1) * 0.57 : 0.45 * (1 - smoothstep(struck, 0.36, 0.7));
      const ahead = power ? 0.12 + Math.min(lunge, Math.max(0, game.eyes.room - 0.45)) : 0;
      camera.rotation.x -= lunge * 0.22;
      // Running along a wall the head tips away from it.
      v.roll = damp(v.roll, -0.2 * (me.wallX * Math.cos(game.yaw) - me.wallZ * Math.sin(game.yaw)), 8, dt);
      camera.rotation.z = v.roll;
      camera.position.set(f.x - Math.sin(game.yaw) * ahead, f.y - (me.crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT) + (body?.eyeHeight ?? EYE_HEIGHT), f.z - Math.cos(game.yaw) * ahead);
      v.free = 0;
      v.eyeFov = damp(v.eyeFov, aiming ? 48 : fast ? 78 : 72, 12, dt);
      if (Math.abs(lens.fov - v.eyeFov) > 0.01) { lens.fov = v.eyeFov; lens.updateProjectionMatrix(); }
      game.eyes.position.copy(camera.position);
      game.eyes.quaternion.copy(camera.quaternion);
      game.eyes.room = rayWorld(camera.position, camera.getWorldDirection(P), 2);
      return send(dt, me, eye);
    }
    v.roll = 0;

    // First out to the shoulder, then back; each leg stops at walls.
    const right = P.set(1, 0, 0).applyEuler(camera.rotation).clone(), out = me.phasing ? v.side : Math.min(v.side, clearance(f, right, v.side));
    const pivot = f.clone().addScaledVector(right, out);
    pivot.y += v.up;
    const back = new THREE.Vector3(0, 0, 1).applyEuler(camera.rotation), free = me.phasing ? v.back : clearance(pivot, back, v.back);
    // Snaps in at once so nothing is ever clipped, but eases back out.
    v.free = free < v.free ? free : damp(v.free, free, 6, dt);
    camera.position.copy(pivot).addScaledVector(back, v.free);
    if (Math.abs(lens.fov - v.fov) > 0.01) { lens.fov = v.fov; lens.updateProjectionMatrix(); }
    send(dt, me, eye);
  }, -1); // before the bodies, because in first person the weapon is held to the camera

  const send = (dt: number, me: NonNullable<Game["me"]>, eye: number) => {
    sinceSend.current += dt;
    if (sinceSend.current < INPUT_INTERVAL || !game.room.connection.isOpen) return;
    sinceSend.current = 0;
    const { x, z } = game.heading();
    const pressed = game.trigger.held || game.trigger.tapped, fire = pressed && !game.fists;
    game.trigger.tapped = false;
    if (pressed && game.fists) game.strike();
    const target = fire ? crosshairTarget(game, camera, view.current.free) : undefined;
    game.room.send("input", {
      mx: x, mz: z, yaw: game.yaw, pitch: game.pitch, jump: game.keys.has("Space") || game.touch.jump,
      sprint: game.keys.has("ShiftLeft") || game.touch.sprint, crouch: game.keys.has("KeyC") || game.touch.crouch, fire,
      aim: target && { x: target.x - me.x, y: target.y - eye, z: target.z - me.z },
    });
  };
  return null;
}

const UPRIGHT = new THREE.Vector3(0, 1, 0);
const P = new THREE.Vector3(), UPWARD = new THREE.Vector3(0, 0.35, 0);
