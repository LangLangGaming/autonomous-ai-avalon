import 'dotenv/config'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { healthRouter } from './api/routes/health.js'
import { createDebugRouter } from './api/routes/debug.js'
import { db } from './database/database.js'
import { MatchRepository } from './database/repositories/matchRepository.js'
import { EventBus } from './events/eventBus.js'
import { EventDispatcher } from './events/eventDispatcher.js'
import { MatchService } from './engine/matchService.js'
import { log } from './logger.js'

function createMatchInfrastructure(database, broadcast, repository = new MatchRepository(database)) {
  const eventBus = new EventBus()
  const dispatcher = new EventDispatcher({ repository, broadcast })
  eventBus.subscribe((event) => dispatcher.handle(event))
  const matchService = new MatchService({ repository, eventBus })
  return { repository, eventBus, matchService }
}

export function createApp({
  matchService,
  repository,
  mockAgentMatchService,
  debugEnabled = process.env.NODE_ENV !== 'production',
  broadcastTranscript,
} = {}) {
  if (!matchService || !repository) {
    const infrastructure = createMatchInfrastructure(db, () => {}, repository)
    matchService ??= infrastructure.matchService
    repository ??= infrastructure.repository
  }

  const app = express()
  app.use(express.json())
  app.use('/api/health', healthRouter)
  if (debugEnabled) {
    app.use(
      '/api/debug',
      createDebugRouter({
        matchService,
        repository,
        broadcastTranscript,
        mockAgentMatchService,
      }),
    )
  }
  return app
}

export function createServer() {
  let io
  const infrastructure = createMatchInfrastructure(db, (matchId, event, publicState) => {
    io.to(matchId).emit('match:event', { matchId, event, publicState })
  })
  const app = createApp({
    ...infrastructure,
    broadcastTranscript: (matchId, entry) =>
      io.to(matchId).emit('match:transcript', entry),
  })
  const httpServer = http.createServer(app)
  io = new Server(httpServer, {
    cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', methods: ['GET', 'POST'] },
  })

  io.on('connection', (socket) => {
    log('info', 'socket.connected', { socketId: socket.id })
    socket.emit('foundation:status', { connected: true, message: 'Socket.IO connected' })
    socket.on('match:subscribe', (matchId, acknowledge) => {
      const match = infrastructure.matchService.getPublicMatch(matchId)
      if (!match) {
        acknowledge?.({ error: `Unknown match ID: ${matchId}.` })
        return
      }
      socket.join(matchId)
      acknowledge?.({ match })
    })
    socket.on('foundation:ping', (payload, acknowledge) => {
      acknowledge?.({ pong: payload?.message ?? true, timestamp: new Date().toISOString() })
    })
    socket.on('disconnect', () => log('info', 'socket.disconnected', { socketId: socket.id }))
  })

  return { app, httpServer, io, ...infrastructure }
}

const isEntryPoint = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isEntryPoint) {
  const port = Number(process.env.PORT || 3001)
  const host = process.env.HOST || '127.0.0.1'
  const { httpServer } = createServer()
  httpServer.listen(port, host, () => log('info', 'server.started', { host, port }))
}
