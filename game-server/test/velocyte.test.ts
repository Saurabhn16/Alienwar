import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAVITY } from "@last16/shared";
import { VELOCYTE_BLADE as B, VELOCYTE_CLAWS as C, VELOCYTE_PASSIVE, VELOCYTE_WALL as W, XLR8, XLR8_DASH } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, IDLE, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;

test("Velocyte: runs faster than a human, and has claws instead of the gun", () => {
  const w = createWorld(), a = w.add("a", 3, "XLR8"), b = w.add("b", 3), run = { ...IDLE, mx: 1, sprint: true };
  b.avatar.z = 24;
  w.run(1_000, new Map([[a, run], [b, run]]));
  assert.ok(Math.abs((a.avatar.x - 3) / (b.avatar.x - 3) - VELOCYTE_PASSIVE.speedScale) < 1e-6);
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  assert.equal(w.sent.filter((m) => m.type === "combat:shot").length, 0);
  const v = createWorld(), c = v.add("c", 5, "XLR8"), d = v.add("d", 6.8);
  for (let i = 0; i < 3; i++) { v.strike(c); v.run(C.cooldownMs + TICK); }
  assert.equal(total(d), 150 - 3 * C.damage, "three swipes in about a second");
});

test("Velocyte: the dash cuts everyone he passes once, and nobody out of its way", () => {
  const w = createWorld(), a = w.add("a", 4, "XLR8"), first = w.add("f", 6), second = w.add("s", 8), aside = w.add("x", 7);
  aside.avatar.z = 20 + XLR8_DASH.cutReach + 0.6;
  w.cast(a);
  w.run(XLR8.windupMs + XLR8_DASH.durationMs + 100);
  assert.deepEqual([first, second, aside].map(total), [150 - XLR8_DASH.cutDamage, 150 - XLR8_DASH.cutDamage, 150]);
});

test("Velocyte: the blade of air reaches one body and has a cooldown", () => {
  const w = createWorld(), a = w.add("a", 2, "XLR8"), b = w.add("b", 14), c = w.add("c", 16);
  w.throwShards(a);
  w.run(B.windupMs + 900);
  assert.deepEqual([b, c].map(total), [150 - B.damage, 150]);
  w.throwShards(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
});

/** The house at 12, 4 is six metres square and six high; its west side is x = 9. */
function besideHouse(power?: "XLR8") {
  const w = createWorld(), a = w.add("a", 8.6, power);
  a.avatar.z = 6.8;
  return { w, a, north: new Map([[a, { ...IDLE, mz: -1, jump: true }]]) };
}

test("Wall run: climbs and stays up while jump is held, then falls once time or wall runs out", () => {
  const { w, a, north } = besideHouse("XLR8");
  w.run(400, north);
  assert.ok(a.avatar.y > 1.7, `height ${a.avatar.y}`);
  assert.deepEqual([a.avatar.wallX, a.avatar.wallZ], [-1, 0]);
  assert.ok(6.8 - a.avatar.z > 3.5, "much faster than running");
  assert.ok(Math.abs(a.avatar.x - 8.6) < 0.05, "stays against the wall");
  w.run(1_500, north);
  assert.equal(a.avatar.wallX, 0, "past the corner");
  assert.ok(a.avatar.y < 1, "down again, though still hopping because jump is held");
  // Straight up the wall there is no end to it, so time decides.
  const still = besideHouse("XLR8"), up = new Map([[still.a, { ...IDLE, mx: 1, jump: true }]]);
  still.a.avatar.z = 4;
  still.w.run(W.maxMs - 100, up);
  assert.ok(Math.abs(still.a.avatar.y - W.top) < 1e-6);
  still.w.run(200, up);
  assert.equal(still.a.avatar.wallX, 0);
  assert.ok(still.a.avatar.y < W.top);
});

test("Wall run: letting go springs him off, only he can do it, and low cover will not do", () => {
  const { w, a, north } = besideHouse("XLR8");
  w.run(300, north);
  const from = a.avatar.y;
  w.run(TICK * 3, new Map([[a, { ...IDLE, mz: -1 }]]));
  assert.ok(a.avatar.y > from, "a last leap");
  w.run((2 * W.leap) / GRAVITY * 1_000 + 900);
  assert.equal(a.avatar.y, 0);
  const human = besideHouse();
  let peak = 0;
  for (let i = 0; i < 20; i++) { human.w.run(TICK, human.north); peak = Math.max(peak, human.a.avatar.y); }
  assert.ok(peak < 1, "an ordinary jump");
  const low = createWorld(), c = low.add("c", 4, "XLR8");
  c.avatar.z = 14.95; // beside the one-metre block at 4, 14
  low.run(300, new Map([[c, { ...IDLE, mx: 1, jump: true }]]));
  assert.equal(c.avatar.wallZ, 0);
});
