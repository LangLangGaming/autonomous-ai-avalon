# PROJECT SPECIFICATION
## Autonomous AI Avalon — Master Development Specification

**Document:** `PROJECT_SPEC.md`  
**Purpose:** Authoritative technical and functional specification  
**Development method:** Incremental, phase-based implementation with human testing and approval

---

# 1. PROJECT OBJECTIVE

Build a configurable, autonomous multi-agent implementation of The Resistance: Avalon.

The platform will eventually allow five or more AI agents, potentially using five different AI model families, to compete in social deduction matches.

The experiment aims to evaluate:

- Deductive reasoning.
- Deception and strategic concealment.
- Persuasion and argumentation.
- Memory and historical evidence retrieval.
- Adaptability to new information.
- Team selection and voting.
- Strategic consistency.
- Performance across different roles.

This is not a simple chatbot game. It must be a shared, persistent, event-driven environment in which agents independently observe, reason, communicate, investigate, and act.

The application must also support a human spectator who can observe matches in real time without participating.

**Primary architectural principle:** The game engine, agent framework, model-provider layer, and spectator interface must remain independent.

---

# 2. MANDATORY TECHNOLOGY STACK

These technologies are fixed. Do not substitute them or introduce competing frameworks without explicit approval.

| Component | Technology |
|---|---|
| Language | JavaScript, ES modules |
| Runtime | Node.js 26 LTS |
| Package manager | npm |
| Frontend | React 19 |
| Frontend build tool | Vite |
| Styling | Tailwind CSS 4 |
| Backend | Express 5 |
| Real-time communication | Socket.IO |
| Database | SQLite |
| SQLite driver | better-sqlite3 |
| Historical search | SQLite FTS5 |
| Local AI inference | Ollama |
| Testing | Vitest |
| Icons | Lucide React |
| Version control | Git |

Use one repository with separate `client/` and `server/` directories.

Do not introduce TypeScript, Next.js, Firebase, Redis, PostgreSQL, Docker, or external agent frameworks without explicit permission.

Use npm scripts for starting the frontend, backend, and tests.

Keep environment variables and secrets outside source control.

---

# 3. DEVELOPMENT WORKFLOW

Development is divided into eight phases.

**Copilot must implement only the phase explicitly authorised by the user.**

At the end of every phase:

1. Run the relevant automated tests.
2. Fix failures introduced by the implementation.
3. Provide the user with manual testing instructions.
4. Report completed files and functionality.
5. Document known limitations and outstanding issues.
6. Update `PROGRESS.md`.
7. Stop and wait for the user's explicit approval.

Do not automatically proceed to another phase.

Do not mark a feature complete merely because its code has been written. It must pass its applicable tests.

The user is responsible for manually testing the application and approving progression.

If a test cannot be executed because of missing hardware, software, services, or configuration, report that limitation honestly.

---

# 4. CONFIGURABLE AVALON GAME ENGINE

The game engine must support configurable matches from 5 to 10 players.

Do not hardcode individual role compositions into the game logic.

Instead, the engine receives a validated match configuration and constructs the game from it.

## 4.1 Supported roles

### Good

- Merlin.
- Percival.
- Loyal Servant of Arthur.

### Evil

- Assassin.
- Morgana.
- Mordred.
- Minion of Mordred.
- Oberon.

The architecture should permit future expansion.

## 4.2 Configurable role composition

The user must be able to select:

- Number of players.
- Number of Good players.
- Number of Evil players.
- Number of each available role.
- Optional rules affecting role information and victory conditions.

Every player receives exactly one role.

Special roles should have configurable multiplicity constraints. By default, Merlin, Percival, Assassin, Morgana, Mordred, and Oberon are unique roles. Loyal Servants and ordinary Minions may be repeated.

A custom configuration must not be rejected merely because it differs from a traditional preset.

For example, the following five-player configuration must be supported:

**Good:**
- Merlin × 1
- Percival × 1
- Loyal Servant × 1

**Evil:**
- Assassin × 1
- Morgana × 1

A different five-player configuration may replace Morgana with Mordred, or include both while reducing other roles accordingly.

The user must be able to experiment with these configurations.

## 4.3 Default team distribution

Use standard Avalon Good/Evil distributions as the default:

