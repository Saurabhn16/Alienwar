import { ALIEN_IDS, ALIENS, ARENA_HALF, OBSTACLES, type AlienPowerId } from "@last16/shared";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { TouchControls, useTouch } from "./TouchControls";
import { RARITY_COLORS, rarityLabel, REVEAL_NAME_AFTER_MS, type Game, type Reveal } from "./game";

/** Dormant boxes show on the map only this close; the others are always marked. */
const DORMANT_MARKER_RANGE = 30;
const BOX_NAMES = { DORMANT: "Dormant Core", UNSTABLE: "Unstable Core", SIGNAL: "Signal Core" } as const;

export function Hud({ game, onPlayAgain }: { game: Game; onPlayAgain: () => void }) {
  const touch = useTouch();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 50);
    return () => clearInterval(id);
  }, []);

  const me = game.me, player = game.player;
  if (!me || !player) return null;
  const now = game.serverNow(), { core, own } = player;
  const alive = [...game.room.state.players.values()].filter((p) => p.alive).length;
  const elapsed = Math.max(0, Math.floor((now - game.room.state.roundStartedAt) / 1000));
  const reveal = game.reveals.get(game.avatarId);
  const box = game.nearbyBox();
  const opening = me.channelEndsAt > now, { rounds } = game;

  const hurt = Math.max(0, 1 - (performance.now() / 1000 - (game.hurtAt.get(game.avatarId) ?? -9)) / 0.6);

  return (
    <div className={touch ? "hud on-touch" : "hud"}>
      <div className={`veil ${game.me?.phasing ? "on" : ""}`} />
      {hurt > 0 && <div className="wound" style={{ opacity: hurt }} />}
      {touch && <TouchControls game={game} />}
      <div className="top">
        <div><b>{alive}</b><span>{alive === 1 ? "player" : "players"} left</span></div>
        <div><b>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}</b><span>match time</span></div>
      </div>
      <Minimap game={game} jammed={me.jammedUntil > now} />
      {me.alive && !reveal && <div className={`crosshair ${game.aiming ? "aim" : ""} ${performance.now() - game.hitAt < 120 ? "hit" : ""}`}><i /><i /><i /><i /></div>}
      {game.currentNotice() && <div className="notice" role="status">{game.currentNotice()}</div>}
      {!me.alive && <div className="dead">Eliminated<button onClick={onPlayAgain}>Play again</button></div>}
      {reveal && <RevealCard reveal={reveal} />}

      {opening && <div className="prompt"><div className="bar"><i style={{ width: `${100 - (me.channelEndsAt - now) / 10}%` }} /></div>Opening… hold still</div>}
      {box && !opening && !reveal && (
        <div className="prompt">{!touch && <kbd>E</kbd>} {core ? "Drain for energy" : "Open"}: {box.personal ? "your personal core" : BOX_NAMES[box.kind]}</div>
      )}
      {!box && !core && own.personalBoxId && !reveal && <div className="prompt">Your personal core has landed. Follow the pale beam.</div>}

      <div className="vitals">
        <Meter label="Shield" value={own.shield} max={50} color="#8fb6cf" parts={5} />
        <Meter label="Health" value={own.health} max={100} color={own.health <= 30 ? "#e2573f" : "#e6e2d6"} parts={10} />
      </div>
      {me.slowedUntil > now && <div className="slowed">Slowed</div>}
      <div className="loadout">
        <Ability game={game} revealing={!!reveal} />
        {game.fists ? (
          <div className="ammo">
            <div><b>{game.fists.count}</b><span>{game.fists.name}</span></div>
            <div className="bar"><i style={{ width: `${100 - Math.max(0, Math.min(1, (own.meleeReadyAt - now) / game.fists.intervalMs)) * 100}%` }} /></div>
            <span>Click to strike</span>
          </div>
        ) : <div className="ammo">
          <div><b className={own.ammo <= 5 && !me.reloading ? "low" : ""}>{rounds.left}</b><span>/ {rounds.most}</span></div>
          <div className="bar"><i style={{ width: `${own.reloadEndsAt > 0 ? 100 - Math.max(0, own.reloadEndsAt - now) / 18 : (100 * own.ammo) / 24}%` }} /></div>
          <span>{own.reloadEndsAt > 0 ? rounds.refill : rounds.name}</span>
        </div>}
      </div>
      <div className="help">WASD move · Shift sprint · Space jump · C crouch · click fire · right click aim · V first or third person · R reload · Q alien power · F second attack · E open · Esc frees the mouse</div>
      {game.debug && <Debug game={game} />}
    </div>
  );
}

function Meter({ label, value, max, color, parts }: { label: string; value: number; max: number; color: string; parts: number }) {
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuenow={Math.ceil(value)} aria-valuemax={max}>
      <b>{Math.ceil(value)}</b>
      <div className="cells">{Array.from({ length: parts }, (_, i) => (
        <i key={i}><u style={{ width: `${100 * Math.max(0, Math.min(1, (value / max) * parts - i))}%`, background: color }} /></i>
      ))}</div>
      <span>{label}</span>
    </div>
  );
}

