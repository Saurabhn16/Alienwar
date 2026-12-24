import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client } from "@colyseus/sdk";
import { createServer } from "../src/server";

const PORT = 25_671;
const server = createServer({ debugCommands: false });
before(() => server.listen(PORT));
after(() => server.gracefullyShutdown(false));

test("debug commands do nothing on a normal server", async () => {
  const room: any = await new Client(`ws://localhost:${PORT}`).create("match", { debugCommands: true });
  assert.equal((await room.request("self")).debug, false);
  room.reconnection.enabled = false;
  room.send("debug:grantCore", { powerId: "FEEDBACK" });
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(room.state.players.get(room.sessionId)?.core, undefined);
});
