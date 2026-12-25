import assert from "node:assert/strict";
import { test } from "node:test";
import { OBSTACLES, rayBody } from "@last16/shared";
import { SPAWN_POINTS } from "../src/rooms/MatchRoom";
import { createWorld, IDLE, TICK } from "./world";

test("a jump rises, lands and cannot be repeated in the air", () => {
  const w = createWorld(), a = w.add("a", 5), hold = new Map([[a, { ...IDLE, jump: true }]]);
  let peak = 0, airborne = 0;
  w.run(TICK, hold);
  for (; a.avatar.y > 0 && airborne < 60; airborne++) {
    peak = Math.max(peak, a.avatar.y);
    w.run(TICK, hold);
  }
  assert.ok(peak > 0.8 && peak < 1, `peak ${peak}`);
  assert.ok(Math.abs(airborne * TICK - 714) < 80, `airborne ${airborne * TICK} ms`);
  assert.equal(a.avatar.y, 0);
});

test("no jumping while crouched or transforming", () => {
  const w = createWorld(), a = w.add("a", 5), b = w.add("b", 9);
  b.avatar.revealEndsAt = w.now() + 5_000;
  w.run(200, new Map([[a, { ...IDLE, jump: true, crouch: true }], [b, { ...IDLE, jump: true }]]));
  assert.equal(a.avatar.y, 0);
  assert.equal(b.avatar.y, 0);
});

test("shots follow a jumping body", () => {
  const from = { x: 0, y: 0.3, z: 0 }, dir = { x: 1, y: 0, z: 0 };
  assert.notEqual(rayBody(from, dir, { x: 5, y: 0, z: 0 }, 1.9), null);
  assert.equal(rayBody(from, dir, { x: 5, y: 0.8, z: 0 }, 1.9), null);
});

test("no obstacle overlaps another or blocks a spawn point", () => {
  OBSTACLES.forEach((a, i) => OBSTACLES.slice(i + 1).forEach((b) =>
    assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2, `${a.x},${a.z} overlaps ${b.x},${b.z}`)));
  for (const p of SPAWN_POINTS) for (const o of OBSTACLES)
    assert.ok(Math.abs(p.x - o.x) > o.w / 2 || Math.abs(p.z - o.z) > o.d / 2);
});
