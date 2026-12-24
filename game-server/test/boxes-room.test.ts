import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client, type Room } from "@colyseus/sdk";
import type { MatchState } from "../src/state/MatchState";
import { MatchRoom } from "../src/rooms/MatchRoom";
import { createServer } from "../src/server";

const PORT = 25_672;
const server = createServer({ debugCommands: true });
const logged: any[] = [];
before(() => { MatchRoom.logRoll = (e) => void logged.push(e); return server.listen(PORT); });
after(() => server.gracefullyShutdown(false));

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
async function connect(join: (c: Client) => Promise<any>) {
  const room: Room<any, MatchState> = await join(new Client(`ws://localhost:${PORT}`));
  const log: { type: string; payload: any }[] = [];
  room.onMessage("*", (type: any, payload: any) => void log.push({ type, payload }));
  const { avatarId } = await room.request<any, any>("self");
  await until("own avatar", () => room.state.avatars?.get(avatarId));
  return {
    room, log, avatarId,
    me: () => room.state.avatars.get(avatarId)!,
    player: () => room.state.players.get(room.sessionId)!,
    got: (type: string) => log.find((m) => m.type === type)?.payload,
    input: (extra: object = {}) => room.send("input", { mx: 0, mz: 0, yaw: 0, sprint: false, ...extra }),
  };
}
type Peer = Awaited<ReturnType<typeof connect>>;
const pair = async () => {
  const a = await connect((c) => c.create("match"));
  return [a, await connect((c) => c.joinById(a.room.roomId))] as const;
};
async function goToBox(p: Peer) {
  const [boxId, box] = [...p.room.state.boxes.entries()].find(([, b]) => b.kind === "DORMANT")!;
  p.room.send("debug:teleport", { x: box.x, z: box.z });
  await until("arrival", () => Math.hypot(p.me().x - box.x, p.me().z - box.z) < 0.5);
  return boxId;
}

test("a real client opens a box; others see it, but not the private state", async () => {
  const [a, b] = await pair();
  await until("boxes", () => b.room.state.boxes.size === 10);
  const boxId = await goToBox(a);
  a.room.send("alien:box:open", { requestId: "1", boxId });
  await until("b sees the opening", () => b.room.state.avatars.get(a.avatarId)!.channelEndsAt > 0);
  const awakened = await until("reveal", () => a.got("alien:core:awakened"));
  assert.equal(awakened.boxId, boxId);
  await until("state", () => a.player().core?.evolutionEnergy === 20 && !b.room.state.boxes.has(boxId));
  assert.equal(a.player().core!.powerId, awakened.powerId);
  const entry = logged.find((e) => e.boxId === boxId);
  assert.deepEqual([entry.matchId, entry.playerId, entry.powerId], [a.room.roomId, a.room.sessionId, awakened.powerId]);

  const seen = b.room.state.players.get(a.room.sessionId)!;
  assert.equal(seen.core!.evolutionEnergy, undefined);
  for (const field of ["health", "shield", "ammo", "personalBoxId", "personalBoxX"] as const) {
    assert.equal(seen.own[field], undefined, field);
    assert.notEqual(a.player().own[field], undefined, field);
  }
});

test("B4 over the network: a personal core is sent to its owner only", async () => {
  const [a, b] = await pair();
  a.room.send("debug:skipTime", { ms: 120_000 });
  const id = await until("a's core", () => a.player().own.personalBoxId);
  await until("b's core", () => b.player().own.personalBoxId);
  assert.notEqual(b.player().own.personalBoxId, id);
  assert.equal(b.room.state.players.get(a.room.sessionId)!.own.personalBoxId, undefined);
});

test("B5: leaving mid-reveal and returning gives the same core", async () => {
  const [a] = await pair();
  a.room.send("alien:box:open", { requestId: "1", boxId: await goToBox(a) });
  const { powerId } = await until("reveal", () => a.got("alien:core:awakened"));
  const token = a.room.reconnectionToken;
  a.room.reconnection.enabled = false;
  await a.room.leave(false);
  await wait(200);
  const back = await connect((c) => c.reconnect(token));
  const core = await until("core", () => (back.player().core?.evolutionEnergy ? back.player().core : undefined));
  assert.equal(core.powerId, powerId);
  assert.equal(back.player().own.health, 100);
});

test("B6 over the network: firing, being shot and disconnecting each cancel the opening", async () => {
  const [a, b] = await pair();
  const boxId = await goToBox(a);
  const start = async (requestId: string) => {
    a.room.send("alien:box:open", { requestId, boxId });
    await until("channel", () => b.room.state.avatars.get(a.avatarId)!.channelEndsAt > 0);
  };
  const cancelled = async (why: string) => {
    await until(why, () => b.room.state.avatars.get(a.avatarId)!.channelEndsAt === 0);
    assert.ok(b.room.state.boxes.has(boxId), why);
  };
  await start("1");
  a.input({ fire: true, aim: { x: 0, y: 1, z: 0 } });
  await cancelled("firing");
  a.input();
  await wait(100);

  b.room.send("debug:teleport", { x: a.me().x + 1, z: a.me().z });
  await until("b nearby", () => Math.hypot(b.me().x - a.me().x, b.me().z - a.me().z) < 2.5);
  await start("2");
  const dx = a.me().x - b.me().x, dz = a.me().z - b.me().z;
  b.input({ fire: true, aim: { x: dx, y: 0, z: dz } });
  await cancelled("being shot");
  b.input();
  await until("damage", () => a.player().own.shield < 50);
  await wait(100);

  await start("3");
  a.room.reconnection.enabled = false;
  await a.room.leave(false);
  await cancelled("disconnecting");
});
