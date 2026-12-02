import { formatPublicEvent } from '../../events/publicEventText.js'

function parseJson(json) {
  return JSON.parse(json)
}

function assertMatchId(matchId) {
  if (typeof matchId !== 'string' || matchId.trim().length === 0) {
    throw new TypeError('A non-empty match ID is required.')
  }
}

function buildFtsExpression(query) {
  if (typeof query !== 'string') {
    throw new TypeError('Search query must be a string.')
  }

  const terms = query.match(/[\p{L}\p{N}_]+/gu) ?? []
  if (terms.length === 0) return null
  return terms.map((term) => `"${term.replaceAll('"', '""')}"`).join(' AND ')
}

export class MatchRepository {
  constructor(database) {
    if (!database || typeof database.prepare !== 'function') {
      throw new TypeError('A better-sqlite3 database connection is required.')
    }
    this.database = database
  }

  createMatch({ id, configuration, players, initialState, initialEvents }) {
    assertMatchId(id)
    if (!Array.isArray(players) || !Array.isArray(initialEvents)) {
      throw new TypeError('Match players and initial events must be arrays.')
    }

    const now = new Date().toISOString()
    const insertMatch = this.database.prepare(`
      INSERT INTO matches (id, configuration_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    const insertPlayer = this.database.prepare(`
      INSERT INTO match_players (match_id, player_id, role, alignment)
      VALUES (?, ?, ?, ?)
    `)
    const transaction = this.database.transaction(() => {
      insertMatch.run(id, JSON.stringify(configuration), initialState.phase, now, now)
      for (const player of players) {
        insertPlayer.run(id, player.playerId, player.role, player.alignment)
      }

      this.#insertSnapshot(id, 0, 0, initialState, now)
      for (const event of initialEvents) {
        this.#appendEvent(id, event, initialState)
      }
    })
    transaction.immediate()
    return this.getPublicMatch(id)
  }

  appendEvent(matchId, event, publicState) {
    assertMatchId(matchId)
    if (
      !event ||
      !Number.isInteger(event.sequence) ||
      event.sequence < 1 ||
      typeof event.type !== 'string' ||
      !event.payload ||
      !publicState
    ) {
      throw new TypeError('A valid engine event and public state are required.')
    }

    const transaction = this.database.transaction(() =>
      this.#appendEvent(matchId, event, publicState),
    )
    transaction.immediate()
  }

  appendPublicMessage(matchId, { author, content }) {
    assertMatchId(matchId)
    if (typeof content !== 'string' || content.trim().length === 0 || content.length > 4000) {
      throw new TypeError('Public transcript content must contain 1–4000 characters.')
    }
    if (
      author !== undefined &&
      (typeof author !== 'string' || author.trim().length === 0 || author.length > 100)
    ) {
      throw new TypeError('Transcript author must be a non-empty string of at most 100 characters.')
    }

    const createdAt = new Date().toISOString()
    const insert = this.database.prepare(`
      INSERT INTO public_transcript
        (match_id, source_event_sequence, entry_type, author, content, searchable_text, created_at)
      VALUES (?, NULL, 'message', ?, ?, ?, ?)
    `)
    const result = insert.run(
      matchId,
      author ?? null,
      content.trim(),
      `${author ?? ''} ${content.trim()}`.trim(),
      createdAt,
    )
    return this.database
      .prepare(`
        SELECT id, match_id AS matchId, entry_type AS type, author, content, created_at AS createdAt
        FROM public_transcript WHERE id = ?
      `)
      .get(result.lastInsertRowid)
  }

  listMatches() {
    return this.database
      .prepare(`
        SELECT id, status, configuration_json AS configurationJson,
               created_at AS createdAt, updated_at AS updatedAt
        FROM matches ORDER BY updated_at DESC
      `)
      .all()
      .map((match) => ({
        id: match.id,
        status: match.status,
        configuration: parseJson(match.configurationJson),
        createdAt: match.createdAt,
        updatedAt: match.updatedAt,
      }))
  }

  deleteMatch(matchId) {
    assertMatchId(matchId)
    const result = this.database
      .prepare('DELETE FROM matches WHERE id = ?')
      .run(matchId)
    return { deleted: result.changes > 0 }
  }

  clearMatches() {
    const transaction = this.database.transaction(() => {
      const result = this.database.prepare('DELETE FROM matches').run()
      return result.changes
    })
    return { deleted: transaction.immediate() }
  }

  getPublicMatch(matchId) {
    assertMatchId(matchId)
    const match = this.database
      .prepare(`
        SELECT id, configuration_json AS configurationJson, status,
               created_at AS createdAt, updated_at AS updatedAt, final_state_json AS finalStateJson
        FROM matches WHERE id = ?
      `)
      .get(matchId)
    if (!match) return null

    const snapshot = this.database
      .prepare(`
        SELECT state_json AS stateJson FROM match_snapshots
        WHERE match_id = ? ORDER BY sequence DESC LIMIT 1
      `)
      .get(matchId)

    return {
      id: match.id,
      configuration: parseJson(match.configurationJson),
      status: match.status,
      createdAt: match.createdAt,
      updatedAt: match.updatedAt,
      state: snapshot ? parseJson(snapshot.stateJson) : null,
      finalState: match.finalStateJson ? parseJson(match.finalStateJson) : null,
    }
  }

  getEvents(matchId, { afterSequence = 0 } = {}) {
    assertMatchId(matchId)
    if (!Number.isInteger(afterSequence) || afterSequence < 0) {
      throw new TypeError('afterSequence must be a non-negative integer.')
    }

    return this.database
      .prepare(`
        SELECT sequence, type, payload_json AS payloadJson, created_at AS createdAt
        FROM match_events WHERE match_id = ? AND sequence > ?
        ORDER BY sequence
      `)
      .all(matchId, afterSequence)
      .map((event) => ({
        sequence: event.sequence,
        type: event.type,
        payload: parseJson(event.payloadJson),
        createdAt: event.createdAt,
      }))
  }

  getTranscript(matchId) {
    assertMatchId(matchId)
    return this.database
      .prepare(`
        SELECT id, match_id AS matchId, source_event_sequence AS eventSequence,
               entry_type AS type, author, content, created_at AS createdAt
        FROM public_transcript WHERE match_id = ? ORDER BY id
      `)
      .all(matchId)
  }

  searchHistory(query, { matchId, limit = 50 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new RangeError('Search limit must be an integer from 1 through 100.')
    }
    const expression = buildFtsExpression(query)
    if (!expression) return []
    if (matchId !== undefined) assertMatchId(matchId)
    const contentExpression = `content : (${expression})`

    const sql = `
      SELECT transcript.id, transcript.match_id AS matchId,
             transcript.source_event_sequence AS eventSequence,
             transcript.entry_type AS type, transcript.author, transcript.content,
             transcript.created_at AS createdAt,
             snippet(public_transcript_fts, 0, char(1), char(2), ' … ', 12) AS snippet
      FROM public_transcript_fts
      JOIN public_transcript AS transcript ON transcript.id = public_transcript_fts.rowid
      WHERE public_transcript_fts MATCH ?
        ${matchId === undefined ? '' : 'AND transcript.match_id = ?'}
      ORDER BY bm25(public_transcript_fts), transcript.id DESC
      LIMIT ?
    `
    const parameters =
      matchId === undefined
        ? [contentExpression, limit]
        : [contentExpression, matchId, limit]
    return this.database.prepare(sql).all(...parameters)
  }

  getReplay(matchId) {
    const match = this.getPublicMatch(matchId)
    if (!match) return null
    if (match.status !== 'finished') {
      const error = new Error('Replay is available only after the match is complete.')
      error.code = 'MATCH_NOT_FINISHED'
      throw error
    }

    const snapshots = this.database
      .prepare(`
        SELECT sequence, event_sequence AS eventSequence, state_json AS stateJson,
               created_at AS createdAt
        FROM match_snapshots WHERE match_id = ? ORDER BY sequence
      `)
      .all(matchId)
      .map((snapshot) => ({
        sequence: snapshot.sequence,
        eventSequence: snapshot.eventSequence,
        state: parseJson(snapshot.stateJson),
        createdAt: snapshot.createdAt,
      }))

    return {
      match: {
        id: match.id,
        configuration: match.configuration,
        status: match.status,
        createdAt: match.createdAt,
        updatedAt: match.updatedAt,
      },
      snapshots,
      events: this.getEvents(matchId),
    }
  }

  getPrivateAssignments(matchId) {
    assertMatchId(matchId)
    return this.database
      .prepare(`
        SELECT player_id AS playerId, role, alignment
        FROM match_players WHERE match_id = ? ORDER BY player_id
      `)
      .all(matchId)
  }

  saveProviderAssignment(matchId, {
    agentId,
    playerId,
    provider,
    model,
    options = {},
  }) {
    assertMatchId(matchId)
    if (typeof agentId !== 'string' || typeof playerId !== 'string') {
      throw new TypeError('Agent and player IDs are required.')
    }
    this.database.prepare(`
      INSERT INTO match_provider_assignments
        (match_id, agent_id, player_id, provider_name, model_id, options_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(match_id, agent_id) DO UPDATE SET
        player_id = excluded.player_id,
        provider_name = excluded.provider_name,
        model_id = excluded.model_id,
        options_json = excluded.options_json
    `).run(
      matchId,
      agentId,
      playerId,
      provider,
      model,
      JSON.stringify(options),
      new Date().toISOString(),
    )
  }

  getProviderAssignments(matchId) {
    assertMatchId(matchId)
    return this.database.prepare(`
      SELECT agent_id AS agentId, player_id AS playerId,
             provider_name AS provider, model_id AS model,
             options_json AS optionsJson, created_at AS createdAt
      FROM match_provider_assignments
      WHERE match_id = ?
      ORDER BY agent_id
    `).all(matchId).map((assignment) => ({
      ...assignment,
      options: parseJson(assignment.optionsJson),
    }))
  }

  saveProviderUsage(matchId, {
    agentId,
    provider,
    model,
    usage,
  }) {
    assertMatchId(matchId)
    const now = new Date().toISOString()
    this.database.prepare(`
      INSERT INTO match_provider_usage
        (match_id, agent_id, provider_name, model_id, call_count,
         prompt_tokens, completion_tokens, total_tokens, duration_ms,
         failure_count, substitution_count, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(match_id, agent_id) DO UPDATE SET
        provider_name = excluded.provider_name,
        model_id = excluded.model_id,
        call_count = excluded.call_count,
        prompt_tokens = excluded.prompt_tokens,
        completion_tokens = excluded.completion_tokens,
        total_tokens = excluded.total_tokens,
        duration_ms = excluded.duration_ms,
        failure_count = excluded.failure_count,
        substitution_count = excluded.substitution_count,
        updated_at = excluded.updated_at
    `).run(
      matchId,
      agentId,
      provider,
      model,
      usage?.calls ?? 0,
      usage?.promptTokens ?? 0,
      usage?.completionTokens ?? 0,
      usage?.totalTokens ?? 0,
      usage?.durationMs ?? 0,
      usage?.failures ?? 0,
      usage?.substitutions?.length ?? 0,
      now,
    )
  }

  saveProviderFailure(matchId, {
    agentId,
    provider,
    model,
    code,
    message,
  }) {
    assertMatchId(matchId)
    const existing = this.database.prepare(`
      SELECT id FROM match_provider_failures
      WHERE match_id = ? AND agent_id = ? AND code = ? AND message = ?
      LIMIT 1
    `).get(matchId, agentId, code, message)
    if (existing) return
    this.database.prepare(`
      INSERT INTO match_provider_failures
        (match_id, agent_id, provider_name, model_id, code, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      matchId,
      agentId,
      provider,
      model,
      code,
      message,
      new Date().toISOString(),
    )
  }

  getProviderUsage(matchId) {
    assertMatchId(matchId)
    return this.database.prepare(`
      SELECT agent_id AS agentId, provider_name AS provider, model_id AS model,
             call_count AS callCount, prompt_tokens AS promptTokens,
             completion_tokens AS completionTokens, total_tokens AS totalTokens,
             duration_ms AS durationMs, failure_count AS failureCount,
             substitution_count AS substitutionCount, updated_at AS updatedAt
      FROM match_provider_usage
      WHERE match_id = ?
      ORDER BY agent_id
    `).all(matchId)
  }

  getProviderFailures(matchId) {
    assertMatchId(matchId)
    return this.database.prepare(`
      SELECT id, agent_id AS agentId, provider_name AS provider, model_id AS model,
             code, message, created_at AS createdAt
      FROM match_provider_failures
      WHERE match_id = ?
      ORDER BY id
    `).all(matchId)
  }

  getDebugExport(matchId) {
    assertMatchId(matchId)
    const match = this.getPublicMatch(matchId)
    if (!match) return null

    const snapshots = this.database.prepare(`
      SELECT sequence, event_sequence AS eventSequence,
             state_json AS stateJson, created_at AS createdAt
      FROM match_snapshots
      WHERE match_id = ?
      ORDER BY sequence
    `).all(matchId).map((snapshot) => ({
      sequence: snapshot.sequence,
      eventSequence: snapshot.eventSequence,
      state: parseJson(snapshot.stateJson),
      createdAt: snapshot.createdAt,
    }))

    return {
      format: 'autonomous-ai-avalon-debug-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      match,
      privateAssignments: this.getPrivateAssignments(matchId),
      events: this.getEvents(matchId),
      snapshots,
      transcript: this.getTranscript(matchId),
      provider: {
        assignments: this.getProviderAssignments(matchId),
        usage: this.getProviderUsage(matchId),
        failures: this.getProviderFailures(matchId),
      },
    }
  }

  #insertSnapshot(matchId, sequence, eventSequence, state, createdAt) {
    this.database
      .prepare(`
        INSERT INTO match_snapshots (match_id, sequence, event_sequence, state_json, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(matchId, sequence, eventSequence, JSON.stringify(state), createdAt)
  }

  #appendEvent(matchId, event, publicState) {
    const exists = this.database
      .prepare('SELECT 1 FROM matches WHERE id = ?')
      .get(matchId)
    if (!exists) {
      const error = new Error(`Unknown match ID: ${matchId}.`)
      error.code = 'MATCH_NOT_FOUND'
      throw error
    }

    const latest = this.database
      .prepare('SELECT MAX(sequence) AS sequence FROM match_events WHERE match_id = ?')
      .get(matchId).sequence
    if (event.sequence !== (latest ?? 0) + 1) {
      throw new RangeError(
        `Expected event sequence ${(latest ?? 0) + 1}; received ${event.sequence}.`,
      )
    }

    const createdAt = new Date().toISOString()
    this.database
      .prepare(`
        INSERT INTO match_events (match_id, sequence, type, payload_json, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(matchId, event.sequence, event.type, JSON.stringify(event.payload), createdAt)

    const content = formatPublicEvent(event)
    this.database
      .prepare(`
        INSERT INTO public_transcript
          (match_id, source_event_sequence, entry_type, author, content, searchable_text, created_at)
        VALUES (?, ?, 'event', NULL, ?, ?, ?)
      `)
      .run(matchId, event.sequence, content, content, createdAt)

    this.#insertSnapshot(matchId, event.sequence, event.sequence, publicState, createdAt)
    this.database
      .prepare(`
        UPDATE matches SET status = ?, updated_at = ?,
          final_state_json = CASE WHEN ? = 'finished' THEN ? ELSE final_state_json END
        WHERE id = ?
      `)
      .run(
        publicState.phase,
        createdAt,
        publicState.phase,
        JSON.stringify(publicState),
        matchId,
      )
  }
}
