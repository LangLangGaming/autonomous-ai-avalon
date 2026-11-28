import { describe, expect, it } from 'vitest'
import { analyseConfiguration } from '../configuration/balanceAnalyser.js'
import {
  validateConfiguration,
} from '../configuration/configurationValidator.js'
import {
  createDefaultConfiguration,
  DEFAULT_DISTRIBUTIONS,
  getQuestRules,
  QUEST_TEAM_SIZES,
} from '../configuration/presets.js'
import { getPrivateRoleInformation } from '../engine/roleInformation.js'
import { ROLES } from '../engine/roles.js'

function configFor(playerCount, goodRoles, evilRoles, options = {}) {
  const distribution = options.distribution ?? {
    good: goodRoles.reduce((total, [, count = 1]) => total + count, 0),
    evil: evilRoles.reduce((total, [, count = 1]) => total + count, 0),
  }
  const roleCounts = Object.fromEntries(
    Object.values(ROLES).map((roleId) => [roleId, 0]),
  )

  for (const [roleId, count = 1] of [...goodRoles, ...evilRoles]) {
    roleCounts[roleId] = count
  }

  return {
    playerCount,
    goodCount: distribution.good,
    evilCount: distribution.evil,
    roleCounts,
    rules: { assassination: options.assassination ?? true },
  }
}

const standardFive = () =>
  configFor(
    5,
    [
      [ROLES.MERLIN],
      [ROLES.PERCIVAL],
      [ROLES.LOYAL_SERVANT],
    ],
    [
      [ROLES.ASSASSIN],
      [ROLES.MINION],
    ],
  )

