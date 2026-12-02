# PROJECT PROGRESS

**Project:** Autonomous AI Avalon  
**Specification:** `PROJECT_SPEC.md`  
**Current phase:** Phase 6 — Local AI Integration
**Overall status:** Awaiting user testing

---

## Phase status

| Phase | Description | Status |
|---|---|---|
| 1 | Development Foundation | Passed |
| 2 | Configuration, Roles and Balance Analyser | Passed |
| 3 | Complete Game Engine | Passed |
| 4 | Events and Persistence | Passed |
| 5 | Agent Framework | Passed |
| 6 | Local AI Integration | Awaiting user testing |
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

**Status:** Passed.

### Phase 6 — Local AI Integration

**Implemented:**
- Provider abstraction with normalized model generation and structured provider errors.
- Ollama chat provider using `OLLAMA_BASE_URL` and `OLLAMA_TIMEOUT_MS`, with mocked-fetch test support.
- Ollama response normalization for both native `tool_calls` arrays and JSON tool calls returned in `message.content`, including fenced JSON and string-encoded arguments.
- Model registry with provider/model registration and per-agent assignments.
- Bounded inference queue with configurable concurrency and queue limits.
- Usage tracker for calls, prompt/completion/total tokens, duration, failures, and substitutions.
- `LlmAgent` adapter that uses private/public observations and the existing shared tool definitions.
- Phase 6 `updateMemory` tool writes free-form natural-language notes to only the calling agent's private memory, keeping category, confidence, and evidence references in validated metadata.
- Agents receive their own prior memory updates in subsequent observations; observation and authoritative game state remain read-only through this tool.
- The LLM monitor presents AI-authored private notes in readable natural language, with category, confidence, and evidence references shown separately; structured observations remain available to the model and debug export.
- Prompt guidance requests concise notes when new evidence appears and directs the Assassin to target its provided `merlinPlayerId`, never a known Evil teammate.
- Temporary per-match debug JSON export includes persisted snapshots/events/transcript, private assignments and provider records, plus live agent observations/memory when available.
- Default provider usage trackers and model assignment snapshots are scoped per match so separate match exports do not blend their diagnostics.
- Explicit phase-specific `LLM_SYSTEM_PROMPT` explaining when and how to use each validated game tool.
- Serialized asynchronous scheduler wake-ups, with per-proposal/per-quest tracking of successfully submitted actions to prevent duplicate action errors.
- Debug monitor disclosure of the actual system prompt and a summary of the per-request observation/tool inputs.
- `LlmAgentMatchService` integration with the existing `MatchService`, `EventBus`, and asynchronous scheduler.
- Existing mock-agent matches remain available and unchanged.
- SQLite provider migration and repository APIs for provider assignments, usage, and failures.
- Debug-only LLM match creation, inspection, stop, and persisted usage controls.
- Temporary debugger UI for choosing an Ollama model, starting/stopping a match, and viewing live phase, queue, usage, and provider-error summaries.
- Environment examples and README domain usage documentation.

**Files created or modified:**
- `server/providers/providerInterface.js`
- `server/providers/ollamaProvider.js`
- `server/providers/modelRegistry.js`
- `server/providers/inferenceQueue.js`
- `server/providers/usageTracker.js`
- `server/agents/llmAgent.js`
- `server/agents/agentMemory.js`
- `server/agents/observationBuilder.js`
- `server/agents/toolRegistry.js`
- `server/agents/llmAgentMatchService.js`
- `server/agents/agentScheduler.js`
- `server/api/routes/debug.js`
- `server/database/repositories/matchRepository.js`
- `server/database/migrations/002_provider_usage.sql`
- `server/tests/providerIntegration.test.js`
- `server/tests/agentFramework.test.js`
- `server/tests/persistence.test.js`
- `client/src/App.jsx`
- `PROJECT_SPEC.md`
- `.env.example`
- `README.md`
- `PROGRESS.md`

