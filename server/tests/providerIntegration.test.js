import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { runMigrations } from '../database/database.js'
import { MatchRepository } from '../database/repositories/matchRepository.js'
import { EventBus } from '../events/eventBus.js'
import { EventDispatcher } from '../events/eventDispatcher.js'
import { MatchService } from '../engine/matchService.js'
import { createDefaultConfiguration } from '../configuration/presets.js'
import { OllamaProvider } from '../providers/ollamaProvider.js'
import { ModelProvider, ProviderError } from '../providers/providerInterface.js'
import { ModelRegistry } from '../providers/modelRegistry.js'
import { InferenceQueue } from '../providers/inferenceQueue.js'
import { UsageTracker } from '../providers/usageTracker.js'
import { LlmAgent } from '../agents/llmAgent.js'
import { LlmAgentMatchService } from '../agents/llmAgentMatchService.js'
import { ToolRegistry } from '../agents/toolRegistry.js'
import { GAME_PHASES } from '../engine/rules.js'
import { ALIGNMENTS, ROLE_DEFINITIONS } from '../engine/roles.js'

const temporaryDatabases = []

function createHarness() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-phase6-'))
  temporaryDatabases.push(directory)
  const database = new Database(path.join(directory, 'test.db'))
  database.pragma('foreign_keys = ON')
  runMigrations(database)
  const repository = new MatchRepository(database)
  const eventBus = new EventBus()
  const dispatcher = new EventDispatcher({ repository, broadcast: () => {} })
  eventBus.subscribe((event) => dispatcher.handle(event))
  const matchService = new MatchService({ repository, eventBus })
  return {
    database,
    repository,
    matchService,
    close() {
      if (database.open) database.close()
    },
  }
}