describe('role definitions and default configuration', () => {
  it('provides defaults and quest sizes for every supported player count', () => {
    for (let playerCount = 5; playerCount <= 10; playerCount += 1) {
      const distribution = DEFAULT_DISTRIBUTIONS[playerCount]
      const configuration = createDefaultConfiguration(playerCount)
      const questRules = getQuestRules(playerCount)

      expect(distribution.good + distribution.evil).toBe(playerCount)
      expect(configuration.goodCount).toBe(distribution.good)
      expect(configuration.evilCount).toBe(distribution.evil)
      expect(validateConfiguration(configuration).valid).toBe(true)
      expect(QUEST_TEAM_SIZES[playerCount]).toHaveLength(5)
      expect(questRules).toHaveLength(5)
      expect(questRules[3].failThreshold).toBe(playerCount >= 7 ? 2 : 1)
      expect(questRules.filter((quest) => quest.failThreshold === 2)).toHaveLength(
        playerCount >= 7 ? 1 : 0,
      )
    }

    expect(() => createDefaultConfiguration(4)).toThrow(RangeError)
  })

  it('validates the standard five-player composition', () => {
    const configuration = standardFive()
    expect(validateConfiguration(configuration)).toMatchObject({
      valid: true,
      errors: [],
      nonstandardDistribution: false,
    })
    expect(analyseConfiguration(configuration)).toMatchObject({
      status: 'VALID',
      valid: true,
      warnings: [],
    })
  })

  it('supports the five-player Merlin, Percival, Morgana composition', () => {
    const configuration = configFor(
      5,
      [
        [ROLES.MERLIN],
        [ROLES.PERCIVAL],
        [ROLES.LOYAL_SERVANT],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORGANA],
      ],
    )

    expect(validateConfiguration(configuration).valid).toBe(true)
    const result = analyseConfiguration(configuration)
    expect(result.status).toBe('VALID WITH WARNINGS')
    expect(result.warnings.map((warning) => warning.id)).toContain(
      'PERCIVAL_MORGANA_DECEPTION',
    )
  })

  it('supports the five-player Merlin, Percival, Mordred composition', () => {
    const configuration = configFor(
      5,
      [
        [ROLES.MERLIN],
        [ROLES.PERCIVAL],
        [ROLES.LOYAL_SERVANT],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORDRED],
      ],
    )

    expect(validateConfiguration(configuration).valid).toBe(true)
    const result = analyseConfiguration(configuration)
    expect(result.warnings.map((warning) => warning.id)).toContain(
      'MORDRED_CONCEALED_FROM_MERLIN',
    )
  })

  it('keeps the legal five-player composition with both Morgana and Mordred selectable', () => {
    const configuration = configFor(
      5,
      [
        [ROLES.MERLIN],
        [ROLES.PERCIVAL],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORGANA],
        [ROLES.MORDRED],
      ],
    )

    expect(validateConfiguration(configuration).valid).toBe(true)
    const result = analyseConfiguration(configuration)
    expect(result.status).toBe('VALID WITH WARNINGS')
    expect(result.warnings.map((warning) => warning.id)).toEqual(
      expect.arrayContaining([
        'NONSTANDARD_FACTION_DISTRIBUTION',
        'PERCIVAL_MORGANA_DECEPTION',
        'MORDRED_CONCEALED_FROM_MERLIN',
        'MULTIPLE_EVIL_INFORMATION_DISRUPTORS',
      ]),
    )
  })

  it('supports an expanded seven-player composition', () => {
    const configuration = configFor(
      7,
      [
        [ROLES.MERLIN],
        [ROLES.PERCIVAL],
        [ROLES.LOYAL_SERVANT, 2],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORGANA],
        [ROLES.MORDRED],
      ],
    )

    expect(validateConfiguration(configuration).valid).toBe(true)
    expect(analyseConfiguration(configuration).valid).toBe(true)
  })

  it('uses unique special-role multiplicities by default and allows explicit limits', () => {
    const configuration = configFor(
      6,
      [
        [ROLES.MERLIN],
        [ROLES.PERCIVAL],
        [ROLES.LOYAL_SERVANT],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORGANA, 2],
      ],
      { distribution: { good: 3, evil: 3 } },
    )

    expect(validateConfiguration(configuration).errors).toContain(
      'Morgana may appear at most once under the configured multiplicity limit.',
    )
    configuration.roleMultiplicity = { [ROLES.MORGANA]: 2 }
    expect(validateConfiguration(configuration).valid).toBe(true)
    const analysis = analyseConfiguration(configuration)
    expect(analysis.warnings).toContainEqual(
      expect.objectContaining({
        id: 'MULTIPLE_EVIL_INFORMATION_DISRUPTORS',
        settings: { count: 2 },
        explanation: expect.stringContaining('Morgana (2 copies)'),
      }),
    )
    expect(analysis.metrics.evilInformationDisruptorCount).toBe(2)
  })

  it('analyses configurations without Merlin or Percival when assassination is disabled', () => {
    const withoutMerlin = configFor(
      5,
      [
        [ROLES.PERCIVAL],
        [ROLES.LOYAL_SERVANT, 2],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MINION],
      ],
      { assassination: false },
    )
    const withoutPercival = configFor(
      5,
      [
        [ROLES.MERLIN],
        [ROLES.LOYAL_SERVANT, 2],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MINION],
      ],
    )

    expect(validateConfiguration(withoutMerlin).valid).toBe(true)
    expect(analyseConfiguration(withoutMerlin).warnings.map((warning) => warning.id))
      .toContain('MERLIN_ABSENT')
    expect(analyseConfiguration(withoutPercival).warnings.map((warning) => warning.id))
      .toContain('PERCIVAL_ABSENT')
  })

  it('reports Oberon isolation and detailed metrics', () => {
    const configuration = configFor(
      5,
      [
        [ROLES.MERLIN],
        [ROLES.PERCIVAL],
        [ROLES.LOYAL_SERVANT],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.OBERON],
      ],
    )
    const result = analyseConfiguration(configuration)
    const warning = result.warnings.find(
      (item) => item.id === 'OBERON_INFORMATION_ISOLATION',
    )

    expect(warning).toBeDefined()
    expect(warning.explanation).toContain('not revealed')
    expect(result.metrics).toMatchObject({
      playerCount: 5,
      goodCount: 3,
      evilCount: 2,
      ordinaryGoodPlayers: 1,
      ordinaryEvilPlayers: 0,
      rules: { assassination: true },
    })
    expect(result.metrics.questStructure).toHaveLength(5)
  })

  it('returns clear invalid results for role multiplicity, alignment, totals and missing required roles', () => {
    const duplicateSpecial = standardFive()
    duplicateSpecial.roleCounts[ROLES.MERLIN] = 2
    duplicateSpecial.roleCounts[ROLES.LOYAL_SERVANT] = 0
    const invalidAlignment = standardFive()
    invalidAlignment.roleCounts[ROLES.LOYAL_SERVANT] = 0
    invalidAlignment.roleCounts[ROLES.MINION] = 2
    const incorrectTotals = standardFive()
    incorrectTotals.roleCounts[ROLES.LOYAL_SERVANT] = 2
    const missingAssassin = standardFive()
    missingAssassin.roleCounts[ROLES.ASSASSIN] = 0
    missingAssassin.roleCounts[ROLES.MINION] = 2
    const missingMerlin = standardFive()
    missingMerlin.roleCounts[ROLES.MERLIN] = 0
    missingMerlin.roleCounts[ROLES.LOYAL_SERVANT] = 2

    expect(validateConfiguration(duplicateSpecial).errors).toContain(
      'Merlin may appear at most once under the configured multiplicity limit.',
    )
    expect(validateConfiguration(invalidAlignment).errors).toContain(
      'Evil role total is 3, but evilCount is 2.',
    )
    expect(validateConfiguration(incorrectTotals).errors).toContain(
      'Good role total is 4, but goodCount is 3.',
    )
    expect(validateConfiguration(missingAssassin).errors).toContain(
      'Exactly one Assassin is required when assassination is enabled.',
    )
    expect(validateConfiguration(missingMerlin).errors).toContain(
      'Exactly one Merlin is required when assassination is enabled.',
    )
    expect(analyseConfiguration(missingAssassin).status).toBe('INVALID')
  })

  it('rejects malformed, unsupported and out-of-range configurations without changing them', () => {
    const configuration = standardFive()
    configuration.playerCount = 11
    configuration.roleCounts.unlistedRole = 1
    configuration.roleCounts.toString = 1
    configuration.rules.experimentalRule = true
    const originalRoleCounts = { ...configuration.roleCounts }
    const result = validateConfiguration(configuration)

    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(
      expect.arrayContaining([
        'Player count must be an integer from 5 through 10.',
        'Unsupported role: unlistedRole.',
        'Unsupported role: toString.',
        'Unsupported rule: experimentalRule.',
      ]),
    )
    expect(configuration.roleCounts).toEqual(originalRoleCounts)
    expect(analyseConfiguration(null)).toMatchObject({
      status: 'INVALID',
      valid: false,
    })
  })

  it('marks custom faction distributions with an explanatory warning', () => {
    const configuration = configFor(
      5,
      [
        [ROLES.MERLIN],
        [ROLES.LOYAL_SERVANT],
      ],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORDRED],
        [ROLES.MINION],
      ],
      { distribution: { good: 2, evil: 3 } },
    )
    const result = analyseConfiguration(configuration)
    const warning = result.warnings.find(
      (item) => item.id === 'NONSTANDARD_FACTION_DISTRIBUTION',
    )

    expect(result.valid).toBe(true)
    expect(warning.explanation).toContain('standard distribution')
    expect(warning.gameplayConsequence).toContain('faction')
    expect(warning.suggestedAdjustment).toBeTruthy()
  })

  it('includes required explanation fields on every warning', () => {
    const configuration = configFor(
      5,
      [[ROLES.LOYAL_SERVANT, 3]],
      [
        [ROLES.ASSASSIN],
        [ROLES.MORGANA],
      ],
      { assassination: false },
    )
    const result = analyseConfiguration(configuration)

    expect(result.status).toBe('VALID WITH WARNINGS')
    for (const warning of result.warnings) {
      expect(warning.id).toBeTruthy()
      expect(['low', 'medium', 'high']).toContain(warning.severity)
      expect(warning.roles).toBeInstanceOf(Array)
      expect(warning.explanation.length).toBeGreaterThan(10)
      expect(warning.gameplayConsequence.length).toBeGreaterThan(10)
      expect(warning.suggestedAdjustment).toBeTruthy()
    }
  })
})

