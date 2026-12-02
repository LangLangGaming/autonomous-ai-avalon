import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import express from 'express'
import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createDebugRouter } from '../api/routes/debug.js'
import { createDefaultConfiguration } from '../configuration/presets.js'
import { runMigrations } from '../database/database.js'
import { MatchRepository } from '../database/repositories/matchRepository.js'
import { EventBus } from '../events/eventBus.js'
import { EventDispatcher } from '../events/eventDispatcher.js'
import { MatchService } from '../engine/matchService.js'
import { ALIGNMENTS, ROLES } from '../engine/roles.js'

const temporaryDatabases = []

function createHarness({ playerCount = 5, shuffle, broadcast } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'avalon-phase4-'))
  temporaryDatabases.push(directory)
  const filename = path.join(directory, 'test.db')
  const database = new Database(filename)
  database.pragma('foreign_keys = ON')
  runMigrations(database)

  const repository = new MatchRepository(database)
  const eventBus = new EventBus()
  const dispatcher = new EventDispatcher({
    repository,
    broadcast: broadcast ?? (() => {}),
  })
  const unsubscribe = eventBus.subscribe((event) => dispatcher.handle(event))
  const service = new MatchService({
    repository,
    eventBus,
    ...(shuffle ? { shuffle } : {}),
  })
  const configuration = createDefaultConfiguration(playerCount)
  const playerIds = Array.from({ length: playerCount }, (_, index) => `Player ${index + 1}`)

  return {
    database,
    filename,
    repository,
    eventBus,
    service,
    configuration,
    playerIds,
    close() {
      unsubscribe()
      if (database.open) database.close()
    },
  }
}

function createFixedShuffle(configuration) {
  const roles = Object.entries(configuration.roleCounts)
    .flatMap(([roleId, count]) => Array.from({ length: count }, () => roleId))
  return () => [...roles]
}

function makeCompletedMatch(harness, id = 'completed-match') {
  const match = harness.service.createMatch(
    harness.configuration,
    harness.playerIds,
    { id },
  )
  const engine = harness.service.getActiveEngine(id)
  const assignments = harness.repository.getPrivateAssignments(id)
  const goodPlayers = assignments
    .filter((player) => player.alignment === ALIGNMENTS.GOOD)
    .map((player) => player.playerId)
  const assassin = assignments.find((player) => player.role === ROLES.ASSASSIN)
  const merlin = assignments.find((player) => player.role === ROLES.MERLIN)

  for (let quest = 0; quest < 3; quest += 1) {
    const state = engine.getPublicState()
    const team = goodPlayers.slice(0, state.currentQuest.teamSize)
    engine.proposeTeam(state.leaderId, team)
    for (const playerId of harness.playerIds) {
      engine.submitVote(playerId, true)
    }
    for (const playerId of team) {
      engine.submitQuestAction(playerId, 'success')
    }
  }

  engine.submitAssassination(assassin.playerId, merlin.playerId)
  return match
}

