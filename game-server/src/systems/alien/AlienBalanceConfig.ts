import { RARITIES, type AlienLevel, type AlienPowerId, type AlienRarity, type BoxType } from "@last16/shared";

export interface LevelBase { cooldownMs: number; charges?: number }
export interface FeedbackLevel extends LevelBase { radius: number; jamMs: number; slowPct: number; slowMs: number }
export interface GhostfreakLevel extends LevelBase { durationMs: number; opacityPct: number }
export interface Xlr8Level extends LevelBase { distance: number }
export interface DiamondheadLevel extends LevelBase { width: number; health: number; durationMs: number }

export interface TollgarLevel extends LevelBase { radius: number; push: number; breaksWalls: boolean }
export interface KilnbackLevel extends LevelBase { range: number; damage: number; fireRadius: number; fireMs: number }

export interface CannonboltLevel extends LevelBase { durationMs: number; speed: number; damage: number }

export interface VoraxLevel extends LevelBase { durationMs: number; damageScale: number }

export interface AlienPowerDefinition<L extends LevelBase = LevelBase> {
  id: AlienPowerId;
  /** The telegraph opponents see and hear. Must be above zero. */
  windupMs: number;
  counterplayHint: string;
  levels: Record<AlienLevel, L>;
}

/** Every alien balance number lives in this file. */
export const GLOBAL = {
  maxSlowPct: 40,
  effectImmunityMs: 3_000,
  nearbyRadius: 60,
} as const;

/** Percent chance per rarity, by box type. */
export const DROP_TABLES: Record<BoxType, Record<AlienRarity, number>> = {
  DORMANT: { COMMON: 35, UNCOMMON: 28, RARE: 20, EPIC: 11, LEGENDARY: 5, MYTHIC: 1 },
  UNSTABLE: { COMMON: 15, UNCOMMON: 25, RARE: 32, EPIC: 18, LEGENDARY: 8, MYTHIC: 2 },
  SIGNAL: { COMMON: 0, UNCOMMON: 10, RARE: 35, EPIC: 33, LEGENDARY: 18, MYTHIC: 4 },
};

export const BOXES = {
  dormantCount: 8,
  unstableCount: 2,
  /** Unstable and Signal boxes appear this close to the exposed centre. */
  centreRadius: 22,
  minSpacing: 18,
  minFromSpawns: 9,
  channelMs: 1_000,
  channelMaxMove: 1,
  revealMs: 2_500,
  personalCoreAtMs: 120_000,
  personalCoreMinDistance: 8,
  personalCoreMaxDistance: 40,
  signalAtMs: 300_000,
} as const;

export const ENERGY = { FIRST_CORE: 20, UNSTABLE_BOX: 20, SIGNAL_BOX: 30 } as const;

export const FEEDBACK: AlienPowerDefinition<FeedbackLevel> = {
  id: "FEEDBACK",
  windupMs: 800,
  counterplayHint: "Keep your distance while the pulse charges, or break line of sight.",
  levels: {
    1: { cooldownMs: 35_000, radius: 8, jamMs: 2_500, slowPct: 0, slowMs: 0 },
    2: { cooldownMs: 33_000, radius: 9, jamMs: 3_000, slowPct: 0, slowMs: 0 },
    3: { cooldownMs: 32_000, radius: 11, jamMs: 3_000, slowPct: 20, slowMs: 1_500 },
  },
};
export const FEEDBACK_PASSIVE = { windowMs: 3_000, reloadScale: 0.9 } as const;
/** In place of the gun: lightning that lands at once, but not far away. `pad` forgives a near miss; `leap` is how far it jumps on to one more enemy, for `leapScale` of the damage. */
export const ARCMANTLE_ARC = { damage: 24, intervalMs: 260, range: 26, heat: 2, pad: 0.35, leap: 5, leapScale: 0.5 } as const;
/** Second attack: a drone that hangs in the air and strikes whoever is nearest, until it is shot down or burns out. */
export const ARCMANTLE_DRONE = { windupMs: 400, cooldownMs: 20_000, ahead: 1.6, aside: 1.9, hover: 2.1, health: 45, lifeMs: 8_000, range: 11, damage: 7, intervalMs: 700 } as const;
/** What can be hit on it. */
export const DRONE_SIZE = { height: 0.8, radius: 0.4 } as const;

