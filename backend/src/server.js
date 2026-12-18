import app from './app.js'
import { env } from './config/env.js'

const server = app.listen(env.port, () => {
  console.log(
    `FlowForge API listening on http://localhost:${env.port} (${env.nodeEnvironment})`,
  )
})

server.on('error', (error) => {
  console.error('Failed to start FlowForge API:', error.message)
  process.exitCode = 1
})