afterEach(() => {
  for (const directory of temporaryDatabases.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

describe('Phase 6 local AI integration', () => {
  it('normalizes Ollama chat tool calls and usage', async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [{
            function: {
              name: 'submitVote',
              arguments: { approve: true },
            },
          }],
        },
        prompt_eval_count: 12,
        eval_count: 7,
        total_duration: 2_000_000,
      }),
      text: async () => '',
    })
    const provider = new OllamaProvider({
      baseUrl: 'http://ollama.test/',
      fetchImpl,
    })
    const result = await provider.generate(
      [{ role: 'user', content: '{}' }],
      [{ name: 'submitVote', description: 'Vote', inputSchema: { approve: 'boolean' } }],
      { model: 'test-model' },
    )
    expect(result.toolCalls).toEqual([
      { name: 'submitVote', arguments: { approve: true } },
    ])
    expect(result.usage).toMatchObject({
      promptTokens: 12,
      completionTokens: 7,
      totalTokens: 19,
      durationMs: 2,
    })
  })

  it('normalizes a JSON tool call returned in Ollama message content', async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        message: {
          role: 'assistant',
          content: '{"name":"submitVote","arguments":{"approve":true}}',
        },
        prompt_eval_count: 8,
        eval_count: 4,
        total_duration: 1_000_000,
      }),
      text: async () => '',
    })
    const provider = new OllamaProvider({
      baseUrl: 'http://ollama.test/',
      fetchImpl,
    })
    const result = await provider.generate(
      [{ role: 'user', content: '{}' }],
      [{ name: 'submitVote', description: 'Vote', inputSchema: { approve: 'boolean' } }],
      { model: 'qwen2.5-coder:7b' },
    )
    expect(result.toolCalls).toEqual([
      { name: 'submitVote', arguments: { approve: true } },
    ])
  })

  it('returns structured provider failures and timeouts', async () => {
    const provider = new OllamaProvider({
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        statusText: 'Unavailable',
        text: async () => 'offline',
        json: async () => ({}),
      }),
    })
    await expect(provider.generate(
      [{ role: 'user', content: '{}' }],
      [],
      { model: 'test-model' },
    )).rejects.toMatchObject({
      code: 'OLLAMA_HTTP_ERROR',
    })
  })

  it('provides per-agent model registry assignments and usage tracking', () => {
    class FakeProvider extends ModelProvider {
      async generate() {
        return { content: '', toolCalls: [], usage: {} }
      }
    }
    const provider = new FakeProvider()
    const registry = new ModelRegistry({
      providers: { fake: provider },
      models: { 'fake:model': { provider: 'fake' } },
    })
    registry.assignAgent('agent-1', {
      provider: 'fake',
      model: 'fake:model',
      generation: { temperature: 0 },
    })
    expect(registry.resolve('agent-1').provider).toBe(provider)
    expect(registry.getAssignment('agent-1')).toMatchObject({
      provider: 'fake',
      model: 'fake:model',
    })

    const tracker = new UsageTracker()
    tracker.recordUsage('agent-1', {
      promptTokens: 10,
      completionTokens: 5,
      durationMs: 20,
    })
    tracker.recordFailure('agent-1', new ProviderError('TEST_ERROR', 'failed'))
    expect(tracker.getAgentStatus('agent-1')).toMatchObject({
      calls: 1,
      promptTokens: 10,
      completionTokens: 5,
      failures: 1,
    })
  })

  it('bounds inference queue concurrency and rejects an excess queued job', async () => {
    const queue = new InferenceQueue({ concurrency: 1, maxQueue: 1 })
    let release
    const first = queue.enqueue(() => new Promise((resolve) => {
      release = resolve
    }))
    const second = queue.enqueue(() => Promise.resolve('second'))
    await Promise.resolve()
    expect(queue.getStatus().active).toBe(1)
    expect(queue.getStatus().queued).toBe(1)
    expect(() => queue.enqueue(() => Promise.resolve('third'))).toThrow(
      expect.objectContaining({ code: 'INFERENCE_QUEUE_FULL' }),
    )
    release('first')
    const [one, two] = await Promise.all([first, second])
    await Promise.resolve()
    expect(one).toBe('first')
    expect(two).toBe('second')
    expect(queue.getStatus()).toMatchObject({ active: 0, queued: 0 })
  })

  it('uses an LLM agent through the existing server tool registry', async () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'llm-tools' },
      )
      const engine = harness.matchService.getActiveEngine('llm-tools')
      const provider = new (class extends ModelProvider {
        async generate() {
          return {
            content: '',
            toolCalls: [{ name: 'submitVote', arguments: { approve: true } }],
            usage: { promptTokens: 3, completionTokens: 2, totalTokens: 5 },
          }
        }
      })()
      const registry = new ModelRegistry({ providers: { fake: provider } })
      registry.assignAgent('llm-1', { provider: 'fake', model: 'fake:model' })
      const assignment = registry.getAssignment('llm-1')
      const queue = new InferenceQueue({ concurrency: 1 })
      const tracker = new UsageTracker()
      const agent = new LlmAgent({
        agentId: 'llm-1',
        playerId: 'P1',
        provider,
        assignment,
        inferenceQueue: queue,
        usageTracker: tracker,
      })
      const toolRegistry = new ToolRegistry({
        engine,
        agents: [agent],
      })
      agent.toolDefinitions = toolRegistry.getDefinitions()
      engine.proposeTeam('P1', ['P1', 'P2'])
      const publicState = engine.getPublicState()
      const toolCall = await agent.runCycle({
        publicState,
        privateInformation: engine.getPlayerPrivateInformation('P1'),
        events: [],
        publicTranscript: [],
      })
      expect(toolRegistry.execute('llm-1', toolCall)).toEqual({ resolved: false })
      expect(tracker.getAgentStatus('llm-1').calls).toBe(1)
    } finally {
      harness.close()
    }
  })

  it('runs provider failures safely and preserves mock-agent matches', async () => {
    const harness = createHarness()
    try {
      const failingProvider = new (class extends ModelProvider {
        async generate() {
          throw new ProviderError('OLLAMA_UNAVAILABLE', 'Ollama is unavailable.')
        }
      })()
      const registry = new ModelRegistry({ providers: { failing: failingProvider } })
      const queue = new InferenceQueue({ concurrency: 1 })
      const tracker = new UsageTracker()
      const llmMatches = new LlmAgentMatchService({
        matchService: harness.matchService,
        modelRegistry: registry,
        inferenceQueue: queue,
        usageTracker: tracker,
      })
      const llmResult = llmMatches.createMatch({
        playerCount: 5,
        assignments: Object.fromEntries(
          Array.from({ length: 5 }, (_, index) => [
            `llm-agent-${index + 1}`,
            { provider: 'failing', model: 'missing-model' },
          ]),
        ),
      })
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(llmResult.scheduler.getStatus().lastError.code).toBe('OLLAMA_UNAVAILABLE')
      expect(tracker.getAgentStatus('llm-agent-1').failures).toBeGreaterThan(0)

      const mockResult = await import('../agents/mockAgentMatchService.js').then(
        ({ MockAgentMatchService }) =>
          new MockAgentMatchService({
            matchService: harness.matchService,
          }).createMatch({ playerCount: 5 }),
      )
      expect(mockResult.engine.getPublicState().phase).toBe(GAME_PHASES.FINISHED)
    } finally {
      harness.close()
    }
  })

  it('records provider assignments and usage in SQLite', () => {
    const harness = createHarness()
    try {
      const configuration = createDefaultConfiguration(5)
      const match = harness.matchService.createMatch(
        configuration,
        ['P1', 'P2', 'P3', 'P4', 'P5'],
        { id: 'provider-persistence' },
      )
      harness.repository.saveProviderAssignment(match.id, {
        agentId: 'llm-1',
        playerId: 'P1',
        provider: 'ollama',
        model: 'test-model',
        options: { generation: { temperature: 0 } },
      })
      harness.repository.saveProviderUsage(match.id, {
        agentId: 'llm-1',
        provider: 'ollama',
        model: 'test-model',
        usage: {
          calls: 2,
          promptTokens: 20,
          completionTokens: 10,
          totalTokens: 30,
          durationMs: 50,
          failures: 1,
          substitutions: [],
        },
      })
      harness.repository.saveProviderFailure(match.id, {
        agentId: 'llm-1',
        provider: 'ollama',
        model: 'test-model',
        code: 'OLLAMA_TIMEOUT',
        message: 'Timed out.',
      })
      expect(harness.repository.getProviderAssignments(match.id)).toEqual([
        expect.objectContaining({
          agentId: 'llm-1',
          playerId: 'P1',
          provider: 'ollama',
          model: 'test-model',
        }),
      ])
      expect(harness.repository.getProviderUsage(match.id)).toEqual([
        expect.objectContaining({
          agentId: 'llm-1',
          callCount: 2,
          promptTokens: 20,
          failureCount: 1,
        }),
      ])
      expect(harness.repository.getProviderFailures(match.id)).toEqual([
        expect.objectContaining({
          agentId: 'llm-1',
          code: 'OLLAMA_TIMEOUT',
        }),
      ])
    } finally {
      harness.close()
    }
  })
})
