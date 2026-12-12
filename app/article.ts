import { ApiError, call, messageOf } from './api'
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
    throw new Error(messageOf(error, 'AIのサーバーにつながりませんでした。'))
  }
}
