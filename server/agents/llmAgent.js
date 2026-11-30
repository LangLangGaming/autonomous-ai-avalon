import { AgentMemory } from './agentMemory.js'

export class LlmAgent {
  #cycles = 0

  constructor({
    agentId,
    playerId,
    provider,
    assignment,
    inferenceQueue,
    usageTracker,
    toolDefinitions = [],
    maxCycles = 200,
  } = {}) {
    if (typeof agentId !== 'string' || agentId.length === 0) {
      throw new TypeError('LLM agent requires a non-empty agent ID.')
    }
    if (typeof playerId !== 'string' || playerId.length === 0) {
      throw new TypeError('LLM agent requires a non-empty player ID.')
    }
    if (!provider || typeof provider.generate !== 'function') {
      throw new TypeError('LLM agent requires a model provider.')
    }
    if (!assignment?.model) {
      throw new TypeError('LLM agent requires a model assignment.')
    }
    if (!inferenceQueue || typeof inferenceQueue.enqueue !== 'function') {
      throw new TypeError('LLM agent requires an inference queue.')
    }
    if (!usageTracker) {
      throw new TypeError('LLM agent requires a usage tracker.')
    }
    if (!Number.isInteger(maxCycles) || maxCycles < 0) {
      throw new RangeError('LLM agent maxCycles must be a non-negative integer.')
    }

    this.agentId = agentId
    this.playerId = playerId
    this.provider = provider
    this.assignment = structuredClone(assignment)
    this.inferenceQueue = inferenceQueue
    this.usageTracker = usageTracker
    this.toolDefinitions = structuredClone(toolDefinitions)
    this.maxCycles = maxCycles
    this.memory = new AgentMemory({ agentId, playerId })
  }

  async runCycle(observation) {
    if (this.#cycles >= this.maxCycles) return null
    this.#cycles += 1
    this.memory.observe(observation)

    const messages = [
      {
        role: 'system',
        content:
          'You are an autonomous player in The Resistance: Avalon. ' +
          'Use only the provided tools and public/private information visible in the observation. ' +
          'Never invent hidden roles or reveal another player’s private information. ' +
          'Silence is valid. Return a tool call only when an action is currently legal.',
      },
      {
        role: 'user',
        content: JSON.stringify(observation),
      },
    ]

    try {
      const result = await this.inferenceQueue.enqueue(() =>
        this.provider.generate(messages, this.toolDefinitions, {
          model: this.assignment.model,
          generation: this.assignment.generation ?? {},
          timeoutMs: this.assignment.timeoutMs,
        }),
      )
      this.usageTracker.recordUsage(this.agentId, result.usage)
      const toolCall = result.toolCalls?.[0]
      if (!toolCall?.name) return null
      if (typeof toolCall.arguments === 'string') {
        try {
          toolCall.arguments = JSON.parse(toolCall.arguments)
        } catch {
          return null
        }
      }
      return toolCall
    } catch (error) {
      this.usageTracker.recordFailure(this.agentId, error)
      throw error
    }
  }

  getCycleCount() {
    return this.#cycles
  }

  getStatus() {
    return {
      agentId: this.agentId,
      playerId: this.playerId,
      provider: this.assignment.provider,
      model: this.assignment.model,
      cycleCount: this.#cycles,
      silent: false,
      latestObservation: this.memory.getLatest(),
      memoryEntries: this.memory.getEntries(),
      privateInformation: null,
      usage: this.usageTracker.getAgentStatus(this.agentId),
    }
  }
}