export const GHOSTFREAK: AlienPowerDefinition<GhostfreakLevel> = {
  id: "GHOSTFREAK",
  windupMs: 400,
  counterplayHint: "Look for the shimmer. Any hit ends the cloak.",
  levels: {
    1: { cooldownMs: 32_000, durationMs: 4_000, opacityPct: 30 },
    2: { cooldownMs: 30_000, durationMs: 5_000, opacityPct: 25 },
    3: { cooldownMs: 28_000, durationMs: 6_500, opacityPct: 25 },
  },
};
export const GHOSTFREAK_NOISE = { crouchScale: 0.5, cloakScale: 0.4 } as const;
/** In place of the gun: the longest reach of any alien's hands. `drain` is the share of the damage that heals him, `ambushScale` the bonus when he strikes out of the cloak. */
export const HOLLOWMERE_GRASP = { windupMs: 230, cooldownMs: 750, range: 3, arcDeg: 60, damage: 24, drain: 0.5, ambushScale: 2 } as const;
/** `reach` is how near the wall must be, `most` the longest way through, in metres. */
export const HOLLOWMERE_PHASE = { windupMs: 350, cooldownMs: 10_000, reach: 2, most: 13, speed: 15 } as const;
export const HOLLOWMERE_FLOAT = { fallSpeed: 1 } as const;

export const XLR8: AlienPowerDefinition<Xlr8Level> = {
  id: "XLR8",
  windupMs: 150,
  counterplayHint: "Aim ahead of the dash and punish the recovery.",
  levels: {
    1: { cooldownMs: 20_000, distance: 6 },
    2: { cooldownMs: 18_000, distance: 7 },
    3: { cooldownMs: 25_000, distance: 7, charges: 2 },
  },
};
export const XLR8_DASH = { durationMs: 350, spreadScale: 3, spreadAfterMs: 400, cutDamage: 30, cutReach: 1.1 } as const;
/** In place of the gun: weaker than Quadron's fists, but more than twice as quick. */
export const VELOCYTE_CLAWS = { windupMs: 120, cooldownMs: 340, range: 2.3, arcDeg: 90, damage: 20 } as const;
/** Second attack: a blade of air, his only reach. */
export const VELOCYTE_BLADE = { windupMs: 180, cooldownMs: 6_000, speed: 30, range: 18, damage: 25 } as const;
export const VELOCYTE_PASSIVE = { speedScale: 1.15 } as const;
/** Running along walls: only on ones this tall, only while moving, and only for so long before he has to touch the ground. */
export const VELOCYTE_WALL = { reach: 0.2, minHeight: 3, maxMs: 1_700, speed: 9, climb: 5, top: 3.4, leap: 3.5 } as const;

export const DIAMONDHEAD: AlienPowerDefinition<DiamondheadLevel> = {
  id: "DIAMONDHEAD",
  windupMs: 400,
  counterplayHint: "Walk around the wall, or through it.",
  levels: {
    1: { cooldownMs: 42_000, width: 3, health: 150, durationMs: 5_000 },
    2: { cooldownMs: 40_000, width: 3, health: 200, durationMs: 5_500 },
    3: { cooldownMs: 38_000, width: 4.5, health: 200, durationMs: 6_500 },
  },
};
export const DIAMONDHEAD_WALL = { height: 2.2, ahead: 1.5 } as const;
/** Second attack, on its own cooldown. Every shard flies and hits separately. */
export const BASALTOR_SHARDS = {
  windupMs: 300, cooldownMs: 12_000, speed: 28, range: 18, damage: 9, fanDeg: 4, count: { 1: 3, 2: 4, 3: 5 },
} as const;
/** Thrown in place of shooting: slow to repeat, but exact and heavy. */
export const CRYSTALON_LANCE = { damage: 38, intervalMs: 420, speed: 55, range: 55, spreadDeg: 0.35, heat: 3 } as const;
export const DIAMONDHEAD_PASSIVE = { calmMs: 8_000, shieldPerSecond: 3, maxPerCalm: 25 } as const;

