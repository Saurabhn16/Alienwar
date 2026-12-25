import { ARENA_HALF, OBSTACLES, type Obstacle } from "@last16/shared";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { assets, type PropName } from "../assets";
import { Builder, random, type MaterialName, type Random } from "./builder";

type P3 = [number, number, number];
interface Placement { x: number; y?: number; z: number; yaw?: number; scale?: number | P3; tilt?: number }
type Placements = Map<PropName, Placement[]>;

const isCar = (o: Obstacle) => o.h === 1.4, isBuilding = (o: Obstacle) => o.h >= 6, isWall = (o: Obstacle) => o.h === 3;
const FACADES: { wall: MaterialName; tint: P3; trim: P3 }[] = [
  { wall: "brick_wall_10", tint: [1.15, 1.02, 0.95], trim: [0.62, 0.59, 0.54] }, { wall: "damaged_plaster", tint: [0.62, 0.62, 0.6], trim: [0.42, 0.41, 0.39] },
  { wall: "worn_brick_wall", tint: [0.92, 0.88, 0.85], trim: [0.5, 0.48, 0.45] }, { wall: "concrete_wall_008", tint: [0.7, 0.7, 0.7], trim: [0.5, 0.5, 0.5] },
  { wall: "cracked_concrete_wall", tint: [0.62, 0.6, 0.56], trim: [0.46, 0.44, 0.42] },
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
  return <primitive object={city} />;
}

function createCity() {
  const b = new Builder(), props: Placements = new Map(), group = new THREE.Group(), r = random(1616);
  const put = (name: PropName, p: Placement) => void (props.get(name) ?? props.set(name, []).get(name)!).push(p);
  const signs: { text: string; at: P3; yaw: number; width: number }[] = [];
  streets(b, r, put);
  let shop = 0, car = 0;
  OBSTACLES.forEach((o, i) => {
    const own = random(700 + i * 31);
    if (isBuilding(o)) building(b, o, own, put, (at, yaw, width) => signs.push({ text: SHOPS[shop++ % SHOPS.length], at, yaw, width }), FACADES[i % FACADES.length]);
    else if (isWall(o)) ruin(b, o, own);
    else if (isCar(o)) {
      const yaw = o.w > o.d ? Math.PI / 2 : 0;
      if (car++ % 3 === 2) put("covered_car", { x: o.x, z: o.z, yaw: yaw + own.range(-0.05, 0.05) });
      else wreck(b, o, own, yaw, put);
    } else cover(b, o, own, put);
  });
  outskirts(b, random(99));
  group.add(b.build(), ...signs.map(sign), ...instances(props));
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
    b.quad("asphalt_02", [x, 0, z + step], [x + step, 0, z + step], [x + step, 0, z], [x, 0, z], [shade(x, z + step), shade(x + step, z + step), shade(x + step, z), shade(x, z)]);
  const free = (x: number, z: number, gap: number) => !OBSTACLES.some((o) => Math.abs(x - o.x) < o.w / 2 + gap && Math.abs(z - o.z) < o.d / 2 + gap);

  for (const o of OBSTACLES.filter(isBuilding)) {
    // Pavement around each building, with a slim kerb
    const m = 2.1, y = 0.018, x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
    const strip = (ax: number, az: number, bx: number, bz: number, s: [number, number, number, number]) => b.quad("concrete_pavement", [ax, y, bz], [bx, y, bz], [bx, y, az], [ax, y, az], s, [0.62, 0.62, 0.62]);
    strip(x0 - m, z1, x1 + m, z1 + m, [0.85, 0.85, 0.42, 0.42]);
    strip(x0 - m, z0 - m, x1 + m, z0, [0.42, 0.42, 0.85, 0.85]);
    strip(x0 - m, z0, x0, z1, [0.85, 0.42, 0.42, 0.85]);
    strip(x1, z0, x1 + m, z1, [0.42, 0.85, 0.85, 0.42]);
    for (const s of [-1, 1]) {
      b.box("concrete_wall_008", o.x, 0.014, o.z + s * (o.d / 2 + m), o.w + m * 2 + 0.16, 0.028, 0.16, { tint: [0.6, 0.6, 0.6] });
      b.box("concrete_wall_008", o.x + s * (o.w / 2 + m), 0.014, o.z, 0.16, 0.028, o.d + m * 2 + 0.16, { tint: [0.6, 0.6, 0.6] });
    }
    // Street lamps stand hard against a corner, where nobody can walk.
    if (r() < 0.75) put("street_lamp_01", { x: r() < 0.5 ? x0 - 0.12 : x1 + 0.12, z: r() < 0.5 ? z0 - 0.12 : z1 + 0.12, yaw: r.pick([0, Math.PI / 2]), scale: 1.15, tilt: r() < 0.25 ? r.range(0.05, 0.12) : 0 });
  }
  // Worn lane markings on the avenues
  for (const at of [-28, 0, 28]) for (let d = -57; d < 57; d += 5) for (const [x, z, along] of [[at + 5, d, 1], [d, at + 21, 0]] as const) {
    if (!free(x, z, 2.6) || r() < 0.16) continue;
    const w = along ? 0.14 : 2.3, l = along ? 2.3 : 0.14, k = r.range(0.28, 0.6);
    b.quad("paint", [x - w / 2, 0.008, z + l / 2], [x + w / 2, 0.008, z + l / 2], [x + w / 2, 0.008, z - l / 2], [x - w / 2, 0.008, z - l / 2], [k, k * r.range(0.5, 1), k, k * r.range(0.5, 1)], [0.8, 0.78, 0.7]);
  }
  for (const [x, z] of [[5, -24], [5, 8], [33, 26], [-23, 26], [-23, -28]] as const) for (let i = -3; i <= 3; i++) {
    if (!free(x + i * 0.95, z, 1.4)) continue;
    b.quad("paint", [x + i * 0.95 - 0.24, 0.008, z + 1.4], [x + i * 0.95 + 0.24, 0.008, z + 1.4], [x + i * 0.95 + 0.24, 0.008, z - 1.4], [x + i * 0.95 - 0.24, 0.008, z - 1.4], [0.5, r.range(0.25, 0.6), 0.5, r.range(0.25, 0.6)], [0.8, 0.79, 0.74]);
  }
  // Scattered litter: small enough to step over, so it never hides or blocks anyone.
  for (let i = 0; i < 420; i++) {
    const x = r.range(-59, 59), z = r.range(-59, 59);
    if (!free(x, z, 0.2)) continue;
    const s = r.range(0.04, 0.16);
    b.box(r() < 0.7 ? "rubble" : "worn_brick_wall", x, s * 0.25, z, s * r.range(0.8, 2), s * 0.6, s, { yaw: r.range(0, 6), roll: r.range(-0.2, 0.2), tint: [0.75, 0.72, 0.68] });
  }
  for (let i = 0; i < 90; i++) {
    const x = r.range(-59, 59), z = r.range(-59, 59), a = r.range(0, 6), w = r.range(0.1, 0.16);
    if (free(x, z, 0.4)) b.box("paint", x, 0.012, z, w, 0.003, w * 1.4, { yaw: a, tint: [0.62, 0.6, 0.54] });
  }
}

