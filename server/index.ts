import { randomUUID } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createArticle } from './article.ts'
import type { Article, Evidence, Step } from './article.ts'

type Job = {
  status: 'running' | 'done' | 'error'
  steps: Step[]
  article?: Article
  evidence?: Evidence[]
  error?: string
}

const bodyLimit = 10_000
const queryIds = new Set(
  (
    JSON.parse(readFileSync(new URL('../graph/results.json', import.meta.url), 'utf8')) as {
      id: string
    }[]
  ).map((row) => row.id),
)

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  // 途中で読むのをやめると接続が切れて 413 が届かないため、上限を超えた分は捨てながら最後まで読む
  for await (const chunk of req) {
    size += chunk.length
    if (size <= bodyLimit) chunks.push(chunk)
  }
  return size > bodyLimit ? null : Buffer.concat(chunks).toString('utf8')
}

function sameOrigin({ origin, host }: IncomingMessage['headers']) {
  if (origin === undefined) return true
  // Tunnel は TLS を手前で終えて http で届けるため、scheme は比べず host だけを比べる
  return URL.canParse(origin) && new URL(origin).host === host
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

  async function start(req: IncomingMessage, res: ServerResponse) {
    // 他サイトのページから POST されて Nebius のクレジットを使われるのを防ぐ
    if (!sameOrigin(req.headers)) return send(res, 403, { error: '別のサイトからは使えません。' })
    const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase()
    if (type !== 'application/json')
      return send(res, 415, { error: 'application/json で送ってください。' })

    const text = await readBody(req)
    if (text === null) return send(res, 413, { error: '送られた内容が大きすぎます。' })
    let queryId: string
    try {
      queryId = JSON.parse(text)?.queryId
    } catch {
      return send(res, 400, { error: 'JSON の形が正しくありません。' })
    }
    if (!queryIds.has(queryId)) return send(res, 400, { error: '検索語が見つかりません。' })
    if (busy) return send(res, 409, { error: '別の記事を作成中です。終わってからお試しください。' })

    const id = randomUUID()
    const job: Job = { status: 'running', steps: [] }
    jobs.set(id, job)
    void run(job, queryId)
    send(res, 202, { id })
  }

  async function page(res: ServerResponse, file: string) {
    const html = await readFile(new URL(file, import.meta.url)).catch(() => null)
    res.writeHead(html ? 200 : 503, { 'content-type': `text/${html ? 'html' : 'plain'}; charset=utf-8` })
    res.end(html ?? '画面がまだありません。npm run build を実行してください。')
  }

  async function route(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url ?? '').split('?')[0]
    if (req.method === 'GET' && path === '/') return page(res, '../dist/index.html')
    if (req.method === 'GET' && path === '/check') return page(res, './check.html')
    if (req.method === 'POST' && path === '/api/articles') return start(req, res)
    if (req.method === 'GET' && path.startsWith('/api/articles/')) {
      const job = jobs.get(path.slice('/api/articles/'.length))
      if (job) return send(res, 200, view(job))
    }
    send(res, 404, { error: '見つかりません。' })
  }

  return createServer((req, res) => {
    route(req, res).catch((error) => {
      console.error('応答できませんでした:', error)
      if (res.headersSent) res.destroy()
      else send(res, 500, { error: 'サーバーで問題が起きました。' })
    })
  })
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787)
  createApp().listen(port, '127.0.0.1', () => console.log(`http://localhost:${port} を開いてください`))
}
