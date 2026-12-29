import { randomUUID } from "node:crypto";
import type { RejectCode, Vec3 } from "@last16/shared";
import { EmberSchema, type MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { INFERNIX_BOLT, INFERNIX_ERUPTION } from "../alien/AlienBalanceConfig";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";
import type { FireService } from "./FireService";
import { trace } from "./flight";

interface Ember { schema: EmberSchema; thrower: Actor; at: Vec3; left: number }

/** What Infernix fights with instead of a gun: bolts of fire thrown from his hands, and a ring of fire around himself. */
export class InfernoService {
  private readonly embers = new Map<string, Ember>();
  private readonly eruptions = new Map<Actor, { castId: string; endsAt: number }>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService, private readonly fire: FireService) {
    this.requests = new RequestMemory(world);
  }

  /** One bolt. Rate and heat are checked by the caller, in the same way as for the gun. */
  throwBolt(thrower: Actor, dir: Vec3): void {
    const at = thrower.eye, id = randomUUID();
    const schema = Object.assign(new EmberSchema(), { x: at.x, y: at.y, z: at.z, dx: dir.x, dy: dir.y, dz: dir.z, firedAt: this.world.now() });
    this.embers.set(id, { schema, thrower, at, left: INFERNIX_BOLT.range });
    this.state.embers.set(id, schema);
    sendNearby(this.world, at, "combat:ember", { avatarId: thrower.avatarId, position: at });
  }

  erupt(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.begin(actor));
  }

  private begin(actor: Actor): RejectCode | null {
    const now = this.world.now(), { avatar } = actor;
    if (!actor.alive) return "NOT_ALIVE";
    if (actor.powerId !== "KILNBACK") return "NO_CORE";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now) return "BUSY";
    if (actor.own.eruptionReadyAt > now) return "ON_COOLDOWN";
    const endsAt = now + INFERNIX_ERUPTION.windupMs, castId = randomUUID();
    this.eruptions.set(actor, { castId, endsAt });
    avatar.windupEndsAt = endsAt;
    // The same warning ring as any other area attack.
    sendNearby(this.world, actor.position, "alien:ability:windup", { castId, avatarId: actor.avatarId, powerId: "KILNBACK", endsAt, origin: actor.position, radius: INFERNIX_ERUPTION.radius });
    return null;
  }

  stop(actor: Actor): void {
    const eruption = this.eruptions.get(actor);
    if (!eruption) return;
    this.eruptions.delete(actor);
    actor.avatar.windupEndsAt = 0;
    sendNearby(this.world, actor.position, "alien:ability:cancelled", { castId: eruption.castId, avatarId: actor.avatarId });
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  tick(dtMs: number): void {
    const now = this.world.now();
    for (const [id, e] of this.embers) this.fly(id, e, (INFERNIX_BOLT.speed * dtMs) / 1000);
    for (const [actor, { castId, endsAt }] of this.eruptions) {
      if (now < endsAt) continue;
      this.eruptions.delete(actor);
      actor.avatar.windupEndsAt = 0;
      actor.own.eruptionReadyAt = now + INFERNIX_ERUPTION.cooldownMs;
      this.combat.enterCombat(actor, now);
      sendNearby(this.world, actor.position, "alien:ability:activated", { castId, avatarId: actor.avatarId, powerId: "KILNBACK", level: actor.level });
      this.fire.erupt(actor, INFERNIX_ERUPTION);
    }
  }

  private fly(id: string, e: Ember, distance: number) {
    const { at, schema, thrower } = e, dir = { x: schema.dx, y: schema.dy, z: schema.dz }, step = Math.min(distance, e.left);
    const { reach, victim, barrierId } = trace(this.world, this.state, thrower, at, dir, step);
    at.x += dir.x * reach;
    at.y += dir.y * reach;
    at.z += dir.z * reach;
    e.left -= reach;
    if (reach >= step && e.left > 1e-6) return;
    this.embers.delete(id);
    this.state.embers.delete(id);
    sendNearby(this.world, at, "combat:emberHit", { avatarId: thrower.avatarId, position: { ...at }, victimId: victim?.avatarId ?? "" });
    if (barrierId) this.combat.damageBarrier(barrierId, INFERNIX_BOLT.damage);
    if (!victim) return;
    thrower.lastHitAt = this.world.now();
    this.combat.damage(victim, INFERNIX_BOLT.damage);
  }
}
