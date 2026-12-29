import * as THREE from "three";
import { assets } from "../assets";

/** Weapon space: origin at the pistol grip, +z towards the muzzle, +y up. `tools/assets/weapon.mjs` turns the model to it. */
export const MUZZLE = new THREE.Vector3(0, 0.082, 0.575);
export const FOREGRIP = new THREE.Vector3(0, 0.042, 0.33);
/** Where the magazine hangs from the receiver. */
export const MAGAZINE = new THREE.Vector3(0, -0.02, 0.1365);
export const EJECTOR = new THREE.Vector3(-0.03, 0.085, 0.09);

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
    const from = scene.getObjectByName(name) as THREE.Mesh, holder = new THREE.Group(), mesh = new THREE.Mesh(from.geometry, from.material);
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
