# Alienwar

THE LAST 16: a multiplayer arena prototype, fully controlled by the server. Milestones 1 to 3: open a core to awaken Feedback, Ghostfreak, XLR8 or Diamondhead.

    npm install
    npm run dev        # server on :2567, game on http://localhost:5173
    npm test
    npm run typecheck

To host it, `npm run build` then `npm start` serves the page and multiplayer together on `PORT` (default 2567), with debug commands off. The `Dockerfile` does the same.

Live: https://alienwar-one.vercel.app (page on Vercel, multiplayer server on Railway). Update with `vercel deploy --prod` for the page and `railway up` for the server.

Phones and tablets get touch controls automatically (`client/src/TouchControls.tsx`).

Open the game in two tabs to play against yourself. `npm run dev` turns on debug buttons; `npm start -w game-server` runs without them.

- `game-server/src/systems/alien/`: power rules. All balance numbers are in `AlienBalanceConfig.ts`.
- `game-server/src/systems/combat/`: blaster, health, shields and walls.
- `game-server/logs/alien-rolls.jsonl`: every core roll, for fairness checks.
- `game-server/src/rooms/MatchRoom.ts`: networking, movement, reconnects.
- `client/src/`: display and input only.
- `shared/src/`: message types, map and movement.
- `docs/ALIEN_POWER_SPEC.md`: full design and build order.