export const TOLLGAR: AlienPowerDefinition<TollgarLevel> = {
  id: "TOLLGAR",
  windupMs: 1_000,
  counterplayHint: "Jump as the slam lands, or back out of the ring.",
  levels: {
    1: { cooldownMs: 36_000, radius: 6, push: 4, breaksWalls: false },
    2: { cooldownMs: 34_000, radius: 7, push: 5, breaksWalls: false },
    3: { cooldownMs: 32_000, radius: 7.5, push: 5, breaksWalls: true },
  },
};
export const TOLLGAR_SLAM = { pushMs: 300, windupMoveScale: 0.3 } as const;
/** Second attack: no ammunition and no aim needed, but only at arm's length. The cooldown runs from the start of the swing. */
export const TOLLGAR_FISTS = { windupMs: 250, cooldownMs: 800, range: 2.6, arcDeg: 100, damage: 45 } as const;
/** Third attack: its only reach, on a cooldown of its own. Flies straight and hits one body. */
export const TOLLGAR_BOULDER = { windupMs: 700, cooldownMs: 9_000, speed: 20, range: 26, damage: 45, barrierDamage: 90, push: 2.5, pushMs: 220 } as const;
/** Shares of a push and of damage that still get through. It has no gun and is easier to hit. */
export const TOLLGAR_PASSIVE = { pushScale: 0.6, damageScale: 0.75 } as const;

export const KILNBACK: AlienPowerDefinition<KilnbackLevel> = {
  id: "KILNBACK",
  windupMs: 500,
  counterplayHint: "Sidestep the fireball, stay behind cover, and leave burning ground at once.",
  levels: {
    1: { cooldownMs: 45_000, range: 12, damage: 30, fireRadius: 2, fireMs: 3_000 },
    2: { cooldownMs: 43_000, range: 13, damage: 35, fireRadius: 2.5, fireMs: 3_000 },
    3: { cooldownMs: 42_000, range: 13, damage: 35, fireRadius: 3, fireMs: 4_000 },
  },
};
export const KILNBACK_FIRE = { speed: 20, splashRadius: 2, tickMs: 500, damagePerTick: 2.5 } as const;
/** Thrown in place of shooting. Slower and shorter than a bullet, so it hits harder. Heat is counted in rounds of the gun's magazine. */
export const INFERNIX_BOLT = { damage: 26, intervalMs: 240, speed: 42, range: 45, spreadDeg: 0.6, heat: 2 } as const;
/** Second attack: fire bursts out of the ground around him. For anyone who comes too close. */
export const INFERNIX_ERUPTION = { windupMs: 880, cooldownMs: 16_000, radius: 4, damage: 30, fireRadius: 3, fireMs: 2_500 } as const;
/** Share of burning-ground damage that still hurts this alien. */
export const KILNBACK_PASSIVE = { burnScale: 0.7 } as const;

