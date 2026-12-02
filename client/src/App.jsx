import { useCallback, useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import {
  Activity,
  Archive,
  Bot,
  CircleAlert,
  Database,
  FileSearch,
  Flag,
  LoaderCircle,
  Play,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react'

async function requestJson(path, options) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`)
  }
  return data
}

function App() {
  const [health, setHealth] = useState(null)
  const [socketStatus, setSocketStatus] = useState('connecting')
  const [matches, setMatches] = useState([])
  const [match, setMatch] = useState(null)
  const [assignments, setAssignments] = useState([])
  const [events, setEvents] = useState([])
  const [transcript, setTranscript] = useState([])
  const [replay, setReplay] = useState(null)
  const [mockMatch, setMockMatch] = useState(null)
  const [llmMatch, setLlmMatch] = useState(null)
  const [modelName, setModelName] = useState('qwen2.5-coder:7b')
  const [playerCount, setPlayerCount] = useState(5)
  const [selectedPlayers, setSelectedPlayers] = useState([])
  const [targetId, setTargetId] = useState('')
  const [entryText, setEntryText] = useState('')
  const [searchText, setSearchText] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const selectedMatchId = match?.id
  const selectedMockMatchId = mockMatch?.matchId
  const selectedLlmMatchId = llmMatch?.matchId

  const refreshMatches = useCallback(async () => {
    const data = await requestJson('/api/debug/matches')
    setMatches(data.matches)
  }, [])

  async function clearSavedMatches() {
    if (!window.confirm('Clear all saved matches and stop all active debug agents?')) return
    setBusy(true)
    try {
      await requestJson('/api/debug/matches', { method: 'DELETE' })
      setMatches([])
      setMatch(null)
      setMockMatch(null)
      setLlmMatch(null)
      setReplay(null)
      setAssignments([])
      setEvents([])
      setTranscript([])
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  const refreshMatch = useCallback(async (matchId) => {
    if (!matchId) return
    const [matchData, assignmentData, eventData, transcriptData] = await Promise.all([
      requestJson(`/api/debug/matches/${matchId}`),
      requestJson(`/api/debug/matches/${matchId}/assignments`),
      requestJson(`/api/debug/matches/${matchId}/events`),
      requestJson(`/api/debug/matches/${matchId}/transcript`),
    ])
    setMatch(matchData.match)
    setAssignments(assignmentData.assignments)
    setEvents(eventData.events)
    setTranscript(transcriptData.transcript)
    setSelectedPlayers((current) =>
      current.filter((id) => matchData.match.state?.proposedTeam?.playerIds.includes(id)),
    )
    setError('')
    await refreshMatches()
  }, [refreshMatches])

  const refreshMockMatch = useCallback(async (matchId) => {
    if (!matchId) return
    const data = await requestJson(`/api/debug/mock-matches/${matchId}`)
    setMockMatch(data.mockMatch)
  }, [])

  const refreshLlmMatch = useCallback(async (matchId) => {
    if (!matchId) return
    const data = await requestJson(`/api/debug/llm-matches/${matchId}`)
    setLlmMatch(data.llmMatch)
  }, [])

  useEffect(() => {
    if (!selectedLlmMatchId || llmMatch?.state?.phase === 'finished' || llmMatch?.status?.stopped) {
      return undefined
    }
    const timer = window.setInterval(() => {
      refreshLlmMatch(selectedLlmMatchId).catch((cause) => setError(cause.message))
      refreshMatch(selectedLlmMatchId).catch((cause) => setError(cause.message))
    }, 1500)
    return () => window.clearInterval(timer)
  }, [
    selectedLlmMatchId,
    llmMatch?.state?.phase,
    llmMatch?.status?.stopped,
    refreshLlmMatch,
    refreshMatch,
  ])

  useEffect(() => {
    let active = true
    async function loadInitialData() {
      try {
        const [status] = await Promise.all([
          requestJson('/api/health'),
          refreshMatches(),
        ])
        if (active) setHealth(status)
      } catch (cause) {
        if (active) setError(cause.message)
      }
    }

    loadInitialData()
    return () => {
      active = false
    }
  }, [refreshMatches])

  useEffect(() => {
    const socket = io()
    socket.on('connect', () => setSocketStatus('connected'))
    socket.on('disconnect', () => setSocketStatus('disconnected'))
    socket.on('foundation:status', () => setSocketStatus('connected'))
    socket.on('match:event', ({ matchId }) => {
      if (matchId === selectedMatchId) {
        refreshMatch(matchId).catch((cause) => setError(cause.message))
      }
      if (selectedMockMatchId === matchId) {
        refreshMockMatch(matchId).catch((cause) => setError(cause.message))
      }
    })
    socket.on('match:transcript', (entry) => {
      if (entry.matchId === selectedMatchId) {
        refreshMatch(selectedMatchId).catch((cause) => setError(cause.message))
      }
    })
    if (selectedMatchId) {
      socket.emit('match:subscribe', selectedMatchId, (result) => {
        if (result?.error) setError(result.error)
      })
    }
    return () => socket.disconnect()
  }, [selectedMatchId, selectedMockMatchId, refreshMatch, refreshMockMatch])

  const questTeam = match?.state?.proposedTeam?.playerIds ?? []
  const submittedActions = match?.state?.questActionsSubmitted ?? 0

  async function perform(action) {
    if (!match) return
    setBusy(true)
    try {
      await requestJson(`/api/debug/matches/${match.id}/actions`, {
        method: 'POST',
        body: JSON.stringify(action),
      })
      await refreshMatch(match.id)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function createMatch() {
    setBusy(true)
    try {
      const { match: created } = await requestJson('/api/debug/matches', {
        method: 'POST',
        body: JSON.stringify({ playerCount: Number(playerCount) }),
      })
      await refreshMatch(created.id)
      setReplay(null)
      setMockMatch(null)
      setLlmMatch(null)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function createMockMatch() {
    setBusy(true)
    try {
      const data = await requestJson('/api/debug/mock-matches', {
        method: 'POST',
        body: JSON.stringify({ playerCount: Number(playerCount) }),
      })
      setMockMatch(data.mockMatch)
      setLlmMatch(null)
      setReplay(null)
      await refreshMatch(data.match.id)
      await refreshMockMatch(data.match.id)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function createLlmMatch() {
    setBusy(true)
    setError('')
    try {
      const data = await requestJson('/api/debug/llm-matches', {
        method: 'POST',
        body: JSON.stringify({
          playerCount: Number(playerCount),
          provider: 'ollama',
          model: modelName.trim(),
        }),
      })
      setLlmMatch(data.llmMatch)
      setMockMatch(null)
      setReplay(null)
      await refreshMatch(data.match.id)
      await refreshLlmMatch(data.match.id)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function stopMockMatch() {
    if (!mockMatch) return
    setBusy(true)
    try {
      const data = await requestJson(
        `/api/debug/mock-matches/${mockMatch.matchId}/stop`,
        { method: 'POST' },
      )
      setMockMatch(data.mockMatch)
      await refreshMatch(mockMatch.matchId)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function stopLlmMatch() {
    if (!llmMatch) return
    setBusy(true)
    try {
      const data = await requestJson(
        `/api/debug/llm-matches/${llmMatch.matchId}/stop`,
        { method: 'POST' },
      )
      setLlmMatch(data.llmMatch)
      await refreshMatch(llmMatch.matchId)
    } catch (cause) {
      setError(cause.message)
    } finally {
      setBusy(false)
    }
  }

  async function submitAllVotes(approve) {
    if (!match) return
    setBusy(true)
    try {
      const votesRemaining = assignments.length - match.state.votesSubmitted
      for (const assignment of assignments.slice(0, votesRemaining)) {
        await requestJson(`/api/debug/matches/${match.id}/actions`, {
          method: 'POST',
          body: JSON.stringify({
            type: 'vote',
            playerId: assignment.playerId,
            approve,
          }),
        })
      }
      await refreshMatch(match.id)
    } catch (cause) {
      setError(cause.message)
      await refreshMatch(match.id)
    } finally {
      setBusy(false)
    }
  }

  async function addTranscriptEntry(event) {
    event.preventDefault()
    if (!match || !entryText.trim()) return
    try {
      await requestJson(`/api/debug/matches/${match.id}/transcript`, {
        method: 'POST',
        body: JSON.stringify({ author: 'Debug tester', content: entryText }),
      })
      setEntryText('')
      await refreshMatch(match.id)
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function searchHistory(event) {
    event.preventDefault()
    try {
      const data = await requestJson(
        `/api/debug/history?q=${encodeURIComponent(searchText)}${match ? `&matchId=${encodeURIComponent(match.id)}` : ''}`,
      )
      setSearchResults(data.results)
      setError('')
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function loadReplay(matchId) {
    try {
      const data = await requestJson(`/api/debug/matches/${matchId}/replay`)
      setReplay(data.replay)
      await refreshMatch(matchId)
    } catch (cause) {
      setError(cause.message)
    }
  }

  function togglePlayer(playerId) {
    setSelectedPlayers((current) =>
      current.includes(playerId)
        ? current.filter((id) => id !== playerId)
        : [...current, playerId],
    )
  }

  const currentPhase = match?.state?.phase
  const currentLeader = match?.state?.leaderId
  const assassin = assignments.find((assignment) => assignment.role === 'assassin')
  const canReplay = match?.status === 'finished'

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <Activity className="text-cyan-400" aria-hidden="true" />
              <h1 className="text-2xl font-semibold">Avalon Event & Persistence Debugger</h1>
            </div>
            <p className="mt-2 text-sm text-slate-400">
              Temporary development utility — debug roles are intentionally visible here.
            </p>
          </div>
          <div className="flex gap-3">
            <StatusChip icon={Radio} label="Socket.IO" value={socketStatus} />
            <StatusChip
              icon={Database}
              label="Backend / SQLite"
              value={health?.status === 'ok' ? health.database : 'checking'}
            />
          </div>
        </header>

        {error && (
          <div role="alert" className="rounded-lg border border-rose-900 bg-rose-950/60 p-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        <section className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="space-y-5">
            <Panel title="Create a mock match" icon={Play}>
              <label className="block text-sm text-slate-300" htmlFor="player-count">
                Player count
              </label>
              <select
                id="player-count"
                className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2"
                value={playerCount}
                onChange={(event) => setPlayerCount(event.target.value)}
              >
                {[5, 6, 7, 8, 9, 10].map((count) => (
                  <option key={count} value={count}>{count} players</option>
                ))}
              </select>
              <button className="primary-button mt-4 w-full" disabled={busy} onClick={createMatch}>
                Create match
              </button>
            </Panel>

            <Panel title="Mock agents" icon={Bot}>
              <p className="mb-3 text-xs leading-5 text-slate-400">
                Run the deterministic Phase 5 agents through a complete match. Role assignments and private observations are debug-only.
              </p>
              <button className="primary-button w-full" disabled={busy} onClick={createMockMatch}>
                Run mock-agent match
              </button>
              {mockMatch && (
                <button
                  className="small-button mt-3 w-full"
                  disabled={busy}
                  onClick={stopMockMatch}
                >
                  Stop scheduler
                </button>
              )}
            </Panel>

            <Panel title="Local Ollama match" icon={Bot}>
              <p className="mb-3 text-xs leading-5 text-slate-400">
                Run agents with a locally installed Ollama model. Progress and errors appear below.
              </p>
              <label className="block text-xs text-slate-300" htmlFor="ollama-model">
                Ollama model name
              </label>
              <input
                id="ollama-model"
                className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                value={modelName}
                onChange={(event) => setModelName(event.target.value)}
                placeholder="e.g. qwen3:8b"
              />
              <button
                className="primary-button mt-3 w-full"
                disabled={busy || !modelName.trim()}
                onClick={createLlmMatch}
              >
                <Play className="mr-1 inline h-4 w-4" /> Run Ollama match
              </button>
              {llmMatch && llmMatch.state?.phase !== 'finished' && !llmMatch.status?.stopped && (
                <button className="small-button mt-3 w-full" disabled={busy} onClick={stopLlmMatch}>
                  <Square className="mr-1 inline h-3 w-3" /> Stop LLM agents
                </button>
              )}
            </Panel>

            <Panel title="Saved matches" icon={Archive}>
              <p className="mb-3 text-xs leading-5 text-amber-300">
                Debug exports contain private roles and agent memory. Keep downloaded files private.
              </p>
              <div className="mb-3 flex items-center justify-between gap-2">
                <button className="text-xs text-cyan-300 hover:text-cyan-200" disabled={busy} onClick={() => refreshMatches().catch((cause) => setError(cause.message))}>
                  <RefreshCw className="mr-1 inline h-3 w-3" /> Refresh list
                </button>
                <button className="small-button border-rose-900 text-rose-300" disabled={busy || matches.length === 0} onClick={clearSavedMatches}>
                  <Trash2 className="mr-1 inline h-3 w-3" /> Clear saved matches
                </button>
              </div>
              <ul className="space-y-2">
                {matches.map((item) => (
                  <li key={item.id}>
                    <button
                      className={`w-full rounded-md border p-3 text-left text-sm ${match?.id === item.id ? 'border-cyan-600 bg-cyan-950/30' : 'border-slate-800 bg-slate-950 hover:border-slate-600'}`}
                      onClick={() => refreshMatch(item.id).catch((cause) => setError(cause.message))}
                    >
                      <span className="block font-medium">{item.configuration.playerCount} players · {item.status}</span>
                      <span className="mt-1 block truncate text-xs text-slate-500">{item.id}</span>
                    </button>
                    <a
                      className="mt-1 inline-block px-3 text-xs text-cyan-300 hover:text-cyan-200"
                      href={`/api/debug/matches/${encodeURIComponent(item.id)}/export`}
                    >
                      Download debug JSON
                    </a>
                  </li>
                ))}
                {matches.length === 0 && <li className="text-sm text-slate-500">No persisted matches yet.</li>}
              </ul>
            </Panel>
          </aside>

          <div className="space-y-6">
            {match ? (
              <>
                <Panel title="Match state" icon={Flag}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm text-slate-300">
                      <span className="font-medium text-cyan-300">{match.id}</span>
                      <span className="mx-2 text-slate-600">·</span>
                      Phase: <strong>{currentPhase}</strong>
                      <span className="mx-2 text-slate-600">·</span>
                      Quest: <strong>{match.state.questNumber}</strong>
                      <span className="mx-2 text-slate-600">·</span>
                      Leader: <strong>{currentLeader}</strong>
                    </div>
                    <div className="text-sm">Good {match.state.scores.good} — Evil {match.state.scores.evil}</div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {assignments.map((assignment) => (
                      <div key={assignment.playerId} className="rounded-md border border-slate-800 bg-slate-950 p-3">
                        <div className="flex justify-between gap-2">
                          <span className="font-medium">{assignment.playerId}</span>
                          {currentLeader === assignment.playerId && <span className="text-xs text-amber-300">LEADER</span>}
                        </div>
                        <div className={`mt-1 text-xs ${assignment.alignment === 'evil' ? 'text-rose-300' : 'text-emerald-300'}`}>
                          {assignment.role} · {assignment.alignment}
                        </div>
                        {currentPhase === 'team_proposal' && (
                          <label className="mt-2 block text-xs text-slate-400">
                            <input
                              className="mr-2 accent-cyan-500"
                              type="checkbox"
                              checked={selectedPlayers.includes(assignment.playerId)}
                              onChange={() => togglePlayer(assignment.playerId)}
                            />
                            Select for team
                          </label>
                        )}
                        {currentPhase === 'quest_actions' && questTeam.includes(assignment.playerId) && (
                          <div className="mt-2 flex gap-2">
                            <button
                              className="small-button"
                              disabled={busy}
                              onClick={() => perform({ type: 'questAction', playerId: assignment.playerId, action: 'success' })}
                            >
                              Success
                            </button>
                            <button
                              className="small-button border-rose-900 text-rose-200"
                              disabled={busy || assignment.alignment !== 'evil'}
                              onClick={() => perform({ type: 'questAction', playerId: assignment.playerId, action: 'fail' })}
                            >
                              Fail
                            </button>
                          </div>
                        )}
                        {currentPhase === 'quest_actions' && questTeam.includes(assignment.playerId) && (
                          <span className="mt-2 block text-xs text-slate-500">
                            Submissions: {submittedActions} / {questTeam.length}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {currentPhase === 'team_proposal' && (
                    <button
                      className="primary-button mt-4"
                      disabled={busy || selectedPlayers.length !== match.state.currentQuest.teamSize || selectedPlayers.length === 0}
                      onClick={() => perform({ type: 'proposeTeam', playerId: currentLeader, playerIds: selectedPlayers })}
                    >
                      Propose selected team ({selectedPlayers.length}/{match.state.currentQuest.teamSize})
                    </button>
                  )}
                  {currentPhase === 'team_voting' && (
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <span className="text-sm text-slate-400">
                        Proposed: {questTeam.join(', ')} · votes {match.state.votesSubmitted}/{assignments.length}
                      </span>
                      <button className="primary-button" disabled={busy} onClick={() => submitAllVotes(true)}>All approve</button>
                      <button className="small-button" disabled={busy} onClick={() => submitAllVotes(false)}>All reject</button>
                    </div>
                  )}
                  {currentPhase === 'assassination' && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <select className="rounded-md border border-slate-700 bg-slate-950 px-3 py-2" value={targetId} onChange={(event) => setTargetId(event.target.value)}>
                        <option value="">Select assassination target</option>
                        {assignments.filter((item) => item.playerId !== assassin?.playerId).map((item) => (
                          <option key={item.playerId} value={item.playerId}>{item.playerId}</option>
                        ))}
                      </select>
                      <button className="primary-button" disabled={busy || !targetId} onClick={() => perform({ type: 'assassinate', playerId: assassin.playerId, targetId })}>
                        Submit assassination
                      </button>
                    </div>
                  )}
                  {currentPhase === 'finished' && (
                    <div className="mt-4 font-semibold text-emerald-300">
                      {match.state.winner} wins · {match.state.endReason}
                    </div>
                  )}
                </Panel>

                {llmMatch && (
                  <Panel title="Ollama match monitor" icon={Activity}>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm text-slate-300">
                        <span className="font-medium text-cyan-300">{llmMatch.matchId}</span>
                        <span className="mx-2 text-slate-600">·</span>
                        Phase: <strong>{llmMatch.state?.phase ?? 'starting'}</strong>
                        {llmMatch.state?.winner && (
                          <span className="ml-2 text-emerald-300">{llmMatch.state.winner} wins</span>
                        )}
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs ${
                        llmMatch.status?.stopped
                          ? 'bg-amber-950 text-amber-200'
                          : llmMatch.state?.phase === 'finished'
                            ? 'bg-emerald-950 text-emerald-200'
                            : 'bg-cyan-950 text-cyan-200'
                      }`}>
                        {llmMatch.status?.stopped
                          ? 'Stopped'
                          : llmMatch.state?.phase === 'finished'
                            ? 'Finished'
                            : llmMatch.status?.retryPending
                              ? 'Retrying'
                              : 'Running'}
                      </span>
                    </div>

                    {llmMatch.status?.retryPending && (
                      <div className="mb-4 rounded-md border border-amber-900 bg-amber-950/40 p-3 text-xs text-amber-200">
                        No legal agent action was produced. Retrying the current game phase in approximately{' '}
                        {Math.ceil((llmMatch.status.retryInMs ?? 3000) / 1000)} seconds.
                      </div>
                    )}

                    <details className="mb-4 rounded-md border border-slate-800 bg-slate-950 p-3 text-xs text-slate-400">
                      <summary className="cursor-pointer text-slate-300">View system prompt and agent instructions</summary>
                      <p className="mt-2 whitespace-pre-wrap leading-5">
                        {llmMatch.systemPrompt}
                      </p>
                      <p className="mt-2 leading-5">
                        Each request also includes the agent’s current public state, its own private role information,
                        recent public events, and the shared validated tool definitions.
                      </p>
                    </details>

                    {llmMatch.status?.lastError && (
                      <div role="alert" className="mb-4 flex gap-2 rounded-md border border-rose-900 bg-rose-950/50 p-3 text-sm text-rose-200">
                        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <strong>{llmMatch.status.lastError.code || 'Provider error'}</strong>
                          <div className="mt-1 break-words">{llmMatch.status.lastError.message}</div>
                        </div>
                      </div>
                    )}

                    {llmMatch.status?.inferenceQueue && (
                      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Metric label="Active requests" value={llmMatch.status.inferenceQueue.active} />
                        <Metric label="Queued requests" value={llmMatch.status.inferenceQueue.queued} />
                        <Metric label="Queue limit" value={llmMatch.status.inferenceQueue.maxQueue} />
                        <Metric label="Tool calls" value={llmMatch.status.toolStats.executionCount} />
                      </div>
                    )}

                    <div className="grid gap-3 lg:grid-cols-2">
                      {llmMatch.agents.map((agent) => (
                        <div key={agent.agentId} className="rounded-md border border-slate-800 bg-slate-950 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <strong className="text-sm text-cyan-300">{agent.playerId}</strong>
                            <span className="text-xs text-slate-500">{agent.cycleCount} reasoning cycles</span>
                          </div>
                          <div className="mt-1 text-xs text-slate-400">
                            {agent.assignment?.provider} · {agent.assignment?.model}
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                            <Metric label="Requests" value={agent.usage?.calls ?? 0} />
                            <Metric label="Failures" value={agent.usage?.failures ?? 0} />
                            <Metric label="Tokens" value={agent.usage?.totalTokens ?? 0} />
                            <Metric label="Time" value={`${agent.usage?.durationMs ?? 0} ms`} />
                          </div>
                          {agent.usage?.lastError && (
                            <div className="mt-3 rounded border border-rose-950 bg-rose-950/30 p-2 text-xs text-rose-200">
                              {agent.usage.lastError.code}: {agent.usage.lastError.message}
                            </div>
                          )}
                          <details className="mt-3 text-xs text-slate-400">
                            <summary className="cursor-pointer text-slate-300">View AI notes and observations</summary>
                            <p className="mt-2 text-slate-500">
                              Concise private notes written by this agent as new evidence appears; these are not full internal reasoning.
                            </p>
                            {agent.memoryUpdates?.length ? (
                              <ol className="mt-2 max-h-52 space-y-2 overflow-auto">
                                {[...agent.memoryUpdates].reverse().map((entry, index) => (
                                  <li
                                    key={`${entry.createdAt}-${index}`}
                                    className="rounded bg-slate-900 p-2"
                                  >
                                    <p className="whitespace-pre-wrap break-words text-slate-200">
                                      {entry.content}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-slate-500">
                                      <span>{entry.metadata?.category}</span>
                                      {Number.isFinite(entry.metadata?.confidence) && (
                                        <span>
                                          Confidence: {Math.round(entry.metadata.confidence * 100)}%
                                        </span>
                                      )}
                                      {entry.metadata?.evidenceRefs?.length > 0 && (
                                        <span>
                                          Evidence: {entry.metadata.evidenceRefs.join(', ')}
                                        </span>
                                      )}
                                    </div>
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="mt-2 rounded bg-slate-900 p-2 text-slate-500">
                                No AI-authored notes yet. Notes appear as the agent records relevant new evidence.
                              </p>
                            )}
                          </details>
                        </div>
                      ))}
                      {llmMatch.agents.length === 0 && (
                        <div className="flex items-center gap-2 text-sm text-slate-400">
                          <LoaderCircle className="h-4 w-4 animate-spin" />
                          Waiting for agent status…
                        </div>
                      )}
                    </div>
                  </Panel>
                )}

                {mockMatch && (
                  <Panel title="Mock-agent inspection" icon={Bot}>
                    <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-400">
                      <span>Wake-ups: <strong className="text-slate-200">{mockMatch.status.wakeCount}</strong></span>
                      <span>Tool executions: <strong className="text-slate-200">{mockMatch.status.toolStats.executionCount}</strong></span>
                      <span>Limit: <strong className="text-slate-200">{mockMatch.status.toolStats.maxExecutions}</strong></span>
                    </div>
                    {mockMatch.status.lastError && (
                      <div className="mb-3 rounded border border-amber-900 bg-amber-950/40 p-2 text-xs text-amber-200">
                        Last error: {mockMatch.status.lastError.code} — {mockMatch.status.lastError.message}
                      </div>
                    )}
                    <div className="grid gap-3 lg:grid-cols-2">
                      {mockMatch.agents.map((agent) => (
                        <div key={agent.agentId} className="rounded-md border border-slate-800 bg-slate-950 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-sm text-cyan-300">{agent.agentId}</strong>
                            <span className="text-xs text-slate-500">{agent.cycleCount} cycles{agent.silent ? ' · silent' : ''}</span>
                          </div>
                          <div className="mt-1 text-xs text-slate-400">
                            Player: <strong className="text-slate-200">{agent.playerId}</strong>
                            <span className="mx-2">·</span>
                            Role: <strong className="text-slate-200">{agent.privateInformation.role}</strong>
                          </div>
                          <details className="mt-2 text-xs text-slate-400">
                            <summary className="cursor-pointer text-slate-300">Private observation & memory</summary>
                            <pre className="mt-2 max-h-52 overflow-auto rounded bg-slate-900 p-2 whitespace-pre-wrap break-words text-slate-400">
                              {JSON.stringify(agent.latestObservation, null, 2)}
                            </pre>
                            <div className="mt-2">Stored observations: {agent.memoryEntries.length}</div>
                          </details>
                        </div>
                      ))}
                    </div>
                  </Panel>
                )}

                <div className="grid gap-6 xl:grid-cols-2">
                  <Panel title="Persisted event log" icon={Activity}>
                    <ol className="max-h-80 space-y-2 overflow-auto text-sm">
                      {events.map((event) => (
                        <li key={event.sequence} className="rounded border border-slate-800 bg-slate-950 p-2">
                          <span className="mr-2 text-cyan-400">#{event.sequence}</span>
                          <span className="text-slate-300">{event.type}</span>
                          <pre className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-500">{JSON.stringify(event.payload)}</pre>
                        </li>
                      ))}
                    </ol>
                  </Panel>

                  <Panel title="Public transcript & FTS5 search" icon={FileSearch}>
                    <form className="flex gap-2" onSubmit={addTranscriptEntry}>
                      <input
                        className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                        value={entryText}
                        onChange={(event) => setEntryText(event.target.value)}
                        placeholder="Add a test transcript entry"
                      />
                      <button className="primary-button" type="submit" aria-label="Add transcript entry"><Send className="h-4 w-4" /></button>
                    </form>
                    <form className="mt-3 flex gap-2" onSubmit={searchHistory}>
                      <input
                        className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                        value={searchText}
                        onChange={(event) => setSearchText(event.target.value)}
                        placeholder="Search transcript history"
                      />
                      <button className="small-button" type="submit">Search</button>
                    </form>
                    <ol className="mt-3 max-h-52 space-y-2 overflow-auto text-xs">
                      {(searchResults.length ? searchResults : transcript).map((entry) => (
                        <li key={entry.id ?? `${entry.sequence}-${entry.matchId}`} className="rounded border border-slate-800 p-2">
                          {entry.author && <strong className="mr-2 text-cyan-300">{entry.author}</strong>}
                          {entry.snippet ? renderSearchSnippet(entry.snippet) : entry.content}
                        </li>
                      ))}
                    </ol>
                  </Panel>
                </div>

                <Panel title="Replay" icon={Archive}>
                  <button className="small-button" disabled={!canReplay} onClick={() => loadReplay(match.id)}>
                    Load completed match replay
                  </button>
                  {!canReplay && <span className="ml-3 text-xs text-slate-500">Complete this match to enable replay.</span>}
                  {replay && (
                    <div className="mt-3 text-sm text-slate-300">
                      Replay loaded: {replay.snapshots.length} snapshots, {replay.events.length} events.
                      <pre className="mt-2 max-h-48 overflow-auto rounded bg-slate-950 p-3 text-xs">{JSON.stringify(replay.snapshots.map((item) => ({ sequence: item.sequence, phase: item.state.phase, quest: item.state.questNumber, scores: item.state.scores, winner: item.state.winner })), null, 2)}</pre>
                    </div>
                  )}
                </Panel>
              </>
            ) : (
              <Panel title="Debug workflow" icon={ShieldAlert}>
                <p className="text-sm leading-6 text-slate-300">
                  Create a match to exercise event persistence, transcript indexing, search, and replay. The temporary tester shows private role assignments and is disabled in production mode. Match snapshots, event payloads, and search results remain role-free.
                </p>
                <button className="primary-button mt-4" disabled={busy} onClick={createMatch}>Create default five-player match</button>
              </Panel>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}

function renderSearchSnippet(snippet) {
  const parts = []
  let highlighted = false
  let start = 0

  while (start < snippet.length) {
    const marker = highlighted ? '\u0002' : '\u0001'
    const markerIndex = snippet.indexOf(marker, start)
    const end = markerIndex === -1 ? snippet.length : markerIndex
    const text = snippet.slice(start, end)

    if (text) {
      parts.push(
        highlighted ? (
          <mark key={parts.length} className="rounded bg-amber-300 px-0.5 font-semibold text-slate-950">
            {text}
          </mark>
        ) : (
          text
        ),
      )
    }

    if (markerIndex === -1) break
    highlighted = !highlighted
    start = markerIndex + 1
  }

  return parts
}

function Panel({ title, icon: Icon, children }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        <Icon className="h-4 w-4 text-cyan-400" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  )
}

function Metric({ label, value }) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900 px-2 py-1.5">
      <div className="text-slate-500">{label}</div>
      <div className="mt-0.5 font-medium text-slate-200">{value}</div>
    </div>
  )
}

function StatusChip({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
      <Icon className="h-4 w-4 text-slate-400" aria-hidden="true" />
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-200">{value}</span>
    </div>
  )
}

export default App