describe('private role information', () => {
  const assignments = [
    { playerId: 'merlin-player', role: ROLES.MERLIN },
    { playerId: 'percival-player', role: ROLES.PERCIVAL },
    { playerId: 'loyal-player', role: ROLES.LOYAL_SERVANT },
    { playerId: 'assassin-player', role: ROLES.ASSASSIN },
    { playerId: 'morgana-player', role: ROLES.MORGANA },
    { playerId: 'mordred-player', role: ROLES.MORDRED },
    { playerId: 'minion-player', role: ROLES.MINION },
    { playerId: 'oberon-player', role: ROLES.OBERON },
  ]

  it('gives Merlin Evil identities except Mordred and Oberon', () => {
    expect(
      getPrivateRoleInformation(assignments, 'merlin-player').knownEvilPlayers,
    ).toEqual(['assassin-player', 'morgana-player', 'minion-player'])
  })

  it('gives Percival Merlin and Morgana as possible Merlin identities', () => {
    expect(
      getPrivateRoleInformation(assignments, 'percival-player')
        .possibleMerlinPlayers,
    ).toEqual(['merlin-player', 'morgana-player'])
  })

  it('supports explicit multiple-Merlin information without exposing an aggregate role map', () => {
    const multipleMerlins = [
      ...assignments,
      { playerId: 'second-merlin-player', role: ROLES.MERLIN },
    ]
    const percival = getPrivateRoleInformation(
      multipleMerlins,
      'percival-player',
    )
    const evil = getPrivateRoleInformation(multipleMerlins, 'assassin-player')

    expect(percival.possibleMerlinPlayers).toContain('second-merlin-player')
    expect(evil.merlinPlayerIds).toEqual([
      'merlin-player',
      'second-merlin-player',
    ])
    expect(evil.merlinPlayerId).toBeNull()
    expect(evil).not.toHaveProperty('roleInformationByPlayer')
  })

  it('identifies Merlin to Percival when Merlin is the only candidate', () => {
    const information = getPrivateRoleInformation(
      assignments.filter((assignment) => assignment.role !== ROLES.MORGANA),
      'percival-player',
    )
    expect(information.possibleMerlinPlayers).toEqual(['merlin-player'])
  })

  it('shares Evil teammates and Merlin identity with non-Oberon Evil players', () => {
    expect(
      getPrivateRoleInformation(assignments, 'assassin-player'),
    ).toMatchObject({
      knownEvilPlayers: [
        'morgana-player',
        'mordred-player',
        'minion-player',
      ],
      merlinPlayerId: 'merlin-player',
    })
  })

  it('isolates Oberon and gives Loyal Servants no special information', () => {
    expect(
      getPrivateRoleInformation(assignments, 'oberon-player'),
    ).toMatchObject({
      knownEvilPlayers: [],
      possibleMerlinPlayers: [],
      merlinPlayerId: null,
    })
    expect(
      getPrivateRoleInformation(assignments, 'loyal-player'),
    ).toMatchObject({
      knownEvilPlayers: [],
      possibleMerlinPlayers: [],
      merlinPlayerId: null,
    })
  })

  it('returns only the requested player view and rejects malformed assignments', () => {
    const information = getPrivateRoleInformation(assignments, 'merlin-player')
    expect(information.playerId).toBe('merlin-player')
    expect(information).not.toHaveProperty('morgana-player')
    expect(() =>
      getPrivateRoleInformation(assignments, 'missing-player'),
    ).toThrow(RangeError)
    expect(() =>
      getPrivateRoleInformation(
        [...assignments, { playerId: 'merlin-player', role: ROLES.MINION }],
        'merlin-player',
      ),
    ).toThrow(RangeError)
    expect(() =>
      getPrivateRoleInformation([], 'missing-player'),
    ).toThrow(RangeError)
    expect(() =>
      getPrivateRoleInformation([{ playerId: 'bad', role: 'unknown' }], 'bad'),
    ).toThrow(TypeError)
  })
})
