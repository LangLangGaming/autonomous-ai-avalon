import { GAME_PHASES } from '../engine/rules.js'
import { ObservationBuilder } from './observationBuilder.js'

export class AgentScheduler {
  #queue = []
  #processing = false

  constructor({
    engine,
    eventBus,
    agents,
    toolRegistry,
    maxCyclesPerWake = 100,
    inferenceQueue,
  } = {}) {
    if (!engine) throw new TypeError('Agent scheduler requires a game engine.')
    if (!eventBus || typeof eventBus.subscribe !== 'function') {
      throw new TypeError('Agent scheduler requires an event bus.')
    }
    if (!Array.isArray(agents) || agents.length === 0) {
      throw new TypeError('Agent scheduler requires at least one agent.')
    }
    if (!toolRegistry) throw new TypeError('Agent scheduler requires a tool registry.')
    if (!Number.isInteger(maxCyclesPerWake) || maxCyclesPerWake < 1) {
      throw new RangeError('maxCyclesPerWake must be a positive integer.')
    }

    this.engine = engine
    this.eventBus = eventBus
    this.agents = agents
    this.toolRegistry = toolRegistry
    this.maxCyclesPerWake = maxCyclesPerWake
    this.inferenceQueue = inferenceQueue
    this.observationBuilder = new ObservationBuilder()
    this.agentsByPlayerId = new Map(
      agents.map((agent) => [agent.playerId, agent]),
    )
    this.attemptedVotes = new Set()
    this.attemptedQuestActions = new Set()
    this.lastProposalKey = null
    this.lastQuestKey = null
    this.lastError = null
    this.wakeCount = 0
    this.stopped = false
    this.unsubscribe = eventBus.subscribe((envelope) => {
      this.#queue.push(envelope)
      this.#drain()
    })
  }

  start() {
    this.wakeCount += 1
    if (this.#usesAsyncAgents()) {
      void this.#processPhaseAsync()
    } else {
      this.#processPhase()
    }
  }

  stop() {
    this.stopped = true
    if (this.unsubscribe) this.unsubscribe()
    this.unsubscribe = null
  }

  getStatus() {
    return {
      wakeCount: this.wakeCount,
      stopped: this.stopped,
      lastError: this.lastError
        ? { code: this.lastError.code ?? null, message: this.lastError.message }
        : null,
      toolStats: this.toolRegistry.getStats(),
      agentCycles: Object.fromEntries(
        this.agents.map((agent) => [agent.agentId, agent.getCycleCount()]),
      ),
      inferenceQueue: typeof this.inferenceQueue?.getStatus === 'function'
        ? this.inferenceQueue.getStatus()
        : null,
      agents: this.agents.map((agent) =>
        typeof agent.getStatus === 'function'
          ? agent.getStatus()
          : { agentId: agent.agentId, playerId: agent.playerId },
      ),
    }
  }

