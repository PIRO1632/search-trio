import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { agents, retrySteps, labels } from '../agents'
import { groundsOf } from './article'
import { useSources } from './useSources'
import { queries } from '../ads/metrics'
import { fullyGrounded, postOf, readMode, writeMode, type Mode, type Draft } from '../seo/compose'
import type { Step } from '../server/article'

export const offline = location.protocol === 'file:'

type Progress = Pick<Step, 'name' | 'model' | 'ms' | 'score' | 'verdict'> & {
  status: Step['status'] | 'error'
}
type Job = {
  queryId: string
  id?: string
  started: number
  ended?: number
  status: 'starting' | 'checking' | 'queued' | 'running' | 'done' | 'error' | 'unknown'
  steps: Progress[]
  message?: string
  draftId?: string
  demo?: boolean
  mode: Mode
  postStatus?: 'posted' | 'held'
}

// Only remember the pending request. Neither the server response nor editor fields go here.
const pendingKey = 'search-trio:pending-article'
function remember(job?: Job) {
  try {
    if (job) {
      const { id, queryId, started, mode } = job
      sessionStorage.setItem(pendingKey, JSON.stringify({ id, queryId, started, mode }))
    } else sessionStorage.removeItem(pendingKey)
  } catch {
    // Navigation still works in memory when browser storage is unavailable.
  }
}

function restore(): Job | null {
  if (offline) return null
  try {
    const { id, queryId, started, mode } = JSON.parse(sessionStorage.getItem(pendingKey) ?? '{}')
    if (
      typeof id === 'string' &&
      id &&
      Number.isFinite(started) &&
      queries.some((q) => q.id === queryId)
    )
      return {
        id,
        queryId,
        started,
        mode: mode === 'auto' ? 'auto' : 'confirm',
        status: 'checking',
        steps: [],
      }
  } catch {
    // Missing or invalid session.
  }
  return null
}

function validSteps(steps: unknown): steps is Progress[] {
  return (
    Array.isArray(steps) &&
    steps.every(
      (s) =>
        s &&
        typeof s.name === 'string' &&
        (s.model === undefined || typeof s.model === 'string') &&
        (s.status === 'running' || s.status === 'done' || s.status === 'error') &&
        (s.score === undefined || (Number.isInteger(s.score) && s.score >= 0 && s.score <= 100)) &&
        (s.verdict === undefined || ['human_review', 'rewrite', 'hold'].includes(s.verdict)) &&
        (s.ms == null || (Number.isFinite(s.ms) && s.ms >= 0)),
    )
  )
}

