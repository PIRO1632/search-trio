import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import express from 'express'
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import { createArticle } from './article.ts'
import type { Article, Evidence, Step } from './article.ts'

type Job = {
  status: 'running' | 'done' | 'error'
  steps: Step[]
  article?: Article
  evidence?: Evidence[]
  error?: string
}

const root = fileURLToPath(new URL('..', import.meta.url))
const queryIds = new Set(
  (
    JSON.parse(readFileSync(new URL('../graph/results.json', import.meta.url), 'utf8')) as {
      id: string
    }[]
  ).map((row) => row.id),
)

function page(res: Response, file: string) {
  // 絶対パスを渡すと、.claude/worktrees/ のように点で始まるフォルダの下では配信を拒まれる
  res.sendFile(file, { root }, (error) => {
    if (error && !res.headersSent)
      res.status(503).type('text').send('画面がまだありません。npm run build を実行してください。')
  })
}

// 他サイトのページから POST されて Nebius のクレジットを使われるのを防ぐ
const sameOriginJson: RequestHandler = (req, res, next) => {
  const { origin, host } = req.headers
  // Tunnel は TLS を手前で終えて http で届けるため、scheme は比べず host だけを比べる
  if (origin !== undefined && !(URL.canParse(origin) && new URL(origin).host === host))
    return void res.status(403).json({ error: '別のサイトからは使えません。' })
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return void res.status(415).json({ error: 'application/json で送ってください。' })
  next()
}

const requestErrors: Record<number, string> = {
  400: 'JSON の形が正しくありません。',
  413: '送られた内容が大きすぎます。',
  415: 'application/json で送ってください。',
}

// Express は引数が4つの関数だけをエラー処理として扱うため、使わない next も受け取る
const onError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (requestErrors[error.status])
    return void res.status(error.status).json({ error: requestErrors[error.status] })
  console.error('応答できませんでした:', error)
  res.status(500).json({ error: 'サーバーで問題が起きました。' })
}

function view({ status, steps, article, evidence, error }: Job) {
  return {
    status,
    steps: steps.map(({ name, model, status, ms }) => ({ name, model, status, ms })),
    article: article && { title: article.title, body: article.body, sections: article.sections },
    evidence,
    error,
  }
}

export function createApp(create: typeof createArticle = createArticle) {
  const jobs = new Map<string, Job>()
  let busy = false

  async function run(job: Job, queryId: string) {
    busy = true
    try {
      const { article, evidence, steps } = await create(queryId, (steps) => {
        job.steps = steps
      })
      Object.assign(job, { status: 'done', article, evidence, steps })
    } catch (error) {
      console.error('記事を作れませんでした:', error)
      Object.assign(job, { status: 'error', error: '記事を作れませんでした。もう一度お試しください。' })
    } finally {
      busy = false
    }
  }

  function start(req: Request, res: Response) {
    const queryId = req.body?.queryId
    if (!queryIds.has(queryId)) return void res.status(400).json({ error: '検索語が見つかりません。' })
    if (busy)
      return void res.status(409).json({ error: '別の記事を作成中です。終わってからお試しください。' })

    const id = randomUUID()
    const job: Job = { status: 'running', steps: [] }
    jobs.set(id, job)
    void run(job, queryId)
    res.status(202).json({ id })
  }

  const app = express()
  app.disable('x-powered-by')
  app.get('/', (_req, res) => page(res, 'dist/index.html'))
  app.get('/check', (_req, res) => page(res, 'server/check.html'))
  app.post('/api/articles', sameOriginJson, express.json({ limit: 10_000 }), start)
  app.get('/api/articles/:id', (req, res, next) => {
    const job = jobs.get(req.params.id)
    if (!job) return next()
    res.json(view(job))
  })
  app.use((_req, res) => void res.status(404).json({ error: '見つかりません。' }))
  app.use(onError)
  return createServer(app)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787)
  createApp().listen(port, '127.0.0.1', () => console.log(`http://localhost:${port} を開いてください`))
}
