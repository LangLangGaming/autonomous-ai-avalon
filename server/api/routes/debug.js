import express from 'express'
import { createDefaultConfiguration } from '../../configuration/presets.js'
import { GameActionError } from '../../engine/actionValidator.js'
import { MockAgentMatchService } from '../../agents/mockAgentMatchService.js'
import { LlmAgentMatchService } from '../../agents/llmAgentMatchService.js'
import { LLM_SYSTEM_PROMPT } from '../../agents/llmAgent.js'

function sendError(response, error) {
  const status =
    error instanceof GameActionError || error instanceof TypeError
      ? 400
      : error.code === 'MATCH_NOT_FOUND'
        ? 404
        : error.code === 'MATCH_NOT_FINISHED'
          ? 409
          : 500
  response.status(status).json({
    error: error.message,
    code: error.code ?? 'DEBUG_REQUEST_FAILED',
  })
}

function requireMatch(matchService, matchId, response) {
  const match = matchService.getPublicMatch(matchId)
  if (!match) {
    response.status(404).json({ error: `Unknown match ID: ${matchId}.` })
    return null
  }
  return match
}

function serializeMockMatch(result, matchService) {
  const status = result.scheduler.getStatus()
  return {
    matchId: result.matchId,
    match: matchService.getPublicMatch(result.matchId),
    state: result.engine.getPublicState(),
    status,
    agents: result.agents.map((agent) => ({
      agentId: agent.agentId,
      playerId: agent.playerId,
      cycleCount: agent.getCycleCount(),
      silent: agent.silent,
      latestObservation: agent.memory.getLatest(),
      memoryEntries: agent.memory.getEntries(),
      memoryUpdates: agent.memory.getMemoryUpdates(),
      privateInformation:
        result.engine.getPlayerPrivateInformation(agent.playerId),
    })),
  }
}