export function useArticleJob(save: (draft: Draft) => void) {
  const sources = useSources(offline)
  const [job, setJob] = useState(restore)
  const [selectedMode, setMode] = useState(readMode)
  const posting = useRef(false)
  // Only open the editor automatically if the user stayed on the initiating plan.
  const autoOpen = useRef(false)
  useEffect(() => {
    const leave = () => {
      autoOpen.current = false
    }
    window.addEventListener('hashchange', leave)
    return () => window.removeEventListener('hashchange', leave)
  }, [])
  const saveResult = useEffectEvent(save)
  const busy = !!job && !job.ended
  const mode = busy ? job.mode : selectedMode
  const currentId = busy && job.status !== 'unknown' ? job.id : undefined
  const queryId = job?.queryId

  async function start(queryId: string) {
    if (busy || posting.current || sources.analyzing) return
    const request = { queryId, mode, started: Date.now(), steps: [] }
    if (offline) {
      setJob({ ...request, status: 'running', demo: true })
      return
    }

    autoOpen.current = location.hash === '#plan/' + queryId
    posting.current = true
    setJob({ ...request, status: 'starting' })
    try {
      const response = await fetch('/api/articles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ queryId, sources: sources.byQuery[queryId] }),
        signal: AbortSignal.timeout(15000),
      })
      if ([409, 429].includes(response.status)) {
        setJob({
          ...request,
          status: 'error',
          ended: Date.now(),
          message:
            response.status === 429
              ? '順番待ちがいっぱいです。少し待ってからお試しください。'
              : '別の記事を作成中です。完了後にお試しください。',
        })
        return
      }
      if (!response.ok) throw Error()
      const { id } = await response.json()
      if (!id || typeof id !== 'string') throw Error()
      const accepted: Job = { ...request, id, status: 'checking' }
      remember(accepted)
      setJob(accepted)
    } catch {
      setJob({
        ...request,
        status: 'error',
        ended: Date.now(),
        message: 'AIのサーバーにつながりませんでした。',
      })
    } finally {
      posting.current = false
    }
  }

  // One poller in App survives route changes. A lost GET must never trigger a second POST.
  useEffect(() => {
    if (!currentId || !queryId) return
    const controller = new AbortController()
    let timer: number
    async function poll(id: string, queryId: string) {
      try {
        const res = await fetch('/api/articles/' + encodeURIComponent(id), {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        })
        if (controller.signal.aborted) return
        if (res.status === 404) {
          remember()
          setJob(
            (prev) =>
              prev && {
                ...prev,
                status: 'error',
                ended: Date.now(),
                message: '記事の処理が見つかりません。サーバーが再起動された可能性があります。',
              },
          )
          return
        }
        if (!res.ok) throw Error()
        const { status, steps: updates, article, evidence, error } = await res.json()
        if (controller.signal.aborted) return
        if (!validSteps(updates)) throw Error()
        const steps = updates.map((step) => {
          const short = step.name.replace(/（(?:書き直し|2回目)）$/u, '')
          const key = Object.keys(labels).find((key) => labels[key] === short)
          return key ? { ...step, name: key } : step
        })
        if (status === 'queued' || status === 'running') {
          setJob((prev) => prev && { ...prev, status, steps })
          timer = window.setTimeout(() => poll(id, queryId), 900)
          return
        }
        if (status !== 'done' && status !== 'error') throw Error()
        const ended = Date.now()
        let draftId: string | undefined
        let postStatus: Job['postStatus']
        if (status === 'done') {
          if (
            typeof article?.title !== 'string' ||
            !article.title.trim() ||
            typeof article.body !== 'string' ||
            !article.body.trim()
          ) {
            remember()
            setJob(
              (prev) =>
                prev && {
                  ...prev,
                  status: 'error',
                  steps,
                  ended,
                  message: '受け取った原稿にタイトルまたは本文がありません。',
                },
            )
            return
          }
          draftId = crypto.randomUUID()
          const draft: Draft = {
            id: draftId,
            queryId,
            updated: ended,
            title: article.title,
            body: article.body,
            grounds: groundsOf({ status, steps, article, evidence }),
          }
          if (mode === 'auto') {
            draft.post = fullyGrounded(draft.grounds ?? []) ? postOf(draft) : { status: 'held' }
            postStatus = draft.post.status
          }
          saveResult(draft)
          if (autoOpen.current && location.hash === '#plan/' + queryId) location.hash = 'edit/' + draftId
        }
        remember()
        setJob(
          (prev) =>
            prev && {
              ...prev,
              status,
              steps,
              ended,
              draftId,
              postStatus,
              message: typeof error === 'string' ? error : undefined,
            },
        )
      } catch {
        if (!controller.signal.aborted) setJob((prev) => prev && { ...prev, status: 'unknown' })
      }
    }
    poll(currentId, queryId)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [currentId, queryId, mode])

  // Explicitly requested playback in the standalone file. Never creates a draft or a server job.
  const playing = busy && job.demo
  useEffect(() => {
    if (!playing) return
    const sequence = [...agents, ...retrySteps]
    let index = 0
    function tick() {
      const steps: Progress[] = sequence.slice(0, index + 1).map(({ name, model }, i) =>
        i === index
          ? { name, model, status: 'running' }
          : {
              name,
              model,
              status: 'done',
              ms: 1800,
              ...(name === 'review'
                ? i < agents.length
                  ? { score: 91, verdict: 'rewrite' as const }
                  : { score: 97, verdict: 'human_review' as const }
                : {}),
            },
      )
      const finished = index === sequence.length
      const ended = finished ? Date.now() : undefined
      setJob((prev) => prev && { ...prev, steps, status: finished ? 'done' : 'running', ended })
      index++
    }
    tick()
    const timer = setInterval(tick, 1800)
    return () => clearInterval(timer)
  }, [playing])

  return {
    job,
    sources,
    mode,
    chooseMode: (value: Mode) => {
      setMode(value)
      writeMode(value)
    },
    busy,
    start,
    check: () => setJob((prev) => prev && { ...prev, status: 'checking' }),
    clear: () => setJob(null),
  }
}
export type ArticleJob = ReturnType<typeof useArticleJob>
