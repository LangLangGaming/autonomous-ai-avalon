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

Only Phase 1 development foundation functionality is implemented.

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

Run all automated foundation tests:

```powershell
npm test
```

Run focused suites:

```powershell
npm run test:server
npm run build
```

## Environment variables

- `PORT`: Express and Socket.IO port (default `3001`).
- `CLIENT_ORIGIN`: allowed browser origin for Socket.IO (default `http://localhost:5173`).
- `DATABASE_PATH`: SQLite database file path (default `./data/avalon.db`).

Keep secrets in `.env`, which is excluded from Git.