**Automated verification:** `npm test` — 6 test files passed, 74 tests passed, 0 failed.

**Build:** `npm run build` — passed.

**Implementation smoke test:** The backend started, `/api/health` returned HTTP 200 with SQLite connected, and the build completed successfully.

**Manual tests required:**
- Start Ollama and confirm the configured model is installed.
- Set `OLLAMA_BASE_URL`, `OLLAMA_TIMEOUT_MS`, and `INFERENCE_CONCURRENCY`, then start the application.
- Run an LLM-agent match from the debug API with a valid Ollama model.
- Confirm agent assignments expose the requested provider and model for each agent.
- Confirm per-agent usage includes calls and token/duration totals.
- Confirm provider failures return structured status and do not silently replace the configured model.
- Confirm the inference queue remains bounded under concurrent agents.
- Confirm malformed or unavailable Ollama responses leave the match safely stopped or waiting rather than crashing the server.
- Confirm mock-agent matches still finish for 5–10 players.
- Confirm provider assignments and usage survive a server restart as persisted records.
- Confirm provider/private/debug data is still absent from public spectator or replay payloads.
- Download a debug JSON export for an LLM match; confirm match history, assignments, provider status, and active observations/memory are present, and keep the sensitive file private.
- Ask an LLM agent to save a free-form English memory note; verify note text and category/confidence/evidence metadata remain separate and only that agent's later observation includes the note.
- Submit malformed memory arguments and extra game-state fields; confirm they are rejected without changing game state or another agent's memory.

**User manual test results:** Not yet confirmed.

**Known limitations / incomplete work:**
- Phase 5 stored isolated observations but did not expose an update-memory content API; this Phase 6 refinement adds private natural-language notes without replacing observation storage.
- Debug JSON exports deliberately include private roles and agent observations for local diagnosis; do not share these files publicly.
- Phase 6 provides domain-level and debug-route LLM matching; it does not implement the final model-assignment spectator UI or dynamic conversation.
- Real Ollama inference accuracy and model tool-call formatting depend on the selected model and Ollama version.
- Provider usage is persisted when the Phase 6 status/persistence controls run; live usage telemetry is in-memory until explicitly persisted.
- The provider fallback policy records failures; it does not automatically substitute a model.
- Public transcript remains absent from LLM observations until the communication phase.
- An Ollama provider failure prevents that agent from acting, but the match remains bounded and safely observable.
- The final Phase 6 user manual test remains outstanding.

**Status:** Awaiting user testing.

### Phase 5 — Agent Framework

**Implemented:**
- Independent `MockAgent` instances with isolated per-agent private memories.
- Observation builder for public state, public events/transcript, and one requested player's private role information.
- Shared frozen tool definitions for proposal, voting, quest action, and assassination tools.
- Server-side tool validation for phase, arguments, agent identity, and engine-side action rules.
- Per-agent and per-match tool execution limits.
- Event-driven agent scheduler with bounded reasoning cycles and explicit silence support.
- Provider-independent deterministic mock agents capable of playing 5–10 player matches.
- `MockAgentMatchService` integration with the existing `MatchService`, `EventBus`, and `GameEngine`.
- Temporary debug API and UI controls for starting, inspecting, and stopping mock-agent matches.

**Files created or modified:**
- `server/agents/agentMemory.js`
- `server/agents/observationBuilder.js`
- `server/agents/toolRegistry.js`
- `server/agents/mockAgent.js`
- `server/agents/agentScheduler.js`
- `server/agents/mockAgentMatchService.js`
- `server/tests/agentFramework.test.js`
- `server/api/routes/debug.js`
- `server/index.js`
- `client/src/App.jsx`
- `README.md`
- `PROGRESS.md`

**Automated verification:** `npm test` — 5 test files passed, 59 tests passed, 0 failed.

**Build:** `npm run build` — passed.

