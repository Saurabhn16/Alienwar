import * as THREE from "three";
import { random } from "./builder";

/**
 * One crystal: six uneven sides and an off-centre point, a metre high and centred, with a radius of one.
 * Vertex colours run from a deep root to a pale tip and give every facet its own tone.
 */
function crystal(seed: number): THREE.BufferGeometry {
  const r = random(seed), sides = 6, pos: number[] = [], col: number[] = [];
  const lean = [r.range(-0.12, 0.12), r.range(-0.12, 0.12)], ring = (y: number, k: number, wide: number[]) =>
    wide.map((w, i) => [Math.cos((i / sides) * Math.PI * 2) * k * w + lean[0] * (y + 0.5), y, Math.sin((i / sides) * Math.PI * 2) * k * w + lean[1] * (y + 0.5)]);
  const wide = Array.from({ length: sides }, () => r.range(0.84, 1.1)), low = ring(-0.5, 0.94, wide), high = ring(r.range(0.0, 0.2), 0.86, wide.map((w) => w * r.range(0.94, 1.04)));
  const tip = [lean[0] * 1.2 + r.range(-0.25, 0.25), 0.5, lean[1] * 1.2 + r.range(-0.25, 0.25)];
  const tone = (y: number) => { const t = y + 0.5; return [0.004 + 0.055 * t ** 3, 0.028 + 0.21 * t ** 2.4, 0.036 + 0.225 * t ** 2.4]; };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides, k = r.range(0.35, 1.5), peak = k * r.range(0.8, 1.7);
    for (const [points, shade] of [[[low[i], high[j], low[j]], k], [[low[i], high[i], high[j]], k], [[high[i], tip, high[j]], peak]] as const)
      for (const p of points) { pos.push(...p); col.push(...tone(p[1]).map((c) => c * shade)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); // corners are not shared, so every facet stays flat
  return g;
}

export const CRYSTALS = [11, 27, 35, 48].map(crystal);
/** `glow` lifts it out of the shade, as if light were caught inside. */
export const crystalMaterial = (glow = 0.03) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.13, metalness: 0.25, envMapIntensity: 1.25, emissive: "#1f9c98", emissiveIntensity: glow });
