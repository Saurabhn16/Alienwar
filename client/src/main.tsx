import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { Game } from "./game";
import { Hud } from "./Hud";
import { Scene } from "./Scene";
import { unlockAudio } from "./sound";
import "./styles.css";

function App() {
  const [game, setGame] = useState<Game>();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function join(e?: FormEvent) {
    e?.preventDefault();
    unlockAudio();
    setBusy(true);
    setError("");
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

  if (game) return <><Scene game={game} /><Hud game={game} onPlayAgain={playAgain} /></>;
  return (
    <form className="join" onSubmit={join}>
      <h1>THE LAST 16</h1>
      <label>Your name<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <button disabled={busy}>{busy ? "Joining…" : "Join match"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