**Manual tests required:**
- Run the application and confirm existing foundation/debug UI behavior remains unchanged.
- Run the mock-agent domain example or focused Vitest suite for a 5-player match.
- Open the temporary debugger and run a mock-agent match for 5–10 players.
- Inspect the Mock-agent inspection panel for cycles, wake-ups, tool counts, and private observations.
- Stop a mock scheduler and confirm subsequent agent status remains visible.
- Repeat mock-agent match creation for 6–10 players and confirm matches finish.
- Inspect agent observations and verify each contains only the matching player's private role information.
- Inspect two agent memories and verify they remain isolated.
- Exercise a silent mock agent and verify it makes no tool calls.
- Verify a tool call with invalid arguments or the wrong phase is rejected.
- Verify reasoning/tool limits stop an agent or match instead of continuing indefinitely.

**User manual test results:** User reported completed and approved proceeding to Phase 6.

**Known limitations / incomplete work:**
- No LLM/Ollama provider or model registry is implemented; these are Phase 6 scope.
- No HTTP agent APIs or final agent/spectator scheduling UI are implemented; these are later phases.
- Silent agents can intentionally stop participating, so a completely silent match will not progress.
- Mock-agent policy is deterministic and heuristic rather than strategic AI.
- Public transcript entries are not yet attached to the observation builder by the scheduler; future communication phases must supply the public transcript.
- The scheduler remains provider-independent and is not restored across server restarts.

**Status:** Passed.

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
| Use independent agent memory and a shared, server-validated tool registry | Keeps private observations isolated while enforcing identical tool interfaces and server-side limits | 2026-11-29 | `server/agents/` |
| Schedule mock-agent reasoning from existing game EventBus events | Connects agents to game phases without embedding provider or UI concerns in the engine | 2026-11-29 | `server/agents/agentScheduler.js`, `server/agents/mockAgentMatchService.js` |
| Integrate Ollama through a provider abstraction and bounded async inference queue | Keeps model-specific behavior isolated while retaining mock agents and server-validated tools | 2026-11-30 | `server/providers/`, `server/agents/llmAgent.js`, `server/agents/agentScheduler.js` |

## Known issues

| Issue | Severity | Affected phase | Status |
|---|---|---|---|
| Temporary debug UI reveals roles and must not be deployed | High | Phase 4 | Debug endpoints disabled under `NODE_ENV=production`; local-only |
| In-progress games are not restored after server restart | Medium | Phase 4 | Outstanding; only durable records and replay are available |
| Evil quest action choices in the debugger | Medium | Phase 4 | Fixed: Evil can now submit either Success or Fail; API regression test added |
| Transcript search duplicated author in bracketed snippets | Low | Phase 4 | Fixed: message-only snippets use inline visual match highlighting |
| Engine private-information lookup is not an authenticated player endpoint | Medium | Phase 3 / Phase 5 | Future agent/API layer must restrict access |
| Final configuration/spectator UI and agent communication are not implemented | Informational | Phase 7 | Deferred by scope |
| Phase 6 manual testing remains outstanding | Medium | Phase 6 | Awaiting user testing |
| Silent agents deliberately make no tool calls | Informational | Phase 5 | A completely silent match cannot progress; configurable limits prevent runaway execution |
| Mock-agent communication uses no public transcript in observations | Informational | Phase 5 / Phase 7 | Public communication is deferred to the later communication phase |
| Ollama tool-call formatting and local-model behavior vary by model | Medium | Phase 6 | Automated mocked-provider tests pass; real Ollama behavior requires manual testing |
| Ollama models may return JSON tool calls in message content | High | Phase 6 | Fixed: `OllamaProvider` now parses direct JSON, fenced JSON, and JSON embedded in content; live 5-player `qwen2.5-coder:7b` smoke test progressed through proposal/voting into quest actions |
| Assassin selected a known Evil teammate despite receiving Merlin's exact identity | Medium | Phase 6 | Supplied debug export confirms Agent 3 knew Agent 5 was Merlin but targeted Agent 4, its known Evil teammate; prompt guidance now explicitly prioritizes the provided Merlin identity. Verify with a real Ollama match |
| Random LLM match freezes after a silent, malformed, or invalid response | High | Phase 6 | Fixed: the agent scheduler retries the current phase every 3 seconds when no legal tool call executes; retry state is reported to the UI |
| Concurrent scheduler wake-ups can duplicate actions and submit stale phase actions | High | Phase 6 | Fixed: async processing is serialized; successfully submitted votes and quest actions are tracked per current proposal/quest |
| System prompt was not visible from the debugger and gave limited phase guidance | Medium | Phase 6 | Fixed: phase-specific prompt is exposed in the LLM monitor disclosure; requests include the prompt, each agent's observation, and shared validated tools |
| Saved match list becomes too long | Low | Phase 4 / Phase 6 | Fixed: the temporary debugger now provides a confirmed clear-all action that stops active agents and deletes all persisted match records |
| Phase 6 provider usage persistence requires status/persistence controls | Informational | Phase 6 | Live usage is in memory; repository APIs persist on explicit status synchronization |

