import { ALIGNMENTS, ROLE_DEFINITIONS, ROLES } from './roles.js'
import { GAME_PHASES, QUEST_ACTIONS } from './rules.js'

export class GameActionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'GameActionError'
    this.code = code
  }
}

function assertPlayer(state, playerId) {
  if (typeof playerId !== 'string' || playerId.length === 0) {
    throw new GameActionError('INVALID_PLAYER', 'A valid player ID is required.')
  }
  const player = state.players.find((candidate) => candidate.id === playerId)
  if (!player) {
    throw new GameActionError('UNKNOWN_PLAYER', `Unknown player ID: ${playerId}.`)
  }
  return player
}

function assertPhase(state, expectedPhase) {
  if (state.phase !== expectedPhase) {
    throw new GameActionError(
      'INVALID_PHASE',
      `This action requires phase "${expectedPhase}", but the game is in "${state.phase}".`,
    )
  }
}

export function validateTeamProposal(state, leaderId, teamPlayerIds) {
  assertPhase(state, GAME_PHASES.TEAM_PROPOSAL)
  assertPlayer(state, leaderId)
  const currentLeader = state.players[state.leaderIndex]
  if (currentLeader.id !== leaderId) {
    throw new GameActionError(
      'NOT_LEADER',
      `Only the current leader (${currentLeader.id}) may propose a team.`,
    )
  }
  if (!Array.isArray(teamPlayerIds)) {
    throw new GameActionError('INVALID_TEAM', 'A team must be provided as an array of player IDs.')
  }

  const quest = state.rules.quests[state.questNumber - 1]
  if (!quest || teamPlayerIds.length !== quest.teamSize) {
    throw new GameActionError(
      'INVALID_TEAM_SIZE',
      `Quest ${state.questNumber} requires exactly ${quest?.teamSize ?? 'a defined number of'} players.`,
    )
  }

  const selected = new Set()
  for (const playerId of teamPlayerIds) {
    assertPlayer(state, playerId)
    if (selected.has(playerId)) {
      throw new GameActionError(
        'DUPLICATE_TEAM_MEMBER',
        `Player ${playerId} appears more than once in the team.`,
      )
    }
    selected.add(playerId)
  }
}

export function validateVote(state, playerId, approve) {
  assertPhase(state, GAME_PHASES.TEAM_VOTING)
  assertPlayer(state, playerId)
  if (typeof approve !== 'boolean') {
    throw new GameActionError('INVALID_VOTE', 'A team vote must be true or false.')
  }
  if (Object.hasOwn(state.currentProposal.votes, playerId)) {
    throw new GameActionError(
      'DUPLICATE_VOTE',
      `Player ${playerId} has already voted on this proposal.`,
    )
  }
}

export function validateQuestAction(state, playerId, action) {
  assertPhase(state, GAME_PHASES.QUEST_ACTIONS)
  const player = assertPlayer(state, playerId)
  if (!state.currentProposal.teamPlayerIds.includes(playerId)) {
    throw new GameActionError(
      'NOT_ON_QUEST_TEAM',
      `Player ${playerId} is not on the current quest team.`,
    )
  }
  if (Object.hasOwn(state.questActions, playerId)) {
    throw new GameActionError(
      'DUPLICATE_QUEST_ACTION',
      `Player ${playerId} has already submitted a quest action.`,
    )
  }
  if (action !== QUEST_ACTIONS.SUCCESS && action !== QUEST_ACTIONS.FAIL) {
    throw new GameActionError(
      'INVALID_QUEST_ACTION',
      `Quest action must be "${QUEST_ACTIONS.SUCCESS}" or "${QUEST_ACTIONS.FAIL}".`,
    )
  }
  if (action === QUEST_ACTIONS.FAIL && player.alignment !== ALIGNMENTS.EVIL) {
    throw new GameActionError(
      'GOOD_CANNOT_FAIL',
      'Good players may only submit a Success action.',
    )
  }
}

export function validateAssassination(state, assassinId, targetId) {
  assertPhase(state, GAME_PHASES.ASSASSINATION)
  const assassin = assertPlayer(state, assassinId)
  if (assassin.role !== ROLES.ASSASSIN) {
    throw new GameActionError(
      'NOT_ASSASSIN',
      'Only the Assassin may submit the final assassination target.',
    )
  }
  assertPlayer(state, targetId)
  if (targetId === assassinId) {
    throw new GameActionError(
      'INVALID_ASSASSINATION_TARGET',
      'The Assassin cannot target themself.',
    )
  }
}
