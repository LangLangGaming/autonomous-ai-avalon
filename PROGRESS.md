# PROJECT PROGRESS

**Project:** Autonomous AI Avalon  
**Specification:** `PROJECT_SPEC.md`  
**Current phase:** Phase 2 — Configuration, Roles and Balance Analyser  
**Overall status:** Awaiting user testing

---

## Phase status

| Phase | Description | Status |
|---|---|---|
| 1 | Development Foundation | Passed |
| 2 | Configuration, Roles and Balance Analyser | Awaiting user testing |
| 3 | Complete Game Engine | Not started |
| 4 | Events and Persistence | Not started |
| 5 | Agent Framework | Not started |
| 6 | Local AI Integration | Not started |
| 7 | Communication and Spectator UI | Not started |
| 8 | Experimental Infrastructure | Not started |

Statuses: Not started / In progress / Implemented / Awaiting user testing / Passed / Blocked.

## Phase details

### Phase 1 — Development Foundation

**Implemented:** React 19/Vite, Tailwind CSS 4, Express 5, Socket.IO, SQLite with `better-sqlite3`, Vitest, npm scripts, environment configuration, structured logging, and health check.

**Files created or modified:**
- `.env.example`, `.gitignore`, `package.json`, `package-lock.json`, `README.md`, `PROGRESS.md`, `vitest.config.js`
- `client/vite.config.js`, `client/src/App.jsx`, `client/src/index.css`, `client/package.json`
- `server/index.js`, `server/logger.js`, `server/api/routes/health.js`
- `server/database/database.js`, `server/tests/foundation.test.js`

**Automated verification:** 3 foundation tests passed; frontend build passed; HTTP, Socket.IO, SQLite, and browser connectivity were verified during implementation.

**User testing:** User reported completing Phase 1 manual testing with no issues encountered at that time. This is not a claim that the project is bug-free.

**Status:** Passed.

### Phase 2 — Configuration, Roles and Balance Analyser

**Implemented:**
- Role registry with supported role alignments, names, multiplicity defaults, and analysis metadata.
- Default faction distributions and quest team sizes/failure thresholds for 5–10 players.
- Default configuration factory and optional per-role multiplicity limits.
- Configuration validator for player count, role counts and alignment, distribution, unique roles, rules, required Merlin/Assassin, and quest-rule availability.
- Per-player private role-information generator for Merlin, Percival, Evil teammates, and Oberon.
- Separate heuristic balance analyser with `VALID`, `VALID WITH WARNINGS`, and `INVALID` results, metrics, and actionable warning explanations.
- Automated coverage for standard/custom compositions, all supported player counts, role interactions, invalid configurations, multiplicity, warning details, and private information.

**Files created or modified:**
- `server/engine/roles.js`
- `server/engine/roleInformation.js`
- `server/configuration/presets.js`
- `server/configuration/configurationValidator.js`
- `server/configuration/balanceAnalyser.js`
- `server/tests/configuration.test.js`
- `README.md`
- `PROGRESS.md`

**Automated tests:** `npm test` — 2 test files passed, 23 tests passed, 0 failed.

**Build:** `npm run build` — passed.

**Manual tests required:**
- Start the application with `npm run dev`; confirm the Phase 1 frontend/backend connections still work.
- Run example domain calls from README and review results for a standard configuration, a nonstandard valid configuration, and an invalid configuration.
- Inspect per-player role-information outputs and confirm they contain only the requested player's private view and the expected identities.
- Confirm balance warnings include clear explanations and suggested adjustments.

**User manual test results:** Not yet confirmed.

**Known limitations / incomplete work:**
- The configuration modules are not wired into an HTTP API or frontend match-creation screen; that interface is Phase 7.
- There is no game setup, random role assignment, victory enforcement, or match execution; these belong to later phases.
- Balance analysis is rule-based and heuristic, not a mathematical guarantee of fairness.
- Role information is a per-player domain function, not yet integrated with agents or persisted private memories.
- No additional bugs are known from the automated tests; testing does not establish that the project is bug-free.

**Status:** Awaiting user testing.

---

## Architectural decisions

| Decision | Reason | Date | Affected modules |
|---|---|---|---|
| Use npm workspaces with a root scripts package and `client/` workspace | One repository and common commands while preserving frontend/backend separation | 2026-11-28 | Root package, `client/` |
| Use Vite proxy routes for `/api` and `/socket.io` | Keeps browser communication on the frontend origin during development | 2026-11-28 | `client/vite.config.js` |
| Create SQLite data lazily and ignore database files from Git | Keeps runtime state out of source control while preserving restart persistence | 2026-11-28 | `server/database/database.js`, `.gitignore` |
| Keep Phase 1 implementation separate from game domains | Prevents foundation work from pulling later-phase functionality forward | 2026-11-28 | `server/` |
| Use role-count configurations and explicit default faction/quest tables | Supports configuration validation without hardcoding role compositions into game logic | 2026-11-28 | `server/configuration/`, `server/engine/roles.js` |
| Use optional `roleMultiplicity` caps with role-specific defaults | Special roles default to unique while allowing deliberate configuration overrides | 2026-11-28 | `server/configuration/configurationValidator.js` |
| Generate role information for one requested player per call | Reduces the chance of exposing an aggregate map of hidden information | 2026-11-28 | `server/engine/roleInformation.js` |

## Known issues

| Issue | Severity | Affected phase | Status |
|---|---|---|---|
| No configuration API or match-creation UI | Informational | Phase 2 / Phase 7 | Deferred by scope |
| No game engine, role assignment execution, agent system, or victory enforcement | Informational | Later phases | Not implemented |
| Manual testing for Phase 2 remains outstanding | Medium | Phase 2 | Awaiting user testing |

## User testing log

| Date | Phase | Test | Result | Notes |
|---|---|---|---|---|
| 2026-11-28 | Phase 1 | Manual testing completed | User reported no issues encountered | Does not imply the project is free of bugs |
| Pending | Phase 2 | Manual testing | Not yet confirmed | Awaiting user |

Only mark a manual test as passed after the user confirms it.

## Next authorised action

Wait for the user to complete Phase 2 manual testing and explicitly approve Phase 3. Do not start Phase 3 automatically.

**Important:** Completion of implementation and automated tests does not automatically mean completion of user testing.
