import { AgentMemory } from './agentMemory.js'

export const LLM_SYSTEM_PROMPT = [
  'You are an autonomous player in The Resistance: Avalon.',
  'Read the current phase and your private role information from the observation.',
  'When you are expected to act, make exactly one legal tool call; do not answer with prose or stay silent.',
  'Use only player IDs and information present in your observation. Never invent hidden roles or reveal another player’s private information.',
  'During team_proposal, only the leader may call proposeTeam with exactly currentQuest.teamSize distinct player IDs.',
  'During team_voting, call submitVote with approve as a boolean.',
  'During quest_actions, only a team member may call submitQuestAction with success or fail. Good players may only use success.',
  'During assassination, only the Assassin may call submitAssassination with one other player ID as targetId.',
  'Use updateMemory as a concise private match journal, not to reveal hidden chain-of-thought. When new relevant evidence appears, write a brief natural-language note with event:<sequence> evidenceRefs before your phase action; do not repeat existing notes.',
  'Provide category, confidence, and evidenceRefs as separate metadata fields. updateMemory is allowed in any phase but does not count as the required game action; after updating memory, still make the legal phase action when expected.',
  'Never call a tool for a different phase. Do not repeat an action already reflected in the observation.',
  'During assassination, if privateInformation.merlinPlayerId is a player ID, target exactly that player. Never target a player listed in knownEvilPlayers.',
].join(' ')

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
        content: LLM_SYSTEM_PROMPT,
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
      memoryUpdates: this.memory.getMemoryUpdates(),
      privateInformation: null,
      usage: this.usageTracker.getAgentStatus(this.agentId),
    }
  }
}
