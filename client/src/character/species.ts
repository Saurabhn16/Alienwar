import type { AlienPowerId } from "@last16/shared";
import type { BodyName } from "../assets";

type Point = [x: number, y: number, z: number];
/** Hand positions in body space (x left, y up, z forward, metres), plus how far to lean and sink. */
export interface Pose { left: Point; right: Point; lean: number; sink: number; twist?: number }

export interface Species {
  body: BodyName;
  /** Has its own skeleton, clips and textures instead of the shared human ones, and carries no gun. */
  creature?: {
    /** Scale of the model, and metres covered by one full cycle of each gait. */
    size: number; walk: number; run: number;
  };
  glow: string;
  roughness: number;
  metalness: number;
  /** Darkens the painted colours; 1 leaves them alone. */
  shade?: number;
  /** Scale of the fine bumps drawn by the material, and their strength. */
  grain: number;
  bump: number;
  /** Light under the skin: pattern size, line width, 0 for cracks or 1 for ripples. */
  vein: [scale: number, width: number, kind: 0 | 1];
  /** Strength of the coloured light along the outline. */
  rim: number;
  /** How the change spreads: 0 arcs, 1 mist from the ground, 2 speed streaks, 3 stone blocks. */
  spread: 0 | 1 | 2 | 3;
  /** What drifts off the finished body: 0 sparks, 1 rising wisps, 2 a wake, 3 slow motes. */
  motes: 0 | 1 | 2 | 3;
  /** Stance: forward lean, crouch depth and sway of the idle, in radians and metres. */
  lean: number;
  sink: number;
  sway: number;
  swayHz: number;
  /** Heavier bodies hit the ground harder. */
  weight: number;
  cameraBack: number;
  cameraUp: number;
  gunScale: number;
  entrance: Pose;
  cast: Pose;
}