/** Broken masonry heaped against the foot of a wall, no deeper than a player's own radius. */
function heap(b: Builder, r: Random, x: number, z: number, along: number, axis: "x" | "z", out: number, m: MaterialName) {
  for (let i = 0; i < along * 5; i++) {
    const t = r.range(-along / 2, along / 2), d = r.range(0, 0.3), s = r.range(0.1, 0.3) * (1 - d), px = axis === "x" ? x + t : x + out * d, pz = axis === "x" ? z + out * d : z + t;
    b.box(r() < 0.6 ? m : "rubble", px, s * 0.3 + (0.3 - d) * 0.35 * r(), pz, s * r.range(1, 1.8), s, s, { yaw: r.range(0, 6), roll: r.range(-0.6, 0.6), shade: r.range(0.55, 0.95) });
  }
}

function building(b: Builder, o: Obstacle, r: Random, put: (n: PropName, p: Placement) => void, addSign: (at: P3, yaw: number, width: number) => void, f: (typeof FACADES)[number]) {
  const floors = Math.max(2, Math.round(o.h / 3)), ground = Math.min(3.1, o.h / floors + 0.2), floorH = (o.h - ground) / (floors - 1), signSide = r.pick([0, 1, 2, 3]);
  const wounded = r() < 0.55 ? Math.floor(r() * 4) : -1;
  for (let side = 0; side < 4; side++) {
    const yaw = (side * Math.PI) / 2, len = side % 2 ? o.d : o.w, depth = (side % 2 ? o.w : o.d) / 2, c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
    /** Facade coordinates: u to the right, v up, n outwards. */
    const at = (u: number, v: number, n: number): P3 => [o.x + u * c + (depth + n) * s, v, o.z - u * s + (depth + n) * c];
    const face = (m: MaterialName, u0: number, v0: number, u1: number, v1: number, n: number, tint: P3, shade?: [number, number, number, number]) =>
      b.quad(m, at(u0, v0, n), at(u1, v0, n), at(u1, v1, n), at(u0, v1, n), shade ?? [dark(v0), dark(v0), dark(v1), dark(v1)], tint);
    const slab = (m: MaterialName, u: number, v: number, w: number, h: number, n0: number, n1: number, tint: P3, shade = 1) => {
      const p = at(u, v, (n0 + n1) / 2);
      b.box(m, p[0], p[1], p[2], w, h, n1 - n0, { yaw, tint, shade, bottom: true });
    };
    // Soot below each storey and near the street
    const dark = (v: number) => 0.55 + 0.45 * Math.min(1, v / 2.2);
    const bays = Math.max(2, Math.floor(len / 2.1)), bay = len / bays, trim = f.trim;

    for (let floor = 0; floor < floors; floor++) {
      const v0 = floor ? ground + (floor - 1) * floorH : 0, v1 = floor ? v0 + floorH : ground;
      for (let i = 0; i < bays; i++) {
        const u0 = -len / 2 + i * bay, u1 = u0 + bay, mid = (u0 + u1) / 2, shopfront = floor === 0, door = shopfront && i === Math.floor(bays / 2);
        const w = shopfront ? bay * 0.8 : Math.min(1.25, bay * 0.58), lo = v0 + (shopfront ? (door ? 0.02 : 0.55) : floorH * 0.3), hi = v1 - (shopfront ? 0.72 : floorH * 0.18);
        const a = mid - w / 2, e = mid + w / 2, broken = side === wounded && floor === floors - 1 && r() < 0.7;
        const deep = -0.22;
        face(f.wall, u0, v0, u1, lo, 0, f.tint);
        face(f.wall, u0, hi, u1, v1, 0, f.tint);
        face(f.wall, u0, lo, a, hi, 0, f.tint);
        face(f.wall, e, lo, u1, hi, 0, f.tint);
        // Sides of the opening
        const t: P3 = [f.tint[0] * 0.7, f.tint[1] * 0.7, f.tint[2] * 0.7];
        b.quad(f.wall, at(a, lo, 0), at(a, lo, deep), at(a, hi, deep), at(a, hi, 0), [0.9, 0.35, 0.3, 0.7], t);
        b.quad(f.wall, at(e, lo, deep), at(e, lo, 0), at(e, hi, 0), at(e, hi, deep), [0.35, 0.9, 0.7, 0.3], t);
        b.quad(f.wall, at(a, hi, deep), at(e, hi, deep), at(e, hi, 0), at(a, hi, 0), [0.25, 0.25, 0.5, 0.5], t);
        b.quad(f.wall, at(a, lo, 0), at(e, lo, 0), at(e, lo, deep), at(a, lo, deep), [1, 1, 0.45, 0.45], t);
        if (broken) {
          face("dark", a, lo, e, hi, deep, [0.012, 0.011, 0.01], [1, 1, 1, 1]);
          for (let k = 0; k < 7; k++) slab(f.wall, r.range(a, e), lo + r.range(0, 0.35), r.range(0.15, 0.45), r.range(0.12, 0.4), deep, r.range(-0.1, 0.06), f.tint, 0.7);
          for (let k = 0; k < 3; k++) slab("steel", r.range(a, e), hi - 0.2, 0.018, r.range(0.3, 0.7), -0.12, -0.1, [0.12, 0.07, 0.04]);
          face("dark", u0 + 0.05, hi, u1 - 0.05, Math.min(v1, hi + 0.5), 0.004, [0.03, 0.028, 0.026], [1, 1, 1, 1]);
          continue;
        }
        if (shopfront && !door && r() < 0.42) {
          // Rolled-down shutter
          face("rusty_painted_metal", a, lo, e, hi, -0.1, r.pick<P3>([[0.34, 0.42, 0.44], [0.42, 0.4, 0.34], [0.5, 0.34, 0.28]]), [0.6, 0.6, 0.85, 0.85]);
          for (let v = lo + 0.12; v < hi; v += 0.14) slab("steel", mid, v, w, 0.02, -0.1, -0.075, [0.14, 0.14, 0.14]);
          continue;
        }
        // Dim room behind the glass
        face("dark", a, lo, e, hi, deep, [0.022, 0.024, 0.026], [1, 1, 0.4, 0.4]);
        const frame: P3 = shopfront ? [0.05, 0.05, 0.052] : [0.16, 0.15, 0.13], bar = shopfront ? 0.06 : 0.05;
        for (const u of [a + bar / 2, e - bar / 2, ...(door ? [] : [mid])]) slab("paint", u, (lo + hi) / 2, bar, hi - lo, -0.17, -0.11, frame);
        for (const v of [lo + bar / 2, hi - bar / 2, ...(shopfront ? [] : [lo + (hi - lo) * 0.55])]) slab("paint", mid, v, w, bar, -0.17, -0.11, frame);
        const fate = r();
        if (door) {
          slab("paint", mid - w * 0.24, (lo + hi) / 2 - 0.1, w * 0.46, hi - lo - 0.25, -0.16, -0.12, [0.09, 0.075, 0.06]);
          slab("steel", mid - 0.09, 1.02, 0.03, 0.3, -0.12, -0.08, [0.3, 0.28, 0.25]);
        } else if (fate < 0.2) {
          // Boarded up in a hurry
          for (let k = 0; k < 4; k++) {
            const p = at(mid + r.range(-0.04, 0.04), lo + (hi - lo) * (0.14 + k * 0.24), 0.02);
            b.box("paint", p[0], p[1], p[2], w * 1.12, 0.19, 0.03, { yaw, roll: r.range(-0.09, 0.09), tint: [0.2 * r.range(0.8, 1.2), 0.15, 0.095] });
          }
        } else for (const [g0, g1] of shopfront ? [[a, mid], [mid, e]] : [[a, mid], [mid, e]]) {
          // Whole panes reflect the sky; broken ones leave shards in the frame.
          if (fate > 0.62) { const n = -0.14 + r.range(-0.004, 0.004); b.quad("glass", at(g0, lo, n), at(g1, lo, n), at(g1, hi, n + r.range(-0.006, 0.006)), at(g0, hi, n), 1, [0.075, 0.085, 0.088]); continue; }
          for (let k = 0; k < 5; k++) {
            const top = r() < 0.4, u = r.range(g0, g1 - 0.1), wide = r.range(0.1, 0.3), tall = r.range(0.12, 0.6) * (top ? -1 : 1), base = top ? hi : lo, tip = Math.min(g1, u + wide * r());
            const pts: [P3, P3, P3] = [at(u, base, -0.14), at(Math.min(g1, u + wide), base, -0.14), at(tip, base + tall, -0.14)];
            if (top) b.quad("glass", pts[1], pts[0], pts[2], pts[2], 1, [0.1, 0.115, 0.12]);
            else b.quad("glass", pts[0], pts[1], pts[2], pts[2], 1, [0.1, 0.115, 0.12]);
          }
        }
        if (!shopfront) {
          slab("concrete_wall_008", mid, lo - 0.05, w + 0.24, 0.1, -0.02, 0.1, trim);
          slab("concrete_wall_008", mid, hi + 0.09, w + 0.2, 0.18, -0.02, 0.05, trim);
          // Rain streaks under the sill
          b.quad("dark", at(a + 0.05, lo - 0.75, 0.003), at(a + 0.16, lo - 0.75, 0.003), at(a + 0.2, lo - 0.1, 0.003), at(a, lo - 0.1, 0.003), 1, [0.05, 0.047, 0.042]);
          if (r() < 0.1) { const p = at(mid, lo - 0.02, 0.17); put("exterior_aircon_unit", { x: p[0], y: p[1], z: p[2], yaw, scale: 0.62 }); }
        }
      }
      slab("concrete_wall_008", 0, v1 - 0.02, len + 0.1, floor ? 0.12 : 0.2, -0.05, floor ? 0.06 : 0.11, trim);
    }
    // Corner piers, plinth and drainpipe
    for (const u of [-1, 1]) slab("concrete_wall_008", u * (len / 2 - 0.17), o.h / 2, 0.34, o.h, -0.05, 0.045, trim, 0.9);
    slab("concrete_wall_008", 0, 0.2, len + 0.06, 0.4, -0.05, 0.05, trim, 0.62);
    slab("steel", len / 2 - 0.45, o.h / 2, 0.09, o.h, 0.05, 0.14, [0.1, 0.1, 0.095]);
    if (side === signSide) { const w = Math.min(len * 0.8, 5); slab("steel", 0, ground - 0.36, w + 0.12, 0.6, 0.02, 0.12, [0.035, 0.035, 0.038]); addSign(at(0, ground - 0.36, 0.124), yaw, w); }
    else if (r() < 0.4) {
      // Torn awning
      const n = 0.62, w = bay * 1.4, v = ground - 0.3, tint = r.pick<P3>([[0.2, 0.055, 0.045], [0.06, 0.11, 0.1], [0.2, 0.17, 0.11]]);
      for (let k = 0; k < 6; k++) { const a = -w / 2 + (k * w) / 6, e = a + w / 6, d = r() < 0.2 ? 0.25 : n * r.range(0.9, 1), q: P3 = k % 2 ? tint : [0.4, 0.38, 0.33];
        b.quad("paint", at(a, v - 0.42, d), at(e, v - 0.42, d), at(e, v, 0.05), at(a, v, 0.05), [0.9, 0.9, 0.6, 0.6], q); b.quad("paint", at(e, v - 0.42, d), at(a, v - 0.42, d), at(a, v, 0.05), at(e, v, 0.05), 0.35, q); }
    } else if (floors > 2 && len > 6.5 && r() < 0.6) { const p = at(-len * 0.12, 3.7, 0.62); put("modular_fire_escape", { x: p[0], y: p[1], z: p[2], yaw, scale: 0.82 }); }
    if (side === wounded || r() < 0.25) { const p = at(r.range(-len / 4, len / 4), 0, 0); heap(b, r, p[0], p[2], r.range(1.4, 3), side % 2 ? "z" : "x", side % 2 ? s : c, f.wall); }
    const junk = at(r.range(-len * 0.35, len * 0.35), 0, 0.24), what = r();
    if (what < 0.35) put("trashbag", { x: junk[0], z: junk[2], yaw: r.range(0, 6), scale: 0.85 });
    else if (what < 0.55) put("utility_box_01", { x: junk[0], z: junk[2], yaw, scale: 0.95 });
    else if (what < 0.7) put("fire_hydrant", { x: junk[0], z: junk[2], yaw, scale: 0.8 });
    else if (what < 0.8) put("old_tyre", { x: junk[0], y: 0.3, z: junk[2], yaw, tilt: 0.2 });
    // Parapet, bitten away on the damaged side
    for (let u = -len / 2; u < len / 2 - 0.01; u += 0.5) { const h = side === wounded ? r.range(0.05, 0.6) : 0.55; slab(f.wall, u + 0.25, o.h + h / 2, 0.5, h, -0.24, 0, f.tint); }
  }
  b.box("concrete_wall_008", o.x, o.h - 0.05, o.z, o.w - 0.4, 0.1, o.d - 0.4, { tint: [0.35, 0.35, 0.34] });
  // Roof: stairwell, vents, water tank, aerials
  b.box(f.wall, o.x + o.w * 0.18, o.h + 1.05, o.z - o.d * 0.14, 2, 2.1, 1.8, { tint: f.tint, shade: 0.9 });
  if (r() < 0.55) {
    const x = o.x - o.w * 0.2, z = o.z + o.d * 0.15;
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box("steel", x + i * 0.62, o.h + 0.8, z + j * 0.62, 0.09, 1.6, 0.09, { tint: [0.09, 0.075, 0.06] });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; b.box("paint", x + Math.cos(a) * 0.8, o.h + 2.3, z + Math.sin(a) * 0.8, 0.12, 1.5, 0.55, { yaw: -a, tint: [0.16, 0.115, 0.075] }); }
    b.box("steel", x, o.h + 3.1, z, 1.5, 0.12, 1.5, { yaw: 0.78, tint: [0.1, 0.09, 0.08] });
  }
  for (let i = 0; i < 2; i++) put("exterior_aircon_unit", { x: o.x + r.range(-0.3, 0.1) * o.w, y: o.h, z: o.z + r.range(-0.3, 0.3) * o.d, yaw: r.pick([0, Math.PI / 2]) });
  b.box("steel", o.x + o.w * 0.3, o.h + 1.9, o.z + o.d * 0.25, 0.05, 3.8, 0.05, { tint: [0.08, 0.08, 0.08] });
}

