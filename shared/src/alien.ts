import type { Vec3 } from "./world";

export const RARITIES = ["COMMON", "UNCOMMON", "RARE", "EPIC", "LEGENDARY", "MYTHIC"] as const;
export type AlienRarity = (typeof RARITIES)[number];
export type BoxType = "DORMANT" | "UNSTABLE" | "SIGNAL";

/** Every implemented alien. Names, rarity and player-facing text live here only. IDs are internal; the creatures are original designs. */
export const ALIENS = {
  FEEDBACK: { name: "Arcmantle", rarity: "COMMON", summary: "Lightning from both hands that leaps between enemies, a pulse that jams them, and a drone that fights beside you" },
  GHOSTFREAK: { name: "Hollowmere", rarity: "COMMON", summary: "Drain with a touch, fade from sight, and pass through walls" },
  TOLLGAR: { name: "Quadron", rarity: "COMMON", summary: "Four fists instead of a gun. Slam the ground, and tear up boulders to hurl" },
  KILNBACK: { name: "Infernix", rarity: "UNCOMMON", summary: "Throw bolts of fire instead of shooting, hurl fireballs that leave the ground burning, and erupt when they get close" },
  XLR8: { name: "Velocyte", rarity: "UNCOMMON", summary: "Faster than anyone, with claws instead of a gun. Dash through enemies to cut them, and hold jump beside a wall to run along it" },
  DIAMONDHEAD: { name: "Crystalon", rarity: "RARE", summary: "Fire heavy crystal lances instead of bullets, raise a wall that stops shots, and hurl a fan of shards" },
  CANNONBOLT: { name: "Testudon", rarity: "EPIC", summary: "Curl into your shell and roll through everyone in the way, leap and crash down, and ram with a horned skull" },
  VORAX: { name: "Vorax", rarity: "LEGENDARY", summary: "Four claws that hardly stop. Strike in mid-air to slam down, seize an enemy and hurl them, and fly into a rage" },
} as const satisfies Record<string, { name: string; rarity: AlienRarity; summary: string }>;
export type AlienPowerId = keyof typeof ALIENS;
export const ALIEN_IDS = Object.keys(ALIENS) as AlienPowerId[];
export type AlienLevel = 1 | 2 | 3;

export type RejectCode =
  | "NOT_ALIVE" | "WRONG_PHASE" | "ALREADY_BONDED" | "NO_CORE" | "BOX_CONSUMED" | "BOX_BUSY"
  | "OUT_OF_RANGE" | "NO_LINE_OF_SIGHT" | "ON_COOLDOWN" | "BUSY" | "INVALID_TARGET" | "NO_WAY_THROUGH"
  | "INSUFFICIENT_ENERGY" | "LEVEL_CAPPED" | "BAD_REQUEST";

export type EnergySource = "FIRST_CORE" | "UNSTABLE_BOX" | "SIGNAL_BOX";

export interface AbilityUseRequest { requestId: string; aim: Vec3; targetPoint?: Vec3 }
export interface BoxOpenRequest { requestId: string; boxId: string }

/** Server to client messages. */
export interface ServerMessages {
  "alien:ability:windup": { castId: string; avatarId: string; powerId: AlienPowerId; endsAt: number; origin: Vec3; radius: number };
  "alien:ability:activated": { castId: string; avatarId: string; powerId: AlienPowerId; level: AlienLevel };
  "alien:ability:effect": { castId: string; kind: "PULSE" | "SHOCKWAVE" | "CRASH" | "RUPTURE"; position: Vec3; radius: number; affected: string[] };
  /** A thrown fireball going off. */
  "combat:blast": { avatarId: string; position: Vec3; radius: number; affected: string[] };
  /** One crystal shard breaking. `victimId` is empty if it met no body. */
  "combat:shard": { avatarId: string; position: Vec3; victimId: string };
  /** A fist starting to swing, then landing. */
  "combat:swing": { avatarId: string; position: Vec3 };
  "combat:punch": { avatarId: string; position: Vec3; affected: string[]; barrier: boolean };
  /** A boulder being torn out of the road, then breaking. `victimId` is empty if it met no body. */
  "combat:heave": { avatarId: string; position: Vec3 };
  "combat:boulder": { avatarId: string; position: Vec3; victimId: string };
  /** Lightning from one of Arcmantle's hands, or from his drone, by way of everyone it reached. */
  "combat:arc": { avatarId: string; drone: boolean; points: Vec3[]; affected: string[] };
  /** Something thrown in place of a shot leaving a hand. */
  "combat:throw": { avatarId: string; position: Vec3 };
  /** A bolt of fire going out. `victimId` is empty if it met no body. */
  "combat:emberHit": { avatarId: string; position: Vec3; victimId: string };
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
