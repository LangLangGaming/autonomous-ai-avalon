import { createDefaultConfiguration } from '../configuration/presets.js'
import { LlmAgent } from './llmAgent.js'
import { ToolRegistry } from './toolRegistry.js'
import { AgentScheduler } from './agentScheduler.js'
import { InferenceQueue } from '../providers/inferenceQueue.js'
import { UsageTracker } from '../providers/usageTracker.js'
import { ModelRegistry } from '../providers/modelRegistry.js'
import { OllamaProvider } from '../providers/ollamaProvider.js'

export class LlmAgentMatchService {
  constructor({
    matchService,
    modelRegistry,
    inferenceQueue,
    usageTracker,
    maxCyclesPerAgent = 200,
  } = {}) {
    if (!matchService) throw new TypeError('LLM agent match service requires MatchService.')
    this.matchService = matchService
    this.modelRegistry =
      modelRegistry ??
      new ModelRegistry({
        providers: {
          ollama: new OllamaProvider(),
        },
      })
    this.inferenceQueue =
      inferenceQueue ??
      new InferenceQueue({
        concurrency: Number(process.env.INFERENCE_CONCURRENCY || 2),
        maxQueue: 100,
      })
    this.usageTracker = usageTracker ?? null
    this.usageTrackers = new Map()
    this.assignmentsByMatch = new Map()
    this.maxCyclesPerAgent = maxCyclesPerAgent
  }

  createMatch({
    playerCount = 5,
    configuration = createDefaultConfiguration(playerCount),
    playerIds,
    assignments,
    model = 'qwen2.5-coder:7b',
    provider = 'ollama',
    id,
  } = {}) {
    const ids = playerIds ?? Array.from(
      { length: configuration.playerCount },
      (_, index) => `Agent ${index + 1}`,
    )
    const match = this.matchService.createMatch(configuration, ids, id ? { id } : {})
    const engine = this.matchService.getActiveEngine(match.id)
    const usageTracker = this.usageTracker ?? new UsageTracker()
    this.usageTrackers.set(match.id, usageTracker)
    const matchAssignments = {}
    this.assignmentsByMatch.set(match.id, matchAssignments)
    const agents = ids.map((playerId, index) => {
      const agentId = `llm-agent-${index + 1}`
      const assignment =
        assignments?.[agentId] ??
        assignments?.[playerId] ??
        { provider, model, generation: {} }

      this.modelRegistry.assignAgent(agentId, assignment)
      const resolved = this.modelRegistry.resolve(agentId)
      if (!resolved) throw new TypeError(`Could not resolve assignment for ${agentId}.`)
      return new LlmAgent({
        agentId,
        playerId,
        provider: resolved.provider,
        assignment: resolved.assignment,
        inferenceQueue: this.inferenceQueue,
        usageTracker,
        maxCycles: this.maxCyclesPerAgent,
      })
    })

    const toolRegistry = new ToolRegistry({
      engine,
      agents,
      maxExecutionsPerAgent: this.maxCyclesPerAgent,
    })
    for (const agent of agents) {
      agent.toolDefinitions = toolRegistry.getDefinitions()
      const assignment = this.modelRegistry.getAssignment(agent.agentId)
      matchAssignments[agent.agentId] = structuredClone(assignment)
      this.matchService.repository?.saveProviderAssignment?.(match.id, {
        agentId: agent.agentId,
        playerId: agent.playerId,
        provider: assignment.provider,
        model: assignment.model,
        options: assignment,
      })
    }
    const scheduler = new AgentScheduler({
      engine,
      eventBus: this.matchService.eventBus,
      agents,
      toolRegistry,
      inferenceQueue: this.inferenceQueue,
    })
    scheduler.start()
    return {
      matchId: match.id,
      match: this.matchService.getPublicMatch(match.id),
      agents,
      toolRegistry,
      scheduler,
      engine,
      modelRegistry: this.modelRegistry,
      inferenceQueue: this.inferenceQueue,
      usageTracker,
    }
  }

  persistStatus(matchId) {
    const usageTracker = this.usageTrackers.get(matchId)
    const assignments = this.assignmentsByMatch.get(matchId) ?? {}
    if (!usageTracker) return
    for (const [agentId, entry] of Object.entries(
      usageTracker.getStatus().byAgent,
    )) {
      const assignment = assignments[agentId]
      if (!assignment) continue
      this.matchService.repository?.saveProviderUsage?.(matchId, {
        agentId,
        provider: assignment.provider,
        model: assignment.model,
        usage: entry,
      })
      if (entry.lastError) {
        this.matchService.repository?.saveProviderFailure?.(matchId, {
          agentId,
          provider: assignment.provider,
          model: assignment.model,
          code: entry.lastError.code,
          message: entry.lastError.message,
        })
      }
    }
  }
}
