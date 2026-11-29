import { createDefaultConfiguration } from '../configuration/presets.js'
import { MockAgent } from './mockAgent.js'
import { ToolRegistry } from './toolRegistry.js'
import { AgentScheduler } from './agentScheduler.js'

export class MockAgentMatchService {
  constructor({ matchService, maxCyclesPerAgent = 200 } = {}) {
    if (!matchService) throw new TypeError('Mock agent match service requires MatchService.')
    if (!Number.isInteger(maxCyclesPerAgent) || maxCyclesPerAgent < 1) {
      throw new RangeError('maxCyclesPerAgent must be a positive integer.')
    }
    this.matchService = matchService
    this.maxCyclesPerAgent = maxCyclesPerAgent
  }

  createMatch({
    playerCount = 5,
    configuration = createDefaultConfiguration(playerCount),
    playerIds,
    id,
  } = {}) {
    const ids = playerIds ?? Array.from(
      { length: configuration.playerCount },
      (_, index) => `Agent ${index + 1}`,
    )
    const match = this.matchService.createMatch(configuration, ids, id ? { id } : {})
    const engine = this.matchService.getActiveEngine(match.id)
    const agents = ids.map((playerId, index) =>
      new MockAgent({
        agentId: `agent-${index + 1}`,
        playerId,
        maxCycles: this.maxCyclesPerAgent,
      }),
    )
    const toolRegistry = new ToolRegistry({
      engine,
      agents,
      maxExecutionsPerAgent: this.maxCyclesPerAgent,
    })
    const scheduler = new AgentScheduler({
      engine,
      eventBus: this.matchService.eventBus,
      agents,
      toolRegistry,
    })
    scheduler.start()
    return {
      matchId: match.id,
      match: this.matchService.getPublicMatch(match.id),
      agents,
      toolRegistry,
      scheduler,
      engine,
    }
  }
}
