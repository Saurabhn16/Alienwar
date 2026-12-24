import type { AlienPowerId } from "@last16/shared";
import type { AbilityHandler } from "./AbilityHandler";
import {
  DIAMONDHEAD, DROP_TABLES, FEEDBACK, GHOSTFREAK, validateDefinition, validateDropTable, XLR8, type AlienPowerDefinition,
} from "./AlienBalanceConfig";
import { diamondheadHandler } from "./abilities/diamondhead";
import { feedbackHandler } from "./abilities/feedback";
import { ghostfreakHandler } from "./abilities/ghostfreak";
import { xlr8Handler } from "./abilities/xlr8";

export interface RegisteredPower { def: AlienPowerDefinition; handler: AbilityHandler }

export const POWERS: Record<AlienPowerId, RegisteredPower> = {
  FEEDBACK: { def: FEEDBACK, handler: feedbackHandler },
  GHOSTFREAK: { def: GHOSTFREAK, handler: ghostfreakHandler },
  XLR8: { def: XLR8, handler: xlr8Handler },
  DIAMONDHEAD: { def: DIAMONDHEAD, handler: diamondheadHandler },
};

// Fail at startup, not mid-match.
for (const { def } of Object.values(POWERS)) validateDefinition(def);
for (const [name, table] of Object.entries(DROP_TABLES)) validateDropTable(name, table);
