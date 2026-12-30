import { randomUUID } from "node:crypto";
import type { RejectCode, Vec3 } from "@last16/shared";
import { ShardSchema, type MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { parseAbilityUse } from "../alien/AlienAbilityService";
import { BASALTOR_SHARDS, CRYSTALON_LANCE, VELOCYTE_BLADE } from "../alien/AlienBalanceConfig";
import { RequestMemory } from "../alien/RequestMemory";
import type { CombatService } from "./CombatService";
import { trace } from "./flight";

interface Volley { aim: Vec3; count: number; endsAt: number }
interface Shard { schema: ShardSchema; thrower: Actor; at: Vec3; left: number; damage: number }

/** Crystalon's crystals in flight: single heavy lances in place of shots, and a flat fan of shards on a cooldown of its own. Velocyte's blade of air flies the same way. */
export class ShardService {
  private readonly volleys = new Map<Actor, Volley>();
  private readonly shards = new Map<string, Shard>();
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
    const now = this.world.now(), { avatar } = actor;
    if (!actor.alive) return "NOT_ALIVE";
    const blade = actor.powerId === "XLR8";
    if (!blade && actor.powerId !== "DIAMONDHEAD") return "NO_CORE";
    if (avatar.windupEndsAt > 0 || avatar.channelEndsAt > 0 || avatar.revealEndsAt > now) return "BUSY";
    if (actor.own.shardsReadyAt > now) return "ON_COOLDOWN";
    const endsAt = now + (blade ? VELOCYTE_BLADE : BASALTOR_SHARDS).windupMs;
    // Fixed now, so levelling up mid-throw changes nothing.
    this.volleys.set(actor, { aim, count: blade ? 1 : BASALTOR_SHARDS.count[actor.level], endsAt });
    avatar.windupEndsAt = endsAt;
    sendNearby(this.world, actor.position, "combat:heave", { avatarId: actor.avatarId, position: actor.position });
    return null;
  }

  /** Drops a throw that has not left the hand. Shards already flying carry on. */
  stop(actor: Actor): void {
    if (this.volleys.delete(actor)) actor.avatar.windupEndsAt = 0;
  }

  remove(actor: Actor): void {
    this.stop(actor);
    this.requests.forget(actor);
  }

  tick(dtMs: number): void {
    const now = this.world.now();
    for (const [id, shard] of this.shards) this.fly(id, shard, (shard.schema.speed * dtMs) / 1000);
    for (const [actor, volley] of this.volleys) if (now >= volley.endsAt) this.launch(actor, volley, now);
  }

  private launch(actor: Actor, { aim, count }: Volley, now: number) {
    this.stop(actor);
    const kind = actor.powerId === "XLR8" ? VELOCYTE_BLADE : BASALTOR_SHARDS;
    actor.own.shardsReadyAt = now + kind.cooldownMs;
    this.combat.enterCombat(actor, now);
    for (let i = 0; i < count; i++) {
      const turn = ((i - (count - 1) / 2) * BASALTOR_SHARDS.fanDeg * Math.PI) / 180, sin = Math.sin(turn), cos = Math.cos(turn);
      const dir = { x: aim.x * cos + aim.z * sin, y: aim.y, z: aim.z * cos - aim.x * sin };
      this.send(actor, dir, kind);
    }
  }

  /** One lance. Rate and supply are checked by the caller, in the same way as for the gun. */
  throwLance(actor: Actor, dir: Vec3): void {
    this.send(actor, dir, CRYSTALON_LANCE);
    sendNearby(this.world, actor.position, "combat:throw", { avatarId: actor.avatarId, position: actor.eye });
  }

  private send(thrower: Actor, dir: Vec3, { speed, range, damage }: { speed: number; range: number; damage: number }) {
    const at = thrower.eye, id = randomUUID();
    const schema = Object.assign(new ShardSchema(), { x: at.x, y: at.y, z: at.z, dx: dir.x, dy: dir.y, dz: dir.z, firedAt: this.world.now(), speed });
    this.shards.set(id, { schema, thrower, at, left: range, damage });
    this.state.shards.set(id, schema);
  }

  private fly(id: string, shard: Shard, distance: number) {
    const { at, schema, thrower } = shard, dir = { x: schema.dx, y: schema.dy, z: schema.dz }, step = Math.min(distance, shard.left);
    const { reach, victim, barrierId } = trace(this.world, this.state, thrower, at, dir, step);
    at.x += dir.x * reach;
    at.y += dir.y * reach;
    at.z += dir.z * reach;
    shard.left -= reach;
    if (reach >= step && shard.left > 1e-6) return;
    this.shards.delete(id);
    this.state.shards.delete(id);
    sendNearby(this.world, at, "combat:shard", { avatarId: thrower.avatarId, position: { ...at }, victimId: victim?.avatarId ?? "" });
    if (barrierId) this.combat.damageBarrier(barrierId, shard.damage);
    if (!victim) return;
    thrower.lastHitAt = this.world.now();
    this.combat.damage(victim, shard.damage);
  }
}
