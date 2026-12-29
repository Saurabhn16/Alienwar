import assert from "node:assert/strict";
import { test } from "node:test";
import { bodySize, rayBody } from "@last16/shared";
import { DIAMONDHEAD, TOLLGAR, TOLLGAR_BOULDER as B, TOLLGAR_PASSIVE } from "../src/systems/alien/AlienBalanceConfig";
import { BLASTER } from "../src/systems/combat/CombatConfig";
import { createWorld } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;

test("Quadron: cannot fire the carbine, and can again once the alien is gone", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 9);
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  assert.equal(total(b), 150);
  assert.equal(a.own.ammo, BLASTER.magazine);
  a.unbond();
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  assert.equal(a.own.ammo, BLASTER.magazine - 1);
});

test("Quadron: takes less damage, but is a bigger target than a human", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 9);
  for (const t of [a, b]) w.combat.damage(t, 40);
  assert.equal(total(a), 150 - 40 * TOLLGAR_PASSIVE.damageScale);
  assert.equal(total(b), 110);
  const big = bodySize("TOLLGAR", false), human = bodySize("", false), at = { x: 0, y: 0, z: 0 }, along = { x: 1, y: 0, z: 0 };
  const hits = (size: typeof big, y: number, z: number) => rayBody({ x: -5, y, z }, along, at, size.height, size.radius) !== null;
  assert.ok(hits(big, 2.05, 0) && !hits(human, 2.05, 0), "over a human's head");
  assert.ok(hits(big, 1, 0.55) && !hits(human, 1, 0.55), "past a human's shoulder");
  assert.equal(a.height, big.height);
});

test("Boulder: flies after the windup, hits once, and knocks its victim back", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), b = w.add("b", 15);
  w.hurl(a);
  assert.equal(w.sent.filter((m) => m.type === "combat:heave" && m.to === "b").length, 1);
  w.run(B.windupMs - 50);
  assert.equal(w.state.boulders.size, 0);
  w.run(100);
  assert.equal(w.state.boulders.size, 1);
  w.run(1_000);
  assert.equal(w.state.boulders.size, 0);
  assert.equal(total(b), 150 - B.damage);
  assert.ok(Math.abs(b.avatar.x - (15 + B.push)) < 0.2, `pushed to ${b.avatar.x}`);
  assert.equal(w.sent.find((m) => m.type === "combat:boulder" && m.to === "b")!.payload.victimId, "avatar-b");
});

test("Boulder: barriers stop it and take heavy damage, and it breaks at the end of its range", () => {
  const w = createWorld(), d = w.add("d", 14, "DIAMONDHEAD"), t = w.add("t", 5, "TOLLGAR");
  w.cast(d, { x: -1, y: 0, z: 0 });
  w.run(DIAMONDHEAD.windupMs + 50);
  const [wall] = [...w.state.barriers.values()], before = wall.health;
  w.hurl(t);
  w.run(B.windupMs + 1_500);
  assert.equal(total(d), 150);
  assert.ok(w.state.barriers.size === 0 || [...w.state.barriers.values()][0].health === before - B.barrierDamage);
  const v = createWorld(), q = v.add("q", 5, "TOLLGAR"), far = v.add("far", 5 + B.range + 2);
  v.hurl(q);
  v.run(B.windupMs + (B.range / B.speed) * 1_000 + 200);
  assert.equal(v.state.boulders.size, 0);
  assert.equal(total(far), 150);
});

test("Boulder: own cooldown, never together with fists or slam, and only for a living Quadron", () => {
  const w = createWorld(), a = w.add("a", 5, "TOLLGAR"), other = w.add("o", 20, "XLR8");
  w.hurl(other);
  assert.equal(w.lastCode(), "NO_CORE");
  w.hurl(a);
  w.strike(a);
  assert.equal(w.lastCode(), "BUSY");
  w.cast(a);
  assert.equal(w.lastCode(), "BUSY");
  w.run(B.windupMs + 50);
  w.hurl(a);
  assert.equal(w.lastCode(), "ON_COOLDOWN");
  w.run(B.cooldownMs);
  w.cast(a);
  w.hurl(a);
  assert.equal(w.lastCode(), "BUSY", "no boulder mid-slam");
  w.run(TOLLGAR.windupMs + 100);
  w.hurl(a);
  w.combat.damage(a, 1_000);
  w.run(B.windupMs + 200);
  assert.equal(w.state.boulders.size, 0, "dying drops it");
});
