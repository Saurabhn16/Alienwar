# Alienwar

THE LAST 16: a multiplayer arena prototype, fully controlled by the server. Milestones 1 to 3: open a core to awaken one of eight aliens.

| On screen | ID in the code | Power |
|---|---|---|
| Arcmantle | `FEEDBACK` | lightning that leaps between enemies instead of the gun, a pulse that jams, and a drone on F |
| Hollowmere | `GHOSTFREAK` | a grasp that drains health instead of the gun, a cloak that doubles the first strike, F passes through a wall, and holding jump floats down |
| Quadron | `TOLLGAR` | four fists instead of the gun, ground slam that throws enemies back, and a boulder on F |
| Infernix | `KILNBACK` | throws fire bolts instead of shooting, fireball that leaves burning ground, and an eruption on F |
| Velocyte | `XLR8` | claws instead of the gun, a dash that cuts, a blade of air on F, and hold jump beside a wall to run along it |
| Crystalon | `DIAMONDHEAD` | fires crystal lances instead of bullets, wall, and a fan of shards on F |
| Testudon | `CANNONBOLT` | rams with his skull instead of shooting, curls up and rolls through people (steer with the movement keys, crouch to uncurl), and a leap on F that crashes down |
| Vorax | `VORAX` | four claws in quick turn instead of the gun, a click in mid-air slams down, F seizes an enemy and throws them, and a rage that makes him faster, stronger and tougher |

Controls: WASD move, Shift sprint, Space jump, C crouch, left click fire, right click aim, V first or third person (the View button on phones), R reload, Q alien power, F second attack, E open.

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
- `client/src/`: display and input only. `character/` is bodies and animation, `world/` is the city, `fx.ts` is particles.
- `client/public/assets/`: models and textures; licences are in `CREDITS.txt` there and must ship with the game. `tools/assets/` built them.
- `shared/src/`: message types, map and movement.
- `docs/ALIEN_POWER_SPEC.md`: full design and build order.
