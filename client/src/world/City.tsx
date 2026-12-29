import { ARENA_HALF, OBSTACLES, STREET, type Obstacle } from "@last16/shared";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { assets, type PropName } from "../assets";
import { Assembly, releaseKit, twoDetails, type Detail } from "./kit";
import { cityMaterial, mainStreet, noiseMap, onMainStreet } from "./mainStreet";
import { Builder, random, type MaterialName, type Random } from "./builder";

type P3 = [number, number, number];
interface Placement { x: number; y?: number; z: number; yaw?: number; scale?: number | P3; tilt?: number }
type Placements = Map<PropName, Placement[]>;

const isBuilding = (o: Obstacle) => o.h >= 6 && !o.kind, isTerrace = (o: Obstacle) => STREET.includes(o), isWall = (o: Obstacle) => o.h === 3;
/** Each building's wall: which kit, and its paint. */
const FACADES: { kit: "A" | "F"; paint: P3 }[] = [
  { kit: "F", paint: [0.86, 0.82, 0.78] }, { kit: "A", paint: [0.5, 0.49, 0.44] }, { kit: "A", paint: [0.36, 0.41, 0.4] }, { kit: "F", paint: [0.78, 0.76, 0.76] },
  { kit: "A", paint: [0.52, 0.38, 0.29] }, { kit: "A", paint: [0.55, 0.47, 0.34] },
];
const SHOPS = ["HALDEN DRUGS", "24H DINER", "KESTREL BOOKS", "MERIDIAN BANK", "TOOLS & PAINT", "LUCKY LAUNDRY", "CORNER GROCER", "RADIO REPAIR", "HOTEL ORRIN", "BUTCHER", "PAWN · LOANS", "CAFÉ LUME"];

/** The visible city. Every wall that stops a player or a shot sits exactly on a shared OBSTACLE. */
export function City() {
  const city = useMemo(createCity, []);
  useEffect(() => () => city.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (!o.userData.shared) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  }), [city]);
  useEffect(() => releaseKit, []);
  return <primitive object={city} />;
}

function createCity() {
  const b = new Builder(), props: Placements = new Map(), group = new THREE.Group(), r = random(1616);
  const put = (name: PropName, p: Placement) => void (props.get(name) ?? props.set(name, []).get(name)!).push(p);
  const signs: { text: string; at: P3; yaw: number; width: number }[] = [];
  streets(b, r, put);
  let shop = 0, car = 0, house = 0, ruins = 0;
  const structures: THREE.Object3D[] = [], litter = new Assembly();
  OBSTACLES.forEach((o, i) => {
    const own = random(700 + i * 31);
    if (isTerrace(o)) return;
    if (isBuilding(o)) structures.push(building(o, own, put, (at, yaw, width) => signs.push({ text: SHOPS[shop++ % SHOPS.length], at, yaw, width }), FACADES[house++ % FACADES.length]));
    else if (isWall(o)) structures.push(ruin(o, ruins++));
    else if (o.kind) furnish(o, own, put, () => CARS[car++ % CARS.length]);
    else cover(b, o, own, put);
  });
  scatter(litter, random(2024));
  outskirts(put, structures, random(99));
  overgrow(put, random(4242));
  dressStreet(put);
  group.add(mainStreet(), wires(), b.build(cityMaterial), litter.build(false), cracks(random(818)), ...structures, ...signs.map(sign), ...instances(props));
  group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  return group;
}