| Players | Good | Evil |
|---:|---:|---:|
| 5 | 3 | 2 |
| 6 | 4 | 2 |
| 7 | 4 | 3 |
| 8 | 5 | 3 |
| 9 | 6 | 3 |
| 10 | 6 | 4 |

Allow advanced configuration to override this distribution.

Any nonstandard distribution must produce an appropriate warning.

## 4.4 Quest team sizes

Use the standard team-size chart:

| Players | Quest 1 | Quest 2 | Quest 3 | Quest 4 | Quest 5 |
|---:|---:|---:|---:|---:|---:|
| 5 | 2 | 3 | 2 | 3 | 3 |
| 6 | 2 | 3 | 4 | 3 | 4 |
| 7 | 2 | 3 | 3 | 4 | 4 |
| 8 | 3 | 4 | 4 | 5 | 5 |
| 9 | 3 | 4 | 4 | 5 | 5 |
| 10 | 3 | 4 | 4 | 5 | 5 |

Quest 4 requires two Fail submissions to fail in games with seven or more players.

All other quests require one Fail submission.

## 4.5 Role information rules

Generate private information from the actual roles selected in the match.

Implement the following standard interactions:

- Merlin knows Evil players except Mordred and Oberon.
- Percival sees Merlin and Morgana as possible Merlin identities. If only Merlin is present, Percival identifies Merlin.
- Morgana appears to Percival as Merlin.
- Evil players know their fellow Evil players, except Oberon.
- Oberon is not revealed to other Evil players and does not receive their identities.
- Evil players normally know Merlin's identity through their information, subject to the standard information rules.
- Loyal Servants receive no special role information.

Do not hardcode information distribution around a particular preset.

Create an independently testable role-information generator.

The generator must never expose hidden information to the public transcript, other agents, or spectator endpoints.

## 4.6 Victory conditions

Implement:

- Three failed quests: Evil wins.
- Three successful quests: Assassin receives the final assassination attempt if the assassination rule is enabled.
- Correct identification of Merlin: Evil wins.
- Incorrect identification: Good wins.
- Five consecutive rejected teams: Evil wins.

The assassination rule must be configurable, but enabled by default.

If disabled, three successful quests immediately give Good victory.

All victory conditions must be enforced by the game engine.

---

# 5. ROLE CONFIGURATION VALIDATOR AND BALANCE ANALYSER

This is a core feature, not a decorative interface.

Build two separate systems:

1. **Configuration validator:** Determines whether a configuration is technically and logically legal.
2. **Balance analyser:** Evaluates whether a legal configuration has potentially problematic strategic characteristics.

Do not confuse the two.

## 5.1 Configuration validation

The validator must check:

- Player count is between 5 and 10.
- Exactly one role is assigned to each player.
- Good and Evil role totals match the selected distribution.
- Role alignment is correct.
- Special-role multiplicity constraints are respected.
- Required roles are present when required by enabled victory rules.
- No unsupported role interactions exist.
- Quest team sizes and failure thresholds are defined for the player count.
- The resulting configuration can be instantiated by the engine.

Invalid configurations must be rejected with a clear explanation.

Never silently change the user's selections to make a configuration valid.

## 5.2 Balance analyser

The analyser must inspect:

- Good/Evil numerical distribution.
- Number of information-bearing Good roles.
- Number of Evil information-disrupting roles.
- Whether Merlin is present.
- Whether Percival is present.
- Whether Morgana is present.
- Whether Mordred is present.
- Whether Oberon is present.
- Whether Assassin is present.
- Number of ordinary Good and Evil players.
- Enabled special rules.
- Player count and quest structure.

It should identify meaningful interactions, including:

- Merlin's information advantage and Mordred's concealment.
- Percival's uncertainty and Morgana's deception.
- Oberon's information isolation.
- Multiple Evil roles with information-disruption effects.
- Too many or too few information-bearing roles relative to player count.
- Unusual Good/Evil numerical distributions.
- Configurations that may be disproportionately difficult for one faction.

## 5.3 Result categories

Return one of three outcomes:

**VALID**
- Configuration is supported.
- No known major balance concern detected.

**VALID WITH WARNINGS**
- Configuration is technically playable.
- Potential balance concerns exist.
- Explain each concern and its likely effect.

