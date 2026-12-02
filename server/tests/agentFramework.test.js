import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentMemory } from '../agents/agentMemory.js'
import { MockAgent } from '../agents/mockAgent.js'
import { ObservationBuilder } from '../agents/observationBuilder.js'
import { ToolRegistry, ToolExecutionError } from '../agents/toolRegistry.js'
import { AgentScheduler } from '../agents/agentScheduler.js'
import { MockAgentMatchService } from '../agents/mockAgentMatchService.js'
import { createDefaultConfiguration } from '../configuration/presets.js'
import { runMigrations } from '../database/database.js'
import { MatchRepository } from '../database/repositories/matchRepository.js'
import { MatchService } from '../engine/matchService.js'
import { EventBus } from '../events/eventBus.js'
import { EventDispatcher } from '../events/eventDispatcher.js'
import { GAME_PHASES } from '../engine/rules.js'
import { ROLES } from '../engine/roles.js'
import { createDebugRouter } from '../api/routes/debug.js'

const temporaryDatabases = []

function createHarness({ shuffle } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-phase5-'))
  temporaryDatabases.push(directory)
  const database = new Database(path.join(directory, 'test.db'))
  database.pragma('foreign_keys = ON')
  runMigrations(database)
  const repository = new MatchRepository(database)
  const eventBus = new EventBus()
  const dispatcher = new EventDispatcher({ repository, broadcast: () => {} })
  eventBus.subscribe((event) => dispatcher.handle(event))
  const matchService = new MatchService({
    repository,
    eventBus,
    ...(shuffle ? { shuffle } : {}),
  })
  return {
    database,
    repository,
    eventBus,
    matchService,
    close() {
      if (database.open) database.close()
    },
  }
}

function createFixedShuffle(configuration) {
  const roles = Object.entries(configuration.roleCounts)
    .flatMap(([roleId, count]) => Array.from({ length: count }, () => roleId))
  return () => [...roles]
}