export function createDebugRouter({
  matchService,
  repository,
  broadcastTranscript = () => {},
  mockAgentMatchService,
  llmAgentMatchService,
}) {
  if (!matchService || !repository) {
    throw new TypeError('Debug router requires match service and repository dependencies.')
  }

  const router = express.Router()
  const mockMatches = new Map()
  const mockMatchService =
    mockAgentMatchService ??
    new MockAgentMatchService({
      matchService,
    })
  const llmMatches = new Map()
  const llmMatchService =
    llmAgentMatchService ??
    new LlmAgentMatchService({
      matchService,
    })

  function serializeLlmMatch(result) {
    const status = result.scheduler.getStatus()
    return {
      matchId: result.matchId,
      match: matchService.getPublicMatch(result.matchId),
      state: result.engine.getPublicState(),
      status,
      systemPrompt: LLM_SYSTEM_PROMPT,
      agents: result.agents.map((agent) => ({
        agentId: agent.agentId,
        playerId: agent.playerId,
        cycleCount: agent.getCycleCount(),
        silent: false,
        latestObservation: agent.memory.getLatest(),
        memoryEntries: agent.memory.getEntries(),
        memoryUpdates: agent.memory.getMemoryUpdates(),
        privateInformation:
          result.engine.getPlayerPrivateInformation(agent.playerId),
        assignment: result.modelRegistry.getAssignment(agent.agentId),
        usage: result.usageTracker.getAgentStatus(agent.agentId),
      })),
    }
  }

  router.post('/llm-matches', (request, response) => {
    try {
      const playerCount = request.body?.playerCount ?? 5
      if (!Number.isInteger(playerCount) || playerCount < 5 || playerCount > 10) {
        throw new TypeError('LLM-agent player count must be an integer from 5 through 10.')
      }
      const result = llmMatchService.createMatch({
        playerCount,
        model: request.body?.model,
        provider: request.body?.provider,
        assignments: request.body?.assignments,
      })
      llmMatches.set(result.matchId, result)
      llmMatchService.persistStatus?.(result.matchId)
      response.status(201).json({
        match: result.match,
        llmMatch: serializeLlmMatch(result),
      })
    } catch (error) {
      sendError(response, error)
    }
  })

  router.get('/llm-matches/:matchId', (request, response) => {
    const result = llmMatches.get(request.params.matchId)
    if (!result) {
      response.status(404).json({
        error: `Unknown LLM-agent match ID: ${request.params.matchId}.`,
        code: 'LLM_MATCH_NOT_FOUND',
      })
      return
    }
    llmMatchService.persistStatus?.(result.matchId)
    response.json({ llmMatch: serializeLlmMatch(result) })
  })

  router.post('/llm-matches/:matchId/stop', (request, response) => {
    const result = llmMatches.get(request.params.matchId)
    if (!result) {
      response.status(404).json({
        error: `Unknown LLM-agent match ID: ${request.params.matchId}.`,
        code: 'LLM_MATCH_NOT_FOUND',
      })
      return
    }
    result.scheduler.stop()
    llmMatchService.persistStatus?.(result.matchId)
    response.json({ llmMatch: serializeLlmMatch(result) })
  })

  router.post('/mock-matches', (request, response) => {
    try {
      const playerCount = request.body?.playerCount ?? 5
      if (!Number.isInteger(playerCount) || playerCount < 5 || playerCount > 10) {
        throw new TypeError('Mock-agent player count must be an integer from 5 through 10.')
      }
      const result = mockMatchService.createMatch({ playerCount })
      mockMatches.set(result.matchId, result)
      response.status(201).json({
        match: result.match,
        mockMatch: serializeMockMatch(result, matchService),
      })
    } catch (error) {
      sendError(response, error)
    }
  })

  router.get('/mock-matches/:matchId', (request, response) => {
    const result = mockMatches.get(request.params.matchId)
    if (!result) {
      response.status(404).json({
        error: `Unknown mock-agent match ID: ${request.params.matchId}.`,
        code: 'MOCK_MATCH_NOT_FOUND',
      })
      return
    }
    response.json({ mockMatch: serializeMockMatch(result, matchService) })
  })

  router.post('/mock-matches/:matchId/stop', (request, response) => {
    const result = mockMatches.get(request.params.matchId)
    if (!result) {
      response.status(404).json({
        error: `Unknown mock-agent match ID: ${request.params.matchId}.`,
        code: 'MOCK_MATCH_NOT_FOUND',
      })
      return
    }
    result.scheduler.stop()
    response.json({ mockMatch: serializeMockMatch(result, matchService) })
  })

  router.get('/matches', (_request, response) => {
    response.json({ matches: matchService.listMatches() })
  })

  router.delete('/matches', (_request, response) => {
    for (const result of mockMatches.values()) result.scheduler.stop()
    for (const result of llmMatches.values()) result.scheduler.stop()
    mockMatches.clear()
    llmMatches.clear()
    const result = matchService.clearMatches()
    response.json(result)
  })

  router.delete('/matches/:matchId', (request, response) => {
    const mockResult = mockMatches.get(request.params.matchId)
    if (mockResult) {
      mockResult.scheduler.stop()
      mockMatches.delete(request.params.matchId)
    }
    const llmResult = llmMatches.get(request.params.matchId)
    if (llmResult) {
      llmResult.scheduler.stop()
      llmMatches.delete(request.params.matchId)
    }
    const result = matchService.deleteMatch(request.params.matchId)
    if (!result.deleted) {
      response.status(404).json({
        error: `Unknown match ID: ${request.params.matchId}.`,
        code: 'MATCH_NOT_FOUND',
      })
      return
    }
    response.json(result)
  })

  router.post('/matches', (request, response) => {
    try {
      const playerCount = request.body?.playerCount ?? request.body?.configuration?.playerCount ?? 5
      const configuration =
        request.body?.configuration ?? createDefaultConfiguration(playerCount)
      const playerIds = Array.from(
        { length: configuration.playerCount },
        (_, index) => `Player ${index + 1}`,
      )
      const match = matchService.createMatch(configuration, playerIds)
      response.status(201).json({ match })
    } catch (error) {
      sendError(response, error)
    }
  })

  router.get('/history', (request, response) => {
    try {
      const matches = request.query.matchId
        ? { matchId: request.query.matchId }
        : {}
      response.json({
        results: repository.searchHistory(request.query.q ?? '', matches),
      })
    } catch (error) {
      sendError(response, error)
    }
  })

  router.get('/matches/:matchId', (request, response) => {
    const match = requireMatch(matchService, request.params.matchId, response)
    if (match) response.json({ match })
  })

  router.get('/matches/:matchId/assignments', (request, response) => {
    if (!requireMatch(matchService, request.params.matchId, response)) return
    response.json({
      assignments: repository.getPrivateAssignments(request.params.matchId),
      debugOnly: true,
    })
  })

  router.get('/matches/:matchId/events', (request, response) => {
    if (!requireMatch(matchService, request.params.matchId, response)) return
    response.json({
      events: repository.getEvents(request.params.matchId, {
        afterSequence: Number(request.query.afterSequence ?? 0),
      }),
    })
  })

  router.get('/matches/:matchId/transcript', (request, response) => {
    if (!requireMatch(matchService, request.params.matchId, response)) return
    response.json({ transcript: repository.getTranscript(request.params.matchId) })
  })

  router.get('/matches/:matchId/replay', (request, response) => {
    try {
      if (!requireMatch(matchService, request.params.matchId, response)) return
      response.json({ replay: repository.getReplay(request.params.matchId) })
    } catch (error) {
      sendError(response, error)
    }
  })

  router.get('/matches/:matchId/export', (request, response) => {
    const matchId = request.params.matchId
    const llmMatch = llmMatches.get(matchId)
    const mockMatch = mockMatches.get(matchId)
    if (llmMatch) llmMatchService.persistStatus?.(matchId)
    let exported
    try {
      exported = repository.getDebugExport(matchId)
    } catch (error) {
      sendError(response, error)
      return
    }
    if (!exported) {
      response.status(404).json({
        error: `Unknown match ID: ${matchId}.`,
        code: 'MATCH_NOT_FOUND',
      })
      return
    }

    if (llmMatch) {
      exported.liveAgentRuntime = serializeLlmMatch(llmMatch)
    } else if (mockMatch) {
      exported.liveAgentRuntime = serializeMockMatch(mockMatch, matchService)
    } else {
      exported.liveAgentRuntime = null
    }
    exported.debugOnly = true
    exported.warning =
      'This export may contain private role assignments, observations, and agent memory. Treat it as sensitive debug data.'

    const safeMatchId = matchId.replace(/[^a-zA-Z0-9._-]/g, '_')
    response.attachment(`avalon-match-${safeMatchId}-debug.json`).json(exported)
  })

  router.post('/matches/:matchId/actions', (request, response) => {
    try {
      const match = requireMatch(matchService, request.params.matchId, response)
      if (!match) return
      const engine = matchService.getActiveEngine(request.params.matchId)
      if (!engine) {
        response.status(409).json({
          error: 'This match is persisted but is not active in this server process.',
          code: 'MATCH_NOT_ACTIVE',
        })
        return
      }

      const { type, playerId, approve, action, playerIds, targetId } = request.body ?? {}
      let result
      if (type === 'proposeTeam') {
        result = engine.proposeTeam(playerId, playerIds)
      } else if (type === 'vote') {
        result = engine.submitVote(playerId, approve)
      } else if (type === 'questAction') {
        result = engine.submitQuestAction(playerId, action)
      } else if (type === 'assassinate') {
        result = engine.submitAssassination(playerId, targetId)
      } else {
        response.status(400).json({
          error: 'Action type must be proposeTeam, vote, questAction, or assassinate.',
          code: 'INVALID_ACTION_TYPE',
        })
        return
      }
      response.json({ result, match: matchService.getPublicMatch(request.params.matchId) })
    } catch (error) {
      sendError(response, error)
    }
  })

  router.post('/matches/:matchId/transcript', (request, response) => {
    try {
      if (!requireMatch(matchService, request.params.matchId, response)) return
      const entry = repository.appendPublicMessage(request.params.matchId, {
        author: request.body?.author,
        content: request.body?.content,
      })
      broadcastTranscript(request.params.matchId, entry)
      response.status(201).json({ entry })
    } catch (error) {
      sendError(response, error)
    }
  })

  return router
}
