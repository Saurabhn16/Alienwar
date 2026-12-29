import type { AlienLevel, RejectCode, ServerMessages, ServerMessageType, Vec3, Wall } from "@last16/shared";
import type { Actor } from "./Actor";
import { GLOBAL } from "./AlienBalanceConfig";
import type { AlienCounterplayService } from "./AlienCounterplayService";

/** What the game systems need from the match. The room implements it; tests use a fake. */
export interface GameWorld {
  now(): number;
  actors(): Iterable<Actor>;
  hasLineOfSight(a: Vec3, b: Vec3): boolean;
  sendTo<T extends ServerMessageType>(actor: Actor, type: T, payload: ServerMessages[T]): void;
  addBarrier(wall: Wall & { health: number; endsAt: number }): void;
  /** Destroys every barrier standing within `radius` metres. */
  breakBarriers(centre: Vec3, radius: number): void;
  throwFire(caster: Actor, aim: Vec3, fire: { range: number; damage: number; fireRadius: number; fireMs: number }): void;
}

export function sendNearby<T extends ServerMessageType>(
  world: GameWorld, from: Vec3, type: T, payload: ServerMessages[T], except?: Actor,
) {
  for (const actor of world.actors()) {
    const p = actor.position;
    if (actor !== except && Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) <= GLOBAL.nearbyRadius) {
      world.sendTo(actor, type, payload);
    }
  }
}

export interface CastContext {
  castId: string;
  caster: Actor;
  /** Fixed when the windup starts, so levelling up mid-cast changes nothing. */
  level: AlienLevel;
  /** Unit vector. */
  aim: Vec3;
  targetPoint?: Vec3;
  world: GameWorld;
  counterplay: AlienCounterplayService;
}

export type Interruption = "FIRED" | "DAMAGED" | "SPRINTED" | "CROUCHED";

export interface AbilityHandler {
  /** Size of the danger zone to draw on the ground; 0 for abilities that threaten nobody. */
  telegraphRadius(level: AlienLevel): number;
  /** Runs when the cast is requested and again when the windup ends. */
  validate(ctx: CastContext): RejectCode | null;
  onActivate(ctx: CastContext): void;
  /** For abilities that stay active. `onEnd` always runs exactly once, whatever ends them. */
  durationMs?(level: AlienLevel): number;
  /** Walking speed while winding up; 1 if not given. */
  windupMoveScale?: number;
  endsOn?: readonly Interruption[];
  onEnd?(ctx: CastContext): void;
}