/** What is left of a torn-down building: a thick wall with a jagged top and an old window line. */
function ruin(b: Builder, o: Obstacle, r: Random) {
  const long = o.w > o.d, len = long ? o.w : o.d, thick = long ? o.d : o.w, m: MaterialName = r() < 0.5 ? "worn_brick_wall" : "cracked_concrete_wall", tint: P3 = [0.8, 0.77, 0.73], yaw = long ? 0 : Math.PI / 2;
  const n = Math.ceil(len / 0.55), w = len / n;
  let h = r.range(0.1, 0.6);
  for (let i = 0; i < n; i++) {
    h = Math.max(0, Math.min(1.1, h + r.range(-0.4, 0.4)));
    const t = -len / 2 + (i + 0.5) * w, x = long ? o.x + t : o.x, z = long ? o.z : o.z - t;
    b.box(m, x, (o.h + h) / 2, z, w + 0.002, o.h + h, thick * 0.94, { yaw, tint, shade: 0.95 });
    if (r() < 0.35) b.box("steel", x, o.h + h + 0.25, z + r.range(-0.2, 0.2), 0.02, 0.6, 0.02, { yaw: r(), roll: r.range(-0.5, 0.5), tint: [0.15, 0.085, 0.05] });
  }
  for (const s of [-1, 1]) {
    b.box("concrete_wall_008", o.x + (long ? 0 : s * thick * 0.48), 1.5, o.z + (long ? s * thick * 0.48 : 0), len, 0.22, 0.1, { yaw, tint: [0.55, 0.53, 0.5] });
    for (let i = 0; i < len / 2.4; i++) {
      const t = -len / 2 + 1.2 + i * 2.4, x = long ? o.x + t : o.x + s * thick * 0.472, z = long ? o.z + s * thick * 0.472 : o.z + t;
      b.box("dark", x, 2.25, z, 0.9, 1, 0.02, { yaw, tint: [0.03, 0.028, 0.026] });
    }
    heap(b, r, o.x + (long ? 0 : (s * thick) / 2), o.z + (long ? (s * thick) / 2 : 0), len * 0.9, long ? "x" : "z", s, m);
  }
}

