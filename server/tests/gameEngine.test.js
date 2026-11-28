import { describe, expect, it } from 'vitest'
import {
  createDefaultConfiguration,
  QUEST_TEAM_SIZES,
} from '../configuration/presets.js'
import { ALIGNMENTS, ROLE_DEFINITIONS, ROLES } from '../engine/roles.js'
import {
  GameActionError,
  GameEngine,
} from '../engine/gameEngine.js'
import { GAME_PHASES } from '../engine/rules.js'

function makeFixture(playerCount = 5, configuration = createDefaultConfiguration(playerCount)) {
  const groupedRoles = Object.entries(configuration.roleCounts)
    .flatMap(([roleId, count]) => Array.from({ length: count }, () => roleId))
  const goodRoles = groupedRoles.filter(
    (roleId) => ROLE_DEFINITIONS[roleId].alignment === ALIGNMENTS.GOOD,
  )
  const evilRoles = groupedRoles.filter(
    (roleId) => ROLE_DEFINITIONS[roleId].alignment === ALIGNMENTS.EVIL,
  )
  const assignedRoles = [...goodRoles, ...evilRoles]
  const playerIds = assignedRoles.map((_, index) => `player-${index + 1}`)
  const roleByPlayer = Object.fromEntries(
    playerIds.map((playerId, index) => [playerId, assignedRoles[index]]),
  )
  const engine = new GameEngine(configuration, playerIds, {
    shuffle: () => [...assignedRoles],
  })

  return {
    engine,
    configuration,
    playerIds,
    roleByPlayer,
    goodIds: playerIds.filter(
      (playerId) => ROLE_DEFINITIONS[roleByPlayer[playerId]].alignment === ALIGNMENTS.GOOD,
    ),
    evilIds: playerIds.filter(
      (playerId) => ROLE_DEFINITIONS[roleByPlayer[playerId]].alignment === ALIGNMENTS.EVIL,
    ),
  }
}

function voteOnCurrentProposal(engine, playerIds, approve = true) {
  let result
  for (const playerId of playerIds) {
    const vote = typeof approve === 'function' ? approve(playerId) : approve
    result = engine.submitVote(playerId, vote)
  }
  return result
}

function proposeAndVote(engine, playerIds, teamPlayerIds, approve = true) {
  const leaderId = engine.getPublicState().leaderId
  engine.proposeTeam(leaderId, teamPlayerIds)
  return voteOnCurrentProposal(engine, playerIds, approve)
}

function playQuest(fixture, { failCount = 0 } = {}) {
  const { engine, playerIds, goodIds, evilIds } = fixture
  const state = engine.getPublicState()
  const teamSize = state.currentQuest.teamSize
  const team =
    failCount === 0
      ? goodIds.slice(0, teamSize)
      : [...goodIds.slice(0, teamSize - failCount), ...evilIds.slice(0, failCount)]

  proposeAndVote(engine, playerIds, team)
  let result
  const failPlayers = evilIds.slice(0, failCount)
  for (const playerId of team) {
    result = engine.submitQuestAction(
      playerId,
      failPlayers.includes(playerId) ? 'fail' : 'success',
    )
  }
  return result
}

function advanceToQuestFour(fixture) {
  playQuest(fixture)
  playQuest(fixture)
  playQuest(fixture, { failCount: 1 })
  expect(fixture.engine.getPublicState().questNumber).toBe(4)
}