function streets(b: Builder, r: Random, put: (n: PropName, p: Placement) => void) {
  // The road is split into tiles so that dirt can vary across it.
  const step = 5, half = ARENA_HALF + 60, dirt = new Map<string, number>();
  const shade = (x: number, z: number) => {
    const k = `${x},${z}`;
    let v = dirt.get(k);
    if (v === undefined) {
      const near = Math.min(...OBSTACLES.map((o) => Math.hypot(Math.max(0, Math.abs(x - o.x) - o.w / 2), Math.max(0, Math.abs(z - o.z) - o.d / 2))));
      dirt.set(k, (v = r.range(0.62, 1) * (0.72 + 0.28 * Math.min(1, near / 5))));
    }
    return v;
  };
  for (let x = -half; x < half; x += step) for (let z = -half; z < half; z += step)
    if (!onMainStreet(x, z)) b.quad("asphalt_02", [x, 0, z + step], [x + step, 0, z + step], [x + step, 0, z], [x, 0, z], [shade(x, z + step), shade(x + step, z + step), shade(x + step, z), shade(x, z)]);
  const free = (x: number, z: number, gap: number) => !OBSTACLES.some((o) => Math.abs(x - o.x) < o.w / 2 + gap && Math.abs(z - o.z) < o.d / 2 + gap);

  for (const o of OBSTACLES.filter((o) => isBuilding(o) && !isTerrace(o))) {
    // Pavement around each building: loose slabs behind a kerb
    const m = 2.1, x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
    const slabs = (ax: number, az: number, bx: number, bz: number) => {
      const long = bx - ax > bz - az, len = long ? bx - ax : bz - az, n = Math.round(len / 1.5);
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) * len) / n, d = len / n - 0.014;
        b.box("concrete_pavement", long ? ax + t : (ax + bx) / 2, r.range(-0.006, 0.006), long ? (az + bz) / 2 : az + t, long ? d : bx - ax, 0.07, long ? bz - az : d, { roll: r.range(-0.004, 0.004), tint: [0.72, 0.71, 0.69], shade: r.range(0.85, 1) });
      }
    };
    slabs(x0 - m, z1, x1 + m, z1 + m); slabs(x0 - m, z0 - m, x1 + m, z0); slabs(x0 - m, z0, x0, z1); slabs(x1, z0, x1 + m, z1);
    for (const s of [-1, 1]) {
      b.box("concrete_wall_008", o.x, 0.0, o.z + s * (o.d / 2 + m), o.w + m * 2 + 0.18, 0.13, 0.18, { tint: [0.7, 0.69, 0.67] });
      b.box("concrete_wall_008", o.x + s * (o.w / 2 + m), 0.0, o.z, 0.18, 0.13, o.d + m * 2 + 0.18, { tint: [0.7, 0.69, 0.67] });
    }
    // Street lamps stand hard against a corner, where nobody can walk.
    if (r() < 0.75) put("street_lamp_01", { x: r() < 0.5 ? x0 - 0.12 : x1 + 0.12, z: r() < 0.5 ? z0 - 0.12 : z1 + 0.12, yaw: r.pick([0, Math.PI / 2]), scale: 1.15, tilt: r() < 0.25 ? r.range(0.05, 0.12) : 0 });
  }
  // Worn lane markings on the avenues
  for (const at of [-28, 0, 28]) for (let d = -57; d < 57; d += 5) for (const [x, z, along] of [[at + 5, d, 1], [d, at + 21, 0]] as const) {
    if (!free(x, z, 2.6) || r() < 0.16) continue;
    const w = along ? 0.14 : 2.3, l = along ? 2.3 : 0.14, k = r.range(0.28, 0.6);
    b.quad("paint", [x - w / 2, 0.004, z + l / 2], [x + w / 2, 0.004, z + l / 2], [x + w / 2, 0.004, z - l / 2], [x - w / 2, 0.004, z - l / 2], [k, k * r.range(0.5, 1), k, k * r.range(0.5, 1)], [0.8, 0.78, 0.7]);
  }
  for (const [x, z] of [[5, -24], [5, 8], [33, 26], [-23, 26], [-23, -28]] as const) for (let i = -3; i <= 3; i++) {
    if (!free(x + i * 0.95, z, 1.4)) continue;
    b.quad("paint", [x + i * 0.95 - 0.24, 0.004, z + 1.4], [x + i * 0.95 + 0.24, 0.004, z + 1.4], [x + i * 0.95 + 0.24, 0.004, z - 1.4], [x + i * 0.95 - 0.24, 0.004, z - 1.4], [0.5, r.range(0.25, 0.6), 0.5, r.range(0.25, 0.6)], [0.8, 0.79, 0.74]);
  }
  for (const [x, z] of [[-6.4, -26.4], [20.4, -21.6], [4, 2], [-20, 6], [30, 22], [6, 30], [-36, 26], [36, -12], [-28, -12], [-6, 46], [16, -46], [46, 12]] as const) if (free(x, z, 0.5)) put("manhole", { x, z, y: -0.062, yaw: x });
  for (let i = 0; i < 90; i++) {
    const x = r.range(-59, 59), z = r.range(-59, 59), a = r.range(0, 6), w = r.range(0.1, 0.16);
    if (free(x, z, 0.4)) b.box("paint", x, 0.012, z, w, 0.003, w * 1.4, { yaw: a, tint: [0.62, 0.6, 0.54] });
  }
}

