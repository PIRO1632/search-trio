import type { Ground } from '../seo/compose'

type Source = { id: string; text: string }
export type Job = {
  status: 'queued' | 'running' | 'done' | 'error'
  steps: { name: string; status: string }[]
  article?: {
    title: string
    body: string
    sections: { heading: string; sources: string[] }[]
  }
  evidence?: { facts: Source[]; voice: Source }[]
  error?: string
}

// fetch や JSON の例外は英語なので、画面にそのまま出せる文と見分ける
class ApiError extends Error {}

async function call<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, signal: AbortSignal.timeout(15_000) })
  const body = await response.json()
  if (!response.ok) throw new ApiError(body.error)
  return body
}

function groundsOf({ article, evidence = [] }: Job): Ground[] {
  const known = new Map<string, Ground['sources'][number]>()
  for (const { facts, voice } of evidence) {
    for (const { id, text } of facts) known.set(id, { id, kind: 'fact', text })
    known.set(voice.id, { id: voice.id, kind: 'voice', text: voice.text })
  }
  return (article?.sections ?? []).map(({ heading, sources }) => ({
    heading,
    sources: sources.flatMap((id) => known.get(id) ?? []),
  }))
}

export async function writeArticle(queryId: string, onProgress: (job: Job) => void) {
  try {
    const { id } = await call<{ id: string }>('/api/articles', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ queryId }),
    })
    for (;;) {
      const job = await call<Job>('/api/articles/' + id)
      if (job.status === 'error') throw new ApiError(job.error)
      if (job.status === 'done' && job.article) {
        const { title, body } = job.article
        return { title, body, grounds: groundsOf(job) }
      }
      onProgress(job)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
  } catch (error) {
    throw new Error(
      (error instanceof ApiError && error.message) || 'AIのサーバーにつながりませんでした。',
    )
  }
}
