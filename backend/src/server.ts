import { app } from './app.ts'

const port = Number(process.env.PORT ?? 3001)
const host = process.env.RENDER === 'true' || process.env.NODE_ENV === 'production'
  ? '0.0.0.0'
  : '127.0.0.1'

const server = app.listen(port, host, (error) => {
  if (error) throw error
  const address = server.address()
  const boundPort = address && typeof address === 'object' ? address.port : port
  console.log(`B-LOCK API · http://${host}:${boundPort}`)
})
