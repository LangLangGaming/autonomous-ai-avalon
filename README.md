# Autonomous AI Avalon

A React and Express foundation for the incremental implementation of an autonomous, configurable Avalon experiment platform.

## Mandatory stack

- Node.js 26 LTS
- npm workspaces
- React 19 and Vite
- Tailwind CSS 4
- Express 5
- Socket.IO
- SQLite with `better-sqlite3`
- Vitest
- Lucide React

Phases 1–4 are implemented: development foundation, configuration and role analysis, the provider-independent game engine, and event persistence/history. The temporary development debugger is not the final match-creation or spectator interface. Agent framework and AI providers are not yet implemented.

## Installation

1. Install Node.js 26 LTS and npm.
2. From the repository root, copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

3. Install all dependencies:

   ```powershell
   npm install
   ```

The SQLite database is created automatically at `data/avalon.db` when the backend first starts or receives a health request.

## Start the application

Start both the frontend and backend with:

```powershell
npm run dev
```

- Frontend: http://localhost:5173
- Backend health: http://localhost:3001/api/health

To start only one side:

```powershell
npm run dev:server
npm run dev:client
```

## Test

Run all automated tests:

```powershell
npm test
```

Run focused suites:

```powershell
npm run test:server
npm run build
```

## Phase 2 configuration domain

The backend domain modules can be used without starting the frontend or an LLM:

- `server/engine/roles.js` defines supported roles, alignments, and metadata.
- `server/configuration/presets.js` provides faction defaults, quest team sizes, and `createDefaultConfiguration(playerCount)`.
- `server/configuration/configurationValidator.js` exports `validateConfiguration(configuration)`.
- `server/configuration/balanceAnalyser.js` exports `analyseConfiguration(configuration)`.
- `server/engine/roleInformation.js` exports `getPrivateRoleInformation(assignments, playerId)`, which returns only the requested player's private view.

Configurations use role IDs from `roles.js` and this shape:

```js
{
  playerCount: 5,
  goodCount: 3,
  evilCount: 2,
  roleCounts: {
    merlin: 1,
    percival: 1,
    loyalServant: 1,
    assassin: 1,
    morgana: 1,
    mordred: 0,
    minion: 0,
    oberon: 0
  },
  rules: { assassination: true }
}
```

By default, the special roles Merlin, Percival, Assassin, Morgana, Mordred, and Oberon are unique. Optional `roleMultiplicity` limits can override those defaults, using a role ID mapped to a non-negative maximum count or `null` for no cap. The default assassination rule requires exactly one Merlin and Assassin. The validator rejects invalid configurations without changing them. The balance analyser returns `VALID`, `VALID WITH WARNINGS`, or `INVALID`; its warnings are heuristics, not mathematical balance guarantees.

## Phase 2 scope limits

Configuration and role information are domain modules only; they are not yet exposed through an API or match-creation UI. Role information must be requested separately for each player and is not broadcast or persisted.

## Phase 3 game engine

The in-memory game engine is independent of Express, SQLite, Socket.IO, and model providers:

- `server/engine/gameEngine.js` exports `GameEngine` and `createGame(configuration, playerIds, options)`.
- Create one engine per match using a configuration accepted by `validateConfiguration` and one unique player ID per configured player.
- Actions are `proposeTeam(leaderId, playerIds)`, `submitVote(playerId, approve)`, `submitQuestAction(playerId, "success" | "fail")`, and `submitAssassination(assassinId, targetId)`.
- `getPublicState()` returns a defensive public snapshot without roles. `getPlayerPrivateInformation(playerId)` returns only that player's role information. `getEvents()` returns the engine's in-memory public game events.
- Invalid actions throw `GameActionError` with a stable `code` and a descriptive message.

The engine securely shuffles the configured role list by default. Its optional `shuffle` constructor option is intended for deterministic tests; it must return exactly the same role composition it receives.

## Phase 4 events, persistence, and temporary debug UI

The backend runs ordered SQLite migrations at startup. Match records, private role assignments, generated game events, role-free public snapshots, and public transcript entries are persisted. Public history is indexed by SQLite FTS5. Completed matches expose a replay timeline containing ordered public events and state snapshots. Engine events are synchronously passed through `EventBus` and `EventDispatcher`, persisted before being broadcast to subscribed Socket.IO clients.

Run the app with `npm run dev`, then open http://localhost:5173. The temporary debugger can create a mock match for 5–10 players, inspect the persisted event log, manually drive proposals/votes/quest actions/assassination, add searchable transcript entries, search match history, and load completed public replays. For test convenience only, the debug UI shows role assignments and provides an assignments endpoint; debug routes are not mounted when `NODE_ENV=production`. Do not deploy the temporary debug UI or enable debug routes in an untrusted environment.

The debug API is rooted at `/api/debug` and supports match listing/creation, public state, test-only role assignments, events, transcript, search, actions, and completed replays. Public state, event payloads, transcript records, and replay snapshots do not contain player-to-role assignments.

During quest actions, Good players can submit Success; Evil players can submit either Success or Fail.
Transcript search snippets show the author separately from the message and highlight matches inline.

Engine events and state snapshots are durable, but active engine objects are not restored after a server restart. Historical records and completed replays survive restarts; an in-progress match cannot currently continue after restart.

## Environment variables

- `PORT`: Express and Socket.IO port (default `3001`).
- `HOST`: backend bind address (default `127.0.0.1`; loopback keeps the temporary role-revealing debugger local).
- `CLIENT_ORIGIN`: allowed browser origin for Socket.IO (default `http://localhost:5173`).
- `DATABASE_PATH`: SQLite database file path (default `./data/avalon.db`).

Keep secrets in `.env`, which is excluded from Git.
