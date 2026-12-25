import type { AbilityHandler } from "../AbilityHandler";
import { KILNBACK } from "../AlienBalanceConfig";

/** Thrown fireball. Bursts on whatever it meets and leaves burning ground. Never hurts its caster. */
export const kilnbackHandler: AbilityHandler = {
  telegraphRadius: () => 0,
  validate: () => null,
  onActivate({ caster, aim, level, world }) {
    const { range, damage, fireRadius, fireMs } = KILNBACK.levels[level];
    world.throwFire(caster, aim, { range, damage, fireRadius, fireMs });
  },
};
