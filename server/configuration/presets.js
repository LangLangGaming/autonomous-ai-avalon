import { ROLES } from '../engine/roles.js'

export const DEFAULT_DISTRIBUTIONS = Object.freeze({
  5: Object.freeze({ good: 3, evil: 2 }),
  6: Object.freeze({ good: 4, evil: 2 }),
  7: Object.freeze({ good: 4, evil: 3 }),
  8: Object.freeze({ good: 5, evil: 3 }),
  9: Object.freeze({ good: 6, evil: 3 }),
  10: Object.freeze({ good: 6, evil: 4 }),
})

export const QUEST_TEAM_SIZES = Object.freeze({
  5: Object.freeze([2, 3, 2, 3, 3]),
  6: Object.freeze([2, 3, 4, 3, 4]),
  7: Object.freeze([2, 3, 3, 4, 4]),
  8: Object.freeze([3, 4, 4, 5, 5]),
  9: Object.freeze([3, 4, 4, 5, 5]),
  10: Object.freeze([3, 4, 4, 5, 5]),
})

export function getQuestRules(playerCount) {
  const teamSizes = QUEST_TEAM_SIZES[playerCount]
  if (!teamSizes) return undefined

  return teamSizes.map((teamSize, index) => ({
    quest: index + 1,
    teamSize,
    failThreshold: index === 3 && playerCount >= 7 ? 2 : 1,
  }))
}

export function createDefaultConfiguration(playerCount) {
  const distribution = DEFAULT_DISTRIBUTIONS[playerCount]
  if (!distribution) {
    throw new RangeError('Player count must be an integer from 5 through 10.')
  }

  return {
    playerCount,
    goodCount: distribution.good,
    evilCount: distribution.evil,
    roleCounts: {
      [ROLES.MERLIN]: 1,
      [ROLES.PERCIVAL]: 0,
      [ROLES.LOYAL_SERVANT]: distribution.good - 1,
      [ROLES.ASSASSIN]: 1,
      [ROLES.MORGANA]: 0,
      [ROLES.MORDRED]: 0,
      [ROLES.MINION]: distribution.evil - 1,
      [ROLES.OBERON]: 0,
    },
    rules: { assassination: true },
  }
}
