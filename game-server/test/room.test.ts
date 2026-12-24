import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client, type Room } from "@colyseus/sdk";
import type { MatchState } from "../src/state/MatchState";
import { MatchRoom } from "../src/rooms/MatchRoom";
import { createServer } from "../src/server";
import { FEEDBACK } from "../src/systems/alien/AlienBalanceConfig";

const PORT = 25_670;
const AIM = { x: 0, y: 0, z: 1 };
const server = createServer({ debugCommands: true });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until<T>(what: string, check: () => T, timeoutMs = 4_000): Promise<NonNullable<T>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = check();
    if (value) return value as NonNullable<T>;
    if (Date.now() > deadline) assert.fail(`timed out waiting for ${what}`);
    await wait(10);
  }
}

type AnyRoom = Room<any, MatchState>;
interface Peer { client: Client; room: AnyRoom; avatarId: string; log: { type: string; payload: any }[] }

function listen(room: AnyRoom) {
  const log: Peer["log"] = [];
  room.onMessage("*", (type: any, payload: any) => void log.push({ type, payload }));
  return log;
}
async function connect(join: (c: Client) => Promise<AnyRoom>): Promise<Peer> {
  const client = new Client(`ws://localhost:${PORT}`);
  const room = await join(client);
  const log = listen(room);
  const { avatarId } = await room.request<any, any>("self");
  return { client, room, avatarId, log };
}
async function match(size: number): Promise<Peer[]> {
  const host = await connect((c) => c.create("match", { name: "Host" }) as any);
  const rest = await Promise.all(Array.from({ length: size - 1 }, () => connect((c) => c.joinById(host.room.roomId) as any)));
  const peers = [host, ...rest];
  await until("everyone to see everyone", () => peers.every((p) => p.room.state.avatars?.size === size));
  return peers;
}
const coreOf = (viewer: Peer, owner: Peer) => viewer.room.state.players.get(owner.room.sessionId)?.core;
const place = (p: Peer, x: number, z: number) => p.room.send("debug:teleport", { x, z });
const cast = (p: Peer, requestId = "r1") => p.room.send("alien:ability:use", { requestId, aim: AIM });
const got = (p: Peer, type: string) => p.log.find((m) => m.type === type)?.payload;

before(() => server.listen(PORT));
after(() => server.gracefullyShutdown(false));

test("two real clients see the same cast, and P1: opponents never receive private core state", async () => {
  const [a, b] = await match(2);
  place(a, 0, 20);
  place(b, 4, 20);
  a.room.send("debug:grantCore", { powerId: "FEEDBACK" });
  await until("b to see the core", () => coreOf(b, a)?.powerId === "FEEDBACK");
  cast(a);
  const seen = await until("the effect", () => got(b, "alien:ability:effect"));
  assert.deepEqual(b.log.map((m) => m.type), ["alien:ability:windup", "alien:ability:activated", "alien:ability:effect"]);
  assert.deepEqual(seen.affected, [b.avatarId]);
  assert.deepEqual(await until("a's copy", () => got(a, "alien:ability:effect")), seen);
  await until("jam in state", () => b.room.state.avatars.get(b.avatarId)!.jammedUntil > 0);
  await until("owner cooldown", () => coreOf(a, a)!.cooldownEndsAt > Date.now());

  const leaked = coreOf(b, a)!;
  assert.equal(leaked.cooldownEndsAt, undefined);
  assert.equal(leaked.charges, undefined);
  assert.equal(leaked.evolutionEnergy, undefined);

  // A player joining afterwards gets a full snapshot, which must not leak either.
  const late = await connect((c) => c.joinById(a.room.roomId) as any);
  const lateCore = await until("late joiner's view", () => coreOf(late, a));
  assert.equal(lateCore.powerId, "FEEDBACK");
  assert.equal(lateCore.cooldownEndsAt, undefined);
});