**INVALID**
- Configuration violates an engine rule or cannot be instantiated.
- Explain precisely why.

The analyser must not arbitrarily prohibit a configuration just because it is unconventional.

A legal five-player match containing Merlin, Percival, Mordred, Morgana, and Assassin must remain selectable.

## 5.4 Explainability

Every warning must contain:

- Warning identifier.
- Severity.
- Relevant roles or settings.
- Explanation.
- Potential gameplay consequence.
- Suggested adjustment, where appropriate.

Do not present subjective strategic judgements as mathematical facts.

Do not claim that a configuration is perfectly balanced.

The analyser is initially rule-based and heuristic.

Its recommendations may be refined using actual tournament data in the future.

## 5.5 Balance analysis testing

Create tests for:

- Standard five-player composition.
- Five-player Merlin/Percival/Morgana configuration.
- Five-player Merlin/Percival/Mordred configuration.
- Five-player configuration containing both Morgana and Mordred.
- Seven-player expanded-role composition.
- Configurations without Merlin.
- Configurations without Percival.
- Configurations with Oberon.
- Nonstandard Good/Evil distributions.
- Duplicate special roles.
- Invalid role alignments.
- Incorrect role totals.
- Missing required Assassin when assassination is enabled.
- Valid but unconventional compositions.
- Warning generation and explanation accuracy.

The balance analyser must be testable without launching the frontend or an LLM.

---

# 6. CONFIGURATION INTERFACE

Eventually, provide a match-creation screen.

The user should be able to:

1. Select player count.
2. View the default Good/Evil distribution.
3. Change the distribution through advanced settings.
4. Add or remove individual roles.
5. View the current Good/Evil totals.
6. See validation results immediately.
7. See balance warnings before starting.
8. Save and reuse configurations.
9. Start a match only when the configuration is valid.

Do not automatically alter the selected roles.

Use Tailwind CSS 4 and React for the interface.

Keep configuration validation and balance analysis in the backend/domain layer. The frontend displays results; it must not independently implement authoritative rules.

---

# 7. BACKEND ARCHITECTURE

Use modular JavaScript.

Suggested structure:

```text
server/
├── engine/
│   ├── gameEngine.js
│   ├── gameState.js
│   ├── rules.js
│   ├── roles.js
│   ├── roleInformation.js
│   ├── phaseManager.js
│   └── actionValidator.js
│
├── configuration/
│   ├── configurationValidator.js
│   ├── balanceAnalyser.js
│   └── presets.js
│
├── agents/
│   ├── agent.js
│   ├── agentManager.js
│   ├── agentScheduler.js
│   ├── agentMemory.js
│   ├── observationBuilder.js
│   └── toolRegistry.js
│
├── providers/
│   ├── providerInterface.js
│   ├── ollamaProvider.js
│   └── modelRegistry.js
│
├── events/
│   ├── eventBus.js
│   ├── eventTypes.js
│   └── eventDispatcher.js
│
├── communication/
│   ├── messageManager.js
│   └── conversationScheduler.js
│
├── database/
│   ├── database.js
│   ├── migrations/
│   └── repositories/
│
├── api/
│   ├── routes/
│   └── websocket.js
│
└── index.js
```

Adapt the structure if needed, but maintain clear separation of responsibilities.

The game engine must be independent of all LLM providers.

---

# 8. SHARED ENVIRONMENT AND MEMORY

All agents inhabit one authoritative shared environment.

Maintain four distinct information systems:

### Authoritative state

Contains roles, player identities, phases, proposals, votes, quest outcomes, and victory conditions.

Only the game engine can modify it.

### Public transcript

Persist every public statement and relevant public event.

Never discard historical messages.

### Private agent memory

Each agent has independent persistent memory containing:

- Suspicions.
- Trust assessments.
- Contradictions.
- Strategic theories.
- Confidence levels.
- Historical evidence references.
- Changes in beliefs.

Memory notes may be written in ordinary natural-language text. Store category, confidence, and evidence references as separate structured metadata; do not require memory content itself to be JSON. Agents should add concise private notes when new evidence changes their assessment, citing event sequence references where applicable. These notes are readable summaries, not a demand to expose hidden chain-of-thought. Keep machine-readable observations for model input and debugging; show the agent-authored notes as plain text in the monitor.

