import * as THREE from "three";
import { assets, type SurfaceName } from "../assets";
import { TILE } from "./builder";
import { castsShadow, kitMaterial } from "./mainStreet";

export type Detail = "near" | "far";
type P3 = readonly [number, number, number];
interface Shape { material: string; pos: Float32Array; nor: Float32Array; uv: Float32Array; index: Uint32Array }

const WHITE: P3 = [1, 1, 1];
const shapes = new Map<string, Shape[]>();
const materials = new Map<string, THREE.Material>();

/** The parts of a kit piece, unpacked once. `tools/assets/kit.py` made them. */
function shape(name: string, detail: Detail): Shape[] {
  const key = `${name}_${detail}`, known = shapes.get(key);
  if (known) return known;
  const node = assets().kit.scene.getObjectByName(key);
  if (!node) return detail === "far" ? shape(name, "near") : missing(key);
  node.updateWorldMatrix(true, true);
  const out: Shape[] = [], v = new THREE.Vector3();
  node.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const { position, normal, uv } = o.geometry.attributes, n = position.count, s: Shape = {
      material: (o.material as THREE.Material).name, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), index: Uint32Array.from(o.geometry.index!.array),
    };
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).toArray(s.pos, i * 3);
      v.fromBufferAttribute(normal, i).transformDirection(o.matrixWorld).toArray(s.nor, i * 3);
      s.uv[i * 2] = uv.getX(i);
      s.uv[i * 2 + 1] = uv.getY(i);
    }
    out.push(s);
  });
  shapes.set(key, out);
  return out;
}
const missing = (key: string): never => { throw new Error(`the kit has no piece ${key}`); };

/** Collects placed kit pieces and joins them into one mesh per material. */
export class Assembly {
  private readonly placed: { s: Shape; m: THREE.Matrix4; paint: P3 }[] = [];

  /** Puts a piece down. `paint` colours its walls only; `skip` leaves a material out, such as broken glass. */
  add(name: string, m: THREE.Matrix4, detail: Detail, paint: P3 = WHITE, skip?: RegExp) {
    for (const s of shape(name, detail)) if (!skip?.test(s.material)) this.placed.push({ s, m, paint: /plaster$|_brick$|hull/.test(s.material) ? paint : WHITE });
  }

  /** A plain slab, for boards, blinds and the dark behind windows. */
  slab(material: string, m: THREE.Matrix4, w: number, h: number, d: number, paint: P3 = WHITE) {
    const g = new THREE.BoxGeometry(w, h, d), { position, normal } = g.attributes, tile = TILE[material.replace("surf:", "") as SurfaceName] ?? 1, uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)], [a, b] = Math.abs(normal.getY(i)) > 0.5 ? [x, z] : Math.abs(normal.getX(i)) > 0.5 ? [z, y] : [x, y];
      uv.set([a / tile, b / tile], i * 2);
    }
    this.placed.push({ s: { material, pos: position.array as Float32Array, nor: normal.array as Float32Array, uv, index: Uint32Array.from(g.index!.array) }, m, paint });
  }

  build(shadows = true): THREE.Group {
    const group = new THREE.Group(), v = new THREE.Vector3(), by = new Map<string, typeof this.placed>();
    for (const p of this.placed) (by.get(p.s.material) ?? by.set(p.s.material, []).get(p.s.material)!).push(p);
    for (const [name, list] of by) {
      const n = list.reduce((k, p) => k + p.s.pos.length / 3, 0), t = list.reduce((k, p) => k + p.s.index.length, 0);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), index = new Uint32Array(t);
      let at = 0, it = 0;
      for (const { s, m, paint } of list) {
        for (let i = 0; i < s.pos.length; i += 3) {
          // What is set back into the wall gets less light from the sky.
          const k = Math.max(0.42, Math.min(1, 1 + (s.pos[i + 2] + 0.02) * 2.4)), o = at * 3 + i;
          v.fromArray(s.pos, i).applyMatrix4(m).toArray(pos, o);
          v.fromArray(s.nor, i).transformDirection(m).toArray(nor, o);
          for (let c = 0; c < 3; c++) col[o + c] = paint[c] * (name.startsWith("surf:") ? 1 : k);
        }
        uv.set(s.uv, at * 2);
        for (const i of s.index) index[it++] = i + at;
        at += s.pos.length / 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(index, 1));
      let mat = materials.get(name);
      if (!mat) materials.set(name, (mat = kitMaterial(name)));
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = shadows && castsShadow(name);
      mesh.receiveShadow = shadows;
      group.add(mesh);
    }
    return group;
  }
}

/** Two versions of the same thing, swapped by distance. `make` works around the origin. */
export function twoDetails(x: number, z: number, distance: number, make: (d: Detail) => THREE.Object3D): THREE.LOD {
  const lod = new THREE.LOD();
  lod.position.set(x, 0, z);
  lod.addLevel(make("near"), 0);
  lod.addLevel(make("far"), distance, 0.06);
  return lod;
}

/** A lump of broken road, for throwing. Its geometry and materials are shared. */
export function rockMesh(): THREE.Group {
  if (!rock) { const a = new Assembly(); for (const [n, x, y, z, turn, size] of [[0, 0, 0, 0, 0.4, 0.5], [3, 0.16, 0.12, 0.05, 1.9, 0.42], [2, -0.18, -0.05, 0.1, 2.8, 0.36], [0, 0.03, -0.14, -0.16, 4.1, 0.38], [3, -0.08, 0.16, -0.1, 5.2, 0.32]])
      a.add(`chunk_${n}`, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(turn, turn * 1.7, turn * 0.6)).scale(new THREE.Vector3(size, size, size)).setPosition(x, y, z), "near");
     rock = a.build(); }
  return rock.clone();
}
let rock: THREE.Group | undefined;

/** Forgets shared materials once the city that used them has been thrown away. */
export function releaseKit() {
  for (const m of materials.values()) m.dispose();
  materials.clear();
  rock = undefined;
}
