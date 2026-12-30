import { randomUUID } from "node:crypto";
import type { AbilityUseRequest, RejectCode, ServerMessages, Vec3 } from "@last16/shared";
import type { Actor } from "./Actor";
import { sendNearby, type CastContext, type GameWorld, type Interruption } from "./AbilityHandler";
import { AlienCooldownService } from "./AlienCooldownService";
import { AlienCounterplayService } from "./AlienCounterplayService";
import { POWERS } from "./AlienPowerRegistry";
import { isObject, parseRequestId, RequestMemory } from "./RequestMemory";

interface PendingCast { ctx: CastContext; endsAt: number }

function parseVec3(v: unknown): Vec3 | null {
  if (!isObject(v)) return null;
  const { x, y, z } = v;
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x: x as number, y: y as number, z: z as number } : null;
}

/** Returns null for anything malformed. The aim comes back as a unit vector. */
export function parseAbilityUse(raw: unknown): AbilityUseRequest | null {
  if (!isObject(raw)) return null;
  const requestId = parseRequestId(raw);
  if (!requestId) return null;
  const aim = parseVec3(raw.aim);
  if (!aim) return null;
  const length = Math.hypot(aim.x, aim.y, aim.z);
  if (!Number.isFinite(length) || length < 1e-6) return null;
  const targetPoint = raw.targetPoint === undefined ? undefined : parseVec3(raw.targetPoint);
  if (targetPoint === null) return null;
  return { requestId, aim: { x: aim.x / length, y: aim.y / length, z: aim.z / length }, targetPoint };
}

export class AlienAbilityService {
  readonly cooldowns = new AlienCooldownService();
  private readonly counterplay = new AlienCounterplayService();
  private readonly casts = new Map<Actor, PendingCast>();
  private readonly active = new Map<Actor, PendingCast>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld) { this.requests = new RequestMemory(world); }

  use(caster: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(caster, raw);
    this.requests.once(caster, request.requestId, () => {
      const result = this.begin(caster, request);
      return typeof result === "string" ? result : { type: "alien:ability:windup", payload: result };
    });
  }

  /** Completes windups and ends abilities that have run their course. Call once per server tick. */
  tick(): void {
    const now = this.world.now();
    for (const [caster, cast] of this.active) if (now >= cast.endsAt) this.end(caster);
    for (const actor of this.world.actors()) if (actor.powerId) this.cooldowns.sync(actor, this.maxCharges(actor), now);
    for (const [caster, cast] of this.casts) {
      if (now < cast.endsAt) continue;
      const { def, handler } = POWERS[caster.powerId!];
      if (!caster.alive || handler.validate(cast.ctx)) {
        this.cancel(caster);
        continue;
      }
      this.casts.delete(caster);
      caster.avatar.windupEndsAt = 0;
      caster.windupMoveScale = 1;
      const { castId, level } = cast.ctx;
      this.cooldowns.start(caster, def.levels[level].cooldownMs, this.maxCharges(caster), now);
      sendNearby(this.world, caster.position, "alien:ability:activated", { castId, avatarId: caster.avatarId, powerId: def.id, level });
      handler.onActivate(cast.ctx);
      const duration = handler.durationMs?.(level);
      if (duration) this.active.set(caster, { ctx: cast.ctx, endsAt: now + duration });
    }
  }

  /** Ends an active ability early if this kind of action breaks it. */
  interrupt(caster: Actor, cause: Interruption): void {
    if (this.active.has(caster) && POWERS[caster.powerId!].handler.endsOn?.includes(cause)) this.end(caster);
  }

  /** Stops everything the caster is doing. Call when they are eliminated. */
  stop(caster: Actor): void {
    this.cancel(caster);
    this.end(caster);
    caster.dash = caster.push = undefined;
  }

  private end(caster: Actor): void {
    const cast = this.active.get(caster);
    if (!cast) return;
    this.active.delete(caster);
    POWERS[caster.powerId!].handler.onEnd?.(cast.ctx);
  }

  private maxCharges(actor: Actor) { return POWERS[actor.powerId!].def.levels[actor.level].charges ?? 1; }

  /** Stops a windup without spending the cooldown. */
  private cancel(caster: Actor): void {
    const cast = this.casts.get(caster);
    if (!cast) return;
    this.casts.delete(caster);
    caster.avatar.windupEndsAt = 0;
    caster.windupMoveScale = 1;
    sendNearby(this.world, caster.position, "alien:ability:cancelled", { castId: cast.ctx.castId, avatarId: caster.avatarId });
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  private begin(caster: Actor, request: AbilityUseRequest): RejectCode | ServerMessages["alien:ability:windup"] {
    if (!caster.alive) return "NOT_ALIVE";
    if (!caster.core || !caster.powerId) return "NO_CORE";
    const now = this.world.now();
    const { channelEndsAt, revealEndsAt } = caster.avatar;
    // A windup that is not in `casts` belongs to another attack.
    if (caster.avatar.windupEndsAt > 0 || this.casts.has(caster) || this.active.has(caster) || channelEndsAt > 0 || revealEndsAt > now || caster.leap) return "BUSY";
    if (!this.cooldowns.isReady(caster, this.maxCharges(caster), now)) return "ON_COOLDOWN";

    const { def, handler } = POWERS[caster.powerId];
    const ctx: CastContext = {
      castId: randomUUID(),
      caster,
      level: caster.level,
      aim: request.aim,
      targetPoint: request.targetPoint,
      world: this.world,
      counterplay: this.counterplay,
    };
    const problem = handler.validate(ctx);
    if (problem) return problem;

    const endsAt = now + def.windupMs;
    this.casts.set(caster, { ctx, endsAt });
    caster.avatar.windupEndsAt = endsAt;
    caster.windupMoveScale = handler.windupMoveScale ?? 1;
    const windup = {
      castId: ctx.castId, avatarId: caster.avatarId, powerId: def.id, endsAt,
      origin: caster.position, radius: handler.telegraphRadius(ctx.level),
    };
    sendNearby(this.world, caster.position, "alien:ability:windup", windup);
    return windup;
  }
}
