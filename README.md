# 🦌🚙 Tangled Reins: Pasko sa Pinas Edition

A real-time co-op party game for remote teams. Everyone is a reindeer, and everyone is tied
to **the same jeepney**. The jeepney goes wherever the whole team pulls. Deliver gifts
to Manila landmarks and probinsya favourites before dawn. Built for 20+ players on a video call.

## How to play
- **Move:** WASD / arrow keys, hold the mouse button (you run toward the cursor), or the thumb joystick on phones.
- You only pull when you push **outward at the end of your rope**. Pull in different directions and it's a tug-of-war.
- Park on a glowing **parol** at a landmark. **More than half** of your jeepney's team must press **DROP** (Space / big red button) within 1 second.
- **Aswang** swoop in and steal gifts: run into them to bonk them and save the gift. After you bonk an aswang you can't bonk **that same aswang** again for 5 seconds (a ⏳ ring shows your countdown), so teammates get their turn. **Garlic** gives a 4-second pull boost.
- **H** = BEEP BEEP (jeepney horn).
- 3 levels, 2½ minutes each, all at a mild difficulty that rises a little each level (slightly smaller stops, slightly tighter DROP timing, slightly faster aswang):
  - *Noche Buena in Manila*: SM Megamall, Luneta Park, Intramuros, Quiapo Church, Binondo, MOA, BGC… EDSA traffic slows the jeepney a little on the main road.
  - *Manila Flood*: the jeepney floats and drifts a little, and a gentle current nudges it around. Floating stops (Floating Sari-sari, Stranded Jeepney) want gifts too.
  - *Province Brownout*: dark plus typhoon wind. Only the **glowing nose** player can see far.
  - Level tuning (`chimneyR`, `dropWindow`, `aswangSpeed`, `aswangFirst`, `aswangEvery`, `time`, `iceDrag`, `currentPower`, `windPower`, `lightR`) lives in `LEVELS` in `public/shared/rules.js`.
- After each level: awards (Team Spirit, Rebel Award, Drop Master, Aswang Slayer, Garlic Lover, Deep Sleeper, Epic Fail…).
- 10 reindeer per jeepney. Bigger rooms get several jeepneys sharing one map.
- Landmark names live in `LEVELS[].places` in `public/shared/rules.js`: swap in your own office or city spots.

## Points and the winner
Every reindeer scores individually. Most points after all 3 levels is crowned **winner 👑** (podium + full standings).
Ties go to whoever voted in more deliveries, then more aswang bonks. Bots are never ranked.

| Action | Points |
|---|---|
| Your jeepney delivers a gift | +25 (everyone on that jeepney) |
| …and you pressed DROP in the winning vote | +50 more |
| Pulling on a taut rope the way the jeepney is moving | +2 / second |
| Pulling against the jeepney's motion | −1 / second |
| Bonk an aswang | +30 |
| …that was carrying a stolen present (rescue) | +60 more |
| Eat garlic | +10 |
| DROP over nothing | −5 |
| Every stop delivered | +100 + 1 per second left (everyone) |

Points per level never drop below zero. The HUD shows your points and live rank. After each level you see
the round MVP, the jeep-by-jeep delivery count (big rooms), and the standings. Values live in
`POINTS` in `public/shared/rules.js`.

## Running a party
1. Open the site → **Create a room** → **Copy invite link** → paste it in the call chat.
2. People open the link, type a name, **Join the herd**. Max 60 per room.
3. Host (👑) presses **Start**. Host tools are in the ⚙️ menu: pause, end level, add/remove bots, back to lobby.
4. If the host leaves, another player becomes host automatically. A refresh or a dropped connection rejoins as the same reindeer (the slot is kept for 60 s).

Deploy **before** the party, not during: a deploy restarts all live rooms.

## Project layout
```
worker.js               Worker (/api/*) + GameRoom Durable Object (one per room)
public/shared/rules.js  physics, levels, awards: shared by server and browser
public/shared/game.js   authoritative room simulation (server + offline practice)
public/js/*.js          browser client: UI, prediction, interpolation, canvas renderer
test/rules.test.js      unit tests (node --test)
scripts/loadtest.mjs    N real WebSocket clients against a local or live URL
```

## Develop
```bash
npm install
npm test                       # unit tests
npx wrangler dev               # http://localhost:8787 (open 2 windows to play)
node scripts/loadtest.mjs http://localhost:8787 --clients 30 --seconds 30
```
Editing files while `wrangler dev` runs reloads the Worker and resets rooms.

## Deploy
```bash
npx wrangler login     # opens the browser; sign in yourself
npx wrangler deploy    # prints https://tangled-reins.<subdomain>.workers.dev
npx wrangler tail      # live logs
```
Optional: set `"vars": { "LOCATION_HINT": "apac" }` (or `wnam`, `enam`, `weur`, `eeur`, `oc`…) in
`wrangler.jsonc` to create rooms near your team. For CI, store a Cloudflare API token as the
`CLOUDFLARE_API_TOKEN` secret. Never commit it.

## Netcode notes
- Server ticks at 20 Hz and sends snapshots at 10 Hz (2 Hz in lobby/results). Each one is about 0.7 KB for 30 players.
- Your own reindeer is predicted locally. The server accepts your position within a movement
  budget and the rope's reach, and snaps you back only with an explicit, numbered correction.
- Other reindeer are interpolated 120 ms behind. Sleighs are extrapolated from their velocity.
- Rooms with more than 24 players only receive reindeer near them (plus their own jeepney).
- A 3 s watchdog reconnects silent sockets. Rate limit, 600-byte message cap, Origin check, 60-player cap.
  Bonks, carrots and deliveries are decided by the server, never reported by clients.
