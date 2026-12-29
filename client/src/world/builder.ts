import * as THREE from "three";
import { assets, type SurfaceName } from "../assets";

/** Repeatable random numbers, so every player sees the same city. */
export function random(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, { range: (a: number, b: number) => a + (b - a) * next(), pick: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)] });
}
export type Random = ReturnType<typeof random>;

type Extra = "glass" | "dark" | "steel" | "paint";
export type MaterialName = SurfaceName | Extra;
/** Metres covered by one repeat of each texture. */
export const TILE: Record<MaterialName, number> = {
  asphalt_02: 5, concrete_pavement: 2.4, concrete_wall_008: 3.4, worn_brick_wall: 2.2, brick_wall_10: 1.7, cracked_concrete_wall: 3, damaged_plaster: 3,
  rusty_painted_metal: 2, rubble: 2.2, glass: 1, dark: 1, steel: 1, paint: 1,
};

type P3 = readonly [number, number, number];

/** Collects a whole city into one mesh per material, with shading baked into the corners. */
export class Builder {
  private readonly sets = new Map<MaterialName, { pos: number[]; nor: number[]; uv: number[]; col: number[] }>();

  private set(m: MaterialName) {
    let s = this.sets.get(m);
    if (!s) this.sets.set(m, (s = { pos: [], nor: [], uv: [], col: [] }));
    return s;
  }

  /** Corners run anticlockwise seen from the front. `shade` darkens each corner; 1 is unshaded. */
  quad(m: MaterialName, a: P3, b: P3, c: P3, d: P3, shade: number | readonly [number, number, number, number] = 1, tint: P3 = [1, 1, 1], uv?: readonly number[]) {
    const s = this.set(m), t = TILE[m];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const flat = (p: P3): [number, number] => (Math.abs(ny) > 0.7 ? [p[0] / t, p[2] / t] : Math.abs(nx) > Math.abs(nz) ? [(-Math.sign(nx) * p[2]) / t, p[1] / t] : [(Math.sign(nz) * p[0]) / t, p[1] / t]);
    const pts = [a, b, c, a, c, d], idx = [0, 1, 2, 0, 2, 3];
    pts.forEach((p, i) => {
      const k = typeof shade === "number" ? shade : shade[idx[i]];
      s.pos.push(p[0], p[1], p[2]);
      s.nor.push(nx, ny, nz);
      if (uv) s.uv.push(uv[idx[i] * 2], uv[idx[i] * 2 + 1]);
      else s.uv.push(...flat(p));
      s.col.push(tint[0] * k, tint[1] * k, tint[2] * k);
    });
  }

  /** Axis-aligned box, or one turned about the vertical. */
  box(m: MaterialName, x: number, y: number, z: number, w: number, h: number, d: number, o: { yaw?: number; roll?: number; shade?: number; tint?: P3; bottom?: boolean } = {}) {
    const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0), cr = Math.cos(o.roll ?? 0), sr = Math.sin(o.roll ?? 0), k = o.shade ?? 1;
    const at = (i: number, j: number, l: number): P3 => {
      const px = (i * w) / 2, py = (j * h) / 2, pz = (l * d) / 2, qx = px * cr - py * sr, qy = px * sr + py * cr;
      return [x + qx * c + pz * s, y + qy, z - qx * s + pz * c];
    };
    const low = y - h / 2 < 0.3 ? k * 0.55 : k * 0.85, side: [number, number, number, number] = [low, low, k, k];
    this.quad(m, at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1), side, o.tint);
    this.quad(m, at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), side, o.tint);
    this.quad(m, at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), side, o.tint);
    this.quad(m, at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1), side, o.tint);
    this.quad(m, at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1), k, o.tint);
    if (o.bottom) this.quad(m, at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1), k * 0.45, o.tint);
  }

  /** `dress` may give a set of surfaces another material than the plain one. */
  build(dress: (name: MaterialName) => THREE.Material = material): THREE.Group {
    const group = new THREE.Group();
    for (const [name, s] of this.sets) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(s.nor, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(s.uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(s.col, 3));
      const mesh = new THREE.Mesh(g, dress(name));
      mesh.castShadow = name !== "glass" && name !== "asphalt_02";
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

export function material(name: MaterialName): THREE.Material {
  switch (name) {
    case "glass": return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.75, envMapIntensity: 1.1 });
    case "dark": return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    case "steel": return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.6 });
    case "paint": return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  }
  const s = assets().surfaces[name];
  return new THREE.MeshStandardMaterial({
    map: s.map, normalMap: s.normalMap, roughnessMap: s.armMap, metalnessMap: s.armMap, metalness: name === "rusty_painted_metal" ? 0.6 : 0, vertexColors: true,
  });
}