/** Loose things along the main street. All of them stand hard against a wall or sit above head height. */
function dressStreet(put: (n: PropName, p: Placement) => void) {
  for (const [x, north, tilt] of [[-32.6, 1, 0], [-0.4, 1, 0.06], [12.3, 1, 0], [-23.7, 0, 0], [-0.3, 0, 0], [23.6, 0, -0.08]] as const) put("street_lamp_01", { x, z: north ? -30.75 : -20.25, yaw: north ? 0 : Math.PI, scale: 1.15, tilt });
  for (const x of [-23, 8.4]) put("modular_fire_escape", { x, y: ESCAPE_Y, z: -30.35, scale: 0.82 });
  put("modular_fire_escape", { x: -6.5, y: ESCAPE_Y, z: -20.65, yaw: Math.PI, scale: 0.82 });
  for (const [x, y] of [[-29.6, 3.55], [2.2, 6.5], [4.9, 9.5]] as const) put("exterior_aircon_unit", { x, y, z: -30.8, scale: 0.62 });
  for (const [x, z] of [[-19.3, -30.7], [-18.7, -30.6], [11.4, -30.7], [-12.5, -20.3], [23.2, -20.35], [16.2, -30.7]] as const) put("trashbag", { x, z, yaw: x * 7, scale: 0.9 });
  for (const [x, z, yaw] of [[-14.6, -30.8, 0], [15.4, -30.8, 0], [-8.7, -20.2, Math.PI]] as const) put("utility_box_01", { x, z, yaw });
  // A checkpoint that was left in a hurry: cones around the army truck
  for (const [x, z] of [[12.6, -25.4], [12.4, -23.9], [12.7, -22.6], [21.4, -25.6], [-33.2, -24.9], [-33.3, -20.8]] as const) put("traffic_cone", { x, z, yaw: x * 3 });
  for (const [x, z] of [[-24.6, -20.4], [8.6, -20.4]] as const) put("stop_sign", { x, z, yaw: x < 0 ? -Math.PI / 2 : Math.PI / 2, tilt: x < 0 ? 0 : 0.07 });
  for (const [x, z] of [[-1.2, -30.7], [20.6, -20.3]] as const) put("fire_hydrant", { x, z, scale: 0.8 });
  for (const [x, z] of [[-22.4, -30.6], [10.2, -20.4], [27.6, -30.6]] as const) put("metal_trash_can", { x, z, yaw: x });
}

/** Broken stone lying about: small enough to step over, so it never hides or blocks anyone. */
function scatter(a: Assembly, r: Random) {
  for (let i = 0; i < 520; i++) {
    const x = r.range(-59, 59), z = r.range(-59, 59), s = r.range(0.03, 0.17) * (r() < 0.8 ? 0.7 : 1);
    if (OBSTACLES.some((o) => Math.abs(x - o.x) < o.w / 2 + 0.2 && Math.abs(z - o.z) < o.d / 2 + 0.2)) continue;
    a.add(`chunk_${i % 4}`, place(x, s * 0.2, z, r.range(0, 6), s), "near");
  }
}

/** What months without anyone sweeping leave behind: weeds along every edge, and rubbish blown against it. Nothing here is taller than a knee. */
function overgrow(put: (n: PropName, p: Placement) => void, r: Random) {
  const inside = (x: number, z: number, gap: number) => OBSTACLES.some((o) => Math.abs(x - o.x) < o.w / 2 + gap && Math.abs(z - o.z) < o.d / 2 + gap), limit = ARENA_HALF - 0.35;
  const sow = (x: number, z: number, thick: number) => {
    if (Math.abs(x) > limit || Math.abs(z) > limit || inside(x, z, 0.05)) return;
    const what = r();
    if (what < 0.86) for (let i = 0; i < 2 + Math.floor(r() * thick * 2); i++) {
      const gx = x + r.range(-0.4, 0.4), gz = z + r.range(-0.4, 0.4);
      if (!inside(gx, gz, 0.03)) put(r.pick(["grass_a", "grass_b", "grass_c"]), { x: gx, y: -0.02, z: gz, yaw: r.range(0, 6), scale: r.range(0.8, 1.75) });
    } else put("shrub", { x, y: -0.02, z, yaw: r.range(0, 6), scale: r.range(0.45, 0.8) });
  };
  const edge = (o: { x: number; z: number; w: number; d: number }, gap: number, every: number, thick: number) => {
    for (const [len, along] of [[o.w, true], [o.d, false]] as const) for (const s of [-1, 1]) for (let t = -len / 2 - gap; t < len / 2 + gap; t += every * r.range(0.5, 1.6))
      if (r() < 0.62) sow(o.x + (along ? t : s * (o.w / 2 + gap)), o.z + (along ? s * (o.d / 2 + gap) : t), thick);
  };
  for (const o of OBSTACLES) {
    if (isBuilding(o)) { if (!isTerrace(o)) edge(o, 2.32, 1.5, 3); }
    else if (o.kind !== "pole") edge(o, 0.14, 0.9, isWall(o) ? 4 : 2);
  }
  // Along the quarantine wall, and through cracks out in the open
  for (let t = -limit; t < limit; t += 1.1) for (const s of [-1, 1]) for (const across of [true, false]) if (r() < 0.6) { const n = s * (limit - r() ** 2 * 1.4); sow(across ? n : t, across ? t : n, 4); }
  for (let i = 0; i < 90; i++) { const x = r.range(-57, 57), z = r.range(-57, 57); if (!onMainStreet(x, z)) for (let k = 0; k < 4; k++) sow(x + r.range(-0.9, 0.9), z + r.range(-0.9, 0.9), 2); }
  // Rubbish gathers against walls and cover.
  const near = OBSTACLES.filter((o) => o.kind !== "pole" && !isTerrace(o));
  for (let i = 0; i < 95; i++) {
    const o = r.pick(near), side = r() < 0.5, s = r() < 0.5 ? -1 : 1, gap = isBuilding(o) ? 0.4 : 0.45;
    const x = o.x + (side ? s * (o.w / 2 + gap) : r.range(-0.5, 0.5) * o.w), z = o.z + (side ? r.range(-0.5, 0.5) * o.d : s * (o.d / 2 + gap));
    if (inside(x, z, 0.2) || Math.abs(x) > limit - 0.5 || Math.abs(z) > limit - 0.5) continue;
    const what = r(), yaw = r.range(0, 6);
    if (what < 0.45) put("branch", { x, y: 0, z, yaw, scale: r.range(0.55, 1) });
    else if (what < 0.72) put("cardboard", { x, y: 0, z, yaw, scale: [r.range(0.7, 1), r.range(0.25, 0.75), r.range(0.7, 1)] });
    else if (what < 0.86) put("wheel_rim", { x, y: 0.16, z, yaw, scale: 1, tilt: -Math.PI / 2 });
    else put("trashbag", { x, y: 0, z, yaw, scale: r.range(0.6, 0.85) });
  }
}