function cover(b: Builder, o: Obstacle, r: Random, put: (n: PropName, p: Placement) => void) {
  const long = o.w > o.d, len = long ? o.w : o.d, yaw = long ? 0 : Math.PI / 2, n = Math.max(1, Math.round(len / 1.57));
  for (let i = 0; i < n; i++) {
    const t = -len / 2 + ((i + 0.5) * len) / n;
    put("concrete_road_barrier_02", { x: o.x + (long ? t : 0), z: o.z + (long ? 0 : t), yaw: yaw + r.range(-0.03, 0.03), scale: [len / n / 1.57, 0.92, 2] });
  }
  if (r() < 0.6) put("Barrel_01", { x: o.x + (long ? len / 2 + 0.1 : 0), z: o.z + (long ? 0 : len / 2 + 0.1), yaw: r.range(0, 6), scale: 0.95 });
}

/** Burnt-out saloon car, built to the same box the server uses. */
function wreck(b: Builder, o: Obstacle, r: Random, yaw: number, put: (n: PropName, p: Placement) => void) {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (x: number, y: number, z: number): P3 => [o.x + x * c + z * s, y, o.z - x * s + z * c];
  const paint = r.pick<P3>([[0.3, 0.33, 0.36], [0.42, 0.24, 0.17], [0.27, 0.32, 0.26], [0.4, 0.36, 0.28]]), W = 0.88;
  // Cross-sections from tail to nose: [z, belt height, half width, sill height]
  const hull: P3[][] = ([[-2.18, 0.74, 0.76, 0.36], [-2.05, 0.9, 0.84, 0.27], [-1.2, 0.95, W, 0.25], [0, 0.93, W, 0.25], [0.95, 0.92, W, 0.25], [1.7, 0.83, 0.85, 0.27], [2.12, 0.7, 0.77, 0.32], [2.22, 0.56, 0.7, 0.38]] as const)
    .map(([z, y, w, l]) => [at(-w, l, z), at(-w * 1.02, (l + y) / 2, z), at(-w * 0.95, y, z), at(w * 0.95, y, z), at(w * 1.02, (l + y) / 2, z), at(w, l, z)]);
  const m: MaterialName = "rusty_painted_metal";
  hull.slice(1).forEach((q, i) => { const p = hull[i]; for (let k = 0; k < 5; k++) b.quad(m, p[k + 1], q[k + 1], q[k], p[k], k === 0 ? [0.8, 0.8, 0.4, 0.4] : k === 4 ? [0.4, 0.4, 0.8, 0.8] : 1, paint); });
  for (const [e, flip] of [[hull[0], false], [hull.at(-1)!, true]] as const) { const [a, d, f, g, h, i] = e; for (const [w, x, y, z] of [[a, d, h, i], [d, f, g, h]]) flip ? b.quad(m, z, y, x, w, 0.7, paint) : b.quad(m, w, x, y, z, 0.7, paint); }
  // Dark cabin, pillars and roof
  b.quad("dark", at(-0.74, 0.955, 0.9), at(0.74, 0.955, 0.9), at(0.74, 0.955, -1.35), at(-0.74, 0.955, -1.35), 1, [0.012, 0.011, 0.01]);
  const roof = [at(-0.6, 1.38, 0.28), at(0.6, 1.38, 0.28), at(0.6, 1.36, -0.9), at(-0.6, 1.36, -0.9)] as const;
  b.quad(m, roof[0], roof[1], roof[2], roof[3], 1, paint);
  b.quad("dark", roof[3], roof[2], roof[1], roof[0], 1, [0.02, 0.018, 0.016]);
  const pillar = (x0: number, z0: number, x1: number, z1: number) => { for (const g of [-1, 1]) { const a = at(g * x0, 0.94, z0 + 0.045), d = at(g * x0, 0.94, z0 - 0.045), e = at(g * x1, 1.37, z1 - 0.045), f = at(g * x1, 1.37, z1 + 0.045); b.quad(m, a, d, e, f, 0.85, paint); b.quad(m, d, a, f, e, 0.6, paint); } };
  pillar(0.8, 0.92, 0.61, 0.28); pillar(0.83, -0.28, 0.62, -0.3); pillar(0.8, -1.4, 0.61, -0.9);
  // Remains of the windscreen
  b.quad("glass", at(0.76, 0.95, 0.92), at(-0.2, 0.95, 0.92), at(0.1, 1.2, 0.55), at(0.58, 1.36, 0.3), 1, [0.1, 0.11, 0.115]);
  for (const g of [-0.42, 0.42]) { const p = at(g, 0.98, -0.1); b.box("dark", p[0], p[1], p[2], 0.46, 0.5, 0.14, { yaw, tint: [0.045, 0.04, 0.036] }); }
  for (const g of [-1, 1]) {
    let p = at(g * 0.6, 0.62, 2.17); b.box("glass", p[0], p[1], p[2], 0.3, 0.13, 0.08, { yaw, tint: [0.3, 0.3, 0.28] });
    p = at(g * 0.62, 0.72, -2.15); b.box("paint", p[0], p[1], p[2], 0.26, 0.12, 0.06, { yaw, tint: [0.2, 0.02, 0.015] });
    p = at(g * 0.885, 0.6, 0.35); b.box("dark", p[0], p[1], p[2], 0.012, 0.6, 0.02, { yaw, tint: [0.03, 0.025, 0.02] });
    for (const z of [-1.4, 1.38]) {
      p = at(g * 0.86, 0.36, z); b.box("dark", p[0], p[1], p[2], 0.1, 0.62, 0.78, { yaw, tint: [0.012, 0.011, 0.01] });
      if (r() < 0.8) { p = at(g * 0.83, 0.29, z); put("old_tyre", { x: p[0], y: p[1], z: p[2], yaw: yaw + Math.PI / 2, scale: 1.02 }); }
      else { p = at(g * 0.8, 0.13, z); b.box("steel", p[0], p[1], p[2], 0.14, 0.26, 0.26, { yaw, tint: [0.11, 0.07, 0.05] }); }
    }
  }
  for (const z of [2.18, -2.16]) { const p = at(0, 0.42, z); b.box("steel", p[0], p[1], p[2], 1.5, 0.15, 0.1, { yaw, roll: r.range(-0.03, 0.05), tint: [0.13, 0.125, 0.12] }); }
  const g = at(0, 0.62, 2.2); b.box("dark", g[0], g[1], g[2], 0.8, 0.14, 0.05, { yaw, tint: [0.02, 0.02, 0.02] });
  // Scorched ground
  const q = 1.75; b.quad("dark", at(-1.2, 0.006, q + 0.8), at(1.2, 0.006, q + 0.8), at(1.2, 0.006, -q - 0.8), at(-1.2, 0.006, -q - 0.8), 1, [0.03, 0.029, 0.027]);
}