Agents must never access another agent's private memory.

### Immediate observation

Construct relevant per-agent context containing permitted game information, private role information, relevant recent messages, historical evidence, private memory, the triggering event, and available actions.

Do not send the entire transcript on every model call.

Use SQLite FTS5 for historical retrieval.

Historical records are the source of truth. AI-generated summaries are interpretations.

---

# 9. AUTONOMOUS AGENT SYSTEM

Every player must have an independent agent instance with:

- Unique identity.
- Role.
- Model assignment.
- Private memory.
- Independent reasoning cycles.
- Event subscriptions.
- Tool access.
- Configurable inference budget.

Use event-driven autonomy.

Agents wake in response to relevant events such as:

- Direct accusations.
- Contradictions.
- New team proposals.
- Voting results.
- Quest results.
- Important messages.
- Phase transitions.
- Investigation results.
- Scheduled reflections.

After waking, agents decide whether to investigate, speak, respond, update memory, propose teams, vote, submit quest actions, or remain silent.

Silence is a valid action.

Do not force agents to respond to every event.

Use asynchronous agent scheduling and a configurable local inference queue.

Each reasoning cycle must have limits for tool calls, tokens, timeouts, retries, and cancellation.

---

# 10. COMMUNICATION

Support dynamic public discussion:

- Accusations.
- Defences.
- Questions.
- Replies.
- Contradictions.
- Persuasion.
- Alliances.
- Changes of opinion.
- Silence.
- Priority responses.

Do not enforce a fixed speaking order.

Implement a conversation scheduler to control message ordering, cooldowns, priorities, and message limits.

Prevent unlimited simultaneous messages.

All public messages must pass through server-side validation and be persisted.

---

# 11. SHARED AGENT TOOLS

All agents must receive the same tool definitions and capabilities.

Implement:

| Tool | Purpose |
|---|---|
| `view_game_state()` | View permitted game information |
| `search_game_history(query)` | Search public history |
| `inspect_player(player_id)` | Inspect public player information |
| `update_memory(content, category, confidence, evidence_refs)` | Update own private memory |
| `send_message(content, reply_to)` | Publish a public statement |
| `propose_team(player_ids)` | Propose a team when leader |
| `submit_vote(approve)` | Vote on a team |
| `submit_quest_action(action)` | Submit a quest action |
| `submit_assassination(target_id)` | Make the final assassination attempt |
| `remain_silent()` | Finish a reasoning cycle silently |

Tool permissions depend on role eligibility and game phase, not model identity.

The server validates every call.

Agents cannot directly modify game state or access another agent's private data.
Memory updates write only to the calling agent's private memory and cannot alter observations or authoritative state.

---

# 12. MODEL PROVIDER ABSTRACTION

Create a provider interface:

```javascript
class ModelProvider {
    async generate(messages, tools, options) {
        // Provider-specific implementation
    }
}
```

Implement Ollama first.

Prepare for future integrations with:

- Google Gemini.
- OpenAI.
- Anthropic.
- Groq.
- OpenRouter.
- Cloudflare Workers AI.

Create a model registry mapping each agent to its provider, model identifier, configuration, and inference budget.

Handle timeouts, rate limits, malformed outputs, retries, failures, and optional fallbacks.

Never silently substitute a model.

Record all provider failures and substitutions.

---

# 13. EXPERIMENTAL FAIRNESS

All agents receive:

- Identical agent instructions.
- Identical tool definitions.
- Identical permissions.
- Identical memory mechanisms.
- Identical historical retrieval capabilities.
- Equivalent inference budgets.
- Equivalent discussion opportunities.
- Equivalent message limits.
- Comparable generation settings where possible.

Different private role information is legitimate and necessary.

Record:

- Match ID and random seed.
- Role assignments.
- Model and provider assignments.
- Model versions.
- Prompt versions.
- Tool definitions.
- Generation settings.
- Inference usage.
- Public messages.
- Tool calls.
- Votes.
- Team proposals.
- Quest outcomes.
- Provider failures and fallbacks.
- Final results.

Support JSON export, repeated matches, role rotation, model rotation, and future tournament statistics.

