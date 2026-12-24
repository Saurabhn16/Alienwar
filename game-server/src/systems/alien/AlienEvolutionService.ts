import type { EnergySource } from "@last16/shared";
import type { Actor } from "./Actor";
import type { GameWorld } from "./AbilityHandler";
import { ENERGY } from "./AlienBalanceConfig";

/** Energy ledger. Awarding the same source twice adds nothing. Level-ups arrive in Milestone 4. */
export class AlienEvolutionService {
  private readonly ledger = new Set<string>();

  constructor(private readonly world: GameWorld) {}

  award(actor: Actor, source: EnergySource, sourceId: string): boolean {
    const key = `${source}:${sourceId}:${actor.playerId}`;
    if (!actor.core || this.ledger.has(key)) return false;
    this.ledger.add(key);
    const delta = ENERGY[source];
    actor.core.evolutionEnergy += delta;
    this.world.sendTo(actor, "alien:energy:updated", { total: actor.core.evolutionEnergy, delta, source });
    return true;
  }
}
