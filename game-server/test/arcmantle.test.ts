import assert from "node:assert/strict";
import { test } from "node:test";
import { ARCMANTLE_ARC as A, ARCMANTLE_DRONE as D, GHOSTFREAK } from "../src/systems/alien/AlienBalanceConfig";
import { BLASTER } from "../src/systems/combat/CombatConfig";
import { createWorld, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;
const EAST = { x: 1, y: 0, z: 0 };

test("Arc: lands at once, leaps on to one more enemy for half, and reaches nobody beyond that", () => {
  const w = createWorld(), a = w.add("a", 2, "FEEDBACK"), b = w.add("b", 12), c = w.add("c", 14), d = w.add("d", 15), far = w.add("far", 24);
  c.avatar.z = d.avatar.z = 22;
  w.combat.fire(a, EAST);
  assert.deepEqual([b, c, d, far].map((t) => 150 - total(t)), [A.damage, A.damage * A.leapScale, 0, 0]);
  const [arc] = w.sent.filter((m) => m.type === "combat:arc");
  assert.deepEqual(arc.payload.affected, [b.avatarId, c.avatarId]);
  assert.equal(arc.payload.points.length, 3);
  assert.equal(w.sent.filter((m) => m.type === "combat:shot").length, 0);
});

test("Arc: falls short beyond its range, forgives a near miss, and does not leap to the cloaked", () => {
  const w = createWorld(), a = w.add("a", 0.5, "FEEDBACK"), b = w.add("b", 0.5 + A.range + 1);
  w.combat.fire(a, EAST);
  assert.equal(total(b), 150);
  b.avatar.x = 10;
  b.avatar.z = 20.7; // 0.7 m to the side: a bullet would miss
  const ghost = w.add("ghost", 12, "GHOSTFREAK");
  ghost.avatar.z = 22;
  w.cast(ghost);
  w.run(GHOSTFREAK.windupMs + 100);
  w.combat.fire(a, EAST);
  assert.equal(total(b), 150 - A.damage);
  assert.equal(total(ghost), 150);
});

test("Arc: keeps its own pace and empties after twelve", () => {
  const w = createWorld(), a = w.add("a", 2, "FEEDBACK");
  let fired = 0;
  for (let t = 0; t < 1_040; t += TICK) { w.combat.fire(a, EAST); w.run(TICK); }
  fired = w.sent.filter((m) => m.type === "combat:arc" && m.to === "a").length;
  assert.ok(fired >= 4 && fired <= 5, `${fired}`);
  a.own.ammo = A.heat;
  w.run(A.intervalMs);
  w.combat.fire(a, EAST);
  assert.equal(a.own.ammo, 0);
  w.run(A.intervalMs);
  w.combat.fire(a, EAST);
  assert.ok(a.own.reloadEndsAt > 0);
});

test("Drone: goes up ahead of him, strikes the nearest enemy in turn, and burns out", () => {
  const w = createWorld(), a = w.add("a", 5, "FEEDBACK"), near = w.add("near", 11), far = w.add("far", 14);
  w.launchDrone(a);
  assert.equal(w.state.drones.size, 0);
  w.run(D.windupMs + TICK);
  const [drone] = w.state.drones.values();
  assert.ok(Math.abs(drone.x - 5 - D.ahead) < 1e-6);
  assert.equal(drone.y, D.hover);
  w.run(D.lifeMs + 100);
  assert.equal(w.state.drones.size, 0);
  const shots = (150 - total(near)) / D.damage;
  assert.ok(shots >= 10 && shots <= 11, `${shots}`);
  assert.equal(total(far), 150);
  assert.equal(total(a), 150);
  w.launchDrone(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
});

test("Drone: anyone but its owner can break it, it cannot see the cloaked, and it falls with him", () => {
  const w = createWorld(), a = w.add("a", 5, "FEEDBACK"), b = w.add("b", 12, "GHOSTFREAK");
  w.launchDrone(a);
  w.run(D.windupMs + TICK);
  const [drone] = w.state.drones.values(), at = (who: typeof a) => {
    const e = who.eye, d = { x: drone.x - e.x, y: drone.y - e.y, z: drone.z - e.z }, l = Math.hypot(d.x, d.y, d.z);
    return { x: d.x / l, y: d.y / l, z: d.z / l };
  };
  w.combat.fire(a, at(a));
  assert.equal(drone.health, D.health);
  w.cast(b);
  w.run(D.windupMs + 200);
  const before = total(b);
  w.run(D.intervalMs * 2);
  assert.equal(total(b), before, "cloaked");
  const c = w.add("c", 13);
  c.avatar.z = 24;
  for (let i = 0; i < Math.ceil(D.health / BLASTER.damage); i++) { w.combat.fire(c, at(c)); w.run(BLASTER.shotIntervalMs + TICK); }
  assert.equal(w.state.drones.size, 0, "shot down");
  a.own.droneReadyAt = 0;
  w.launchDrone(a);
  w.run(D.windupMs + TICK);
  assert.equal(w.state.drones.size, 1);
  w.combat.damage(a, 1_000);
  assert.equal(w.state.drones.size, 0);
});

test("Drone: can be struck by hand, and only Arcmantle has one", () => {
  const w = createWorld(), a = w.add("a", 5, "FEEDBACK"), q = w.add("q", 8.5, "TOLLGAR");
  w.launchDrone(q);
  assert.equal(w.lastCode(), "NO_CORE");
  w.launchDrone(a);
  w.run(D.windupMs + TICK);
  a.avatar.x = 1; // out of reach of the fist
  const [drone] = w.state.drones.values();
  q.avatar.x = drone.x + 2;
  q.avatar.z = drone.z;
  w.strike(q, { x: -1, y: 0, z: 0 });
  w.run(400);
  assert.equal(w.state.drones.size, 0);
});
