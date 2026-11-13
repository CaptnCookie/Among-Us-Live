# Among Us Live

A real-life Among Us party game. Players are physically in the same place, each on
their own device. The app assigns real-world tasks, players complete them by
scanning QR codes placed around the play area, and one or more impostors sabotage
via phone and eliminate crewmates by tagging them. Meetings and voting happen on
the phones. Fully automated game flow — no moderator needed.

## Features (prototype)

- Rooms with a 4-letter join code (works over local network or internet)
- 3+ players, mixed devices (phones, tablets, laptops)
- Roles: Crewmates, Impostor(s), Ghosts
- Task system: physical challenges, scavenger hunts, task stations (built-in EN/DE pack)
- QR verification: host prints a station QR sheet, players scan to complete tasks
  (manual code entry fallback for laptops)
- Impostor tools: fake alarm + task lock sabotage, tag-to-eliminate
- Ghost mode: tagged players keep doing tasks but cannot vote
- Report / emergency meetings: in-person discussion timer, then phone voting
- Win rules: crew wins by finishing all tasks or ejecting all impostors;
  impostors win by parity or when the session timer runs out
- English + German UI

## Requirements

- Node.js 20+

## Run (development)

```bash
npm install
npm run dev:server   # server on http://localhost:3001
npm run dev:client   # client on http://localhost:5173 (proxies to the server)
```

All players on the same network open `http://<host-ip>:5173`.

## Run (production-style)

```bash
npm install
npm run build        # typechecks and builds the client into client/dist
npm start            # serves client + API on http://localhost:3001
```

## How to play

1. Host: create a room, share the 4-letter code, open **Print QR codes** and place
   the printed stations (A–H) around the play area.
2. Everyone else: enter name + code and join.
3. Host starts the game. Roles and tasks are assigned automatically.
4. Crewmates go to their assigned stations and scan the QR codes to complete tasks.
5. The impostor pretends to do tasks, triggers sabotages, and tags players.
   Tagged players confirm on their phone and become ghosts.
6. Anyone can call a meeting (Report / Emergency). Discuss in person, then vote
   on the phones. Majority ejects.
7. Win: all tasks done or all impostors ejected (crew) — parity or timer (impostors).

## Tests

```bash
npm test        # 13 game-logic unit tests (roles, tasks, votes, timers, reattach, sabotage)
npm run smoke   # boots the server and simulates two full games via sockets (14 checks)
```

## Structure

- `shared/` — types, settings, stations, task pack (EN/DE)
- `server/` — Express + Socket.IO game server (`src/game.ts` holds all game logic)
- `client/` — React (Vite) web app, camera QR scanner, printable QR sheet
