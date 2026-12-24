import type { RejectCode, ServerMessages, ServerMessageType } from "@last16/shared";
import type { Actor } from "./Actor";
import type { GameWorld } from "./AbilityHandler";

const REMEMBERED = 32;
const MAX_ID_LENGTH = 64;

export type Reply = { [T in ServerMessageType]: { type: T; payload: ServerMessages[T] } }[ServerMessageType];

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function parseRequestId(raw: Record<string, unknown>): string | null {
  const { requestId } = raw;
  return typeof requestId === "string" && requestId && requestId.length <= MAX_ID_LENGTH ? requestId : null;
}

/** Makes requests safe to send twice: a repeated id gets the first answer again and does nothing else. */
export class RequestMemory {
  private readonly seen = new Map<Actor, Map<string, Reply | null>>();

  constructor(private readonly world: GameWorld) {}

  /** `run` returns a rejection code, a reply it has already sent, or null for silent success. */
  once(actor: Actor, requestId: string, run: () => RejectCode | Reply | null): void {
    let seen = this.seen.get(actor);
    if (!seen) this.seen.set(actor, (seen = new Map()));
    const earlier = seen.get(requestId);
    if (earlier !== undefined) {
      if (earlier) this.world.sendTo(actor, earlier.type, earlier.payload);
      return;
    }
    let result = run();
    if (typeof result === "string") {
      result = { type: "alien:rejected", payload: { requestId, code: result } };
      this.world.sendTo(actor, result.type, result.payload);
    }
    seen.set(requestId, result);
    if (seen.size > REMEMBERED) seen.delete(seen.keys().next().value!);
  }

  rejectMalformed(actor: Actor, raw: unknown): void {
    const id = isObject(raw) && typeof raw.requestId === "string" ? raw.requestId.slice(0, MAX_ID_LENGTH) : "";
    this.world.sendTo(actor, "alien:rejected", { requestId: id, code: "BAD_REQUEST" });
  }

  forget(actor: Actor): void { this.seen.delete(actor); }
}
