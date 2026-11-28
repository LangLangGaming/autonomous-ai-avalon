import {
  ALIGNMENTS,
  ROLE_DEFINITIONS,
  ROLE_IDS,
} from '../engine/roles.js'
import {
  DEFAULT_DISTRIBUTIONS,
  getQuestRules,
} from './presets.js'

const isRecord = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

export function validateConfiguration(configuration) {
  const errors = []
  if (!isRecord(configuration)) {
    return {
      valid: false,
      errors: ['Configuration must be an object.'],
    }
  }

  const {
    playerCount,
    goodCount,
    evilCount,
    roleCounts,
    roleMultiplicity = {},
    rules = {},
  } = configuration
  const validPlayerCount =
    Number.isInteger(playerCount) && playerCount >= 5 && playerCount <= 10

  if (!validPlayerCount) {
    errors.push('Player count must be an integer from 5 through 10.')
  }
  if (!Number.isInteger(goodCount) || goodCount < 0) {
    errors.push('Good player count must be a non-negative integer.')
  }
  if (!Number.isInteger(evilCount) || evilCount < 0) {
    errors.push('Evil player count must be a non-negative integer.')
  }
  if (
    Number.isInteger(playerCount) &&
    Number.isInteger(goodCount) &&
    Number.isInteger(evilCount) &&
    goodCount + evilCount !== playerCount
  ) {
    errors.push('Good and Evil player counts must sum to the player count.')
  }

  if (!isRecord(roleCounts)) {
    errors.push('Role counts must be an object keyed by supported role IDs.')
  }
  if (!isRecord(roleMultiplicity)) {
    errors.push('Role multiplicity limits must be an object keyed by supported role IDs.')
  }
  if (!isRecord(rules)) {
    errors.push('Rules must be an object.')
  }

  const safeRoleCounts = isRecord(roleCounts) ? roleCounts : {}
  const safeRoleMultiplicity = isRecord(roleMultiplicity) ? roleMultiplicity : {}
  const safeRules = isRecord(rules) ? rules : {}
  const countFor = (roleId) =>
    Object.hasOwn(safeRoleCounts, roleId) ? safeRoleCounts[roleId] : 0

  for (const roleId of Object.keys(safeRoleCounts)) {
    if (!Object.hasOwn(ROLE_DEFINITIONS, roleId)) {
      errors.push(`Unsupported role: ${roleId}.`)
    }
  }
  for (const [roleId, limit] of Object.entries(safeRoleMultiplicity)) {
    if (!Object.hasOwn(ROLE_DEFINITIONS, roleId)) {
      errors.push(`Unsupported role multiplicity setting: ${roleId}.`)
    } else if (limit !== null && (!Number.isInteger(limit) || limit < 0)) {
      errors.push(`Multiplicity limit for ${roleId} must be a non-negative integer or null.`)
    }
  }
  for (const roleId of ROLE_IDS) {
    const count = countFor(roleId)
    const defaultLimit = ROLE_DEFINITIONS[roleId].unique ? 1 : null
    const limit = Object.hasOwn(safeRoleMultiplicity, roleId)
      ? safeRoleMultiplicity[roleId]
      : defaultLimit
    if (!Number.isInteger(count) || count < 0) {
      errors.push(`Count for ${roleId} must be a non-negative integer.`)
    } else if (limit !== null && Number.isInteger(limit) && count > limit) {
      errors.push(
        `${ROLE_DEFINITIONS[roleId].name} may appear at most ${limit === 1 ? 'once' : `${limit} times`} under the configured multiplicity limit.`,
      )
    }
  }

  for (const ruleName of Object.keys(safeRules)) {
    if (ruleName !== 'assassination') {
      errors.push(`Unsupported rule: ${ruleName}.`)
    }
  }
  if (
    Object.hasOwn(safeRules, 'assassination') &&
    typeof safeRules.assassination !== 'boolean'
  ) {
    errors.push('The assassination rule must be a boolean.')
  }
  const assassinationEnabled = safeRules.assassination ?? true

  let assignedGood = 0
  let assignedEvil = 0
  for (const roleId of ROLE_IDS) {
    const count = countFor(roleId)
    if (!Number.isInteger(count) || count < 0) continue
    if (ROLE_DEFINITIONS[roleId].alignment === ALIGNMENTS.GOOD) {
      assignedGood += count
    } else {
      assignedEvil += count
    }
  }

  if (
    Number.isInteger(goodCount) &&
    goodCount >= 0 &&
    assignedGood !== goodCount
  ) {
    errors.push(`Good role total is ${assignedGood}, but goodCount is ${goodCount}.`)
  }
  if (
    Number.isInteger(evilCount) &&
    evilCount >= 0 &&
    assignedEvil !== evilCount
  ) {
    errors.push(`Evil role total is ${assignedEvil}, but evilCount is ${evilCount}.`)
  }
  if (
    Number.isInteger(playerCount) &&
    playerCount >= 0 &&
    assignedGood + assignedEvil !== playerCount
  ) {
    errors.push(
      `Exactly one role must be assigned to each player; received ${assignedGood + assignedEvil} roles for ${playerCount} players.`,
    )
  }

  if (assassinationEnabled) {
    if (countFor('assassin') !== 1) {
      errors.push('Exactly one Assassin is required when assassination is enabled.')
    }
    if (countFor('merlin') !== 1) {
      errors.push('Exactly one Merlin is required when assassination is enabled.')
    }
  }

  if (validPlayerCount) {
    const questRules = getQuestRules(playerCount)
    if (!questRules || questRules.length !== 5) {
      errors.push(`Quest rules are not defined for ${playerCount} players.`)
    }
  }

  const defaultDistribution = DEFAULT_DISTRIBUTIONS[playerCount]
  const nonstandardDistribution =
    defaultDistribution &&
    Number.isInteger(goodCount) &&
    Number.isInteger(evilCount) &&
    (goodCount !== defaultDistribution.good ||
      evilCount !== defaultDistribution.evil)

  return {
    valid: errors.length === 0,
    errors,
    nonstandardDistribution: Boolean(nonstandardDistribution),
  }
}
