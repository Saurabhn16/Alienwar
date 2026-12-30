import { ALIENS, type AlienPowerId } from "@last16/shared";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { RARITY_COLORS, type Game } from "./game";

const STICK_RADIUS = 52;
/** Pushing the stick past its edge sprints. */
const SPRINT_AT = 1.25;
const LOOK_SPEED = 0.0055;

/** True on phones and tablets, or as soon as a touch screen is used. */
export function useTouch() {
  const [touch, setTouch] = useState(() => matchMedia("(pointer: coarse)").matches);
  useEffect(() => {
    const on = () => setTouch(true);
    addEventListener("touchstart", on, { once: true, passive: true });
    return () => removeEventListener("touchstart", on);
  }, []);
  return touch;
}

export function TouchControls({ game }: { game: Game }) {
  useEffect(() => () => game.releaseAll(), [game]);
  const me = game.me, player = game.player;
  if (!me?.alive || !player) return null;
  const { own, core } = player, now = game.serverNow();
  const revealing = game.reveals.has(game.avatarId);
  const alien = core && !revealing ? ALIENS[core.powerId as AlienPowerId] : undefined;
  const wait = core ? Math.ceil(Math.max(0, core.cooldownEndsAt - now) / 1000) : 0;
  const ready = !!core && core.charges > 0;
  const box = me.channelEndsAt > now || revealing ? undefined : game.nearbyBox();

  return (
    <div className="touch" onContextMenu={(e) => e.preventDefault()}>
      <LookPad game={game} className="look" />
      <Stick game={game} />
      <LookPad game={game} className="pad fire" label={game.fists?.verb ?? "Fire"} fires />
      <button className="pad power" disabled={!alien} onPointerDown={() => game.castAbility(game.heading())}
        style={alien && ready ? { borderColor: RARITY_COLORS[alien.rarity], borderWidth: 3 } : undefined}>
        {alien ? <>{alien.name}<b>{me.windupEndsAt > now && performance.now() - game.threwAt >= 700 ? "…" : ready ? `Ready${core!.charges > 1 ? ` ×${core!.charges}` : ""}` : `${wait}s`}</b></> : "No alien"}
      </button>
      {alien && game.second && (
        <button className="pad shards" onPointerDown={() => game.secondAttack()}>{game.second.label}<b>{game.second.readyAt > now + 1_000 ? `${Math.ceil((game.second.readyAt - now) / 1000)}s` : "Ready"}</b></button>
      )}
      {!game.fists && <button className="pad reload" onPointerDown={() => game.reload()}>{own.reloadEndsAt > 0 ? "Loading" : <><b>{game.rounds.left}</b>Reload</>}</button>}
      <button className="pad crouch" aria-pressed={game.touch.crouch} onPointerDown={() => { game.touch.crouch = !game.touch.crouch; }}>Crouch</button>
      <button className="pad jump" onPointerDown={() => { game.touch.jump = true; }} onPointerUp={() => { game.touch.jump = false; }} onPointerCancel={() => { game.touch.jump = false; }}>Jump</button>
      <button className="pad aim" aria-pressed={game.touch.aim} onPointerDown={() => { game.touch.aim = !game.touch.aim; }}>Aim</button>
      <button className="pad view" aria-label="Switch between first and third person" onPointerDown={() => game.toggleView()}>View<b>{game.firstPerson ? "1st" : "3rd"}</b></button>
      {box && <button className="pad open" onPointerDown={() => game.openNearbyBox()}>{core ? "Drain" : "Open"}</button>}
    </div>
  );
}

/** Drag to look. The fire button is one too, so players can aim while shooting. */
function LookPad({ game, className, label, fires = false }: { game: Game; className: string; label?: string; fires?: boolean }) {
  const last = useRef<{ id: number; x: number; y: number } | null>(null);
  const end = (e: PointerEvent) => {
    if (last.current?.id !== e.pointerId) return;
    last.current = null;
    if (fires) game.trigger.held = false;
  };
  return (
    <div
      className={className} role={fires ? "button" : undefined} aria-label={label}
      onPointerDown={(e) => {
        if (last.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        if (fires) game.trigger = { held: true, tapped: true };
      }}
      onPointerMove={(e) => {
        const from = last.current;
        if (from?.id !== e.pointerId) return;
        game.look((e.clientX - from.x) * LOOK_SPEED, (e.clientY - from.y) * LOOK_SPEED);
        last.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    >{label}</div>
  );
}

/** Appears wherever the left thumb lands. */
function Stick({ game }: { game: Game }) {
  const [stick, setStick] = useState<{ id: number; x: number; y: number; dx: number; dy: number } | null>(null);
  const end = (e: PointerEvent) => {
    if (stick?.id !== e.pointerId) return;
    setStick(null);
    Object.assign(game.touch, { x: 0, y: 0, sprint: false });
  };
  return (
    <div
      className="stick-zone"
      onPointerDown={(e) => {
        if (stick) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setStick({ id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
      }}
      onPointerMove={(e) => {
        if (stick?.id !== e.pointerId) return;
        const x = (e.clientX - stick.x) / STICK_RADIUS, y = (e.clientY - stick.y) / STICK_RADIUS, push = Math.hypot(x, y);
        const scale = push > 1 ? 1 / push : push < 0.15 ? 0 : 1;
        Object.assign(game.touch, { x: x * scale, y: -y * scale, sprint: push > SPRINT_AT });
        setStick({ ...stick, dx: x * Math.min(1, 1 / push), dy: y * Math.min(1, 1 / push) });
      }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    >
      <div className={`stick ${stick ? "" : "resting"} ${game.touch.sprint ? "sprinting" : ""}`} style={stick ? { left: stick.x, top: stick.y } : undefined}>
        <i style={{ transform: `translate(${(stick?.dx ?? 0) * STICK_RADIUS}px, ${(stick?.dy ?? 0) * STICK_RADIUS}px)` }} />
      </div>
    </div>
  );
}
