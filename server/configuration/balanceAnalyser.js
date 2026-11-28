import {
  ALIGNMENTS,
  ROLE_DEFINITIONS,
  ROLE_IDS,
  ROLES,
} from '../engine/roles.js'
import { validateConfiguration } from './configurationValidator.js'
import { DEFAULT_DISTRIBUTIONS, getQuestRules } from './presets.js'

function createWarning(id, severity, roles, settings, explanation, consequence, suggestion) {
  return {
    id,
    severity,
    roles,
    settings,
    explanation,
    gameplayConsequence: consequence,
    suggestedAdjustment: suggestion,
  }
}

export function analyseConfiguration(configuration) {
  const validation = validateConfiguration(configuration)
  if (!validation.valid) {
    return {
      status: 'INVALID',
      valid: false,
      errors: validation.errors,
      warnings: [],
    }
  }

  const { playerCount, goodCount, evilCount, roleCounts, rules = {} } = configuration
  const warnings = []
  const counts = Object.fromEntries(
    ROLE_IDS.map((roleId) => [
      roleId,
      Object.hasOwn(roleCounts, roleId) ? roleCounts[roleId] : 0,
    ]),
  )
  const standardDistribution = DEFAULT_DISTRIBUTIONS[playerCount]
  const informationRoles = [ROLES.MERLIN, ROLES.PERCIVAL].filter(
    (roleId) => counts[roleId] > 0,
  )
  const informationRoleCount = informationRoles.reduce(
    (total, roleId) => total + counts[roleId],
    0,
  )
  const disruptingRoles = ROLE_IDS.filter(
    (roleId) =>
      ROLE_DEFINITIONS[roleId].alignment === ALIGNMENTS.EVIL &&
      ROLE_DEFINITIONS[roleId].informationDisrupting &&
      counts[roleId] > 0,
  )
  const disruptingRoleCount = disruptingRoles.reduce(
    (total, roleId) => total + counts[roleId],
    0,
  )
  const disruptingRoleSummary = disruptingRoles
    .map(
      (roleId) =>
        `${ROLE_DEFINITIONS[roleId].name}${counts[roleId] > 1 ? ` (${counts[roleId]} copies)` : ''}`,
    )
    .join(', ')

  if (validation.nonstandardDistribution) {
    warnings.push(
      createWarning(
        'NONSTANDARD_FACTION_DISTRIBUTION',
        'medium',
        [],
        { goodCount, evilCount, playerCount },
        `This ${playerCount}-player match uses ${goodCount} Good and ${evilCount} Evil players rather than the standard distribution (${standardDistribution.good} Good and ${standardDistribution.evil} Evil).`,
        'The changed faction ratio may shift the difficulty toward the faction with fewer players.',
        'Consider the standard distribution or document this custom distribution for later comparisons.',
      ),
    )
  }

  if (informationRoleCount === 0) {
    warnings.push(
      createWarning(
        'NO_INFORMATION_BEARING_GOOD_ROLES',
        'medium',
        [ROLES.MERLIN, ROLES.PERCIVAL],
        {},
        'Neither Merlin nor Percival is present.',
        'Good has no role-based identity information and may need to rely more heavily on public evidence.',
        'Consider adding Merlin, Percival, or both if the intended match should include Good-side role information.',
      ),
    )
  } else if (informationRoleCount > Math.ceil(goodCount / 2)) {
    warnings.push(
      createWarning(
        'HIGH_INFORMATION_ROLE_DENSITY',
        'low',
        informationRoles,
        { goodCount },
        `${informationRoleCount} information-bearing roles are assigned among ${goodCount} Good players.`,
        'A high share of informed Good roles may reduce uncertainty for the Good team.',
        'Consider replacing an information-bearing role with a Loyal Servant if more uncertainty is desired.',
      ),
    )
  }

  if (counts[ROLES.MERLIN] === 0) {
    warnings.push(
      createWarning(
        'MERLIN_ABSENT',
        'low',
        [ROLES.MERLIN],
        { assassination: rules.assassination ?? true },
        'Merlin is absent from this configuration.',
        rules.assassination === false
          ? 'Good has no Merlin role information.'
          : 'Good has no Merlin role information, and Evil has no Merlin target for its final assassination attempt.',
        rules.assassination === false
          ? 'Add Merlin if Good-side role information is intended.'
          : 'Add Merlin or disable the assassination rule.',
      ),
    )
  }

  if (counts[ROLES.PERCIVAL] === 0) {
    warnings.push(
      createWarning(
        'PERCIVAL_ABSENT',
        'low',
        [ROLES.PERCIVAL],
        {},
        'Percival is absent from this configuration.',
        'There is no Good role whose information can help distinguish Merlin from Morgana.',
        'Add Percival if that identity-uncertainty interaction is desired.',
      ),
    )
  }

  if (counts[ROLES.MORGANA] > 0 && counts[ROLES.PERCIVAL] > 0) {
    warnings.push(
      createWarning(
        'PERCIVAL_MORGANA_DECEPTION',
        'medium',
        [ROLES.PERCIVAL, ROLES.MORGANA],
        {},
        'Morgana appears to Percival as a possible Merlin identity.',
        'Percival receives plausible but ambiguous identity information, which can delay Good coordination.',
        'Remove Morgana if a less ambiguous Percival signal is intended.',
      ),
    )
  }

  if (counts[ROLES.MORDRED] > 0 && counts[ROLES.MERLIN] > 0) {
    warnings.push(
      createWarning(
        'MORDRED_CONCEALED_FROM_MERLIN',
        'medium',
        [ROLES.MERLIN, ROLES.MORDRED],
        {},
        "Mordred is Evil but is hidden from Merlin's Evil-player information.",
        'Merlin has less complete information about the Evil team, potentially making Good-side deductions harder.',
        'Remove Mordred if Merlin is intended to see every Evil player.',
      ),
    )
  }

  if (counts[ROLES.OBERON] > 0) {
    warnings.push(
      createWarning(
        'OBERON_INFORMATION_ISOLATION',
        'medium',
        [ROLES.OBERON],
        {},
        'Oberon is not revealed to other Evil players and receives no Evil-alignment information.',
        'Oberon may act without coordinated Evil-team knowledge, while other Evil players do not know Oberon’s identity.',
        'Remove Oberon if coordinated Evil information is preferred.',
      ),
    )
  }

  if (disruptingRoleCount > 1) {
    warnings.push(
      createWarning(
        'MULTIPLE_EVIL_INFORMATION_DISRUPTORS',
        'medium',
        disruptingRoles,
        { count: disruptingRoleCount },
        `The configuration combines ${disruptingRoleSummary}.`,
        'Several roles that disrupt or complicate Good-side information may make the match harder for Good.',
        'Consider removing one information-disrupting Evil role if the resulting difficulty is not intended.',
      ),
    )
  }

  const metrics = {
    playerCount,
    goodCount,
    evilCount,
    standardDistribution: {
      ...standardDistribution,
      matchesSelectedDistribution: !validation.nonstandardDistribution,
    },
    informationBearingGoodRoles: informationRoles,
    informationBearingGoodPlayers: informationRoleCount,
    evilInformationDisruptors: disruptingRoles,
    evilInformationDisruptorCount: disruptingRoleCount,
    ordinaryGoodPlayers: counts[ROLES.LOYAL_SERVANT],
    ordinaryEvilPlayers: counts[ROLES.MINION],
    rolesPresent: Object.fromEntries(
      ROLE_IDS.map((roleId) => [roleId, counts[roleId] > 0]),
    ),
    rules: { assassination: rules.assassination ?? true },
    questStructure: getQuestRules(playerCount),
  }

  return {
    status: warnings.length === 0 ? 'VALID' : 'VALID WITH WARNINGS',
    valid: true,
    errors: [],
    warnings,
    metrics,
  }
}
