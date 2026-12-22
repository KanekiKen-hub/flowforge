import express from 'express'
import cors from 'cors'
import { env } from './config/env.js'
import apiRoutes from './routes/index.js'
import { notFoundMiddleware } from './middleware/notFound.middleware.js'
import { errorMiddleware } from './middleware/error.middleware.js'

const app = express()

app.use(
  cors({
    origin: env.clientUrl,
  }),
)
app.use(express.json({ limit: '64kb' }))

app.use('/api', apiRoutes)

app.use(notFoundMiddleware)
app.use(errorMiddleware)

export default app