describe('game creation and public/private state', () => {
  it('creates games for every supported player count with configured quest rules', () => {
    for (let playerCount = 5; playerCount <= 10; playerCount += 1) {
      const fixture = makeFixture(playerCount)
      const state = fixture.engine.getPublicState()

      expect(state.phase).toBe(GAME_PHASES.TEAM_PROPOSAL)
      expect(state.playerCount).toBe(playerCount)
      expect(state.currentQuest.teamSize).toBe(QUEST_TEAM_SIZES[playerCount][0])
      expect(state.leaderId).toBe(fixture.playerIds[0])
      expect(state.players.every((player) => !Object.hasOwn(player, 'role'))).toBe(true)
    }
  })

  it('uses the configured team size for every quest in every supported match size', () => {
    for (let playerCount = 5; playerCount <= 10; playerCount += 1) {
      const fixture = makeFixture(playerCount)
      const observedSizes = []

      for (let questIndex = 0; questIndex < 4; questIndex += 1) {
        const state = fixture.engine.getPublicState()
        observedSizes.push(state.currentQuest.teamSize)
        const failCount =
          questIndex === 3 && playerCount >= 7 ? 2 : questIndex % 2 === 1 ? 1 : 0
        playQuest(fixture, { failCount })
      }

      observedSizes.push(fixture.engine.getPublicState().currentQuest.teamSize)
      expect(observedSizes).toEqual(QUEST_TEAM_SIZES[playerCount])
    }
  })

  it('rejects invalid configurations, IDs, and role-shuffler results', () => {
    const invalidConfiguration = createDefaultConfiguration(5)
    invalidConfiguration.roleCounts.merlin = 0
    expect(
      () => new GameEngine(invalidConfiguration, ['a', 'b', 'c', 'd', 'e']),
    ).toThrow(/invalid configuration/i)
    expect(
      () => new GameEngine(createDefaultConfiguration(5), ['a', 'b']),
    ).toThrow(/exactly 5 player IDs/i)
    expect(
      () => new GameEngine(createDefaultConfiguration(5), ['a', 'a', 'b', 'c', 'd']),
    ).toThrow(/unique, non-empty strings/i)
    expect(
      () =>
        new GameEngine(createDefaultConfiguration(5), ['a', 'b', 'c', 'd', 'e'], {
          shuffle: () => ['unknown'],
        }),
    ).toThrow(/role shuffler/i)
  })

  it('assigns the validated role composition and keeps private roles out of public snapshots/events', () => {
    const fixture = makeFixture(5)
    const merlinId = fixture.goodIds.find(
      (playerId) => fixture.roleByPlayer[playerId] === ROLES.MERLIN,
    )
    const privateInfo = fixture.engine.getPlayerPrivateInformation(merlinId)
    const serialized = JSON.stringify({
      state: fixture.engine.getPublicState(),
      events: fixture.engine.getEvents(),
    })

    expect(privateInfo.role).toBe(ROLES.MERLIN)
    expect(privateInfo.knownEvilPlayers).toContain(fixture.evilIds[0])
    expect(serialized).not.toContain('"role"')
    expect(serialized).not.toContain(ROLES.MERLIN)
    expect(() => fixture.engine.getPlayerPrivateInformation('unknown')).toThrow(
      RangeError,
    )
  })

  it('returns defensive copies of public state and public events', () => {
    const { engine } = makeFixture(5)
    const snapshot = engine.getPublicState()
    snapshot.players[0].id = 'changed'
    snapshot.scores.good = 99
    const events = engine.getEvents()
    events[0].payload.playerCount = 99

    expect(engine.getPublicState().players[0].id).toBe('player-1')
    expect(engine.getPublicState().scores.good).toBe(0)
    expect(engine.getEvents()[0].payload.playerCount).toBe(5)
    expect(() => engine.getEvents({ afterSequence: -1 })).toThrow(TypeError)
  })
})

