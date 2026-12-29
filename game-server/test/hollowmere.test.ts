import assert from "node:assert/strict";
import { test } from "node:test";
import { OBSTACLES, PLAYER_RADIUS, throughWall } from "@last16/shared";
import { GHOSTFREAK, HOLLOWMERE_FLOAT, HOLLOWMERE_GRASP as G, HOLLOWMERE_PHASE as P } from "../src/systems/alien/AlienBalanceConfig";
import { createWorld, IDLE, TICK } from "./world";

const total = (a: { own: { health: number; shield: number } }) => a.own.health + a.own.shield;
const inside = (p: { x: number; z: number }) => OBSTACLES.some((o) => Math.abs(p.x - o.x) < o.w / 2 + PLAYER_RADIUS - 0.01 && Math.abs(p.z - o.z) < o.d / 2 + PLAYER_RADIUS - 0.01);

test("Hollowmere: a grasp instead of the gun, and half of what it takes comes back as health", () => {
  const w = createWorld(), a = w.add("a", 5, "GHOSTFREAK"), b = w.add("b", 7.7);
  w.combat.fire(a, { x: 1, y: 0, z: 0 });
  assert.equal(w.sent.filter((m) => m.type === "combat:shot").length, 0);
  a.own.health = 40;
  w.strike(a);
  w.run(G.windupMs + TICK);
  assert.equal(total(b), 150 - G.damage);
  assert.equal(a.own.health, 40 + G.damage * G.drain);
  a.own.health = 98;
  w.run(G.cooldownMs);
  w.strike(a);
  w.run(G.windupMs + TICK);
  assert.equal(a.own.health, 100, "never above full");
});

test("Hollowmere: striking out of the cloak hits harder, once, and ends it", () => {
  const w = createWorld(), a = w.add("a", 5, "GHOSTFREAK"), b = w.add("b", 7);
  w.cast(a);
  w.run(GHOSTFREAK.windupMs + 100);
  assert.ok(a.avatar.opacity < 100);
  w.strike(a);
  assert.equal(a.avatar.opacity, 100, "seen before it lands");
  w.run(G.windupMs + TICK);
  assert.equal(total(b), 150 - G.damage * G.ambushScale);
  w.run(G.cooldownMs);
  w.strike(a);
  w.run(G.windupMs + TICK);
  assert.equal(total(b), 150 - G.damage * G.ambushScale - G.damage);
});

test("Hollowmere: sinks slowly while jump is held, and nobody else does", () => {
  const air = (power?: "GHOSTFREAK") => {
    const w = createWorld(), a = w.add("a", 5, power), held = new Map([[a, { ...IDLE, jump: true }]]);
    let ticks = 0;
    do { w.run(TICK, held); ticks++; } while (a.avatar.y > 0 && ticks < 200);
    return (ticks * TICK) / 1000;
  };
  assert.ok(air("GHOSTFREAK") > air() + 0.35);
  assert.ok(air("GHOSTFREAK") < 1 / HOLLOWMERE_FLOAT.fallSpeed + 1);
});

/** The house at 12, 4 is six metres square; its west side is x = 9. */
function westOfHouse(power: "GHOSTFREAK" | "XLR8" = "GHOSTFREAK") {
  const w = createWorld(), a = w.add("a", 8.2, power);
  a.avatar.z = 4;
  return { w, a };
}

test("Phase: passes right through a house, untouchable inside it, and comes out in the open", () => {
  const { w, a } = westOfHouse();
  w.phase(a);
  w.run(P.windupMs - TICK);
  assert.equal(a.avatar.x, 8.2, "a warning first");
  w.run(TICK * 6);
  assert.ok(a.avatar.phasing && inside(a.avatar));
  w.combat.damage(a, 50);
  a.push = { dx: 0, dz: 1, speed: 10, remainingMs: 300 };
  assert.equal(total(a), 150);
  w.run(700);
  assert.equal(a.avatar.phasing, false);
  assert.ok(a.avatar.x > 15 + PLAYER_RADIUS - 0.01 && a.avatar.x < 16 && Math.abs(a.avatar.z - 4) < 0.01, `out at ${a.avatar.x}, ${a.avatar.z}`);
  w.combat.damage(a, 50);
  assert.equal(total(a), 100);
  w.phase(a, { x: -1, y: 0, z: 0 });
  assert.equal(w.lastCode(), "ON_COOLDOWN");
});

test("Phase: refused with no wall in reach, with no open ground behind it, and to everyone else", () => {
  const w = createWorld(), a = w.add("a", 5, "GHOSTFREAK");
  w.phase(a);
  assert.equal(w.lastCode(), "NO_WAY_THROUGH");
  const other = westOfHouse("XLR8");
  other.w.phase(other.a);
  assert.equal(other.w.lastCode(), "NO_CORE");
  const edge = createWorld(), b = edge.add("b", 59.5, "GHOSTFREAK");
  edge.phase(b);
  assert.equal(edge.lastCode(), "NO_WAY_THROUGH", "the quarantine wall holds him too");
});

test("Phase: from anywhere, in any direction, he never ends up inside something", () => {
  let found = 0;
  for (let x = -58; x <= 58; x += 2.3) for (let z = -58; z <= 58; z += 2.3) for (let i = 0; i < 12; i++) {
    if (inside({ x, z })) continue;
    const dx = Math.cos((i / 12) * Math.PI * 2), dz = Math.sin((i / 12) * Math.PI * 2), d = throughWall({ x, y: 0, z }, dx, dz, P.reach, P.most);
    if (d === null) continue;
    found++;
    assert.ok(d <= P.most + 1e-6);
    assert.ok(OBSTACLES.every((o) => Math.hypot(Math.max(0, Math.abs(x + dx * d - o.x) - o.w / 2), Math.max(0, Math.abs(z + dz * d - o.z) - o.d / 2)) >= PLAYER_RADIUS));
  }
  assert.ok(found > 500, `${found} ways through`);
});