/** One emblem per creature, drawn from its silhouette. */
const EMBLEMS: Record<AlienPowerId, string> = {
  FEEDBACK: "M13.5 2 6 13h5l-2 9 9-12.5h-5.5ZM3.5 6.5v6M20.5 11.5v6M1.5 8.5v2M22.5 13.5v2",
  CANNONBOLT: "M4 15a8 8 0 0 1 16 0ZM4 15l-1.5 2.5h19L20 15M9 15l1.5-4h3l1.5 4M10.5 11 8.5 8.2M13.5 11l2-2.8M12 7V4.5M6.2 9.2 4.4 7.4M17.8 9.2l1.8-1.8",
  VORAX: "M8 7 5 1.5 10 5M16 7l3-5.5L14 5M8 7h8l1.5 4L15 16l-3 1.5L9 16l-2.500-5ZM10 11l1 .8M14 11l-1 .8M5 10 1.500 12 2.500 17M19 10l3.500 2-1 5M6.500 15 4 18l1.500 4M17.500 15l2.500 3-1.500 4",
  GHOSTFREAK: "M1.5 8C6 3 18 3 22.5 8c-3 .5-5 1-6 2.5L15 18l-3 4-3-4-1.5-7.5C6.5 9 4.5 8.5 1.5 8ZM10 12v.01M14 12v.01M10.5 15v.01M13.5 15v.01",
  TOLLGAR: "M9 10c-1-5-8-5-7.5.5C2 14 7 14 7 11M15 10c1-5 8-5 7.5.5C22 14 17 14 17 11M8.5 8.5h7L14.5 18 12 21.5 9.5 18ZM10.5 13h.01M13.5 13h.01",
  KILNBACK: "M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 2.5-7 1.5 1 2 2 2 3.5C12 8.5 12.5 5 12 2ZM10 15l2-2 2 2-2 3Z",
  XLR8: "M22 12.5 14 17l-6-1.5L6 11l5-3 5 1.5ZM8 9.5 1.5 3.5M10.5 8 5.5 1.5M7 15.5 2.5 21M15 12h.01",
  DIAMONDHEAD: "M12 2.5 16.5 5v5L12 12.5 7.5 10V5ZM6.5 12 11 14.5v5L6.5 22 2 19.5v-5ZM17.5 12l4.5 2.5v5L17.5 22 13 19.5v-5Z",
};
export function Emblem({ power }: { power?: AlienPowerId }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={power ? EMBLEMS[power] : "M12 3l7.5 4.5v9L12 21l-7.5-4.5v-9Z"} strokeDasharray={power ? undefined : "2.5 3"} />
    </svg>
  );
}

/** Share of the recharge still to go. The server sends only the end time, so the start is remembered here. */
function useRecharge(endsAt: number, now: number) {
  const start = useRef({ endsAt: 0, from: 0 });
  if (endsAt > now && start.current.endsAt !== endsAt) start.current = { endsAt, from: now };
  return endsAt > now ? (endsAt - now) / Math.max(1, endsAt - start.current.from) : 0;
}

function Ability({ game, revealing }: { game: Game; revealing: boolean }) {
  const me = game.me!, core = game.player!.core, now = game.serverNow();
  const left = useRecharge(core?.cooldownEndsAt ?? 0, now);
  if (!core || revealing) return (
    <div className="ability empty"><div className="emblem"><Emblem /></div><div className="about"><strong>Human</strong><span>Find a core to awaken an alien</span></div></div>
  );
  const id = core.powerId as AlienPowerId, alien = ALIENS[id], color = RARITY_COLORS[alien.rarity];
  const wait = Math.ceil(Math.max(0, core.cooldownEndsAt - now) / 1000);
  const { second } = game, throwWait = Math.max(0, (second?.readyAt ?? 0) - now);
  const winding = me.windupEndsAt > now, throwing = winding && performance.now() - game.threwAt < 700, casting = winding && !throwing, active = me.opacity < 100 || me.rolling || me.raging, ready = me.alive && core.charges > 0;
  const status = !me.alive ? "Offline" : active ? "Active" : casting ? "Charging" : ready ? "Ready" : `${wait}s`;
  return (
    <div className={`ability ${ready ? "ready" : ""} ${casting || active ? "live" : ""}`} style={{ "--rarity": color } as CSSProperties}>
      <div className="emblem">
        <Emblem power={id} />
        <svg className="dial" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" pathLength="100" strokeDasharray={`${100 - left * 100} 100`} /></svg>
      </div>
      <div className="about">
        <strong>{alien.name}</strong>
        <span className="rarity">{rarityLabel(alien.rarity)}</span>
        <span className="level" aria-label={`Evolution level ${core.level} of 3`}>{[1, 2, 3].map((l) => <i key={l} className={core.level >= l ? "on" : ""} />)}Level {core.level} · {core.evolutionEnergy} energy</span>
      </div>
      <div className="use"><kbd>Q</kbd><em>{status}{core.charges > 1 && ` ×${core.charges}`}</em></div>
      {second && <div className="use"><kbd>F</kbd><em>{!me.alive ? "Offline" : throwing ? second.doing : throwWait > 1_000 ? `${Math.ceil(throwWait / 1000)}s` : second.label}</em></div>}
    </div>
  );
}