export const CANNONBOLT: AlienPowerDefinition<CannonboltLevel> = {
  id: "CANNONBOLT",
  windupMs: 500,
  counterplayHint: "Step aside late: the ball turns slowly. Wait until he uncurls before you shoot.",
  levels: {
    1: { cooldownMs: 26_000, durationMs: 3_500, speed: 10.5, damage: 35 },
    2: { cooldownMs: 24_000, durationMs: 4_000, speed: 11, damage: 40 },
    3: { cooldownMs: 22_000, durationMs: 4_500, speed: 12, damage: 45 },
  },
};
/** Rolling: how sharply he can turn, how near a body must be to be run over, and how much damage still gets through the shell. */
export const TESTUDON_ROLL = { windupMoveScale: 0.3, turnDegPerSecond: 130, reach: 1.25, push: 4, pushMs: 300, again: 900, damageScale: 0.35, barrierDamage: 90 } as const;
/** In place of the gun: the horned skull, driven out of the shell. Slower and shorter than Quadron's fists, but it shoves. */
export const TESTUDON_RAM = { windupMs: 260, cooldownMs: 900, range: 2.4, arcDeg: 80, damage: 40, push: 2, pushMs: 220 } as const;
/** Second attack: eight metres through the air, and down on whoever is there. Jumping as he lands avoids it. */
export const TESTUDON_LEAP = { windupMs: 350, cooldownMs: 13_000, rise: 7.5, speed: 7.5, radius: 3.5, damage: 30, push: 2.5, pushMs: 260 } as const;
export const TESTUDON_PASSIVE = { damageScale: 0.85, pushScale: 0.5, speedScale: 0.93 } as const;

export const VORAX: AlienPowerDefinition<VoraxLevel> = {
  id: "VORAX",
  windupMs: 600,
  counterplayHint: "Run while he roars, and stay out of reach until the violet light dies down.",
  levels: {
    1: { cooldownMs: 42_000, durationMs: 7_000, damageScale: 1.25 },
    2: { cooldownMs: 40_000, durationMs: 8_000, damageScale: 1.3 },
    3: { cooldownMs: 38_000, durationMs: 9_000, damageScale: 1.35 },
  },
};
/** While raging: how much of each strike's cooldown is left, how much faster he runs, and the share of damage that still gets through. */
export const VORAX_RAGE = { windupMoveScale: 0.3, hasteScale: 0.7, speedScale: 1.15, takenScale: 0.8 } as const;
/** In place of the gun: four claws in turn. Each is light, but they hardly stop. */
export const VORAX_CLAWS = { windupMs: 150, cooldownMs: 390, range: 2.6, arcDeg: 95, damage: 20 } as const;
/** A strike made in the air. He hangs for a moment, then comes down on all four hands; jumping as he lands avoids it. */
export const VORAX_SLAM = { minHeight: 0.25, hangMs: 260, lift: 3.4, fall: 18, cooldownMs: 7_000, radius: 4, damage: 28, push: 2, pushMs: 240 } as const;
/** Second attack: seizes whoever is nearest in front, carries them for a moment and hurls them. Being thrown against a wall hurts again. They can shoot him all the while. */
export const VORAX_GRAB = {
  windupMs: 250, holdMs: 850, cooldownMs: 14_000, missCooldownMs: 4_000, range: 2.9, arcDeg: 70, reach: 0.95, lift: 0.9, moveScale: 0.5,
  distance: 8, flightMs: 480, toss: 2.4, damage: 30, wallDamage: 20,
} as const;
export const VORAX_PASSIVE = { damageScale: 0.85, pushScale: 0.6 } as const;

export function validateDefinition(def: AlienPowerDefinition): void {
  if (!(def.windupMs > 0)) throw new Error(`${def.id}: windupMs must be above zero`);
  if (!def.counterplayHint) throw new Error(`${def.id}: counterplayHint is required`);
  for (const level of [1, 2, 3] as const) {
    if (!(def.levels[level]?.cooldownMs > 0)) throw new Error(`${def.id}: level ${level} needs a cooldown`);
  }
}

export function validateDropTable(name: string, table: Record<AlienRarity, number>): void {
  const values = RARITIES.map((r) => table[r]);
  if (values.some((v) => !Number.isInteger(v) || v < 0)) throw new Error(`${name}: chances must be whole and not negative`);
  const total = values.reduce((a, b) => a + b, 0);
  if (total !== 100) throw new Error(`${name}: chances total ${total}, not 100`);
}
