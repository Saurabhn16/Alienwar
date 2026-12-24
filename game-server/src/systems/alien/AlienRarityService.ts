import { randomInt } from "node:crypto";
import { ALIENS, RARITIES, type AlienPowerId, type AlienRarity, type BoxType } from "@last16/shared";
import { DROP_TABLES } from "./AlienBalanceConfig";

export interface Rng {
  /** Uniform whole number from 0 up to, but not including, `max`. */
  int(max: number): number;
}
export const cryptoRng: Rng = { int: (max) => randomInt(max) };

export interface RollResult {
  tableUsed: BoxType; rawRarityRoll: number; rawPowerRoll: number; rarity: AlienRarity; powerId: AlienPowerId;
}

/** Rarities with no enabled power drop out, and the rest keep their relative weights. */
export function rollCore(tableUsed: BoxType, enabled: readonly AlienPowerId[], rng: Rng): RollResult {
  const pools = RARITIES
    .map((rarity) => ({ rarity, weight: DROP_TABLES[tableUsed][rarity], powers: enabled.filter((id) => ALIENS[id].rarity === rarity) }))
    .filter((p) => p.weight > 0 && p.powers.length > 0);
  if (!pools.length) throw new Error(`no enabled power can drop from ${tableUsed}`);

  const rawRarityRoll = rng.int(pools.reduce((sum, p) => sum + p.weight, 0));
  let left = rawRarityRoll;
  const pool = pools.find((p) => (left -= p.weight) < 0)!;
  const rawPowerRoll = rng.int(pool.powers.length);
  return { tableUsed, rawRarityRoll, rawPowerRoll, rarity: pool.rarity, powerId: pool.powers[rawPowerRoll] };
}