function RevealCard({ reveal }: { reveal: Reveal }) {
  const alien = ALIENS[reveal.powerId], color = RARITY_COLORS[reveal.rarity];
  const named = performance.now() - reveal.startedAt >= REVEAL_NAME_AFTER_MS;
  return (
    <div className={`reveal ${named ? "named" : ""}`} role="status" style={{ "--rarity": color } as CSSProperties}>
      <span>{rarityLabel(reveal.rarity)} core</span>
      {named && <><strong>{alien.name}</strong><p>{alien.summary}</p></>}
    </div>
  );
}

function Debug({ game }: { game: Game }) {
  const me = game.me!, core = game.player!.core;
  const go = (spot?: { x: number; z: number }, gap = 0) => spot && game.debugSend("teleport", { x: spot.x + gap, z: spot.z });
  const nearest = <T extends { x: number; z: number }>(list: T[]) =>
    [...list].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
  const others = [...game.room.state.avatars.entries()].filter(([id, a]) => id !== game.avatarId && a.alive).map(([, a]) => a);
  return (
    <details className="debug" open={!matchMedia("(pointer: coarse)").matches}>
      <summary>Debug</summary>
      <div className="row">{ALIEN_IDS.map((id) => (
        <button key={id} aria-pressed={core?.powerId === id} onClick={() => game.debugSend("grantCore", { powerId: id })}>{ALIENS[id].name}</button>
      ))}</div>
      <div className="row">
        {([1, 2, 3] as const).map((l) => <button key={l} disabled={!core} aria-pressed={core?.level === l} onClick={() => game.setLevel(l)}>Level {l}</button>)}
        <button disabled={!core} onClick={() => game.debugSend("grantCore")}>Remove alien</button>
      </div>
      <button disabled={!core} onClick={() => game.debugSend("resetCooldown")}>Reset cooldown</button>
      <button onClick={() => go(nearest(game.boxes().filter((b) => !core || b.kind !== "DORMANT")))}>Go to nearest box</button>
      <button disabled={!others.length} onClick={() => go(nearest(others), 4)}>Go to nearest player</button>
      <button onClick={() => game.debugSend("spawnDummy")}>Spawn dummy</button>
      <button onClick={() => game.debugSend("spawnSignal")}>Spawn Signal box</button>
      <button onClick={() => game.debugSend("skipTime", { ms: 60_000 })}>Skip 1 minute</button>
      <button onClick={() => game.debugSend(me.alive ? "kill" : "respawn")}>{me.alive ? "Eliminate me" : "Respawn"}</button>
    </details>
  );
}

function Minimap({ game, jammed }: { game: Game; jammed: boolean }) {
  const size = ARENA_HALF * 2, me = game.me!;
  if (jammed) return <div className="map jammed" role="img" aria-label="Minimap jammed"><span>NO SIGNAL</span></div>;
  const boxes = game.boxes().filter((b) => b.kind !== "DORMANT" || b.personal || Math.hypot(b.x - me.x, b.z - me.z) <= DORMANT_MARKER_RANGE);
  return (
    <svg className="map" viewBox={`${-ARENA_HALF} ${-ARENA_HALF} ${size} ${size}`} aria-label="Minimap">
      {OBSTACLES.map((o, i) => <rect key={i} x={o.x - o.w / 2} y={o.z - o.d / 2} width={o.w} height={o.d} fill={o.h > 2 ? "#6d726e" : "#4a4e4b"} />)}
      {boxes.map((b) => (
        <rect key={b.id} x={-1.8} y={-1.8} width={3.6} height={3.6} transform={`translate(${b.x} ${b.z}) rotate(45)`}
          fill={b.kind === "UNSTABLE" ? "#ff9a3c" : b.kind === "SIGNAL" ? "#ffe45c" : "#a9d8ff"} stroke={b.personal ? "#fff" : "none"} />
      ))}
      {[...game.room.state.avatars.entries()].filter(([id, a]) => a.alive && (id === game.avatarId || a.opacity === 100)).map(([id, a]) =>
        id === game.avatarId
          ? <path key={id} d="M0,-4 L2.8,3.2 L-2.8,3.2 Z" fill="#f1ede0" transform={`translate(${a.x} ${a.z}) rotate(${(-game.yaw * 180) / Math.PI})`} />
          : <circle key={id} cx={a.x} cy={a.z} r={2} fill="#e2573f" />,
      )}
    </svg>
  );
}