afterEach(() => {
  for (const directory of temporaryDatabases.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

describe('SQLite migrations and match repository', () => {
  it('deletes one saved match and clears all saved matches', () => {
    const harness = createHarness()
    try {
      harness.service.createMatch(harness.configuration, harness.playerIds, { id: 'delete-one' })
      harness.service.createMatch(
        harness.configuration,
        harness.playerIds,
        { id: 'delete-two' },
      )

      expect(harness.service.deleteMatch('delete-one')).toEqual({ deleted: true })
      expect(harness.service.getPublicMatch('delete-one')).toBeNull()
      expect(harness.service.listMatches()).toHaveLength(1)

      expect(harness.service.clearMatches()).toEqual({ deleted: 1 })
      expect(harness.service.listMatches()).toEqual([])
    } finally {
      harness.close()
    }
  })

  it('applies migrations idempotently and enables foreign keys and FTS5', () => {
    const harness = createHarness()
    try {
      runMigrations(harness.database)
      const applied = harness.database
        .prepare('SELECT name FROM schema_migrations ORDER BY name')
        .all()
      const fts = harness.database
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'public_transcript_fts'")
        .get()
      expect(applied).toEqual([
        { name: '001_events_and_persistence.sql' },
        { name: '002_provider_usage.sql' },
      ])
      expect(fts.name).toBe('public_transcript_fts')
      expect(harness.database.pragma('foreign_keys', { simple: true })).toBe(1)
    } finally {
      harness.close()
    }
  })

  it('persists match metadata and events without exposing private role assignments', () => {
    const harness = createHarness({ shuffle: createFixedShuffle(createDefaultConfiguration(5)) })
    try {
      harness.service.createMatch(
        harness.configuration,
        harness.playerIds,
        { id: 'public-match' },
      )
      const match = harness.service.getPublicMatch('public-match')
      const events = harness.repository.getEvents('public-match')
      const publicSerialized = JSON.stringify({ match, events })

      expect(match.state.phase).toBe('team_proposal')
      expect(match).not.toHaveProperty('players')
      expect(match).not.toHaveProperty('assignments')
      expect(events[0].type).toBe('game.started')
      expect(publicSerialized).not.toContain('"playerId":"Player 1","role"')
      expect(harness.repository.getPrivateAssignments('public-match')).toHaveLength(5)
    } finally {
      harness.close()
    }
  })

  it('writes each event, transcript entry, snapshot, and current match status atomically', () => {
    const harness = createHarness()
    try {
      harness.service.createMatch(harness.configuration, harness.playerIds, {
        id: 'atomic-match',
      })
      const beforeEvents = harness.repository.getEvents('atomic-match').length
      const beforeTranscript = harness.repository.getTranscript('atomic-match').length
      const beforeSnapshots = harness.database
        .prepare('SELECT COUNT(*) AS count FROM match_snapshots WHERE match_id = ?')
        .get('atomic-match').count

      expect(() =>
        harness.repository.appendEvent(
          'atomic-match',
          {
            sequence: 20,
            type: 'team.proposed',
            payload: { questNumber: 1, leaderId: 'Player 1', teamPlayerIds: ['Player 1'] },
          },
          harness.service.getPublicMatch('atomic-match').state,
        ),
      ).toThrow(/expected event sequence/i)

      expect(harness.repository.getEvents('atomic-match')).toHaveLength(beforeEvents)
      expect(harness.repository.getTranscript('atomic-match')).toHaveLength(beforeTranscript)
      expect(
        harness.database
          .prepare('SELECT COUNT(*) AS count FROM match_snapshots WHERE match_id = ?')
          .get('atomic-match').count,
      ).toBe(beforeSnapshots)
    } finally {
      harness.close()
    }
  })

  it('persists public statements and relevant events for FTS5 history search', () => {
    const harness = createHarness()
    try {
      harness.service.createMatch(harness.configuration, harness.playerIds, {
        id: 'search-match',
      })
      harness.repository.appendPublicMessage('search-match', {
        author: 'SpeakerLabel',
        content: 'I suspect Player 4 because the second quest failed.',
      })
      harness.service.getActiveEngine('search-match').proposeTeam('Player 1', [
        'Player 1',
        'Player 2',
      ])

      expect(harness.repository.searchHistory('second quest')).toHaveLength(1)
      expect(harness.repository.searchHistory('team proposed', { matchId: 'search-match' }))
        .toHaveLength(1)
      const messageSearch = harness.repository.searchHistory('suspect Player 4')[0]
      expect(messageSearch.author).toBe('SpeakerLabel')
      expect(messageSearch.snippet).toContain('\u0001suspect\u0002')
      expect(messageSearch.snippet).not.toContain('SpeakerLabel')
      expect(harness.repository.searchHistory('SpeakerLabel')).toEqual([])
      expect(harness.repository.searchHistory('" OR *')).toEqual([])
      expect(() => harness.repository.searchHistory('quest', { limit: 101 })).toThrow(
        RangeError,
      )
      expect(harness.repository.getTranscript('search-match')).toHaveLength(3)
    } finally {
      harness.close()
    }
  })

  it('stores post-transition snapshots for rejected-team leadership rotation', () => {
    const harness = createHarness()
    try {
      harness.service.createMatch(harness.configuration, harness.playerIds, {
        id: 'rejection-snapshot',
      })
      const engine = harness.service.getActiveEngine('rejection-snapshot')
      engine.proposeTeam('Player 1', ['Player 1', 'Player 2'])
      for (const playerId of harness.playerIds) {
        engine.submitVote(playerId, false)
      }

      const rejectedEvent = harness.repository
        .getEvents('rejection-snapshot')
        .find((event) => event.type === 'team.vote_resolved')
      const replay = harness.repository.getPublicMatch('rejection-snapshot')
      const storedSnapshot = harness.database
        .prepare(`
          SELECT state_json FROM match_snapshots
          WHERE match_id = ? AND event_sequence = ?
        `)
        .get('rejection-snapshot', rejectedEvent.sequence)

      expect(JSON.parse(storedSnapshot.state_json)).toMatchObject({
        phase: 'team_proposal',
        leaderId: 'Player 2',
        consecutiveRejectedTeams: 1,
      })
      expect(replay.state).toMatchObject({
        phase: 'team_proposal',
        leaderId: 'Player 2',
      })
    } finally {
      harness.close()
    }
  })

  it('persists completed match snapshots and reconstructs replay after reopening SQLite', () => {
    const harness = createHarness()
    let matchId
    try {
      makeCompletedMatch(harness, 'durable-replay')
      matchId = 'durable-replay'
      expect(harness.repository.getReplay(matchId).match.status).toBe('finished')
    } finally {
      harness.close()
    }

    const reopened = new Database(harness.filename)
    reopened.pragma('foreign_keys = ON')
    try {
      runMigrations(reopened)
      const repository = new MatchRepository(reopened)
      const replay = repository.getReplay(matchId)
      expect(replay.events.at(-1).type).toBe('game.ended')
      expect(replay.snapshots.at(-1).state).toMatchObject({
        phase: 'finished',
        winner: ALIGNMENTS.EVIL,
        endReason: 'assassination_succeeded',
      })
      expect(replay.snapshots.length).toBeGreaterThan(10)
      expect(JSON.stringify(replay)).not.toContain('"playerId":"Player 1","role"')
      expect(repository.searchHistory('Game started', { matchId }).length).toBeGreaterThan(0)
    } finally {
      reopened.close()
    }
  })

  it('rejects replay for unfinished matches', () => {
    const harness = createHarness()
    try {
      harness.service.createMatch(harness.configuration, harness.playerIds, {
        id: 'unfinished-match',
      })
      expect(() => harness.repository.getReplay('unfinished-match')).toThrow(
        expect.objectContaining({ code: 'MATCH_NOT_FINISHED' }),
      )
    } finally {
      harness.close()
    }
  })

  it('dispatches persisted events to realtime listeners only after repository persistence', () => {
    const observations = []
    let repository
    const harness = createHarness({
      broadcast(matchId, event, publicState) {
        observations.push({
          matchId,
          event,
          persisted: repository.getEvents(matchId).some(
            (item) => item.sequence === event.sequence,
          ),
          phase: publicState.phase,
        })
      },
    })
    repository = harness.repository
    try {
      harness.service.createMatch(harness.configuration, harness.playerIds, {
        id: 'realtime-match',
      })
      harness.service.getActiveEngine('realtime-match').proposeTeam(
        'Player 1',
        ['Player 1', 'Player 2'],
      )

      expect(observations).toHaveLength(1)
      expect(observations[0]).toMatchObject({
        matchId: 'realtime-match',
        event: { sequence: 2, type: 'team.proposed' },
        persisted: true,
        phase: 'team_voting',
      })
    } finally {
      harness.close()
    }
  })

  it('keeps debug role inspection and game controls behind debug-only routes', async () => {
    const harness = createHarness()
    try {
      const app = expressAppFor(harness)
      const created = await request(app)
        .post('/api/debug/matches')
        .send({ playerCount: 5 })
      expect(created.status).toBe(201)
      const matchId = created.body.match.id
      const roles = await request(app).get(`/api/debug/matches/${matchId}/assignments`)
      expect(roles.status).toBe(200)
      expect(roles.body.debugOnly).toBe(true)
      expect(roles.body.assignments).toHaveLength(5)

      const replay = await request(app).get(`/api/debug/matches/${matchId}/replay`)
      expect(replay.status).toBe(409)
      const exportResponse = await request(app)
        .get(`/api/debug/matches/${matchId}/export`)
      expect(exportResponse.status).toBe(200)
      expect(exportResponse.headers['content-disposition']).toContain(
        `avalon-match-${matchId}-debug.json`,
      )
      expect(exportResponse.body).toMatchObject({
        format: 'autonomous-ai-avalon-debug-export',
        debugOnly: true,
        privateAssignments: expect.arrayContaining([
          expect.objectContaining({ playerId: 'Player 1', role: expect.any(String) }),
        ]),
        provider: {
          assignments: [],
          usage: [],
          failures: [],
        },
        liveAgentRuntime: null,
      })
      const disabledApp = expressAppFor(harness, false)
      expect((await request(disabledApp).get('/api/debug/matches')).status).toBe(404)
      expect((await request(disabledApp).get(`/api/debug/matches/${matchId}/export`)).status)
        .toBe(404)
    } finally {
      harness.close()
    }
  })

  it('accepts both Success and Fail quest actions from Evil players through the debug API', async () => {
    const harness = createHarness({
      shuffle: createFixedShuffle(createDefaultConfiguration(5)),
    })
    try {
      const app = expressAppFor(harness)
      const created = await request(app)
        .post('/api/debug/matches')
        .send({ playerCount: 5 })
      const matchId = created.body.match.id
      const assignments = (
        await request(app).get(`/api/debug/matches/${matchId}/assignments`)
      ).body.assignments
      const evilPlayerIds = assignments
        .filter((assignment) => assignment.alignment === ALIGNMENTS.EVIL)
        .map((assignment) => assignment.playerId)
      const initialState = created.body.match.state

      expect(evilPlayerIds).toHaveLength(2)
      expect(
        await request(app)
          .post(`/api/debug/matches/${matchId}/actions`)
          .send({
            type: 'proposeTeam',
            playerId: initialState.leaderId,
            playerIds: evilPlayerIds,
          }),
      ).toMatchObject({ status: 200 })

      for (const playerId of harness.playerIds) {
        const vote = await request(app)
          .post(`/api/debug/matches/${matchId}/actions`)
          .send({ type: 'vote', playerId, approve: true })
        expect(vote.status).toBe(200)
      }

      const success = await request(app)
        .post(`/api/debug/matches/${matchId}/actions`)
        .send({ type: 'questAction', playerId: evilPlayerIds[0], action: 'success' })
      expect(success.status).toBe(200)
      expect(success.body.match.state).toMatchObject({
        phase: 'quest_actions',
        questActionsSubmitted: 1,
      })

      const fail = await request(app)
        .post(`/api/debug/matches/${matchId}/actions`)
        .send({ type: 'questAction', playerId: evilPlayerIds[1], action: 'fail' })
      expect(fail.status).toBe(200)
      expect(fail.body.match.state).toMatchObject({
        phase: 'team_proposal',
        scores: { good: 0, evil: 1 },
      })
      expect(
        harness.repository
          .getEvents(matchId)
          .find((event) => event.type === 'quest.resolved')
          .payload,
      ).toMatchObject({ failCount: 1, outcome: ALIGNMENTS.EVIL })
    } finally {
      harness.close()
    }
  })
})

function expressAppFor(harness, debugEnabled = true) {
  const app = express()
  app.use(express.json())
  app.use(
    '/api/debug',
    createDebugRouter({
      matchService: harness.service,
      repository: harness.repository,
    }),
  )
  if (!debugEnabled) {
    const productionApp = express()
    productionApp.use(express.json())
    return productionApp
  }
  return app
}
