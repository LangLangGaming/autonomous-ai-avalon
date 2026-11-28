import express from 'express'
import { ensureFoundationRecord } from '../../database/database.js'

export const healthRouter = express.Router()

healthRouter.get('/', (_request, response) => {
  const database = ensureFoundationRecord()
  response.json({
    status: 'ok',
    service: 'avalon-backend',
    database: 'connected',
    record: database,
  })
})