/** Original creatures. One per power the server implements. */
export const SPECIES: Record<AlienPowerId, Species> = {
  FEEDBACK: {
    body: "arcmantle", creature: { size: 1, walk: 1.3, run: 2.6 }, glow: "#ff9a2e", roughness: 0.7, metalness: 0.05, grain: 34, bump: 0.35, vein: [8, 0.045, 0], rim: 0.12, motes: 0, spread: 0,
    lean: 0.16, sink: 0.05, sway: 0.03, swayHz: 0.28, weight: 0.6, cameraBack: 0.45, cameraUp: 0.12, gunScale: 1,
    entrance: { left: [0.75, 1.5, 0.15], right: [-0.75, 1.5, 0.15], lean: -0.25, sink: 0.08 },
    cast: { left: [0.62, 0.75, 0.3], right: [-0.62, 0.75, 0.3], lean: 0.45, sink: 0.18 },
  },
  GHOSTFREAK: {
    body: "hollowmere", creature: { size: 1, walk: 5.5, run: 6.5 }, glow: "#8fb4ff", roughness: 0.5, metalness: 0, grain: 26, vein: [13, 0.09, 1], rim: 0.22, motes: 1, bump: 0.25, spread: 1,
    lean: 0.02, sink: 0, sway: 0.055, swayHz: 0.17, weight: 0.1, cameraBack: 0.55, cameraUp: 0.16, gunScale: 0.95,
    entrance: { left: [0.62, 0.95, 0.4], right: [-0.62, 0.95, 0.4], lean: -0.12, sink: -0.02, twist: 0.2 },
    cast: { left: [-0.12, 1.35, 0.34], right: [0.12, 1.25, 0.36], lean: 0.3, sink: 0.1 },
  },
  TOLLGAR: {
    body: "quadron", creature: { size: 1.2, walk: 1.35, run: 2.5 }, glow: "#ff5136", roughness: 0.75, metalness: 0.1, grain: 40, bump: 0.45, vein: [9, 0.04, 0], rim: 0.1, motes: 3, spread: 3,
    lean: 0.18, sink: 0.05, sway: 0.024, swayHz: 0.22, weight: 1, cameraBack: 1.05, cameraUp: 0.3, gunScale: 1,
    entrance: { left: [0.7, 1.45, 0.3], right: [-0.7, 1.45, 0.3], lean: -0.2, sink: 0.1 },
    cast: { left: [0.3, 1.95, 0.25], right: [-0.3, 1.95, 0.25], lean: -0.2, sink: 0.12 },
  },
  KILNBACK: {
    body: "infernix", creature: { size: 1.02, walk: 1.25, run: 3 }, glow: "#ff7a1e", roughness: 0.7, metalness: 0, grain: 34, bump: 0.35, vein: [9, 0.05, 0], rim: 0.12, motes: 3, spread: 0,
    lean: 0.2, sink: 0.04, sway: 0.026, swayHz: 0.25, weight: 0.6, cameraBack: 0.45, cameraUp: 0.14, gunScale: 1.08,
    entrance: { left: [0.7, 1.0, 0.35], right: [-0.7, 1.0, 0.35], lean: -0.3, sink: 0.1 },
    cast: { left: [0.3, 1.0, 0.5], right: [-0.45, 1.5, -0.2], lean: 0.1, sink: 0.12, twist: -0.4 },
  },
  XLR8: {
    body: "velocyte", creature: { size: 1.04, walk: 1.08, run: 3.35 }, glow: "#8dff2e", roughness: 0.75, metalness: 0, vein: [10, 0.05, 1], rim: 0.08, motes: 2, grain: 60, bump: 0.3, spread: 2,
    lean: 0.2, sink: 0.07, sway: 0.018, swayHz: 0.62, weight: 0.2, cameraBack: 0.45, cameraUp: 0.08, gunScale: 1,
    entrance: { left: [0.42, 0.55, 0.42], right: [-0.4, 0.75, -0.35], lean: 0.6, sink: 0.24, twist: 0.35 },
    cast: { left: [0.35, 0.8, -0.4], right: [-0.35, 0.8, -0.35], lean: 0.75, sink: 0.2 },
  },
  DIAMONDHEAD: {
    body: "crystalon", creature: { size: 1, walk: 1.5, run: 2.7 }, glow: "#3fdcd4", roughness: 0.85, metalness: 0.05, grain: 18, bump: 0.6, vein: [7, 0.04, 0], rim: 0.12, motes: 3, spread: 3,
    lean: 0.1, sink: 0.03, sway: 0.022, swayHz: 0.2, weight: 0.8, cameraBack: 0.75, cameraUp: 0.22, gunScale: 1,
    entrance: { left: [0.55, 0.6, 0.45], right: [-0.55, 0.6, 0.45], lean: 0.35, sink: 0.2 },
    cast: { left: [0.4, 1.5, 0.55], right: [-0.4, 1.5, 0.55], lean: -0.1, sink: 0.02 },
  },
  CANNONBOLT: {
    body: "testudon", creature: { size: 1, walk: 1.2, run: 1.75 }, glow: "#c98a4a", roughness: 0.8, metalness: 0.05, grain: 30, bump: 0.5, vein: [8, 0.04, 0], rim: 0.05, motes: 3, spread: 3,
    lean: 0.2, sink: 0.05, sway: 0.02, swayHz: 0.2, weight: 1, cameraBack: 1.05, cameraUp: 0.28, gunScale: 1,
    entrance: { left: [0.7, 1.2, 0.3], right: [-0.7, 1.2, 0.3], lean: -0.2, sink: 0.1 },
    cast: { left: [0.3, 1, 0.4], right: [-0.3, 1, 0.4], lean: 0.4, sink: 0.2 },
  },
  VORAX: {
    body: "vorax", creature: { size: 0.95, walk: 1.95, run: 4.3 }, glow: "#9a4dff", roughness: 0.75, metalness: 0, grain: 40, bump: 0.4, vein: [9, 0.04, 0], rim: 0.08, motes: 1, spread: 1,
    lean: 0.2, sink: 0.06, sway: 0.024, swayHz: 0.25, weight: 0.85, cameraBack: 1.05, cameraUp: 0.3, gunScale: 1,
    entrance: { left: [0.8, 1.6, 0.2], right: [-0.8, 1.6, 0.2], lean: -0.3, sink: 0.08 },
    cast: { left: [0.8, 1.5, 0.2], right: [-0.8, 1.5, 0.2], lean: -0.3, sink: 0.1 },
  },
};
