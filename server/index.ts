import { readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { hostname } from 'node:os'
import { fileURLToPath } from 'node:url'
import express from 'express'
import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import { agents, analyze } from '../agents/index.ts'
import { readAnalysis, readSignals, weeklyInput, type Signals } from '../ads/signals.ts'
import { runAgent } from './nebius.ts'
import { createArticle } from './article.ts'
import { neo4jFacts } from './facts.ts'
import type { FactStore } from './facts.ts'
import { neo4jJobs } from './jobs.ts'
import type { JobStore } from './jobs.ts'
import { PromptRejected, promptStore } from './prompts.ts'
import { createQueue } from './queue.ts'
import { createWorkflow } from './workflow.ts'
import { loadWorkflowConfig } from './workflow-input.ts'
import { workflowRoutes } from './workflow-routes.ts'
import type { WorkflowConfig } from './workflow-input.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const topics = JSON.parse(readFileSync(new URL('../graph/results.json', import.meta.url), 'utf8')) as {
  id: string
  page: string
}[]
const pages = new Map(topics.map((topic) => [topic.id, topic.page]))
type Analyze = (metrics: ReturnType<typeof weeklyInput>) => Promise<unknown>

const factId = /^F[1-9]\d{0,3}$/
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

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

export function createApp(
  create: typeof createArticle,
  store: JobStore,
  facts: FactStore,
  publishing?: { config: WorkflowConfig; token?: string },
  compare?: Analyze,
  prompts = promptStore(),
) {
  // 作り始めに一度だけ読み、作成中に保存された指示文が途中の工程から混ざるのを防ぐ
  const createWithPrompts: typeof createArticle = (queryId, onProgress, options) =>
    create(queryId, onProgress, { ...options, agents: agents.map(prompts.apply) })
  const analyzeWeekly = <Output>(input: unknown) => runAgent<Output>(prompts.apply(analyze), input)
  const queue = createQueue(createWithPrompts, store)

  async function start(req: Request, res: Response) {
    const queryId = req.body?.queryId
    if (!pages.has(queryId)) return void res.status(400).json({ error: '検索語が見つかりません。' })
    let sources: Signals | undefined
    if (req.body.sources !== undefined) {
      try {
        sources = readSignals(req.body.sources)
      } catch {
        return void res.status(400).json({ error: '情報源の入力を確認してください。' })
      }
    }
    try {
      const id = await queue.add(queryId, sources)
      if (id) res.status(202).json({ id })
      else res.status(429).json({ error: '順番待ちがいっぱいです。少し待ってからお試しください。' })
    } catch (error) {
      console.error('記事づくりを受け付けられませんでした:', error)
      res.status(503).json({ error: '受け付けられませんでした。少し待ってからお試しください。' })
    }
  }

  const workflow = publishing && createWorkflow(publishing.config, createWithPrompts, analyzeWeekly)
  let analyzing = false
  async function analyzeWeek(req: Request, res: Response) {
    const queryId = req.body?.queryId
    const page = pages.get(queryId)
    if (!page) return void res.status(400).json({ error: '検索語が見つかりません。' })
    let metrics: ReturnType<typeof weeklyInput>
    try {
      metrics = weeklyInput(queryId, page, readSignals({ gsc: req.body.gsc }))
    } catch {
      return void res.status(400).json({ error: '前週と今週の検索実績を確認してください。' })
    }
    if (analyzing) return void res.status(429).json({ error: '別の分析を実行中です。' })
    analyzing = true
    try {
      res.json(readAnalysis(await (compare ?? analyzeWeekly)(metrics)))
    } catch {
      res.status(503).json({ error: '分析に失敗しました。時間をおいてお試しください。' })
    } finally {
      analyzing = false
    }
  }

  const app = express()
  app.disable('x-powered-by')
  app.get('/', (_req, res) => page(res, 'dist/index.html'))
  app.get('/check', (_req, res) => page(res, 'server/check.html'))
  app.post('/api/articles', sameOriginJson, express.json({ limit: 10_000 }), start)
  app.post('/api/analysis', sameOriginJson, express.json({ limit: 2000 }), analyzeWeek)
  app.get('/api/articles/:id', async (req, res, next) => {
    // 公開中は誰でも呼べるため、id の形でないものは Neo4j に問い合わせない
    const job = uuid.test(req.params.id) && (await queue.find(req.params.id))
    if (!job) return next()
    res.json(job)
  })
  app.get('/api/agents', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json(prompts.list())
  })
  const changePrompt =
    (change: (name: string, system: unknown) => unknown): RequestHandler<{ name: string }> =>
    (req, res, next) => {
      if (!prompts.has(req.params.name)) return next()
      try {
        res.json(change(req.params.name, req.body?.system))
      } catch (error) {
        if (!(error instanceof PromptRejected)) throw error
        res.status(400).json({ error: error.message })
      }
    }
  const promptBody = express.json({ limit: 40_000 })
  app.put('/api/agents/:name', sameOriginJson, promptBody, changePrompt(prompts.edit))
  app.delete('/api/agents/:name', sameOriginJson, promptBody, changePrompt(prompts.reset))
  app.get('/api/facts', async (_req, res) => void res.json(await facts.list()))
  app.get('/api/facts/:id/sections', async (req, res, next) => {
    const found = factId.test(req.params.id) && (await facts.sections(req.params.id))
    if (!found) return next()
    res.json(found)
  })
  if (workflow && publishing) app.use(workflowRoutes(workflow, publishing.token, sameOriginJson))
  app.use((_req, res) => void res.status(404).json({ error: '見つかりません。' }))
  app.use(onError)
  const server = createServer(app)
  // ポートを取れなかった2つ目のサーバーが、動いているサーバーの Job を error にするのを防ぐ
  server.once('listening', () => {
    queue
      .resume()
      .catch((error) =>
        console.error('前回の続きを読み込めませんでした。次の依頼で読み直します:', error),
      )
  })
  if (workflow)
    server.once('listening', () => {
      const scan = () =>
        workflow
          .tick(true)
          .catch((error) => console.error('公開ワークフローの定期処理に失敗しました:', error))
      const timer = setInterval(scan, 30_000)
      timer.unref()
      server.once('close', () => clearInterval(timer))
      void scan()
    })
  return server
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787)
  const serverId = process.env.JOB_SERVER_ID || `${hostname()}:${port}`
  const config = loadWorkflowConfig(
    process.env.SEARCH_TRIO_WORKFLOW_CONFIG || root + 'examples/workflow-config.json',
    new Set(pages.keys()),
  )
  const token = process.env.SEARCH_TRIO_WORKFLOW_TOKEN || undefined
  // テスト用CMSだけなら外部に影響しない。本物のCMSにつなぐと、URLを知る人が誰でも公開できてしまう
  const external = config.sites.some((site) => site.cms || site.research)
  if ((external || token) && (!token || token.length < 24))
    throw new Error('SEARCH_TRIO_WORKFLOW_TOKEN に24文字以上のアクセスキーを指定してください')
  const publishing = { config, token }
  const prompts = promptStore(root + 'data/agent-prompts.json')
  createApp(createArticle, neo4jJobs(serverId), neo4jFacts, publishing, undefined, prompts).listen(
    port,
    '127.0.0.1',
    () => console.log(`http://localhost:${port} を開いてください`),
  )
}