  #usesAsyncAgents() {
    return this.agents.some((agent) =>
      agent.runCycle.constructor?.name === 'AsyncFunction',
    )
  }

  #drain() {
    if (this.#processing) return
    this.#processing = true
    if (this.#usesAsyncAgents()) {
      queueMicrotask(async () => {
        try {
          while (this.#queue.length > 0) {
            this.#queue.shift()
            this.wakeCount += 1
            this.lastError = null
            await this.#processPhaseAsync()
          }
        } finally {
          this.#processing = false
          if (this.#queue.length > 0) this.#drain()
        }
      })
      return
    }
    queueMicrotask(() => {
      try {
        while (this.#queue.length > 0) {
          this.#queue.shift()
          this.wakeCount += 1
          this.lastError = null
          this.#processPhase()
        }
      } finally {
        this.#processing = false
        if (this.#queue.length > 0) this.#drain()
      }
    })
  }

  async #runAgentAsync(agent) {
    try {
      const observation = this.#observe(agent)
      const toolCall = await agent.runCycle(observation)
      if (!toolCall) return false
      this.toolRegistry.execute(agent.agentId, toolCall)
      return true
    } catch (error) {
      this.lastError = error
      return false
    }
  }

  async #processPhaseAsync() {
    let cycles = 0
    while (cycles < this.maxCyclesPerWake) {
      cycles += 1
      const state = this.engine.getPublicState()

      if (state.phase === GAME_PHASES.TEAM_PROPOSAL) {
        const leader = this.agentsByPlayerId.get(state.leaderId)
        if (!leader) return
        if (await this.#runAgentAsync(leader)) continue
        return
      }

      if (state.phase === GAME_PHASES.TEAM_VOTING) {
        const proposalKey = [
          state.questNumber,
          state.proposedTeam.leaderId,
          ...state.proposedTeam.playerIds,
        ].join('|')
        if (proposalKey !== this.lastProposalKey) {
          this.lastProposalKey = proposalKey
          this.attemptedVotes = new Set()
        }

        let acted = false
        for (const agent of this.agents) {
          if (this.attemptedVotes.has(agent.playerId)) continue
          this.attemptedVotes.add(agent.playerId)
          acted = await this.#runAgentAsync(agent) || acted
          if (this.engine.getPublicState().phase !== GAME_PHASES.TEAM_VOTING) break
        }
        if (!acted) return
        continue
      }

      if (state.phase === GAME_PHASES.QUEST_ACTIONS) {
        const questKey = [
          state.questNumber,
          ...state.proposedTeam.playerIds,
        ].join('|')
        if (questKey !== this.lastQuestKey) {
          this.lastQuestKey = questKey
          this.attemptedQuestActions = new Set()
        }

        let acted = false
        for (const playerId of state.proposedTeam.playerIds) {
          if (this.attemptedQuestActions.has(playerId)) continue
          this.attemptedQuestActions.add(playerId)
          const agent = this.agentsByPlayerId.get(playerId)
          if (agent) {
            acted = await this.#runAgentAsync(agent) || acted
          }
          if (this.engine.getPublicState().phase !== GAME_PHASES.QUEST_ACTIONS) break
        }
        if (!acted) return
        continue
      }

      if (state.phase === GAME_PHASES.ASSASSINATION) {
        const assassin = this.agents.find((agent) => {
          const information = this.engine.getPlayerPrivateInformation(agent.playerId)
          return information.role === 'assassin'
        })
        if (assassin) await this.#runAgentAsync(assassin)
        return
      }

      return
    }
  }

  #observe(agent) {
    const publicState = this.engine.getPublicState()
    const privateInformation = this.engine.getPlayerPrivateInformation(agent.playerId)
    const events = this.engine.getEvents({
      afterSequence: agent.memory.getLatest()?.eventSequence ?? 0,
    })
    const latestEventSequence = events.at(-1)?.sequence ?? 0
    const observation = this.observationBuilder.build({
      publicState,
      privateInformation,
      events,
      publicTranscript: [],
    })
    return {
      ...observation,
      eventSequence: latestEventSequence,
    }
  }

  #runAgent(agent) {
    let toolCall
    try {
      const observation = this.#observe(agent)
      toolCall = agent.runCycle(observation)
      if (!toolCall) return false
      this.toolRegistry.execute(agent.agentId, toolCall)
      return true
    } catch (error) {
      this.lastError = error
      return false
    }
  }

  #processPhase() {
    let cycles = 0
    while (cycles < this.maxCyclesPerWake) {
      cycles += 1
      const state = this.engine.getPublicState()

      if (state.phase === GAME_PHASES.TEAM_PROPOSAL) {
        const leader = this.agentsByPlayerId.get(state.leaderId)
        if (!leader) return
        if (this.#runAgent(leader)) continue
        return
      }

      if (state.phase === GAME_PHASES.TEAM_VOTING) {
        const proposalKey = [
          state.questNumber,
          state.proposedTeam.leaderId,
          ...state.proposedTeam.playerIds,
        ].join('|')
        if (proposalKey !== this.lastProposalKey) {
          this.lastProposalKey = proposalKey
          this.attemptedVotes = new Set()
        }

        let acted = false
        for (const agent of this.agents) {
          if (this.attemptedVotes.has(agent.playerId)) continue
          this.attemptedVotes.add(agent.playerId)
          acted = this.#runAgent(agent) || acted
          if (this.engine.getPublicState().phase !== GAME_PHASES.TEAM_VOTING) break
        }
        if (!acted) return
        continue
      }

      if (state.phase === GAME_PHASES.QUEST_ACTIONS) {
        const questKey = [
          state.questNumber,
          ...state.proposedTeam.playerIds,
        ].join('|')
        if (questKey !== this.lastQuestKey) {
          this.lastQuestKey = questKey
          this.attemptedQuestActions = new Set()
        }

        let acted = false
        for (const playerId of state.proposedTeam.playerIds) {
          if (this.attemptedQuestActions.has(playerId)) continue
          this.attemptedQuestActions.add(playerId)
          const agent = this.agentsByPlayerId.get(playerId)
          if (agent) {
            acted = this.#runAgent(agent) || acted
          }
          if (this.engine.getPublicState().phase !== GAME_PHASES.QUEST_ACTIONS) break
        }
        if (!acted) return
        continue
      }

      if (state.phase === GAME_PHASES.ASSASSINATION) {
        const assassin = this.agents.find((agent) => {
          const information = this.engine.getPlayerPrivateInformation(agent.playerId)
          return information.role === 'assassin'
        })
        if (assassin) {
          this.#runAgent(assassin)
        }
        return
      }

      return
    }
  }
}
