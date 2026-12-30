import assert from "node:assert/strict";
import { test } from "node:test";
import { INFERNIX_BOLT as B, INFERNIX_ERUPTION as E, KILNBACK, TOLLGAR_PASSIVE } from "../src/systems/alien/AlienBalanceConfig";
import { BLASTER } from "../src/systems/combat/CombatConfig";
import { createWorld } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;
const ahead = { x: 1, y: 0, z: 0 };

test("Bolts: fly instead of hitting at once, at their own rate, and use up heat", () => {
  const w = createWorld(), a = w.add("a", 5, "KILNBACK"), b = w.add("b", 19);
  w.combat.fire(a, ahead);
  assert.equal(total(b), 150, "still in the air");
  assert.equal(w.state.embers.size, 1);
  assert.equal(w.sent.filter((m) => m.type === "combat:shot").length, 0);
  w.combat.fire(a, ahead);
  assert.equal(w.state.embers.size, 1, "too soon for another");
  w.run(B.intervalMs);
  w.combat.fire(a, ahead);
  assert.equal(a.own.ammo, BLASTER.magazine - 2 * B.heat);
  w.run(1_000);
  assert.equal(w.state.embers.size, 0);
  assert.equal(total(b), 150 - 2 * B.damage);
});

test("Bolts: stop at their range, and none can be thrown during a windup", () => {
  const w = createWorld(), a = w.add("a", 0, "KILNBACK");
  w.combat.fire(a, { x: 0, y: 1, z: 0 });
  w.run((B.range / B.speed) * 1_000 + 100);
  assert.equal(w.state.embers.size, 0);
  w.erupt(a);
  w.combat.fire(a, ahead);
  assert.equal(w.state.embers.size, 0);
});

test("Eruption: warns, then burns everyone close by but not himself, and leaves the ground alight", () => {
  const w = createWorld(), a = w.add("a", 10, "KILNBACK"), near = w.add("near", 10 + E.radius - 0.6), brute = w.add("q", 10 - E.radius + 0.6, "TOLLGAR"), far = w.add("far", 10 + E.radius + 1.2);
  w.erupt(a);
  assert.equal(w.sent.find((m) => m.type === "alien:ability:windup" && m.to === "far")!.payload.radius, E.radius);
  w.run(E.windupMs - 50);
  assert.equal(total(near), 150);
  w.run(100);
  assert.deepEqual([near, brute, far, a].map(total), [150 - E.damage, 150 - E.damage * TOLLGAR_PASSIVE.damageScale, 150, 150]);
  assert.equal(w.state.fires.size, 1);
  w.run(E.fireMs + 100);
  assert.equal(w.state.fires.size, 0);
  assert.equal(total(a), 150, "his own fire never hurts him");
});

test("Eruption: own cooldown, never overlaps the fireball, only for a living Infernix, and dying calls it off", () => {
  const w = createWorld(), a = w.add("a", 5, "KILNBACK"), other = w.add("o", 25, "XLR8");
  w.erupt(other);
  assert.equal(w.lastCode(), "NO_CORE");
  w.erupt(a);
  w.cast(a);
  assert.equal(w.lastCode(), "BUSY");
  w.run(E.windupMs + 50);
  w.erupt(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
  w.cast(a);
  w.run(E.cooldownMs - 200 > KILNBACK.windupMs ? E.cooldownMs : KILNBACK.windupMs);
  w.erupt(a);
  w.combat.damage(a, 1_000);
  assert.equal(w.sent.filter((m) => m.type === "alien:ability:cancelled" && m.to === "o").length, 1);
  const fires = w.state.fires.size;
  w.run(E.windupMs + 100);
  assert.ok(w.state.fires.size <= fires);
});
