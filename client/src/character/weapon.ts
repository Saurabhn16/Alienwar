import * as THREE from "three";
import { assets } from "../assets";

/** Weapon space: origin at the pistol grip, +z towards the muzzle, +y up. `tools/assets/weapon.mjs` turns the model to it. */
export const MUZZLE = new THREE.Vector3(0, 0.082, 0.575);
export const FOREGRIP = new THREE.Vector3(0, 0.042, 0.33);
/** Where the magazine hangs from the receiver. */
export const MAGAZINE = new THREE.Vector3(0, -0.02, 0.1365);
export const EJECTOR = new THREE.Vector3(-0.03, 0.085, 0.09);

/** The model's sight has solid panes. Taking them out lets the player see through it. */
let open: THREE.BufferGeometry | undefined;
function withoutGlass(mesh: THREE.Mesh): THREE.BufferGeometry {
  if (open) return open;
  const { position } = mesh.geometry.attributes, from = mesh.geometry.index!, keep: number[] = [], p = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3();
  for (let i = 0; i < from.count; i += 3) {
    p.forEach((v, k) => v.fromBufferAttribute(position, from.getX(i + k)).applyMatrix4(mesh.matrixWorld));
    const x = (p[0].x + p[1].x + p[2].x) / 3, y = (p[0].y + p[1].y + p[2].y) / 3, z = (p[0].z + p[1].z + p[2].z) / 3;
    if (Math.abs(x) < 0.02 && y > 0.14 && y < 0.166 && z > 0.195 && z < 0.23 && Math.abs(THREE.Triangle.getNormal(p[0], p[1], p[2], n).z) > 0.7) continue;
    keep.push(from.getX(i), from.getX(i + 1), from.getX(i + 2));
  }
  open = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) open.setAttribute(name, attribute);
  open.setIndex(keep);
  return open;
}

export interface Weapon {
  root: THREE.Group;
  magazine: THREE.Mesh;
  /** Switches between the full model and the light one for distant bodies. */
  detail(near: boolean): void;
}

/** The carbine. Geometry and textures are shared by all sixteen players. */
export function createWeapon(): Weapon {
  const root = new THREE.Group(), { scene } = assets().weapon;
  scene.updateMatrixWorld(true);
  const part = (name: string) => {
    const from = scene.getObjectByName(name) as THREE.Mesh, holder = new THREE.Group(), mesh = new THREE.Mesh(name === "weapon_lod0" ? withoutGlass(from) : from.geometry, from.material);
    // Positions are stored compressed, so the object is scaled rather than its vertices.
    mesh.applyMatrix4(from.matrixWorld);
    mesh.castShadow = mesh.receiveShadow = true;
    holder.add(mesh);
    root.add(holder);
    return { holder, mesh };
  };
  const near = part("weapon_lod0"), far = part("weapon_lod1"), magazine = part("magazine");
  far.holder.visible = false;
  magazine.holder.position.copy(MAGAZINE);
  return { root, magazine: magazine.mesh, detail: (close) => { near.holder.visible = close; far.holder.visible = !close; } };
}