/** Broken stretches of road: photographed cracks laid over the tarmac. */
function cracks(r: Random): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (let i = 0, n = 0; i < 150 && n < 64; i++) {
    const x = r.range(-55, 55), z = r.range(-55, 55), w = r.range(1.3, 2.7), a = r.range(0, 6.3), c = Math.cos(a) * w, s = Math.sin(a) * w;
    // Pavements lie higher than the road, and would cut a crack in half.
    if (OBSTACLES.some((o) => { const gap = w * 1.3 + (isBuilding(o) ? 2.2 : 0); return Math.abs(x - o.x) < o.w / 2 + gap && Math.abs(z - o.z) < o.d / 2 + gap; })) continue;
    for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { pos.push(x + u * c + v * s, 0.006 + (n % 5) * 0.0004, z - u * s + v * c); uv.push((u + 1) / 2, (v + 1) / 2); }
    index.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ map: assets().roadDamage, color: "#8d8378", roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // The photograph is of a square cut out of a road, so its outline is broken up here. `vMapUv` runs from 0 to 1 over the patch.
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vRoad;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoad=position.xz;");
    s.uniforms.noiseMap = { value: noiseMap };
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vRoad;uniform sampler2D noiseMap;").replace("#include <map_fragment>", `#include <map_fragment>
      {float n=texture2D(noiseMap,vRoad*.9/32.).g*.8+texture2D(noiseMap,vRoad*4./32.).g*.35;diffuseColor.a*=smoothstep(.02,.10,n-.28-length(vMapUv-.5)*1.05);
      diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.333))),diffuseColor.rgb,.45);}`);
  };
  // Only the colour is mixed: the picture's alpha marks water for the pass that follows.
  m.blending = THREE.CustomBlending;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  return mesh;
}

const place = (x: number, y: number, z: number, yaw = 0, scale = 1) => new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, y, z);

/** A building made of kit bays, in two levels of detail. Its walls stand exactly on the obstacle's sides. */
function building(o: Obstacle, r: Random, put: (n: PropName, p: Placement) => void, addSign: (at: P3, yaw: number, width: number) => void, f: (typeof FACADES)[number]) {
  const floors = Math.round(o.h / 3), signSide = r.pick([0, 1, 2, 3]), wounded = (signSide + r.pick([0, 1, 3])) % 4, { kit, paint } = f, parts: ((a: Assembly, d: Detail) => void)[] = [];
  const add = (name: string, m: THREE.Matrix4, skip?: RegExp) => parts.push((a, d) => a.add(`${kit}_${name}`, m, d, paint, skip));
  const slab = (material: string, m: THREE.Matrix4, w: number, h: number, d: number) => parts.push((a) => a.slab(material, m, w, h, d));
  const style = r.pick(["01", "02", "03"]), upper = kit === "A" ? r.pick(["window_centered_large_", "window_centered_double_"]) + style : r.pick(["window_tall_large_02", "window_centered_large_02"]);
  const narrow = kit === "A" ? `window_centered_small_${style}` : "window_centered_medium_02";
  for (let side = 0; side < 4; side++) {
    const yaw = (side * Math.PI) / 2, len = side % 2 ? o.d : o.w, depth = (side % 2 ? o.w : o.d) / 2, bays = Math.round(len / 3), c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
    /** Facade coordinates: u from the left corner, v up, n outwards; `at` is in the world, `local` around the building's centre. */
    const local = (u: number, v: number, n: number): P3 => [(u - len / 2) * c + (depth + n) * s, v, -(u - len / 2) * s + (depth + n) * c];
    const at = (u: number, v: number, n: number): P3 => { const p = local(u, v, n); return [p[0] + o.x, p[1], p[2] + o.z]; };
    const bay = (u: number, v: number, n = 0, roll = 0) => { const p = local(u, v, n); return place(p[0], p[1], p[2], yaw).multiply(new THREE.Matrix4().makeRotationZ(roll)); };
    const front = side === signSide, door = Math.floor(bays / 2), blast = side === wounded && bays > 1 && !(front && floors < 3) ? [Math.min(bays - 1, r.pick([0, 1, 2])), floors - 1] : undefined;
    for (let v = 0; v < floors; v++) {
      for (let i = 0; i < bays; i++) {
        const y = v * 3, u = i * 3, hit = blast?.[0] === i && blast[1] === v;
        if (v) add("cornice", bay(u, y - 0.1));
        if (v === floors - 1 && !hit) add("crown", bay(u, floors * 3 - (kit === "A" ? 0.1 : 0.15)));
        if (hit) { add(`blast_${r.pick([0, 1])}`, bay(u, y)); continue; }
        let name: string | undefined = i === 0 || i === bays - 1 ? narrow : upper, wide = 1;
        if (!v && front) {
          if (i === door) name = "door_centered_large_01";
          else if (kit === "F" && i === 0 && door >= 2) { name = "door_garage_centered_01"; wide = 2; }
          else if (kit === "F") name = "door_recessed_small_01";
        } else if (!v && i === 0 && (side + 2) % 4 === signSide) name = "door_centered_small_01";
        else if (!front && r() < 0.28) name = undefined;
        if (!name?.startsWith("door") && !v) add("dado", bay(u, 0));
        if (!name) { add("wall", bay(u, y)); continue; }
        const fate = r(), window = name.startsWith("window"), broken = window && fate < 0.42;
        add(name, bay(u, y), broken ? /glass/ : undefined);
        slab("dark", bay(u + wide * 1.5, y + 1.5, -0.62), wide * 3, 3, 0.02);
        if (wide === 2) { add("dado", bay(u, 0)); if (v === floors - 1) add("crown", bay(u + 3, floors * 3 - 0.15)); i++; }
        if (!window) continue;
        // Boarded up in a hurry, or a blind left hanging
        if (fate > 0.42 && fate < 0.58) for (let k = 0; k < 4; k++) slab("wood", bay(u + 1.5 + r.range(-0.06, 0.06), y + 0.85 + k * 0.43, 0.1, r.range(-0.1, 0.1)), kit === "A" && name === narrow ? 1.5 : 2.3, 0.2, 0.035);
        else if (fate > 0.76) slab("cloth", bay(u + 1.5 + r.pick([-0.45, 0.45]), y + 1.5, -0.3, r.range(-0.05, 0.05)), 0.8, 1.7, 0.02);
      }
      for (let i = 0; i <= bays; i++) if (i === 0 || i === bays || kit === "F") if (!(blast && blast[1] === v && (i === blast[0] || i === blast[0] + 1) && i > 0 && i < bays)) add("pier", bay(i * 3, v * 3));
    }
    if (front) { const p = at(door * 3 + 1.5, 3.12, 0.17), w = 2.9; addSign(p, yaw, w); slab("rust", bay(door * 3 + 1.5, 3.12, 0.13), w + 0.1, 0.58, 0.05); }
    else if (o.h >= 11 && bays > 2) { const p = at(4.5, ESCAPE_Y, 0.62); put("modular_fire_escape", { x: p[0], y: p[1], z: p[2], yaw, scale: 0.82 }); }
    if (r() < 0.5) { const p = at(r.range(1.5, len - 1.5), 3.6 + 3 * Math.floor(r() * (floors - 1)), 0.2); put("exterior_aircon_unit", { x: p[0], y: p[1], z: p[2], yaw, scale: 0.62 }); }
    // Masonry below the hole; elsewhere now and then. Never in front of a door.
    const fallen = blast ? blast[0] * 3 + 1.5 : r() < 0.35 ? r.pick([1.5, len - 1.5]) : -1, blocked = front && Math.floor(fallen / 3) === door;
    if (fallen > 0 && !blocked) { const p = local(fallen, 0, 0), k = r.pick([0, 1, 2]); parts.push((a, d) => a.add(`rubble_${k}`, place(p[0], 0, p[2], yaw), d)); }
    const junk = at(r.pick([0.6, len - 0.6]), 0, 0.3), what = r();
    if (what < 0.4) for (const k of [0, 0.55]) put("trashbag", { x: junk[0] + k * c, z: junk[2] - k * s, yaw: r.range(0, 6), scale: 0.85 });
    else if (what < 0.6) put("utility_box_01", { x: junk[0], z: junk[2], yaw, scale: 0.95 });
    else if (what < 0.72) put("fire_hydrant", { x: junk[0], z: junk[2], yaw, scale: 0.8 });
    else if (what < 0.86) put("metal_trash_can", { x: junk[0], z: junk[2], yaw: r.range(0, 6) });
  }
  // Roof: deck, stairhead, tank and vents
  slab("surf:concrete_wall_008", place(0, o.h + 0.02, 0), o.w - 0.1, 0.08, o.d - 0.1);
  const sx = o.w * 0.18, sz = -o.d * 0.14;
  for (let k = 0; k < 4; k++) { const yaw = (k * Math.PI) / 2; add(k ? "wall" : "door_centered_small_01", place(sx, o.h, sz, yaw).multiply(new THREE.Matrix4().makeTranslation(-1.2, 0, 1.2)).scale(new THREE.Vector3(0.8, 0.8, 0.8))); }
  slab("surf:concrete_wall_008", place(sx, o.h + 2.44, sz), 2.7, 0.12, 2.7);
  if (r() < 0.6) parts.push((a, d) => a.add("water_tank", place(-o.w * 0.24, o.h, o.d * 0.18, r.range(0, 1)), d));
  for (let i = 0; i < 2; i++) put("exterior_aircon_unit", { x: o.x + r.range(-0.3, 0) * o.w, y: o.h, z: o.z - r.range(0.1, 0.3) * o.d, yaw: r.pick([0, Math.PI / 2]) });
  return twoDetails(o.x, o.z, 42, (d) => { const a = new Assembly(); for (const p of parts) p(a, d); return a.build(); });
}

/** What is left of a torn-down building. The four are modelled to fit the four obstacles, in the order of the map. */
function ruin(o: Obstacle, index: number) {
  const m = place(0, 0, 0, o.w > o.d ? 0 : Math.PI / 2), paint: P3 = index % 2 ? [0.5, 0.47, 0.4] : [0.95, 0.9, 0.86];
  return twoDetails(o.x, o.z, 30, (d) => { const a = new Assembly(); a.add(`ruin_${index}`, m, d, paint); return a.build(); });
}

function cover(b: Builder, o: Obstacle, r: Random, put: (n: PropName, p: Placement) => void) {
  const long = o.w > o.d, len = long ? o.w : o.d, yaw = long ? 0 : Math.PI / 2, n = Math.max(1, Math.round(len / 1.57));
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + ((i + 0.5) * len) / n;
    put("concrete_road_barrier_02", { x: o.x + (long ? t : 0), z: o.z + (long ? 0 : t), yaw: yaw + r.range(-0.03, 0.03), scale: [len / n / 1.57, 0.92, 2] });
  }
  if (r() < 0.6) put("Barrel_01", { x: o.x + (long ? len / 2 + 0.1 : 0), z: o.z + (long ? 0 : len / 2 + 0.1), yaw: r.range(0, 6), scale: 0.95 });
}

/** Puts the lowest landing of a fire escape 3.7 m up, clear of the doors and of players' heads. */
const ESCAPE_Y = 6.7;

/** Abandoned cars in the order they are used, so that no two alike stand next to each other. */
const CARS: PropName[] = ["burnt_car", "vaz_2104", "necro_car", "covered_car"];

/** Stands the model that belongs to an obstacle on its footprint. */
function furnish(o: Obstacle, r: Random, put: (n: PropName, p: Placement) => void, nextCar: () => PropName) {
  const { x, z } = o, along = o.w > o.d ? Math.PI / 2 : 0;
  switch (o.kind) {
    case "car": return put(nextCar(), { x, z, yaw: along + (r() < 0.5 ? Math.PI : 0) + r.range(-0.05, 0.05) });
    case "truck": return put("ural_4320", { x, z, yaw: along });
    case "dumpster": return put("dumpster", { x, z, yaw: OBSTACLES.some((b) => isBuilding(b) && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - 1 - b.z) < b.d / 2) ? 0 : Math.PI });
    case "barricade": return [-0.92, 0.92].forEach((t, i) => put("road_closed", { x, z: z + t, yaw: -Math.PI / 2 + (i ? 0.06 : -0.09) }));
    case "pole": return put("utility_pole", { x, z, yaw: onMainStreet(x, z) ? Math.PI / 2 : 0 });
    case "painted": return [-0.97, 0.97].forEach((t) => put("painted_barrier", { x: x + t, z, yaw: r.range(-0.03, 0.03), scale: [1, 1, 1.8] }));
  }
}

/** Power lines hanging between the poles, on into the haze at both ends. One line follows the main street, one crosses the city. */
function wires(): THREE.Mesh {
  const poles = OBSTACLES.filter((o) => o.kind === "pole"), spans: THREE.BufferGeometry[] = [];
  for (const street of [true, false]) {
    const line = poles.filter((p) => onMainStreet(p.x, p.z) === street), stops = [-66, ...line.map((p) => (street ? p.x : p.z)).sort((a, b) => a - b), 66], other = street ? line[0].z : line[0].x;
    stops.slice(1).forEach((to, i) => { for (const side of [-1.5, 0.28, 1.5]) {
      const from = stops[i], sag = (to - from) * 0.028, at = (t: number, y: number) => (street ? new THREE.Vector3(t, y, other + side) : new THREE.Vector3(other + side, y, t));
      spans.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(at(from, 8.05), at((from + to) / 2, 8.05 - sag * 2), at(to, 8.05)), 14, 0.013, 4));
    } });
  }
  return new THREE.Mesh(mergeGeometries(spans)!, new THREE.MeshStandardMaterial({ color: "#0c0c0c", roughness: 0.9 }));
}

/** The quarantine wall, the city that goes on behind it, and the thing that came down on it. */
function outskirts(put: (n: PropName, p: Placement) => void, out: THREE.Object3D[], r: Random) {
  const e = ARENA_HALF + 0.5, step = 1.545, n = Math.ceil((e * 2) / step);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) for (const across of [false, true]) {
    const t = -e + (i + 0.5) * step, lean = r() < 0.12 ? r.range(-0.05, 0.05) : 0, p = { yaw: (across ? Math.PI / 2 : 0) + r.range(-0.012, 0.012), tilt: lean };
    put(r() < 0.12 ? "blast_wall_painted" : "blast_wall", across ? { ...p, x: s * e, z: t } : { ...p, x: t, z: s * e });
  }
  // First row behind the wall: real bays on the side that faces the arena.
  for (let side = 0; side < 4; side++) {
    const a = new Assembly(), yaw = (side * Math.PI) / 2, turn = new THREE.Matrix4().makeRotationY(yaw);
    for (let x = -78; x < 74;) {
      const bays = Math.floor(r.range(3, 7)), floors = Math.floor(r.range(3, 7)), f = r.pick(FACADES), z = -(68 + r.range(0, 3)), w = bays * 3;
      const names = f.kit === "A" ? ["window_centered_large_01", "window_centered_double_02"] : ["window_tall_large_02", "window_centered_large_02"], name = r.pick(names), torn = r() < 0.45 ? r.pick([0, bays - 1]) : -9;
      for (let i = 0; i < bays; i++) {
        const tall = Math.max(1, floors - Math.max(0, 2 - Math.abs(i - torn))), at = (v: number) => turn.clone().multiply(place(x + i * 3, v, z));
        for (let v = 0; v < tall; v++) {
          const hit = r() < 0.03;
          a.add(`${f.kit}_${hit ? "blast_0" : name}`, at(v * 3), "far", f.paint, r() < 0.5 ? /glass/ : undefined);
          if (!hit) a.slab("dark", turn.clone().multiply(place(x + i * 3 + 1.5, v * 3 + 1.5, z - 0.62)), 3, 3, 0.02);
          if (v) a.add(`${f.kit}_cornice`, at(v * 3 - 0.1), "far");
        }
        if (tall === floors) a.add(`${f.kit}_crown`, at(floors * 3 - 0.12), "far");
        // The house behind that front: side walls, back and roof
        a.slab("surf:brick_wall_10", turn.clone().multiply(place(x + i * 3 + 1.5, (tall * 3) / 2, z - 5.4)), 3, tall * 3 - 0.1, 9.4, [0.7, 0.68, 0.66]);
      }
      if (torn < 0 && r() < 0.6) a.add("water_tank", turn.clone().multiply(place(x + w * 0.4, floors * 3, z - 3.5)), "far");
      x += w + (r() < 0.4 ? r.range(3, 6) : 0.4);
    }
    out.push(a.build(false));
  }
  out.push(...skyline(r));
  const spire = new Assembly();
  spire.add("spire", new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.08, 0.5, -0.5, "YXZ")).setPosition(-104, -6, -100), "near", [0.22, 0.25, 0.29]);
  out.push(spire.build(false));
}

/** Taller blocks further out. Each is a cluster of 3 m columns, so that shelled corners can be missing, and wears pictures of real facades. */
function skyline(r: Random): THREE.Object3D[] {
  const sets = assets().skyline.map(() => ({ pos: [] as number[], nor: [] as number[], uv: [] as number[], col: [] as number[] })), roofs = new Assembly();
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2 + r.range(-0.04, 0.04), d = r.range(98, 140) * (1 + 0.16 * Math.abs(Math.sin(a * 2))), cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    const nx = Math.floor(r.range(3, 6)), nz = Math.floor(r.range(3, 6)), floors = Math.floor(r.range(5, 14)), kind = r.pick([0, 0, 1]), set = sets[kind], u0 = Math.floor(r() * 5), tint = r.pick<P3>([[0.74, 0.92, 1.05], [0.86, 0.98, 1], [0.66, 0.78, 0.84], [0.8, 0.8, 0.8]]);
    const wound = r() < 0.6 ? { x: r.pick([-1, nx]), z: r.pick([-1, nz]), size: r.range(2, 4.5) } : undefined;
    const height = (x: number, z: number) => {
      if (x < 0 || z < 0 || x >= nx || z >= nz) return 0;
      const bite = wound ? Math.max(0, wound.size - Math.hypot(x - wound.x, z - wound.z)) : 0;
      return Math.max(1, Math.round(floors - bite * 1.6));
    };
    const X = (x: number) => cx + (x - nx / 2) * 3, Z = (z: number) => cz + (z - nz / 2) * 3;
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) {
      const h = height(x, z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const low = height(x + dx, z + dz);
        if (low >= h) continue;
        // Left and right edge of this face, seen from outside
        const [ax, az, bx, bz] = dx > 0 ? [x + 1, z + 1, x + 1, z] : dx < 0 ? [x, z, x, z + 1] : dz > 0 ? [x, z + 1, x + 1, z + 1] : [x + 1, z, x, z];
        const u = (u0 + (dx ? z : x)) / 5, c: [number, number, number, number, number][] = [[ax, low, az, u, low / 4], [bx, low, bz, u + 0.2, low / 4], [bx, h, bz, u + 0.2, h / 4], [ax, h, az, u, h / 4]];
        for (const k of [0, 1, 2, 0, 2, 3]) {
          set.pos.push(X(c[k][0]), c[k][1] * 3, Z(c[k][2]));
          set.nor.push(dx, 0, dz);
          set.uv.push(c[k][3], 1 - c[k][4]); // compressed pictures are stored top row first
          set.col.push(...tint);
        }
        if (h === floors) roofs.slab("surf:concrete_wall_008", place(X(x + 0.5 + dx * 0.5), h * 3, Z(z + 0.5 + dz * 0.5)), dx ? 0.8 : 3.8, 0.7, dx ? 3.8 : 0.8, [0.6, 0.6, 0.6]);
      }
      roofs.slab("surf:concrete_wall_008", place(X(x + 0.5), h * 3 - 0.05, Z(z + 0.5)), 3, 0.1, 3, [0.6, 0.6, 0.6]);
    }
    if (r() < 0.4) roofs.add("water_tank", place(cx, height(nx >> 1, nz >> 1) * 3, cz, 0, 1.5), "far");
  }
  return [roofs.build(false), ...sets.map((s, i) => {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [["position", s.pos, 3], ["normal", s.nor, 3], ["uv", s.uv, 2], ["color", s.col, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: assets().skyline[i], vertexColors: true, roughness: 0.9 }));
  })];
}

function sign(s: { text: string; at: P3; yaw: number; width: number }) {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = 512; c.height = 56;
  const dark = s.text.length % 2 === 0, r = random(s.text.length * 97);
  g.fillStyle = dark ? "#22302f" : "#b7ad95";
  g.fillRect(0, 0, 512, 56);
  g.fillStyle = dark ? "#c9bd9a" : "#3a2320";
  g.font = "700 38px Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(s.text, 256, 30, 480);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "20,16,12" : "96,62,38"},${r() * 0.35})`; g.fillRect(r() * 512, r() * 56, r() * 16, r() * (r() < 0.3 ? 40 : 6)); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(s.width, 0.5), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
  mesh.position.set(...s.at);
  mesh.rotation.y = s.yaw;
  return mesh;
}

