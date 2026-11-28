import { ALIGNMENTS, ROLE_DEFINITIONS } from './roles.js'
import { GAME_PHASES, getGameRules } from './rules.js'

export function createInitialGameState(configuration, playerIds, assignedRoles) {
  const players = playerIds.map((id, index) => {
    const role = assignedRoles[index]
    return {
      id,
      role,
      alignment: ROLE_DEFINITIONS[role].alignment,
    }
  })

  return {
    configuration: structuredClone(configuration),
    rules: getGameRules(configuration),
    players,
    phase: GAME_PHASES.TEAM_PROPOSAL,
    questNumber: 1,
    leaderIndex: 0,
    currentProposal: null,
    questActions: {},
    consecutiveRejectedTeams: 0,
    scores: { good: 0, evil: 0 },
    questResults: [],
    winner: null,
    endReason: null,
    events: [],
  }
}
