import assert from "node:assert/strict";
import { test } from "node:test";
import { hasLineOfSight, stepMovement, type AlienLevel, type ServerMessageType } from "@last16/shared";
import { AvatarSchema, PlayerSchema } from "../src/state/MatchState";
import { Actor } from "../src/systems/alien/Actor";
import { FEEDBACK, validateDefinition } from "../src/systems/alien/AlienBalanceConfig";
import { AlienAbilityService, parseAbilityUse } from "../src/systems/alien/AlienAbilityService";

const AIM = { x: 0, y: 0, z: 1 };

/** Everyone stands on the x axis at z = 20, which has no obstacles for x between 0 and 28. */
function setup(opts: { level?: AlienLevel; blocked?: boolean } = {}) {
  let now = 1_000_000;
  const actors: Actor[] = [];
  const sent: { to: string; type: ServerMessageType; payload: any; at: number }[] = [];
  const service = new AlienAbilityService({
    now: () => now,
    actors: () => actors,
    hasLineOfSight: () => !opts.blocked,
    addBarrier: () => {},
    breakBarriers: () => {},
    throwFire: () => {},
    sendTo: (actor, type, payload) => void sent.push({ to: actor.playerId, type, payload, at: now }),
  });
  const add = (id: string, x: number) => {
    const actor = new Actor(id, `avatar-${id}`, new PlayerSchema(), new AvatarSchema());
    actor.avatar.x = x;
    actor.avatar.z = 20;
    actors.push(actor);
    return actor;
  };
  const caster = add("caster", 0);
  caster.bond("FEEDBACK");
  caster.setLevel(opts.level ?? 1);
  let n = 0;
  return {
    service, add, caster, sent,
    now: () => now,
    advance: (ms: number) => { now += ms; service.tick(); },
    use: (extra: object = {}) => service.use(caster, { requestId: `r${n++}`, aim: AIM, ...extra }),
    of: (type: ServerMessageType, to = "caster") => sent.filter((m) => m.type === type && m.to === to),
    lastCode: () => sent.filter((m) => m.type === "alien:rejected").at(-1)?.payload.code,
  };
}

test("A4: windup is announced before the effect, and values match config at every level", () => {
  for (const level of [1, 2, 3] as const) {
    const cfg = FEEDBACK.levels[level];
    const t = setup({ level });
    const inside = t.add("inside", cfg.radius - 0.1);
    const outside = t.add("outside", cfg.radius + 0.1);
    t.use();
    const [windup] = t.of("alien:ability:windup", "inside");
    assert.equal(windup.payload.endsAt, t.now() + FEEDBACK.windupMs);
    assert.equal(windup.payload.radius, cfg.radius);

    t.advance(FEEDBACK.windupMs - 1);
    assert.equal(t.of("alien:ability:effect", "inside").length, 0);
    assert.equal(inside.avatar.jammedUntil, 0);
    assert.equal(t.caster.core!.cooldownEndsAt, 0, "cooldown must not start during the windup");

    t.advance(1);
    assert.deepEqual(t.of("alien:ability:effect", "inside")[0].payload.affected, [inside.avatarId]);
    assert.equal(inside.avatar.jammedUntil, t.now() + cfg.jamMs);
    assert.equal(outside.avatar.jammedUntil, 0);
    assert.equal(t.caster.avatar.jammedUntil, 0);
    assert.equal(t.caster.core!.cooldownEndsAt, t.now() + cfg.cooldownMs);
    assert.equal(inside.avatar.slowedUntil, level === 3 ? t.now() + 1_500 : 0);
    assert.equal(inside.speedScale(t.now()), level === 3 ? 0.8 : 1);
    assert.equal(inside.speedScale(t.now() + 1_500), 1);
  }
});

test("A2: dying during the windup prevents the effect and does not spend the cooldown", () => {
  const t = setup();
  const target = t.add("target", 3);
  t.use();
  t.advance(400);
  t.caster.setAlive(false);
  t.service.stop(t.caster);
  t.advance(5_000);
  assert.equal(target.avatar.jammedUntil, 0);
  assert.equal(t.of("alien:ability:effect").length, 0);
  assert.equal(t.of("alien:ability:cancelled", "target").length, 1);
  assert.equal(t.caster.avatar.windupEndsAt, 0);
  assert.equal(t.caster.core!.cooldownEndsAt, 0);
  // Safe even if the room forgot to call stop().
  t.caster.setAlive(true);
  t.use();
  t.caster.setAlive(false);
  t.advance(FEEDBACK.windupMs);
  assert.equal(target.avatar.jammedUntil, 0);
});

test("A3: malformed or forged requests are rejected and start nothing", () => {
  const bad: unknown[] = [
    undefined, null, 5, "x", {}, { requestId: "a" }, { aim: AIM }, { requestId: "", aim: AIM }, { requestId: 1, aim: AIM },
    { requestId: "a".repeat(65), aim: AIM }, { requestId: "a", aim: { x: NaN, y: 0, z: 1 } },
    { requestId: "a", aim: { x: Infinity, y: 0, z: 1 } }, { requestId: "a", aim: { x: 1.7e308, y: 1.7e308, z: 0 } },
    { requestId: "a", aim: { x: 0, y: 0, z: 0 } }, { requestId: "a", aim: { x: "1", y: 0, z: 0 } },
    { requestId: "a", aim: AIM, targetPoint: { x: NaN, y: 0, z: 0 } }, { requestId: "a", aim: AIM, targetPoint: null },
  ];
  const t = setup();
  for (const raw of bad) {
    t.service.use(t.caster, raw);
    assert.equal(t.lastCode(), "BAD_REQUEST", JSON.stringify(raw));
  }
  assert.equal(t.sent.length, bad.length);
  assert.equal(t.of("alien:ability:windup").length, 0);
  assert.deepEqual(parseAbilityUse({ requestId: "a", aim: { x: 0, y: 0, z: 1e300 } })?.aim, AIM, "long aims are clamped");
});