/** Some files hold the same thing twice, new and weathered. Only the weathered one is wanted. */
const SPARE = /^(fire_hydrant|exterior_aircon_unit_01)$/;

/** Instanced draws, one per prop part. Detailed props are split by district so that those out of view cost nothing. */
function instances(props: Placements): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], place = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [name, all] of props) {
    const scene = assets().props[name].scene, parts: THREE.Mesh[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (o instanceof THREE.Mesh && !SPARE.test((o.material as THREE.Material).name)) parts.push(o); });
    // Smaller versions of the pictures blur thin leaves away, so the limit for cutting them out is low.
    for (const o of parts) if ((o.material as THREE.Material).alphaTest > 0) (o.material as THREE.Material).alphaTest = 0.2;
    if (name === "cardboard") for (const o of parts) (o.material as THREE.MeshStandardMaterial).color.set("#7d6c55"); // months of rain
    const triangles = parts.reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0), districts = new Map<string, Placement[]>();
    for (const p of all) {
      const key = triangles * all.length > 20000 ? `${Math.floor(p.x / 24)},${Math.floor(p.z / 24)}` : "";
      (districts.get(key) ?? districts.set(key, []).get(key)!).push(p);
    }
    for (const list of districts.values()) for (const o of parts) {
      const mesh = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      list.forEach((p, i) => {
        const s = p.scale ?? 1;
        place.compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), q.setFromEuler(e.set(p.tilt ?? 0, p.yaw ?? 0, 0, "YXZ")), typeof s === "number" ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
        mesh.setMatrixAt(i, place.multiply(o.matrixWorld));
      });
      mesh.castShadow = !/exterior_aircon|manhole|trashbag|blast_wall|grass|branch|wheel_rim/.test(name);
      mesh.receiveShadow = true;
      mesh.userData.shared = true;
      mesh.computeBoundingSphere();
      out.push(mesh);
    }
  }
  return out;
}
