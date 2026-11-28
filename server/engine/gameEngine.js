import { randomInt } from 'node:crypto'
import { validateConfiguration } from '../configuration/configurationValidator.js'
import { getPrivateRoleInformation } from './roleInformation.js'
import {
  ALIGNMENTS,
  ROLE_DEFINITIONS,
  ROLE_IDS,
  ROLES,
} from './roles.js'
import {
  GameActionError,
  validateAssassination,
  validateQuestAction,
  validateTeamProposal,
  validateVote,
} from './actionValidator.js'
import { createInitialGameState } from './gameState.js'
import { GAME_PHASES, QUEST_ACTIONS } from './rules.js'

function secureShuffle(roles) {
  for (let index = roles.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1)
    ;[roles[index], roles[swapIndex]] = [roles[swapIndex], roles[index]]
  }
  return roles
}

function createRoleList(configuration) {
  return ROLE_IDS.flatMap((roleId) =>
    Array.from(
      {
        length: Object.hasOwn(configuration.roleCounts, roleId)
          ? configuration.roleCounts[roleId]
          : 0,
      },
      () => roleId,
    ),
  )
}

function validatePlayerIds(playerIds, expectedCount) {
  if (!Array.isArray(playerIds) || playerIds.length !== expectedCount) {
    throw new TypeError(
      `Exactly ${expectedCount} player IDs are required to create this game.`,
    )
  }

  const seen = new Set()
  for (const playerId of playerIds) {
    if (
      typeof playerId !== 'string' ||
      playerId.trim().length === 0 ||
      seen.has(playerId)
    ) {
      throw new TypeError('Player IDs must be unique, non-empty strings.')
    }
    seen.add(playerId)
  }
}

function validateShuffledRoles(roles, expectedRoles) {
  if (!Array.isArray(roles) || roles.length !== expectedRoles.length) {
    throw new TypeError('The role shuffler must return every configured role exactly once.')
  }

  const counts = new Map()
  for (const roleId of expectedRoles) {
    counts.set(roleId, (counts.get(roleId) ?? 0) + 1)
  }
  for (const roleId of roles) {
    const remaining = counts.get(roleId) ?? 0
    if (!Object.hasOwn(ROLE_DEFINITIONS, roleId) || remaining === 0) {
      throw new TypeError('The role shuffler returned an invalid role assignment.')
    }
    counts.set(roleId, remaining - 1)
  }
  if ([...counts.values()].some((count) => count !== 0)) {
    throw new TypeError('The role shuffler did not preserve the configured role composition.')
  }
}

function clone(value) {
  return structuredClone(value)
}

export class GameEngine {
  #state
  #eventBus = null
  #matchId = null

