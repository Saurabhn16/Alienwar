import { randomUUID } from "node:crypto";
import { rayBody, rayWall, rayWorld, type Vec3 } from "@last16/shared";
import { FireballSchema, FireSchema, type MatchState } from "../../state/MatchState";
import type { Actor } from "../alien/Actor";
import { sendNearby, type GameWorld } from "../alien/AbilityHandler";
import { KILNBACK_FIRE, KILNBACK_PASSIVE } from "../alien/AlienBalanceConfig";
import type { CombatService } from "./CombatService";

interface Fireball { schema: FireballSchema; caster: Actor; at: Vec3; left: number; damage: number; fireRadius: number; fireMs: number }
interface Fire { schema: FireSchema; caster: Actor }

/** Fireballs in flight and the ground they set alight. */
export class FireService {
  private readonly balls = new Map<string, Fireball>();
  private readonly fires = new Map<string, Fire>();
  /** When each player may next be burned, so that overlapping fires do not add up. */
  private readonly burnAt = new WeakMap<Actor, number>();

  constructor(private readonly world: GameWorld, private readonly state: MatchState, private readonly combat: CombatService) {}

  launch(caster: Actor, aim: Vec3, o: { range: number; damage: number; fireRadius: number; fireMs: number }): void {
    const { range, ...rest } = o, at = caster.eye, id = randomUUID();
    const schema = Object.assign(new FireballSchema(), { x: at.x, y: at.y, z: at.z, dx: aim.x, dy: aim.y, dz: aim.z, firedAt: this.world.now() });
    this.balls.set(id, { schema, caster, at, left: range, ...rest });
    this.state.fireballs.set(id, schema);
  }

  tick(dtMs: number): void {
    for (const [id, ball] of this.balls) this.fly(id, ball, (KILNBACK_FIRE.speed * dtMs) / 1000);
    this.burn();
  }

  private fly(id: string, ball: Fireball, distance: number) {
    const { at, schema, caster } = ball, dir = { x: schema.dx, y: schema.dy, z: schema.dz }, step = Math.min(distance, ball.left);
    let reach = rayWorld(at, dir, step), barrierId: string | undefined, direct: Actor | undefined;
    for (const target of this.world.actors()) {
      if (target === caster || !target.alive) continue;
      const t = rayBody(at, dir, target.avatar, target.height);
      if (t !== null && t < reach) { reach = t; direct = target; }
    }
    for (const [key, barrier] of this.state.barriers.entries()) {
      const t = rayWall(at, dir, barrier);
      if (t !== null && t < reach) { reach = t; direct = undefined; barrierId = key; }
    }
    ball.left -= reach;
    const hit = reach < step;
    // Bursts a little short of a surface, so that the fire lands on the near side of a wall.
    const travel = hit ? Math.max(0, reach - 0.15) : reach;
    at.x += dir.x * travel;
    at.y = Math.max(0, at.y + dir.y * travel);
    at.z += dir.z * travel;
    if (!hit && ball.left > 1e-6) return;
    this.balls.delete(id);
    this.state.fireballs.delete(id);
    this.burst(ball, direct, barrierId);
  }

  private burst({ at, caster, damage, fireRadius, fireMs }: Fireball, direct?: Actor, barrierId?: string) {
    const hits = [...this.world.actors()].filter((t) => t !== caster && t.alive && (t === direct || this.reaches(at, t, KILNBACK_FIRE.splashRadius)));
    if (hits.length) caster.lastHitAt = this.world.now();
    if (barrierId) this.combat.damageBarrier(barrierId, damage);
    // Sent before the damage, so that a fatal blast is seen before the body falls.
    sendNearby(this.world, at, "combat:blast", { avatarId: caster.avatarId, position: { ...at }, radius: KILNBACK_FIRE.splashRadius, affected: hits.map((t) => t.avatarId) });
    for (const target of hits) this.combat.damage(target, damage);
    const id = randomUUID(), schema = Object.assign(new FireSchema(), { x: at.x, z: at.z, radius: fireRadius, endsAt: this.world.now() + fireMs });
    this.fires.set(id, { schema, caster });
    this.state.fires.set(id, schema);
  }

  /** True if nothing solid stands between a blast and the nearest part of a body. */
  private reaches(at: Vec3, target: Actor, radius: number): boolean {
    const { x, y, z } = target.position, near = { x, y: Math.max(y, Math.min(y + target.height, at.y)), z };
    if (Math.hypot(near.x - at.x, near.y - at.y, near.z - at.z) > radius) return false;
    return this.clear({ ...at, y: Math.max(0.3, at.y) }, { ...near, y: Math.max(0.3, near.y) });
  }

  private clear(from: Vec3, to: Vec3): boolean {
    const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }, length = Math.hypot(d.x, d.y, d.z);
    if (length < 1e-6) return true;
    const dir = { x: d.x / length, y: d.y / length, z: d.z / length };
    if (rayWorld(from, dir, length) < length - 1e-6) return false;
    return ![...this.state.barriers.values()].some((b) => (rayWall(from, dir, b) ?? Infinity) < length);
  }

  private burn() {
    const now = this.world.now();
    for (const [id, { schema }] of this.fires) if (now >= schema.endsAt) { this.fires.delete(id); this.state.fires.delete(id); }
    if (!this.fires.size) return;
    for (const actor of this.world.actors()) {
      // Jumping clears the flames.
      if (!actor.alive || actor.avatar.y > 0.3 || now < (this.burnAt.get(actor) ?? 0)) continue;
      const p = actor.position;
      const burning = [...this.fires.values()].some(({ schema: f, caster }) =>
        caster !== actor && Math.hypot(p.x - f.x, p.z - f.z) <= f.radius && this.clear({ x: f.x, y: 0.3, z: f.z }, { ...p, y: 0.3 }));
      if (!burning) continue;
      this.burnAt.set(actor, now + KILNBACK_FIRE.tickMs);
      sendNearby(this.world, p, "combat:burn", { avatarId: actor.avatarId });
      this.combat.damage(actor, KILNBACK_FIRE.damagePerTick * (actor.powerId === "KILNBACK" ? KILNBACK_PASSIVE.burnScale : 1));
    }
  }
}
