import { throughWall, type RejectCode, type Vec3 } from "@last16/shared";
import type { Actor } from "./Actor";
import { sendNearby, type GameWorld } from "./AbilityHandler";
import { parseAbilityUse } from "./AlienAbilityService";
import { HOLLOWMERE_PHASE as PHASE } from "./AlienBalanceConfig";
import { RequestMemory } from "./RequestMemory";

/** Hollowmere's way through a wall: only where there is open ground on the far side, so that nobody can stop inside one. */
export class PhaseService {
  private readonly starting = new Map<Actor, { dx: number; dz: number; endsAt: number }>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld) { this.requests = new RequestMemory(world); }

  use(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.begin(actor, request.aim));
  }

  private begin(actor: Actor, aim: Vec3): RejectCode | null {
    const now = this.world.now(), { avatar } = actor, flat = Math.hypot(aim.x, aim.z);
    if (!actor.alive) return "NOT_ALIVE";
    if (actor.powerId !== "GHOSTFREAK") return "NO_CORE";
    if (flat < 0.01) return "INVALID_TARGET";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now || actor.phase) return "BUSY";
    if (actor.own.phaseReadyAt > now) return "ON_COOLDOWN";
    const dx = aim.x / flat, dz = aim.z / flat;
    if (throughWall(actor.position, dx, dz, PHASE.reach, PHASE.most) === null) return "NO_WAY_THROUGH";
    avatar.windupEndsAt = now + PHASE.windupMs;
    this.starting.set(actor, { dx, dz, endsAt: avatar.windupEndsAt });
    sendNearby(this.world, actor.position, "combat:heave", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  stop(actor: Actor): void {
    if (this.starting.delete(actor)) actor.avatar.windupEndsAt = 0;
    actor.phase = undefined;
    actor.avatar.phasing = false;
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  tick(): void {
    const now = this.world.now();
    for (const [actor, { dx, dz, endsAt }] of this.starting) {
      if (now < endsAt) continue;
      this.stop(actor);
      // He may have drifted while gathering himself. If the way has closed, nothing is spent.
      const distance = throughWall(actor.position, dx, dz, PHASE.reach, PHASE.most);
      if (distance === null) continue;
      actor.own.phaseReadyAt = now + PHASE.cooldownMs;
      actor.phase = { dx, dz, speed: PHASE.speed, remainingMs: (distance / PHASE.speed) * 1000 };
      actor.avatar.phasing = true;
    }
  }
}
