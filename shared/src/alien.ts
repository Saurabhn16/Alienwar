import type { Vec3 } from "./world";

export const RARITIES = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"] as const;
export type AlienRarity = (typeof RARITIES)[number];
export type BoxType = "DORMANT" | "UNSTABLE" | "SIGNAL";

/** Every implemented alien. Names, rarity and player-facing text live here only. IDs are internal; the creatures are original designs. */
export const ALIENS = {
  FEEDBACK: { name: "Arcmantle", rarity: "COMMON", summary: "Electric pulse that jams nearby enemies" },
  GHOSTFREAK: { name: "Hollowmere", rarity: "COMMON", summary: "Fade from sight until you fire or sprint" },
  TOLLGAR: { name: "Tollgar", rarity: "COMMON", summary: "Slam the ground and hurl nearby enemies back" },
  KILNBACK: { name: "Kilnback", rarity: "UNCOMMON", summary: "Hurl blue fire that bursts and leaves the ground burning" },
  XLR8: { name: "Skirr", rarity: "UNCOMMON", summary: "Dash in the direction you are moving" },
  DIAMONDHEAD: { name: "Basaltor", rarity: "RARE", summary: "Raise a geode wall that stops shots, and hurl crystal shards" },
} as const satisfies Record<string, { name: string; rarity: AlienRarity; summary: string }>;
export type AlienPowerId = keyof typeof ALIENS;
export const ALIEN_IDS = Object.keys(ALIENS) as AlienPowerId[];
export type AlienLevel = 1 | 2 | 3;

export type RejectCode =
  | "NOT_ALIVE" | "WRONG_PHASE" | "ALREADY_BONDED" | "NO_CORE" | "BOX_CONSUMED" | "BOX_BUSY"
  | "OUT_OF_RANGE" | "NO_LINE_OF_SIGHT" | "ON_COOLDOWN" | "BUSY" | "INVALID_TARGET"
  | "INSUFFICIENT_ENERGY" | "LEVEL_CAPPED" | "BAD_REQUEST";

export type EnergySource = "FIRST_CORE" | "UNSTABLE_BOX" | "SIGNAL_BOX";

export interface AbilityUseRequest { requestId: string; aim: Vec3; targetPoint?: Vec3 }
export interface BoxOpenRequest { requestId: string; boxId: string }

/** Server to client messages. */
export interface ServerMessages {
  "alien:ability:windup": { castId: string; avatarId: string; powerId: AlienPowerId; endsAt: number; origin: Vec3; radius: number };
  "alien:ability:activated": { castId: string; avatarId: string; powerId: AlienPowerId; level: AlienLevel };
  "alien:ability:effect": { castId: string; kind: "PULSE" | "SHOCKWAVE"; position: Vec3; radius: number; affected: string[] };
  /** A thrown fireball going off. */
  "combat:blast": { avatarId: string; position: Vec3; radius: number; affected: string[] };
  /** One crystal shard breaking. `victimId` is empty if it met no body. */
  "combat:shard": { avatarId: string; position: Vec3; victimId: string };
  /** Burning ground hurt someone. */
  "combat:burn": { avatarId: string };
  "alien:ability:cancelled": { castId: string; avatarId: string };
  "alien:core:awakened": { powerId: AlienPowerId; rarity: AlienRarity; boxId: string; revealMs: number };
  "alien:core:revealed": { avatarId: string; powerId: AlienPowerId; rarity: AlienRarity; revealMs: number };
  "alien:core:surgeFeed": { rarity: AlienRarity };
  "alien:energy:updated": { total: number; delta: number; source: EnergySource };
  "alien:rejected": { requestId: string; code: RejectCode };
  "combat:shot": { avatarId: string; from: Vec3; to: Vec3; hit: boolean };
}
export type ServerMessageType = keyof ServerMessages;
