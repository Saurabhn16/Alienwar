import { randomUUID } from "node:crypto";
import type { RejectCode, Vec3 } from "@last16/shared";
import { BoulderSchema, type MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { TOLLGAR_BOULDER } from "../alien/AlienBalanceConfig";
import type { AlienCounterplayService } from "../alien/AlienCounterplayService";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";
import { trace } from "./flight";

interface Lift { aim: Vec3; endsAt: number }
interface Boulder { schema: BoulderSchema; thrower: Actor; at: Vec3; left: number }

/** Quadron tears a piece out of the road and hurls it. It hits one body, knocks it back, and breaks on anything solid. */
export class BoulderService {
  private readonly lifts = new Map<Actor, Lift>();
  private readonly boulders = new Map<string, Boulder>();
  private readonly requests: RequestMemory;

  constructor(private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService, private readonly counterplay: Pick<AlienCounterplayService, "push">) {
    this.requests = new RequestMemory(world);
  }

  use(actor: Actor, raw: unknown): void {
    const request = parseAbilityUse(raw);
    if (!request) return this.requests.rejectMalformed(actor, raw);
    this.requests.once(actor, request.requestId, () => this.begin(actor, request.aim));
  }

  private begin(actor: Actor, aim: Vec3): RejectCode | null {
    const now = this.world.now(), { avatar } = actor;
    if (!actor.alive) return "NOT_ALIVE";
    if (actor.powerId !== "TOLLGAR") return "NO_CORE";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now) return "BUSY";
    if (actor.own.boulderReadyAt > now) return "ON_COOLDOWN";
    const endsAt = now + TOLLGAR_BOULDER.windupMs;
    this.lifts.set(actor, { aim, endsAt });
    avatar.windupEndsAt = endsAt;
    sendNearby(this.world, actor.position, "combat:heave", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  /** Drops a boulder that has not been thrown yet. One already flying carries on. */
  stop(actor: Actor): void {
    if (this.lifts.delete(actor)) actor.avatar.windupEndsAt = 0;
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  tick(dtMs: number): void {
    const now = this.world.now();
    for (const [id, b] of this.boulders) this.fly(id, b, (TOLLGAR_BOULDER.speed * dtMs) / 1000);
    for (const [actor, lift] of this.lifts) if (now >= lift.endsAt) this.launch(actor, lift.aim, now);
  }

  private launch(actor: Actor, aim: Vec3, now: number) {
    this.stop(actor);
    actor.own.boulderReadyAt = now + TOLLGAR_BOULDER.cooldownMs;
    this.combat.enterCombat(actor, now);
    const at = actor.eye, id = randomUUID();
    const schema = Object.assign(new BoulderSchema(), { x: at.x, y: at.y, z: at.z, dx: aim.x, dy: aim.y, dz: aim.z, firedAt: now });
    this.boulders.set(id, { schema, thrower: actor, at, left: TOLLGAR_BOULDER.range });
    this.state.boulders.set(id, schema);
  }

  private fly(id: string, b: Boulder, distance: number) {
    const { at, schema, thrower } = b, dir = { x: schema.dx, y: schema.dy, z: schema.dz }, step = Math.min(distance, b.left);
    const { reach, victim, barrierId } = trace(this.world, this.state, thrower, at, dir, step);
    at.x += dir.x * reach;
    at.y += dir.y * reach;
    at.z += dir.z * reach;
    b.left -= reach;
    if (reach >= step && b.left > 1e-6) return;
    this.boulders.delete(id);
    this.state.boulders.delete(id);
    sendNearby(this.world, at, "combat:boulder", { avatarId: thrower.avatarId, position: { ...at }, victimId: victim?.avatarId ?? "" });
    if (barrierId) this.combat.damageBarrier(barrierId, TOLLGAR_BOULDER.barrierDamage);
    if (!victim) return;
    thrower.lastHitAt = this.world.now();
    const flat = Math.hypot(dir.x, dir.z);
    if (flat > 0.05) this.counterplay.push(victim, { x: dir.x / flat, z: dir.z / flat }, TOLLGAR_BOULDER.push, TOLLGAR_BOULDER.pushMs);
    this.combat.damage(victim, TOLLGAR_BOULDER.damage);
  }
}
