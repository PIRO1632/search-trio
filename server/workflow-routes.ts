import { createHash, timingSafeEqual } from 'node:crypto'
import express from 'express'
import type { RequestHandler, Router } from 'express'
import type { createWorkflow } from './workflow.ts'
import { isMode } from './workflow-input.ts'

const digest = (value: string) => createHash('sha256').update(value).digest()
const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  )
export function workflowRoutes(
  workflow: ReturnType<typeof createWorkflow>,
  token: string | undefined,
  sameOriginJson: RequestHandler,
): Router {
  const router = express.Router()
  const key = token && digest('Bearer ' + token)
  const operator: RequestHandler = (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    if (key && !timingSafeEqual(digest(req.headers.authorization ?? ''), key))
      return void res.status(401).json({ error: '公開ワークフローのアクセスキーを入力してください。' })
    next()
  }
  const json = express.json({ limit: 128_000 })
  const background = () => {
    workflow.tick().catch((error) => console.error('公開ワークフローを進められませんでした:', error))
  }
  const mutate =
    (action: (body: Record<string, unknown>, id: string) => unknown): RequestHandler =>
    (req, res) => {
      try {
        const id = String(req.params.id ?? '')
        const result = action(req.body ?? {}, id)
        background()
        res.status(202).json(result ?? { accepted: true })
      } catch (error) {
        res.status(400).json({ error: (error as Error).message })
      }
    }
  router.get('/api/workflows', operator, (_req, res) => {
    res.json(workflow.view())
  })
  router.post(
    '/api/workflows',
    operator,
    sameOriginJson,
    json,
    mutate((body) => workflow.submit(body)),
  )
  router.post(
    '/api/workflows/:id/review',
    operator,
    sameOriginJson,
    json,
    mutate((body, id) => workflow.approve(id, body.revision, body.decision)),
  )
  router.post(
    '/api/workflows/:id/retry',
    operator,
    sameOriginJson,
    json,
    mutate((_body, id) => workflow.retry(id)),
  )
  router.post(
    '/api/workflows/sites/:id',
    operator,
    sameOriginJson,
    json,
    mutate((body, id) => {
      if (!isMode(body.mode)) throw new Error('公開モードを確認してください。')
      workflow.setMode(id, body.mode)
    }),
  )
  router.get('/published/:id', (req, res, next) => {
    const post = workflow.post(req.params.id)
    if (!post) return next()
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.type('html').send(`<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${escape(post.title)}</title><style>body{margin:4rem auto;padding:0 1.5rem;max-width:44rem;color:#19233b;font:1rem/1.8 system-ui}p{white-space:pre-wrap}</style>
<h1>${escape(post.title)}</h1>${post.body
      .split('\n\n')
      .map((paragraph) =>
        paragraph.startsWith('## ')
          ? '<h2>' + escape(paragraph.slice(3)) + '</h2>'
          : '<p>' + escape(paragraph) + '</p>',
      )
      .join('')}</html>`)
  })
  return router
}
