import { rayBody, rayWall, rayWorld, type Vec3 } from "@last16/shared";
import type { MatchState } from "../../state/MatchState";
import { DRONE_SIZE } from "../alien/AlienBalanceConfig";
import type { Actor } from "../alien/Actor";
import type { GameWorld } from "../alien/AbilityHandler";

/** `barrierId` may also name a drone: whatever is not a body but can be broken. */
export interface Flight { reach: number; victim?: Actor; barrierId?: string }

/** What something thrown by `thrower` meets first within `max` metres. `reach` equals `max` if it meets nothing. `pad` widens bodies and drones, to forgive a near miss. */
export function trace(world: GameWorld, state: MatchState, thrower: Actor, from: Vec3, dir: Vec3, max: number, pad = 0): Flight {
  const hit: Flight = { reach: rayWorld(from, dir, max) };
  for (const target of world.actors()) {
    if (target === thrower || !target.alive) continue;
    const t = rayBody(from, dir, target.avatar, target.height, target.size.radius + pad);
    if (t !== null && t < hit.reach) { hit.reach = t; hit.victim = target; }
  }
  for (const [id, barrier] of state.barriers.entries()) {
    const t = rayWall(from, dir, barrier);
    if (t !== null && t < hit.reach) { hit.reach = t; hit.victim = undefined; hit.barrierId = id; }
  }
  for (const [id, d] of state.drones.entries()) {
    if (d.owner === thrower.avatarId) continue;
    const t = rayBody(from, dir, { x: d.x, y: d.y - DRONE_SIZE.height / 2, z: d.z }, DRONE_SIZE.height, DRONE_SIZE.radius + pad);
    if (t !== null && t < hit.reach) { hit.reach = t; hit.victim = undefined; hit.barrierId = id; }
  }
  return hit;
}
