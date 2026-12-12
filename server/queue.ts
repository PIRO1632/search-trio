import { passScore } from '../agents/index.ts'
import { randomUUID } from 'node:crypto'
import type { createArticle } from './article.ts'
import type { Signals } from '../ads/signals.ts'
import type { Job, JobStore, Waiting } from './jobs.ts'

const maxWaiting = 10

type Entry = Waiting & { job: Job; saved: Promise<boolean> }

export function createQueue(create: typeof createArticle, store: JobStore) {
  const jobs = new Map<string, Job>()
  const waiting: Entry[] = []
  let working = false
  let resumed: Promise<void> | undefined
  let lastCreatedAt = 0

  function push(entry: Entry) {
    jobs.set(entry.id, entry.job)
    waiting.push(entry)
    void work()
  }

  async function work() {
    if (working) return
    working = true
    for (let entry; (entry = waiting.shift());) if (await entry.saved) await run(entry)
    working = false
  }

  async function run({ id, queryId, sources, job }: Entry) {
    let articleId: string | undefined
    job.status = 'running'
    try {
      // queued のまま記事を作ると、途中で止まったときに再開されてクレジットを二重に使う
      await store.start(id)
      const { article, evidence, steps } = await create(
        queryId,
        (steps) => {
          job.steps = steps.map(publicStep)
        },
        sources,
      )
      const { title, body, sections } = article
      articleId = article.id
      Object.assign(job, {
        status: 'done',
        article: { title, body, sections },
        evidence,
        steps: steps.map(publicStep),
      })
    } catch (error) {
      console.error('記事を作れませんでした:', error)
      const last = job.steps.at(-1)
      const message =
        last?.verdict === 'hold'
          ? '再校閲で' +
            ((last.score ?? 0) < passScore ? '95点に届かなかった' : '重大な指摘が残った') +
            'ため、保存を保留しました。資料を確認してください。'
          : '記事を作れませんでした。もう一度お試しください。'
      Object.assign(job, { status: 'error', error: message })
    }
    await store
      .finish(id, job, articleId)
      .catch((error) => console.error('ジョブの結果を保存できませんでした:', error))
  }

  function resume() {
    resumed ??= store.resume().then(
      (rows) => {
        for (const row of rows)
          push({ ...row, job: { status: 'queued', steps: [] }, saved: Promise.resolve(true) })
      },
      (error) => {
        resumed = undefined
        throw error
      },
    )
    return resumed
  }

  async function add(queryId: string, sources?: Signals) {
    // 先に受け付けると、新しい Job まで前回の残りとして扱ってしまう
    await resume()
    if (waiting.length >= maxWaiting) return
    const id = randomUUID()
    const job: Job = { status: 'queued', steps: [] }
    // 同じミリ秒に受け付けても、再開するときの順番が決まるようにする
    lastCreatedAt = Math.max(Date.now(), lastCreatedAt + 1)
    const request = { id, queryId, ...(sources ? { sources } : {}) }
    const saving = store.add({ ...request, createdAt: lastCreatedAt })
    const entry: Entry = {
      ...request,
      job,
      saved: saving.then(
        () => true,
        () => false,
      ),
    }
    push(entry)
    try {
      await saving
    } catch (error) {
      jobs.delete(id)
      if (waiting.includes(entry)) waiting.splice(waiting.indexOf(entry), 1)
      // 時間切れでも Neo4j には保存できていることがあり、残すと再起動後に記事を作ってしまう
      store
        .finish(id, { status: 'error', steps: [], error: '受け付けられませんでした。' })
        .catch(() => {})
      throw error
    }
    return id
  }

  return { resume, add, find: async (id: string) => jobs.get(id) ?? store.find(id) }
}

function publicStep({
  name,
  model,
  status,
  ms,
  score,
  verdict,
}: Job['steps'][number]): Job['steps'][number] {
  return { name, model, status, ms, ...(verdict ? { score, verdict } : {}) }
}
