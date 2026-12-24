import type { AbilityHandler } from "../AbilityHandler";
import { GHOSTFREAK } from "../AlienBalanceConfig";

/** Partial fade. Never fully invisible, and ended by firing, sprinting or being hit. */
export const ghostfreakHandler: AbilityHandler = {
  telegraphRadius: () => 0,
  validate: () => null,
  durationMs: (level) => GHOSTFREAK.levels[level].durationMs,
  endsOn: ["FIRED", "DAMAGED", "SPRINTED"],
  onActivate({ caster, level }) { caster.avatar.opacity = GHOSTFREAK.levels[level].opacityPct; },
  onEnd({ caster }) { caster.avatar.opacity = 100; },
};
