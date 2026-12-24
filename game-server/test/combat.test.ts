import assert from "node:assert/strict";
import { test } from "node:test";
import { BLASTER } from "../src/systems/combat/CombatConfig";
import { createWorld, TICK } from "./world";

const EAST = { x: 1, y: 0, z: 0 };

test("shots use shield first, then health, and eliminate at zero", () => {
  const w = createWorld(), a = w.add("a", 0), b = w.add("b", 10);
  let shots = 0;
  while (b.alive && shots < 50) { w.pass(200); w.combat.fire(a, EAST); shots++; }
  assert.equal(shots, Math.ceil(150 / BLASTER.damage));
  assert.deepEqual([b.own.shield, b.own.health, b.player.alive, b.avatar.alive], [0, 0, false, false]);
  const ammo = b.own.ammo;
  w.combat.fire(b, EAST);
  assert.equal(b.own.ammo, ammo, "the dead cannot shoot");
});

test("holding the trigger fires at the configured rate, then reloads by itself", () => {
  const w = createWorld(), a = w.add("a", 0);
  let ticks = 0;
  while (a.own.ammo > 0) { w.run(TICK); w.combat.fire(a, EAST); ticks++; }
  const seconds = (ticks * TICK) / 1000, expected = ((BLASTER.magazine - 1) * BLASTER.shotIntervalMs) / 1000;
  assert.ok(Math.abs(seconds - expected) < 0.1, `${seconds} s vs ${expected} s`);
  w.run(200);
  w.combat.fire(a, EAST);
  assert.equal(a.own.reloadEndsAt - w.now(), BLASTER.reloadMs);
  w.run(BLASTER.reloadMs + TICK);
  assert.deepEqual([a.own.ammo, a.own.reloadEndsAt], [BLASTER.magazine, 0]);
});

test("only the nearest body is hit; walls and crouching behind low cover protect", () => {
  const w = createWorld(), a = w.add("a", 0), near = w.add("near", 5), far = w.add("far", 9);
  w.combat.fire(a, EAST);
  assert.deepEqual([near.own.shield, far.own.shield], [50 - BLASTER.damage, 50]);

  const north = { x: 0, y: 0, z: -1 };
  Object.assign(a.avatar, { x: 0, z: -7 });
  Object.assign(near.avatar, { x: 0, z: -13 });
  w.pass(200);
  w.combat.fire(a, north);
  assert.equal(near.own.shield, 50 - BLASTER.damage, "tall wall");

  // Low cover at x 4, z 14, aiming at the middle of a crouched body behind it.
  Object.assign(a.avatar, { x: 4, z: 20 });
  Object.assign(far.avatar, { x: 4, z: 13, crouching: true });
  const down = { x: 0, y: -0.85 / 7.05, z: -7 / 7.05 };
  w.pass(200);
  w.combat.fire(a, down);
  assert.equal(far.own.shield, 50, "low cover");
  Object.assign(far.avatar, { crouching: false });
  w.pass(200);
  w.combat.fire(a, north);
  assert.equal(far.own.shield, 50 - BLASTER.damage, "standing up exposes them");
});

test("no shooting during a core reveal", () => {
  const w = createWorld(), a = w.add("a", 0);
  a.avatar.revealEndsAt = w.now() + 100;
  w.combat.fire(a, EAST);
  assert.equal(a.own.ammo, BLASTER.magazine);
});