afterEach(() => {
  for (const directory of temporaryDatabases.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

describe('Phase 5 agent framework', () => {
  it('gives an agent only its own private role information and keeps memories isolated', () => {
    const configuration = createDefaultConfiguration(5)
    const harness = createHarness()
    try {
      const matchService = new MockAgentMatchService({ matchService: harness.matchService })
      const result = matchService.createMatch({
        configuration,
        playerIds: ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5'],
      })
      const observer = result.agents[0]
      const other = result.agents[1]
      const privateInformation = result.engine.getPlayerPrivateInformation(observer.playerId)
      const publicState = result.engine.getPublicState()

      const observation = new ObservationBuilder().build({
        publicState,
        privateInformation,
        events: [],
        publicTranscript: [],
      })
      observer.memory.observe(observation)
      other.memory.observe({
        publicState,
        privateInformation:
          result.engine.getPlayerPrivateInformation(other.playerId),
        events: [],
        publicTranscript: [],
      })

      const observerSnapshot = observer.memory.getEntries()
      observerSnapshot[0].privateInformation.playerId = 'tampered'
      expect(observer.memory.getLatest().privateInformation.playerId).toBe(observer.playerId)
      expect(other.memory.getLatest().privateInformation.playerId).toBe(other.playerId)
      expect(observer.memory.getLatest().privateInformation).not.toEqual(
        other.memory.getLatest().privateInformation,
      )
    } finally {
      harness.close()
    }
  })

  it('provides identical frozen tool definitions and prevents registry mutation', () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'tool-definitions' },
      )
      const engine = harness.matchService.getActiveEngine('tool-definitions')
      const agents = ['P1', 'P2'].map((playerId, index) =>
        new MockAgent({ agentId: `agent-${index}`, playerId }),
      )
      const registry = new ToolRegistry({ engine, agents })
      const first = registry.getDefinitions()
      first[0].name = 'mutated'
      expect(registry.getDefinitions()).toEqual([
        {
          name: 'proposeTeam',
          description: 'Propose the quest team as the current leader.',
          inputSchema: { teamPlayerIds: 'string array' },
        },
        expect.objectContaining({ name: 'submitVote' }),
        expect.objectContaining({ name: 'submitQuestAction' }),
        expect.objectContaining({ name: 'submitAssassination' }),
        expect.objectContaining({ name: 'updateMemory' }),
      ])
      expect(registry.getDefinitions()).toEqual(registry.getDefinitions())
    } finally {
      harness.close()
    }
  })

  it('validates tools server-side and enforces agent and match execution limits', () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'tool-limits' },
      )
      const engine = harness.matchService.getActiveEngine('tool-limits')
      const agents = ['P1', 'P2'].map((playerId, index) =>
        new MockAgent({ agentId: `agent-${index}`, playerId }),
      )
      const registry = new ToolRegistry({
        engine,
        agents,
        maxExecutionsPerAgent: 1,
        maxExecutions: 2,
      })

      expect(() => registry.execute('unknown', { name: 'submitVote', arguments: {} }))
        .toThrow(ToolExecutionError)
      expect(() => registry.execute('agent-0', {
        name: 'unknown',
        arguments: {},
      })).toThrow(expect.objectContaining({ code: 'UNKNOWN_TOOL' }))
      expect(() => registry.execute('agent-0', {
        name: 'submitVote',
        arguments: { approve: true },
      })).toThrow(expect.objectContaining({ code: 'INVALID_TOOL_PHASE' }))

      engine.proposeTeam('P1', ['P1', 'P2'])
      expect(registry.execute('agent-0', {
        name: 'submitVote',
        arguments: { approve: true },
      })).toEqual({ resolved: false })
      expect(() => registry.execute('agent-0', {
        name: 'submitVote',
        arguments: { approve: true },
      })).toThrow(expect.objectContaining({ code: 'AGENT_TOOL_LIMIT' }))
      expect(registry.execute('agent-1', {
        name: 'submitVote',
        arguments: { approve: false },
      })).toMatchObject({ resolved: false })
      expect(registry.getStats()).toMatchObject({
        executionCount: 2,
        maxExecutionsPerAgent: 1,
        maxExecutions: 2,
      })
    } finally {
      harness.close()
    }
  })

  it('supports silent agents and bounded reasoning cycles', () => {
    const agent = new MockAgent({
      agentId: 'silent',
      playerId: 'P1',
      maxCycles: 2,
      silent: true,
    })
    const observation = {
      publicState: { phase: 'team_proposal' },
      privateInformation: { playerId: 'P1', role: ROLES.LOYAL_SERVANT },
      events: [],
      publicTranscript: [],
    }
    expect(agent.runCycle(observation)).toBeNull()
    expect(agent.runCycle(observation)).toBeNull()
    expect(agent.runCycle(observation)).toBeNull()
    expect(agent.getCycleCount()).toBe(2)
  })

  it('wakes agents from events and allows five or more mock agents to complete matches', () => {
    for (let playerCount = 5; playerCount <= 10; playerCount += 1) {
      const harness = createHarness({
        shuffle: createFixedShuffle(createDefaultConfiguration(playerCount)),
      })
      try {
        const mockMatchService = new MockAgentMatchService({
          matchService: harness.matchService,
        })
        const result = mockMatchService.createMatch({ playerCount })
        expect(result.agents).toHaveLength(playerCount)
        expect(result.matchId).toBeTruthy()
        expect(result.scheduler.getStatus().wakeCount).toBeGreaterThan(0)
        expect(result.engine.getPublicState().phase).toBe(GAME_PHASES.FINISHED)
        expect(['good', 'evil']).toContain(result.engine.getPublicState().winner)
        expect(result.toolRegistry.getStats().executionCount).toBeGreaterThan(0)
      } finally {
        harness.close()
      }
    }
  })

  it('serializes asynchronous wake-ups and does not resubmit completed actions', async () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      configuration.rules.assassination = false
      harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'serialized-wake-match' },
      )
      const engine = harness.matchService.getActiveEngine('serialized-wake-match')
      const agents = ['P1', 'P2', 'P3', 'P4', 'P5'].map((playerId, index) => ({
        agentId: `async-${index}`,
        playerId,
        memory: new AgentMemory({ agentId: `async-${index}`, playerId }),
        cycles: 0,
        memoryWritten: false,
        sawOwnMemory: false,
        async runCycle(observation) {
          this.cycles += 1
          await new Promise((resolve) => setTimeout(resolve, 2))
          const state = observation.publicState
          if (this.memoryWritten && observation.privateMemory?.length > 0) {
            this.sawOwnMemory = observation.privateMemory[0].content === 'P1 approved this proposal.'
          }
          if (state.phase === 'team_proposal' && state.leaderId === playerId) {
            return {
              name: 'proposeTeam',
              arguments: {
                teamPlayerIds: state.players
                  .slice(0, state.currentQuest.teamSize)
                  .map((player) => player.id),
              },
            }
          }
          if (state.phase === 'team_voting') {
            if (!this.memoryWritten) {
              this.memoryWritten = true
              return {
                name: 'updateMemory',
                arguments: {
                  content: 'P1 approved this proposal.',
                  category: 'evidence',
                  confidence: 0.6,
                  evidenceRefs: ['event:2'],
                },
              }
            }
            return { name: 'submitVote', arguments: { approve: true } }
          }
          if (
            state.phase === 'quest_actions' &&
            state.proposedTeam.playerIds.includes(playerId)
          ) {
            return {
              name: 'submitQuestAction',
              arguments: { action: 'success' },
            }
          }
          return null
        },
        getCycleCount() {
          return this.cycles
        },
        getStatus() {
          return { agentId: this.agentId, playerId: this.playerId }
        },
      }))
      const registry = new ToolRegistry({ engine, agents })
      const scheduler = new AgentScheduler({
        engine,
        eventBus: harness.eventBus,
        agents,
        toolRegistry: registry,
      })
      scheduler.start()

      const deadline = Date.now() + 3000
      while (engine.getPublicState().phase !== 'finished' && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }

      expect(engine.getPublicState().phase).toBe('finished')
      expect(scheduler.getStatus().lastError).toBeNull()
      expect(agents.every((agent) => agent.memory.getMemoryUpdates().length === 1)).toBe(true)
      expect(agents.every((agent) => agent.sawOwnMemory)).toBe(true)
      scheduler.stop()
    } finally {
      harness.close()
    }
  })

  it('retries a phase when an asynchronous agent returns no tool call', async () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'retry-match' },
      )
      const engine = harness.matchService.getActiveEngine('retry-match')
      const silentAgents = ['P1', 'P2', 'P3', 'P4', 'P5'].map((playerId, index) =>
        new (class {
          constructor() {
            this.agentId = `llm-${index}`
            this.playerId = playerId
            this.memory = new AgentMemory({ agentId: this.agentId, playerId })
          }
          async runCycle(observation) {
            this.memory.observe(observation)
            return null
          }
          getCycleCount() {
            return 1
          }
        })(),
      )
      const registry = new ToolRegistry({ engine, agents: silentAgents })
      const scheduler = new AgentScheduler({
        engine,
        eventBus: harness.eventBus,
        agents: silentAgents,
        toolRegistry: registry,
      })
      scheduler.start()
      await new Promise((resolve) => setTimeout(resolve, 10))
      expect(scheduler.getStatus().retryPending).toBe(true)
      expect(scheduler.getStatus().lastError.code).toBe('AGENT_RETRY_PENDING')
      scheduler.stop()
    } finally {
      harness.close()
    }
  })

  it('provides an event wake-up scheduler without exposing private memories', () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'wake-up-match' },
      )
      const engine = harness.matchService.getActiveEngine('wake-up-match')
      const agents = ['P1', 'P2', 'P3', 'P4', 'P5'].map((playerId, index) =>
        new MockAgent({ agentId: `agent-${index}`, playerId }),
      )
      const registry = new ToolRegistry({ engine, agents })
      const scheduler = new AgentScheduler({
        engine,
        eventBus: harness.eventBus,
        agents,
        toolRegistry: registry,
      })
      scheduler.start()
      expect(scheduler.getStatus().wakeCount).toBeGreaterThan(0)
      expect(scheduler.getStatus().agentCycles['agent-0']).toBeGreaterThan(0)
      expect(new Set(agents.map((agent) => agent.memory.agentId)).size).toBe(5)
      scheduler.stop()
    } finally {
      harness.close()
    }
  })

  it('exposes mock-agent matches through debug-only routes', async () => {
    const harness = createHarness()
    try {
      const app = express()
      app.use(express.json())
      app.use('/api/debug', createDebugRouter({
        matchService: harness.matchService,
        repository: harness.repository,
      }))

      const created = await request(app)
        .post('/api/debug/mock-matches')
        .send({ playerCount: 5 })

      expect(created.status).toBe(201)
      expect(created.body.match).toMatchObject({ status: 'finished' })
      expect(created.body.mockMatch.agents).toHaveLength(5)
      expect(created.body.mockMatch.status.toolStats.executionCount).toBeGreaterThan(0)
      expect(created.body.mockMatch.agents[0].latestObservation.privateInformation.playerId)
        .toBe(created.body.mockMatch.agents[0].playerId)

      const inspected = await request(app)
        .get(`/api/debug/mock-matches/${created.body.match.id}`)
      expect(inspected.status).toBe(200)
      expect(inspected.body.mockMatch.agents).toHaveLength(5)

      const stopped = await request(app)
        .post(`/api/debug/mock-matches/${created.body.match.id}/stop`)
      expect(stopped.status).toBe(200)
      expect(stopped.body.mockMatch.status).toBeTruthy()
    } finally {
      harness.close()
    }
  })

  it('keeps private memory entries under the owning agent instance', () => {
    const first = new AgentMemory({ agentId: 'first', playerId: 'P1' })
    const second = new AgentMemory({ agentId: 'second', playerId: 'P2' })
    first.observe({ privateInformation: { playerId: 'P1', secret: 'one' } })
    second.observe({ privateInformation: { playerId: 'P2', secret: 'two' } })
    expect(first.getEntries()).not.toEqual(second.getEntries())
    expect(first.getLatest().privateInformation.secret).toBe('one')
  })

  it('stores natural-language private memory with isolated structured metadata', () => {
    const first = new AgentMemory({ agentId: 'first', playerId: 'P1' })
    const second = new AgentMemory({ agentId: 'second', playerId: 'P2' })
    const content = 'Player P3 supported the first team but rejected the second.'
    const update = first.addMemoryUpdate({
      content,
      category: 'contradiction',
      confidence: 0.8,
      evidenceRefs: ['event:12', 'event:19'],
    })

    expect(update).toMatchObject({
      content,
      metadata: {
        category: 'contradiction',
        confidence: 0.8,
        evidenceRefs: ['event:12', 'event:19'],
      },
    })
    expect(first.getMemoryUpdates()).toHaveLength(1)
    expect(second.getMemoryUpdates()).toEqual([])
    const observation = new ObservationBuilder().build({
      publicState: {
        players: [{ id: 'P1' }],
      },
      privateInformation: { playerId: 'P1', role: ROLES.LOYAL_SERVANT },
      privateMemory: first.getMemoryUpdates(),
    })
    expect(observation.privateMemory[0].content).toBe(content)
    expect(() => first.addMemoryUpdate({
      content,
      category: 'theory',
      confidence: 1.1,
      evidenceRefs: [],
    })).toThrow(/confidence/)
    expect(() => first.addMemoryUpdate({
      content,
      category: 'theory',
      confidence: 0.5,
      evidenceRefs: [],
      publicState: { winner: 'evil' },
    })).toThrow(/only content, category, confidence, and evidenceRefs/)
  })

  it('accepts memory-tool updates only in the owning agent private memory', () => {
    const harness = createHarness()
    try {
      harness.matchService.createMatch(
        createDefaultConfiguration(5),
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'memory-tool-match' },
      )
      const engine = harness.matchService.getActiveEngine('memory-tool-match')
      const agents = ['P1', 'P2'].map((playerId, index) =>
        new MockAgent({ agentId: `memory-agent-${index}`, playerId }),
      )
      const registry = new ToolRegistry({ engine, agents })
      const before = engine.getPublicState()
      const update = {
        content: 'P4 may be evil because they pushed for a team containing both known suspects.',
        category: 'suspicion',
        confidence: 0.65,
        evidenceRefs: ['event:7'],
      }

      expect(registry.execute('memory-agent-0', {
        name: 'updateMemory',
        arguments: update,
      })).toMatchObject({ content: update.content })
      expect(agents[0].memory.getMemoryUpdates()).toHaveLength(1)
      expect(agents[1].memory.getMemoryUpdates()).toEqual([])
      expect(engine.getPublicState()).toEqual(before)
      expect(() => registry.execute('memory-agent-0', {
        name: 'updateMemory',
        arguments: { ...update, gameState: { winner: 'evil' } },
      })).toThrow(expect.objectContaining({ code: 'INVALID_TOOL_ARGUMENT' }))
      expect(() => registry.execute('memory-agent-1', {
        name: 'updateMemory',
        arguments: { ...update, confidence: 'high' },
      })).toThrow(expect.objectContaining({ code: 'INVALID_TOOL_ARGUMENT' }))
    } finally {
      harness.close()
    }
  })
})
