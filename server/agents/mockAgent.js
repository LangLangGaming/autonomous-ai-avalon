import { ALIGNMENTS, ROLE_DEFINITIONS, ROLES } from '../engine/roles.js'
import { GAME_PHASES, QUEST_ACTIONS } from '../engine/rules.js'
import { AgentMemory } from './agentMemory.js'

export class MockAgent {
  #cycles = 0

  constructor({
    agentId,
    playerId,
    maxCycles = 200,
    silent = false,
  } = {}) {
    if (typeof agentId !== 'string' || agentId.length === 0) {
      throw new TypeError('Mock agent requires a non-empty agent ID.')
    }
    if (typeof playerId !== 'string' || playerId.length === 0) {
      throw new TypeError('Mock agent requires a non-empty player ID.')
    }
    if (!Number.isInteger(maxCycles) || maxCycles < 0) {
      throw new RangeError('Mock agent maxCycles must be a non-negative integer.')
    }
    this.agentId = agentId
    this.playerId = playerId
    this.maxCycles = maxCycles
    this.silent = silent
    this.memory = new AgentMemory({ agentId, playerId })
  }

  runCycle(observation) {
    if (this.#cycles >= this.maxCycles) {
      return null
    }
    this.#cycles += 1
    this.memory.observe(observation)
    if (this.silent) return null

    const state = observation.publicState
    const privateInformation = observation.privateInformation
    const role = privateInformation.role
    const alignment = ROLE_DEFINITIONS[role].alignment

    if (state.phase === GAME_PHASES.TEAM_PROPOSAL) {
      if (state.leaderId !== this.playerId) return null
      const teamSize = state.currentQuest.teamSize
      const available = state.players.map((player) => player.id)
      const team = []
      if (alignment === ALIGNMENTS.EVIL) {
        const evilIds = [
          ...privateInformation.knownEvilPlayers,
          this.playerId,
        ]
        for (const playerId of [...new Set(evilIds), ...available]) {
          if (!team.includes(playerId) && available.includes(playerId)) {
            team.push(playerId)
          }
          if (team.length === teamSize) break
        }
      } else {
        team.push(this.playerId)
        for (const playerId of available) {
          if (!team.includes(playerId)) team.push(playerId)
          if (team.length === teamSize) break
        }
      }
      return {
        name: 'proposeTeam',
        arguments: { teamPlayerIds: team },
      }
    }

    if (state.phase === GAME_PHASES.TEAM_VOTING) {
      return {
        name: 'submitVote',
        arguments: { approve: true },
      }
    }

    if (state.phase === GAME_PHASES.QUEST_ACTIONS) {
      if (!state.proposedTeam.playerIds.includes(this.playerId)) return null
      return {
        name: 'submitQuestAction',
        arguments: {
          action:
            alignment === ALIGNMENTS.EVIL
              ? QUEST_ACTIONS.FAIL
              : QUEST_ACTIONS.SUCCESS,
        },
      }
    }

    if (state.phase === GAME_PHASES.ASSASSINATION) {
      if (role !== ROLES.ASSASSIN) return null
      const candidates = privateInformation.merlinPlayerIds
      const targetId =
        candidates.find((candidate) => candidate !== this.playerId) ??
        state.players.find((player) => player.id !== this.playerId)?.id
      return {
        name: 'submitAssassination',
        arguments: { targetId },
      }
    }
    return null
  }

  getCycleCount() {
    return this.#cycles
  }
}
