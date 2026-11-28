import { getQuestRules } from '../configuration/presets.js'

export const GAME_PHASES = Object.freeze({
  TEAM_PROPOSAL: 'team_proposal',
  TEAM_VOTING: 'team_voting',
  QUEST_ACTIONS: 'quest_actions',
  ASSASSINATION: 'assassination',
  FINISHED: 'finished',
})

export const QUEST_ACTIONS = Object.freeze({
  SUCCESS: 'success',
  FAIL: 'fail',
})

export const MAX_CONSECUTIVE_REJECTIONS = 5
export const QUESTS_TO_WIN = 3

export function getGameRules(configuration) {
  const quests = getQuestRules(configuration.playerCount)
  if (!quests) {
    throw new RangeError(
      `No quest rules are defined for ${configuration.playerCount} players.`,
    )
  }

  return {
    quests,
    assassination: configuration.rules?.assassination ?? true,
    rejectionLimit: MAX_CONSECUTIVE_REJECTIONS,
    questsToWin: QUESTS_TO_WIN,
  }
}
