import type { AlienPowerId } from "@last16/shared";
import type { BodyName } from "../assets";

type Point = [x: number, y: number, z: number];
/** Hand positions in body space (x left, y up, z forward, metres), plus how far to lean and sink. */
export interface Pose { left: Point; right: Point; lean: number; sink: number; twist?: number }

export interface Species {
  body: BodyName;
  glow: string;
  roughness: number;
  metalness: number;
  /** Darkens the painted colours; 1 leaves them alone. */
  shade?: number;
  /** Scale of the fine bumps drawn by the material, and their strength. */
  grain: number;
  bump: number;
  /** How the change spreads: 0 arcs, 1 mist from the ground, 2 speed streaks, 3 stone blocks. */
  spread: 0 | 1 | 2 | 3;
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
    body: "arcmantle", glow: "#ff9a2e", roughness: 0.55, metalness: 0.05, grain: 34, bump: 0.5, spread: 0,
    lean: 0.16, sink: 0.05, sway: 0.03, swayHz: 0.28, weight: 0.8, cameraBack: 0.25, cameraUp: -0.05, gunScale: 1.08,
    entrance: { left: [0.75, 1.5, 0.15], right: [-0.75, 1.5, 0.15], lean: -0.25, sink: 0.08 },
    cast: { left: [0.62, 0.75, 0.3], right: [-0.62, 0.75, 0.3], lean: 0.45, sink: 0.18 },
  },
  GHOSTFREAK: {
    body: "hollowmere", glow: "#ff4fae", roughness: 0.3, metalness: 0, grain: 26, bump: 0.25, spread: 1,
    lean: 0.02, sink: 0, sway: 0.055, swayHz: 0.17, weight: 0.1, cameraBack: 0.2, cameraUp: 0.18, gunScale: 0.95,
    entrance: { left: [0.62, 0.95, 0.4], right: [-0.62, 0.95, 0.4], lean: -0.12, sink: -0.02, twist: 0.2 },
    cast: { left: [-0.12, 1.35, 0.34], right: [0.12, 1.25, 0.36], lean: 0.3, sink: 0.1 },
  },
  XLR8: {
    body: "skirr", glow: "#d8ff5a", shade: 0.6, roughness: 0.62, metalness: 0, grain: 60, bump: 0.3, spread: 2,
    lean: 0.2, sink: 0.07, sway: 0.018, swayHz: 0.62, weight: 0.2, cameraBack: 0.1, cameraUp: 0, gunScale: 0.92,
    entrance: { left: [0.42, 0.55, 0.42], right: [-0.4, 0.75, -0.35], lean: 0.6, sink: 0.24, twist: 0.35 },
    cast: { left: [0.35, 0.8, -0.4], right: [-0.35, 0.8, -0.35], lean: 0.75, sink: 0.2 },
  },
  DIAMONDHEAD: {
    body: "basaltor", glow: "#ff5f86", roughness: 0.82, metalness: 0.05, grain: 18, bump: 0.8, spread: 3,
    lean: 0.1, sink: 0.03, sway: 0.022, swayHz: 0.2, weight: 1, cameraBack: 0.55, cameraUp: 0.08, gunScale: 1.2,
    entrance: { left: [0.55, 0.6, 0.45], right: [-0.55, 0.6, 0.45], lean: 0.35, sink: 0.2 },
    cast: { left: [0.4, 1.5, 0.55], right: [-0.4, 1.5, 0.55], lean: -0.1, sink: 0.02 },
  },
};