test("A3: a far-away target point cannot move the pulse off the caster", () => {
  const t = setup();
  const far = t.add("far", 25);
  t.use({ targetPoint: { x: 25, y: 0, z: 20 }, position: { x: 25, y: 0, z: 20 }, affected: [far.avatarId] });
  t.advance(FEEDBACK.windupMs);
  assert.deepEqual(t.of("alien:ability:effect")[0].payload.position, { x: 0, y: 0, z: 20 });
  assert.equal(far.avatar.jammedUntil, 0);
});

test("rejects casts when dead, without a core, mid-windup and on cooldown", () => {
  const t = setup();
  t.caster.setAlive(false);
  t.use();
  assert.equal(t.lastCode(), "NOT_ALIVE");
  t.caster.setAlive(true);
  t.service.use(t.add("coreless", 5), { requestId: "r", aim: AIM });
  assert.equal(t.lastCode(), "NO_CORE");
  t.use();
  t.use();
  assert.equal(t.lastCode(), "BUSY");
  t.advance(FEEDBACK.windupMs);
  t.advance(FEEDBACK.levels[1].cooldownMs - 1);
  t.use();
  assert.equal(t.lastCode(), "ON_COOLDOWN");
  t.advance(1);
  t.use();
  assert.equal(t.of("alien:ability:windup").length, 2);
});

test("a repeated requestId replays the first answer and casts once", () => {
  const t = setup();
  t.use({ requestId: "same" });
  t.use({ requestId: "same" });
  const windups = t.of("alien:ability:windup");
  assert.equal(windups.length, 2);
  assert.equal(windups[0].payload.castId, windups[1].payload.castId);
  t.advance(FEEDBACK.windupMs);
  assert.equal(t.of("alien:ability:effect").length, 1);
});

test("cover and death protect targets, and leaving the radius in time dodges the pulse", () => {
  const covered = setup({ blocked: true });
  const hidden = covered.add("hidden", 3);
  covered.use();
  covered.advance(FEEDBACK.windupMs);
  assert.equal(hidden.avatar.jammedUntil, 0);

  const t = setup();
  const dead = t.add("dead", 3), runner = t.add("runner", 7.5);
  dead.setAlive(false);
  t.use();
  runner.avatar.x = 9;
  t.advance(FEEDBACK.windupMs);
  assert.equal(dead.avatar.jammedUntil, 0);
  assert.equal(runner.avatar.jammedUntil, 0);
});

test("a jammed target is immune until 3 s after the jam ends", () => {
  const t = setup();
  const target = t.add("target", 3);
  const castNow = () => {
    t.service.cooldowns.reset(t.caster);
    t.use();
    t.advance(FEEDBACK.windupMs);
  };
  castNow();
  const firstEnd = target.avatar.jammedUntil;
  t.advance(1_000);
  castNow();
  assert.equal(target.avatar.jammedUntil, firstEnd);
  t.advance(firstEnd + 3_000 - t.now() - FEEDBACK.windupMs);
  castNow();
  assert.equal(target.avatar.jammedUntil, t.now() + FEEDBACK.levels[1].jamMs);
});

test("messages reach only players within 60 m", () => {
  const t = setup();
  t.add("near", 59);
  t.add("distant", 61);
  t.use();
  assert.equal(t.of("alien:ability:windup", "near").length, 1);
  assert.equal(t.of("alien:ability:windup", "distant").length, 0);
});

test("levelling up during a windup does not change the cast", () => {
  const t = setup({ level: 1 });
  const target = t.add("target", 10);
  t.use();
  t.caster.setLevel(3);
  t.advance(FEEDBACK.windupMs);
  assert.equal(target.avatar.jammedUntil, 0);
});

test("a player can hold only one core", () => {
  const { caster } = setup();
  assert.throws(() => caster.bond("FEEDBACK"));
});

test("invalid power definitions fail validation", () => {
  assert.throws(() => validateDefinition({ ...FEEDBACK, windupMs: 0 }));
  assert.throws(() => validateDefinition({ ...FEEDBACK, levels: { 1: FEEDBACK.levels[1] } as any }));
});

test("tall walls block sight and movement; low cover blocks movement only", () => {
  assert.equal(hasLineOfSight({ x: 0, y: 0, z: -7 }, { x: 0, y: 0, z: -13 }), false);
  assert.equal(hasLineOfSight({ x: 6, y: 0, z: -7 }, { x: 6, y: 0, z: -13 }), true);
  assert.equal(hasLineOfSight({ x: 4, y: 0, z: 12 }, { x: 4, y: 0, z: 16 }), true);
  for (const start of [{ x: 0, y: 0, z: -7 }, { x: 4, y: 0, z: 16 }]) {
    const pos = { ...start }, blockedAt = start.z < 0 ? -9.1 : 14.9;
    for (let i = 0; i < 60; i++) stepMovement(pos, { mx: 0, mz: -1, sprint: true, yaw: 0 }, 1, 1 / 30);
    assert.ok(Math.abs(pos.z - blockedAt) < 1e-6, `stopped at ${pos.z}`);
  }
  const diagonal = { x: 20, y: 0, z: 20 };
  stepMovement(diagonal, { mx: 1, mz: 1, sprint: false, yaw: 0 }, 1, 1);
  assert.ok(Math.abs(Math.hypot(diagonal.x - 20, diagonal.z - 20) - 4.5) < 1e-9, "diagonals are not faster");
});
