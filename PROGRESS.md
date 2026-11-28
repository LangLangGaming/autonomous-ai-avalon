# PROJECT PROGRESS

**Project:** Autonomous AI Avalon  
**Specification:** `PROJECT_SPEC.md`  
**Current phase:** Phase 4 — Events and Persistence
**Overall status:** Awaiting user testing

---

## Phase status

| Phase | Description | Status |
|---|---|---|
| 1 | Development Foundation | Passed |
| 2 | Configuration, Roles and Balance Analyser | Passed |
| 3 | Complete Game Engine | Passed |
| 4 | Events and Persistence | Awaiting user testing |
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

**User manual test results:** User reported no errors to flag so far and approved proceeding. This does not imply the project is bug-free.

**Known limitations / incomplete work:**
- The configuration modules are not wired into an HTTP API or frontend match-creation screen; that interface is Phase 7.
- Configuration and balance analysis remain heuristic, not a mathematical guarantee of fairness.
- Role information is a per-player domain function, not yet integrated with agents or persisted private memories.
- No additional bugs are known from the automated tests; testing does not establish that the project is bug-free.

**Status:** Passed.

### Phase 3 — Complete Game Engine

**Implemented:**
- Provider-independent in-memory engine with encapsulated authoritative state and validated role assignment.
- Server-side state transitions for team proposal, voting, quest actions, assassination, and match completion.
- Leadership rotation, majority voting, five consecutive rejected-team limit, quest score tracking, and faction victory conditions.
- Quest team sizes and failure thresholds taken from the Phase 2 tables, including the 7+ player Quest 4 two-Fail threshold.
- Action validation for player/leader eligibility, phases, team composition, duplicate votes/actions, Good quest actions, and Assassin targeting.
- Public state snapshots and generated events omit role assignments and individual quest action identities; private role information remains a per-player request.
- Deterministic role shuffling can be injected for tests; production creation uses a cryptographic shuffle.

**Files created or modified:**
- `server/engine/actionValidator.js`
- `server/engine/gameEngine.js`
- `server/engine/gameState.js`
- `server/engine/rules.js`
- `server/tests/gameEngine.test.js`
- `README.md`
- `PROGRESS.md`

**Automated tests:** `npm test` — 3 test files passed, 39 tests passed, 0 failed. Engine coverage includes deterministic complete matches at all supported player counts.

**Build:** `npm run build` — passed.

**Manual tests required:**
- Start the application with `npm run dev`; confirm the Phase 1 frontend/backend connections still work.
- Use the `GameEngine` API described in README or run the focused engine tests to create a match, propose/vote on a team, submit quest actions, and inspect public state.
- Verify publicly returned state/events contain no role assignments.
- Exercise both assassination outcomes and the five-rejected-team ending.

**User manual test results:** User reported no errors and completed manual testing before approving Phase 4. The user explicitly cautioned that this does not mean the project is bug-free; additional issues may surface with the UI.

**Known limitations / incomplete work:**
- There is no HTTP action API, spectator UI, discussion phase, or agent integration; those are later phases.
- `getPlayerPrivateInformation(playerId)` is a domain-level helper, not an authenticated user endpoint. Future agent/API layers must restrict access to the matching player.
- No bugs are currently known from automated tests; this is not a claim that the project is bug-free.

**Status:** Passed.

### Phase 4 — Events and Persistence

**Implemented:**
- Ordered, idempotent SQLite migration runner and schema for matches, private player-role rows, generated events, public state snapshots, transcript entries, and FTS5 indexing.
- `MatchRepository` for transactional match creation, ordered event persistence, transcript writes, history search, public snapshots, and completed replay retrieval.
- Synchronous `EventBus` and `EventDispatcher`; events persist before optional Socket.IO room broadcast.
- Engine integration that publishes new public event envelopes and public-state snapshots without exposing role assignments.
- Public-event transcript formatting and parameterized/tokenized FTS5 query construction.
- Temporary development-only debug UI for creating mock matches, viewing test assignments, driving game actions, inspecting persistent logs, writing/searching transcript entries, and reviewing completed replay snapshots.
- Quest action controls allow Evil players to choose either Success or Fail while Good players remain limited to Success.
- Transcript search snippets display the author separately and highlight message matches without bracket characters.
- Debug endpoints are mounted only when `NODE_ENV` is not `production`.
- Backend binds to loopback by default so the temporary role-revealing debugger is not exposed to the LAN by default.
- Isolated persistence, migration, replay-after-reopen, search, redaction, event-dispatch, and debug-route tests.

**Files created or modified:**
- `server/database/database.js`
- `server/database/migrations/001_events_and_persistence.sql`
- `server/database/repositories/matchRepository.js`
- `server/events/eventBus.js`
- `server/events/eventDispatcher.js`
- `server/events/eventTypes.js`
- `server/events/publicEventText.js`
- `server/engine/gameEngine.js`
- `server/engine/matchService.js`
- `server/api/routes/debug.js`
- `server/index.js`
- `server/tests/persistence.test.js`
- `server/tests/foundation.test.js`
- `client/src/App.jsx`
- `client/index.html`
- `.env.example`
- `README.md`
- `PROGRESS.md`

