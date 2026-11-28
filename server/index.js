import 'dotenv/config'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { healthRouter } from './api/routes/health.js'
import { log } from './logger.js'

export function createApp() {
  const app = express()
  app.use(express.json())
  app.use('/api/health', healthRouter)
  return app
}

export function createServer() {
  const app = createApp()
  const httpServer = http.createServer(app)
  const io = new Server(httpServer, {
    cors: { origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', methods: ['GET', 'POST'] },
  })

  io.on('connection', (socket) => {
    log('info', 'socket.connected', { socketId: socket.id })
    socket.emit('foundation:status', { connected: true, message: 'Socket.IO connected' })
    socket.on('foundation:ping', (payload, acknowledge) => {
      acknowledge?.({ pong: payload?.message ?? true, timestamp: new Date().toISOString() })
    })
    socket.on('disconnect', () => log('info', 'socket.disconnected', { socketId: socket.id }))
  })

  return { app, httpServer, io }
}

const isEntryPoint = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isEntryPoint) {
  const port = Number(process.env.PORT || 3001)
  const { httpServer } = createServer()
  httpServer.listen(port, () => log('info', 'server.started', { port }))
}