## User testing log

| Date | Phase | Test | Result | Notes |
|---|---|---|---|---|
| 2026-11-28 | Phase 1 | Manual testing completed | User reported no issues encountered | Does not imply the project is free of bugs |
| 2026-11-28 | Phase 2 | Manual console testing / review | User reported no errors to flag so far | User explicitly noted this does not establish that the project is bug-free |
| 2026-11-28 | Phase 3 | Manual engine testing | User reported no errors; approved Phase 4 | User reiterated that approval is not a claim of being bug-free |
| 2026-11-29 | Phase 4 | Manual persistence/debug UI testing | User reported completed | User approved proceeding to Phase 5 |
| 2026-11-29 | Phase 4 | Evil quest action controls | Automated regression coverage passes; user approval recorded | Evil players can now choose Success or Fail in the debugger |
| 2026-11-30 | Phase 5 | Agent framework manual testing | User reported completed | User approved proceeding to Phase 6 |
| 2026-12-01 | Phase 6 | Ollama frozen-match diagnosis / live smoke test | Implementation fix verified | Real `qwen2.5-coder:7b` 5-player match advanced from team proposal through voting into quest actions; all five agents received observations and usage; final manual approval remains pending |
| 2026-12-01 | Phase 6 | Random freeze diagnosis and retry recovery | Automated verification passed | Queue limit is not the cause; silent, malformed, or invalid agent responses can leave a phase without a legal tool action, now retried every 3 seconds |
| 2026-12-01 | Phase 4 / Phase 6 | Saved-match clearing | Automated verification passed | Debug UI and API can stop active agents and delete individual or all persisted matches |
| 2026-12-02 | Phase 6 | Duplicate/stale agent action diagnosis and system prompt visibility | Automated verification passed | Serialized async scheduler wake-ups; successful vote/quest submissions are tracked to prevent repeats; phase-specific system prompt is now visible in the debugger |
| 2026-12-02 | Phase 6 | Agent notes readability and failed assassination diagnosis | Automated verification passed: 74 tests, client build, and diff check | Export shows the Assassin recorded Merlin's identity but targeted its known Evil teammate; monitor now displays private AI notes as plain text and the prompt directs the Assassin to target the known Merlin. Real Ollama behavior and user manual testing remain unconfirmed |
| Pending | Phase 6 | Local AI integration manual testing | Not yet confirmed | Awaiting user |

Only mark a manual test as passed after the user confirms it.

## Next authorised action

Wait for the user to complete Phase 6 manual testing and explicitly approve Phase 7. Do not start Phase 7 automatically.

**Important:** Completion of implementation and automated tests does not automatically mean completion of user testing.
