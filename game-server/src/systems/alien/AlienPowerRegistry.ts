import type { AlienPowerId } from "@last16/shared";
import type { AbilityHandler } from "./AbilityHandler";
import {
  CANNONBOLT, DIAMONDHEAD, DROP_TABLES, FEEDBACK, GHOSTFREAK, KILNBACK, TOLLGAR, VORAX, validateDefinition, validateDropTable, XLR8, type AlienPowerDefinition,
} from "./AlienBalanceConfig";
import { cannonboltHandler } from "./abilities/cannonbolt";
import { diamondheadHandler } from "./abilities/diamondhead";
import { feedbackHandler } from "./abilities/feedback";
import { ghostfreakHandler } from "./abilities/ghostfreak";
import { kilnbackHandler } from "./abilities/kilnback";
import { tollgarHandler } from "./abilities/tollgar";
import { voraxHandler } from "./abilities/vorax";
import { xlr8Handler } from "./abilities/xlr8";

export interface RegisteredPower { def: AlienPowerDefinition; handler: AbilityHandler }

export const POWERS: Record<AlienPowerId, RegisteredPower> = {
  FEEDBACK: { def: FEEDBACK, handler: feedbackHandler },
  GHOSTFREAK: { def: GHOSTFREAK, handler: ghostfreakHandler },
  TOLLGAR: { def: TOLLGAR, handler: tollgarHandler },
  KILNBACK: { def: KILNBACK, handler: kilnbackHandler },
  XLR8: { def: XLR8, handler: xlr8Handler },
  DIAMONDHEAD: { def: DIAMONDHEAD, handler: diamondheadHandler },
  CANNONBOLT: { def: CANNONBOLT, handler: cannonboltHandler },
  VORAX: { def: VORAX, handler: voraxHandler },
};

// Fail at startup, not mid-match.
for (const { def } of Object.values(POWERS)) validateDefinition(def);
for (const [name, table] of Object.entries(DROP_TABLES)) validateDropTable(name, table);
