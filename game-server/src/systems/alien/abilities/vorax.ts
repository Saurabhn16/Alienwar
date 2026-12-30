import type { AbilityHandler } from "../AbilityHandler";
import { VORAX, VORAX_RAGE } from "../AlienBalanceConfig";

/** Rage: for a while he strikes faster and harder, runs faster and takes less. Everyone nearby sees and hears it begin. */
export const voraxHandler: AbilityHandler = {
  telegraphRadius: () => 0,
  windupMoveScale: VORAX_RAGE.windupMoveScale,
  validate: ({ caster }) => (caster.held || caster.plunge ? "BUSY" : null),
  durationMs: (level) => VORAX.levels[level].durationMs,
  onActivate({ caster, level }) {
    caster.rage = VORAX.levels[level];
    caster.avatar.raging = true;
  },
  onEnd({ caster }) {
    caster.rage = undefined;
    caster.avatar.raging = false;
  },
};
