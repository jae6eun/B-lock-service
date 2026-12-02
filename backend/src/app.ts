import express from 'express'
import { blocks } from './blocks.ts'
import { requireUser } from './requireUser.ts'

export const app = express()

app.get('/api/health', (_request, response) => {
  response.set('Cache-Control', 'no-store').json({ status: 'ok' })
})

app.get('/api/auth/me', requireUser, (_request, response) => {
  response.json({ userId: response.locals.userId })
})

app.use('/api/blocks', blocks)