**Automated tests:** `npm test` — 4 test files passed, 50 tests passed, 0 failed.

**Build:** `npm run build` — passed.

**Implementation smoke test:** The integrated browser loaded the debugger, created a persisted match, displayed role assignments only in the debug view, submitted a team proposal, and advanced through approval to quest actions. The backend health check, debug API, and Socket.IO polling handshake responded successfully.

**Manual tests required:**
- Start the app with `npm run dev`, open http://localhost:5173, and confirm backend, SQLite, and Socket.IO statuses.
- Create a mock match; drive team proposal, votes, quest actions, and a completed match in the temporary debugger.
- Confirm each action appears in the persistent event log and survives a server restart as a historical record.
- Add a transcript entry, search for words in it and in game events, and verify FTS5 results.
- Load a completed match replay and inspect the state snapshots/event sequence.
- Confirm private role assignments are clearly labeled as debug-only, absent from public snapshots/events/transcripts/replay, and debug API returns 404 with `NODE_ENV=production`.

**User manual test results:** Not yet confirmed.

**Known limitations / incomplete work:**
- Completed records and replay survive restarts, but live in-memory engine instances are not restored; an in-progress match cannot continue after a restart.
- The temporary debug UI exposes private roles for local testing and must not be deployed. Debug endpoints are disabled in production mode.
- The debug UI uses manual mock actions; autonomous agents, public conversation scheduling, and the final spectator UI belong to later phases.
- Event dispatch is synchronous with engine actions. A database/broadcast error is surfaced to the caller; persistent state does not yet support resuming an interrupted action.
- The debug UI previously disabled Success for Evil players despite engine support; both choices are now available, and the debug API regression test covers an Evil Success followed by an Evil Fail.
- Transcript search previously rendered the author again inside bracket-marked snippets; snippets now use message content with inline visual highlighting.
- No bugs are currently known from automated tests. The user has noted that additional issues may appear once the final UI and simulated matches are available.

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
| Keep authoritative game state in a private `GameEngine` field and expose role-free snapshots/events | Protects hidden assignments from public state consumers while keeping rules provider-independent | 2026-11-28 | `server/engine/gameEngine.js` |
| Inject a role shuffler for deterministic tests; use `node:crypto` shuffle by default | Enables reproducible unit tests without weakening normal game setup | 2026-11-28 | `server/engine/gameEngine.js` |
| Store role assignments separately from public match snapshots and transcript | Keeps private match data out of public match/event/replay APIs | 2026-11-28 | `server/database/migrations/001_events_and_persistence.sql`, repositories |
| Persist events and snapshots transactionally; build replay from ordered public snapshots/events | Makes history durable without storing authoritative private state in replay payloads | 2026-11-28 | `server/database/repositories/matchRepository.js` |
| Gate temporary role-revealing debugger endpoints outside production | Enables local testing/logging while avoiding accidental spectator/private-role exposure | 2026-11-28 | `server/api/routes/debug.js`, `server/index.js` |

## Known issues

| Issue | Severity | Affected phase | Status |
|---|---|---|---|
| Temporary debug UI reveals roles and must not be deployed | High | Phase 4 | Debug endpoints disabled under `NODE_ENV=production`; local-only |
| In-progress games are not restored after server restart | Medium | Phase 4 | Outstanding; only durable records and replay are available |
| Evil quest action choices in the debugger | Medium | Phase 4 | Fixed: Evil can now submit either Success or Fail; API regression test added |
| Transcript search duplicated author in bracketed snippets | Low | Phase 4 | Fixed: message-only snippets use inline visual match highlighting |
| Engine private-information lookup is not an authenticated player endpoint | Medium | Phase 3 / Phase 5 | Future agent/API layer must restrict access |
| Final configuration/spectator UI and agent communication are not implemented | Informational | Phase 7 | Deferred by scope |
| Manual testing for Phase 4 remains outstanding | Medium | Phase 4 | Awaiting user testing |

## User testing log

| Date | Phase | Test | Result | Notes |
|---|---|---|---|---|
| 2026-11-28 | Phase 1 | Manual testing completed | User reported no issues encountered | Does not imply the project is free of bugs |
| 2026-11-28 | Phase 2 | Manual console testing / review | User reported no errors to flag so far | User explicitly noted this does not establish that the project is bug-free |
| 2026-11-28 | Phase 3 | Manual engine testing | User reported no errors; approved Phase 4 | User reiterated that approval is not a claim of being bug-free |
| Pending | Phase 4 | Manual persistence/debug UI testing | Not yet confirmed | Awaiting user |
| 2026-11-29 | Phase 4 | Evil quest action controls | Automated regression coverage passes; user retest pending | Evil players can now choose Success or Fail in the debugger |

Only mark a manual test as passed after the user confirms it.

## Next authorised action

Wait for the user to complete Phase 4 manual testing and explicitly approve Phase 5. Do not start Phase 5 automatically.

**Important:** Completion of implementation and automated tests does not automatically mean completion of user testing.
