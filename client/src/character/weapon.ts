import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

/** Weapon space: origin at the pistol grip, +z towards the muzzle, +y up. */
export const MUZZLE = new THREE.Vector3(0, 0.082, 0.63);
export const FOREGRIP = new THREE.Vector3(0, 0.035, 0.33);
export const MAGAZINE = new THREE.Vector3(0, -0.05, 0.115);
export const EJECTOR = new THREE.Vector3(-0.03, 0.09, 0.07);

const STEEL = "#1b1d20", POLYMER = "#26292b", TAN = "#5b5140", RUBBER = "#0e0f10";

function tinted(g: THREE.BufferGeometry, color: string, shade = 1) {
  const flat = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color).multiplyScalar(shade), n = flat.attributes.position.count;
  flat.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => c.toArray()[i % 3]), 3));
  for (const k of Object.keys(flat.attributes)) if (!["position", "normal", "color"].includes(k)) flat.deleteAttribute(k);
  return flat;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, tilt = 0, r = 0.004) =>
  tinted(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).rotateX(tilt).translate(x, y, z), color);
const tube = (r: number, len: number, y: number, z: number, color: string, r2 = r) =>
  tinted(new THREE.CylinderGeometry(r2, r, len, 18).rotateX(Math.PI / 2).translate(0, y, z), color);
/** Side profile given as [z, y] points, extruded across x. */
function profile(points: [number, number][], width: number, color: string) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
  return tinted(g.translate(0, 0, -(width - 0.008) / 2).rotateY(-Math.PI / 2), color);
}

const parts = {
  body: mergeGeometries([
    // Receiver, magazine well and trigger guard
    profile([[-0.1, 0.045], [-0.1, 0.105], [0.19, 0.105], [0.2, 0.095], [0.2, 0.055], [0.155, 0.045], [0.15, 0.012], [0.082, 0.012], [0.075, 0.04]], 0.04, POLYMER),
    box(0.012, 0.004, 0.075, 0, -0.012, 0.045, STEEL), box(0.012, 0.045, 0.005, 0, 0.008, 0.082, STEEL), box(0.006, 0.026, 0.006, 0, 0.012, 0.045, STEEL, -0.3),
    // Pistol grip
    profile([[-0.012, 0.045], [0.032, 0.045], [0.012, -0.062], [-0.034, -0.055]], 0.032, RUBBER),
    // Stock
    tube(0.015, 0.13, 0.082, -0.16, STEEL), profile([[-0.31, 0.105], [-0.2, 0.105], [-0.185, 0.075], [-0.235, 0.05], [-0.29, -0.012], [-0.31, -0.012]], 0.034, TAN),
    box(0.036, 0.125, 0.016, 0, 0.047, -0.318, RUBBER, 0, 0.007),
    // Handguard with cooling slots
    box(0.044, 0.054, 0.25, 0, 0.078, 0.325, TAN, 0, 0.012),
    ...[0.235, 0.275, 0.315, 0.355, 0.395].flatMap((z) => [-1, 1].map((s) => box(0.003, 0.014, 0.026, s * 0.0222, 0.084, z, RUBBER))),
    // Top rail
    box(0.02, 0.007, 0.54, 0, 0.111, 0.175, STEEL), ...Array.from({ length: 26 }, (_, i) => box(0.024, 0.005, 0.01, 0, 0.117, -0.08 + i * 0.0205, STEEL, 0, 0.001)),
    // Barrel and muzzle brake
    tube(0.0095, 0.16, 0.082, 0.51, STEEL), tube(0.0165, 0.062, 0.082, 0.598, STEEL, 0.015), ...[0.585, 0.605].map((z) => box(0.036, 0.007, 0.008, 0, 0.082, z, RUBBER)),
    box(0.012, 0.03, 0.014, 0, 0.127, 0.43, STEEL), box(0.03, 0.022, 0.05, 0.034, 0.083, 0.4, POLYMER),
    // Optic
    box(0.036, 0.012, 0.075, 0, 0.126, 0.06, STEEL), box(0.004, 0.044, 0.045, 0.0185, 0.152, 0.062, STEEL), box(0.004, 0.044, 0.045, -0.0185, 0.152, 0.062, STEEL),
    box(0.041, 0.004, 0.05, 0, 0.175, 0.062, STEEL), box(0.004, 0.02, 0.07, -0.0215, 0.077, 0.075, STEEL), box(0.03, 0.008, 0.012, 0, 0.098, -0.103, STEEL),
  ])!,
  magazine: mergeGeometries([
    profile([[-0.03, 0.065], [0.03, 0.065], [0.036, -0.02], [0.05, -0.085], [-0.008, -0.098], [-0.026, -0.03]], 0.026, POLYMER),
    ...[-0.02, -0.045, -0.07].map((y) => box(0.029, 0.005, 0.05, 0, y, 0.012, STEEL, -0.12)),
  ])!,
};
const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.55 });
const lens = new THREE.MeshStandardMaterial({ color: "#0a1512", roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.35 });
const dot = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.5, 0.3) });
const lensShape = new THREE.PlaneGeometry(0.034, 0.04), dotShape = new THREE.CircleGeometry(0.0012, 8);

export interface Weapon { root: THREE.Group; magazine: THREE.Mesh }

/** Original carbine. Geometry and materials are shared by all sixteen players. */
export function createWeapon(): Weapon {
  const root = new THREE.Group(), body = new THREE.Mesh(parts.body, metal), magazine = new THREE.Mesh(parts.magazine, metal);
  body.castShadow = true;
  magazine.position.copy(MAGAZINE);
  const glass = new THREE.Mesh(lensShape, lens), aim = new THREE.Mesh(dotShape, dot);
  glass.position.set(0, 0.153, 0.075);
  aim.position.set(0, 0.153, 0.074);
  aim.rotation.y = Math.PI;
  root.add(body, magazine, glass, aim);
  return { root, magazine };
}
