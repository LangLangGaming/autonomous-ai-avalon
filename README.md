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

Phase 1 and the Phase 2 configuration, role-information, and balance-analysis domain foundation are implemented. The match-creation interface and game engine are not yet implemented.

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

Configuration and role information are domain modules only; they are not yet exposed through an API or match-creation UI. Role information must be requested separately for each player and is not broadcast or persisted. Game setup, random role assignment, victory enforcement, and match execution are later-phase work.

## Environment variables

- `PORT`: Express and Socket.IO port (default `3001`).
- `CLIENT_ORIGIN`: allowed browser origin for Socket.IO (default `http://localhost:5173`).
- `DATABASE_PATH`: SQLite database file path (default `./data/avalon.db`).

Keep secrets in `.env`, which is excluded from Git.