One match must never be treated as sufficient evidence of model superiority.

---

# 14. DATABASE

Use SQLite with better-sqlite3 and FTS5.

Persist:

- Matches.
- Players and roles.
- Match configurations.
- Model assignments.
- Game events.
- Public messages.
- Votes.
- Team proposals.
- Quest submissions and outcomes.
- Private memories.
- Tool calls.
- Provider usage.
- Match results.

Use migrations, foreign keys, indexes, and transactions.

Keep private agent information separate from public records.

Do not expose hidden information through spectator endpoints.

---

# 15. SPECTATOR INTERFACE

Build a responsive dark-themed React interface using Tailwind CSS 4.

Display:

### Player panel
- Player identity.
- Assigned model.
- Public status.
- Current activity.
- Leader indicator.
- Hidden roles concealed during live matches.

### Discussion
- Live public messages.
- Speaker identities.
- Timestamps.
- Replies.
- Event markers.

### Game status
- Current phase.
- Quest number.
- Leader.
- Proposed team.
- Voting status.
- Quest results.
- Rejected-team count.
- Score.

### Match creation
- Player count.
- Good/Evil distribution.
- Individual role selection.
- Validation results.
- Balance warnings.
- Saved configurations.

### Controls
- Create and start.
- Pause and resume.
- Stop safely.
- Historical matches.
- Replay.
- Model assignments.
- Inference settings.
- Post-match role reveal.

Use Socket.IO for live updates.

The frontend must never determine authoritative game outcomes.

---

# 16. SECURITY AND RELIABILITY

Treat all model output as untrusted.

- Never execute generated code.
- Never allow agents to modify game state directly.
- Validate all actions server-side.
- Protect API keys through environment variables.
- Never commit secrets.
- Handle malformed responses.
- Prevent one malfunctioning agent from crashing a match.
- Separate public and private information.
- Use structured logs with match, agent, and event identifiers.

---

# 17. TESTING REQUIREMENTS

Use Vitest.

Testing must be incremental.

Each subsystem should have isolated unit tests before integration.

### Engine tests

Test role assignment, role information, player counts, team sizes, phase transitions, votes, quests, victory conditions, invalid actions, and configuration loading.

### Configuration tests

Test all supported player counts, role compositions, invalid combinations, custom distributions, warnings, and saved configurations.

### Agent tests

Test independent instances, memory isolation, equal tool capabilities, event wake-ups, silence, timeouts, and invalid responses.

### Provider tests

Test provider interface behaviour using mocked responses. Do not require an internet connection for ordinary unit tests.

### Integration tests

Run complete mock-agent matches without Ollama.

Later, run local-model matches.

Verify persistence, real-time updates, and replay.

---

# 18. IMPLEMENTATION PHASES AND ACCEPTANCE CRITERIA

## PHASE 1 — DEVELOPMENT FOUNDATION

Implement:

- Repository inspection.
- React/Vite frontend.
- Tailwind CSS 4.
- Express backend.
- Socket.IO connection.
- SQLite setup.
- better-sqlite3.
- Vitest configuration.
- npm scripts.
- Environment configuration.
- Basic logging.
- Health-check endpoint.

Acceptance criteria:

- Frontend starts.
- Backend starts.
- Tailwind styles render.
- Frontend successfully communicates with backend.
- Socket.IO connection works.
- SQLite can create and read a test record.
- Vitest runs successfully.
- README contains installation and startup instructions.

Manual test instructions must be provided.

Stop after Phase 1.

## PHASE 2 — CONFIGURATION, ROLES AND BALANCE ANALYSER

Implement:

- Role definitions.
- Good/Evil alignment.
- Player-count defaults.
- Custom role configurations.
- Role multiplicity rules.
- Role-information generator.
- Configuration validator.
- Balance analyser.
- Warning explanations.
- Configuration unit tests.

Do not implement AI agents.

Acceptance criteria:

- Every supported player count can be configured.
- Custom five-player compositions work.
- The specified seven-player expanded-role configuration works.
- Role totals and alignments are validated.
- Merlin, Percival, Morgana, Mordred, and Oberon information interactions work.
- Invalid configurations are rejected with explanations.
- Unusual valid configurations produce appropriate warnings.
- Balance analysis is testable without the frontend or an LLM.