  constructor(
    configuration,
    playerIds,
    { shuffle = secureShuffle, eventBus = null, matchId = null } = {},
  ) {
    const validation = validateConfiguration(configuration)
    if (!validation.valid) {
      throw new TypeError(
        `Cannot create a game from an invalid configuration: ${validation.errors.join(' ')}`,
      )
    }
    if (typeof shuffle !== 'function') {
      throw new TypeError('The role shuffler must be a function.')
    }

    validatePlayerIds(playerIds, configuration.playerCount)
    const configuredRoles = createRoleList(configuration)
    const assignedRoles = shuffle([...configuredRoles])
    validateShuffledRoles(assignedRoles, configuredRoles)

    this.#state = createInitialGameState(configuration, playerIds, assignedRoles)
    if (eventBus !== null) {
      this.attachEventBus(eventBus, matchId)
    }
    this.#record('game.started', {
      playerCount: configuration.playerCount,
      goodCount: configuration.goodCount,
      evilCount: configuration.evilCount,
      leaderId: playerIds[0],
    })
  }

  getPublicState() {
    const state = this.#state
    const currentQuest = state.rules.quests[state.questNumber - 1] ?? null
    return clone({
      phase: state.phase,
      playerCount: state.players.length,
      players: state.players.map(({ id }) => ({ id })),
      questNumber: state.questNumber,
      currentQuest,
      leaderId: state.players[state.leaderIndex].id,
      proposedTeam: state.currentProposal
        ? {
            leaderId: state.currentProposal.leaderId,
            playerIds: [...state.currentProposal.teamPlayerIds],
          }
        : null,
      votesSubmitted: state.currentProposal
        ? Object.keys(state.currentProposal.votes).length
        : 0,
      questActionsSubmitted: Object.keys(state.questActions).length,
      consecutiveRejectedTeams: state.consecutiveRejectedTeams,
      scores: state.scores,
      questResults: state.questResults,
      winner: state.winner,
      endReason: state.endReason,
    })
  }

  getPlayerPrivateInformation(playerId) {
    const assignments = this.#state.players.map(({ id, role }) => ({
      playerId: id,
      role,
    }))
    return getPrivateRoleInformation(assignments, playerId)
  }

  getEvents({ afterSequence = 0 } = {}) {
    if (!Number.isInteger(afterSequence) || afterSequence < 0) {
      throw new TypeError('afterSequence must be a non-negative integer.')
    }
    return clone(
      this.#state.events.filter((event) => event.sequence > afterSequence),
    )
  }

  attachEventBus(eventBus, matchId) {
    if (!eventBus || typeof eventBus.publish !== 'function') {
      throw new TypeError('Event bus must provide a publish(event) method.')
    }
    if (typeof matchId !== 'string' || matchId.trim().length === 0) {
      throw new TypeError('A non-empty match ID is required to publish events.')
    }
    if (this.#eventBus) {
      throw new Error('An event bus is already attached to this game.')
    }
    this.#eventBus = eventBus
    this.#matchId = matchId
  }

  proposeTeam(leaderId, teamPlayerIds) {
    validateTeamProposal(this.#state, leaderId, teamPlayerIds)
    this.#state.currentProposal = {
      leaderId,
      teamPlayerIds: [...teamPlayerIds],
      votes: {},
    }
    this.#state.phase = GAME_PHASES.TEAM_VOTING
    this.#record('team.proposed', {
      questNumber: this.#state.questNumber,
      leaderId,
      teamPlayerIds: [...teamPlayerIds],
    })
    return { accepted: true }
  }

  submitVote(playerId, approve) {
    validateVote(this.#state, playerId, approve)
    this.#state.currentProposal.votes[playerId] = approve
    if (Object.keys(this.#state.currentProposal.votes).length < this.#state.players.length) {
      return { resolved: false }
    }

    return this.#resolveVote()
  }

  submitQuestAction(playerId, action) {
    validateQuestAction(this.#state, playerId, action)
    this.#state.questActions[playerId] = action
    if (
      Object.keys(this.#state.questActions).length <
      this.#state.currentProposal.teamPlayerIds.length
    ) {
      return { resolved: false }
    }

    return this.#resolveQuest()
  }

  submitAssassination(assassinId, targetId) {
    validateAssassination(this.#state, assassinId, targetId)
    const correct = this.#state.players.find((player) => player.id === targetId)?.role === ROLES.MERLIN
    const winner = correct ? ALIGNMENTS.EVIL : ALIGNMENTS.GOOD
    this.#state.phase = GAME_PHASES.FINISHED
    this.#state.winner = winner
    this.#state.endReason = correct
      ? 'assassination_succeeded'
      : 'assassination_failed'
    this.#record('assassination.resolved', {
      targetId,
      succeeded: correct,
      winner,
    })
    this.#recordGameEnded()
    return { resolved: true, winner, succeeded: correct }
  }

  #resolveVote() {
    const state = this.#state
    const proposal = state.currentProposal
    const votes = state.players.map((player) => ({
      playerId: player.id,
      approve: proposal.votes[player.id],
    }))
    const approveCount = votes.filter((vote) => vote.approve).length
    const approved = approveCount > state.players.length / 2

    if (approved) {
      state.consecutiveRejectedTeams = 0
      state.questActions = {}
      state.phase = GAME_PHASES.QUEST_ACTIONS
      this.#record('team.vote_resolved', {
        questNumber: state.questNumber,
        leaderId: proposal.leaderId,
        teamPlayerIds: [...proposal.teamPlayerIds],
        votes,
        approveCount,
        rejectCount: votes.length - approveCount,
        approved,
      })
      this.#record('quest.started', {
        questNumber: state.questNumber,
        teamPlayerIds: [...proposal.teamPlayerIds],
        failThreshold: state.rules.quests[state.questNumber - 1].failThreshold,
      })
      return { resolved: true, approved }
    }

    state.consecutiveRejectedTeams += 1
    state.currentProposal = null
    if (state.consecutiveRejectedTeams >= state.rules.rejectionLimit) {
      state.phase = GAME_PHASES.FINISHED
      state.winner = ALIGNMENTS.EVIL
      state.endReason = 'five_consecutive_rejected_teams'
      this.#record('team.vote_resolved', {
        questNumber: state.questNumber,
        leaderId: proposal.leaderId,
        teamPlayerIds: [...proposal.teamPlayerIds],
        votes,
        approveCount,
        rejectCount: votes.length - approveCount,
        approved,
      })
      this.#finishGame(ALIGNMENTS.EVIL, 'five_consecutive_rejected_teams')
      return { resolved: true, approved, winner: state.winner }
    }

    this.#rotateLeader()
    state.phase = GAME_PHASES.TEAM_PROPOSAL
    this.#record('team.vote_resolved', {
      questNumber: state.questNumber,
      leaderId: proposal.leaderId,
      teamPlayerIds: [...proposal.teamPlayerIds],
      votes,
      approveCount,
      rejectCount: votes.length - approveCount,
      approved,
    })
    return {
      resolved: true,
      approved,
      consecutiveRejectedTeams: state.consecutiveRejectedTeams,
      nextLeaderId: state.players[state.leaderIndex].id,
    }
  }

  #resolveQuest() {
    const state = this.#state
    const quest = state.rules.quests[state.questNumber - 1]
    const failCount = Object.values(state.questActions).filter(
      (action) => action === QUEST_ACTIONS.FAIL,
    ).length
    const failed = failCount >= quest.failThreshold
    const outcome = failed ? ALIGNMENTS.EVIL : ALIGNMENTS.GOOD
    const result = {
      questNumber: state.questNumber,
      teamPlayerIds: [...state.currentProposal.teamPlayerIds],
      failCount,
      failThreshold: quest.failThreshold,
      outcome,
    }
    state.questResults.push(result)
    state.scores[outcome] += 1
    state.currentProposal = null
    state.questActions = {}
    state.consecutiveRejectedTeams = 0
    this.#record('quest.resolved', result)

    if (state.scores.evil >= state.rules.questsToWin) {
      this.#finishGame(ALIGNMENTS.EVIL, 'three_failed_quests')
    } else if (state.scores.good >= state.rules.questsToWin) {
      if (state.rules.assassination) {
        state.phase = GAME_PHASES.ASSASSINATION
        this.#record('assassination.started', {})
      } else {
        this.#finishGame(ALIGNMENTS.GOOD, 'three_successful_quests')
      }
    } else {
      state.questNumber += 1
      this.#rotateLeader()
      state.phase = GAME_PHASES.TEAM_PROPOSAL
      this.#record('quest.next', {
        questNumber: state.questNumber,
        leaderId: state.players[state.leaderIndex].id,
      })
    }

    return {
      resolved: true,
      quest: clone(result),
      phase: state.phase,
      winner: state.winner,
    }
  }

  #rotateLeader() {
    this.#state.leaderIndex =
      (this.#state.leaderIndex + 1) % this.#state.players.length
  }

  #finishGame(winner, reason) {
    this.#state.phase = GAME_PHASES.FINISHED
    this.#state.winner = winner
    this.#state.endReason = reason
    this.#recordGameEnded()
  }

  #recordGameEnded() {
    this.#record('game.ended', {
      winner: this.#state.winner,
      reason: this.#state.endReason,
      scores: { ...this.#state.scores },
    })
  }

  #record(type, payload) {
    const event = {
      sequence: this.#state.events.length + 1,
      type,
      payload: clone(payload),
    }
    this.#state.events.push(event)
    if (this.#eventBus) {
      this.#eventBus.publish({
        matchId: this.#matchId,
        event: clone(event),
        publicState: this.getPublicState(),
      })
    }
  }
}

export { GameActionError }

export function createGame(configuration, playerIds, options) {
  return new GameEngine(configuration, playerIds, options)
}