/** Boundary wall, silhouettes beyond it, and the thing that came down on the city. */
function outskirts(b: Builder, r: Random) {
  const e = ARENA_HALF + 0.4;
  for (let i = -e; i < e; i += 3) for (const s of [-1, 1]) {
    const h = r.range(2.7, 3.3), t: P3 = [0.62, 0.61, 0.58];
    b.box("cracked_concrete_wall", i + 1.5, h / 2, s * e, 2.94, h, 0.5, { tint: t });
    b.box("cracked_concrete_wall", s * e, h / 2, i + 1.5, 0.5, h, 2.94, { tint: t });
    for (let k = 0; k < 2; k++) { b.box("steel", i + 1.5, h + 0.18 + k * 0.16, s * e, 3, 0.018, 0.018, { tint: [0.14, 0.13, 0.12] }); b.box("steel", s * e, h + 0.18 + k * 0.16, i + 1.5, 0.018, 0.018, 3, { tint: [0.14, 0.13, 0.12] }); }
  }
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + r.range(-0.03, 0.03), d = r.range(78, 118) * (1 + 0.18 * Math.abs(Math.sin(a * 2))), x = Math.cos(a) * d, z = Math.sin(a) * d, w = r.range(9, 15), l = r.range(9, 15), h = r.range(12, 38), f = r.pick(FACADES);
    b.box(f.wall, x, h / 2, z, w, h, l, { tint: f.tint, shade: 0.8 });
    if (r() < 0.45) b.box(f.wall, x + r.range(-2, 2), h + r.range(1, 3), z + r.range(-2, 2), w * 0.5, 6, l * 0.45, { tint: f.tint, shade: 0.75, roll: r.range(-0.12, 0.12) });
    // Only the two walls that face the arena get windows.
    for (const [nx, nz, span, off] of [[-Math.sign(x), 0, l, w / 2], [0, -Math.sign(z), w, l / 2]] as const) for (let v = 2.2; v < h - 2; v += 3.1) for (let u = -span / 2 + 1.3; u < span / 2 - 1; u += 2.2) {
      if (r() < 0.08) continue;
      const n = off + 0.03, p = (du: number, dv: number): P3 => (nx ? [x + nx * n, v + dv, z + u + du * -nx] : [x + u + du * nz, v + dv, z + nz * n]);
      b.quad(r() < 0.35 ? "glass" : "dark", p(-0.6, 0), p(0.6, 0), p(0.6, 1.6), p(-0.6, 1.6), 1, [0.035, 0.038, 0.04]);
    }
  }
  // The fallen spire: ribbed, leaning, still faintly alive
  for (let i = 0; i < 90; i++) {
    const t = i / 89, x = -96 + t * 34, y = 4 + t * 66, z = -104 + t * 6, w = 15 * (1 - t) ** 0.8 + 1.4;
    b.box("steel", x, y, z, w * (i % 6 ? 0.94 : 1.1), 1.2, w * (i % 6 ? 0.7 : 0.85), { yaw: 0.4 + t * 1.5, roll: -0.47, tint: i % 6 ? [0.022, 0.026, 0.03] : [0.05, 0.055, 0.06], bottom: true });
  }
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

/** One instanced draw per prop part, however many copies there are. */
function instances(props: Placements): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], place = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [name, list] of props) {
    const scene = assets().props[name].scene;
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      list.forEach((p, i) => {
        const s = p.scale ?? 1;
        place.compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), q.setFromEuler(e.set(p.tilt ?? 0, p.yaw ?? 0, 0, "YXZ")), typeof s === "number" ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
        mesh.setMatrixAt(i, place.multiply(o.matrixWorld));
      });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.shared = true;
      mesh.computeBoundingSphere();
      out.push(mesh);
    });
  }
  return out;
}