Stop after Phase 2.

## PHASE 3 — COMPLETE GAME ENGINE

Implement:

- State machine.
- Leadership rotation.
- Team proposals.
- Voting.
- Quest submissions.
- Quest outcomes.
- Rejection limits.
- Victory conditions.
- Assassin phase.
- Event generation.

Acceptance criteria:

- Complete mock matches can run for supported player counts.
- All game actions are validated.
- Quest sizes and failure thresholds are correct.
- Victory conditions work.
- No hidden information leaks.
- Engine tests pass.

Stop after Phase 3.

## PHASE 4 — EVENTS AND PERSISTENCE

Implement:

- Event bus.
- Event dispatcher.
- Public transcript.
- Match persistence.
- SQLite FTS5.
- Historical search.
- Match replay data.

Acceptance criteria:

- All relevant events are persisted.
- Historical messages can be searched.
- Match records survive application restarts.
- Replay data can reconstruct completed matches.

Stop after Phase 4.

## PHASE 5 — AGENT FRAMEWORK

Implement:

- Independent agent instances.
- Private memories.
- Observation builder.
- Shared tool registry.
- Server-side tool validation.
- Event-driven scheduler.
- Bounded reasoning cycles.
- Mock agents.

Acceptance criteria:

- Five or more mock agents can play.
- Agents receive correct private observations.
- Private memories remain isolated.
- Tool definitions are identical.
- Agents can remain silent.
- Event wake-ups work.
- Tool and execution limits work.

Stop after Phase 5.

##

Implement:

- Ollama provider.
- Model registry.
- Inference queue.
- Agent/model assignments.
- Model configuration.
- Error handling.
- Usage tracking.

Acceptance criteria:

- Agents can use a local Ollama model.
- Different agent configurations are supported.
- Local inference does not overwhelm the configured queue.
- Provider failures are handled safely.
- Mock-agent matches remain available.

Stop after Phase 6.

## PHASE 7 — AUTONOMOUS COMMUNICATION AND SPECTATOR UI

Implement:

- Dynamic public conversation.
- Event-triggered responses.
- Conversation scheduler.
- Cooldowns and priorities.
- Live spectator interface.
- Match creation and configuration screens.
- Model assignment interface.
- Match controls.
- Historical match viewer.

Acceptance criteria:

- Agents can communicate without a fixed speaking order.
- Public discussion remains readable.
- Spectator updates are live.
- Configuration warnings are visible before starting.
- Hidden roles remain concealed during live matches.
- Completed matches can be replayed.

Stop after Phase 7.

## PHASE 8 — EXPERIMENTAL INFRASTRUCTURE

Implement:

- Additional model providers.
- Experiment configuration.
- JSON export.
- Model and role rotation.
- Repeated matches.
- Tournament statistics.
- Usage and performance reports.

Acceptance criteria:

- Different model families can compete.
- Match conditions are recorded.
- Results can be compared across repeated matches.
- Provider failures and model substitutions are visible.
- Experimental records can be exported.

Stop after Phase 8.

---

# 19. PROGRESS TRACKING

Maintain `PROGRESS.md` in the repository root.

Update it at the end of every phase.

It must contain:

- Current phase.
- Phase status.
- Completed features.
- Files created or modified.
- Automated tests and results.
- Manual tests required.
- User-reported test results.
- Known bugs.
- Outstanding work.
- Architectural decisions.
- Next authorised phase.

Never mark user manual testing as passed unless the user explicitly confirms it.

Do not automatically advance the current phase.

---

# 20. FINAL DEVELOPMENT RULES

1. Implement only the authorised phase.
2. Never skip testing.
3. Never silently simplify game rules.
4. Never replace the mandatory technology stack.
5. Never hardcode role configurations into game logic.
6. Never assume every valid role configuration is strategically balanced.
7. Keep the engine, agent framework, providers, and frontend independent.
8. Preserve existing working functionality.
9. Avoid unnecessary dependencies.
10. Document architectural changes.
11. Update README and PROGRESS.md.
12. Report failures honestly.
13. Stop at the end of every phase and wait for approval.

**The final product must be a reusable, configurable, testable experimental platform for autonomous AI social deduction — not a one-off Avalon demonstration.**