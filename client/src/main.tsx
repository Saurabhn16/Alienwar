import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { loadAssets } from "./assets";
import { Game } from "./game";
import { Hud } from "./Hud";
import { Scene } from "./Scene";
import { unlockAudio } from "./sound";
import "./styles.css";

/** Phones play best full screen and sideways. iPhones do not allow this, so it may do nothing. */
async function goLandscape() {
  if (!matchMedia("(pointer: coarse)").matches) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock("landscape");
  } catch { /* the player can still turn the phone */ }
}

function App() {
  const [game, setGame] = useState<Game>();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(0);
  const [ready, setReady] = useState(false);
  // Starts early, so most of the city is here by the time a name is typed.
  useEffect(() => { loadAssets(setLoaded).catch(() => {}); }, []);

  async function join(e?: FormEvent) {
    e?.preventDefault();
    unlockAudio();
    goLandscape();
    setBusy(true);
    setReady(false);
    setError("");
    try {
      await loadAssets(setLoaded);
    } catch {
      setError("Couldn't load the city. Check your connection, then try again.");
      setBusy(false);
      return;
    }
    try {
      setGame(await Game.connect(name, () => {
        setGame(undefined);
        setError("Disconnected from the match.");
      }));
    } catch {
      setError("Couldn't reach the game server. Check that it is running, then try again.");
    } finally {
      setBusy(false);
    }
  }

  /** Returns as a new player: fresh spawn point, no alien. */
  async function playAgain() {
    await game?.room.leave();
    await join();
  }

  // Lets automated checks drive the game during development.
  if (import.meta.env.DEV) Object.assign(window, { __game: game });
  if (game) return <><Scene game={game} onReady={() => setReady(true)} />{!ready && <div className="curtain" role="status">Preparing the city…</div>}<Hud game={game} onPlayAgain={playAgain} /></>;
  return (
    <form className="join" onSubmit={join}>
      <h1>THE LAST 16</h1>
      <label>Your name<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <button disabled={busy}>{!busy ? "Join match" : loaded < 1 ? `Loading ${Math.round(loaded * 100)}%` : "Joining…"}</button>
      <div className="bar" aria-hidden="true"><i style={{ width: `${loaded * 100}%` }} /></div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
