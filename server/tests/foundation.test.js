import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import request from 'supertest'
import { io as createClient } from 'socket.io-client'
import { createServer } from '../index.js'
import { db, ensureFoundationRecord } from '../database/database.js'

let server
let io
let port

beforeAll(async () => {
  const created = createServer()
  server = created.httpServer
  io = created.io
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
})

afterAll(async () => {
  io.close()
  await new Promise((resolve) => server.close(resolve))
  db.close()
})

describe('development foundation', () => {
  it('creates and reads a SQLite test record', () => {
    const record = ensureFoundationRecord()
    expect(record.name).toBe('phase1')
    expect(record.value).toBe('Development Foundation ready')
  })

  it('returns backend health over HTTP', async () => {
    const app = createServer().app
    const response = await request(app).get('/api/health')
    expect(response.status).toBe(200)
    expect(response.body.status).toBe('ok')
    expect(response.body.database).toBe('connected')
  })

  it('accepts a Socket.IO connection and responds to ping', async () => {
    const socket = createClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      forceNew: true,
    })

    await new Promise((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('connect_error', reject)
    })

    const pong = await new Promise((resolve) => {
      socket.emit('foundation:ping', { message: 'hello' }, resolve)
    })

    expect(pong.pong).toBe('hello')
    socket.close()
  })

  it('serves the Socket.IO polling handshake alongside Express routes', async () => {
    const response = await fetch(
      `http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`,
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toMatch(/^0\{/)
  })
})