test("C1: reconnecting keeps the core and the exact cooldown end time", async () => {
  const [a, b] = await match(2);
  a.room.send("debug:grantCore", { powerId: "FEEDBACK" });
  cast(a);
  const endsAt = await until("cooldown", () => coreOf(a, a)?.cooldownEndsAt);
  const token = a.room.reconnectionToken;
  a.room.reconnection.enabled = false;
  await a.room.leave(false);
  await wait(300);
  assert.ok(b.room.state.avatars.has(a.avatarId), "the body stays in the world");

  const back = await connect((c) => c.reconnect(token) as any);
  assert.equal(back.avatarId, a.avatarId);
  const core = await until("restored core", () => (coreOf(back, back)?.cooldownEndsAt ? coreOf(back, back) : undefined));
  assert.equal(core.powerId, "FEEDBACK");
  assert.equal(core.cooldownEndsAt, endsAt);
  cast(back, "after-reconnect");
  assert.equal((await until("rejection", () => got(back, "alien:rejected"))).code, "ON_COOLDOWN");

  // Private updates must still flow after the reconnect.
  back.room.send("debug:resetCooldown");
  await until("cooldown reset", () => coreOf(back, back)!.cooldownEndsAt === 0);
});

test("A2: being killed mid-windup cancels the pulse for everyone", async () => {
  const [a, b] = await match(2);
  place(a, 0, 20);
  place(b, 3, 20);
  a.room.send("debug:grantCore", { powerId: "FEEDBACK" });
  cast(a);
  await until("windup", () => got(b, "alien:ability:windup"));
  a.room.send("debug:kill");
  await until("cancel", () => got(b, "alien:ability:cancelled"));
  await wait(FEEDBACK.windupMs + 200);
  assert.equal(got(b, "alien:ability:effect"), undefined);
  assert.equal(b.room.state.avatars.get(b.avatarId)!.jammedUntil, 0);
});

test("a full match of 16 all receive one pulse; a 17th cannot join", async () => {
  const peers = await match(16);
  const [a, ...others] = peers;
  await assert.rejects(new Client(`ws://localhost:${PORT}`).joinById(a.room.roomId));
  others.forEach((p, i) => place(p, 1 + (i % 5), 18 + Math.floor(i / 5) * 2));
  place(a, 0, 20);
  a.room.send("debug:grantCore", { powerId: "FEEDBACK" });
  await wait(200);
  cast(a);
  await until("all to get the effect", () => peers.every((p) => got(p, "alien:ability:effect")));
  assert.deepEqual([...got(a, "alien:ability:effect").affected].sort(), others.map((p) => p.avatarId).sort());
});

test("a player who never returns is removed once the reconnect window closes", async (t) => {
  t.after(() => void (MatchRoom.reconnectSeconds = 60));
  MatchRoom.reconnectSeconds = 0.5;
  const [a, b] = await match(2);
  a.room.reconnection.enabled = false;
  await a.room.leave(false);
  await until("removal", () => b.room.state.avatars.size === 1 && b.room.state.players.size === 1);
});

test("movement is server-controlled and message floods are capped", async () => {
  const [a] = await match(1);
  place(a, 0, 20);
  await until("teleport", () => a.room.state.avatars.get(a.avatarId)!.z === 20);
  a.room.send("input", { mx: 1000, mz: 0, sprint: false, yaw: 0, x: 29, speed: 99 });
  await wait(500);
  a.room.send("input", { mx: 0, mz: 0, sprint: false, yaw: 0 });
  await wait(100);
  const { x } = a.room.state.avatars.get(a.avatarId)!;
  assert.ok(x > 1 && x < 4.5, `walked ${x} m in about half a second`);
  for (let i = 0; i < 40; i++) cast(a, `flood-${i}`);
  await wait(300);
  const replies = a.log.filter((m) => m.type === "alien:rejected").length;
  assert.ok(replies >= 10 && replies <= 20, `${replies} replies`);
});
