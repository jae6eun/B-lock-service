import {logbookFiles} from './logbookFiles.ts'
import {blog} from './blog.ts'
import { places } from './places.ts'
import { focus } from './focus.ts'
import express from 'express'
import { workspace } from './workspace.ts'

import { blocks } from './blocks.ts'
import { requireUser } from './requireUser.ts'

export const app = express()

app.get('/api/health', (_request, response) => {
  const commit = process.env.RENDER_GIT_COMMIT
  if (commit && /^[0-9a-f]{40}$/i.test(commit)) response.set('X-B-Lock-Revision', commit)
  response.set('Cache-Control', 'no-store').json({ status: 'ok' })
})

app.get('/api/auth/me', requireUser, (_request, response) => {
  response.json({ userId: response.locals.userId })
})

app.use('/api/places', places)
app.use('/api/blocks', blocks)

app.use('/api/workspace', workspace)

app.use('/api/focus', focus)
app.use('/api/blog', blog)

app.use('/api/logbook-files',logbookFiles)
