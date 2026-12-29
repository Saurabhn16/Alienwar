import { randomUUID } from "node:crypto";
import { moveBy, type RejectCode, type Vec3 } from "@last16/shared";
import { DroneSchema, type MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { ARCMANTLE_DRONE as DRONE } from "../alien/AlienBalanceConfig";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";
import { trace } from "./flight";

/** Arcmantle's drone: it hangs in the air where he put it and strikes the nearest enemy it can see. It never sees anyone who is cloaked. */
export class DroneService {
  private readonly starting = new Map<Actor, { aim: Vec3; endsAt: number }>();
  private readonly drones = new Map<string, { owner: Actor; schema: DroneSchema; nextAt: number }>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService) {
    this.requests = new RequestMemory(world);
  }

  use(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.begin(actor, request.aim));
  }

  private begin(actor: Actor, aim: Vec3): RejectCode | null {
    const now = this.world.now(), { avatar } = actor, flat = Math.hypot(aim.x, aim.z);
    if (!actor.alive) return "NOT_ALIVE";
    if (actor.powerId !== "FEEDBACK") return "NO_CORE";
    if (flat < 0.01) return "INVALID_TARGET";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now) return "BUSY";
    if (actor.own.droneReadyAt > now) return "ON_COOLDOWN";
    avatar.windupEndsAt = now + DRONE.windupMs;
    this.starting.set(actor, { aim: { x: aim.x / flat, y: 0, z: aim.z / flat }, endsAt: avatar.windupEndsAt });
    sendNearby(this.world, actor.position, "combat:heave", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  /** Calls off one that is not up yet, and takes down the one that is. */
  stop(actor: Actor): void {
    if (this.starting.delete(actor)) actor.avatar.windupEndsAt = 0;
    for (const [id, { owner }] of this.drones) if (owner === actor) this.drop(id);
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  private drop(id: string) {
    this.drones.delete(id);
    this.state.drones.delete(id);
  }

  tick(): void {
    const now = this.world.now();
    for (const [actor, { aim, endsAt }] of this.starting) if (now >= endsAt) this.launch(actor, aim, now);
    for (const [id, d] of this.drones) {
      if (now >= d.schema.endsAt || !this.state.drones.has(id)) this.drop(id);
      else if (now >= d.nextAt && this.shoot(d.owner, d.schema, now)) d.nextAt = now + DRONE.intervalMs;
    }
  }

  private launch(actor: Actor, aim: Vec3, now: number) {
    this.stop(actor); // one at a time
    actor.own.droneReadyAt = now + DRONE.cooldownMs;
    const at = actor.position, id = randomUUID();
    // To his left, clear of what he aims at and of his own back. Walls stop it on the way out of his hand.
    moveBy(at, aim.x * DRONE.ahead + aim.z * DRONE.aside, aim.z * DRONE.ahead - aim.x * DRONE.aside);
    const schema = Object.assign(new DroneSchema(), { owner: actor.avatarId, x: at.x, y: at.y + DRONE.hover, z: at.z, health: DRONE.health, maxHealth: DRONE.health, endsAt: now + DRONE.lifeMs });
    this.drones.set(id, { owner: actor, schema, nextAt: now + DRONE.intervalMs });
    this.state.drones.set(id, schema);
  }

  /** Returns false if there was nobody to shoot at. */
  private shoot(owner: Actor, { x, y, z }: DroneSchema, now: number): boolean {
    const away = (a: Actor) => Math.hypot(a.position.x - x, a.position.z - z);
    const target = [...this.world.actors()]
      .filter((a) => a !== owner && a.alive && a.avatar.opacity === 100 && !a.avatar.phasing && away(a) <= DRONE.range && this.world.hasLineOfSight({ x, y: 0, z }, a.position))
      .sort((a, b) => away(a) - away(b))[0];
    if (!target) return false;
    const from = { x, y, z }, to = { ...target.position, y: target.position.y + target.height * 0.6 }, far = Math.hypot(to.x - x, to.y - y, to.z - z) || 1;
    const dir = { x: (to.x - x) / far, y: (to.y - y) / far, z: (to.z - z) / far }, { reach, victim, barrierId } = trace(this.world, this.state, owner, from, dir, far);
    sendNearby(this.world, from, "combat:arc", { avatarId: owner.avatarId, drone: true, points: [from, { x: x + dir.x * reach, y: y + dir.y * reach, z: z + dir.z * reach }], affected: victim ? [victim.avatarId] : [] });
    if (barrierId) this.combat.damageBarrier(barrierId, DRONE.damage);
    if (victim) {
      owner.lastHitAt = now;
      this.combat.damage(victim, DRONE.damage);
    }
    return true;
  }
}
