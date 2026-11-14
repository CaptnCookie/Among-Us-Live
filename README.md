# Among Us Live

A real-life Among Us party game. Players are physically in the same place, each on
their own device. The app assigns real-world tasks, players complete them by
scanning QR codes placed around the play area, and one or more impostors sabotage
via phone and eliminate crewmates by tagging them. Meetings and voting happen on
the phones. Fully automated game flow — no moderator needed.

Das komplette Spielkonzept findest du in [CONCEPT.md](CONCEPT.md).

## Features (prototype)

- Rooms with a 4-letter join code (works over local network or internet)
- Automatic rejoin: closing and reopening the page brings you back into the room
  (even mid-game) via a persistent session token
- 3+ players, mixed devices (phones, tablets, laptops)
- Roles: Crewmates, Impostor(s), Ghosts
- Task system: physical challenges, scavenger hunts, task stations (built-in EN/DE pack)
- QR verification: host prints a station QR sheet, players scan to complete tasks
  (manual code entry fallback for laptops)
- Host laptop as dedicated game server + status dashboard (`/host`), not a player;
  the impostor can hack it (blocked tasks) and crew defends via a minigame
- Optional roles: Jester (own team, wins if voted out), Doctor (shield), Sheriff (risky shot)
- Impostor tools: fake alarm + task lock sabotage, tag-to-eliminate
- Ghost mode: tagged players keep doing tasks but cannot vote
- Report / emergency meetings: in-person discussion timer, then phone voting
- Win rules: crew wins by finishing all tasks or ejecting all impostors;
  impostors win by parity or when the session timer runs out
- English + German UI

## Requirements

- Node.js 20+

## Run (development)

Start the **server first**, then the client (the client proxies to it):

```bash
npm install
npm run dev:server   # 1. API + socket server on http://localhost:3001
npm run dev:client   # 2. client on http://localhost:5173 (run in a second terminal)
```

All players on the same network open `http://<host-ip>:5173`.
If you see `ECONNREFUSED` proxy errors, the server is not running (yet).

## Run (production-style)

```bash
npm install
npm start            # builds the client, then serves everything on http://localhost:3001
```

`npm start` rebuilds the client automatically. To serve a previously built client
without rebuilding, use `npm run start:server`.

## How to play

1. Host laptop: open `/host`, create a room there. The laptop is the game
   server + status dashboard (task progress, timer, alive players, alarm) —
   it is **not** a player. Open **Print QR codes** and place the printed
   stations (A–H) around the play area.
2. Everyone else: enter name + code on their phones and join (or scan the
   join QR shown on the dashboard).
3. The host starts the game from the dashboard. Roles and tasks are assigned
   automatically.
4. Crewmates go to their assigned stations and scan the QR codes to complete tasks.
5. The impostor pretends to do tasks, triggers sabotages, and tags players.
   Tagged players confirm on their phone and become ghosts.
6. Anyone can call a meeting (Report / Emergency). Discuss in person, then vote
   on the phones. Majority ejects.
7. Win: all tasks done or all impostors ejected (crew) — parity or timer (impostors).

## Tests

```bash
npm test        # 23 game-logic unit tests (roles, tasks, votes, timers, reattach, sabotage, hack)
npm run smoke   # boots the server and simulates full games via sockets (30 checks)
```

## Structure

- `shared/` — types, settings, stations, task pack (EN/DE)
- `server/` — Express + Socket.IO game server (`src/game.ts` holds all game logic)
- `client/` — React (Vite) web app, camera QR scanner, printable QR sheet