describe('team proposal and voting', () => {
  it('validates leadership, phase, team size, duplicate members, and unknown players', () => {
    const fixture = makeFixture(5)
    const { engine, playerIds, goodIds } = fixture

    expect(() => engine.proposeTeam(playerIds[1], goodIds.slice(0, 2))).toThrow(
      GameActionError,
    )
    expect(() => engine.proposeTeam(playerIds[0], goodIds.slice(0, 1))).toThrow(
      expect.objectContaining({ code: 'INVALID_TEAM_SIZE' }),
    )
    expect(() =>
      engine.proposeTeam(playerIds[0], [goodIds[0], goodIds[0]]),
    ).toThrow(expect.objectContaining({ code: 'DUPLICATE_TEAM_MEMBER' }))
    expect(() =>
      engine.proposeTeam(playerIds[0], [goodIds[0], 'unknown']),
    ).toThrow(expect.objectContaining({ code: 'UNKNOWN_PLAYER' }))

    engine.proposeTeam(playerIds[0], goodIds.slice(0, 2))
    expect(() => engine.proposeTeam(playerIds[0], goodIds.slice(0, 2))).toThrow(
      expect.objectContaining({ code: 'INVALID_PHASE' }),
    )
  })

  it('does not reveal individual votes until the entire table has voted', () => {
    const { engine, playerIds, goodIds } = makeFixture(5)
    engine.proposeTeam(playerIds[0], goodIds.slice(0, 2))
    expect(engine.submitVote(playerIds[0], true)).toEqual({ resolved: false })
    expect(engine.getPublicState().votesSubmitted).toBe(1)
    expect(engine.getEvents().some((event) => event.type === 'team.vote_resolved')).toBe(
      false,
    )
  })

  it('resolves a tied vote as rejection, publishes votes, and rotates leadership', () => {
    const { engine, playerIds, goodIds } = makeFixture(6)
    engine.proposeTeam(playerIds[0], goodIds.slice(0, 2))
    const result = voteOnCurrentProposal(engine, playerIds, (playerId) =>
      playerIds.indexOf(playerId) < playerIds.length / 2,
    )

    expect(result).toMatchObject({
      resolved: true,
      approved: false,
      consecutiveRejectedTeams: 1,
      nextLeaderId: playerIds[1],
    })
    expect(engine.getPublicState()).toMatchObject({
      phase: GAME_PHASES.TEAM_PROPOSAL,
      leaderId: playerIds[1],
      consecutiveRejectedTeams: 1,
    })
    const voteEvent = engine.getEvents().find(
      (event) => event.type === 'team.vote_resolved',
    )
    expect(voteEvent.payload.approveCount).toBe(3)
    expect(voteEvent.payload.rejectCount).toBe(3)
  })

  it('rejects invalid and duplicate votes without accepting them', () => {
    const { engine, playerIds, goodIds } = makeFixture(5)
    engine.proposeTeam(playerIds[0], goodIds.slice(0, 2))
    expect(() => engine.submitVote(playerIds[0], 'yes')).toThrow(
      expect.objectContaining({ code: 'INVALID_VOTE' }),
    )
    engine.submitVote(playerIds[0], true)
    expect(() => engine.submitVote(playerIds[0], false)).toThrow(
      expect.objectContaining({ code: 'DUPLICATE_VOTE' }),
    )
  })

  it('ends the match for Evil after five consecutive rejected teams', () => {
    const { engine, playerIds, goodIds } = makeFixture(5)
    for (let rejection = 0; rejection < 5; rejection += 1) {
      const state = engine.getPublicState()
      engine.proposeTeam(state.leaderId, goodIds.slice(0, state.currentQuest.teamSize))
      const result = voteOnCurrentProposal(engine, playerIds, false)
      if (rejection < 4) {
        expect(engine.getPublicState().leaderId).toBe(
          playerIds[(rejection + 1) % playerIds.length],
        )
      } else {
        expect(result).toMatchObject({
          resolved: true,
          approved: false,
          winner: ALIGNMENTS.EVIL,
        })
      }
    }
    expect(engine.getPublicState()).toMatchObject({
      phase: GAME_PHASES.FINISHED,
      winner: ALIGNMENTS.EVIL,
      endReason: 'five_consecutive_rejected_teams',
    })
  })
})

describe('quest actions and victory conditions', () => {
  it('requires an approved team and validates team membership, action, and alignment', () => {
    const fixture = makeFixture(5)
    const { engine, playerIds, goodIds, evilIds } = fixture
    expect(() => engine.submitQuestAction(goodIds[0], 'success')).toThrow(
      expect.objectContaining({ code: 'INVALID_PHASE' }),
    )

    engine.proposeTeam(playerIds[0], [goodIds[0], evilIds[0]])
    voteOnCurrentProposal(engine, playerIds)
    expect(() => engine.submitQuestAction(goodIds[1], 'success')).toThrow(
      expect.objectContaining({ code: 'NOT_ON_QUEST_TEAM' }),
    )
    expect(() => engine.submitQuestAction(goodIds[0], 'fail')).toThrow(
      expect.objectContaining({ code: 'GOOD_CANNOT_FAIL' }),
    )
    expect(() => engine.submitQuestAction(goodIds[0], 'unknown')).toThrow(
      expect.objectContaining({ code: 'INVALID_QUEST_ACTION' }),
    )
    engine.submitQuestAction(goodIds[0], 'success')
    expect(() => engine.submitQuestAction(goodIds[0], 'success')).toThrow(
      expect.objectContaining({ code: 'DUPLICATE_QUEST_ACTION' }),
    )
  })

  it('applies the 7+ player Quest 4 two-Fail threshold and the six-player one-Fail threshold', () => {
    const sevenPlayerGame = makeFixture(7)
    advanceToQuestFour(sevenPlayerGame)
    const sevenResult = playQuest(sevenPlayerGame, { failCount: 1 })
    expect(sevenResult.quest).toMatchObject({
      questNumber: 4,
      failCount: 1,
      failThreshold: 2,
      outcome: ALIGNMENTS.GOOD,
    })

    const sixPlayerGame = makeFixture(6)
    advanceToQuestFour(sixPlayerGame)
    const sixResult = playQuest(sixPlayerGame, { failCount: 1 })
    expect(sixResult.quest).toMatchObject({
      questNumber: 4,
      failCount: 1,
      failThreshold: 1,
      outcome: ALIGNMENTS.EVIL,
    })
  })

  it('ends with an Evil victory after three failed quests', () => {
    const fixture = makeFixture(5)
    playQuest(fixture, { failCount: 1 })
    playQuest(fixture, { failCount: 1 })
    const result = playQuest(fixture, { failCount: 1 })

    expect(result).toMatchObject({
      phase: GAME_PHASES.FINISHED,
      winner: ALIGNMENTS.EVIL,
    })
    expect(fixture.engine.getPublicState()).toMatchObject({
      scores: { good: 0, evil: 3 },
      endReason: 'three_failed_quests',
    })
  })

  it('requires only the Assassin for assassination and awards Evil for identifying Merlin', () => {
    const fixture = makeFixture(5)
    playQuest(fixture)
    playQuest(fixture)
    const thirdQuest = playQuest(fixture)
    const assassinId = fixture.evilIds.find(
      (playerId) => fixture.roleByPlayer[playerId] === ROLES.ASSASSIN,
    )
    const merlinId = fixture.goodIds.find(
      (playerId) => fixture.roleByPlayer[playerId] === ROLES.MERLIN,
    )

    expect(thirdQuest.phase).toBe(GAME_PHASES.ASSASSINATION)
    expect(() => fixture.engine.submitAssassination(fixture.evilIds[1], merlinId))
      .toThrow(expect.objectContaining({ code: 'NOT_ASSASSIN' }))
    expect(() => fixture.engine.submitAssassination(assassinId, assassinId)).toThrow(
      expect.objectContaining({ code: 'INVALID_ASSASSINATION_TARGET' }),
    )
    expect(fixture.engine.submitAssassination(assassinId, merlinId)).toMatchObject({
      winner: ALIGNMENTS.EVIL,
      succeeded: true,
    })
    expect(fixture.engine.getPublicState()).toMatchObject({
      phase: GAME_PHASES.FINISHED,
      winner: ALIGNMENTS.EVIL,
      scores: { good: 3, evil: 0 },
    })
  })

  it('awards Good if the Assassin misses Merlin', () => {
    const fixture = makeFixture(5)
    playQuest(fixture)
    playQuest(fixture)
    playQuest(fixture)
    const assassinId = fixture.evilIds.find(
      (playerId) => fixture.roleByPlayer[playerId] === ROLES.ASSASSIN,
    )
    const wrongTarget = fixture.goodIds.find(
      (playerId) => fixture.roleByPlayer[playerId] !== ROLES.MERLIN,
    )

    expect(fixture.engine.submitAssassination(assassinId, wrongTarget)).toMatchObject({
      winner: ALIGNMENTS.GOOD,
      succeeded: false,
    })
  })

  it('awards Good immediately after three successful quests when assassination is disabled', () => {
    const configuration = createDefaultConfiguration(5)
    configuration.rules.assassination = false
    const fixture = makeFixture(5, configuration)
    playQuest(fixture)
    playQuest(fixture)
    const result = playQuest(fixture)

    expect(result).toMatchObject({
      phase: GAME_PHASES.FINISHED,
      winner: ALIGNMENTS.GOOD,
    })
    expect(fixture.engine.getPublicState().endReason).toBe('three_successful_quests')
    expect(() =>
      fixture.engine.submitAssassination(fixture.evilIds[0], fixture.goodIds[0]),
    ).toThrow(expect.objectContaining({ code: 'INVALID_PHASE' }))
  })

  it('runs deterministic mock matches at every supported player count', () => {
    for (let playerCount = 5; playerCount <= 10; playerCount += 1) {
      const fixture = makeFixture(playerCount)
      const firstThreeGood = fixture.goodIds.slice(0, 3)

      playQuest(fixture)
      playQuest(fixture)
      playQuest(fixture)

      const assassinId = fixture.evilIds.find(
        (playerId) => fixture.roleByPlayer[playerId] === ROLES.ASSASSIN,
      )
      const merlinId = fixture.goodIds.find(
        (playerId) => fixture.roleByPlayer[playerId] === ROLES.MERLIN,
      )
      const wrongTarget = firstThreeGood.find((playerId) => playerId !== merlinId)
      fixture.engine.submitAssassination(assassinId, wrongTarget)

      const state = fixture.engine.getPublicState()
      expect(state.phase).toBe(GAME_PHASES.FINISHED)
      expect(state.winner).toBe(ALIGNMENTS.GOOD)
      expect(state.questResults).toHaveLength(3)
      expect(fixture.engine.getEvents().at(-1).type).toBe('game.ended')
      expect(JSON.stringify(fixture.engine.getEvents())).not.toContain('"role"')
    }
  })
})
